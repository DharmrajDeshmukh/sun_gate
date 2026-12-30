import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

console.log('[sun_gate] Starting backend API (http://localhost:3000) and Vite dev server (http://localhost:5173)...');

const server = spawn(process.execPath, ['server/index.js'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: '3000' },
});

const vite = spawn(npxCmd, ['vite'], {
  stdio: 'inherit',
  shell: isWin,
});

const shutdown = () => {
  server.kill('SIGTERM');
  vite.kill('SIGTERM');
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('exit', (code) => {
  if (code !== 0 && code !== null) console.error(`[sun_gate] Backend exited with code ${code}`);
});
vite.on('exit', (code) => {
  if (code !== 0 && code !== null) console.error(`[sun_gate] Vite exited with code ${code}`);
});
