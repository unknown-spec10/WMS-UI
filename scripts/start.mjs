// Cross-platform dev server launcher. Avoids bash-only `$VAR` expansion and
// shell-specific `.cmd` resolution by invoking Vite's JS entry with Node itself.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveDevEnv } from './dev-env.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const viteEntry = fileURLToPath(
  new URL('../node_modules/vite/bin/vite.js', import.meta.url),
);
const env = resolveDevEnv(repoRoot);

const host = env.HOST || '127.0.0.1';
const port = env.PORT || '3000';

const child = spawn(
  process.execPath,
  [viteEntry, '--host', host, '--port', port, '--strictPort'],
  {
    cwd: repoRoot,
    env,
    stdio: 'inherit',
  },
);

child.on('error', (error) => {
  console.error('Failed to start Vite:', error);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}
