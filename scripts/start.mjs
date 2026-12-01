import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 4173);
const url = `http://127.0.0.1:${port}`;
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('Instale Node.js 24 ou superior e abra novamente o iniciador.');
  process.exit(1);
}
try { await import('node:sqlite'); } catch {
  console.error('Este Node.js não oferece SQLite. Instale a distribuição oficial do Node.js 24 ou superior.');
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error('PORT precisa ser um número de 1024 a 65535.'); process.exit(1);
}
// Never stop another application's process or silently connect to a different database.
try {
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });
} catch {
  console.error(`A porta ${port} já está em uso. Feche a outra execução do Meu Caixa ou escolha outra PORT (veja o README).`);
  process.exit(1);
}
const child = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'inherit', env: process.env });
child.once('error', error => { console.error(`Não foi possível iniciar: ${error.message}`); process.exitCode = 1; });
child.once('exit', (code, signal) => { process.exitCode = signal ? 0 : (code ?? 1); });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { if (!child.killed) child.kill('SIGTERM'); });
let ready = false;
for (let i = 0; i < 60 && child.exitCode === null && !child.killed; i++) {
  try {
    const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(800) });
    if (response.ok && (await response.json()).ok) { ready = true; break; }
  } catch {}
  await new Promise(resolve => setTimeout(resolve, 150));
}
if (!ready) {
  console.error('O servidor não iniciou. Confira o erro acima e o guia de solução de problemas.');
  child.kill(); process.exitCode = 1;
} else {
  console.log(`\nAbra ${url}\nMantenha esta janela aberta. Para encerrar, pressione Ctrl+C ou use Configurações → Encerrar aplicativo.\n`);
  if (!process.argv.includes('--no-open')) {
    const command = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const browser = spawn(command, [url], { stdio: 'ignore' });
    browser.on('error', () => console.log(`Abra manualmente ${url} no navegador.`));
    browser.unref();
  }
}
