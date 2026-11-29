import './style.css';
import { EXAMPLE, validate } from './solver.js';
import { MAX_PILES, MAX_POSITIONS, parsePastedRows } from './order-input.js';
import { fmt, groupBins, pipeWord } from './layout.js';
import { exportExcel, exportPdf } from './report.js';

const $ = selector => document.querySelector(selector);
let result;
let worker;
let incumbent;

const field = (name, label, value, min, max) => `
  <label class="field">
    <span>${label}</span>
    <span class="input-wrap"><input name="${name}" type="number" min="${min}" max="${max}" step="0.1" value="${value}"><span>мм</span></span>
  </label>`;
const row = ({length = '', quantity = ''} = {}) => `
  <tr><td class="row-number"></td>
    <td><input class="row-length" aria-label="Длина сваи, мм" type="number" min="0.1" step="0.1" value="${length}"></td>
    <td><input class="row-quantity" aria-label="Количество свай" type="number" min="1" max="${MAX_PILES}" step="1" value="${quantity}"></td>
    <td><button type="button" class="remove" aria-label="Удалить позицию">×</button></td>
  </tr>`;

$('#app').innerHTML = `
  <header class="hero">
    <div class="shell">
      <div class="top">
        <a href="#" class="brand"><span class="brand-mark" aria-hidden="true"></span>КОНТУР</a>
        <nav aria-label="Разделы"><a href="#order">Исходные данные</a><a href="#results">Карта раскроя</a><button type="button" id="help-open">Инструкция</button></nav>
      </div>
      <div class="hero-body">
        <div class="hero-copy">
          <h1>Раскрой труб<br>под сваи</h1>
          <p>Рассчитай, сколько труб закупить, и получи схему резки для всего заказа.</p>
          <a class="button primary" href="#order">К расчёту</a>
        </div>
        <div class="hero-image" aria-hidden="true"></div>
      </div>
    </div>
  </header>
  <main class="shell">
    <section id="order" class="section">
      <div class="section-heading">
        <h2>Исходные данные</h2>
        <button type="button" id="example" class="button secondary">Загрузить пример</button>
      </div>
      <form id="order-form" novalidate>
        <fieldset id="order-inputs">
          <section class="panel material">
            <h3>Исходная труба</h3>
            <div class="form-grid">
              ${field('stock', 'Длина исходной трубы', EXAMPLE.stock, 0.1, 100000)}
              ${field('diameter', 'Наружный диаметр', EXAMPLE.diameter, 1, 3000)}
            </div>
            <p class="muted">Длина трубы в расчёте доступна целиком. Пропил, зазоры и торцовка — 0 мм.</p>
          </section>
          <section class="panel order-panel">
            <div class="panel-heading">
              <div><h3>Сваи для раскроя</h3><p class="muted">Впиши длины заготовок до гибки и количество каждой длины.</p></div>
              <span id="order-total" class="total"></span>
            </div>
            <table class="order-table"><thead><tr>
              <th scope="col">№</th><th scope="col">Длина сваи, мм</th><th scope="col">Количество, шт.</th><th scope="col" aria-label="Действия"></th>
            </tr></thead><tbody id="rows"></tbody></table>
            <div class="table-footer">
              <button type="button" id="add" class="button secondary">＋ Добавить позицию</button>
              <button type="button" id="paste-open" class="button secondary">Вставить из Excel</button>
              <p id="paste-status" role="status"></p>
            </div>
          </section>
        </fieldset>
        <div id="errors" role="alert"></div>
        <div class="actions">
          <button type="submit" id="calculate" class="button primary">Рассчитать раскрой</button>
          <button type="button" id="stop" class="button secondary" hidden>Остановить поиск</button>
          <span id="progress" role="status"></span>
        </div>
      </form>
    </section>
    <section id="results" class="section" aria-labelledby="results-title">
      <div class="section-heading"><h2 id="results-title">Карта раскроя</h2><span id="result-label" class="muted"></span></div>
      <div id="result"><div class="empty">Результат появится после расчёта.</div></div>
    </section>
  </main>
  <footer><div class="shell"><strong>КОНТУР</strong><span>Расчёт выполняется на твоём устройстве</span></div></footer>
  <dialog id="help-dialog" aria-labelledby="help-title">
    <div class="dialog-heading"><h2 id="help-title">Инструкция</h2><form method="dialog"><button class="dialog-close" aria-label="Закрыть инструкцию" autofocus>×</button></form></div>
    <section>
      <h3>Введи параметры трубы</h3>
      <p>Укажи длину исходной трубы и наружный диаметр. Диаметр выводится в отчётах. Для раскроя используется вся длина трубы. Пропил, зазоры и торцовка равны нулю.</p>
      <h3>Добавь сваи вручную или из Excel</h3>
      <p>Указывай длину заготовки до гибки в миллиметрах и количество. Нажимай Tab, чтобы идти от длины к количеству и дальше по таблице. Следующая строка добавляется автоматически. Кнопка × удаляет строку.</p>
      <p>Скопируй из Excel два соседних столбца в порядке <strong>длина в мм, количество в штуках</strong>. Нажми Ctrl+V (на Mac ⌘V) в нужной строке таблицы. Вставка заполнит ячейки с этой строки, при необходимости добавит новые и оставит остальные позиции на месте. Кнопка «Вставить из Excel» позволяет заменить весь список сразу. В длинах можно использовать запятую или точку.</p>
      <p>В одном заказе помещается до ${MAX_POSITIONS} позиций и ${fmt(MAX_PILES)} свай. «Загрузить пример» заполняет форму пробным заказом.</p>
      <h3>Рассчитай и прочитай карту</h3>
      <p>КОНТУР покажет число труб к закупке, процент использования материала и суммарный остаток. Одинаковые схемы объединяются. Пометка «× 20 труб» означает, что эту схему нужно повторить на 20 исходных трубах. На каждой схеме видны длины свай и остаток на одну трубу.</p>
      <p>«Минимум труб доказан» означает, что уложиться в меньшее количество нельзя. Если поиск ещё не подтвердил минимум, КОНТУР показывает пригодный план и нижнюю границу. Нажми «Искать дольше», чтобы продолжить поиск, или «Остановить поиск», чтобы увидеть лучший план, найденный к этому моменту.</p>
      <h3>Сохрани результат</h3>
      <p>PDF удобно распечатать. В Excel есть исходный заказ, сводка, сгруппированные схемы и детали каждой трубы с координатами начала и конца реза. Расчёт и выгрузка выполняются на твоём устройстве.</p>
    </section>
  </dialog>
  <dialog id="paste-dialog" aria-labelledby="paste-title">
    <div class="dialog-heading"><h2 id="paste-title">Вставить из Excel</h2><form method="dialog"><button class="dialog-close" aria-label="Закрыть окно вставки">×</button></form></div>
    <form id="paste-form">
      <label for="paste-text">Скопируй два столбца — длины в мм и количества — и вставь сюда.</label>
      <textarea id="paste-text" rows="7" placeholder="6100&#9;8&#10;4200&#9;6" spellcheck="false" autofocus></textarea>
      <p id="paste-error" role="alert"></p>
      <button id="replace-order" class="button primary" type="submit">Заменить список свай</button>
    </form>
  </dialog>`;

function updateTotal() {
  const quantity = [...document.querySelectorAll('.row-quantity')].reduce((sum, input) => sum + (Number(input.value) || 0), 0);
  $('#order-total').textContent = `${fmt(quantity)} шт.`;
}
function renumber() {
  document.querySelectorAll('.row-number').forEach((cell, i) => cell.textContent = i + 1);
  $('#add').disabled = $('#rows').rows.length >= MAX_POSITIONS;
  updateTotal();
}
function appendBlankRow() {
  $('#rows').insertAdjacentHTML('beforeend', row());
  renumber();
}
function ensureBlankRow() {
  const table = $('#rows');
  const lastLength = table.lastElementChild?.querySelector('.row-length');
  if (table.rows.length < MAX_POSITIONS && (!lastLength || lastLength.valueAsNumber > 0)) appendBlankRow();
}
function setRows(rows) {
  $('#rows').innerHTML = rows.map(row).join('');
  ensureBlankRow();
  renumber();
}
function isBlankRow(tr) {
  return [...tr.querySelectorAll('input')].every(input => input.value === '' && !input.validity.badInput);
}
function readOrder() {
  const rows = [...$('#rows').rows];
  while (rows.length && isBlankRow(rows.at(-1))) rows.pop();
  return {
    stock: $('[name=stock]').valueAsNumber, diameter: $('[name=diameter]').valueAsNumber,
    rows: rows.map(tr => ({
      length: tr.querySelector('.row-length').valueAsNumber, quantity: tr.querySelector('.row-quantity').valueAsNumber,
    })),
  };
}
function errors(messages) {
  $('#errors').replaceChildren(...messages.map(text => { const p = document.createElement('p'); p.textContent = text; return p; }));
}
function invalidate() {
  if (!result) return;
  result = undefined;
  $('#result-label').textContent = '';
  $('#result').innerHTML = '<div class="empty">Исходные данные изменились. Пересчитай раскрой.</div>';
}
function pasteStatus(message = '', isError = false) {
  const status = $('#paste-status');
  status.textContent = message;
  status.classList.toggle('error-text', isError);
}
function applyPaste(text, start) {
  const imported = parsePastedRows(text);
  if (start == null) setRows(imported);
  else {
    const table = $('#rows');
    if (start + imported.length > MAX_POSITIONS) throw new Error(`В таблице можно заполнить до ${MAX_POSITIONS} позиций.`);
    const counts = [...table.rows].map(tr => Number(tr.querySelector('.row-quantity').value) || 0);
    counts.splice(start, imported.length, ...imported.map(r => r.quantity));
    if (counts.reduce((sum, qty) => sum + Math.max(0, qty), 0) > MAX_PILES)
      throw new Error(`После вставки будет больше ${fmt(MAX_PILES)} свай. Проверь количество.`);
    for (const [i, entry] of imported.entries()) {
      const index = start + i;
      if (index === table.rows.length) table.insertAdjacentHTML('beforeend', row(entry));
      else {
        table.rows[index].querySelector('.row-length').value = entry.length;
        table.rows[index].querySelector('.row-quantity').value = entry.quantity;
      }
    }
    ensureBlankRow();
    renumber();
  }
  invalidate();
  errors([]);
  pasteStatus(`Вставлено позиций: ${imported.length}.`);
}
function renderBar(bin, stock) {
  const segments = bin.blocks.map(({length}) => `<span class="segment" style="width:${length / stock * 100}%" title="Свая ${fmt(length)} мм">${fmt(length)}</span>`);
  if (bin.offcut) segments.push(`<span class="segment remainder" style="width:${bin.offcut / stock * 100}%" title="Остаток ${fmt(bin.offcut)} мм">${fmt(bin.offcut)}</span>`);
  return `<div class="bar" aria-hidden="true">${segments.join('')}</div>`;
}
function renderScheme(bin, i, stock) {
  const parts = new Map();
  bin.blocks.forEach(({length}) => parts.set(length, (parts.get(length) || 0) + 1));
  return `<article class="scheme">
    <div class="scheme-heading"><h3>Схема ${i + 1}</h3><span>× ${bin.quantity} ${pipeWord(bin.quantity)}</span></div>
    ${renderBar(bin, stock)}
    <div class="scheme-details">
      <span>${[...parts].map(([length, quantity]) => `${fmt(length)} мм × ${quantity}`).join(' · ')}</span>
      <span>Остаток ${fmt(bin.offcut)} мм / труба</span>
    </div>
  </article>`;
}
function showResult(plan) {
  result = plan;
  const {count, config, lowerBound, offcut, optimal, quantity, utilization} = plan;
  const grouped = groupBins(plan.bins);
  $('#result-label').textContent = `Труба Ø${fmt(config.diameter)} · ${fmt(config.stock)} мм`;
  const reasons = {
    stopped: 'Поиск остановлен.',
    unavailable: 'Оптимизация прервалась. Можно запустить её ещё раз.',
    'model-limit': 'На этом заказе проверена часть возможных схем.',
  };
  const reason = reasons[plan.reason] ?? 'Поиск остановился по лимиту времени.';
  const status = optimal
    ? '<p class="proof">✓ Минимум труб доказан</p>'
    : `<div class="proof incomplete"><p>${reason} Найден план на ${count} труб. Доказанная нижняя граница — ${lowerBound}. Минимум пока не доказан.</p><button type="button" class="button secondary" id="deeper">Искать дольше</button></div>`;
  $('#result').innerHTML = `
    <div class="metrics">
      <div><span>Труб к закупке</span><strong>${fmt(count)}</strong><small>по ${fmt(config.stock)} мм</small></div>
      <div><span>Использование трубы</span><strong>${fmt(utilization)}<sub>%</sub></strong><small>${fmt(plan.net)} мм на сваи</small></div>
      <div><span>Общий остаток</span><strong>${fmt(offcut)}<sub>мм</sub></strong><small>на весь заказ</small></div>
      <div><span>В заказе</span><strong>${fmt(quantity)}</strong><small>свай в раскрое</small></div>
    </div>
    ${status}
    <div class="scheme-toolbar"><span>Уникальных схем: ${grouped.length}</span><div class="exports">
      <button type="button" class="button secondary" id="pdf">Скачать PDF</button>
      <button type="button" class="button secondary" id="excel">Скачать Excel</button>
    </div></div>
    <p id="export-error" role="alert"></p>
    <div class="schemes">${grouped.map((bin, i) => renderScheme(bin, i, config.stock)).join('')}</div>`;
  $('#deeper')?.addEventListener('click', () => run(90, plan));
  for (const [id, save] of [['pdf', exportPdf], ['excel', exportExcel]]) {
    const button = $('#' + id);
    button.onclick = async () => {
      button.disabled = true;
      const errorBox = $('#export-error');
      errorBox.textContent = '';
      try { await save(plan); }
      catch (error) { errorBox.textContent = 'Не удалось выгрузить файл. ' + error.message; }
      finally { button.disabled = false; }
    };
  }
}
function finish(plan, problem) {
  worker?.terminate();
  worker = undefined;
  $('#order-inputs').disabled = $('#example').disabled = $('#calculate').disabled = false;
  $('#stop').hidden = true;
  $('#progress').textContent = '';
  if (plan) { showResult(plan); $('#results').scrollIntoView({ block: 'start' }); }
  else if (problem) errors([problem]);
}
function run(seconds = 30, previous) {
  if (worker) return;
  const config = readOrder();
  const problems = validate(config);
  errors(problems);
  if (problems.length) return;
  incumbent = previous;
  // Keep the last completed plan visible, but avoid launching competing searches.
  if ($('#deeper')) $('#deeper').disabled = true;
  $('#order-inputs').disabled = $('#example').disabled = $('#calculate').disabled = true;
  $('#stop').hidden = false;
  $('#progress').textContent = 'Подбираю схему…';
  const active = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker = active;
  active.onerror = () => {
    if (worker === active) finish(incumbent && {...incumbent, reason: 'unavailable'}, 'Расчёт прервался. Попробуй ещё раз.');
  };
  active.onmessage = ({data}) => {
    if (worker !== active) return;
    if (data.progress?.result) {
      const candidate = data.progress.result;
      if (!incumbent || candidate.count <= incumbent.count) incumbent = candidate;
      $('#progress').textContent = `Текущий план — ${incumbent.count} ${pipeWord(incumbent.count)}. Проверяю, можно ли лучше…`;
    }
    if (data.result) finish(data.result);
    if (data.error) finish(incumbent && {...incumbent, reason: 'unavailable'}, data.error);
  };
  active.postMessage({ config, options: { timeLimitSeconds: seconds }, previous });
}
$('#order-form').onsubmit = event => { event.preventDefault(); run(); };
$('#order-inputs').oninput = event => {
  if (event.target.matches('.row-length')) ensureBlankRow();
  updateTotal();
  invalidate();
  errors([]);
  pasteStatus();
};
$('#rows').onpaste = event => {
  if (worker || !event.target.matches('input')) return;
  const text = event.clipboardData?.getData('text/plain') ?? '';
  // Single-cell paste uses the input's normal browser behaviour.
  if (!/[\t\r\n]/.test(text.replace(/[\r\n]+$/, ''))) return;
  event.preventDefault();
  const start = event.target.closest('tr').sectionRowIndex;
  try { applyPaste(text, start); }
  catch (error) { pasteStatus(error.message, true); }
};
$('#rows').onkeydown = event => {
  if (event.key !== 'Tab' || event.shiftKey || !event.target.matches('.row-quantity')) return;
  // Keep keyboard entry in the data cells. Delete is still reachable via Shift+Tab.
  const nextLength = event.target.closest('tr').nextElementSibling?.querySelector('.row-length');
  if (!nextLength) return;
  event.preventDefault();
  nextLength.focus();
};
$('#stop').onclick = () => finish(incumbent && {...incumbent, reason: 'stopped'});
$('#help-open').onclick = () => $('#help-dialog').showModal();
$('#paste-open').onclick = () => {
  $('#paste-text').value = '';
  $('#paste-error').textContent = '';
  $('#paste-dialog').showModal();
};
$('#paste-form').onsubmit = event => {
  event.preventDefault();
  if (worker) return;
  try { applyPaste($('#paste-text').value); $('#paste-dialog').close(); }
  catch (error) { $('#paste-error').textContent = error.message; }
};
$('#example').onclick = () => {
  $('[name=stock]').value = EXAMPLE.stock;
  $('[name=diameter]').value = EXAMPLE.diameter;
  setRows(EXAMPLE.rows);
  invalidate();
  errors([]);
  pasteStatus();
};
$('#add').onclick = () => {
  ensureBlankRow();
  $('#rows').lastElementChild.querySelector('.row-length').focus();
};
$('#rows').onclick = event => {
  if (!event.target.closest('.remove')) return;
  const entry = event.target.closest('tr');
  const changesOrder = !isBlankRow(entry) || Boolean(entry.nextElementSibling);
  const next = entry.nextElementSibling;
  entry.remove();
  ensureBlankRow();
  renumber();
  if (changesOrder) invalidate();
  (next || $('#rows').lastElementChild).querySelector('.row-length').focus();
  errors([]);
  pasteStatus();
};
setRows(EXAMPLE.rows);
