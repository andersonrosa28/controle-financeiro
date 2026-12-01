export function openStatementImport({ data, month, paymentMethods, request, onComplete }) {
  if (document.querySelector('#statement-import')) return;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
  const currency = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const choices = (items, selected) => items.map(([value, label]) => `<option value="${escape(value)}" ${String(selected) === String(value) ? 'selected' : ''}>${escape(label)}</option>`).join('');
  const dialog = document.createElement('dialog');
  dialog.id = 'statement-import'; dialog.className = 'statement-import statement-compact';
  dialog.setAttribute('aria-labelledby', 'statement-title');
  const defaultCard = data.config.default_payment_method || 'Cartão';
  let rows = [], imageUrl = '', busy = false, committed = false, inputMode = 'image';
  let batchId = crypto.randomUUID();
  const previousFocus = document.activeElement;
  dialog.innerHTML = `
    <header class="statement-head"><div><h2 id="statement-title">Importar gastos</h2><div class="statement-steps"><span id="statement-step1" aria-current="step">1. Adicionar</span><span aria-hidden="true">›</span><span id="statement-step2">2. Revisar e importar</span></div></div><button type="button" class="icon-button" data-import="close" aria-label="Fechar importação">×</button></header>
    <div class="statement-body">
      <section id="statement-source-panel"><p>Escolha o mês e o cartão. Adicione os gastos por imagem ou texto.</p><button type="button" class="secondary-button" data-import="resume" hidden>Continuar revisão anterior</button>
      <div class="statement-source">
        <label>Mês da fatura<input id="statement-month" type="month" value="${escape(month)}" required></label>
        <label>Cartão<select aria-label="Cartão da fatura" id="statement-card">${choices(paymentMethods.map(name => [name, name]), defaultCard)}</select></label>
      </div>
      <div class="statement-input-modes" role="group" aria-label="Como adicionar gastos"><button type="button" data-import="mode-image" aria-pressed="true">Imagem</button><button type="button" data-import="mode-text" aria-pressed="false">Texto</button></div>
      <label class="statement-upload" id="statement-image-input"><span aria-hidden="true">↑</span><strong id="statement-filename">Selecione o print da fatura</strong><small>PNG, JPG ou WebP · até 8 MB</small><input id="statement-file" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Selecionar print da fatura"></label>
      <div id="statement-text-input" hidden>
        <label>Descreva os gastos<textarea id="statement-text" rows="6" placeholder="Gastei 50 reais de Uber&#10;Paguei R$ 120,90 no mercado&#10;Almoço 35"></textarea></label>
        <p>Use valores em números e um gasto por linha. Também aceita texto copiado da fatura.</p>
      </div><small class="statement-local-note">Leitura local. Nada será lançado sem sua confirmação.</small></section>
      <section id="statement-review-context" hidden><div><strong id="statement-context"></strong><p>Confira os gastos. Desmarque o que não quiser importar.</p></div><button type="button" class="ghost-button compact-button" data-import="evidence">Conferir original</button></section>
      <div id="statement-evidence" hidden>
        <img id="statement-image" alt="Print anexado para conferência" hidden>
        <details><summary>Texto reconhecido</summary><pre id="statement-raw"></pre></details><div id="statement-skipped"></div>
      </div>
      <p id="statement-message" role="status" aria-live="polite"></p>
      <form id="statement-review" hidden novalidate>
        <div class="statement-table-wrap"><table class="statement-table" id="statement-rows"><thead><tr><th>Incluir</th><th>Descrição</th><th>Valor (R$)</th><th>Categoria</th><th>Revisão</th><th></th></tr></thead></table></div>
        <div class="statement-table-tools"><button type="button" class="ghost-button compact-button" data-import="add">+ Adicionar gasto</button><small id="statement-omitted"></small></div>
        <p>Por padrão, só este mês será importado. Para mudar parcelas, pessoa ou outros dados, use Ajustar.</p>
      </form>
    </div><footer class="statement-footer"><div id="statement-source-footer"><button type="button" class="ghost-button" data-import="close">Cancelar</button><button type="button" class="primary-button" data-import="read">Identificar gastos →</button></div><div id="statement-review-footer" hidden><div class="statement-footer-summary"><strong id="statement-total"></strong><small id="statement-count"></small></div><label class="check-field"><input id="statement-ack" type="checkbox" form="statement-review" required> Revisei os gastos</label><button type="button" class="ghost-button" data-import="back">Voltar</button><button type="submit" form="statement-review" class="primary-button" id="statement-save">Importar selecionados</button></div></footer>`;
  document.body.append(dialog); dialog.showModal();
  const $ = selector => dialog.querySelector(selector);
  const message = (text, error = false) => { $('#statement-message').textContent = text; $('#statement-message').className = error ? 'tone-negative' : ''; };
  function showStep(review) {
    $('#statement-source-panel').hidden = review; $('#statement-source-footer').hidden = review;
    $('#statement-review').hidden = !review; $('#statement-review-footer').hidden = !review; $('#statement-review-context').hidden = !review;
    $('#statement-step1').toggleAttribute('aria-current', !review); $('#statement-step2').toggleAttribute('aria-current', review);
    dialog.classList.toggle('is-reviewing', review); $('.statement-body').scrollTop = 0;
    $('[data-import="resume"]').hidden = !rows.length;
    $('#statement-evidence').hidden = true; message('');
  }
  const close = () => {
    if (busy) return;
    if (!committed && rows.length && !window.confirm('Descartar esta revisão? Nenhum lançamento será salvo.')) return;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    dialog.close(); dialog.remove(); previousFocus?.focus();
  };
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  function setBusy(value) {
    busy = value;
    dialog.querySelectorAll('button, input, select, textarea').forEach(el => { el.disabled = value; });
    if (!value) updateSummary();
  }
  function collect() {
    return [...dialog.querySelectorAll('.statement-row')].map((element, i) => {
      const values = {};
      element.querySelectorAll('[data-field]').forEach(el => { values[el.dataset.field] = el.type === 'checkbox' ? el.checked : el.value; });
      return { ...rows[i], ...values };
    });
  }
  const existingChoices = row => (row.existingExpenses || []).filter(item => item.payment_method === row.paymentMethod && item.month === row.startMonth);
  function updateSummary() {
    const current = collect();
    const selected = current.filter(row => row.action !== 'skip');
    const creates = selected.filter(row => row.action === 'new');
    $('#statement-total').textContent = currency(selected.reduce((sum, row) => sum + (Number(row.amount) || 0), 0));
    $('#statement-count').textContent = `${selected.length} selecionados · ${creates.length} novos${selected.length - creates.length ? ` · ${selected.length - creates.length} já cadastrados` : ''}`;
    $('#statement-save').disabled = busy || selected.length === 0;
    dialog.querySelectorAll('.statement-row').forEach((el, i) => {
      const row = current[i], skip = row.action === 'skip', confirm = row.action === 'confirm';
      const existing = existingChoices(row);
      const confirmOption = el.querySelector('[data-field="action"] option[value="confirm"]');
      confirmOption.hidden = !existing.length;
      confirmOption.disabled = !existing.length;
      const existingSelect = el.querySelector('[data-field="existingId"]');
      existingSelect.innerHTML = `<option value="">Selecione o lançamento</option>${choices(existing.map(item => [item.id, `${item.description} · ${currency(item.amount)}`]), row.existingId)}`;
      el.classList.toggle('is-skipped', skip);
      el.querySelector('[data-include]').checked = !skip;
      el.querySelectorAll('[data-field]').forEach(input => {
        if (input.dataset.field === 'action') return;
        input.disabled = busy || skip || (confirm && !['existingId'].includes(input.dataset.field)) || (!confirm && input.dataset.field === 'existingId');
        // Disabled fields remain readable and retained by collect(), without blocking validation.
      });
      el.querySelector('[data-field="installmentCount"]').disabled = busy || skip || confirm || row.kind !== 'installment';
      el.querySelector('[data-field="endMonth"]').disabled = busy || skip || confirm || row.kind !== 'fixed';
      el.querySelector('.statement-existing').hidden = !confirm;
      const label = el.querySelector('[data-review-label]');
      label.textContent = confirm ? 'Confirmar na fatura' : skip ? 'Não importar' : !row.categoryId ? 'Escolher categoria' : 'Novo gasto';
      label.classList.toggle('needs-review', !skip && !confirm && !row.categoryId);
    });
  }
  function renderRows() {
    showStep(true);
    $('#statement-ack').checked = false;
    $('#statement-rows').innerHTML = '<thead><tr><th>Incluir</th><th>Descrição</th><th>Valor (R$)</th><th>Categoria</th><th>Revisão</th><th></th></tr></thead>' + rows.map((row, index) => {
      const field = (label, key, type = 'text', extra = '') => `<label>${label}<input data-field="${key}" type="${type}" value="${escape(row[key])}" ${extra}></label>`;
      return `<tbody class="statement-row" aria-label="Gasto ${index + 1}"><tr class="statement-main-row"><td><input type="checkbox" data-include aria-label="Incluir gasto ${index + 1}"></td>
        <td><input aria-label="Descrição do gasto ${index + 1}" data-field="description" value="${escape(row.description)}" required maxlength="300">${row.installmentHint ? `<small>Parcela ${escape(row.installmentHint)} no print</small>` : ''}</td>
        <td><input aria-label="Valor do gasto ${index + 1}" data-field="amount" type="number" value="${row.amount === '' ? '' : Number(row.amount).toFixed(2)}" required min="0.01" max="10000000" step="0.01"></td>
        <td><select aria-label="Categoria do gasto ${index + 1}" data-field="categoryId" required><option value="">Selecione</option>${choices(data.categories.map(c => [c.id, c.name]), row.categoryId)}</select></td>
        <td><span data-review-label></span></td><td><button type="button" class="ghost-button compact-button" data-import="adjust" aria-expanded="false" aria-controls="statement-details-${index}">Ajustar</button></td>
        </tr><tr class="statement-inspector" id="statement-details-${index}" hidden><td colspan="6">
        <label>Como importar<select aria-label="Como importar" data-field="action">${choices([['new', 'Criar novo gasto'], ['skip', 'Não importar'], ['confirm', 'Confirmar gasto já cadastrado']], row.action)}</select></label>
        <div class="statement-existing" hidden><label>Lançamento existente<select data-field="existingId" required></select></label><p>Escolha manualmente um gasto pendente deste cartão e mês. Somente confirma que caiu na fatura. Não altera descrição, categoria, parcelas ou pessoa do cadastro existente.</p></div>
        <div class="statement-grid">
          <label>Cartão<select data-field="paymentMethod">${choices(paymentMethods.map(name => [name, name]), row.paymentMethod)}</select></label>
          ${field('Mês deste lançamento', 'startMonth', 'month', 'required')}
          <label>Status<select data-field="status">${choices([['paid', 'Já caiu na fatura'], ['planned', 'Aguardando fatura']], row.status)}</select></label>
        </div>
          <p>Parcelado gera os próximos meses. Informe as parcelas restantes, incluindo a atual.</p>
          <div class="statement-grid">
            <label>Tipo<select data-field="kind">${choices([['one_time', 'Só neste mês'], ['installment', 'Parcelado (restantes)'], ['fixed', 'Fixo mensal']], row.kind)}</select></label>
            ${field('Parcelas restantes, incluindo esta', 'installmentCount', 'number', 'min="1" max="240" step="1" required')}
            ${field('Mês final (fixo, opcional)', 'endMonth', 'month')}
            ${field('Quem vai devolver? (opcional)', 'personName', 'text', 'list="statement-people" maxlength="100"')}
          </div>
          <p>Uma pessoa preenchida cria a cobrança integral, sem registrar recebimento. Para fixos, só a cobrança deste mês.</p>
          ${field('Observações', 'notes')}
        ${row.raw ? `<small class="statement-original">Texto identificado: ${escape(row.raw)}</small>` : ''}
      </td></tr></tbody>`;
    }).join('');
    if (!$('#statement-people')) $('#statement-review').insertAdjacentHTML('beforeend', `<datalist id="statement-people">${data.people.map(p => `<option value="${escape(p.name)}">`).join('')}</datalist>`);
    if (!rows.length) $('#statement-rows').insertAdjacentHTML('beforeend', '<tbody><tr><td colspan="6">Nenhuma compra identificada. Adicione um gasto ou tente outro print.</td></tr></tbody>');
    updateSummary();
  }
  const newRow = (row = {}) => ({ description: '', amount: '', categoryId: '', startMonth: $('#statement-month').value,
    paymentMethod: $('#statement-card').value, kind: 'one_time', installmentCount: 1, endMonth: '', status: 'paid',
    notes: '', personName: '', action: 'new', ...row });
  async function extract(useImage) {
    if (rows.length && !window.confirm('Refazer a identificação descarta as edições desta revisão. Continuar?')) return;
    const file = $('#statement-file').files[0];
      if (useImage && !file) { message('Selecione um print da fatura.', true); return; }
      if (!useImage && !$('#statement-text').value.trim()) { message('Escreva um gasto, por exemplo: gastei 50 reais de Uber.', true); $('#statement-text').focus(); return; }
    if (!$('#statement-month').value) { message('Selecione o mês da fatura.', true); return; }
    setBusy(true); message(useImage ? 'Lendo a imagem no seu computador…' : 'Identificando linhas…');
    try {
      let image;
      if (useImage) {
        if (file.size > 8 * 1024 * 1024) throw new Error('Use uma imagem de até 8 MB.');
        image = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      }
      const result = await request('/api/statement/preview', { method: 'POST', body: JSON.stringify({ image,
        text: $('#statement-text').value, month: $('#statement-month').value, paymentMethod: $('#statement-card').value }) });
      if (useImage) $('#statement-text').value = result.text;
      $('#statement-raw').textContent = result.text;
      $('#statement-context').textContent = `${$('#statement-card').value} · ${$('#statement-month').value.split('-').reverse().join('/')} · ${useImage ? file.name : 'Texto da fatura'}`;
      rows = result.rows.map(row => newRow({ ...row, action: 'new',
        installmentCount: row.remainingHint || 1, notes: row.installmentHint ? `Fatura: parcela ${row.installmentHint}.` : '' }));
      batchId = crypto.randomUUID();
      $('#statement-skipped').innerHTML = result.skipped.length ? `<details class="statement-evidence"><summary>${result.skipped.length} linha(s) não incluída(s) — conferir</summary><ul>${result.skipped.map(line => `<li>${escape(line.text)}<small> — ${escape(line.reason)}</small></li>`).join('')}</ul></details>` : '';
      if (!rows.length) {
        $('[data-import="resume"]').hidden = true;
        dialog.querySelectorAll('.statement-row').forEach(el => el.remove());
        message(result.skipped[0]?.reason || 'Nenhum gasto identificado. Informe uma descrição e um valor em números.', true);
        return;
      }
      renderRows();
      $('#statement-image').hidden = !useImage || !imageUrl;
      $('#statement-omitted').textContent = result.skipped.length ? `${result.skipped.length} ${result.skipped.length === 1 ? 'linha fora' : 'linhas fora'} da lista. Veja em “Conferir original”.` : '';
    } catch (error) { message(error.message || 'Não foi possível ler o arquivo.', true); }
    finally { setBusy(false); }
  }
  dialog.addEventListener('click', event => {
    const action = event.target.closest('[data-import]')?.dataset.import;
    if (busy) return;
    if (action === 'close') close();
    if (action === 'mode-image' || action === 'mode-text') {
      inputMode = action === 'mode-text' ? 'text' : 'image';
      $('#statement-image-input').hidden = inputMode !== 'image'; $('#statement-text-input').hidden = inputMode !== 'text';
      $('[data-import="mode-image"]').setAttribute('aria-pressed', String(inputMode === 'image'));
      $('[data-import="mode-text"]').setAttribute('aria-pressed', String(inputMode === 'text'));
      message(''); if (inputMode === 'text') $('#statement-text').focus();
    }
    if (action === 'back') { rows = collect(); showStep(false); }
    if (action === 'resume') showStep(true);
    if (action === 'evidence') $('#statement-evidence').hidden = !$('#statement-evidence').hidden;
    if (action === 'adjust') {
      const row = event.target.closest('.statement-row'), open = row.querySelector('.statement-inspector').hidden;
      dialog.querySelectorAll('.statement-row').forEach(el => {
        const show = el === row && open;
        el.querySelector('.statement-inspector').hidden = !show;
        const button = el.querySelector('[data-import="adjust"]'); button.setAttribute('aria-expanded', String(show)); button.textContent = show ? 'Fechar' : 'Ajustar';
      });
    }
    if (action === 'read') void extract(inputMode === 'image');
    if (action === 'add') { rows = [...collect(), newRow()]; renderRows(); }
  });
  $('#statement-file').addEventListener('change', () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const file = $('#statement-file').files[0];
    imageUrl = file ? URL.createObjectURL(file) : '';
    $('#statement-image').src = imageUrl; $('#statement-image').hidden = !file;
    $('#statement-filename').textContent = file?.name || 'Selecione o print da fatura';
  });
  $('#statement-review').addEventListener('input', event => {
    if (event.target.id !== 'statement-ack') $('#statement-ack').checked = false;
    if (event.target.matches('[data-include]')) {
      const select = event.target.closest('.statement-row').querySelector('[data-field="action"]');
      if (!event.target.checked) { select.dataset.previous = select.value; select.value = 'skip'; }
      else select.value = select.dataset.previous === 'confirm' ? 'confirm' : 'new';
    }
    updateSummary();
  });
  // Native month pickers may commit with change rather than input.
  $('#statement-review').addEventListener('change', event => {
    if (!event.target.matches('input[type="month"]')) return;
    $('#statement-ack').checked = false;
    updateSummary();
  });
  $('#statement-review').addEventListener('submit', async event => {
    event.preventDefault(); if (busy || committed) return;
    const invalid = [...$('#statement-review').elements].find(el => el.willValidate && !el.validity.valid);
    if (invalid) {
      const row = invalid.closest('.statement-row');
      if (row && invalid.closest('.statement-inspector')) {
        row.querySelector('.statement-inspector').hidden = false;
        row.querySelector('[data-import="adjust"]').setAttribute('aria-expanded', 'true');
      }
      invalid.reportValidity(); invalid.focus(); return;
    }
    const selected = collect().filter(row => row.action !== 'skip').map(({ raw, date, existingExpenses, installmentHint, remainingHint, ...row }) => row);
    if (!selected.length) return;
    setBusy(true); message('Salvando a revisão…');
    try {
      const result = await request('/api/statement/commit', { method: 'POST', body: JSON.stringify({ batchId, rows: selected }) });
      committed = true; busy = false;
      close(); await onComplete(result);
    } catch (error) { message(error.message, true); setBusy(false); $('#statement-message').scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  });
}
