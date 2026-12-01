import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const run = promisify(execFile);
let busy = false;
export async function recognizeStatementImage(dataUrl) {
  const match = String(dataUrl || '').match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error('Anexe uma imagem PNG, JPG ou WebP.');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > 8 * 1024 * 1024) throw new Error('Use uma imagem de até 8 MB.');
  const valid = match[1] === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : match[1] === 'jpeg' ? bytes[0] === 255 && bytes[1] === 216
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!valid) throw new Error('O conteúdo não corresponde a uma imagem válida.');
  if (busy) throw new Error('Uma imagem já está sendo lida. Aguarde e tente novamente.');
  busy = true;
  let directory;
  try {
    let binary;
    for (const candidate of [process.env.TESSERACT_PATH, '/opt/homebrew/bin/tesseract', '/usr/local/bin/tesseract', '/usr/bin/tesseract', ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).map(dir => path.join(dir, process.platform === 'win32' ? 'tesseract.exe' : 'tesseract'))].filter(Boolean)) {
      try { await access(candidate); binary = candidate; break; } catch {}
    }
    if (!binary) throw new Error('Leitor local Tesseract não encontrado. Você pode colar o texto da fatura para revisar.');
    directory = await mkdtemp(path.join(tmpdir(), 'meu-caixa-ocr-'));
    const filename = path.join(directory, `statement.${match[1]}`);
    await writeFile(filename, bytes, { mode: 0o600 });
    const { stdout } = await run(binary, [filename, 'stdout', '-l', 'eng', '--psm', '6'], {
      timeout: 45000, maxBuffer: 1024 * 1024, env: { ...process.env, OMP_THREAD_LIMIT: '2' },
    });
    return stdout.trim();
  } catch (error) {
    if (error.code || error.killed) throw new Error('Não foi possível ler esta imagem. Tente um recorte nítido da lista de compras ou cole o texto.');
    throw error;
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
    busy = false;
  }
}
