import './style.css';
import { EXAMPLE, validate } from './solver.js';
import { fmt, groupBins, pipeWord } from './layout.js';
import { exportExcel, exportPdf } from './report.js';

const $ = selector => document.querySelector(selector);
let result;
let worker;
let incumbent;
const MAX_POSITIONS = 50;

const field = (name, label, value, min, max) => `
  <label class="field">
    <span>${label}</span>
    <span class="input-wrap"><input name="${name}" type="number" min="${min}" max="${max}" step="0.1" value="${value}"><span>мм</span></span>
  </label>`;
const row = ({length = '', quantity = ''} = {}) => `
  <tr><td class="row-number"></td>
    <td><input class="row-length" aria-label="Длина сваи, мм" type="number" min="0.1" step="0.1" value="${length}"></td>
    <td><input class="row-quantity" aria-label="Количество свай" type="number" min="1" max="500" step="1" value="${quantity}"></td>
    <td><button type="button" class="remove" aria-label="Удалить позицию">×</button></td>
  </tr>`;

$('#app').innerHTML = `
  <header class="hero">
    <div class="shell">
      <div class="top">
        <a href="#" class="brand"><span class="brand-mark" aria-hidden="true"></span>КОНТУР</a>
        <nav aria-label="Разделы"><a href="#order">Исходные данные</a><a href="#results">Карта раскроя</a></nav>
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
            <div class="table-footer"><button type="button" id="add" class="button secondary">＋ Добавить позицию</button></div>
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
  <footer><div class="shell"><strong>КОНТУР</strong><span>Расчёт выполняется на твоём устройстве</span></div></footer>`;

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
  const reason = plan.reason === 'stopped' ? 'Поиск остановлен.' : plan.reason === 'unavailable'
    ? 'Углублённая оптимизация прервалась. Можно запустить её ещё раз.' : 'Поиск остановился по лимиту времени.';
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
$('#example').onclick = () => {
  $('[name=stock]').value = EXAMPLE.stock;
  $('[name=diameter]').value = EXAMPLE.diameter;
  setRows(EXAMPLE.rows);
  invalidate();
  errors([]);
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
};
setRows(EXAMPLE.rows);
