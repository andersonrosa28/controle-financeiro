import { yieldRuleText, yieldSummary, yieldRuleForm, yieldDetails, yieldChart } from './yield-view.js';
import { goalLabel, editableGoalName } from './goal-label.js';
import { openStatementImport } from './statement-import.js';
import { projectionRows, filterGoalHistory, goalChartLayout } from './goal-model.js';
import { emptyMovementFilters, normalizeMovementFilters, matchesMovement, installmentProgress } from './movement-filters.js';
import { dashboardHelp } from './dashboard-help.js';

const app = document.querySelector("#app");
const monthPicker = document.querySelector("#month-picker");
const pageTitle = document.querySelector("#page-title");
const drawer = document.querySelector("#drawer");
const drawerBackdrop = document.querySelector("#drawer-backdrop");
const drawerTitle = document.querySelector("#drawer-title");
const drawerContent = document.querySelector("#drawer-content");
const toastElement = document.querySelector("#toast");
const privacyToggle = document.querySelector('[data-action="toggle-values"]');
const dashboardHelpDialog = document.querySelector('#dashboard-help-dialog');

function localMonth(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

const initialMonth = localMonth();
monthPicker.value = initialMonth;

const state = {
  month: initialMonth,
  view: location.hash.slice(1) || "dashboard",
  data: null,
  movementFilters: emptyMovementFilters(),
  movementFiltersExpanded: false,
  movementView: 'details',
  showHiddenPeople: false,
  dashboardCardFilter: "",
  goalHistoryFilter: "all",
  goalHistoryAccount: 'all',
  goalHistoryMonth: 'all',
  goalProjectionView: 'chart',
  goalSelectedMonth: null,
  valuesHidden: window.localStorage.getItem("finance-values-hidden") === "true",
};

const viewTitles = {
  dashboard: "Visão do mês",
  movements: "Lançamentos",
  people: "Pessoas",
  savings: "Investimentos",
  goal: "Meta financeira",
  settings: "Configurações",
};

const kindLabels = {
  fixed: "Fixo mensal",
  installment: "Parcelado",
  one_time: "Só neste mês",
  freelance: "Freela",
  reimbursement: "Reembolso",
  bonus: "Bônus",
  other: "Outra entrada",
};

const movementLabels = {
  deposit: "Depósito",
  withdrawal: "Retirada",
  loan_out: "Empréstimo feito",
  loan_repayment: "Empréstimo devolvido",
  month_surplus: "Aporte do mês",
  freelance: "Freela",
  reimbursement: "Reembolso",
  adjustment: "Ajuste",
  opening_balance: "Saldo inicial",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function money(value, { sign = false } = {}) {
  if (state.valuesHidden) return "R$ ••••";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    signDisplay: sign ? "always" : "auto",
  }).format(Number(value || 0));
}

function compactMoney(value) {
  if (state.valuesHidden) return "R$ ••••";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(Number(value || 0));
}

function monthLabel(month, style = "long") {
  const date = new Date(`${month}-01T12:00:00`);
  return new Intl.DateTimeFormat("pt-BR", style === "short"
    ? { month: "short", year: "2-digit" }
    : { month: "long", year: "numeric" }).format(date).replace(" de ", " ");
}

function dateLabel(value) {
  return new Intl.DateTimeFormat("pt-BR").format(new Date(`${String(value).slice(0, 10)}T12:00:00`));
}

function dateTimeLabel(value) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function shiftMonth(month, offset) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 1 + offset, 1, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function dateForSelectedMonth() {
  const today = new Date();
  const local = localMonth(today);
  return state.month === local ? `${local}-${String(today.getDate()).padStart(2, "0")}` : `${state.month}-01`;
}

function durationLabel(months) {
  if (months === null || months === undefined) return "sem previsão";
  if (months === 0) return "meta atingida";
  const years = Math.floor(months / 12);
  const remainder = months % 12;
  if (!years) return `${remainder} ${remainder === 1 ? "mês" : "meses"}`;
  if (!remainder) return `${years} ${years === 1 ? "ano" : "anos"}`;
  return `${years}a ${remainder}m`;
}

async function request(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
  } catch {
    throw new Error('Não foi possível conectar ao Meu Caixa. Abra o iniciador do Meu Caixa e mantenha a janela do Terminal aberta. Depois tente novamente.');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Não foi possível concluir a operação.");
  return payload;
}

function toast(message, error = false) {
  toastElement.textContent = message;
  toastElement.className = `toast show${error ? " error" : ""}`;
  window.clearTimeout(toastElement.timeout);
  toastElement.timeout = window.setTimeout(() => { toastElement.className = "toast"; }, 3200);
}

function setLoading() {
  closeDashboardHelp();
  app.innerHTML = `<div class="loading-state"><span></span>Atualizando seu planejamento…</div>`;
}

async function loadData({ quiet = false } = {}) {
  const paymentTable = quiet && state.movementView === 'payments' ? app.querySelector('.payment-table-wrap') : null;
  const paymentScroll = paymentTable ? { top: paymentTable.scrollTop, left: paymentTable.scrollLeft, page: window.scrollY } : null;
  if (!quiet) setLoading();
  try {
    state.data = await request(`/api/bootstrap?month=${state.month}`);
    render();
    if (paymentScroll) {
      const updatedTable = app.querySelector('.payment-table-wrap');
      if (updatedTable) {
        updatedTable.scrollTop = paymentScroll.top;
        updatedTable.scrollLeft = paymentScroll.left;
        window.scrollTo({ top: paymentScroll.page, behavior: 'instant' });
      }
    }
  } catch (error) {
    app.innerHTML = `<div class="empty-state"><strong>Não consegui carregar seus dados.</strong><span>${escapeHtml(error.message)}</span></div>`;
    toast(error.message, true);
  }
}

function helpButton(key, label) {
  return `<button type="button" class="dashboard-help-button" data-action="dashboard-help" data-help="${key}" aria-label="Como é calculado: ${escapeHtml(label)}" aria-haspopup="dialog" aria-controls="dashboard-help-dialog" title="Entender este cálculo"><span aria-hidden="true">?</span></button>`;
}

function helpHeading(key, label) {
  return `<h2 class="dashboard-help-heading"><span>${escapeHtml(label)}</span>${helpButton(key, label)}</h2>`;
}

function closeDashboardHelp() {
  if (dashboardHelpDialog.open) dashboardHelpDialog.close();
  dashboardHelpDialog.replaceChildren();
}

function openDashboardHelp(key) {
  const help = dashboardHelp(key, key === "goal" ? { ...state.data.dashboard, goal: state.data.goal } : state.data.dashboard, {
    card: app.querySelector('[data-dashboard-card]')?.value || '',
    people: state.data.people,
    closed: key !== 'goal' && state.data.monthLifecycle.status === 'closed',
  });
  if (!help) return;
  dashboardHelpDialog.innerHTML = `
    <header class="dashboard-help-header">
      <div><span class="eyebrow">Entenda o cálculo · ${escapeHtml(monthLabel(state.month))}</span><h2 id="dashboard-help-title">${escapeHtml(help.title)}</h2></div>
      <button type="button" class="icon-button" data-action="close-dashboard-help" aria-label="Fechar explicação" autofocus>×</button>
    </header>
    <div class="dashboard-help-body">
      ${help.notice ? `<p class="dashboard-help-notice">${escapeHtml(help.notice)}</p>` : ''}
      <p class="dashboard-help-rule">${escapeHtml(help.rule)}</p>
      <p class="dashboard-help-formula">${escapeHtml(help.formula)}</p>
      ${help.sections.map(section => `<section class="dashboard-help-section"><h3>${escapeHtml(section.title)}</h3><dl>
        ${section.rows.map(row => `<div${row.emphasis ? ' class="dashboard-help-result"' : ''}><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml('amount' in row ? money(row.amount) : row.text)}</dd></div>`).join('')}
      </dl></section>`).join('')}
      <section class="dashboard-help-notes"><h3>O que entra nessa conta</h3><ul>${help.notes.map(note => `<li>${escapeHtml(note)}</li>`).join('')}</ul></section>
    </div>`;
  dashboardHelpDialog.showModal();
  dashboardHelpDialog.scrollTop = 0;
}

// Native dialog makes the page inert and supports Escape / focus return.
// Keep Tab on the only interactive control instead of moving to browser chrome.
dashboardHelpDialog.addEventListener('keydown', event => {
  if (event.key === 'Tab') {
    event.preventDefault();
    dashboardHelpDialog.querySelector('[data-action="close-dashboard-help"]')?.focus();
  }
});
dashboardHelpDialog.addEventListener('click', event => {
  if (event.target !== dashboardHelpDialog) return;
  const rect = dashboardHelpDialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDashboardHelp();
});
dashboardHelpDialog.addEventListener('close', () => {
  // A delayed close event must not clear a new explanation opened in the meantime.
  if (!dashboardHelpDialog.open) dashboardHelpDialog.replaceChildren();
});

function metric(label, value, detail, tone = "", note = "", helpKey = "") {
  return `
    <div class="metric">
      <span class="metric-label">${escapeHtml(label)}${helpKey ? helpButton(helpKey, label) : ''}</span>
      <strong class="metric-value ${tone}">${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
      ${note ? `<small class="metric-note">${escapeHtml(note)}</small>` : ""}
    </div>`;
}

function pageHeading(eyebrow, title, description, actions = "") {
  return `
    <header class="page-heading">
      <div><span class="eyebrow">${escapeHtml(eyebrow)}</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></div>
      ${actions ? `<div class="heading-actions">${actions}</div>` : ""}
    </header>`;
}

function renderDashboard() {
  const { dashboard } = state.data;
  const lifecycle = state.data.monthLifecycle;
  const { budget, savings, receivables } = dashboard;
  const { goal } = state.data;
  const pendingReimbursements = Number(budget.pendingReimbursements || 0);
  const hasPendingReimbursements = pendingReimbursements > 0;
  const gap = Math.max(0, budget.targetGap);
  const availableTone = budget.cashDeficit > 0 ? "tone-negative" : "tone-positive";
  const savingsTone = budget.cashDeficit > 0 ? "tone-negative" : budget.projectedSavings >= budget.savingsTarget ? "tone-positive" : "tone-warning";
  const savingsPlanDetail = gap > 0
    ? `projeção atual: ${money(budget.projectedSavings)}`
    : `${money(budget.projectedSavings)} se não gastar mais`;
  const goalDate = goal.projection.projectedMonth ? monthLabel(goal.projection.projectedMonth) : "Sem previsão";
  const configuredNetSalary = Number(dashboard.settings.net_salary ?? dashboard.settings.salary);
  const extraIncome = budget.totalIncome - configuredNetSalary;
  const grossIncome = Number(dashboard.settings.salary) + extraIncome;
  const payrollDeductions = Math.max(0, Number(dashboard.settings.salary) - configuredNetSalary);
  const incomeAfterDeductions = budget.totalIncome;
  const expensesAfterDeductions = budget.totalExpenses;
  const income = Math.max(1, incomeAfterDeductions);
  const expensesWidth = Math.min(100, expensesAfterDeductions / income * 100);
  const savingsWidth = Math.min(100 - expensesWidth, budget.savingsTarget / income * 100);
  const maxCategory = Math.max(...dashboard.categories.map((item) => item.amount), 1);
  const maxOutlook = Math.max(...dashboard.outlook.flatMap((item) => [item.income, item.expenses]), 1);
  const cardNames = paymentMethodChoices().filter(isCardPaymentMethod);
  const preferredCard = isCardPaymentMethod(state.data.config.default_payment_method)
    ? state.data.config.default_payment_method
    : "Cartão";
  const selectedCard = cardNames.includes(state.dashboardCardFilter)
    ? state.dashboardCardFilter
    : cardNames.includes(preferredCard) ? preferredCard : cardNames[0] || "Cartão";
  const selectedCardExpenses = dashboard.expenses
    .filter((expense) => expense.payment_method === selectedCard);
  const cardPosted = selectedCardExpenses
    .filter((expense) => expense.status === "paid")
    .reduce((sum, expense) => sum + Number(expense.amount), 0);
  const cardProjected = selectedCardExpenses
    .reduce((sum, expense) => sum + Number(expense.amount), 0);
  const cardPending = cardProjected - cardPosted;
  const cardProgress = cardProjected > 0 ? cardPosted / cardProjected : 0;
  const categories = dashboard.categories.slice(0, 7).map((item) => {
    const expense = dashboard.expenses.find((row) => row.category === item.category);
    return `
      <div class="category-row">
        <label title="${escapeHtml(item.category)}">${escapeHtml(item.category)}</label>
        <span class="bar-track"><i style="width:${item.amount / maxCategory * 100}%;--bar-color:${expense?.category_color || "#c8ee68"}"></i></span>
        <strong>${money(item.amount)}</strong>
      </div>`;
  }).join("");
  const outlook = dashboard.outlook.map((item) => `
    <div class="outlook-column" title="${monthLabel(item.month)}: entradas ${money(item.income)}, gastos ${money(item.expenses)}">
      <div class="outlook-bars">
        <i style="height:${Math.max(2, item.expenses / maxOutlook * 100)}%"></i>
        <i style="height:${Math.max(2, item.income / maxOutlook * 100)}%"></i>
      </div>
      <label>${monthLabel(item.month, "short")}</label>
    </div>`).join("");
  const actionMessage = budget.cashDeficit > 0
    ? `Os gastos superam as entradas em ${money(budget.cashDeficit)}. Para voltar a zero, reduza compromissos ou registre novas entradas.`
    : gap > 0
    ? `Para guardar ${money(budget.savingsTarget)}, ainda faltam ${money(gap)}. Qualquer gasto novo aumenta essa diferença.`
    : `Você planejou economizar ${money(budget.savingsTarget)}. Se nenhum gasto novo entrar, sobram ${money(budget.projectedSavings)}; ${money(budget.availableToSpend)} ainda podem ser usados sem reduzir a meta.`;
  const spendingTitle = budget.cashDeficit > 0
    ? "Você não pode gastar mais este mês."
    : budget.availableToSpend <= 0
      ? "Você não pode gastar mais sem reduzir sua meta."
      : `Você pode gastar ${money(budget.availableToSpend)}.`;
  const spendingDescription = hasPendingReimbursements
    ? `Previsão após salário líquido, gastos e meta de economia. Considera ${money(pendingReimbursements)} de reembolsos ainda a receber neste mês.`
    : budget.cashDeficit > 0
    ? `Seus gastos já ultrapassam suas entradas em ${money(budget.cashDeficit)}. Para voltar ao zero, reduza compromissos ou registre uma entrada real.`
    : budget.availableToSpend <= 0
      ? `Todo o valor disponível já está comprometido com gastos e com a meta de economizar ${money(budget.savingsTarget)}.`
      : "Este é o saldo livre depois de salário, entradas, compromissos e da meta de economia. Use Novo lançamento, no topo, para registrar um gasto ou uma entrada.";
  const closureNotice = lifecycle.status === "closed" ? `
    <div class="month-status-banner closed">
      <div><span class="eyebrow">Mês fechado</span><strong>Retrato preservado em ${dateTimeLabel(lifecycle.closedAt)}.</strong><small>Os valores abaixo não mudam até que você reabra o mês em Configurações.</small></div>
      <button class="ghost-button" data-action="go-next-month" data-month="${lifecycle.nextMonth}">Ir para ${escapeHtml(monthLabel(lifecycle.nextMonth, "short"))}</button>
    </div>` : "";

  return `
    <section class="page">
      ${pageHeading(
        monthLabel(state.month),
        spendingTitle,
        lifecycle.status === "closed"
          ? "Este é o retrato preservado no fechamento. Reabra o mês em Configurações se precisar corrigir alguma informação."
          : spendingDescription,
      )}
      ${closureNotice}

      <div class="metric-strip">
        ${metric("Pode gastar", money(budget.availableToSpend), `sem reduzir a meta de ${money(budget.savingsTarget)}`, availableTone,
          hasPendingReimbursements ? `Considera ${money(pendingReimbursements)} a receber` : "", "spend")}
        ${metric("Economia planejada", money(budget.savingsTarget), savingsPlanDetail, savingsTone, "", "savings")}
        ${metric("Total investido", money(savings.total), `${savings.accounts.length} caixinhas · ${(savings.investments || []).length} ativos`, "tone-positive", "", "invested")}
        ${metric("A receber no mês", money(receivables.dueThisMonth), `${money(receivables.outstanding)} no total`, receivables.dueThisMonth ? "tone-warning" : "", "", "receivables")}
        ${metric(goalLabel(goal.target_amount, state.valuesHidden), goalDate, durationLabel(goal.projection.months), "", "", "goal")}
      </div>

      <div class="dashboard-grid">
        <article class="panel">
          <div class="panel-header">
            <div><span class="eyebrow">Orçamento do mês</span>${helpHeading('budget', hasPendingReimbursements ? "Entradas previstas no mês" : "Renda após descontos")}<p>${hasPendingReimbursements
              ? `${money(configuredNetSalary)} de salário líquido + ${money(extraIncome - pendingReimbursements)} de outras entradas + ${money(pendingReimbursements)} de reembolsos a receber.`
              : `${money(grossIncome)} em entradas brutas menos ${money(payrollDeductions)} de desconto do salário.`}</p></div>
            <div class="panel-value"><strong>${money(incomeAfterDeductions)}</strong><small>${hasPendingReimbursements ? "inclui reembolsos previstos" : "após descontos"}</small></div>
          </div>
          <div class="budget-track" aria-label="Composição do orçamento">
            <span class="budget-expenses" style="width:${expensesWidth}%"></span>
            <span class="budget-savings" style="width:${savingsWidth}%"></span>
            ${budget.cashDeficit > 0 ? `<span class="budget-over" style="width:${Math.min(12, budget.cashDeficit / income * 100)}%"></span>` : ""}
          </div>
          <div class="budget-legend">
            <div class="legend-item"><span>Demais gastos</span><strong>${money(expensesAfterDeductions)}</strong></div>
            <div class="legend-item"><span>Meta de economia</span><strong>${money(budget.savingsTarget)}</strong></div>
            <div class="legend-item"><span>${hasPendingReimbursements ? "Outras entradas previstas" : "Entradas extras"}</span><strong>${money(extraIncome)}</strong></div>
          </div>
          <div class="callout ${hasPendingReimbursements || gap ? "" : "positive"}">${escapeHtml(actionMessage)}${hasPendingReimbursements
            ? `<br>Sem os reembolsos pendentes, você pode gastar ${money(budget.availableWithoutPendingReimbursements)}. Eles já estão incluídos nesta previsão; a fatura continua pelo valor integral.`
            : ""}</div>
        </article>

        <article class="panel">
          <div class="panel-header">
            <div><span class="eyebrow">Cartão</span>${helpHeading('card', `Fatura ${selectedCard}`)}<p>O que já apareceu na fatura e o que ainda está previsto em ${monthLabel(state.month)}.</p></div>
            <label class="card-selector"><span>Ver cartão</span><select data-dashboard-card>${cardNames.map((name) => `<option value="${escapeHtml(name)}" ${name === selectedCard ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}</select></label>
          </div>
          <div class="card-meter">
            <div class="progress-ring" style="--progress:${Math.min(1, Math.max(0, cardProgress))};--ring-color:var(--accent)">
              <div class="progress-ring-content"><strong>${Math.round(cardProgress * 100)}%</strong><small>na fatura</small></div>
            </div>
            <div class="card-meter-copy">
              <dl>
                <div><dt>Já caiu na fatura</dt><dd>${money(cardPosted)}</dd></div>
                <div><dt>Ainda previsto</dt><dd>${money(cardPending)}</dd></div>
                <div><dt>Total previsto</dt><dd>${money(cardProjected)}</dd></div>
              </dl>
            </div>
          </div>
        </article>

        <article class="panel">
          <div class="panel-header"><div><span class="eyebrow">Composição</span>${helpHeading('categories', 'Maiores blocos de gasto')}<p>Valores brutos, inclusive itens reembolsáveis.</p></div></div>
          <div class="category-bars">${categories || `<div class="empty-state">Nenhum gasto neste mês.</div>`}</div>
        </article>

        <article class="panel">
          <div class="panel-header"><div><span class="eyebrow">Próximos meses</span>${helpHeading('outlook', 'Entradas e compromissos')}<p>Cinza: gastos. Verde: entradas.</p></div></div>
          <div class="outlook-chart">${outlook}</div>
        </article>
      </div>
      <p class="source-note">Seus lançamentos ficam no banco local deste computador. Comece configurando seu orçamento em Configurações.</p>
    </section>`;
}

function isCardExpense(item) {
  return item.rowType === "expense" && isCardPaymentMethod(item.payment_method);
}

function isCardPaymentMethod(paymentMethod) {
  return Boolean(paymentMethod) && !["conta", "dinheiro", "folha"].includes(normalizedText(paymentMethod));
}

function movementStatusBadge(item) {
  if (item.rowType === "income") {
    return `<span class="badge ${item.status === "received" ? "paid" : "pending"}">${item.status === "received" ? "Recebido" : "A receber"}</span>`;
  }
  if (isCardExpense(item)) {
    return `<span class="badge ${item.status === "paid" ? "paid" : "pending"}">${item.status === "paid" ? "Na fatura" : "Aguardando fatura"}</span>`;
  }
  return `<span class="badge ${item.status === "paid" ? "paid" : "pending"}">${item.status === "paid" ? "Pago" : "Em aberto"}</span>`;
}

function expenseToggleLabel(item) {
  if (isCardExpense(item)) return item.status === "paid" ? "Retirar da fatura" : "Caiu na fatura";
  return item.status === "paid" ? "Desfazer pagamento" : "Marcar pago";
}

function normalizedText(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

function movementFilterLabels() {
  const f = state.movementFilters;
  return Object.entries({
    description: f.description ? `Descrição: ${f.description}` : '',
    card: f.card !== 'all' ? `Cartão / forma: ${f.card}` : '',
    person: f.person !== 'all' ? `Pessoa: ${f.person === 'none' ? 'Sem pessoa' : f.person}` : '',
    status: { open: 'Status: Em aberto', realized: 'Status: Confirmados' }[f.status],
    nature: { expense: 'Gastos', income: 'Entradas' }[f.nature],
    kind: f.kind !== 'all' ? kindLabels[f.kind] : '',
    installmentStage: { last: 'Última parcela', ending: 'Terminando: até 2 parcelas após a atual' }[f.installmentStage],
  }).filter(([, label]) => label);
}

function movementOptions(choices, value) {
  return choices.map(([key, label]) => `<option value="${escapeHtml(key)}" ${value === key ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
}

function compactMovementFilterLabel(key, label) {
  if (key === 'card') return state.movementFilters.card;
  if (key === 'person') return state.movementFilters.person === 'none' ? 'Sem pessoa' : state.movementFilters.person;
  if (key === 'status') return state.movementFilters.status === 'open' ? 'Em aberto' : 'Confirmados';
  if (key === 'installmentStage' && state.movementFilters.installmentStage === 'ending') return 'Terminando (até 2 após esta)';
  return label;
}

function movementOverflow(item, contents) {
  const id = `movement-actions-${item.rowType}-${item.id}`;
  return `<button class="ghost-button compact-button movement-more" popovertarget="${id}" data-action="position-movement-menu" aria-label="Mais ações de ${escapeHtml(item.description)}">⋯</button><div id="${id}" popover class="movement-action-menu" aria-label="Ações de ${escapeHtml(item.description)}">${contents}</div>`;
}

function movementKindBadge(item) {
  const progress = installmentProgress(item);
  return `<div class="movement-kind"><span class="badge ${item.kind === 'installment' ? 'reimbursable' : ''}">${escapeHtml(kindLabels[item.kind])}${item.installment_number ? ` ${item.installment_number}/${item.installment_count}` : ''}</span>${progress?.label ? `<small class="installment-progress installment-progress--${progress.tone}">${progress.label}</small>` : ''}</div>`;
}

function movementViewSwitch() {
  return `<div class="movement-view-switch" role="group" aria-label="Visão dos lançamentos">
    <button class="${state.movementView === 'details' ? 'secondary-button' : 'ghost-button'} compact-button" data-action="movement-view" data-view="details" aria-pressed="${state.movementView === 'details'}">Lançamentos</button>
    <button class="${state.movementView === 'payments' ? 'secondary-button' : 'ghost-button'} compact-button" data-action="movement-view" data-view="payments" aria-pressed="${state.movementView === 'payments'}">Controle de pagamentos</button></div>`;
}

function renderPaymentLedger() {
  const { months, rows } = state.data.paymentLedger;
  const total = (month, field) => rows.reduce((sum, row) => sum + Math.round((row.cells[month]?.[field] || 0) * 100), 0) / 100;
  const cellHtml = (row, month) => {
    const cell = row.cells[month];
    if (!cell) return '<td class="payment-empty">—</td>';
    const label = cell.credit > 0 ? `Crédito ${money(cell.credit)}` : cell.settled ? 'Pago' : cell.paid > 0 ? `Falta ${money(cell.pending)}` : 'A pagar';
    return `<td><button class="payment-check ${cell.settled ? 'settled' : cell.paid > 0 ? 'partial' : ''}" data-action="ledger-payment" data-key="${escapeHtml(row.key)}" data-month="${month}" data-total="${cell.total}" data-paid="${cell.settled}" ${cell.closed || (cell.total === 0 && cell.paid === 0) ? 'disabled' : ''} aria-label="${escapeHtml(`${row.name}, ${monthLabel(month)}: total ${money(cell.total)}, pago ${money(cell.paid)}, restante ${money(cell.pending)}${cell.closed ? '. Mês fechado' : cell.invoiceClosed ? '. Fatura fechada' : ''}${row.card ? '. Ver opções da fatura' : ''}`)}">
      ${cell.settled || cell.paid > 0 ? `<span class="payment-check-icon" aria-hidden="true">${cell.settled ? '✓' : '◐'}</span>` : ''}<span><strong>${money(cell.total)}</strong><small>${label}${cell.closed ? ' · mês fechado' : cell.invoiceClosed ? ' · fechada' : ''}</small></span></button></td>`;
  };
  return `<section class="page payment-page">${pageHeading('Contas do mês', 'Controle de pagamentos.', 'Faturas e contas lado a lado. Clique em uma célula para registrar pagamentos ou fechar a fatura. Os totais incluem gastos previstos.')}
    <div class="payment-toolbar">${movementViewSwitch()}
    <div class="payment-period"><button class="ghost-button compact-button" data-action="payment-period" data-step="-6">← 6 meses</button><span>${escapeHtml(monthLabel(months[0], 'short'))} — ${escapeHtml(monthLabel(months.at(-1), 'short'))}</span><button class="ghost-button compact-button" data-action="payment-period" data-step="6">6 meses →</button></div>
    </div>
    <div class="table-wrap payment-table-wrap"><table class="data-table payment-table"><thead><tr><th>Conta / cartão</th>${months.map(month => `<th>${escapeHtml(monthLabel(month, 'short'))}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr><th scope="row"><strong>${escapeHtml(row.name)}</strong></th>${months.map(month => cellHtml(row, month)).join('')}</tr>`).join('') || '<tr><td colspan="7">Nenhuma conta neste período.</td></tr>'}</tbody>
    <tfoot>${[['total', 'Total'], ['paid', 'Total pago'], ['pending', 'Ainda a pagar'], ...(months.some(month => total(month, 'credit') > 0) ? [['credit', 'Créditos em cartões']] : [])].map(([field, label]) => `<tr class="payment-total-${field}"><th scope="row">${label}</th>${months.map(month => `<td>${money(total(month, field))}</td>`).join('')}</tr>`).join('')}</tfoot></table></div>
    <p class="payment-help">Pagamento de cartão só abate o restante aqui, sem criar entrada ou novo gasto. “Fechar fatura” bloqueia alterações naquele cartão e mês; ainda é possível pagar. Para cadastrar uma conta, use Novo lançamento → Conta.</p>
  </section>`;
}

function renderMovements() {
  if (state.movementView === 'payments') return renderPaymentLedger();
  const { expenses, incomes } = state.data.dashboard;
  const closed = state.data.monthLifecycle.status === "closed";
  const paymentMethods = [...new Set(state.data.expenseTemplates.map((item) => item.payment_method).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, "pt-BR"));
  const people = state.data.people.map((person) => person.name).sort((left, right) => left.localeCompare(right, "pt-BR"));
  const f = state.movementFilters;
  const activeFilters = movementFilterLabels();
  const advancedCount = ['person', 'status', 'nature', 'kind', 'installmentStage'].filter(key => f[key] !== 'all').length;
  const presets = state.data.movementPresets || [];
  const selectedPreset = presets.find(preset => JSON.stringify(normalizeMovementFilters(preset.filters)) === JSON.stringify(normalizeMovementFilters(f)));
  if (f.card !== 'all' && !paymentMethods.includes(f.card)) paymentMethods.push(f.card);
  if (!['all', 'none'].includes(f.person) && !people.includes(f.person)) people.push(f.person);
  const rows = [
    ...expenses.map((item) => ({ ...item, rowType: "expense", sortDate: `${state.month}-01` })),
    ...incomes.map((item) => ({ ...item, rowType: "income", sortDate: item.date, linked_people: [] })),
  ].filter(item => matchesMovement(item, f))
    .sort((a, b) => b.sortDate.localeCompare(a.sortDate) || b.id - a.id);
  const expenseTotal = rows
    .filter((item) => item.rowType === "expense")
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const incomeTotal = rows
    .filter((item) => item.rowType === "income")
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const hasExpenses = expenseTotal > 0;
  const hasIncomes = incomeTotal > 0;
  const summaryLabel = hasExpenses && hasIncomes
    ? "Saldo filtrado"
    : hasExpenses
      ? "Total de gastos"
      : hasIncomes
        ? "Total de entradas"
        : "Soma total";
  const summaryAmount = hasExpenses && hasIncomes ? incomeTotal - expenseTotal : expenseTotal + incomeTotal;
  const summaryTone = hasExpenses && hasIncomes
    ? summaryAmount < 0 ? "tone-negative" : summaryAmount > 0 ? "tone-positive" : ""
    : hasExpenses ? "tone-negative" : hasIncomes ? "tone-positive" : "";
  const summaryValue = hasExpenses && hasIncomes ? money(summaryAmount, { sign: true }) : money(summaryAmount);
  const body = rows.map((item) => item.rowType === "expense" ? `
    <tr>
      <td class="table-primary"><strong>${escapeHtml(item.description)}</strong><small>${escapeHtml(item.category)}${item.reimbursable ? " · reembolsável" : ""}</small></td>
      <td>${escapeHtml(item.payment_method || "—")}</td>
      <td>${item.linked_people?.length ? escapeHtml(item.linked_people.join(", ")) : "—"}</td>
      <td>${movementKindBadge(item)}</td>
      <td>${movementStatusBadge(item)}</td>
      <td class="amount tone-negative">− ${money(item.amount)}</td>
      <td>${closed ? `<span class="badge locked">Fechado</span>` : `<div class="row-actions">
        <button class="ghost-button compact-button" data-action="edit-expense" data-id="${item.id}">Editar</button>
        <button class="ghost-button compact-button" data-action="toggle-expense" data-id="${item.id}" data-status="${item.status === 'paid' ? 'planned' : 'paid'}" data-card="${isCardExpense(item)}">${expenseToggleLabel(item)}</button>
        ${movementOverflow(item, `<button class="danger-button" data-action="archive-expense" data-id="${item.id}">Arquivar</button>`)}
      </div>`}</td>
    </tr>` : `
    <tr>
      <td class="table-primary"><strong>${escapeHtml(item.description)}</strong><small>${escapeHtml(kindLabels[item.kind] || "Entrada")}${item.destination_account ? ` · ${escapeHtml(item.destination_account)}` : ""}</small></td>
      <td>—</td>
      <td>—</td>
      <td><span class="badge paid">Entrada</span></td>
      <td>${movementStatusBadge(item)}</td>
      <td class="amount tone-positive">+ ${money(item.amount)}</td>
      <td>${closed ? `<span class="badge locked">Fechado</span>` : `<div class="row-actions"><button class="ghost-button compact-button" data-action="edit-income" data-id="${item.id}">Editar</button>${item.status === "planned" ? `<button class="ghost-button compact-button" data-action="receive-income" data-id="${item.id}">Marcar recebido</button>` : ""}${movementOverflow(item, `<button class="danger-button" data-action="delete-income" data-id="${item.id}">Excluir</button>`)}</div>`}</td>
    </tr>`).join("");

  return `
    <section class="page">
      ${pageHeading("Controle mensal", `Lançamentos de ${monthLabel(state.month)}.`, closed ? "Este mês está fechado. A lista abaixo é o retrato preservado no fechamento." : "Consulte seus gastos e entradas. Nos cartões, confirme o que já caiu na fatura.", closed ? `<button class="ghost-button" data-action="open-settings">Ver fechamento</button>` : '')}
      ${movementViewSwitch()}
      <div class="movement-filter-grid movement-primary-filters">
        <label class="movement-filter-field movement-search"><span>Descrição</span><input data-movement-filter="description" value="${escapeHtml(f.description)}" placeholder="Buscar lançamento…" /></label>
        <label class="movement-filter-field"><span>Cartão / forma</span><select data-movement-filter="card">${movementOptions([['all', 'Todos'], ...paymentMethods.map(method => [method, method])], f.card)}</select></label>
        <button class="ghost-button" data-action="toggle-movement-filters" aria-expanded="${state.movementFiltersExpanded}" aria-controls="movement-extra-filters">${state.movementFiltersExpanded ? 'Menos filtros' : 'Mais filtros'}${advancedCount ? ` (${advancedCount})` : ''}</button>
      </div>
      <div id="movement-extra-filters" class="movement-extra-filters" ${state.movementFiltersExpanded ? '' : 'hidden'}>
        <label class="movement-filter-field"><span>Pessoa</span><select data-movement-filter="person">${movementOptions([['all', 'Todas'], ['none', 'Sem pessoa'], ...people.map(person => [person, person])], f.person)}</select></label>
        <label class="movement-filter-field"><span>Status</span><select data-movement-filter="status">${movementOptions([['all', 'Todos'], ['open', 'Em aberto'], ['realized', 'Confirmados']], f.status)}</select></label>
        <label class="movement-filter-field"><span>Gastos / entradas</span><select data-movement-filter="nature">${movementOptions([['all', 'Todos'], ['expense', 'Gastos'], ['income', 'Entradas']], f.nature)}</select></label>
        <label class="movement-filter-field"><span>Recorrência do gasto</span><select data-movement-filter="kind" ${f.nature === 'income' ? 'disabled' : ''}>${movementOptions([['all', 'Todas'], ['fixed', 'Fixo mensal'], ['installment', 'Parcelado'], ['one_time', 'Só neste mês']], f.kind)}</select></label>
        <label class="movement-filter-field"><span>Fim do parcelamento</span><select data-movement-filter="installmentStage" ${f.nature === 'income' || !['all', 'installment'].includes(f.kind) ? 'disabled' : ''}>${movementOptions([['all', 'Todos'], ['last', 'Última parcela'], ['ending', 'Terminando — até 2 após a atual']], f.installmentStage)}</select></label>
      </div>
      ${activeFilters.length ? `<div class="movement-active-filters" aria-label="Filtros ativos">${activeFilters.map(([key, label]) => `<button class="filter-chip" data-action="remove-movement-filter" data-filter="${key}" title="${escapeHtml(label)}" aria-label="Remover filtro ${escapeHtml(label)}"><span class="filter-chip-label">${escapeHtml(compactMovementFilterLabel(key, label))}</span><span class="filter-chip-remove" aria-hidden="true">×</span></button>`).join('')}<button class="movement-clear-filters" data-action="clear-movement-filters" aria-label="Limpar filtros">Limpar</button></div>` : ''}
      <div class="movement-toolbar">
        <div class="movement-saved-filters">
          ${presets.length ? `<label class="movement-filter-field"><span>Meus filtros salvos</span><select data-movement-preset><option value="">${selectedPreset ? 'Escolher combinação' : 'Escolher combinação…'}</option>${movementOptions(presets.map(preset => [preset.id, preset.name]), selectedPreset?.id)}</select></label>` : ''}
          <button class="ghost-button compact-button" data-action="save-movement-filter" ${activeFilters.length ? '' : 'disabled'} title="Salva os filtros atuais para usar em qualquer mês">Salvar combinação</button>
          ${presets.length ? '<button class="ghost-button compact-button" data-action="manage-movement-filters">Gerenciar</button>' : ''}
        </div>
        <div class="movement-summary" aria-live="polite">
          <div><span>Registros</span><strong>${rows.length}</strong></div>
          <div><span>${escapeHtml(summaryLabel)}</span><strong class="${summaryTone}">${escapeHtml(summaryValue)}</strong></div>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table movement-table">
          <thead><tr><th>Descrição</th><th>Cartão / forma</th><th>Pessoa</th><th>Tipo</th><th>Status</th><th>Valor</th><th><span class="sr-only">Ações</span></th></tr></thead>
          <tbody>${body || `<tr><td colspan="7"><div class="empty-state"><strong>Nenhum lançamento encontrado.</strong><span>Revise os filtros ou adicione um novo lançamento.</span></div></td></tr>`}</tbody>
        </table>
      </div>
    </section>`;
}

function renderPeople() {
  const hiddenCount = state.data.people.filter(person => person.hidden).length;
  const people = state.data.people.filter(person => Boolean(person.hidden) === state.showHiddenPeople).sort((left, right) =>
    left.name.localeCompare(right.name, "pt-BR"));
  const months = Array.from({ length: 6 }, (_, index) => shiftMonth(state.month, index));
  const tables = people.map((person) => {
    const rows = person.receivables.map((receivable) => {
      const overdueInstallments = receivable.installments
        .filter((installment) => installment.due_month < state.month && installment.status !== "paid");
      const overdue = overdueInstallments.reduce((sum, installment) => sum + installment.outstanding, 0);
      const cells = months.map((month) => {
        const installment = receivable.installments.find((item) => item.due_month === month);
        if (!installment) return `<td class="ledger-empty">—</td>`;
        const parcelLabel = `parcela ${installment.installment_number}/${installment.installment_total}`;
        if (installment.status === "paid") return `<td><button class="ledger-paid ledger-paid-button" data-action="manage-installment-payments" data-id="${installment.id}">${money(installment.paid_amount)}<small>${parcelLabel} · recebido · ajustar</small></button></td>`;
        if (installment.status === "partial") return `<td><div class="ledger-payment-stack"><button class="ledger-payment" data-action="pay-installment" data-id="${installment.id}">${money(installment.outstanding)}<small>${parcelLabel} · registrar restante</small></button><button class="ledger-correction" data-action="manage-installment-payments" data-id="${installment.id}">${money(installment.paid_amount)} já recebido · corrigir</button></div></td>`;
        return `<td><button class="ledger-payment" data-action="pay-installment" data-id="${installment.id}">${money(installment.outstanding)}<small>${parcelLabel} · registrar recebimento</small></button></td>`;
      }).join("");
      return `<tr>
        <td class="table-primary"><div class="ledger-item-title"><strong>${escapeHtml(receivable.description)}</strong><button data-action="edit-receivable" data-id="${receivable.id}">Editar item</button></div><small>${receivable.linked_expense ? `Vinculado: ${escapeHtml(receivable.linked_expense)}` : "Sem gasto vinculado"} · ${receivable.installments.length} ${receivable.installments.length === 1 ? "parcela" : "parcelas"}</small></td>
        <td class="amount ${overdue ? "tone-negative" : ""}">${overdue ? `<button class="ledger-payment overdue" data-action="pay-installment" data-id="${overdueInstallments[0].id}">${money(overdue)}<small>receber mais antiga</small></button>` : "—"}</td>
        ${cells}
      </tr>`;
    }).join("");
    const overdueTotal = person.receivables.reduce((sum, receivable) => sum + receivable.installments
      .filter((installment) => installment.due_month < state.month && installment.status !== "paid")
      .reduce((subtotal, installment) => subtotal + installment.outstanding, 0), 0);
    const totals = months.map((month) => money(person.receivables.reduce((sum, receivable) => {
      const installment = receivable.installments.find((item) => item.due_month === month);
      return sum + Number(installment?.outstanding || 0);
    }, 0))).map((value) => `<td class="amount">${value}</td>`).join("");
    return `<section class="person-ledger">
      <div class="person-ledger-head">
        <div><span class="eyebrow">${person.hidden ? "Pessoa oculta" : "Pessoa"}</span><h2>${escapeHtml(person.name)}</h2><p>${money(person.outstanding)} ainda a receber.</p></div>
        <div class="row-actions">
          <button class="ghost-button compact-button" data-action="toggle-person-visibility" data-person-id="${person.id}" aria-label="${person.hidden ? 'Reexibir' : 'Ocultar'} ${escapeHtml(person.name)}">${person.hidden ? 'Reexibir pessoa' : 'Ocultar pessoa'}</button>
          <button class="ghost-button compact-button" data-action="open-receivable" data-person-id="${person.id}">+ Adicionar item</button>
        </div>
      </div>
      <div class="table-wrap"><table class="data-table ledger-table">
        <thead><tr><th>Item</th><th>Atrasado</th>${months.map((month) => `<th>${escapeHtml(monthLabel(month, "short"))}</th>`).join("")}</tr></thead>
        <tbody>${rows || `<tr><td colspan="8"><div class="empty-state">Nenhum valor a receber.</div></td></tr>`}
          <tr class="ledger-total"><td>Total</td><td class="amount ${overdueTotal ? "tone-negative" : ""}">${overdueTotal ? money(overdueTotal) : "—"}</td>${totals}</tr>
        </tbody>
      </table></div>
    </section>`;
  }).join("");
  const outstanding = state.data.people.reduce((sum, person) => sum + Number(person.outstanding), 0);
  return `
    <section class="page">
      ${pageHeading("Contas a receber", `${money(outstanding)} ainda estão fora do seu caixa.`, "Cada pessoa tem sua própria tabela. Clique em um valor pendente para registrar o recebimento daquele mês.", `<button class="secondary-button" data-action="open-person">+ Pessoa</button><button class="primary-button" data-action="open-receivable"><span>+</span>Item a receber</button>`)}
      <div class="people-visibility-toolbar">
        <button class="ghost-button compact-button" data-action="toggle-hidden-people" aria-pressed="${state.showHiddenPeople}">${state.showHiddenPeople ? 'Voltar às pessoas visíveis' : `Pessoas ocultas (${hiddenCount})`}</button>
        <span>${state.showHiddenPeople ? 'Reexiba uma pessoa para ela voltar à lista principal. ' : ''}Ocultar só muda esta lista; os valores continuam nos totais e os registros são mantidos.</span>
      </div>
      <div class="people-ledgers">${tables || `<div class="empty-state"><strong>${state.showHiddenPeople ? 'Nenhuma pessoa oculta.' : state.data.people.length ? 'Todas as pessoas estão ocultas.' : 'Nenhuma pessoa cadastrada.'}</strong></div>`}</div>
    </section>`;
}

function renderSavings() {
  const accounts = state.data.accounts;
  const investments = state.data.investments || [];
  const accountTotal = accounts.reduce((sum, account) => sum + Number(account.balance), 0);
  const investmentTotal = investments.reduce((sum, item) => sum + item.value, 0);
  const investmentTypes = { fixed: 'Renda fixa', stock: 'Ação', fii: 'FII' };
  const report = state.data.goal.yields;
  const movements = state.data.savingsMovements;
  const yieldRow = (kind, id) => report.rows.find(row => row.kind === kind && row.id === id);
  const estimate = row => row?.rule && report.config.annual_rate != null ? money(row.income) : '—';
  const cards = accounts.map(account => {
    const row = yieldRow('account', account.id);
    const rule = row?.rule;
    const rate = rule ? `${rule.cap_amount != null && rule.cdi_percent > rule.overflow_percent ? 'Até ' : ''}${row.expired ? rule.after_percent : rule.cdi_percent}% do CDI` : 'Taxa não definida';
    return `<article class="account-card">
      <div class="account-card-head"><h3>${escapeHtml(account.name)}</h3><span class="account-dot" style="--account-color:${escapeHtml(account.color)}"></span></div>
      <strong class="account-balance">${money(account.balance)}</strong>
      <div class="account-yield-line"><span>${escapeHtml(rate)}</span><span>${estimate(row)}<small> / mês bruto</small></span></div>
      <div class="account-actions"><button class="secondary-button compact-button" data-action="open-movement" data-account-id="${account.id}">Movimentar</button><button class="ghost-button compact-button" data-action="manage-account" data-id="${account.id}" aria-label="Gerenciar ${escapeHtml(account.name)}">Gerenciar</button></div>
    </article>`;
  }).join('');
  return `<section class="page savings-page">
    <div class="portfolio-overview">
      <div class="portfolio-total"><span class="eyebrow">Patrimônio · ${escapeHtml(monthLabel(state.month, 'short'))}</span><strong>${money(accountTotal + investmentTotal)}</strong><small>Caixinhas ${money(accountTotal)} · Ativos ${money(investmentTotal)}</small></div>
      ${yieldSummary(report, money, escapeHtml)}
    </div>
    ${yieldChart(report, state.month, money, escapeHtml, state.valuesHidden)}
    <div class="portfolio-section-heading"><h2>Caixinhas</h2><button class="secondary-button compact-button" data-action="open-account">+ Caixinha</button></div>
    <div class="account-grid">${cards || '<div class="empty-state">Nenhuma caixinha cadastrada.</div>'}</div>
    <div class="portfolio-section-heading"><h2>Renda fixa, ações e FIIs</h2><button class="secondary-button compact-button" data-action="open-investment">+ Investimento</button></div>
    <div class="table-wrap portfolio-holdings"><table class="data-table"><thead><tr><th>Ativo</th><th>Tipo</th><th>Saldo</th><th>Est. / mês bruto</th><th></th></tr></thead><tbody>
      ${investments.map(item => `<tr><td class="table-primary"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.institution)}</small></td><td>${investmentTypes[item.type]}</td><td class="amount">${money(item.value)}</td><td class="amount">${estimate(yieldRow('investment', item.id))}</td><td><button class="ghost-button compact-button" data-action="manage-investment" data-id="${item.id}" aria-label="Gerenciar ${escapeHtml(item.name)}">Gerenciar</button></td></tr>`).join('') || '<tr><td colspan="5"><div class="empty-state">Nenhum investimento cadastrado.</div></td></tr>'}
    </tbody></table></div>
    <details class="portfolio-history"><summary>Histórico de movimentações <span>Até ${escapeHtml(monthLabel(state.month, 'short'))}</span></summary>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Descrição</th><th>Caixinha</th><th>Tipo</th><th>Valor</th></tr></thead><tbody>
      ${movements.length ? movements.slice(0, 30).map(item => `<tr><td>${escapeHtml(dateLabel(item.date))}</td><td class="table-primary">${escapeHtml(item.description)}</td><td>${escapeHtml(item.account_name)}</td><td>${escapeHtml(movementLabels[item.kind] || (item.kind === 'adjustment' ? 'Ajuste' : item.kind))}</td><td class="amount ${item.amount >= 0 ? 'tone-positive' : 'tone-negative'}">${money(item.amount, { sign: true })}</td></tr>`).join('') : '<tr><td colspan="5"><div class="empty-state">Nenhuma movimentação.</div></td></tr>'}
      </tbody></table></div>
    </details>
  </section>`;
}

function buildGoalChart(goal) {
  const points = goal.projection.series;
  if (points.length < 2 && !points[0]?.balance) return `<div class="empty-state">${goal.currentBalance >= goal.target_amount ? 'Meta atingida com o patrimônio atual.' : 'Defina um aporte ou evento futuro para projetar sua evolução.'}</div>`;
  const { width, height, left, right, top, bottom, targetY, coords } = goalChartLayout(points, goal.target_amount);
  const line = coords.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = `${line} L${coords.at(-1).x},${bottom} L${coords[0].x},${bottom} Z`;
  return `
    <div class="goal-chart" data-goal-scroll>
      <svg data-goal-chart style="min-width:${width}px" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" tabindex="0" role="slider" aria-label="Mês da projeção no gráfico" aria-valuemin="0" aria-valuemax="${points.length - 1}" aria-valuenow="0">
        <line class="axis" x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}"></line>
        <line class="axis" x1="${left}" y1="${targetY}" x2="${right}" y2="${targetY}" stroke-dasharray="4 5"></line>
        <path class="goal-area" d="${area}"></path>
        <path class="goal-line" d="${line}"></path>
        ${points.map((point, i) => `<g data-goal-index="${i}">
          <line class="goal-month-guide" x1="${coords[i].x}" x2="${coords[i].x}" y1="${coords[i].y + 6}" y2="${bottom + 6}"></line>
          <circle class="goal-month-dot" cx="${coords[i].x}" cy="${coords[i].y}" r="3"></circle>
          <text class="goal-point-value" x="${coords[i].x}" y="${coords[i].y - 14}" text-anchor="middle">${escapeHtml(money(point.balance))}</text>
          <text class="goal-month-label" x="${coords[i].x}" y="${bottom + 26}" text-anchor="middle">${escapeHtml(new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(new Date(`${point.month}-15T12:00:00`)))}</text>
          <text class="goal-year-label" x="${coords[i].x}" y="${bottom + 45}" text-anchor="middle">${point.month.slice(0, 4)}</text>
        </g>`).join('')}
        <text class="goal-target-label" x="${left}" y="20">Meta: ${escapeHtml(money(goal.target_amount))}</text>
        <line data-goal-cursor x1="${coords[0].x}" x2="${coords[0].x}" y1="${top}" y2="${bottom}" stroke="var(--accent, #c8ee67)" stroke-dasharray="3 4"></line>
        <circle data-goal-dot cx="${coords[0].x}" cy="${coords[0].y}" r="5" fill="#c8ee67"></circle>
        <g data-goal-tooltip class="goal-chart-tooltip" pointer-events="none">
          <rect width="208" height="66" rx="9"></rect>
          <text data-goal-tooltip-month x="14" y="25"></text>
          <text data-goal-tooltip-value x="14" y="48"></text>
        </g>
      </svg>
    </div>`;
}

function inspectGoalMonth(index, reveal = false) {
  const goal = state.data.goal;
  const points = goal.projection.series;
  const point = points[Math.max(0, Math.min(points.length - 1, index))];
  if (!point) return;
  state.goalSelectedMonth = point.month;
  const i = points.indexOf(point);
  const layout = goalChartLayout(points, goal.target_amount);
  const { x, y } = layout.coords[i];
  const svg = app.querySelector('[data-goal-chart]');
  const scroll = app.querySelector('[data-goal-scroll]');
  if (svg && scroll) {
    const scale = svg.getBoundingClientRect().width / layout.width;
    if (reveal) scroll.scrollLeft = x * scale - scroll.clientWidth / 2;
    const visibleLeft = scroll.scrollLeft / scale;
    const visibleRight = (scroll.scrollLeft + scroll.clientWidth) / scale;
    const tooltip = svg.querySelector('[data-goal-tooltip]');
    const preferredX = x + 18 + 208 <= visibleRight ? x + 18 : x - 226;
    const tooltipX = Math.max(visibleLeft + 6, Math.min(visibleRight - 214, preferredX));
    const tooltipY = Math.min(layout.bottom - 70, y + 20);
    tooltip.setAttribute('transform', `translate(${tooltipX},${tooltipY})`);
    tooltip.style.visibility = x >= visibleLeft && x <= visibleRight ? 'visible' : 'hidden';
    svg.querySelector('[data-goal-tooltip-month]').textContent = monthLabel(point.month);
    svg.querySelector('[data-goal-tooltip-value]').textContent = money(point.balance);
    svg.setAttribute('aria-valuenow', i);
    svg.setAttribute('aria-valuetext', `${monthLabel(point.month)}: ${money(point.balance)}`);
    svg.querySelectorAll('[data-goal-index]').forEach(group => group.classList.toggle('is-selected', Number(group.dataset.goalIndex) === i));
  }
  const cursor = app.querySelector('[data-goal-cursor]');
  cursor?.setAttribute('x1', x); cursor?.setAttribute('x2', x);
  const dot = app.querySelector('[data-goal-dot]');
  dot?.setAttribute('cx', x); dot?.setAttribute('cy', y);
  const output = app.querySelector('[data-goal-value]');
  if (output) output.textContent = `${monthLabel(point.month)} · ${money(point.balance)}`;
  const input = app.querySelector('[data-goal-month]');
  if (input) input.value = point.month;
  app.querySelectorAll('[data-projection-month]').forEach(row => row.classList.toggle('selected-month', row.dataset.projectionMonth === point.month));
}

function inspectGoalPointer(event) {
  const svg = event.target.closest('[data-goal-chart]');
  if (!svg) return;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const layout = goalChartLayout(state.data.goal.projection.series, state.data.goal.target_amount);
  inspectGoalMonth(Math.round((point.x - layout.left) / (layout.right - layout.left) * (state.data.goal.projection.series.length - 1)));
}
app.addEventListener('pointermove', inspectGoalPointer);
app.addEventListener('pointerdown', inspectGoalPointer);
window.addEventListener('resize', () => {
  if (state.view === 'goal' && state.data) inspectGoalMonth(state.data.goal.projection.series.findIndex(point => point.month === state.goalSelectedMonth));
});

app.addEventListener('keydown', event => {
  if (!event.target.matches('[data-goal-chart]')) return;
  const last = state.data.goal.projection.series.length - 1;
  const current = Number(event.target.getAttribute('aria-valuenow'));
  const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: last }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  inspectGoalMonth(next, true);
});

app.addEventListener('scroll', event => {
  if (event.target.matches?.('[data-goal-scroll]')) inspectGoalMonth(state.data.goal.projection.series.findIndex(point => point.month === state.goalSelectedMonth));
}, true);

app.addEventListener('change', event => {
  if (!event.target.matches('[data-goal-month]')) return;
  const index = state.data.goal.projection.series.findIndex(point => point.month === event.target.value);
  if (index >= 0) {
    event.target.setCustomValidity('');
    inspectGoalMonth(index, true);
    app.querySelector('.selected-month')?.scrollIntoView({ block: 'nearest' });
  } else {
    event.target.setCustomValidity('Escolha um mês dentro do período projetado.');
    event.target.reportValidity();
  }
});

function goalCalculation(event, goal) {
  if (!event.calculation_notes) return '';
  return `<details class="goal-calculation"><summary>Ver cálculo e premissas</summary>
    ${state.valuesHidden ? '<p>Mostre os valores para consultar a memória de cálculo.</p>' : `<div class="goal-calculation-text">${escapeHtml(event.calculation_notes)}</div>`}
    ${event.planned_total == null ? '' : `<p><strong>Total adotado: ${money(event.planned_total)}</strong><br>Aporte mensal incluído: ${money(Math.min(goal.monthly_contribution, event.planned_total))} + complemento: ${money(event.amount)}. Outros aportes extras do mesmo mês são somados separadamente.</p>`}
  </details>`;
}

function renderGoal() {
  const goal = state.data.goal;
  const points = goal.projection.series;
  const selected = points.find(point => point.month === state.goalSelectedMonth) || points[0];
  state.goalSelectedMonth = selected.month;
  const projected = goal.projection.projectedMonth ? monthLabel(goal.projection.projectedMonth) : 'Sem previsão';
  const table = `<div class="table-wrap goal-month-table"><table class="data-table"><caption>Projeção mês a mês. O mês de referência soma ao saldo registrado os aportes ainda planejados para ele, sem estimar rendimento nesse mês.</caption><thead><tr><th scope="col">Mês</th><th scope="col">Saldo inicial</th><th scope="col">Aporte mensal</th><th scope="col">Aportes extras</th><th scope="col">Rendimento estimado</th><th scope="col">Saldo final</th></tr></thead><tbody>${projectionRows(points).map(row => `<tr data-projection-month="${row.month}" class="${row.month === selected.month ? 'selected-month' : ''}"><th scope="row">${escapeHtml(monthLabel(row.month, 'short'))}${row.initial ? '<small>Referência</small>' : ''}</th><td class="amount">${money(row.opening)}</td><td class="amount">${money(row.contribution)}</td><td class="amount">${money(row.extra)}</td><td class="amount">${row.initial ? '—' : money(row.interest)}</td><td class="amount"><strong>${money(row.closing)}</strong></td></tr>`).join('')}</tbody></table></div>`;
  const futureEvents = goal.events.filter(event => event.month >= state.month && event.status === 'planned');
  return `<section class="page goal-page">
    ${pageHeading('Planejamento patrimonial', `Meta de ${money(goal.target_amount)}.`, `Saldos de referência: ${monthLabel(state.month)}. Caixinhas e investimentos compõem o patrimônio inicial.`)}
    <section class="goal-workspace" aria-label="Projeção patrimonial">
      <div class="goal-overview">
        <div class="goal-current"><span>Patrimônio atual</span><strong>${money(goal.currentBalance)}</strong></div>
        <div><span>Falta para a meta</span><strong>${money(Math.max(0, goal.target_amount - goal.currentBalance))}</strong></div>
        <div><span>Previsão de chegada</span><strong>${escapeHtml(projected)}</strong><small>${durationLabel(goal.projection.months)}</small></div>
      </div>
      <div class="goal-workspace-toolbar">
        <div class="goal-view-switch" role="group" aria-label="Visualização da projeção"><button class="filter-button ${state.goalProjectionView === 'chart' ? 'active' : ''}" data-action="goal-view" data-view="chart" aria-pressed="${state.goalProjectionView === 'chart'}">Gráfico</button><button class="filter-button ${state.goalProjectionView === 'table' ? 'active' : ''}" data-action="goal-view" data-view="table" aria-pressed="${state.goalProjectionView === 'table'}">Mês a mês</button></div>
        <div class="heading-actions"><button class="ghost-button compact-button" data-action="open-goal-history">Histórico das caixinhas</button><button class="secondary-button compact-button" data-action="open-goal-settings">Ajustar projeção</button></div>
      </div>
      <div class="goal-assumptions">${money(goal.monthly_contribution)} por mês · ${(goal.monthly_rate * 100).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}% a.m.${goal.effective_rate_mode === 'portfolio' ? ' equivalente hoje · carteira automática, estimativa bruta' : ' · taxa manual'} · aportes extras conforme o planejamento abaixo</div>${goal.effective_rate_mode === 'portfolio' ? `<p class="form-note">Faixas e vencimentos são recalculados mês a mês. Novos aportes: ${goal.yields.config.new_money_percent}% do CDI. ${goal.yields.unconfigured.length ? 'Ativos sem taxa configurada rendem zero na simulação.' : ''}</p>` : ''}
      <div class="goal-inspector"><label>Consultar mês da projeção<input data-goal-month aria-label="Mês da projeção" type="month" min="${points[0].month}" max="${points.at(-1).month}" value="${selected.month}" /></label><output class="${state.goalProjectionView === 'chart' ? 'sr-only' : ''}" data-goal-value aria-live="polite">${escapeHtml(monthLabel(selected.month))} · ${money(selected.balance)}</output></div>
      <div class="goal-projection-body">${state.goalProjectionView === 'chart' ? buildGoalChart(goal) : table}</div>
      <p class="projection-note">${state.goalProjectionView === 'chart' ? 'Cada ponto mostra o saldo previsto, o mês e o ano. Passe o mouse, toque ou use as setas no gráfico para destacar um mês. Role para os lados para ver todo o período. ' : ''}Consultar o futuro não altera o mês de referência. Valores simulados, sem garantia de rendimento.</p>
    </section>
    <section class="goal-future-section" aria-labelledby="goal-future-title"><div class="goal-section-heading"><div><h2 id="goal-future-title">Aportes futuros</h2><p>Valores extras previstos, somados ao aporte mensal. Entram apenas na projeção, não nos saldos reais.</p></div><button class="primary-button compact-button" data-action="open-goal-event">+ Planejar aporte</button></div>
      <div class="table-wrap"><table class="data-table goal-events-table"><thead><tr><th>Quando</th><th>Descrição e cálculo</th><th>Planejado</th><th>Ações</th></tr></thead><tbody>${futureEvents.map(event => `<tr><td>${escapeHtml(monthLabel(event.month, 'short'))}</td><td>${escapeHtml(event.description)}${event.month === state.month ? '<small>Incluído na projeção deste mês</small>' : ''}${goalCalculation(event, goal)}</td><td class="amount">${money(event.planned_total ?? event.amount)}<small>${event.planned_total == null ? 'extra' : `total do mês · ${money(event.amount)} de complemento`}</small></td><td><div class="row-actions"><button class="ghost-button compact-button" data-action="edit-goal-event" data-id="${event.id}" aria-label="Editar ${escapeHtml(event.description)} em ${escapeHtml(monthLabel(event.month))}">Editar</button><button class="danger-button compact-button" data-action="delete-goal-event" data-id="${event.id}" aria-label="Excluir ${escapeHtml(event.description)} em ${escapeHtml(monthLabel(event.month))}">Excluir</button></div></td></tr>`).join('') || '<tr><td colspan="4"><div class="empty-state">Nenhum aporte futuro planejado.</div></td></tr>'}</tbody></table></div>
    </section>
    <dialog id="goal-history-dialog" class="goal-history-dialog" aria-labelledby="goal-history-title"><div data-history-content></div></dialog>
  </section>`;
}

function renderGoalHistoryContent() {
  const history = state.data.goalHistory;
  const monthHistory = history.months.find((item) => item.month === state.month) || {
    contributions: 0,
    entries: 0,
    exits: 0,
    adjustments: 0,
    net: 0,
  };
  const historyEntries = filterGoalHistory(history.entries, { account: state.goalHistoryAccount, month: state.goalHistoryMonth, kind: state.goalHistoryFilter });
  const historyRows = historyEntries.map((entry) => `
    <tr>
      <td>${escapeHtml(dateLabel(entry.date))}</td>
      <td class="table-primary"><strong>${escapeHtml(entry.description)}</strong><small>${escapeHtml(entry.account_name)}</small></td>
      <td><span class="badge ${entry.amount >= 0 ? "paid" : "pending"}">${escapeHtml(movementLabels[entry.kind] || entry.kind)}</span></td>
      <td class="amount ${entry.amount >= 0 ? "tone-positive" : "tone-negative"}">${money(entry.amount, { sign: true })}</td>
      <td class="amount">${money(entry.balance_after)}</td>
    </tr>`).join("");
  return `
      <header class="goal-dialog-heading"><div><h2 id="goal-history-title">Histórico das caixinhas</h2><p>Movimentações reais até ${escapeHtml(monthLabel(state.month))}. O saldo após cada registro é o saldo geral, antes dos filtros.</p></div><button class="ghost-button compact-button" data-action="close-goal-history" autofocus>Fechar</button></header>
      <article>
        <div class="panel-header">
          <button class="primary-button compact-button" data-action="history-movement">+ Registrar movimentação</button>
          <div class="panel-value"><strong>${money(history.currentBalance)}</strong><small>saldo acumulado</small></div>
        </div>
        <div class="goal-history-summary">
          <div><span>Aportes em ${escapeHtml(monthLabel(state.month, "short"))}</span><strong class="tone-positive">${money(monthHistory.contributions)}</strong></div>
          <div><span>Outras entradas</span><strong>${money(Math.max(0, monthHistory.entries - monthHistory.contributions))}</strong></div>
          <div><span>Saídas</span><strong class="tone-negative">${money(monthHistory.exits)}</strong></div>
          <div><span>Variação líquida</span><strong class="${monthHistory.net >= 0 ? "tone-positive" : "tone-negative"}">${money(monthHistory.net, { sign: true })}</strong></div>
          <div><span>Saldo inicial</span><strong>${money(history.openingBalance)}</strong></div>
        </div>
        <div class="goal-history-controls"><label>Caixinha<select data-history-account><option value="all">Todas</option>${options(state.data.accounts, 'id', 'name', state.goalHistoryAccount)}</select></label><label>Período<select data-history-month><option value="all">Todo o histórico</option>${[...new Set(history.entries.map(entry => entry.date.slice(0, 7)))].sort().reverse().map(month => `<option value="${month}" ${state.goalHistoryMonth === month ? 'selected' : ''}>${escapeHtml(monthLabel(month))}</option>`).join('')}</select></label></div>
        <div class="filters goal-history-filters">
          <button class="filter-button ${state.goalHistoryFilter === "all" ? "active" : ""}" data-action="filter-goal-history" data-filter="all">Tudo</button>
          <button class="filter-button ${state.goalHistoryFilter === "contribution" ? "active" : ""}" data-action="filter-goal-history" data-filter="contribution">Aportes realizados</button>
          <button class="filter-button ${state.goalHistoryFilter === "entry" ? "active" : ""}" data-action="filter-goal-history" data-filter="entry">Entradas</button>
          <button class="filter-button ${state.goalHistoryFilter === "exit" ? "active" : ""}" data-action="filter-goal-history" data-filter="exit">Saídas</button>
          <button class="filter-button ${state.goalHistoryFilter === "adjustment" ? "active" : ""}" data-action="filter-goal-history" data-filter="adjustment">Ajustes</button>
        </div>
        <div class="table-wrap"><table class="data-table goal-history-table">
          <thead><tr><th>Data</th><th>Movimentação</th><th>Tipo</th><th>Valor</th><th>Saldo geral após</th></tr></thead>
          <tbody>${historyRows || `<tr><td colspan="5"><div class="empty-state"><strong>Nenhuma movimentação neste filtro.</strong></div></td></tr>`}</tbody>
        </table></div>
      </article>
      <p class="source-note">Até 250 registros mais recentes. O resumo acima é do mês de referência e de todas as caixinhas; os filtros se aplicam à lista.</p>`;
}

function updateGoalHistory() {
  const dialog = app.querySelector('#goal-history-dialog');
  if (dialog) dialog.querySelector('[data-history-content]').innerHTML = renderGoalHistoryContent();
}

function renderSettings() {
  const settings = state.data.dashboard.settings;
  const defaultPaymentMethod = state.data.config.default_payment_method || "Cartão";
  const paymentMethods = paymentMethodChoices();
  const lifecycle = state.data.monthLifecycle;
  const backups = state.data.backups;
  const latestBackup = backups[0];
  const lifecyclePanel = lifecycle.status === "closed" ? `
    <article class="panel span-2 month-close-panel closed">
      <div>
        <span class="eyebrow">Mês fechado</span>
        <h2>${escapeHtml(monthLabel(state.month))} está protegido.</h2>
        <p>Fechado em ${escapeHtml(dateTimeLabel(lifecycle.closedAt))}. O retrato guarda ${money(lifecycle.summary.totalIncome)} em entradas e ${money(lifecycle.summary.totalExpenses)} em gastos.</p>
      </div>
      <div class="month-close-actions">
        <button class="secondary-button" data-action="go-next-month" data-month="${lifecycle.nextMonth}">Ir para ${escapeHtml(monthLabel(lifecycle.nextMonth, "short"))}</button>
        <button class="ghost-button" data-action="reopen-month">Reabrir mês</button>
      </div>
    </article>` : `
    <article class="panel span-2 month-close-panel">
      <div>
        <span class="eyebrow">Ciclo mensal</span>
        <h2>${escapeHtml(monthLabel(state.month))} está aberto.</h2>
        <p>Antes de fechar: ${lifecycle.preview.plannedExpenses.count} gastos planejados, ${lifecycle.preview.plannedIncomes.count} entradas planejadas e ${lifecycle.preview.pendingReceivables.count} recebimentos pendentes até este mês.</p>
      </div>
      <button class="primary-button" data-action="open-month-close">Revisar e fechar mês</button>
    </article>`;
  return `
    <section class="page">
      ${pageHeading("Preferências e segurança", "Configurações", `Os valores abaixo valem para ${monthLabel(state.month)}. Troque o mês no topo para configurar outro período.`)}
      <div class="settings-grid">
        ${lifecyclePanel}
        <article class="panel">
          <div class="panel-header"><div><span class="eyebrow">Orçamento mensal</span><h2>Salário bruto, líquido e meta</h2><p>O cálculo usa o salário líquido, mesmo que os descontos não estejam lançados.</p></div></div>
          <form class="form-grid inline-form" data-inline-form="month-settings">
            <div class="form-field full"><label>Salário bruto do mês</label><input name="salary" type="number" min="0" step="0.01" value="${settings.salary}" required ${lifecycle.status === "closed" ? "disabled" : ""} /></div>
            <div class="form-field full"><label>Salário líquido do mês</label><input name="netSalary" type="number" min="0" step="0.01" value="${settings.net_salary ?? settings.salary}" required ${lifecycle.status === "closed" ? "disabled" : ""} /><small>Este é o valor usado para calcular “Pode gastar”.</small></div>
            <div class="form-field full"><label>Meta de economia</label><input name="savingsTarget" type="number" min="0" step="0.01" value="${settings.savings_target}" required ${lifecycle.status === "closed" ? "disabled" : ""} /></div>
            ${lifecycle.status === "closed" ? `<div class="form-note full">Reabra o mês para corrigir os salários bruto e líquido ou a meta.</div>` : `<div class="form-actions"><button type="submit" class="primary-button">Salvar configurações do mês</button></div>`}
          </form>
        </article>
        <article class="panel">
          <div class="panel-header"><div><span class="eyebrow">Padrões globais</span><h2>Novos lançamentos</h2><p>Aplicados automaticamente ao abrir um novo gasto, em qualquer mês.</p></div></div>
          <form class="form-grid inline-form" data-inline-form="app-settings">
            <div class="form-field full"><label>Forma de pagamento padrão</label><input name="defaultPaymentMethod" list="default-payment-methods" value="${escapeHtml(defaultPaymentMethod)}" required maxlength="60" /><datalist id="default-payment-methods">${paymentMethods.map(method => `<option value="${escapeHtml(method)}"></option>`).join("")}</datalist><small>O item escolhido aparece primeiro e já selecionado no próximo lançamento.</small></div>
            <div class="form-note full">Novos gastos começam como Confirmado. Gastos existentes não são alterados por esta preferência.</div>
            <div class="form-actions"><button type="submit" class="primary-button">Salvar padrão</button></div>
          </form>
        </article>
        <article class="panel span-2">
          <div class="panel-header"><div><span class="eyebrow">Persistência</span><h2>Seus dados não são recriados</h2><p>A primeira abertura começa sem dados financeiros. Reiniciar abre o mesmo arquivo finance.db e mantém suas alterações.</p></div></div>
          <dl class="settings-facts">
            <div><dt>Banco ativo</dt><dd>data/finance.db</dd></div>
            <div><dt>Instalação local</dt><dd>Concluída · versão ${escapeHtml(state.data.config.seed_version || "—")}</dd></div>
            <div><dt>Último backup</dt><dd>${latestBackup ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(latestBackup.createdAt)) : "Nenhum"}</dd></div>
          </dl>
          <div class="settings-actions"><button class="secondary-button" data-action="create-backup">Criar backup agora</button></div>
        </article>
        <article class="panel span-2 danger-zone">
          <div><span class="eyebrow">Servidor local</span><h2>Encerrar aplicativo</h2><p>Isso para o endereço local, mas não apaga nenhum dado. Para abrir novamente, use o iniciador do Meu Caixa.</p></div>
          <button class="danger-button" data-action="shutdown-app">Encerrar agora</button>
        </article>
      </div>
    </section>`;
}

function render() {
  closeDashboardHelp();
  if (!state.data) return;
  if (state.view === "recurring") state.view = "movements";
  if (!viewTitles[state.view]) state.view = "dashboard";
  const currentGoalLabel = goalLabel(state.data.goal.target_amount, state.valuesHidden);
  document.querySelector("[data-goal-menu-label]").textContent = currentGoalLabel;
  pageTitle.textContent = state.view === "goal" ? currentGoalLabel : viewTitles[state.view];
  const addButton = document.querySelector('.topbar [data-action="open-add-menu"]');
  const currentMonthButton = document.querySelector('.topbar [data-action="current-month"]');
  const closed = state.data.monthLifecycle.status === "closed";
  addButton.disabled = closed;
  addButton.title = closed ? "Reabra o mês em Configurações para adicionar lançamentos." : "Adicionar gasto ou entrada";
  currentMonthButton.disabled = state.month === localMonth();
  currentMonthButton.title = currentMonthButton.disabled ? "Você já está no mês atual." : `Voltar para ${monthLabel(localMonth())}`;
  syncPrivacyToggle();
  document.querySelectorAll("[data-view]").forEach((link) => link.classList.toggle("active", link.dataset.view === state.view));
  const views = {
    dashboard: renderDashboard,
    movements: renderMovements,
    people: renderPeople,
    savings: renderSavings,
    goal: renderGoal,
    settings: renderSettings,
  };
  app.innerHTML = views[state.view]();
  if (state.view === 'goal') {
    const index = state.data.goal.projection.series.findIndex(point => point.month === state.goalSelectedMonth);
    inspectGoalMonth(Math.max(0, index), true);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function syncPrivacyToggle() {
  const hidden = state.valuesHidden;
  privacyToggle.dataset.state = hidden ? "hidden" : "visible";
  privacyToggle.setAttribute("aria-pressed", String(hidden));
  privacyToggle.setAttribute("aria-label", hidden ? "Mostrar valores" : "Ocultar valores");
  privacyToggle.title = hidden ? "Mostrar valores" : "Ocultar valores";
}

function options(items, valueKey, labelKey, selected = "") {
  return items.map((item) => `<option value="${escapeHtml(item[valueKey])}" ${String(item[valueKey]) === String(selected) ? "selected" : ""}>${escapeHtml(item[labelKey])}</option>`).join("");
}

function paymentMethodChoices(...extras) {
  const configured = state.data?.config?.default_payment_method || "Cartão";
  const imported = state.data?.expenseTemplates?.map((item) => item.payment_method) || [];
  return [...new Set([configured, ...extras, "Cartão", "Conta", "Dinheiro", "Folha", ...imported].filter(Boolean))];
}

function formActions(label) {
  return `<div class="form-actions"><button type="button" class="ghost-button" data-action="close-drawer">Cancelar</button><button type="submit" class="primary-button">${escapeHtml(label)}</button></div>`;
}

function syncInstallmentField(form) {
  if (form?.dataset.form !== "expense") return;
  const kind = form.elements.kind?.value;
  const input = form.elements.installmentCount;
  const field = input?.closest("[data-installment-field]");
  if (!input || !field) return;

  const isInstallment = kind === "installment";
  if (!isInstallment && Number(input.value) > 0) input.dataset.lastValue = input.value;
  input.disabled = !isInstallment;
  input.required = isInstallment;
  input.value = isInstallment ? (input.dataset.lastValue || "2") : "0";
  field.classList.toggle("is-disabled", !isInstallment);
  field.setAttribute("aria-disabled", String(!isInstallment));
}

function linkedReceivablesForExpense(expenseId) {
  if (!expenseId) return [];
  return state.data.people.flatMap((person) => person.receivables
    .filter((receivable) => Number(receivable.linked_expense_id) === Number(expenseId))
    .map((receivable) => ({ person, receivable })));
}

function syncReimbursementFields(form) {
  const toggle = form.querySelector("[data-reimbursable-toggle]");
  const fields = form.querySelector("[data-reimbursement-fields]");
  if (!toggle || !fields) return;

  const enabled = toggle.checked;
  const hasExisting = fields.dataset.hasExisting === "true";
  const personSelect = fields.querySelector('[name="reimbursementPersonId"]');
  const newPersonField = fields.querySelector("[data-new-person-field]");
  const newPersonInput = fields.querySelector('[name="reimbursementPersonName"]');
  const selectedPerson = enabled ? personSelect.value : "";
  const addingNewPerson = selectedPerson === "__new__";
  const creatingReceivable = enabled && Boolean(selectedPerson);

  fields.classList.toggle("is-hidden", !enabled);
  fields.setAttribute("aria-hidden", String(!enabled));
  personSelect.disabled = !enabled;
  personSelect.required = enabled && !hasExisting;
  newPersonField.hidden = !addingNewPerson;
  newPersonInput.disabled = !addingNewPerson;
  newPersonInput.required = addingNewPerson;
  fields.querySelectorAll("[data-receivable-input]").forEach((input) => {
    input.disabled = !creatingReceivable;
    input.required = creatingReceivable;
  });
}

function syncLedgerPaymentForm(form) {
  if (!form) return;
  const mode = form.elements.mode.value;
  const field = form.querySelector('[data-ledger-amount-field]');
  const amount = form.elements.amount;
  field.hidden = mode === 'full';
  amount.disabled = mode === 'full';
  amount.required = mode !== 'full';
  amount.min = mode === 'set' ? '0' : '0.01';
  amount.max = mode === 'set' ? form.elements.expectedTotal.value : String(Math.max(0, Number(form.elements.expectedTotal.value) - Number(form.elements.expectedPaid.value)));
  form.querySelector('[data-ledger-amount-label]').textContent = mode === 'set' ? 'Total já pago (substitui o anterior)' : 'Valor pago agora (soma ao já pago)';
  amount.value = mode === 'set' ? form.elements.expectedPaid.value : '';
}

drawerContent.addEventListener('change', event => {
  if (event.target.matches('[data-ledger-mode]')) syncLedgerPaymentForm(event.target.form);
});

let drawerCloseTimer;

function openDrawer(type, context = {}) {
  window.clearTimeout(drawerCloseTimer);
  const categories = state.data.categories;
  const accounts = state.data.accounts;
  const people = state.data.people;
  const templates = state.data.expenseTemplates;
  const date = dateForSelectedMonth();
  let content = "";
  let title = "Novo lançamento";

  if (type === 'ledgerPayment') {
    const row = state.data.paymentLedger.rows.find(item => item.key === context.key);
    const cell = row?.cells[context.month];
    if (!cell || !row.card) return;
    title = `Fatura · ${row.name}`;
    content = `<form class="form-grid" data-form="ledger-payment">
      <input type="hidden" name="key" value="${escapeHtml(row.key)}" /><input type="hidden" name="month" value="${context.month}" />
      <input type="hidden" name="expectedTotal" value="${cell.total}" /><input type="hidden" name="expectedPaid" value="${cell.paid}" />
      <div class="form-note full">${escapeHtml(monthLabel(context.month))} · ${cell.invoiceClosed ? 'Fatura fechada' : 'Fatura aberta'}</div>
      <div class="invoice-payment-summary full"><div>Total da fatura<strong>${money(cell.total)}</strong></div><div>Já pago<strong>${money(cell.paid)}</strong></div><div>Restante<strong>${money(cell.pending)}</strong></div></div>
      ${cell.credit > 0 ? `<div class="form-note full">Crédito registrado: ${money(cell.credit)}. Corrija o total pago apenas se necessário.</div>` : ''}
      <fieldset class="invoice-payment-choices full"><legend>O que você quer fazer?</legend>
        <label><input type="radio" name="mode" value="full" data-ledger-mode ${cell.pending <= 0 ? 'disabled' : 'checked'} /><span>Pagar tudo</span></label>
        <label><input type="radio" name="mode" value="add" data-ledger-mode ${cell.pending <= 0 ? 'disabled' : ''} /><span>Pagar uma parte</span></label>
        <label><input type="radio" name="mode" value="set" data-ledger-mode ${cell.pending <= 0 ? 'checked' : ''} /><span>Corrigir total já pago</span></label>
      </fieldset>
      <div class="form-field full" data-ledger-amount-field><label for="invoice-payment-amount" data-ledger-amount-label>Valor pago agora</label><input id="invoice-payment-amount" name="amount" type="number" step="0.01" /></div>
      <p class="invoice-action-note full">O pagamento só abate o restante aqui. Para desfazer, corrija o total pago para zero.</p>
      ${cell.posted < cell.total ? `<div class="form-note full">O total inclui ${money(cell.total - cell.posted)} ainda aguardando confirmação na fatura. Confira o valor que você efetivamente pagou.</div>` : ''}
      ${formActions('Salvar pagamento')}
      <div class="invoice-closure-options full"><button type="button" class="secondary-button" data-action="invoice-closure" data-key="${escapeHtml(row.key)}" data-month="${context.month}">${cell.invoiceClosed ? 'Reabrir fatura' : 'Fechar fatura'}</button><p>${cell.invoiceClosed ? 'Permite novamente incluir e ajustar cobranças neste mês.' : 'Bloqueia novas cobranças e alterações neste cartão e mês. Você ainda pode pagar.'}</p></div>
    </form>`;
  } else if (type === 'yieldDetails') {
    title = 'Rendimento da carteira';
    content = yieldDetails(state.data.goal.yields, money, escapeHtml);
  } else if (type === 'manageAccount' || type === 'manageInvestment') {
    const isAccount = type === 'manageAccount';
    const item = (isAccount ? state.data.accounts : state.data.investments).find(item => item.id === Number(context.id));
    const row = state.data.goal.yields.rows.find(row => row.kind === (isAccount ? 'account' : 'investment') && row.id === item.id);
    title = item.name;
    content = `<div class="portfolio-inspector"><p>${escapeHtml(item.institution)}</p><strong>${money(isAccount ? item.balance : item.value)}</strong>
      ${!isAccount ? `<dl><dt>Posição informada</dt><dd>${escapeHtml(monthLabel(item.position_month))}</dd><dt>Quantidade</dt><dd>${state.valuesHidden ? '••••' : item.quantity ?? '—'}</dd></dl>` : ''}
      ${isAccount || item.type === 'fixed' ? `<h3>Rendimento</h3><p>${escapeHtml(yieldRuleText(row, money))}</p>${row?.rule && state.data.goal.yields.config.annual_rate != null ? `<p>Estimativa: ${money(row.income)} por mês, bruto.</p>` : ''}<button class="secondary-button" data-action="open-yield-rule" data-kind="${isAccount ? 'account' : 'investment'}" data-id="${item.id}">Editar rendimento</button>` : ''}
      <div class="inspector-actions">${isAccount ? `<button class="primary-button" data-action="open-movement" data-account-id="${item.id}">Registrar entrada ou saída</button><button class="ghost-button" data-action="open-adjust" data-account-id="${item.id}">Corrigir saldo</button><p>Use “Corrigir saldo” para reconciliar o valor com o banco. Entradas e saídas ficam no histórico.</p>` : `<button class="primary-button" data-action="open-investment" data-id="${item.id}">Atualizar posição</button><p>Posição manual, sem cotações automáticas. Estes valores não entram no “Pode gastar”.</p>${item.note ? `<p>${escapeHtml(item.note)}</p>` : ''}`}</div></div>`;
  } else if (type === 'yieldRule') {
    const row = state.data.goal.yields.rows.find(item => item.kind === context.kind && item.id === Number(context.id));
    title = `Rendimento de ${row.name}`;
    content = yieldRuleForm(row, state.month, escapeHtml);
  } else if (type === 'yieldConfig') {
    const config = state.data.goal.yields.config;
    title = 'CDI e premissas da carteira';
    content = `<form class="form-grid" data-form="yield-config">
      <div class="form-field full"><label>Válido a partir de<input type="month" name="month" value="${state.month}" required /></label></div>
      <div class="form-field"><label>CDI anual (%)<input name="annualRatePercent" type="number" min="0" max="100" step="0.001" value="${config.annual_rate == null ? '' : config.annual_rate * 100}" required /></label></div>
      <div class="form-field"><label>Data da taxa<input name="rateDate" type="date" value="${config.rate_date || `${state.month}-01`}" required /></label></div>
      <div class="form-field full"><label>Novos aportes (% do CDI)<input name="newMoneyPercent" type="number" min="0" max="1000" step="0.01" value="${config.new_money_percent}" required /></label></div>
      <p class="form-note full">Use a taxa DI-B3 anual como referência. Ela será mantida constante na simulação até você atualizá-la. Novos aportes são simulados separadamente, sem aumentar os limites promocionais das caixinhas. Em Ajustar projeção, selecione Usar carteira para aplicar estas regras à meta.</p>${formActions('Salvar premissas')}</form>`;
  } else if (type === 'investment') {
    const item = state.data.investments.find(item => item.id === Number(context.id));
    title = item ? `Atualizar ${item.name}` : 'Novo investimento';
    content = `<form class="form-grid" data-form="investment" ${item ? `data-id="${item.id}"` : ''}>
      ${item ? '' : `<div class="form-field full"><label>Nome do ativo<input name="name" required placeholder="Ex.: PETR4 ou Tesouro RendA+" /></label></div><div class="form-field"><label>Instituição<input name="institution" required placeholder="Ex.: Minha corretora" /></label></div><div class="form-field"><label>Tipo<select name="type"><option value="fixed">Renda fixa</option><option value="stock">Ação</option><option value="fii">FII</option></select></label></div>`}
      <div class="form-field"><label>Mês da posição<input name="month" type="month" value="${state.month}" required /></label></div>
      <div class="form-field"><label>Valor total do ativo (R$)<input name="value" type="number" min="0" step="0.01" required value="${item?.value ?? ''}" /></label></div>
      <div class="form-field"><label>Quantidade (opcional)<input name="quantity" type="number" min="0" step="any" value="${item?.quantity ?? ''}" /></label></div>
      <div class="form-field full"><label>Observação<input name="note" value="${escapeHtml(item?.note || '')}" /></label></div>
      <p class="form-note full">Informe o saldo total, não o valor do aporte. A posição anterior é preservada nos meses anteriores. Atualizar o mesmo mês substitui sua posição. Para encerrar um ativo, informe zero.</p>
      ${formActions('Salvar posição')}</form>`;
  } else if (type === "monthClose") {
    const lifecycle = state.data.monthLifecycle;
    const preview = lifecycle.preview;
    const nextMonth = lifecycle.nextMonth;
    title = `Fechar ${monthLabel(state.month)}`;
    content = `<form class="form-grid" data-form="month-close">
      <div class="close-review full">
        <div><span>Gastos ainda planejados</span><strong>${preview.plannedExpenses.count}</strong><small>${money(preview.plannedExpenses.amount)}</small></div>
        <div><span>Entradas ainda planejadas</span><strong>${preview.plannedIncomes.count}</strong><small>${money(preview.plannedIncomes.amount)}</small></div>
        <div><span>A receber até este mês</span><strong>${preview.pendingReceivables.count}</strong><small>${money(preview.pendingReceivables.amount)}</small></div>
      </div>
      <div class="form-note full">O fechamento salva um retrato de ${monthLabel(state.month)}, bloqueia alterações acidentais e abre ${monthLabel(nextMonth)}. Fixos e parcelas já aparecem automaticamente no próximo mês.</div>
      ${preview.pendingCount ? `<label class="check-field full confirm-check"><input name="confirmPending" type="checkbox" required /> Revisei as pendências acima e quero fechar mesmo assim.</label>` : `<div class="status-line full positive">Tudo revisado: não há pendências registradas.</div>`}
      ${preview.carryable.expenseCount || preview.carryable.incomeCount ? `<label class="check-field full"><input name="carryPending" type="checkbox" checked /> Levar para ${escapeHtml(monthLabel(nextMonth, "short"))} os ${preview.carryable.expenseCount} gastos únicos e ${preview.carryable.incomeCount} entradas ainda planejados.</label>` : ""}
      <div class="form-note full warning-note">Contas a receber não são duplicadas: se alguém pagar depois, elas aparecerão como atrasadas na tabela da pessoa.</div>
      ${formActions(`Fechar e iniciar ${monthLabel(nextMonth, "short")}`)}
    </form>`;
  } else if (type === 'saveMovementFilter') {
    title = 'Salvar combinação de filtros';
    content = `<form class="form-grid" data-form="movement-preset"><div class="form-field full"><label for="movement-preset-name">Nome da combinação</label><input id="movement-preset-name" name="name" required maxlength="60" placeholder="Ex.: Cartão pendente" autofocus /></div><div class="form-note full">${movementFilterLabels().map(([, label]) => escapeHtml(label)).join(' · ')}<br>Vale para o mês selecionado no topo. Nenhum lançamento será alterado.</div>${formActions('Salvar combinação')}</form>`;
  } else if (type === 'manageMovementFilters') {
    title = 'Meus filtros salvos';
    content = `<p class="form-note">Remover uma combinação não exclui lançamentos.</p><div class="saved-filter-list">${(state.data.movementPresets || []).map(preset => `<div><strong>${escapeHtml(preset.name)}</strong><button class="danger-button compact-button" data-action="delete-movement-preset" data-id="${escapeHtml(preset.id)}" aria-label="Remover combinação ${escapeHtml(preset.name)}">Remover</button></div>`).join('') || '<p>Nenhuma combinação salva.</p>'}</div>`;
  } else if (type === "addMenu") {
    title = "O que você quer adicionar?";
    content = `<div class="add-choice-list">
      <button data-action="open-expense"><strong>Registrar gasto</strong><span>Compra, conta fixa, parcela ou gasto único.</span></button>
      <button data-action="import-statement"><strong>Importar por imagem ou texto</strong><span>Descreva os gastos ou anexe um print. Revise antes de lançar.</span></button>
      <button data-action="open-income"><strong>Registrar entrada</strong><span>Freela, bônus, reembolso ou outro dinheiro recebido.</span></button>
    </div>`;
  } else if (type === "expense") {
    const expense = context.id ? templates.find((item) => item.id === Number(context.id)) : null;
    const currentOccurrence = state.data.dashboard.expenses.find((item) => item.id === Number(context.id));
    const linkedReceivables = linkedReceivablesForExpense(expense?.id);
    const linkedNames = linkedReceivables.map((item) => item.person.name);
    const hasLinkedReceivables = linkedReceivables.length > 0;
    const selectedKind = expense?.kind || "one_time";
    const defaultPaymentMethod = state.data.config.default_payment_method || "Cartão";
    const selectedPayment = currentOccurrence?.payment_method || expense?.payment_method || defaultPaymentMethod;
    const selectedStatus = currentOccurrence?.status || (expense ? "planned" : "paid");
    const paymentMethods = paymentMethodChoices(selectedPayment);
    const reimbursable = Boolean(expense?.reimbursable || hasLinkedReceivables);
    const currentInstallmentNumber = Number(currentOccurrence?.installment_number || 1);
    const remainingInstallments = selectedKind === "installment"
      ? Math.max(1, Number(expense?.installment_count || 2) - currentInstallmentNumber + 1)
      : 1;
    title = expense ? "Editar gasto" : "Adicionar gasto";
    content = `<form class="form-grid" data-form="expense" ${expense ? `data-id="${expense.id}"` : ""}>
      <div class="form-field full"><label>Descrição</label><input name="description" value="${escapeHtml(expense?.description || "")}" required autofocus placeholder="Ex.: mercado, aluguel, curso" /></div>
      <div class="form-field"><label>Valor da parcela/mês</label><input name="amount" type="number" min="0.01" step="0.01" value="${expense?.amount ?? ""}" required /></div>
      <div class="form-field"><label>Categoria</label><select name="categoryId">${options(categories, "id", "name", expense?.category_id)}</select></div>
      <div class="form-field"><label>Tipo</label><select name="kind"><option value="one_time" ${selectedKind === "one_time" ? "selected" : ""}>Só neste mês</option><option value="fixed" ${selectedKind === "fixed" ? "selected" : ""}>Fixo mensal</option><option value="installment" ${selectedKind === "installment" ? "selected" : ""}>Parcelado</option></select></div>
      <div class="form-field"><label>Mês inicial</label><input name="startMonth" type="month" value="${expense?.start_month || state.month}" required /></div>
      <div class="form-field"><label>Mês final (opcional)</label><input name="endMonth" type="month" value="${expense?.end_month || ""}" /><small>Útil para um fixo com data para acabar.</small></div>
      <div class="form-field ${selectedKind === "installment" ? "" : "is-disabled"}" data-installment-field aria-disabled="${selectedKind !== "installment"}"><label>Número de parcelas</label><input name="installmentCount" type="number" min="1" value="${selectedKind === "installment" ? expense?.installment_count || 2 : 0}" data-last-value="${expense?.installment_count || 2}" ${selectedKind === "installment" ? "required" : "disabled"} /><small>Disponível apenas no tipo Parcelado.</small></div>
      <div class="form-field"><label>Forma de pagamento</label><input name="paymentMethod" list="expense-payment-methods" value="${escapeHtml(selectedPayment)}" required maxlength="60" /><datalist id="expense-payment-methods">${paymentMethods.map(method => `<option value="${escapeHtml(method)}"></option>`).join("")}</datalist><small>Escolha ou digite o nome do cartão. Use Conta, Dinheiro ou Folha para gastos sem cartão.</small>${expense ? `<small>A troca vale a partir de ${escapeHtml(monthLabel(state.month))}, até uma nova troca. Meses anteriores mantêm o cartão original.</small>` : ''}</div>
      <div class="form-field"><label>Status em ${monthLabel(state.month, "short")}</label><select name="status"><option value="planned" ${selectedStatus === "planned" ? "selected" : ""}>Ainda não confirmado</option><option value="paid" ${selectedStatus === "paid" ? "selected" : ""}>Confirmado</option></select></div>
      <label class="check-field full"><input name="reimbursable" type="checkbox" data-reimbursable-toggle ${reimbursable ? "checked" : ""} ${hasLinkedReceivables ? "disabled" : ""} /> Outra pessoa vai me devolver este valor</label>
      ${hasLinkedReceivables ? `<input name="reimbursable" type="hidden" value="on" />` : ""}
      <section class="reimbursement-fields full ${reimbursable ? "" : "is-hidden"}" data-reimbursement-fields data-has-existing="${hasLinkedReceivables}" aria-hidden="${!reimbursable}">
        ${hasLinkedReceivables ? `<div class="form-note full"><strong>Já vinculado a ${escapeHtml(linkedNames.join(", "))}.</strong> Para incluir outra pessoa neste mesmo gasto, selecione-a abaixo. O vínculo atual será preservado.</div>` : `<div class="form-note full">Ao salvar, criaremos o valor correspondente em <strong>Pessoas</strong>. O gasto continuará aparecendo uma única vez neste cartão.</div>`}
        <div class="form-field full"><label>Quem vai devolver?</label><select name="reimbursementPersonId"><option value="">${hasLinkedReceivables ? "Não adicionar outra pessoa" : "Selecione a pessoa"}</option>${people.map((person) => `<option value="${person.id}">${escapeHtml(person.name)}</option>`).join("")}<option value="__new__">+ Adicionar nova pessoa</option></select></div>
        <div class="form-field full" data-new-person-field hidden><label>Nome da nova pessoa</label><input name="reimbursementPersonName" placeholder="Digite o nome" disabled /></div>
        <div class="form-field"><label>Valor que ela vai pagar por mês</label><input name="receivableAmount" data-receivable-input type="number" min="0.01" step="0.01" value="${currentOccurrence?.amount ?? expense?.amount ?? ""}" disabled /></div>
        <div class="form-field"><label>Parcelas a receber</label><input name="receivableInstallmentCount" data-receivable-input type="number" min="1" max="240" value="${remainingInstallments}" disabled /></div>
        <div class="form-field full"><label>Primeiro mês a receber</label><input name="receivableStartMonth" data-receivable-input type="month" value="${state.month}" disabled /></div>
        <div class="form-note full">Você poderá marcar cada parcela como recebida na tela Pessoas. Isso não cria outra saída em Lançamentos.</div>
      </section>
      <div class="form-note full">No cartão, confirme quando a cobrança aparecer na fatura. Em Conta, Dinheiro ou Folha, confirme quando o pagamento acontecer.</div>
      ${expense ? `<div class="form-note full">A troca de cartão preserva os meses anteriores ao selecionado. Os demais dados do gasto fixo ou parcelado, como valor e descrição, continuam sendo compartilhados entre os meses. As confirmações são separadas por mês.</div>` : ""}
      ${formActions(expense ? "Salvar alterações" : "Salvar gasto")}
    </form>`;
  } else if (type === "income") {
    const income = context.id ? state.data.dashboard.incomes.find((item) => item.id === Number(context.id)) : null;
    const incomeKind = income?.kind || "freelance";
    const incomeStatus = income?.status || "received";
    title = income ? "Editar entrada" : "Adicionar entrada";
    content = `<form class="form-grid" data-form="income" ${income ? `data-id="${income.id}"` : ""}>
      <div class="form-field full"><label>Descrição</label><input name="description" value="${escapeHtml(income?.description || "")}" required autofocus placeholder="Ex.: freela, bônus, reembolso" /></div>
      <div class="form-field"><label>Valor</label><input name="amount" type="number" min="0.01" step="0.01" value="${income?.amount ?? ""}" required /></div>
      <div class="form-field"><label>Data</label><input name="date" type="date" value="${income?.date || date}" required /></div>
      <div class="form-field"><label>Tipo</label><select name="kind"><option value="freelance" ${incomeKind === "freelance" ? "selected" : ""}>Freela</option><option value="reimbursement" ${incomeKind === "reimbursement" ? "selected" : ""}>Reembolso</option><option value="bonus" ${incomeKind === "bonus" ? "selected" : ""}>Bônus</option><option value="other" ${incomeKind === "other" ? "selected" : ""}>Outra entrada</option></select></div>
      <div class="form-field"><label>Status</label><select name="status"><option value="received" ${incomeStatus === "received" ? "selected" : ""}>Recebido</option><option value="planned" ${incomeStatus === "planned" ? "selected" : ""}>Planejado</option></select></div>
      <div class="form-field full"><label>Entrou direto em uma caixinha?</label><select name="destinationAccountId"><option value="">Não</option>${options(accounts, "id", "name", income?.destination_account_id)}</select><small>Se estiver como recebido, o saldo da caixinha também será atualizado.</small></div>
      ${formActions(income ? "Salvar alterações" : "Salvar entrada")}
    </form>`;
  } else if (type === "movement") {
    const selected = context.accountId || accounts[0]?.id;
    const selectedKind = context.kind || "deposit";
    title = context.fromGoal ? "Registrar aporte realizado" : "Registrar entrada ou saída";
    content = `<form class="form-grid" data-form="movement">
      <div class="form-field full"><label>Caixinha</label><select name="accountId" required>${options(accounts, "id", "name", selected)}</select></div>
      <div class="form-field"><label>O que aconteceu?</label><select name="kind"><option value="deposit" ${selectedKind === "deposit" ? "selected" : ""}>Dinheiro entrou</option><option value="withdrawal" ${selectedKind === "withdrawal" ? "selected" : ""}>Dinheiro saiu</option><option value="loan_out" ${selectedKind === "loan_out" ? "selected" : ""}>Emprestei para alguém</option><option value="loan_repayment" ${selectedKind === "loan_repayment" ? "selected" : ""}>Recebi uma devolução</option><option value="month_surplus" ${selectedKind === "month_surplus" ? "selected" : ""}>Aporte que sobrou do mês</option><option value="freelance" ${selectedKind === "freelance" ? "selected" : ""}>Freela direto na caixinha</option></select></div>
      <div class="form-field"><label>Valor</label><input name="amount" type="number" min="0.01" step="0.01" value="${context.amount ? Number(context.amount).toFixed(2) : ""}" required /></div>
      <div class="form-field full"><label>Data</label><input name="date" type="date" value="${date}" required /></div>
      <div class="form-field full"><label>Descrição</label><input name="description" value="${escapeHtml(context.description || "")}" required placeholder="Por que o dinheiro entrou ou saiu?" /></div>
      <div class="form-note full">${context.fromGoal ? `Este aporte aumenta o saldo da caixinha escolhida e o valor acumulado para sua meta de ${money(state.data.goal.target_amount)}.` : "O valor será somado ou retirado da caixinha e ficará registrado no histórico. Use Corrigir saldo apenas quando o saldo exibido estiver diferente do banco."}</div>
      ${formActions(context.fromGoal ? "Confirmar aporte" : "Salvar na caixinha")}
    </form>`;
  } else if (type === "adjust") {
    const account = accounts.find((item) => item.id === Number(context.accountId));
    title = `Corrigir saldo de ${account.name}`;
    content = `<form class="form-grid" data-form="adjust" data-account-id="${account.id}">
      <div class="form-field full"><label>Saldo correto agora</label><input name="balance" type="number" min="0" step="0.01" value="${Number(account.balance).toFixed(2)}" required autofocus /></div>
      <div class="form-field full"><label>Data do ajuste</label><input name="date" type="date" value="${date}" required /></div>
      <div class="form-field full"><label>Observação</label><input name="description" value="Ajuste após conferência do aplicativo" /></div>
      <div class="form-note full">Use somente para igualar o sistema ao saldo real mostrado pelo banco. A diferença ficará registrada como ajuste no histórico.</div>
      ${formActions("Corrigir saldo")}
    </form>`;
  } else if (type === "account") {
    title = "Adicionar caixinha";
    content = `<form class="form-grid" data-form="account">
      <div class="form-field full"><label>Nome</label><input name="name" required autofocus placeholder="Ex.: Reserva de emergência" /></div>
      <div class="form-field"><label>Instituição</label><input name="institution" placeholder="Banco ou carteira" /></div>
      <div class="form-field"><label>Saldo inicial</label><input name="openingBalance" type="number" min="0" step="0.01" value="0" required /></div>
      <div class="form-field full"><label>Cor</label><input name="color" type="color" value="#92d36e" /></div>
      ${formActions("Criar caixinha")}
    </form>`;
  } else if (type === "person") {
    title = "Adicionar pessoa";
    content = `<form class="form-grid" data-form="person"><div class="form-field full"><label>Nome</label><input name="name" required autofocus /></div>${formActions("Adicionar pessoa")}</form>`;
  } else if (type === "receivable") {
    const selectedPerson = context.personId || people[0]?.id;
    title = "Adicionar valor a receber";
    content = `<form class="form-grid" data-form="receivable">
      <div class="form-field full"><label>Pessoa</label><select name="personId" required>${options(people, "id", "name", selectedPerson)}</select></div>
      <div class="form-field full"><label>Descrição</label><input name="description" required autofocus placeholder="Ex.: notebook, ingresso, mercado" /></div>
      <div class="form-field"><label>Valor de cada parcela</label><input name="installmentAmount" type="number" min="0.01" step="0.01" required /></div>
      <div class="form-field"><label>Quantidade de parcelas</label><input name="installmentCount" type="number" min="1" value="1" required /></div>
      <div class="form-field"><label>Primeiro mês</label><input name="startMonth" type="month" value="${state.month}" required /></div>
      <div class="form-field"><label>Vincular a um gasto</label><select name="linkedExpenseId"><option value="">Sem vínculo</option>${options(templates, "id", "description")}</select></div>
      ${formActions("Criar conta a receber")}
    </form>`;
  } else if (type === "receivableEdit") {
    const found = findReceivable(context.receivableId);
    const installments = found.receivable.installments;
    const firstInstallment = installments[0];
    const editableInstallment = installments.find((item) => !(item.payments || []).length) || firstInstallment;
    const protectedCount = installments.filter((item) => (item.payments || []).length).length;
    title = `Editar ${found.receivable.description}`;
    content = `<form class="form-grid" data-form="receivable-edit" data-receivable-id="${found.receivable.id}">
      <div class="form-field full"><label>Descrição</label><input name="description" value="${escapeHtml(found.receivable.description)}" required autofocus /></div>
      <div class="form-field"><label>Valor de cada parcela</label><input name="installmentAmount" type="number" min="0.01" step="0.01" value="${editableInstallment?.amount || ""}" required /></div>
      <div class="form-field"><label>Total de parcelas</label><input name="installmentCount" type="number" min="1" max="240" value="${installments.length}" required /></div>
      <div class="form-field full"><label>Primeiro mês</label><input name="startMonth" type="month" value="${firstInstallment?.due_month || state.month}" required /></div>
      ${found.receivable.linked_expense_id ? `<label class="check-field full"><input name="syncExpense" type="checkbox" /> <span>Atualizar também o lançamento vinculado</span></label>` : ""}
      <div class="form-note full"><strong>Por padrão, somente Pessoas será alterado.</strong> ${found.receivable.linked_expense_id ? `O lançamento “${escapeHtml(found.receivable.linked_expense)}” permanecerá exatamente como está, a menos que você marque a opção acima.` : "Este item não possui um lançamento vinculado."}</div>
      ${protectedCount ? `<div class="form-note full warning-note">${protectedCount} ${protectedCount === 1 ? "parcela já possui" : "parcelas já possuem"} recebimento e será preservada. A nova programação precisa continuar incluindo ${protectedCount === 1 ? "esse mês" : "esses meses"}.</div>` : ""}
      ${formActions("Salvar parcelamento")}
      <div class="form-note full"><strong>Excluir este item</strong><p>Remove todas as parcelas e desfaz os recebimentos deste item, inclusive suas entradas vinculadas em Lançamentos ou Caixinhas. O gasto vinculado será mantido. Um backup é criado antes da exclusão.</p><button type="button" class="danger-button compact-button" data-action="delete-receivable" data-id="${found.receivable.id}">Excluir item</button></div>
    </form>`;
  } else if (type === "payment") {
    const found = findInstallment(context.installmentId);
    title = `Receber de ${found.person.name}`;
    content = `<form class="form-grid" data-form="payment" data-installment-id="${found.installment.id}">
      <div class="form-field full"><label>Referência</label><input value="${escapeHtml(found.receivable.description)} · ${monthLabel(found.installment.due_month, "short")}" disabled /></div>
      <div class="form-field"><label>Valor recebido</label><input name="amount" type="number" min="0.01" max="${found.installment.outstanding}" step="0.01" value="${found.installment.outstanding}" required /></div>
      <div class="form-field"><label>Data</label><input name="date" type="date" value="${date}" required /></div>
      <div class="form-field full"><label>Entrou direto em uma caixinha?</label><select name="destinationAccountId"><option value="">Não</option>${options(accounts, "id", "name")}</select></div>
      <label class="check-field full"><input name="addToMovements" type="checkbox" /> <span>Adicionar também em Lançamentos</span></label>
      <div class="form-note full">O recebimento sempre será registrado em Pessoas. A caixinha será atualizada se você escolher uma. Marque a opção acima somente quando quiser que esse valor também entre no orçamento mensal em Lançamentos.</div>
      ${formActions("Confirmar recebimento")}
    </form>`;
  } else if (type === "paymentHistory") {
    const found = findInstallment(context.installmentId);
    title = `Recebimentos de ${found.person.name}`;
    content = `<div class="payment-history-list">
      <div class="form-note">${escapeHtml(found.receivable.description)} · ${monthLabel(found.installment.due_month, "short")}. Escolha qual recebimento deseja corrigir.</div>
      ${(found.installment.payments || []).map((payment) => `<div class="payment-history-row">
        <div><strong>${money(payment.amount)}</strong><small>${escapeHtml(dateLabel(payment.date))}${payment.destination_account ? ` · ${escapeHtml(payment.destination_account)}` : " · sem caixinha"}${payment.add_to_movements ? " · em Lançamentos" : ""}</small></div>
        <button class="ghost-button compact-button" data-action="edit-receivable-payment" data-id="${payment.id}">Editar</button>
      </div>`).join("") || `<div class="empty-state">Nenhum recebimento encontrado.</div>`}
      <div class="form-actions"><button type="button" class="ghost-button" data-action="close-drawer">Fechar</button></div>
    </div>`;
  } else if (type === "paymentEdit") {
    const found = findPayment(context.paymentId);
    const otherPayments = (found.installment.payments || [])
      .filter((payment) => payment.id !== found.payment.id)
      .reduce((sum, payment) => sum + Number(payment.amount), 0);
    const maximumAmount = Number(found.installment.amount) - otherPayments;
    title = `Corrigir recebimento de ${found.person.name}`;
    content = `<form class="form-grid" data-form="payment-edit" data-payment-id="${found.payment.id}">
      <div class="form-field full"><label>Referência</label><input value="${escapeHtml(found.receivable.description)} · ${monthLabel(found.installment.due_month, "short")}" disabled /></div>
      <div class="form-field"><label>Valor recebido</label><input name="amount" type="number" min="0.01" max="${maximumAmount}" step="0.01" value="${found.payment.amount}" required /></div>
      <div class="form-field"><label>Data</label><input name="date" type="date" value="${found.payment.date}" required /></div>
      <div class="form-field full"><label>Entrou direto em uma caixinha?</label><select name="destinationAccountId"><option value="">Não</option>${options(accounts, "id", "name", found.payment.destination_account_id)}</select></div>
      <label class="check-field full"><input name="addToMovements" type="checkbox" ${found.payment.add_to_movements ? "checked" : ""} /> <span>Adicionar também em Lançamentos</span></label>
      <div class="form-note full">Salvar atualiza Pessoas e a caixinha vinculada. O orçamento mensal só é alterado quando a opção “Adicionar também em Lançamentos” estiver marcada. Desfazer remove os registros ligados a este recebimento.</div>
      <div class="form-actions payment-edit-actions"><button type="button" class="ghost-button" data-action="close-drawer">Cancelar</button><button type="button" class="danger-button" data-action="undo-receivable-payment" data-id="${found.payment.id}">Desfazer recebimento</button><button type="submit" class="primary-button">Salvar correção</button></div>
    </form>`;
  } else if (type === "goalSettings") {
    const goal = state.data.goal;
    title = "Ajustar projeção";
    content = `<form class="form-grid" data-form="goal-settings">
      <div class="form-field full"><label>Nome da meta</label><input name="name" value="${escapeHtml(editableGoalName(goal.name))}" required /></div>
      <div class="form-field full"><label>Valor alvo</label><input name="targetAmount" type="number" min="1" step="0.01" value="${goal.target_amount}" required /></div>
      <div class="form-field"><label>Aporte mensal</label><input name="monthlyContribution" type="number" min="0" step="0.01" value="${goal.monthly_contribution}" required /></div>
      <div class="form-field full"><label>Rendimento da projeção<select name="rateMode" data-rate-mode><option value="portfolio" ${goal.rate_mode === 'portfolio' ? 'selected' : ''} ${goal.yields.config.annual_rate == null ? 'disabled' : ''}>Usar carteira — ${(goal.yields.monthlyRate * 100).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + '%'} a.m. equivalente hoje</option><option value="manual" ${goal.rate_mode !== 'portfolio' ? 'selected' : ''}>Definir taxa manual</option></select></label></div>
      <div class="form-field full"><label>Taxa manual ao mês (%)<input name="monthlyRatePercent" type="number" min="0" step="any" value="${goal.manual_monthly_rate * 100}" ${goal.rate_mode === 'portfolio' ? 'disabled' : ''} required /></label></div>
      <p class="form-note full">${goal.yields.config.annual_rate == null ? 'Configure o CDI em Investimentos para habilitar a carteira. ' : ''}Usar carteira recalcula cada posição, seus limites e vencimentos mês a mês. É uma estimativa bruta; novos aportes usam ${goal.yields.config.new_money_percent}% do CDI. Ativos sem regra têm rendimento zero. A taxa manual é preservada ao alternar.</p>
      ${formActions("Atualizar projeção")}
    </form>`;
  } else if (type === "goalEvent") {
    const goalEvent = context.id ? state.data.goal.events.find((item) => item.id === Number(context.id)) : null;
    title = goalEvent ? "Editar aporte futuro" : "Planejar aporte futuro";
    content = `<form class="form-grid" data-form="goal-event" ${goalEvent ? `data-id="${goalEvent.id}"` : ""}>
      <div class="form-field full"><label>Descrição</label><input name="description" value="${escapeHtml(goalEvent?.description || "")}" required autofocus placeholder="Ex.: PLR, 13º, bônus" /></div>
      <div class="form-field"><label>Mês previsto</label><input name="month" type="month" value="${goalEvent?.month || state.month}" required /></div>
      <div class="form-field"><label>${goalEvent?.planned_total != null ? 'Total planejado no mês' : 'Aporte extra previsto'}</label><input name="${goalEvent?.planned_total != null ? 'plannedTotal' : 'amount'}" type="number" min="0.01" step="0.01" value="${goalEvent?.planned_total ?? goalEvent?.amount ?? ""}" required /></div>
      ${goalEvent?.planned_total != null ? '<div class="form-note full">O total já inclui o aporte mensal da projeção. O complemento é recalculado automaticamente. Aportes separados, como o bônus eventual, continuam sendo extras.</div>' : ''}
      ${goalEvent?.calculation_notes ? `<div class="form-field full"><label>Memória de cálculo e premissas</label><textarea name="calculationNotes" rows="12">${escapeHtml(goalEvent.calculation_notes)}</textarea><small>Revise as premissas se alterar o mês ou os valores; o texto não é recalculado automaticamente.</small></div>` : ''}
      <div class="form-note full">Este valor entra apenas na projeção. Quando o dinheiro existir de verdade, use Registrar aporte realizado para colocá-lo em uma caixinha.</div>
      ${formActions(goalEvent ? "Salvar alterações" : "Adicionar ao planejamento")}
    </form>`;
  }

  drawerTitle.textContent = title;
  drawer.querySelector('.drawer-head .eyebrow').textContent = type === 'ledgerPayment' ? 'Controle de pagamentos' : ['yieldDetails', 'manageAccount', 'manageInvestment', 'yieldRule', 'yieldConfig', 'investment'].includes(type) ? 'Investimentos' : 'Lançamento';
  drawerContent.innerHTML = content;
  if (type === 'ledgerPayment') syncLedgerPaymentForm(drawerContent.querySelector('[data-form="ledger-payment"]'));
  if (type === "expense") syncReimbursementFields(drawerContent.querySelector('[data-form="expense"]'));
  drawerBackdrop.hidden = false;
  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  window.setTimeout(() => drawerContent.querySelector('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea')?.focus(), 90);
}

function closeDrawer() {
  drawer.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  drawerCloseTimer = window.setTimeout(() => { drawerBackdrop.hidden = true; drawerContent.innerHTML = ""; }, 260);
}

function findInstallment(id) {
  for (const person of state.data.people) {
    for (const receivable of person.receivables) {
      const installment = receivable.installments.find((item) => item.id === Number(id));
      if (installment) return { person, receivable, installment };
    }
  }
  throw new Error("Parcela não encontrada.");
}

function findReceivable(id) {
  for (const person of state.data.people) {
    const receivable = person.receivables.find((item) => item.id === Number(id));
    if (receivable) return { person, receivable };
  }
  throw new Error("Item a receber não encontrado.");
}

function findPayment(id) {
  for (const person of state.data.people) {
    for (const receivable of person.receivables) {
      for (const installment of receivable.installments) {
        const payment = (installment.payments || []).find((item) => item.id === Number(id));
        if (payment) return { person, receivable, installment, payment };
      }
    }
  }
  throw new Error("Recebimento não encontrado.");
}

function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function submitDrawer(form) {
  const type = form.dataset.form;
  const values = formValues(form);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  submit.textContent = "Salvando…";
  try {
    if (type === 'yield-rule' || type === 'yield-config') {
      await request(`/api/${type}`, { method: 'PUT', body: JSON.stringify(values) });
    } else if (type === 'ledger-payment') {
      await request('/api/payment-ledger', { method: 'PUT', body: JSON.stringify(values) });
    } else if (type === 'investment') {
      await request(form.dataset.id ? `/api/investments/${form.dataset.id}` : '/api/investments', { method: form.dataset.id ? 'PUT' : 'POST', body: JSON.stringify(values) });
    } else if (type === 'movement-preset') {
      await request('/api/movement-presets', { method: 'POST', body: JSON.stringify({ name: values.name, filters: state.movementFilters }) });
    } else if (type === "expense") {
      const reimbursable = values.reimbursable === "on";
      const selectedPerson = values.reimbursementPersonId;
      const shouldCreateReceivable = reimbursable && Boolean(selectedPerson);
      const receivablePayload = shouldCreateReceivable ? {
        personId: selectedPerson === "__new__" ? undefined : selectedPerson,
        newPersonName: selectedPerson === "__new__" ? values.reimbursementPersonName : undefined,
        description: values.description,
        installmentAmount: values.receivableAmount,
        installmentCount: values.receivableInstallmentCount,
        startMonth: values.receivableStartMonth,
      } : null;
      const payload = { ...values, reimbursable };
      for (const field of [
        "reimbursementPersonId",
        "reimbursementPersonName",
        "receivableAmount",
        "receivableInstallmentCount",
        "receivableStartMonth",
      ]) delete payload[field];
      let savedExpense;
      if (form.dataset.id) {
        payload.paymentMethodMonth = state.month;
        savedExpense = await request(`/api/expenses/${form.dataset.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        await request(`/api/expenses/${form.dataset.id}/status`, {
          method: "PUT",
          body: JSON.stringify({ month: state.month, status: values.status, paidAt: dateForSelectedMonth() }),
        });
      } else {
        savedExpense = await request("/api/expenses", { method: "POST", body: JSON.stringify(payload) });
      }
      if (receivablePayload) {
        await request(`/api/expenses/${savedExpense.id}/receivable`, {
          method: "POST",
          body: JSON.stringify(receivablePayload),
        });
      }
    } else if (type === "income") {
      await request(form.dataset.id ? `/api/incomes/${form.dataset.id}` : "/api/incomes", {
        method: form.dataset.id ? "PATCH" : "POST",
        body: JSON.stringify(values),
      });
    } else if (type === "movement") {
      await request(`/api/accounts/${values.accountId}/movements`, { method: "POST", body: JSON.stringify(values) });
    } else if (type === "adjust") {
      await request(`/api/accounts/${form.dataset.accountId}/adjust`, { method: "POST", body: JSON.stringify(values) });
    } else if (type === "account") {
      await request("/api/accounts", { method: "POST", body: JSON.stringify(values) });
    } else if (type === "person") {
      await request("/api/people", { method: "POST", body: JSON.stringify(values) });
    } else if (type === "receivable") {
      await request("/api/receivables", { method: "POST", body: JSON.stringify(values) });
    } else if (type === "receivable-edit") {
      await request(`/api/receivables/${form.dataset.receivableId}`, {
        method: "PATCH",
        body: JSON.stringify({ ...values, syncExpense: values.syncExpense === "on" }),
      });
    } else if (type === "payment") {
      await request(`/api/receivable-installments/${form.dataset.installmentId}/pay`, {
        method: "POST",
        body: JSON.stringify({ ...values, addToMovements: values.addToMovements === "on" }),
      });
    } else if (type === "payment-edit") {
      await request(`/api/receivable-payments/${form.dataset.paymentId}`, {
        method: "PATCH",
        body: JSON.stringify({ ...values, addToMovements: values.addToMovements === "on" }),
      });
    } else if (type === "goal-settings") {
      await request(`/api/goal?month=${state.month}`, { method: "PUT", body: JSON.stringify({ ...values, ...(values.rateMode === 'manual' ? { monthlyRate: Number(values.monthlyRatePercent) / 100 } : {}) }) });
    } else if (type === "goal-event") {
      await request(form.dataset.id
        ? `/api/goal/events/${form.dataset.id}?month=${state.month}`
        : `/api/goal/events?month=${state.month}`, {
        method: form.dataset.id ? "PATCH" : "POST",
        body: JSON.stringify(values),
      });
    } else if (type === "month-close") {
      const result = await request(`/api/months/${state.month}/close`, {
        method: "POST",
        body: JSON.stringify({
          confirmPending: values.confirmPending === "on",
          carryPending: values.carryPending === "on",
        }),
      });
      closeDrawer();
      state.month = result.nextMonth;
      monthPicker.value = result.nextMonth;
      state.view = "dashboard";
      if (location.hash !== "#dashboard") history.replaceState(null, "", "#dashboard");
      toast(`${monthLabel(result.month)} foi fechado. ${monthLabel(result.nextMonth)} está aberto.`);
      await loadData();
      return;
    }
    closeDrawer();
    toast("Atualizado com sucesso.");
    await loadData({ quiet: true });
  } catch (error) {
    toast(error.message, true);
    submit.disabled = false;
    submit.textContent = "Tentar novamente";
  }
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  try {
    if (action === 'dashboard-help') openDashboardHelp(target.dataset.help);
    else if (action === 'close-dashboard-help') closeDashboardHelp();
    else if (action === 'goal-view') {
      state.goalProjectionView = target.dataset.view;
      const scrollY = window.scrollY;
      app.innerHTML = renderGoal();
      inspectGoalMonth(state.data.goal.projection.series.findIndex(point => point.month === state.goalSelectedMonth), true);
      app.querySelector(`[data-action="goal-view"][data-view="${state.goalProjectionView}"]`)?.focus({ preventScroll: true });
      window.scrollTo({ top: scrollY, behavior: 'instant' });
      if (state.goalProjectionView === 'table') app.querySelector('.selected-month')?.scrollIntoView({ block: 'nearest' });
    }
    else if (action === 'open-goal-history') {
      updateGoalHistory();
      app.querySelector('#goal-history-dialog').showModal();
    }
    else if (action === 'close-goal-history') app.querySelector('#goal-history-dialog').close();
    else if (action === 'history-movement') {
      app.querySelector('#goal-history-dialog').close();
      openDrawer('movement');
    }
    else if (action === 'open-investment') openDrawer('investment', { id: target.dataset.id });
    else if (action === 'movement-view') { state.movementView = target.dataset.view; render(); }
    else if (action === 'payment-period') {
      state.month = shiftMonth(state.month, Number(target.dataset.step));
      monthPicker.value = state.month;
      await loadData();
    }
    else if (action === 'ledger-payment') {
      const paid = target.dataset.paid !== 'true';
      const row = state.data.paymentLedger.rows.find(row => row.key === target.dataset.key);
      const cell = row.cells[target.dataset.month];
      if (row.card) {
        openDrawer('ledgerPayment', { key: row.key, month: target.dataset.month });
        return;
      }
      const message = paid
        ? `Confirmar ${row.name} como pago em ${monthLabel(target.dataset.month)}? Total: ${money(cell.total)}.${row.card && cell.posted < cell.total ? ` Inclui ${money(cell.total - cell.posted)} ainda não confirmado na fatura. Confira o valor efetivamente pago antes de continuar.` : ''}`
        : `Desfazer a marcação de pagamento de ${row.name} em ${monthLabel(target.dataset.month)}?`;
      if (!window.confirm(message)) return;
      target.disabled = true;
      try {
        await request('/api/payment-ledger', { method: 'PUT', body: JSON.stringify({ key: target.dataset.key, month: target.dataset.month, expectedTotal: Number(target.dataset.total), paid }) });
        await loadData({ quiet: true });
        toast(paid ? 'Pagamento registrado.' : 'Pagamento desmarcado.');
      } finally { target.disabled = false; }
    }
    else if (action === 'invoice-closure') {
      const row = state.data.paymentLedger.rows.find(item => item.key === target.dataset.key);
      const cell = row.cells[target.dataset.month];
      const closed = !cell.invoiceClosed;
      const message = closed
        ? `Fechar a fatura ${row.name} de ${monthLabel(target.dataset.month)} em ${money(cell.total)}? Novas compras, importações e alterações nessa fatura serão bloqueadas. Você ainda poderá registrar pagamentos.${cell.posted < cell.total ? ` O total inclui ${money(cell.total - cell.posted)} ainda aguardando confirmação.` : ''}`
        : `Reabrir a fatura ${row.name} de ${monthLabel(target.dataset.month)} para permitir alterações? Os pagamentos registrados serão preservados.`;
      if (!window.confirm(message)) return;
      await request('/api/invoice-closure', { method: 'PUT', body: JSON.stringify({ key: row.key, month: target.dataset.month, expectedTotal: cell.total, closed }) });
      closeDrawer();
      await loadData({ quiet: true });
      toast(closed ? 'Fatura fechada para alterações.' : 'Fatura reaberta.');
    }
    else if (action === "close-drawer") closeDrawer();
    else if (action === "import-statement") {
      closeDrawer();
      openStatementImport({ data: state.data, month: state.month, paymentMethods: paymentMethodChoices().filter(name => !['Conta', 'Dinheiro', 'Folha'].includes(name)), request,
        onComplete: async result => { await loadData({ quiet: true }); toast(`${result.created} gasto(s) criado(s), ${result.confirmed} confirmado(s) na fatura.`); } });
    }
    else if (action === "open-month-close") openDrawer("monthClose");
    else if (action === "open-settings") { state.view = "settings"; location.hash = "#settings"; render(); }
    else if (action === "previous-month") {
      state.month = shiftMonth(state.month, -1);
      monthPicker.value = state.month;
      await loadData();
    }
    else if (action === "next-month") {
      state.month = shiftMonth(state.month, 1);
      monthPicker.value = state.month;
      await loadData();
    }
    else if (action === "current-month") {
      state.month = localMonth();
      monthPicker.value = state.month;
      await loadData();
    }
    else if (action === "toggle-values") {
      state.valuesHidden = !state.valuesHidden;
      window.localStorage.setItem("finance-values-hidden", String(state.valuesHidden));
      if (drawer.classList.contains("open")) closeDrawer();
      render();
      toast(state.valuesHidden ? "Valores ocultados." : "Valores exibidos.");
    }
    else if (action === "go-next-month") {
      state.month = target.dataset.month;
      monthPicker.value = state.month;
      await loadData();
    }
    else if (action === "reopen-month") {
      if (window.confirm(`Reabrir ${monthLabel(state.month)}? Os lançamentos e configurações voltarão a aceitar alterações.`)) {
        await request(`/api/months/${state.month}/reopen`, { method: "POST" });
        toast("Mês reaberto para correções.");
        await loadData({ quiet: true });
      }
    }
    else if (action === "open-add-menu") openDrawer("addMenu");
    else if (action === "open-expense") openDrawer("expense");
    else if (action === "open-income") openDrawer("income");
    else if (action === "edit-expense") openDrawer("expense", { id: target.dataset.id });
    else if (action === "edit-income") openDrawer("income", { id: target.dataset.id });
    else if (action === "open-movement") openDrawer("movement", { accountId: target.dataset.accountId });
    else if (action === "open-realized-contribution") openDrawer("movement", {
      fromGoal: true,
      kind: "month_surplus",
      amount: Math.max(0, state.data.dashboard.budget.projectedSavings),
      description: `Aporte realizado de ${monthLabel(state.month)}`,
    });
    else if (action === "open-adjust") openDrawer("adjust", { accountId: target.dataset.accountId });
    else if (action === "open-account") openDrawer("account");
    else if (action === "open-person") openDrawer("person");
    else if (action === "toggle-hidden-people") {
      state.showHiddenPeople = !state.showHiddenPeople;
      render();
    }
    else if (action === "toggle-person-visibility") {
      const person = state.data.people.find(person => person.id === Number(target.dataset.personId));
      if (!person) return;
      target.disabled = true;
      try {
        await request(`/api/people/${person.id}/visibility`, { method: "PUT", body: JSON.stringify({ hidden: !person.hidden }) });
        await loadData({ quiet: true });
        toast(person.hidden ? "Pessoa reexibida na lista principal." : "Pessoa oculta. Você pode reexibi-la em Pessoas ocultas.");
      } finally { target.disabled = false; }
    }
    else if (action === "open-receivable") {
      if (!state.data.people.length) openDrawer("person");
      else openDrawer("receivable", { personId: target.dataset.personId });
    } else if (action === "edit-receivable") openDrawer("receivableEdit", { receivableId: target.dataset.id });
    else if (action === "pay-installment") openDrawer("payment", { installmentId: target.dataset.id });
    else if (action === "manage-installment-payments") {
      const found = findInstallment(target.dataset.id);
      if ((found.installment.payments || []).length === 1) {
        openDrawer("paymentEdit", { paymentId: found.installment.payments[0].id });
      } else {
        openDrawer("paymentHistory", { installmentId: found.installment.id });
      }
    }
    else if (action === "delete-receivable") {
      const found = findReceivable(target.dataset.id);
      const payments = found.receivable.installments.flatMap(item => item.payments || []);
      const received = payments.reduce((sum, item) => sum + Number(item.amount), 0);
      const message = `Excluir “${found.receivable.description}” de ${found.person.name}?\n\nTodas as ${found.receivable.installments.length} parcelas serão removidas.${payments.length ? `\nSerão desfeitos ${payments.length} recebimentos, totalizando ${money(received)}, e removidas as entradas vinculadas em Lançamentos e Caixinhas, quando existirem. Isso pode reduzir o saldo das caixinhas.` : '\nEste item não tem recebimentos registrados.'}\n\nO gasto vinculado em Lançamentos será mantido. Será criado um backup antes da exclusão.`;
      if (!window.confirm(message)) return;
      target.disabled = true;
      try {
        await request(`/api/receivables/${found.receivable.id}`, { method: 'DELETE' });
        closeDrawer();
        await loadData({ quiet: true });
        toast('Item excluído. Backup criado antes da exclusão.');
      } finally { target.disabled = false; }
    }
    else if (action === "edit-receivable-payment") openDrawer("paymentEdit", { paymentId: target.dataset.id });
    else if (action === "undo-receivable-payment") {
      if (window.confirm("Desfazer este recebimento? A parcela voltará a ficar pendente e os registros vinculados em Lançamentos e Caixinhas, se existirem, serão removidos.")) {
        await request(`/api/receivable-payments/${target.dataset.id}`, { method: "DELETE" });
        closeDrawer();
        toast("Recebimento desfeito. A parcela voltou a ficar pendente.");
        await loadData({ quiet: true });
      }
    }
    else if (action === 'open-yield-details') openDrawer('yieldDetails');
    else if (action === 'manage-account') openDrawer('manageAccount', { id: target.dataset.id });
    else if (action === 'manage-investment') openDrawer('manageInvestment', { id: target.dataset.id });
    else if (action === 'open-yield-rule') openDrawer('yieldRule', { kind: target.dataset.kind, id: target.dataset.id });
    else if (action === 'open-yield-config') openDrawer('yieldConfig');
    else if (action === "open-goal-settings") openDrawer("goalSettings");
    else if (action === "open-goal-event") openDrawer("goalEvent");
    else if (action === "edit-goal-event") openDrawer("goalEvent", { id: target.dataset.id });
    else if (action === 'position-movement-menu') {
      const menu = document.getElementById(target.getAttribute('popovertarget'));
      const rect = target.getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(rect.right - 210, window.innerWidth - 218))}px`;
      menu.style.top = `${Math.max(8, Math.min(rect.bottom + 5, window.innerHeight - 120))}px`;
    }
    else if (action === 'toggle-movement-filters') {
      state.movementFiltersExpanded = !state.movementFiltersExpanded;
      render();
      app.querySelector('[data-action="toggle-movement-filters"]')?.focus();
    }
    else if (action === 'save-movement-filter') openDrawer('saveMovementFilter');
    else if (action === 'manage-movement-filters') openDrawer('manageMovementFilters');
    else if (action === 'delete-movement-preset') {
      if (window.confirm('Remover esta combinação salva? Seus lançamentos não serão alterados.')) {
        await request(`/api/movement-presets/${target.dataset.id}`, { method: 'DELETE' });
        await loadData({ quiet: true });
        openDrawer('manageMovementFilters');
        toast('Combinação removida.');
      }
    }
    else if (action === 'remove-movement-filter') {
      state.movementFilters[target.dataset.filter] = emptyMovementFilters()[target.dataset.filter];
      render();
      app.querySelector('[data-movement-filter="description"]')?.focus();
    }
    else if (action === "clear-movement-filters") {
      state.movementFilters = emptyMovementFilters();
      render();
      app.querySelector('[data-movement-filter="description"]')?.focus();
    }
    else if (action === "filter-goal-history") {
      state.goalHistoryFilter = target.dataset.filter;
      updateGoalHistory();
      app.querySelector(`[data-action="filter-goal-history"][data-filter="${state.goalHistoryFilter}"]`)?.focus();
    }
    else if (action === "create-backup") {
      const backup = await request("/api/system/backup", { method: "POST" });
      toast(`Backup criado: ${backup.filename}`);
      await loadData({ quiet: true });
    } else if (action === "shutdown-app") {
      if (window.confirm("Encerrar o Meu Caixa agora? Seus dados continuarão salvos.")) {
        const result = await request("/api/system/shutdown", { method: "POST" });
        app.innerHTML = `<div class="offline-state"><span class="eyebrow">Aplicativo encerrado</span><h1>${escapeHtml(result.message)}</h1><p>Para abrir novamente, use o arquivo <strong>o iniciador do Meu Caixa</strong>. O mesmo banco será reutilizado.</p></div>`;
        toast("Aplicativo encerrado com segurança.");
      }
    }
    else if (action === "toggle-expense") {
      await request(`/api/expenses/${target.dataset.id}/status`, { method: "PUT", body: JSON.stringify({ month: state.month, status: target.dataset.status, paidAt: dateForSelectedMonth() }) });
      const isCard = target.dataset.card === "true";
      toast(isCard
        ? target.dataset.status === "paid" ? "Cobrança confirmada na fatura." : "Cobrança retirada da fatura."
        : target.dataset.status === "paid" ? "Gasto marcado como pago." : "Pagamento desfeito.");
      await loadData({ quiet: true });
    } else if (action === "archive-expense") {
      if (window.confirm("Arquivar este gasto e removê-lo dos próximos meses?")) {
        await request(`/api/expenses/${target.dataset.id}`, { method: "DELETE" });
        toast("Gasto arquivado.");
        await loadData({ quiet: true });
      }
    } else if (action === "delete-income") {
      if (window.confirm("Excluir esta entrada?")) {
        await request(`/api/incomes/${target.dataset.id}`, { method: "DELETE" });
        toast("Entrada excluída.");
        await loadData({ quiet: true });
      }
    } else if (action === "receive-income") {
      await request(`/api/incomes/${target.dataset.id}/status`, { method: "PUT", body: JSON.stringify({ status: "received" }) });
      toast("Entrada marcada como recebida.");
      await loadData({ quiet: true });
    } else if (action === "delete-goal-event") {
      if (window.confirm("Excluir este aporte planejado?")) {
        await request(`/api/goal/events/${target.dataset.id}?month=${state.month}`, { method: "DELETE" });
        toast("Aporte removido.");
        await loadData({ quiet: true });
      }
    }
  } catch (error) {
    toast(error.message, true);
  }
});

drawerBackdrop.addEventListener("click", closeDrawer);
drawerContent.addEventListener("submit", (event) => {
  event.preventDefault();
  submitDrawer(event.target);
});

drawerContent.addEventListener("change", (event) => {
  if (event.target.matches('[data-form="expense"] [name="kind"]')) {
    syncInstallmentField(event.target.form);
  }
  if (event.target.matches("[data-reimbursable-toggle], [data-reimbursement-fields] [name=\"reimbursementPersonId\"]")) {
    syncReimbursementFields(event.target.form);
  }
});

app.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-inline-form]");
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  submit.textContent = "Salvando…";
  try {
    if (form.dataset.inlineForm === "month-settings") {
      await request(`/api/settings/${state.month}`, { method: "PUT", body: JSON.stringify(formValues(form)) });
      toast("Configurações do mês salvas.");
    } else if (form.dataset.inlineForm === "app-settings") {
      await request("/api/config", { method: "PUT", body: JSON.stringify(formValues(form)) });
      toast("Padrão dos lançamentos salvo.");
    }
    await loadData({ quiet: true });
  } catch (error) {
    toast(error.message, true);
    submit.disabled = false;
    submit.textContent = "Tentar novamente";
  }
});

let movementDescriptionTimer;
app.addEventListener("input", (event) => {
  const control = event.target.closest('[data-movement-filter="description"]');
  if (!control) return;
  state.movementFilters.description = control.value;
  window.clearTimeout(movementDescriptionTimer);
  movementDescriptionTimer = window.setTimeout(() => {
    const cursor = control.selectionStart ?? control.value.length;
    render();
    const nextControl = app.querySelector('[data-movement-filter="description"]');
    nextControl?.focus({ preventScroll: true });
    nextControl?.setSelectionRange(cursor, cursor);
  }, 120);
});

app.addEventListener("change", (event) => {
  if (event.target.matches('[data-history-account], [data-history-month]')) {
    const account = event.target.matches('[data-history-account]');
    state[account ? 'goalHistoryAccount' : 'goalHistoryMonth'] = event.target.value;
    updateGoalHistory();
    app.querySelector(account ? '[data-history-account]' : '[data-history-month]')?.focus();
    return;
  }
  const presetControl = event.target.closest('[data-movement-preset]');
  if (presetControl) {
    const preset = (state.data.movementPresets || []).find(item => item.id === presetControl.value);
    if (preset) state.movementFilters = normalizeMovementFilters(preset.filters);
    render();
    app.querySelector('[data-movement-preset]')?.focus();
    return;
  }
  const dashboardCard = event.target.closest("[data-dashboard-card]");
  if (dashboardCard) {
    state.dashboardCardFilter = dashboardCard.value;
    render();
    return;
  }
  const control = event.target.closest("[data-movement-filter]");
  if (!control || control.dataset.movementFilter === "description") return;
  const key = control.dataset.movementFilter;
  if (Object.hasOwn(state.movementFilters, key)) state.movementFilters[key] = control.value;
  state.movementFilters = normalizeMovementFilters(state.movementFilters);
  render();
  app.querySelector(`[data-movement-filter="${key}"]`)?.focus();
});

monthPicker.addEventListener("change", () => {
  state.month = monthPicker.value;
  loadData();
});

window.addEventListener("hashchange", () => {
  state.view = location.hash.slice(1) || "dashboard";
  render();
  app.focus({ preventScroll: true });
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && drawer.classList.contains("open")) closeDrawer();
});

syncPrivacyToggle();
loadData();

// Switching modes preserves the manually configured rate.
drawerContent.addEventListener('change', event => {
  if (event.target.matches('[data-rate-mode]')) {
    event.target.form.elements.monthlyRatePercent.disabled = event.target.value === 'portfolio';
  }
});
