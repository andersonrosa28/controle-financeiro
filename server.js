import { saveYieldConfig, saveYieldRule } from './src/yields.js';
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { recognizeStatementImage } from './src/statement-ocr.js';
import { parseStatementText, parseExpenseText } from './public/statement-parser.js';
import { reviewStatementRows, commitStatementImport } from './src/statement-import.js';
import { createInvestment, saveInvestmentPosition } from './src/portfolio.js';
import {
  adjustSavingsBalance,
  setLedgerPayment,
  setInvoiceClosure,
  archiveExpense,
  closeMonth,
  createExpense,
  createDatabaseBackup,
  createGoalEvent,
  createIncome,
  createPerson,
  setPersonVisibility,
  createReceivable,
  createSavingsAccount,
  createSavingsMovement,
  deleteReceivablePayment,
  deleteReceivable,
  deleteGoalEvent,
  deleteIncome,
  getBootstrap,
  getDashboard,
  getGoal,
  getGoalHistory,
  getMonthLifecycle,
  getMonthSettings,
  listCategories,
  listExpenseTemplates,
  listExpensesForMonth,
  listIncomes,
  linkExpenseToPerson,
  updateIncomeStatus,
  listPeople,
  listSavingsAccounts,
  listSavingsMovements,
  payReceivableInstallment,
  reopenMonth,
  setExpenseStatus,
  updateExpense,
  updateIncome,
  updateGoal,
  updateGoalEvent,
  updateAppConfig,
  createMovementPreset,
  deleteMovementPreset,
  updateMonthSettings,
  updateReceivable,
  updateReceivablePayment,
} from "./src/repository.js";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(rootDir, "public");
const port = Number(process.env.PORT || 4173);
// Esta distribuição é de uso local, sem autenticação multiusuário.
const host = "127.0.0.1";

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function json(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

async function readBody(request, limit = 1_000_000) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > limit) throw new Error("O conteúdo ultrapassou o tamanho permitido.");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Conteúdo JSON inválido.");
  }
}

function monthFrom(url) {
  const today = new Date();
  const localMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  return url.searchParams.get("month") || localMonth;
}

async function handleApi(request, response, url) {
  const { pathname } = url;
  const method = request.method;
  const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await readBody(request, pathname === '/api/statement/preview' ? 12_000_000 : 1_000_000) : {};

  if (method === 'POST' && pathname === '/api/statement/preview') {
    const text = body.image ? await recognizeStatementImage(body.image) : String(body.text || '');
    if (text.length > 100000) throw new Error('Texto muito longo. Importe a fatura em partes.');
    const parsed = body.image ? parseStatementText(text) : parseExpenseText(text);
    if (parsed.rows.length > 150) throw new Error('Importe até 150 linhas por vez. Recorte a imagem em partes.');
    const rows = reviewStatementRows(parsed.rows.map(row => ({ ...row, paymentMethod: body.paymentMethod, startMonth: body.month })));
    return json(response, 200, { text, rows, skipped: parsed.skipped });
  }
  if (method === 'POST' && pathname === '/api/statement/commit') return json(response, 201, commitStatementImport(body));

  if (method === 'PUT' && pathname === '/api/yield-config') return json(response, 200, saveYieldConfig(body));
  if (method === 'PUT' && pathname === '/api/yield-rule') return json(response, 200, saveYieldRule(body));
  if (method === "GET" && pathname === "/api/health") return json(response, 200, { ok: true });
  if (method === 'PUT' && pathname === '/api/payment-ledger') return json(response, 200, setLedgerPayment(body));
  if (method === 'PUT' && pathname === '/api/invoice-closure') return json(response, 200, setInvoiceClosure(body));
  if (method === 'POST' && pathname === '/api/investments') return json(response, 201, createInvestment(body));
  if (method === 'PUT' && /^\/api\/investments\/\d+$/.test(pathname)) return json(response, 200, saveInvestmentPosition(pathname.split('/').pop(), body));
  if (method === "GET" && pathname === "/api/bootstrap") return json(response, 200, getBootstrap(monthFrom(url)));
  if (method === "GET" && pathname === "/api/dashboard") return json(response, 200, getDashboard(monthFrom(url)));
  if (method === "GET" && pathname === "/api/categories") return json(response, 200, listCategories());
  if (method === "PUT" && pathname === "/api/config") return json(response, 200, updateAppConfig(body));
  if (method === 'POST' && pathname === '/api/movement-presets') return json(response, 201, createMovementPreset(body));
  if (method === 'DELETE' && /^\/api\/movement-presets\/[a-f0-9-]+$/.test(pathname)) return json(response, 200, deleteMovementPreset(pathname.split('/').pop()));

  if (method === "GET" && pathname === "/api/expenses") {
    return json(response, 200, url.searchParams.get("templates") === "true"
      ? listExpenseTemplates()
      : listExpensesForMonth(monthFrom(url)));
  }
  if (method === "POST" && pathname === "/api/expenses") return json(response, 201, createExpense(body));

  let match = pathname.match(/^\/api\/expenses\/(\d+)$/);
  if (match && method === "PATCH") return json(response, 200, updateExpense(Number(match[1]), body));
  if (match && method === "DELETE") return json(response, 200, archiveExpense(Number(match[1])));
  match = pathname.match(/^\/api\/expenses\/(\d+)\/receivable$/);
  if (match && method === "POST") return json(response, 201, linkExpenseToPerson(Number(match[1]), body));
  match = pathname.match(/^\/api\/expenses\/(\d+)\/status$/);
  if (match && method === "PUT") {
    return json(response, 200, setExpenseStatus(
      Number(match[1]),
      body.month,
      body.status,
      body.paidAt,
      body.actualAmount ?? null,
    ));
  }

  if (method === "GET" && pathname === "/api/incomes") return json(response, 200, listIncomes(monthFrom(url)));
  if (method === "POST" && pathname === "/api/incomes") return json(response, 201, createIncome(body));
  match = pathname.match(/^\/api\/incomes\/(\d+)$/);
  if (match && method === "PATCH") return json(response, 200, updateIncome(Number(match[1]), body));
  if (match && method === "DELETE") return json(response, 200, deleteIncome(Number(match[1])));
  match = pathname.match(/^\/api\/incomes\/(\d+)\/status$/);
  if (match && method === "PUT") return json(response, 200, updateIncomeStatus(Number(match[1]), body.status));

  if (method === "GET" && pathname === "/api/accounts") return json(response, 200, listSavingsAccounts(monthFrom(url)));
  if (method === "POST" && pathname === "/api/accounts") return json(response, 201, createSavingsAccount(body));
  match = pathname.match(/^\/api\/accounts\/(\d+)\/movements$/);
  if (match && method === "GET") return json(response, 200, listSavingsMovements(Number(match[1]), 100, monthFrom(url)));
  if (match && method === "POST") return json(response, 201, createSavingsMovement(Number(match[1]), body));
  match = pathname.match(/^\/api\/accounts\/(\d+)\/adjust$/);
  if (match && method === "POST") return json(response, 200, adjustSavingsBalance(Number(match[1]), body));

  if (method === "GET" && pathname === "/api/people") return json(response, 200, listPeople());
  if (method === "POST" && pathname === "/api/people") return json(response, 201, createPerson(body));
  match = pathname.match(/^\/api\/people\/(\d+)\/visibility$/);
  if (match && method === "PUT") return json(response, 200, setPersonVisibility(Number(match[1]), body.hidden));
  if (method === "POST" && pathname === "/api/receivables") return json(response, 201, createReceivable(body));
  match = pathname.match(/^\/api\/receivables\/(\d+)$/);
  if (match && method === "PATCH") return json(response, 200, updateReceivable(Number(match[1]), body));
  if (match && method === "DELETE") return json(response, 200, deleteReceivable(Number(match[1])));
  match = pathname.match(/^\/api\/receivable-installments\/(\d+)\/pay$/);
  if (match && method === "POST") return json(response, 200, payReceivableInstallment(Number(match[1]), body));
  match = pathname.match(/^\/api\/receivable-payments\/(\d+)$/);
  if (match && method === "PATCH") return json(response, 200, updateReceivablePayment(Number(match[1]), body));
  if (match && method === "DELETE") return json(response, 200, deleteReceivablePayment(Number(match[1])));

  if (method === "GET" && pathname === "/api/goal") return json(response, 200, getGoal(monthFrom(url)));
  if (method === "GET" && pathname === "/api/goal/history") return json(response, 200, getGoalHistory(250, monthFrom(url)));
  if (method === "PUT" && pathname === "/api/goal") return json(response, 200, updateGoal(body, monthFrom(url)));
  if (method === "POST" && pathname === "/api/goal/events") return json(response, 201, createGoalEvent(body, monthFrom(url)));
  match = pathname.match(/^\/api\/goal\/events\/(\d+)$/);
  if (match && method === "PATCH") return json(response, 200, updateGoalEvent(Number(match[1]), body, monthFrom(url)));
  if (match && method === "DELETE") return json(response, 200, deleteGoalEvent(Number(match[1]), monthFrom(url)));

  match = pathname.match(/^\/api\/settings\/(\d{4}-\d{2})$/);
  if (match && method === "GET") return json(response, 200, getMonthSettings(match[1]));
  if (match && method === "PUT") return json(response, 200, updateMonthSettings(match[1], body));

  match = pathname.match(/^\/api\/months\/(\d{4}-\d{2})\/lifecycle$/);
  if (match && method === "GET") return json(response, 200, getMonthLifecycle(match[1]));
  match = pathname.match(/^\/api\/months\/(\d{4}-\d{2})\/close$/);
  if (match && method === "POST") return json(response, 200, closeMonth(match[1], body));
  match = pathname.match(/^\/api\/months\/(\d{4}-\d{2})\/reopen$/);
  if (match && method === "POST") return json(response, 200, reopenMonth(match[1]));

  if (method === "POST" && pathname === "/api/system/backup") {
    return json(response, 201, createDatabaseBackup());
  }
  if (method === "POST" && pathname === "/api/system/shutdown") {
    json(response, 200, { ok: true, message: "Aplicativo encerrado. Seus dados continuam salvos." });
    setTimeout(() => {
      server.close(() => process.exit(0));
      server.closeAllConnections?.();
    }, 250);
    return;
  }

  return json(response, 404, { error: "Rota não encontrada." });
}

async function serveStatic(request, response, url) {
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const safePath = path.normalize(requested).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.resolve(publicDir, `.${safePath}`);
  if (!filePath.startsWith(publicDir + path.sep)) return json(response, 403, { error: "Caminho inválido." });
  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    if (request.method === "HEAD") return response.end();
    response.end(content);
  } catch (error) {
    if (error.code === "ENOENT") {
      const index = await fs.readFile(path.join(publicDir, "index.html"));
      response.writeHead(200, { "Content-Type": contentTypes[".html"] });
      return response.end(index);
    }
    throw error;
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || `${host}:${port}`}`);
  try {
    const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
    if (!allowedHosts.has(request.headers.host)) return json(response, 403, { error: "Acesso apenas pelo endereço local do aplicativo." });
    if (request.headers.origin && ![`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(request.headers.origin)) {
      return json(response, 403, { error: "Origem não autorizada." });
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) && !(request.headers['content-type'] || '').startsWith('application/json')) {
      return json(response, 415, { error: "Use conteúdo JSON." });
    }
    if (url.pathname.startsWith("/api/")) await handleApi(request, response, url);
    else await serveStatic(request, response, url);
  } catch (error) {
    console.error(error);
    json(response, 400, { error: error.message || "Não foi possível concluir a operação." });
  }
});

server.listen(port, host, () => {
  console.log(`Meu Caixa disponível em http://${host}:${port}`);
});
