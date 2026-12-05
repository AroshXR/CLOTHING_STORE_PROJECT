const fs = require('node:fs');
const path = require('node:path');
const { AsyncLocalStorage } = require('node:async_hooks');

const requestContext = new AsyncLocalStorage();
const levels = { debug: 10, info: 20, warn: 30, error: 40, fatal: 50 };
const sensitiveKey = /password|passwd|secret|token|authorization|cookie|apikey|privatekey|connectionstring|mongodburi|smtpuser|emailuser|smtppass|emailpass|md5sig|^hash$|^auth$|^headers$|^body$|^query$|^email$|^gmail$/i;

function redact(text) {
  let result = String(text);
  // Provider errors can embed connection strings or SMTP/JWT credentials in text.
  for (const [key, value] of Object.entries(process.env)) {
    if (sensitiveKey.test(key.replace(/[_-]/g, '')) && value && value.length >= 4) {
      result = result.split(value).join('[REDACTED]');
    }
  }
  return result
    .replace(/\b(?:mongodb(?:\+srv)?|smtp(?:s)?):\/\/[^\s"'<>]+/gi, '[REDACTED_URI]')
    .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[REDACTED]@')
    .replace(/\bBearer\s+[\w.+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[REDACTED_TOKEN]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .slice(0, 16000);
}

function sanitize(value, seen = new WeakSet(), depth = 0) {
  if (typeof value === 'string') return redact(value);
  if (typeof value === 'bigint') return String(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth > 6) return '[TRUNCATED]';
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);
  if (value instanceof Error) {
    // Do not copy arbitrary error properties: database/parser errors may carry input.
    const inputError = value.type === 'entity.parse.failed' || ['ValidationError', 'CastError'].includes(value.name);
    const message = value.type === 'entity.parse.failed' ? 'Invalid JSON request body'
      : value.name === 'ValidationError' ? `Validation failed for fields: ${Object.keys(value.errors || {}).join(', ')}`
        : value.name === 'CastError' ? `Invalid ${value.kind || 'value'} for field: ${value.path || 'unknown'}` : value.message;
    const stack = inputError && typeof value.stack === 'string'
      ? `${value.name}: ${message}\n${value.stack.split('\n').filter(line => /^\s+at\s/.test(line)).join('\n')}` : value.stack;
    return sanitize({ name: value.name, message, stack,
      code: value.code, cause: value.cause }, seen, depth + 1);
  }
  if (Buffer.isBuffer(value)) return '[BUFFER]';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.slice(0, 50).map(item => sanitize(item, seen, depth + 1));
  return Object.fromEntries(Object.entries(value).slice(0, 50).map(([key, item]) => [
    key, sensitiveKey.test(key.replace(/[_-]/g, '')) ? '[REDACTED]' : sanitize(item, seen, depth + 1)
  ]));
}

function positiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function createLogger(options = {}) {
  const testing = Boolean(process.env.NODE_TEST_CONTEXT) || process.env.NODE_ENV === 'test';
  const directory = path.resolve(options.directory || process.env.LOG_DIR || path.join(__dirname, '..', 'logs'));
  const level = options.level || process.env.LOG_LEVEL || 'info';
  const threshold = levels[level] || levels.info;
  const consoleEnabled = options.console ?? (process.env.LOG_CONSOLE ? process.env.LOG_CONSOLE !== 'false' : !testing);
  const filesEnabled = options.files ?? (process.env.LOG_TO_FILE ? process.env.LOG_TO_FILE !== 'false' : !testing);
  const maxBytes = positiveNumber(options.maxBytes, positiveNumber(process.env.LOG_MAX_SIZE_MB, 10) * 1024 * 1024);
  const maxFiles = Math.max(1, Math.min(100, Math.floor(positiveNumber(options.maxFiles ?? process.env.LOG_MAX_FILES, 5))));
  let retryAfter = 0;

  function append(filename, line) {
    const file = path.join(directory, filename);
    let size = 0;
    try { size = fs.statSync(file).size; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (size && size + Buffer.byteLength(line) > maxBytes) {
      // Also remove excess archives if retention was reduced since the last run.
      for (const name of fs.readdirSync(directory)) {
        if (!name.startsWith(`${filename}.`)) continue;
        const suffix = name.slice(filename.length + 1);
        if (/^[1-9]\d*$/.test(suffix) && Number(suffix) >= maxFiles) fs.unlinkSync(path.join(directory, name));
      }
      for (let index = maxFiles - 1; index >= 1; index--) {
        if (fs.existsSync(`${file}.${index}`)) fs.renameSync(`${file}.${index}`, `${file}.${index + 1}`);
      }
      fs.renameSync(file, `${file}.1`);
    }
    // Synchronous writes preserve the final diagnostic record before a fatal exit.
    fs.appendFileSync(file, line, { mode: 0o600 });
  }

  function write(levelName, bindings, message, details) {
    if (levels[levelName] < threshold) return;
    let line;
    try {
      const fields = details.length === 1 && details[0] instanceof Error ? { error: details[0] }
        : details.length === 1 && details[0] && typeof details[0] === 'object' && !Array.isArray(details[0]) ? details[0]
          : details.length ? { details } : {};
      line = JSON.stringify(sanitize({ ...bindings, ...requestContext.getStore(), ...fields,
        timestamp: new Date().toISOString(), level: levelName, pid: process.pid, message })) + '\n';
    } catch (_) {
      line = JSON.stringify({ timestamp: new Date().toISOString(), level: levelName, message: 'Log serialization failed' }) + '\n';
    }
    if (consoleEnabled) (levels[levelName] >= levels.warn ? process.stderr : process.stdout).write(line);
    if (!filesEnabled) return;
    if (Date.now() < retryAfter) {
      if (!consoleEnabled) process.stderr.write(line);
      return;
    }
    try {
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      append('application.log', line);
      if (levels[levelName] >= levels.error) append('error.log', line);
    } catch (error) {
      // Logging failures must not fail requests. Report to stderr and retry in a minute.
      retryAfter = Date.now() + 60000;
      process.stderr.write(JSON.stringify({ timestamp: new Date().toISOString(), level: 'error',
        message: 'Log file write failed; using console output for 60 seconds', error: sanitize(error) }) + '\n');
      if (!consoleEnabled) process.stderr.write(line);
    }
  }

  function child(bindings = {}) {
    const logger = { child: fields => child({ ...bindings, ...fields }) };
    for (const name of Object.keys(levels)) logger[name] = (message, ...details) => write(name, bindings, message, details);
    return logger;
  }
  return child();
}

module.exports = createLogger();
module.exports.createLogger = createLogger;
module.exports.requestContext = requestContext;
