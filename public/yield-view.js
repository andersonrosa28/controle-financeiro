import { monthlyYieldSeries } from './yield-model.js';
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
    <div class="yield-summary-heading"><span class="eyebrow">Rendimento mensal estimado</span><button class="ghost-button compact-button" data-action="open-yield-details">Detalhes</button></div>
    <strong class="yield-summary-value">${configured ? money(report.income) : '—'}</strong>
    <small>${configured ? `${pct(report.monthlyRate * 100)}% a.m. · bruto` : 'CDI não informado'}${report.unconfigured.length ? ` · ${report.unconfigured.length} ativos sem estimativa` : ''}</small>
  </section>`;
}
export function yieldDetails(report, money, escapeHtml) {
  return `<div class="portfolio-inspector">
    <strong>${report.config.annual_rate == null ? 'CDI não informado' : money(report.income) + ' / mês'}</strong><p>Estimativa bruta, sem IR, IOF ou taxas.</p>
    <dl><dt>CDI de referência</dt><dd>${report.config.annual_rate == null ? '—' : pct(report.config.annual_rate * 100) + '% a.a.'}</dd><dt>Data da taxa</dt><dd>${report.config.rate_date ? escapeHtml(report.config.rate_date.split('-').reverse().join('/')) : '—'}</dd><dt>Novos aportes</dt><dd>${pct(report.config.new_money_percent)}% do CDI</dd></dl>
    <button class="secondary-button" data-action="open-yield-config">Editar CDI e premissas</button>
    ${report.unconfigured.length ? `<h3>Sem estimativa de rendimento</h3><p>${escapeHtml(report.unconfigured.join(', '))} · ${money(report.unconfiguredBalance)}</p><p>Compõem o patrimônio, mas rendem zero na projeção automática. Ações e FIIs não seguem CDI.</p>` : ''}
    <h3>Gráfico mensal</h3><p>Mostra somente o rendimento estimado de cada mês, somando os ativos configurados. Parte dos saldos do mês selecionado, mantém o CDI e as regras cadastradas e reinveste os juros em cada ativo. Não inclui aportes planejados, depósitos futuros, saques nem a taxa manual da meta. O primeiro ponto representa um mês completo de 21 dias úteis; não é o rendimento já realizado nem uma estimativa apenas dos dias restantes.</p><h3>Como calculamos</h3><p>Separamos o saldo dentro do limite e o excedente. Convertemos o CDI anual em taxa diária (252 dias úteis), aplicamos o percentual de cada faixa e simulamos 21 dias úteis. A taxa mensal equivalente é o rendimento total dividido pelo patrimônio.</p><p>O cálculo não altera os saldos reais. Na projeção, os limites continuam valendo conforme o saldo cresce. A taxa do CDB vale até o mês inteiro do vencimento; depois, usamos a premissa de reinvestimento cadastrada.</p><p>O CDI permanece constante na simulação até ser atualizado. <a href="https://www.anbima.com.br/informacoes/indicadores/" target="_blank" rel="noopener noreferrer">Consultar referência DI-B3 da ANBIMA</a>.</p>
  </div>`;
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

export function yieldChart(report, month, money, escapeHtml, valuesHidden = false) {
  const series = monthlyYieldSeries(report.rows, report.config, month);
  const monthText = (value, format = 'short') => new Intl.DateTimeFormat('pt-BR', { month: format, year: 'numeric' }).format(new Date(`${value}-15T12:00:00`));
  const heading = `<div class="yield-chart-heading"><div><h2 id="yield-chart-title">Rendimento mês a mês</h2><p>Próximos 12 meses · estimativa bruta, sem novos aportes</p></div></div>`;
  if (!series.length || !report.rows.some(row => row.rule && row.balance > 0)) return `<section class="yield-evolution" aria-labelledby="yield-chart-title">${heading}<div class="yield-chart-empty">${!series.length ? 'Informe o CDI para estimar os rendimentos.' : 'Configure o rendimento de uma caixinha ou ativo com saldo.'} <button class="ghost-button compact-button" data-action="open-yield-details">Detalhes</button></div></section>`;
  const peak = Math.max(...series.map(point => point.income), 1);
  return `<section class="yield-evolution" aria-labelledby="yield-chart-title">${heading}
    ${valuesHidden ? '<div class="yield-chart-empty">Rendimentos ocultos</div>' : `<div class="yield-chart-scroll" tabindex="0" role="region" aria-label="Rendimentos estimados em 12 meses; role para ver todos os meses"><ol class="yield-bars">${series.map((point, index) => `<li class="yield-month" tabindex="0" aria-label="${escapeHtml(monthText(point.month, 'long'))}: ${escapeHtml(money(point.income))} de rendimento bruto estimado">
      <div class="yield-bar-area"><div class="yield-bar" style="--bar-height:${(point.income / peak * 100).toFixed(3)}%"><span class="yield-bar-value">${escapeHtml(money(point.income))}</span></div></div>
      <span class="yield-month-label">${escapeHtml(new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(new Date(`${point.month}-15T12:00:00`)))}</span><span class="yield-year-label">${point.month.slice(0,4)}</span>
    </li>`).join('')}</ol></div>`}
    <div class="yield-chart-footer"><span>Juros reinvestidos · CDI constante</span><span>Rendimento em 12 meses <strong>${money(series.at(-1).accumulated)}</strong></span></div>
  </section>`;
}
