// Conservative release check. This is not a substitute for reviewing the diff.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const topFiles = new Set(['README.md', 'LICENSE', 'package.json', 'package-lock.json', 'server.js', '.gitignore', '.gitattributes', 'Iniciar Meu Caixa.command', 'Iniciar Meu Caixa.cmd']);
const folders = new Set(['src', 'public', 'docs', 'scripts', 'test', '.github']);
const extensions = new Set(['.js', '.mjs', '.md', '.css', '.html', '.yml']);
const problems = [];
let count = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const relative = path.relative(root, full);
    if (relative === '.git') continue;
    if (entry.isSymbolicLink()) { problems.push(`${relative}: link simbólico não permitido`); continue; }
    if (entry.isDirectory()) {
      if (!folders.has(relative.split(path.sep)[0])) { problems.push(`${relative}: pasta fora da distribuição limpa`); continue; }
      walk(full); continue;
    }
    if (dir === root ? !topFiles.has(entry.name) : !extensions.has(path.extname(entry.name))) {
      problems.push(`${relative}: arquivo fora da lista permitida`); continue;
    }
    count++;
    const text = fs.readFileSync(full, 'utf8');
    // Do not print matched secrets into logs.
    const patterns = [
      /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
      /\b(?:ghp_|github_pat_)[a-zA-Z0-9_]{20,}/,
      /\bAKIA[A-Z0-9]{16}\b/,
      /(?:\/Users\/|\/home\/)[a-zA-Z0-9_.-]+\//,
      /[A-Z]:\\Users\\[^\\\r\n]+\\/i,
      /(?:api[_-]?key|password|secret)\s*[:=]\s*["'][^"'\s]{12,}["']/i,
    ];
    if (patterns.some(pattern => pattern.test(text))) problems.push(`${relative}: possível segredo ou caminho pessoal`);
  }
}
walk(root);
if (problems.length) {
  console.error('Revisão pública reprovada:\n' + problems.join('\n'));
  console.error('Não publique dados de uso. Gere uma cópia limpa apenas dos arquivos de código e documentação.');
  process.exitCode = 1;
} else console.log(`Revisão concluída: ${count} arquivos de código/documentação; nenhum arquivo proibido ou padrão de segredo detectado. Revise também o conteúdo e o histórico Git antes de publicar.`);
