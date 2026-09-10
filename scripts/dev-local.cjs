const { spawn } = require('node:child_process');
const path = require('node:path');
const child = spawn(process.execPath, [
  require.resolve('@nestjs/cli/bin/nest.js'), 'start', '--watch',
], {
  cwd: path.resolve(__dirname, '..'), stdio: 'inherit',
  env: { ...process.env, PORT: '3004', FRONTEND_URL: 'http://localhost:3002' },
});
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
