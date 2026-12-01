// Labels are derived from the configured target, never from the initial seed.
export function goalLabel(target, hidden = false) {
  if (hidden) return 'Meta R$ ••••';
  const value = Number(target);
  if (!Number.isFinite(value) || value <= 0) return 'Meta financeira';
  const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  // Only abbreviate when this preserves the exact configured amount.
  for (const [unit, suffix] of [[1e9, 'bi'], [1e6, 'mi'], [1e3, 'mil']]) {
    if (value >= unit && Number.isInteger(value / (unit / 100))) {
      return `Meta R$ ${number.format(value / unit)} ${suffix}`;
    }
  }
  return `Meta ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)}`;
}

export function editableGoalName(name) {
  // Legacy automatically generated name; custom names remain unchanged.
  return /^Rumo a R\$ 1 milhão$/i.test(String(name || '').trim()) ? 'Minha meta financeira' : name;
}
