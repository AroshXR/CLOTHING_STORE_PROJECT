const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { spawn } = require('node:child_process');
const path = require('node:path');
(async () => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    const files = process.argv.slice(2);
    const child = spawn(process.execPath, ['--test', '--test-concurrency=1', ...(files.length ? files : ['test/priority.test.js'])], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, TEST_MONGODB_URI: mongo.getUri() }, stdio: 'inherit' });
    process.exitCode = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', code => resolve(code || 0)); });
  } finally { await mongo.stop(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
