const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const createCallbackServer = require('./payhere-callback-proxy.cjs');
const backend = path.resolve(__dirname, '..');
const envFile = path.join(backend, '.env.local');
require('dotenv').config({ path: [envFile, path.join(backend, '.env')], quiet: true });
const port = Number(process.env.PORT || 5001);
const callbackPort = Number(process.env.PAYHERE_CALLBACK_PORT || 5002);
if (!Number.isInteger(callbackPort) || callbackPort < 1 || callbackPort > 65535 || callbackPort === port) {
  throw new Error('PAYHERE_CALLBACK_PORT must be a separate valid local port');
}
const local = `http://127.0.0.1:${callbackPort}`;
const bundled = path.join(backend, '.tools', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const binary = process.env.CLOUDFLARED_PATH || (fs.existsSync(bundled) ? bundled : 'cloudflared');
let server;
let initialized = false;
let tunnel;
const proxy = createCallbackServer({ backendPort: port });

function setLocalSetting(key, value) {
  const source = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
  const pattern = new RegExp('^' + key + '=.*$', 'gm');
  fs.writeFileSync(envFile, pattern.test(source) ? source.replace(pattern, () => key + '=' + value) : source.trimEnd() + '\n' + key + '=' + value + '\n');
}
function listening() {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const finish = result => { socket.destroy(); resolve(result); };
    socket.setTimeout(1500, () => finish(false));
    socket.once('connect', () => finish(true)); socket.once('error', () => finish(false));
  });
}
proxy.on('error', error => { console.error('Callback proxy failed: ' + error.message); process.exitCode = 1; if (tunnel) tunnel.kill(); });
proxy.listen(callbackPort, '127.0.0.1', startTunnel);
function startTunnel() {
tunnel = spawn(binary, ['tunnel', '--no-autoupdate', '--url', local, '--protocol', 'http2'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
tunnel.on('error', error => {
  console.error('Unable to start cloudflared. Install it or set CLOUDFLARED_PATH. See backend/PAYHERE_SETUP.md.');
  proxy.close();
  process.exitCode = 1;
});
let buffer = '';
async function output(chunk) {
  process.stderr.write(chunk);
  buffer = (buffer + chunk.toString()).slice(-8000);
  const url = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  if (!url || initialized) return;
  initialized = true;
  const notify = url + '/payment/payhere/notify';
  setLocalSetting('PAYHERE_NOTIFY_URL', notify);
  console.log('\nPayHere sandbox callback: ' + notify);
  console.log('Only POST /payment/payhere/notify is exposed. Other backend routes remain local.');
  console.log('Saved callback settings to the ignored backend/.env.local file. Keep this process running.');
  if (process.argv.includes('--start-backend')) {
    if (await listening()) console.log('A backend is already running. Restart it once to load the new callback URL.');
    else {
      server = spawn(process.execPath, ['app.js'], { cwd: backend, windowsHide: true, stdio: 'inherit',
        env: { ...process.env, PAYHERE_NOTIFY_URL: notify, DISABLE_REMINDER_SCHEDULER: 'true' } });
      server.on('exit', code => { if (code) { console.error('Backend exited with status ' + code); tunnel.kill(); process.exitCode = code; } });
    }
  } else console.log('Restart the backend to load the new callback URL.');
}
for (const stream of [tunnel.stdout, tunnel.stderr]) stream.on('data', chunk => output(chunk).catch(error => { console.error(error.message); tunnel.kill(); process.exitCode = 1; }));
tunnel.on('exit', code => { proxy.close(); if (server) server.kill(); if (code) process.exitCode = code; });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { if (tunnel) tunnel.kill(); proxy.close(); if (server) server.kill(); });
