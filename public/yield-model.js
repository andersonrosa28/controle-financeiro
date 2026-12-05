// Gross estimates: 252 business days/year and a representative 21-day month.
export function cdiMonthlyRate(annualRate, percent = 100) {
  const daily = Math.expm1(Math.log1p(annualRate) / 252);
  return Math.expm1(21 * Math.log1p(daily * percent / 100));
}

export function estimateHolding(balance, rule, annualRate, month) {
  if (!rule || annualRate == null) return { income: 0, preferred: 0, remainder: 0, expired: false };
  const expired = Boolean(rule.maturity_month && month > rule.maturity_month);
  const preferred = expired ? 0 : Math.min(Math.max(0, balance), rule.cap_amount ?? Infinity);
  const remainder = Math.max(0, balance - preferred);
  const income = preferred * cdiMonthlyRate(annualRate, rule.cdi_percent)
    + remainder * cdiMonthlyRate(annualRate, expired ? rule.after_percent : rule.overflow_percent);
  return { income, preferred, remainder, expired };
}

export function summarizeYield(holdings, config, month) {
  const rows = holdings.map(item => ({ ...item, ...estimateHolding(item.balance, item.rule, config.annual_rate, month) }));
  const total = rows.reduce((sum, item) => sum + item.balance, 0);
  const income = rows.reduce((sum, item) => sum + item.income, 0);
  const unconfigured = rows.filter(item => !item.rule && item.balance > 0);
  return { config, rows, total, income, monthlyRate: total > 0 ? income / total : 0,
    unconfigured: unconfigured.map(item => item.name), unconfiguredBalance: unconfigured.reduce((sum, item) => sum + item.balance, 0) };
}

// Simulate each holding independently, preserving caps as balances grow. All new
// money goes into a separate pool at the explicit new-money assumption.
export function portfolioInterest(holdings, config) {
  const positions = holdings.map(item => ({ ...item }));
  let pool = 0;
  return (month, opening) => {
    const tracked = positions.reduce((sum, item) => sum + item.balance, 0) + pool;
    pool += opening - tracked;
    let income = pool * cdiMonthlyRate(config.annual_rate ?? 0, config.new_money_percent);
    pool += income;
    for (const item of positions) {
      const earned = estimateHolding(item.balance, item.rule, config.annual_rate, month).income;
      item.balance += earned;
      income += earned;
    }
    return income;
  };
}

// Each point is income for one representative month, not portfolio balance.
// No deposits, withdrawals, or goal events are included. Inputs stay untouched.
export function monthlyYieldSeries(holdings, config, startMonth, count = 12) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)) throw new Error('Mês inválido.');
  if (!Number.isInteger(count) || count < 1 || count > 120) throw new Error('Período inválido.');
  if (config.annual_rate == null) return [];
  const positions = holdings.map(item => ({ ...item }));
  const [year, month] = startMonth.split('-').map(Number);
  let accumulated = 0;
  return Array.from({ length: count }, (_, index) => {
    const serial = year * 12 + month - 1 + index;
    const period = `${Math.floor(serial / 12)}-${String(serial % 12 + 1).padStart(2, '0')}`;
    let income = 0;
    for (const item of positions) {
      const earned = estimateHolding(item.balance, item.rule, config.annual_rate, period).income;
      item.balance += earned;
      income += earned;
    }
    accumulated += income;
    return { month: period, income, accumulated };
  });
}
