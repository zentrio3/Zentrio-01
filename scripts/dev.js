/**
 * Starts both backend API (nodemon on :3000) and frontend (Astro + Vite HMR on :4321).
 * Usage: npm run dev:all
 */
const { spawn } = require('child_process');

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const extraWebArgs = process.argv.slice(2);
const webArgs = ['run', 'dev:web', ...(extraWebArgs.length ? ['--', ...extraWebArgs] : ['--', '--host'])];

const procs = [
  { name: 'api', color: '\x1b[36m', cmd: npmCmd, args: ['run', 'dev'] },
  { name: 'web', color: '\x1b[35m', cmd: npmCmd, args: webArgs },
];

const children = [];
let shuttingDown = false;

function prefixStream(stream, label, color) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      console.log(`${color}[${label}]\x1b[0m ${line}`);
    }
  });
  stream.on('end', () => {
    if (buffer) console.log(`${color}[${label}]\x1b[0m ${buffer}`);
  });
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed && child.pid) {
      if (isWin) {
        spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
      } else {
        try { child.kill('SIGTERM'); } catch {}
      }
    }
  }
  setTimeout(() => process.exit(code), 300);
}

console.log('Starting Zentrio dev environment:');
console.log('  Backend API  -> http://localhost:3000 (auto-restart via nodemon)');
console.log('  Frontend HMR -> http://localhost:4321 (instant Vite live reload)\n');

for (const p of procs) {
  const child = spawn(p.cmd, p.args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWin,
    env: process.env,
  });
  children.push(child);
  prefixStream(child.stdout, p.name, p.color);
  prefixStream(child.stderr, p.name, p.color);
  child.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      console.error(`[${p.name}] exited with code ${code}`);
      shutdown(code || 1);
    }
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
