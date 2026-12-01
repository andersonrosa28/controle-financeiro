// Both presentations use the same monthly series; no second projection formula.
export function goalChartLayout(series, target) {
  const width = Math.max(640, (series.length - 1) * 112 + 128);
  const height = 380;
  const left = 64;
  const right = width - 64;
  const top = 48;
  const bottom = 304;
  const max = Math.max(Number(target), ...series.map(point => Number(point.balance)), 1);
  const y = value => bottom - Number(value) / max * (bottom - top);
  return { width, height, left, right, top, bottom, targetY: y(target),
    coords: series.map((point, index) => ({
      x: left + index / Math.max(1, series.length - 1) * (right - left), y: y(point.balance),
    })),
  };
}

export function projectionRows(series) {
  return series.map((point, index) => {
    const opening = index ? Number(series[index - 1].balance) : Number(point.balance);
    const contribution = index ? Number(point.contribution || 0) : 0;
    const extra = index ? Number(point.extra || 0) : 0;
    return { month: point.month, opening, contribution, extra,
      interest: index ? Number(point.balance) - opening - contribution - extra : 0,
      closing: Number(point.balance), initial: index === 0 };
  });
}

export function filterGoalHistory(entries, { account = 'all', month = 'all', kind = 'all' } = {}) {
  return entries.filter(entry => {
    if (account !== 'all' && String(entry.account_id) !== String(account)) return false;
    if (month !== 'all' && entry.date.slice(0, 7) !== month) return false;
    if (kind === 'contribution') return entry.kind === 'month_surplus';
    if (kind === 'entry') return entry.amount > 0 && !entry.isOpening;
    if (kind === 'exit') return entry.amount < 0;
    return kind === 'all' || entry.kind === kind;
  });
}
