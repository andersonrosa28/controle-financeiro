const pct = value => Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
export function yieldRuleText(row, money) {
  if (!row?.rule) return 'Rendimento não configurado';
  const r = row.rule;
  let text = r.cap_amount == null ? `${pct(r.cdi_percent)}% do CDI sobre todo o saldo`
    : `${pct(r.cdi_percent)}% do CDI até ${money(r.cap_amount)} · excedente a ${pct(r.overflow_percent)}%`;
  if (r.maturity_month) text += ` · vencimento ${r.maturity_month.slice(5)}/${r.maturity_month.slice(0,4)} · depois ${pct(r.after_percent)}% do CDI`;
  return text;
}
export function yieldSummary(report, money, escapeHtml) {
  const configured = report.config.annual_rate != null;
  return `<section class="yield-summary" aria-label="Estimativa de rendimento da carteira">
    <div class="yield-summary-heading"><div><span class="eyebrow">Rendimento estimado</span><h2>${configured ? money(report.income) + ' por mês' : 'Configure o CDI de referência'}</h2><p>${configured ? `${pct(report.monthlyRate * 100)}% a.m. sobre o patrimônio total · estimativa bruta` : 'Cadastre as taxas de cada caixinha ou renda fixa para somar a estimativa automaticamente.'}</p></div><button class="secondary-button compact-button" data-action="open-yield-config">CDI e premissas</button></div>
    ${configured ? `<p>CDI de referência: <strong>${pct(report.config.annual_rate * 100)}% a.a.</strong> · informado em ${escapeHtml(report.config.rate_date.split('-').reverse().join('/'))}. Novos aportes na simulação: ${pct(report.config.new_money_percent)}% do CDI.</p>` : ''}
    <details><summary>Como calculamos</summary><p>O cálculo separa o saldo dentro do limite e o excedente. Converte o CDI anual em taxa diária (252 dias úteis), aplica o percentual de cada faixa e simula 21 dias úteis. Soma os rendimentos e divide pelo patrimônio total para obter a taxa mensal equivalente.</p><p>Estimativa bruta, sem IR, IOF ou taxas; não é rendimento realizado. Os saldos continuam sendo os que você informou. Na projeção, limites são respeitados conforme o dinheiro cresce; novos aportes usam a premissa acima. Como o vencimento é informado por mês, a taxa do CDB vale até esse mês inteiro; depois vale a taxa configurada para reinvestimento.</p><p>O CDI fica constante na simulação e pode ser atualizado aqui. Consulte a <a href="https://www.anbima.com.br/informacoes/indicadores/" target="_blank" rel="noopener noreferrer">referência DI-B3 da ANBIMA</a>.</p></details>
    ${report.unconfigured.length ? `<p class="yield-warning">Sem rendimento presumido: ${escapeHtml(report.unconfigured.join(', '))} (${money(report.unconfiguredBalance)}). Esses valores compõem o patrimônio, mas rendem zero na projeção automática até terem uma regra; ações e FIIs não seguem CDI.</p>` : ''}
  </section>`;
}
export function yieldRuleForm(row, month, escapeHtml) {
  const r = row.rule || {};
  return `<form class="form-grid" data-form="yield-rule"><input type="hidden" name="kind" value="${row.kind}" /><input type="hidden" name="assetId" value="${row.id}" />
    <div class="form-field full"><label>Válido a partir de<input name="month" type="month" value="${month}" required /></label></div>
    <div class="form-field"><label>Rendimento (% do CDI)<input name="cdiPercent" type="number" min="0" max="1000" step="0.01" value="${r.cdi_percent ?? 100}" required /></label></div>
    <div class="form-field"><label>Limite dessa taxa (R$)<input name="capAmount" type="number" min="0" step="0.01" value="${r.cap_amount ?? ''}" placeholder="Sem limite" /></label></div>
    <div class="form-field"><label>Excedente (% do CDI)<input name="overflowPercent" type="number" min="0" max="1000" step="0.01" value="${r.overflow_percent ?? 100}" required /></label></div>
    <div class="form-field"><label>Mês de vencimento (opcional)<input name="maturityMonth" type="month" value="${escapeHtml(r.maturity_month || '')}" /></label></div>
    <div class="form-field full"><label>Após vencimento (% do CDI)<input name="afterPercent" type="number" min="0" max="1000" step="0.01" value="${r.after_percent ?? 100}" required /></label></div>
    <p class="form-note full">Em CDB sem teto, deixe o limite vazio. A taxa após vencimento é uma premissa de reinvestimento, não uma renovação contratada. Alterar a regra não registra rendimentos nem modifica meses anteriores.</p>
    <div class="form-actions"><button type="button" class="ghost-button" data-action="close-drawer">Cancelar</button><button type="submit" class="primary-button">Salvar rendimento</button></div></form>`;
}
