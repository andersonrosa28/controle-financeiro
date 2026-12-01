export const emptyMovementFilters = () => ({ description: '', card: 'all', person: 'all', status: 'all', nature: 'all', kind: 'all', installmentStage: 'all' });

// Counts future installments only; invoice confirmation does not affect progress.
export function installmentProgress(item) {
  const current = Number(item.installment_number);
  const total = Number(item.installment_count);
  if (item.kind !== 'installment' || !Number.isInteger(current) || !Number.isInteger(total) || current < 1 || total < current) return null;
  const remaining = total - current;
  return {
    remaining,
    label: remaining === 0 ? 'Última parcela' : remaining <= 2 ? `Mais ${remaining} após esta` : '',
    tone: remaining === 0 ? 'last' : 'ending',
  };
}

export function normalizeMovementFilters(input = {}) {
  const filters = emptyMovementFilters();
  for (const key of ['description', 'card', 'person']) {
    if (typeof input[key] === 'string') filters[key] = input[key].trim().slice(0, 200) || filters[key];
  }
  for (const [key, values] of Object.entries({ status: ['all', 'open', 'realized'], nature: ['all', 'expense', 'income'], kind: ['all', 'fixed', 'installment', 'one_time'], installmentStage: ['all', 'last', 'ending'] })) {
    if (values.includes(input[key])) filters[key] = input[key];
  }
  if (filters.nature === 'income') filters.kind = 'all';
  if (filters.nature === 'income' || !['all', 'installment'].includes(filters.kind)) filters.installmentStage = 'all';
  return filters;
}

const normalizeText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();

export function matchesMovement(item, filters) {
  const realized = ['paid', 'received'].includes(item.status);
  const progress = item.rowType === 'expense' ? installmentProgress(item) : null;
  return (!filters.description || normalizeText(item.description).includes(normalizeText(filters.description)))
    && (filters.card === 'all' || (item.rowType === 'expense' && item.payment_method === filters.card))
    && (filters.person === 'all' || (item.rowType === 'expense' && (filters.person === 'none' ? !(item.linked_people || []).length : (item.linked_people || []).includes(filters.person))))
    && (filters.status === 'all' || (filters.status === 'realized' ? realized : !realized))
    && (filters.nature === 'all' || item.rowType === filters.nature)
    && (filters.kind === 'all' || (item.rowType === 'expense' && item.kind === filters.kind))
    && (!filters.installmentStage || filters.installmentStage === 'all' || (progress !== null && (filters.installmentStage === 'last' ? progress.remaining === 0 : progress.remaining <= 2)));
}
