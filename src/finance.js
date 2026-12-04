export function assertMonth(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) {
    throw new Error("Mês inválido. Use o formato AAAA-MM.");
  }
  return month;
}

export function monthIndex(month) {
  assertMonth(month);
  const [year, monthNumber] = month.split("-").map(Number);
  return year * 12 + monthNumber - 1;
}

export function indexToMonth(index) {
  const year = Math.floor(index / 12);
  const monthNumber = (index % 12) + 1;
  return `${year}-${String(monthNumber).padStart(2, "0")}`;
}

export function addMonths(month, count) {
  return indexToMonth(monthIndex(month) + Number(count));
}

export function monthsBetween(startMonth, endMonth) {
  return monthIndex(endMonth) - monthIndex(startMonth);
}

export function expenseAppliesToMonth(expense, month) {
  if (!expense.active || monthsBetween(expense.start_month, month) < 0) return false;
  if (expense.end_month && monthsBetween(month, expense.end_month) < 0) return false;

  const elapsed = monthsBetween(expense.start_month, month);
  if (expense.kind === "one_time") return elapsed === 0;
  if (expense.kind === "installment") return elapsed < Number(expense.installment_count || 0);
  return expense.kind === "fixed";
}

export function expenseForMonth(expense, occurrence, month) {
  const elapsed = monthsBetween(expense.start_month, month);
  return {
    ...expense,
    month,
    amount: Number(occurrence?.actual_amount ?? expense.amount),
    status: occurrence?.status ?? "planned",
    paid_at: occurrence?.paid_at ?? null,
    installment_number: expense.kind === "installment" ? elapsed + 1 : null,
  };
}

export function calculateMonthlyBudget({
  salary = 0,
  additionalIncome = 0,
  pendingReimbursements = 0,
  receivedReimbursements = 0,
  expenses = 0,
  savingsTarget = 0,
  actualSavingsMovement = 0,
}) {
  // Receipts already represented by an income must be excluded by the caller.
  const totalIncome = Number(salary) + Number(additionalIncome)
    + Number(pendingReimbursements) + Number(receivedReimbursements);
  const totalExpenses = Number(expenses);
  const balanceBeforeSavingsTarget = totalIncome - totalExpenses;
  const projectedSavings = Math.max(0, balanceBeforeSavingsTarget);
  const availableToSpend = Math.max(0, balanceBeforeSavingsTarget - Number(savingsTarget));
  const cashDeficit = Math.max(0, -balanceBeforeSavingsTarget);
  const targetGap = Math.max(0, Number(savingsTarget) - balanceBeforeSavingsTarget);
  const availableWithoutPendingReimbursements = Math.max(0,
    balanceBeforeSavingsTarget - Number(pendingReimbursements) - Number(savingsTarget));

  return {
    totalIncome,
    totalExpenses,
    balanceBeforeSavingsTarget,
    projectedSavings,
    availableToSpend,
    pendingReimbursements: Number(pendingReimbursements),
    receivedReimbursements: Number(receivedReimbursements),
    availableWithoutPendingReimbursements,
    spendingDependentOnReimbursements: availableToSpend - availableWithoutPendingReimbursements,
    cashDeficit,
    savingsTarget: Number(savingsTarget),
    targetGap,
    targetProgress: Number(savingsTarget) > 0
      ? Math.max(0, projectedSavings / Number(savingsTarget))
      : 0,
    actualSavingsMovement: Number(actualSavingsMovement),
  };
}

export function projectGoal({
  startingBalance,
  targetAmount,
  monthlyContribution,
  monthlyRate,
  startMonth,
  events = [],
  maxMonths = 1200,
  interestForMonth = null,
}) {
  let balance = Number(startingBalance);
  const target = Number(targetAmount);
  const contribution = Number(monthlyContribution);
  const rate = Number(monthlyRate);
  const eventsByMonth = new Map();
  const totalsByMonth = new Map();

  for (const event of events) {
    if (event.status === 'received' || event.month < startMonth) continue;
    if (event.planned_total != null) {
      totalsByMonth.set(event.month, Number(event.planned_total));
    } else {
      eventsByMonth.set(event.month, (eventsByMonth.get(event.month) || 0) + Number(event.amount));
    }
  }

  // The reference balance is already recorded. Add only explicit pending plans
  // for this month; do not assume another regular deposit or a full month of yield.
  const opening = balance;
  const referenceTotal = totalsByMonth.get(startMonth);
  const referenceContribution = referenceTotal === undefined ? 0 : Math.min(contribution, referenceTotal);
  const referenceExtra = (eventsByMonth.get(startMonth) || 0)
    + (referenceTotal === undefined ? 0 : Math.max(0, referenceTotal - referenceContribution));
  balance += referenceContribution + referenceExtra;
  const series = [{ month: startMonth, opening, balance, contribution: referenceContribution, extra: referenceExtra }];
  if (balance >= target) {
    return { months: 0, projectedMonth: startMonth, balance, series };
  }

  if (balance <= 0 && contribution <= 0 && events.length === 0) {
    return { months: null, projectedMonth: null, balance, series };
  }

  for (let step = 1; step <= maxMonths; step += 1) {
    const month = addMonths(startMonth, step);
    const plannedTotal = totalsByMonth.get(month);
    const regular = plannedTotal === undefined ? contribution : Math.min(contribution, plannedTotal);
    const extra = (eventsByMonth.get(month) || 0) + (plannedTotal === undefined ? 0 : Math.max(0, plannedTotal - regular));
    const interest = interestForMonth ? interestForMonth(month, balance) : balance * rate;
    balance = balance + interest + regular + extra;
    series.push({ month, balance, contribution: regular, extra });
    if (balance >= target) {
      return { months: step, projectedMonth: month, balance, series };
    }
  }

  return { months: null, projectedMonth: null, balance, series };
}

export function groupByCategory(expenses) {
  const totals = new Map();
  for (const expense of expenses) {
    const category = expense.category || "Sem categoria";
    totals.set(category, (totals.get(category) || 0) + Number(expense.amount));
  }
  return [...totals.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((left, right) => right.amount - left.amount);
}
