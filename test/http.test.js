import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));

test('iniciador funciona fora da pasta, API salva e bloqueia origem externa', { timeout: 20000 }, async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'meu-caixa-http-'));
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(root, 'scripts/start.mjs'), '--no-open'], { cwd: temp, env: { ...process.env, PORT: String(port), FINANCE_DB_PATH: path.join(temp, 'data', 'test.db') }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', value => { log += value; });
  child.stderr.on('data', value => { log += value; });
  const exit = once(child, 'exit');
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; } } catch {}
      if (child.exitCode !== null) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, log);
    assert.ok((await (await fetch(base)).text()).includes('Meu Caixa'));
    const initial = await (await fetch(`${base}/api/bootstrap?month=2030-01`)).json();
    assert.equal(initial.people.length, 0);
    const headers = { 'Content-Type': 'application/json' };
    const body = JSON.stringify({ name: 'Pessoa HTTP fictícia' });
    const denied = await fetch(`${base}/api/people`, { method: 'POST', headers: { ...headers, Origin: 'https://example.invalid' }, body });
    assert.equal(denied.status, 403);
    assert.equal((await fetch(`${base}/api/people`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body })).status, 415);
    const saved = await fetch(`${base}/api/people`, { method: 'POST', headers, body });
    assert.equal(saved.status, 201);
    assert.equal((await saved.json()).name, 'Pessoa HTTP fictícia');
    assert.equal((await (await fetch(`${base}/api/people`)).json()).length, 1);
    const stopped = await fetch(`${base}/api/system/shutdown`, { method: 'POST', headers });
    assert.equal(stopped.status, 200);
    const [code] = await exit;
    assert.equal(code, 0, log);
  } finally {
    if (child.exitCode === null) { child.kill(); await exit; }
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
