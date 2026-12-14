/**
 * Lance le backend (Express + --watch) et le frontend (Vite) ensemble.
 * Windows 11 et Linux/macOS compatibles.
 * Ctrl+C arrête proprement les deux processus.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

const COLORS = { server: '\x1b[36m', client: '\x1b[35m', reset: '\x1b[0m' };

function run(name, cmd, args) {
  const child = spawn(cmd, args, {
    cwd: root,
    shell: isWin,
    env: { ...process.env, FORCE_COLOR: '1' },
  });

  const prefix = `${COLORS[name] ?? ''}[${name}]${COLORS.reset} `;

  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (chunk) => {
      buf += chunk.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) out.write(prefix + line + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);

  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      console.log(`${prefix}process arrêté (code=${code}, signal=${signal})`);
      shutdown(code ?? 1);
    }
  });
  return child;
}

let shuttingDown = false;
const children = [];

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const c of children) {
    try {
      c.kill('SIGTERM');
    } catch {
      /* ignore */
    }
  }
  setTimeout(() => process.exit(code), 500);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('── Démarrage de StockAI (dev) ─────────────────────');
children.push(run('server', process.execPath, ['--disable-warning=ExperimentalWarning', '--watch', 'server/src/index.js']));
children.push(run('client', 'npm', ['run', 'dev', '-w', 'client']));
console.log('── Client : http://localhost:5173  ·  API : http://localhost:3001/api ──');
