import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const root = fileURLToPath(new URL('../', import.meta.url));
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
function start(path, args = []) {
  const child = spawn(process.execPath, [path, ...args], { cwd: root, stdio: 'inherit', windowsHide: true });
  children.push(child);
  child.on('error', () => { console.error('Unable to start a WorkSphere service.'); stop(1); });
  child.on('exit', code => { if (!stopping) stop(code || 0); });
  return child;
}
const apiUrl = `http://127.0.0.1:${Number(process.env.PORT) || 3001}/api/session`;
async function apiReady() {
  try {
    const response = await fetch(apiUrl, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return false;
    const value = await response.json();
    return typeof value.configured === 'boolean' && typeof value.authenticated === 'boolean';
  } catch { return false; }
}
if (await apiReady()) console.log('Using the running WorkSphere authentication service.');
else {
  start('server/index.mjs');
  for (let attempt = 0; attempt < 40 && !stopping; attempt++) {
    if (await apiReady()) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!(await apiReady())) { console.error('Authentication service did not become ready.'); stop(1); }
}
if (!stopping) start('node_modules/vite/bin/vite.js', ['--host', 'localhost', '--port', '5173', '--strictPort']);
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
