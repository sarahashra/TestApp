import { spawn } from 'node:child_process';

if (!process.env.STOREFRONT_URL) {
  process.env.STOREFRONT_URL = 'http://127.0.0.1:5173';
}

const procs = [
  spawn(process.execPath, ['--watch', 'server/index.mjs'], { stdio: 'inherit', env: process.env }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
    stdio: 'inherit',
    env: process.env,
  }),
];

function shutdown(code = 0) {
  for (const p of procs) {
    if (!p.killed) p.kill('SIGTERM');
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const p of procs) {
  p.on('error', (error) => {
    console.error(error.message);
    shutdown(1);
  });
  p.on('exit', (code) => {
    if (code && code !== 0) shutdown(code);
  });
}
