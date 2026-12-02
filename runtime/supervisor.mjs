import { spawn } from 'node:child_process';

const corePort = String(process.env.CORE_PORT || '8099');
const panelPort = String(process.env.PORT || process.env.BOT_PORT || '8098');
const children = new Set();
let stopping = false;

function start(name, command, args, env) {
  const child = spawn(command, args, {
    cwd: '/app',
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  children.add(child);

  child.once('exit', (code, signal) => {
    children.delete(child);
    if (!stopping) {
      console.error(`[conecta-bot] processo ${name} finalizou (code=${code ?? 'null'}, signal=${signal ?? 'null'}); encerrando o container para reinício seguro.`);
      shutdown(code || 1);
    }
  });
  return child;
}

function shutdown(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  setTimeout(() => process.exit(exitCode), 5000).unref();
  if (children.size === 0) process.exit(exitCode);
}

process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));

start('core', 'node', ['/app/core/server.js'], {
  PORT: corePort,
  CURRENT_BOT_URL: `http://127.0.0.1:${corePort}`,
});
start('panel', 'node', ['/app/backend/server.js'], {
  PORT: panelPort,
  BOT_PORT: panelPort,
  CURRENT_BOT_URL: `http://127.0.0.1:${corePort}`,
});
