// Conservative BRL screenshot parsing. OCR is evidence for review, never a posting instruction.
export function normalizeStatementText(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function parseStatementText(text) {
  const rows = [], skipped = [];
  const summary = /\b(total|saldo|limite|vencimento|pagamento|pago|credito|estorno|resumo|minimo|encargos|juros|cotacao|dolar|usd)\b/;
  for (const raw of String(text).split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
    const values = [...raw.matchAll(/(?:R\$\s*)?(-?\s*\d+(?:\.\d{3})*,\d{2})(?:\s*-)?/g)];
    if (!values.length) { skipped.push({ text: raw, reason: 'Sem valor em reais reconhecido' }); continue; }
    const match = values.at(-1);
    const amount = Number(match[1].replace(/\s|\./g, '').replace(',', '.'));
    if (summary.test(normalizeStatementText(raw)) || amount <= 0 || /-\s*$/.test(match[0]) || values.length !== 1) {
      skipped.push({ text: raw, reason: 'Resumo, crédito, valor negativo ou múltiplos valores: revisar manualmente' }); continue;
    }
    const date = raw.match(/^\s*(\d{2}[/.]\d{2}(?:[/.]\d{4})?)\s+/)?.[1] || '';
    let description = raw.slice(0, match.index).replace(/^\s*\d{2}[/.]\d{2}(?:[/.]\d{4})?\s+/, '').trim();
    const parcel = description.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
    if (parcel) description = description.replace(parcel[0], '').trim();
    if (!/[a-zÀ-ÿ]/i.test(description)) { skipped.push({ text: raw, reason: 'Descrição não identificada' }); continue; }
    rows.push({ description, amount, date, raw, installmentHint: parcel ? parcel[0] : '',
      remainingHint: parcel && +parcel[2] >= +parcel[1] ? +parcel[2] - +parcel[1] + 1 : null });
  }
  return { rows, skipped };
}

// Typed expenses have a different grammar from OCR rows. Keep OCR conservative.
export function parseExpenseText(text) {
  const rows = [], skipped = [];
  for (const raw of String(text).split(/[\n;]+/).map(s => s.trim()).filter(Boolean)) {
    const normalized = normalizeStatementText(raw);
    if (/\b(estorno|reembolso|recebi|recebido|salario|saldo|limite|total|resumo|minimo|juros|encargos|pagamento da fatura|paguei a fatura|dolar|dolares|usd|eur|euro|euros)\b/.test(normalized) || /(?<!R)\$|€/i.test(raw)) {
      skipped.push({ text: raw, reason: 'Parece uma entrada, resumo ou outra moeda. Use um lançamento manual.' }); continue;
    }
    let working = raw;
    const date = working.match(/^\s*(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s+/)?.[1] || '';
    if (date) working = working.slice(working.indexOf(date) + date.length);
    working = working.replace(/\b(?:no dia|dia|em)\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/gi, '')
      .replace(/\b(?:no dia|dia)\s+\d{1,2}\b/gi, '');
    const parcel = working.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
    if (parcel) working = working.replace(parcel[0], '');
    const times = working.match(/\b(?:em\s+)?(\d{1,3})\s*(?:x|parcelas?)\s*(?:de\s*)?/i);
    if (times) working = working.replace(times[0], '');
    const amounts = [...working.matchAll(/(?<![\p{L}\d])(?:R\$\s*)?[+-]?\s*\d[\d.,]*(?:\s*(?:reais|real))?(?![\p{L}\d])/giu)];
    if (amounts.length !== 1) {
      skipped.push({ text: raw, reason: amounts.length ? 'Há vários valores. Escreva um gasto por linha, com o valor da parcela ou da compra.' : 'Informe o valor em números, por exemplo: Uber 50.' }); continue;
    }
    const match = amounts[0];
    const token = match[0].replace(/R\$|reais|real|\s/gi, '').replace(/[.,]$/, '');
    let numeric;
    if (/^\+?\d+(?:,\d{1,2})?$/.test(token)) numeric = token.replace(',', '.');
    else if (/^\+?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(token)) numeric = token.replaceAll('.', '').replace(',', '.');
    else if (/^\+?\d+\.\d{1,2}$/.test(token)) numeric = token;
    const amount = Number(numeric);
    if (!Number.isFinite(amount) || amount <= 0 || /[-−]\s*$/.test(working.slice(0, match.index)) || /^\s*[-−)]/.test(working.slice(match.index + match[0].length)) || working.includes('(') && working.includes(')')) {
      skipped.push({ text: raw, reason: 'Valor negativo, inválido ou ambíguo. Revise o texto.' }); continue;
    }
    // Multiple named purchases for a single value would require an arbitrary allocation.
    if (times && !/\b(?:de|cada|parcela)\b/i.test(raw)) {
      skipped.push({ text: raw, reason: 'Não ficou claro se este é o total ou o valor de cada parcela. Ex.: curso em 3x de 50.' }); continue;
    }
    let description = (working.slice(0, match.index) + ' ' + working.slice(match.index + match[0].length))
      .replace(/^\s*(?:eu\s+)?(?:gastei|paguei|comprei|lancei|adicionar|adicione|lançar|lancar|lance)\b\s*/i, '')
      .replace(/^\s*(?:(?:um|uma|o|a|de|do|da|no|na|nos|nas|com|em|por|foi|valor)\s+)+/i, '')
      .replace(/\s+(?:por|de|no valor de|no valor|foi|custou|cada|reais|real)\s*$/i, '')
      .replace(/^[\s:,-]+|[\s:,.!-]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!/[a-zÀ-ÿ]/i.test(description)) { skipped.push({ text: raw, reason: 'Faltou dizer qual foi o gasto. Ex.: gastei 50 de Uber.' }); continue; }
    const installmentHint = parcel ? parcel[0] : times ? `${times[1]} parcelas` : '';
    const remainingHint = parcel && +parcel[2] >= +parcel[1] ? +parcel[2] - +parcel[1] + 1 : times ? +times[1] : null;
    rows.push({ description, amount, date, raw, installmentHint, remainingHint });
  }
  return { rows, skipped };
}
