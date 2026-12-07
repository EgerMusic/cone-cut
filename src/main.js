import './style.css';
import './workshop.css';
import { EXAMPLE, validate } from './solver.js';
import { MAX_PILES, MAX_POSITIONS, parsePastedRows } from './order-input.js';
import { FIRST_PART, MAX_PILE_LENGTH, AXIAL_GAP, CIRCUMFERENTIAL_GAP, pileParts, platesPerBand } from './plates.js';
import { fmt, fmtDuration, fmtMeasure, groupBins, pipeWord } from './layout.js';
import { COATINGS, PAINT_DIAMETER_RANGES, SHOT_RATE, coatingById } from './painting.js';
import { CUTTING_NORMS } from './cutting-labor.js';
import { PILE_GAP } from './cut-lengths.js';
import { exportExcel, exportPdf } from './report.js';
import { setupHolidayMotion } from './holiday.js';
import { WELDING_NORMS } from './welding.js';

const $ = selector => document.querySelector(selector);
let result;
let ordinaryResult;
let byLengthResult;
let worker;
let incumbent;
let resultView = 'schemes';

const field = (name, label, value, min, max, step = '0.1') => `
  <label class="field">
    <span>${label}</span>
    <span class="input-wrap"><input name="${name}" type="number" min="${min}" max="${max}" step="${step}" value="${value}"><span>мм</span></span>
  </label>`;
const row = ({length = '', quantity = ''} = {}) => `
  <tr><td class="row-number"></td>
    <td><input class="row-length" aria-label="Длина сваи, мм" type="number" min="0.1" max="${MAX_PILE_LENGTH}" step="0.1" value="${length}"><span class="part-preview" hidden></span></td>
    <td><input class="row-quantity" aria-label="Количество свай" type="number" min="1" max="${MAX_PILES}" step="1" value="${quantity}"></td>
    <td class="paint-cell"><input class="row-paint-length" aria-label="Длина окраски, мм" type="number" min="0" max="${MAX_PILE_LENGTH}" step="0.1"></td>
    <td><button type="button" class="remove" aria-label="Удалить позицию">×</button></td>
  </tr>`;

$('#app').innerHTML = `
  <header class="hero">
    <div class="shell">
      <div class="top">
        <a href="#" class="brand"><span class="brand-mark" aria-hidden="true"></span>КОНТУР</a>
        <div class="hero-actions">
          <button type="button" id="holiday-motion" aria-label="Приостановить новогоднюю анимацию" title="Приостановить новогоднюю анимацию">
            <span aria-hidden="true"></span>
          </button>
          <button type="button" id="help-open">Инструкция</button>
        </div>
      </div>
      <div class="hero-body">
        <div class="hero-copy">
          <h1>Раскрой труб<br><em>под сваи</em></h1>
        </div>
        <div class="hero-image" aria-hidden="true">
          <div class="hero-branches">
            <span class="hero-branch-light" style="--x: 43%; --y: 37%"></span>
            <span class="hero-branch-light" style="--x: 41%; --y: 66%"></span>
            <span class="hero-branch-light" style="--x: 61%; --y: 56%"></span>
            <span class="hero-branch-light" style="--x: 62%; --y: 63%"></span>
            <span class="hero-branch-light" style="--x: 65%; --y: 39%"></span>
            <span class="hero-branch-light" style="--x: 87%; --y: 53%"></span>
            <span class="hero-branch-light" style="--x: 94%; --y: 44%"></span>
          </div>
          <div class="hero-tinsel"></div>
          <div class="hero-garland">
            <span style="--x: 6%; --y: .53"></span>
            <span style="--x: 17%; --y: .25"></span>
            <span style="--x: 28%; --y: .10"></span>
            <span style="--x: 39%; --y: .025"></span>
            <span style="--x: 50%; --y: 0"></span>
            <span style="--x: 61%; --y: .025"></span>
            <span style="--x: 72%; --y: .10"></span>
            <span style="--x: 83%; --y: .25"></span>
            <span style="--x: 94%; --y: .53"></span>
          </div>
          <div class="hero-ornaments">
            <div class="hero-ornament"><span></span></div>
            <div class="hero-ornament"><span></span></div>
            <div class="hero-ornament"><span></span></div>
          </div>
          <div class="hero-snow"><span class="hero-snow-near"></span></div>
        </div>
      </div>
    </div>
  </header>
  <main class="shell workspace">
    ${['left', 'right'].map(side => `<div class="winter-margin winter-margin-${side}">
      <div class="winter-margin-art">
        <canvas class="winter-margin-garland" aria-hidden="true"></canvas>
        <span aria-hidden="true">❄</span><span aria-hidden="true">❄</span><span aria-hidden="true">❄</span>
        <div class="winter-margin-hit" aria-hidden="true"></div>
        <button class="winter-margin-end" type="button" title="Потяни и отпусти"
          aria-label="Дёрнуть ${side === 'left' ? 'левую' : 'правую'} гирлянду"></button>
      </div>
    </div>`).join('')}
    <section id="order" class="section">
      <div class="section-heading">
        <h2>Заказ на раскрой</h2>
        <button type="button" id="example" class="button secondary">Загрузить пример</button>
      </div>
      <form id="order-form" novalidate>
        <fieldset id="order-inputs">
          <div class="stock-sheet">
          <section class="panel material winter-panel">
            <h3>Труба и наконечник</h3>
            <div class="stock-drawing" aria-hidden="true">
              <span class="tube-body"><i></i></span>
              <span class="tube-axis"></span>
              <span class="diameter-callout"></span>
              <span class="length-callout"><b></b></span>
            </div>
            <div class="form-grid three-fields">
              ${field('stock', 'Длина исходной трубы', EXAMPLE.stock, 0.1, 100000)}
              ${field('diameter', 'Наружный диаметр', EXAMPLE.diameter, 1, 3000)}
              ${field('tip-cut-length', 'Длина реза наконечника', '', 0, Number.MAX_SAFE_INTEGER, 'any')}
            </div>
          </section>
          <details id="plates-input" class="panel plate-settings">
            <summary>Соединительные пластины</summary>
            <div class="material">
              <div class="form-grid three-fields">
                ${field('plate-length', 'Длина вдоль трубы', '', 0.1, 100000)}
                ${field('plate-width', 'Ширина по дуге трубы', '', 0.1, 10000)}
                <label class="field"><span>Пластин на один стык</span><span class="input-wrap"><input name="plate-count" type="number" min="1" step="1"><span>шт.</span></span></label>
              </div>
              <p id="plate-preview" class="plate-preview" aria-live="polite"></p>
            </div>
          </details>
          <section class="panel painting-settings winter-panel" aria-labelledby="painting-title">
            <label class="painting-toggle">
              <input type="checkbox" id="paint-enabled" aria-controls="painting-fields">
              <span id="painting-title">Покраска</span>
            </label>
            <div id="painting-fields" class="material" hidden>
              <div class="form-grid">
                <label class="field"><span>Материал покрытия</span>
                  <select id="paint-coating">
                    <option value="">Выбери материал</option>
                    ${COATINGS.map(({id, name}) => `<option value="${id}">${name}</option>`).join('')}
                  </select>
                </label>
                <label class="field"><span>Толщина покрытия, мкм</span>
                  <select id="paint-thickness" disabled><option value="">Сначала выбери материал</option></select>
                </label>
              </div>
            </div>
          </section>
          </div>
          <section class="panel order-panel">
            <div class="panel-heading">
              <h3>Сваи для раскроя</h3>
              <span id="order-total" class="total"></span>
            </div>
            <table class="order-table"><thead><tr>
              <th scope="col">№</th><th scope="col">Длина сваи, мм</th><th scope="col">Количество, шт.</th>
              <th scope="col" class="paint-cell">Длина окраски, мм</th><th scope="col" aria-label="Действия"></th>
            </tr></thead><tbody id="rows"></tbody></table>
            <div class="table-footer">
              <button type="button" id="add" class="button secondary">＋ Добавить позицию</button>
              <button type="button" id="paste-open" class="button secondary">Вставить из Excel</button>
              <p id="paste-status" role="status"></p>
            </div>
            <div id="errors" role="alert"></div>
            <div class="actions">
              <button type="submit" id="calculate" class="button primary">Рассчитать раскрой <span aria-hidden="true">↗</span></button>
              <span id="progress" role="status"></span>
            </div>
          </section>
        </fieldset>
        <button type="button" id="stop" class="button secondary" hidden>Остановить поиск</button>
      </form>
    </section>
    <section id="results" class="section" aria-labelledby="results-title">
      <div class="section-heading"><h2 id="results-title">Карта раскроя</h2><span id="result-label" class="muted"></span></div>
      <div id="result"><div class="empty">Результат появится после расчёта.</div></div>
    </section>
  </main>
  <footer><div class="shell"><strong>КОНТУР</strong><span>Расчёт выполняется на твоём устройстве</span></div></footer>
  <div class="cursor-snow" aria-hidden="true"></div>
  <dialog id="help-dialog" aria-labelledby="help-title">
    <div class="dialog-heading"><h2 id="help-title">Инструкция</h2><form method="dialog"><button class="dialog-close" aria-label="Закрыть инструкцию" autofocus>×</button></form></div>
    <section class="help-topics" aria-label="Темы инструкции">
      <details name="help-topic">
        <summary>Исходная труба</summary>
        <div><p>Укажи длину исходной трубы и наружный диаметр. Диаметр выводится в отчётах. Между соседними заготовками на одной трубе оставляется зазор ${PILE_GAP} мм. Пропил и торцовка равны 0 мм.</p></div>
      </details>
      <details name="help-topic">
        <summary>Ввод свай и вставка из Excel</summary>
        <div>
          <p>Впиши полную длину сваи до гибки в миллиметрах и количество. Нажимай Tab, чтобы идти от длины к количеству и дальше по таблице. Следующая строка добавляется автоматически. Кнопка × удаляет строку.</p>
          <p>Скопируй из Excel два соседних столбца в порядке <strong>длина в мм, количество в штуках</strong>. Нажми Ctrl+V (на Mac ⌘V) в нужной строке таблицы. Вставка заполнит ячейки с этой строки, при необходимости добавит новые и оставит остальные позиции на месте. Кнопка «Вставить из Excel» позволяет заменить весь список сразу. В длинах можно использовать запятую или точку.</p>
          <p>В одном заказе помещается до ${MAX_POSITIONS} позиций и ${fmt(MAX_PILES)} свай. «Загрузить пример» заполняет форму пробным заказом.</p>
        </div>
      </details>
      <details name="help-topic">
        <summary>Составные сваи и пластины</summary>
        <div>
          <p>Свая длиннее 12 000 мм делится на целую секцию 12 000 мм и короткую часть. Например, у сваи 15 200 мм в карту попадёт заготовка 3 200 мм. Целая секция пойдёт в закупку отдельной строкой. На составную сваю приходится один стык. Предел полной длины — 24 000 мм.</p>
          <p>Для составных свай раскрой «Соединительные пластины» над таблицей. Введи длину пластины вдоль трубы, ширину по дуге и количество на один стык. Пластины вырезаются из остатков той же трубы.</p>
          <p>Промежуток по окружности — ${CIRCUMFERENTIAL_GAP} мм. Между соседними отрезками под пластины вдоль трубы — ${AXIAL_GAP} мм. Карта покажет, сколько пластин получится из остатков и сколько ещё потребуется. В закупку входят трубы под заготовки свай.</p>
        </div>
      </details>
      <details name="help-topic">
        <summary>Покраска</summary>
        <div>
          <p>Поставь флажок «Покраска», выбери материал, затем толщину покрытия. В таблице свай появится столбец «Длина окраски, мм». Пустая ячейка или 0 означает, что эту позицию красить не нужно.</p>
          <p>Для составной сваи укажи общую длину окрашиваемого участка. Площадь считается по наружному диаметру сваи и длине окраски как для цилиндра. Расход в килограммах определяется по таблице норм для материала, толщины и группы диаметра.</p>
          <p>Нормы доступны для ${PAINT_DIAMETER_RANGES} мм. В таблице Ø159 мм входит в две группы. Для него применяется группа III с большей нормой. В результате показаны площадь и расход на одну сваю, на позицию и на весь заказ.</p>
          <p>При включённой покраске расход дроби считается по норме ${fmtMeasure(SHOT_RATE)} кг/м² на полную наружную поверхность всех свай заказа, включая обе части составных свай.</p>
        </div>
      </details>
      <details name="help-topic">
        <summary>Трудоёмкость порезки</summary>
        <div>
          <p>Укажи общую для заказа длину траектории реза наконечника в блоке «Труба и наконечник». Скорость резки — ${fmt(CUTTING_NORMS.cutSpeed)} мм/мин.</p>
          <p>Подача исходной трубы в цех занимает ${fmt(CUTTING_NORMS.deliveryMinutes)} мин, установка на труборез — ${fmt(CUTTING_NORMS.loadingMinutes)} мин. Время подготовки делится на вместимость трубы с учётом зазоров. Например, из трубы 12 000 мм выходят три заготовки по 3 000 мм, на каждую приходится 1 мин 40 сек подготовки. Рез наконечника и кран (${fmt(CUTTING_NORMS.craneMinutes)} мин) добавляются на сваю.</p>
          <p>Для составной сваи подготовка трубы, рез наконечника и кран относятся к короткой части. Время реза включает пластины на стык. Длина их реза равна сумме полных периметров и делится на ту же скорость. Итог суммирует нормы по количеству свай каждой длины.</p>
        </div>
      </details>
      <details name="help-topic">
        <summary>Сварка наконечников</summary>
        <div><p>Длина шва на сваю равна половине длины реза наконечника. На метр шва расходуется ${fmtMeasure(WELDING_NORMS.wireKgPerMetre)} кг проволоки. На килограмм проволоки требуется ${fmtMeasure(WELDING_NORMS.gasLitresPerKg)} л сварочного газа. Расход считается на один наконечник каждой сваи и суммируется по заказу.</p></div>
      </details>
      <details name="help-topic">
        <summary>Расчёт и карта раскроя</summary>
        <div>
          <p>КОНТУР покажет число труб к закупке, процент использования материала и суммарный остаток. Одинаковые схемы объединяются. Пометка «× 20 труб» означает, что эту схему нужно повторить на 20 исходных трубах. На каждой схеме видны длины свай и остаток на одну трубу.</p>
          <p>Можно переключаться между обычным раскроем и вариантом «По длинам». Во втором сначала набираются полные серии заготовок одинаковой длины. Остатки серий совмещаются, если их можно уложить в одну трубу целиком. Такой порядок резки может потребовать больше труб.</p>
          <p>«Минимум труб доказан» означает, что уложиться в меньшее количество нельзя. Если поиск ещё не подтвердил минимум, КОНТУР показывает пригодный план и нижнюю границу. Нажми «Искать дольше», чтобы продолжить поиск, или «Остановить поиск», чтобы увидеть лучший план, найденный к этому моменту.</p>
        </div>
      </details>
      <details name="help-topic">
        <summary>Выгрузка PDF и Excel</summary>
        <div><p>PDF удобно распечатать. В Excel есть исходный заказ, сводка, сгруппированные схемы и детали каждой трубы с координатами реза. Для составного заказа добавляется лист «Пластины» с точкой начала, шагом и количеством отрезков. Расход краски и дроби включён в раздел «Покраска» в PDF и на одноимённый лист в Excel. Трудоёмкость выгружается в PDF и на лист «Порезка» в Excel. Расход проволоки и газа доступен в PDF и на листе «Сводка». Расчёт и выгрузка выполняются на твоём устройстве.</p></div>
      </details>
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
function updatePaintingVisibility() {
  const enabled = $('#paint-enabled').checked;
  $('#painting-fields').hidden = !enabled;
  $('.order-table').classList.toggle('with-paint', enabled);
}
function updatePaintingThickness() {
  const coating = coatingById($('#paint-coating').value);
  const select = $('#paint-thickness');
  select.replaceChildren(
    new Option(coating ? 'Выбери толщину' : 'Сначала выбери материал', ''),
    ...(coating?.norms ?? []).map(([thickness]) => new Option(`${thickness} мкм`, thickness)),
  );
  select.disabled = !coating;
  if (coating?.norms.length === 1) select.selectedIndex = 1;
}
function refreshPlatePreview() {
  let joints = 0;
  for (const tr of $('#rows').rows) {
    const length = tr.querySelector('.row-length').valueAsNumber;
    const quantity = tr.querySelector('.row-quantity').valueAsNumber;
    const preview = tr.querySelector('.part-preview');
    preview.hidden = !(length > FIRST_PART && length <= MAX_PILE_LENGTH);
    if (preview.hidden) continue;
    preview.textContent = pileParts(length).map(fmt).join(' + ') + ' мм';
    if (Number.isInteger(quantity) && quantity > 0) joints += quantity;
  }
  const diameter = $('[name=diameter]').valueAsNumber;
  const width = $('[name=plate-width]').valueAsNumber;
  const perJoint = $('[name=plate-count]').valueAsNumber;
  const perBand = diameter > 0 && width > 0 ? platesPerBand(diameter, width) : null;
  const hints = [];
  if (joints) hints.push(`Стыков в заказе: ${fmt(joints)}`);
  if (perBand !== null) hints.push(`Пластин на одном отрезке: ${fmt(perBand)}`);
  if (joints && Number.isSafeInteger(perJoint * joints) && Number.isInteger(perJoint) && perJoint > 0)
    hints.push(`Нужно пластин: ${fmt(joints * perJoint)}`);
  $('#plate-preview').textContent = hints.join(' · ');
}
function renumber() {
  document.querySelectorAll('.row-number').forEach((cell, i) => cell.textContent = i + 1);
  $('#add').disabled = $('#rows').rows.length >= MAX_POSITIONS;
  updateTotal();
  refreshPlatePreview();
}
function updateDrawing() {
  const dimension = name => {
    const input = $(`[name=${name}]`);
    return input.validity.valid && input.valueAsNumber > 0 ? fmt(input.valueAsNumber) : '—';
  };
  $('.length-callout b').textContent = dimension('stock') + ' мм';
  $('.diameter-callout').textContent = 'Ø' + dimension('diameter');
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
  const selector = $('#paint-enabled').checked ? 'input' : 'input:not(.row-paint-length)';
  return [...tr.querySelectorAll(selector)].every(input => input.value === '' && !input.validity.badInput);
}
function readOrder() {
  const rows = [...$('#rows').rows];
  while (rows.length && isBlankRow(rows.at(-1))) rows.pop();
  const order = {
    stock: $('[name=stock]').valueAsNumber, diameter: $('[name=diameter]').valueAsNumber,
    tipCutLength: $('[name=tip-cut-length]').valueAsNumber,
    rows: rows.map(tr => ({
      length: tr.querySelector('.row-length').valueAsNumber, quantity: tr.querySelector('.row-quantity').valueAsNumber,
    })),
  };
  if ($('#paint-enabled').checked) {
    order.painting = { coating: $('#paint-coating').value, thickness: Number($('#paint-thickness').value) };
    rows.forEach((tr, index) => {
      const input = tr.querySelector('.row-paint-length');
      order.rows[index].paintLength = input.value === '' && !input.validity.badInput ? 0 : input.valueAsNumber;
    });
  }
  if (order.rows.some(r => r.length > FIRST_PART)) {
    order.plate = {
      length: $('[name=plate-length]').valueAsNumber,
      width: $('[name=plate-width]').valueAsNumber,
      perJoint: $('[name=plate-count]').valueAsNumber,
    };
  }
  return order;
}
function errors(messages) {
  $('#errors').replaceChildren(...messages.map(text => { const p = document.createElement('p'); p.textContent = text; return p; }));
}
function invalidate() {
  if (!result) return;
  result = ordinaryResult = byLengthResult = undefined;
  resultView = 'schemes';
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
function renderBar(bin, stock, gap) {
  const segments = [];
  bin.blocks.forEach(({length}, index) => {
    if (index) segments.push(`<span class="cut-gap" style="width:${gap / stock * 100}%" title="Зазор ${fmt(gap)} мм"></span>`);
    segments.push(`<span class="segment${index % 2 ? ' alt' : ''}" style="width:${length / stock * 100}%" title="Заготовка ${fmt(length)} мм">${fmt(length)}</span>`);
  });
  const cut = bin.plateCut, remaining = cut?.remaining ?? bin.offcut;
  if (cut) segments.push(`<span class="segment plate-segment" style="width:${cut.reserved / stock * 100}%" title="Под пластины ${fmt(cut.reserved)} мм">${fmt(cut.reserved)}</span>`);
  if (remaining) segments.push(`<span class="segment remainder" style="width:${remaining / stock * 100}%" title="Остаток ${fmt(remaining)} мм">${fmt(remaining)}</span>`);
  return `<div class="bar" aria-hidden="true">${segments.join('')}</div>`;
}
function renderScheme(bin, i, plan) {
  const parts = new Map();
  bin.blocks.forEach(({length}) => parts.set(length, (parts.get(length) || 0) + 1));
  const cut = bin.plateCut;
  return `<article class="scheme">
    <div class="scheme-heading"><h3>Схема ${i + 1}</h3><span>× ${bin.quantity} ${pipeWord(bin.quantity)}</span></div>
    ${renderBar(bin, plan.config.stock, plan.pileGap)}
    <div class="scheme-details">
      <span>${[...parts].map(([length, quantity]) => `${fmt(length)} мм × ${quantity}`).join(' · ')}</span>
      <span>${bin.gapLength ? `Зазоры ${fmt(bin.gapLength)} мм · ` : ''}Остаток ${fmt(cut?.remaining ?? bin.offcut)} мм / труба</span>
    </div>
    ${cut ? `<p class="plate-cut-info">На одну трубу: ${fmt(cut.bands)} × ${fmt(plan.plates.bandLength)} мм под пластины (${fmt(cut.quantity)} шт.). Начало первого отрезка — ${fmt(cut.start)} мм.${cut.bands > 1 ? ` Шаг ${fmt(plan.plates.bandLength + AXIAL_GAP)} мм. Пластин на последнем отрезке: ${fmt(cut.lastBand)}.` : ''}</p>` : ''}
  </article>`;
}
function renderPlates(plan) {
  const plates = plan.plates;
  if (!plates) return '';
  return `<section class="panel material plates-summary" aria-labelledby="plates-result-title">
    <h3 id="plates-result-title">Составные сваи и пластины</h3>
    <p>Стыков в заказе — <strong>${fmt(plates.joints)}</strong>.</p>
    <p>Пластина <strong>${fmt(plates.bandLength)} × ${fmt(plates.width)} мм</strong> · ${fmt(plates.perJoint)} шт. на стык · до ${fmt(plates.perBand)} шт. на отрезок.</p>
    <p>Нужно <strong>${fmt(plates.required)} шт.</strong> Из остатков по карте получится <strong>${fmt(plates.made)} шт.</strong> Отрезков под пластины: ${fmt(plates.bandCount)}.</p>
    ${plates.shortage ? `<p class="proof incomplete">В остатках найденного раскроя не хватает ${fmt(plates.shortage)} пластин.</p>` : ''}
    <p class="muted">Под пластины с промежутками отведено ${fmt(plates.reserved)} мм. Свободный остаток по длине — ${fmt(plates.remaining)} мм.</p>
  </section>`;
}
function renderConsumptionTotals(label, amount, detail, norm) {
  return `<div class="consumption-totals">
    <span>${label}</span>
    <strong>${amount}</strong>
    <small>${detail}</small>
    <p class="muted consumption-meta">${norm}</p>
  </div>`;
}
function renderConsumptionTable(positions, lengthLabel) {
  return `<table class="result-table">
      <thead><tr><th scope="col">Позиция</th><th scope="col">${lengthLabel}, мм</th><th scope="col">На сваю</th><th scope="col">На позицию</th></tr></thead>
      <tbody>${positions.map(position => `<tr>
        <th scope="row">№ ${position.position}<small>${fmt(position.quantity)} шт.</small></th>
        <td>${fmt(position.length)}</td>
        <td><strong>${fmtMeasure(position.kgPerPile)} кг</strong><small>${fmtMeasure(position.areaPerPile)} м²</small></td>
        <td><strong>${fmtMeasure(position.kg)} кг</strong><small>${fmtMeasure(position.area)} м²</small></td>
      </tr>`).join('')}</tbody>
    </table>`;
}
function renderPainting(painting) {
  if (!painting) return '';
  const {shot} = painting;
  return `<section class="panel material painting-summary" aria-labelledby="painting-result-title">
    <h3 id="painting-result-title">Покраска</h3>
    <div class="consumption-overview">
      ${renderConsumptionTotals('Краска на заказ', `${fmtMeasure(painting.kg)} кг`, `Площадь окраски — ${fmtMeasure(painting.area)} м²`,
        `${painting.name} · ${fmt(painting.thickness)} мкм · группа ${painting.group} · норма ${fmtMeasure(painting.rate)} кг/м²`)}
      ${renderConsumptionTotals('Дробь на заказ', `${fmtMeasure(shot.kg)} кг`, `Площадь очистки — ${fmtMeasure(shot.area)} м²`,
        `Полная длина всех свай · норма ${fmtMeasure(shot.rate)} кг/м²`)}
    </div>
    <details class="consumption-details" open>
      <summary>Расход краски по позициям</summary>
      ${renderConsumptionTable(painting.positions, 'Длина окраски')}
    </details>
    <details class="consumption-details">
      <summary>Расход дроби по позициям</summary>
      ${renderConsumptionTable(shot.positions, 'Длина сваи')}
    </details>
  </section>`;
}
function renderWelding(welding) {
  if (!welding) return '';
  return `<section class="panel material welding-summary" aria-labelledby="welding-result-title">
    <h3 id="welding-result-title">Сварка наконечников</h3>
    <p class="muted">Длина шва на сваю — ${fmtMeasure(welding.seamMetresPerPile)} м</p>
    <div class="consumption-overview">
      ${renderConsumptionTotals('Проволока на заказ', `${fmtMeasure(welding.wireKg)} кг`, `На сваю — ${fmtMeasure(welding.wireKgPerPile)} кг`,
        `Норма ${fmtMeasure(WELDING_NORMS.wireKgPerMetre)} кг на метр шва`)}
      ${renderConsumptionTotals('Сварочный газ на заказ', `${fmtMeasure(welding.gasLitres)} л`, `На сваю — ${fmtMeasure(welding.gasLitresPerPile)} л`,
        `Норма ${fmtMeasure(WELDING_NORMS.gasLitresPerKg)} л на килограмм проволоки`)}
    </div>
  </section>`;
}
function renderLabor(labor) {
  if (!labor) return '';
  return `<section class="panel material labor-summary" aria-labelledby="labor-result-title">
    <h3 id="labor-result-title">Трудоёмкость порезки</h3>
    <div class="labor-total">
      <span>На весь заказ по нормам</span>
      <strong>${fmtDuration(labor.minutes)}</strong>
      ${labor.plateCutLength ? `<span>Длина реза пластин на стык — ${fmtMeasure(labor.plateCutLength)} мм</span>` : ''}
    </div>
    <table class="result-table labor-table">
      <thead><tr><th scope="col">Длина сваи, мм</th><th scope="col">В заказе</th><th scope="col">На трубу</th><th scope="col">Норма на сваю</th><th scope="col">На партию</th></tr></thead>
      <tbody>${labor.positions.map(position => `<tr>
        <th scope="row">${fmt(position.length)}${position.cutLength < position.length ? `<small>В раскрое ${fmt(position.cutLength)} мм</small>` : ''}</th>
        <td>${fmt(position.quantity)} шт.</td>
        <td>${fmt(position.piecesPerPipe)} шт.</td>
        <td>
          <strong>${fmtDuration(position.minutesPerPile)}</strong>
          <small>Подача и установка — ${fmtDuration(position.setupMinutes)} · кран — ${fmtDuration(CUTTING_NORMS.craneMinutes)}</small>
          <small>Рез — ${fmtDuration(position.cutMinutes)}${position.plateCutMinutes ? ` (наконечник ${fmtDuration(labor.tipCutMinutes)} + пластины ${fmtDuration(position.plateCutMinutes)})` : ''}</small>
        </td>
        <td><strong>${fmtDuration(position.minutes)}</strong></td>
      </tr>`).join('')}</tbody>
    </table>
  </section>`;
}
function renderPlanChoices(plan) {
  const choices = [
    {key: 'ordinary', title: 'Обычный раскрой', result: ordinaryResult},
    {key: 'by-length', title: 'По длинам', result: byLengthResult},
  ].filter(choice => choice.result);
  if (choices.length < 2) return '';
  return `<div class="plan-comparison" role="group" aria-label="Варианты раскроя">
    ${choices.map(choice => `<button type="button" class="plan-choice" data-plan="${choice.key}" aria-pressed="${choice.result === plan}">
      <span>${choice.title}</span>
      <strong>${fmt(choice.result.count)} ${pipeWord(choice.result.count)}</strong>
      <small>Со смешанными длинами — ${fmt(choice.result.mixedCount)}</small>
    </button>`).join('')}
  </div>`;
}
function showResult(plan) {
  result = plan;
  const {count, config, lowerBound, offcut, optimal, quantity, uncutCount, utilization} = plan;
  const grouped = groupBins(plan.bins, plan.byLength);
  $('#result-label').textContent = `Труба${uncutCount ? ' под раскрой' : ''} Ø${fmt(config.diameter)} · ${fmt(config.stock)} мм · зазор ${fmt(plan.pileGap)} мм`;
  const reasons = {
    stopped: 'Поиск остановлен.',
    unavailable: 'Оптимизация прервалась. Можно запустить её ещё раз.',
    'model-limit': 'На этом заказе проверена часть возможных схем.',
  };
  const reason = reasons[plan.reason] ?? 'Поиск остановился по лимиту времени.';
  const status = plan.byLength
    ? '<p class="proof series-note">Полные серии режутся отдельно. Совмещаются только неполные серии, которые помещаются вместе.</p>'
    : optimal
    ? '<p class="proof">✓ Минимум труб доказан</p>'
    : `<div class="proof incomplete"><p>${reason} Найден план на ${count} труб. Доказанная нижняя граница — ${lowerBound}. Минимум пока не доказан.</p><button type="button" class="button secondary" id="deeper" ${worker ? 'disabled' : ''}>Искать дольше</button></div>`;
  $('#result').innerHTML = `
    ${renderPlanChoices(plan)}
    <div class="metrics">
      <div><span>${plan.plates ? 'Труб под сваи' : 'Труб к закупке'}</span><strong>${fmt(count)}</strong>
        ${uncutCount ? `<small>${fmt(uncutCount)} целых по ${fmt(FIRST_PART)} мм</small><small>${fmt(plan.bins.length)} под раскрой по ${fmt(config.stock)} мм</small>` : `<small>по ${fmt(config.stock)} мм</small>`}
      </div>
      <div><span>${plan.plates ? 'Использование под сваи' : 'Использование трубы'}</span><strong>${fmt(utilization)}<sub>%</sub></strong><small>${fmt(plan.net)} мм на сваи</small></div>
      <div><span>${plan.plates ? 'Остаток до пластин' : 'Общий остаток'}</span><strong>${fmt(offcut)}<sub>мм</sub></strong><small>${plan.gapTotal ? `В зазорах — ${fmt(plan.gapTotal)} мм` : 'на весь заказ'}</small></div>
      <div><span>В заказе</span><strong>${fmt(quantity)}</strong><small>свай в раскрое</small></div>
    </div>
    ${status}
    <div class="scheme-toolbar"><div class="result-switch" role="group" aria-label="Содержание карты">
      <button type="button" data-view="schemes" aria-controls="cut-schemes">Схемы резки <span>${grouped.length}</span></button>
      <button type="button" data-view="materials" aria-controls="cut-materials">Материалы и работы</button>
    </div><div class="exports">
      <button type="button" class="button secondary" id="pdf">Скачать PDF</button>
      <button type="button" class="button secondary" id="excel">Скачать Excel</button>
    </div></div>
    <p id="export-error" role="alert"></p>
    <div class="schemes" id="cut-schemes">${grouped.map((bin, i) => renderScheme(bin, i, plan)).join('')}</div>
    <div id="cut-materials">
      ${renderPlates(plan)}${renderPainting(plan.painting)}${renderLabor(plan.labor)}${renderWelding(plan.welding)}
    </div>`;
  const viewButtons = document.querySelectorAll('.result-switch button');
  function selectView(view) {
    resultView = view;
    for (const button of viewButtons) {
      const selected = button.dataset.view === view;
      button.setAttribute('aria-pressed', String(selected));
      document.getElementById(button.getAttribute('aria-controls')).hidden = !selected;
    }
  }
  for (const button of viewButtons) button.onclick = () => selectView(button.dataset.view);
  selectView(resultView);
  for (const choice of document.querySelectorAll('.plan-choice')) {
    choice.onclick = () => {
      if (choice.getAttribute('aria-pressed') === 'true') return;
      showResult(choice.dataset.plan === 'by-length' ? byLengthResult : ordinaryResult);
      $('.plan-choice[aria-pressed="true"]').focus({preventScroll: true});
    };
  }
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
  if (plan) ordinaryResult = plan;
  const visiblePlan = ordinaryResult ?? byLengthResult;
  if (visiblePlan) { showResult(visiblePlan); $('#results').scrollIntoView({ block: 'start' }); }
  if (problem && !plan) errors([problem]);
}
function run(seconds = 30, previous) {
  if (worker) return;
  const config = readOrder();
  const problems = validate(config);
  errors(problems);
  if (problems.length) {
    if (config.plate) $('#plates-input').open = true;
    return;
  }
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
    if (data.byLength) byLengthResult = data.byLength;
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
  if (event.target.matches('[name=stock], [name=diameter]')) updateDrawing();
  if (event.target.matches('.row-length')) ensureBlankRow();
  if (event.target.id === 'paint-enabled') updatePaintingVisibility();
  if (event.target.id === 'paint-coating') updatePaintingThickness();
  updateTotal();
  refreshPlatePreview();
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
  const lastField = $('#paint-enabled').checked ? '.row-paint-length' : '.row-quantity';
  if (event.key !== 'Tab' || event.shiftKey || !event.target.matches(lastField)) return;
  // Keep keyboard entry in the data cells. Delete is still reachable via Shift+Tab.
  const nextLength = event.target.closest('tr').nextElementSibling?.querySelector('.row-length');
  if (!nextLength) return;
  event.preventDefault();
  nextLength.focus();
};
$('#stop').onclick = () => finish(incumbent && {...incumbent, reason: 'stopped'});
setupHolidayMotion($('#app'));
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
  $('[name=tip-cut-length]').value = EXAMPLE.tipCutLength;
  updateDrawing();
  for (const key of ['plate-length', 'plate-width', 'plate-count']) $(`[name=${key}]`).value = '';
  $('#plates-input').open = false;
  $('#paint-enabled').checked = false;
  $('#paint-coating').value = '';
  updatePaintingVisibility();
  updatePaintingThickness();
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
updateDrawing();
