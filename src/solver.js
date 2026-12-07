import loadHighs from 'highs';
import { MAX_PILES, MAX_POSITIONS } from './order-input.js';
import { FIRST_PART, MAX_PILE_LENGTH, pileParts, planPlates, platesPerBand } from './plates.js';
import { planPainting, validatePainting } from './painting.js';
import { planCuttingLabor, validateCuttingLabor } from './cutting-labor.js';
import { PILE_GAP, packedUnits } from './cut-lengths.js';
import { planWelding } from './welding.js';

// Store lengths as integer tenths of a millimetre, including all capacity checks.
const unit = n => Math.round(n * 10);
const mm = n => n / 10;
const gap = unit(PILE_GAP);
export const EXAMPLE = { diameter: 325, stock: 12000, tipCutLength: 1300, rows: [
  { length: 6100, quantity: 8 }, { length: 4200, quantity: 6 }, { length: 3000, quantity: 6 },
] };
export function validate(c) {
  const errors = [];
  if (!c || typeof c !== 'object') return ['Не заданы параметры заказа.'];
  for (const [key, label, min, max] of [['stock', 'Длина исходной трубы', 0.1, 100000], ['diameter', 'Диаметр', 1, 3000]]) {
    const n = c[key];
    if (!Number.isFinite(n) || n < min || n > max || Math.abs(n * 10 - unit(n)) > 1e-6)
      errors.push(`${label}: от ${min} до ${max} мм, точность до 0,1 мм.`);
  }
  if (!Array.isArray(c.rows) || !c.rows.length || c.rows.length > MAX_POSITIONS)
    errors.push(`Добавь от 1 до ${MAX_POSITIONS} позиций свай.`);
  let quantity = 0, joints = 0;
  for (const [i, row] of (Array.isArray(c.rows) ? c.rows : []).entries()) {
    const r = row ?? {};
    if (!Number.isFinite(r.length) || r.length <= 0 || Math.abs(r.length * 10 - unit(r.length)) > 1e-6)
      errors.push(`Позиция ${i + 1}: нужна положительная длина с точностью до 0,1 мм.`);
    if (r.length > MAX_PILE_LENGTH) {
      errors.push(`Позиция ${i + 1}: максимум ${MAX_PILE_LENGTH} мм, допускаются только две части.`);
    } else if (r.length > FIRST_PART) {
      if (pileParts(r.length).at(-1) > c.stock) errors.push(`Короткая часть составной сваи в позиции ${i + 1} длиннее трубы под раскрой.`);
      if (Number.isInteger(r.quantity) && r.quantity > 0) joints += r.quantity;
    } else if (r.length > c.stock) errors.push(`Позиция ${i + 1}: цельная свая длиннее исходной трубы.`);
    if (!Number.isInteger(r.quantity) || r.quantity < 1 || r.quantity > MAX_PILES)
      errors.push(`Позиция ${i + 1}: количество — целое число от 1 до ${MAX_PILES}.`);
    quantity += r.quantity;
  }
  if (quantity > MAX_PILES) errors.push(`В одном заказе поддерживается до ${MAX_PILES} свай.`);
  if (joints) {
    const {length, width, perJoint} = c.plate ?? {};
    if (!Number.isFinite(length) || length < 0.1 || length > c.stock || Math.abs(length * 10 - unit(length)) > 1e-6)
      errors.push('Задай длину пластины вдоль трубы с точностью до 0,1 мм. Она должна помещаться на исходной трубе.');
    if (!Number.isFinite(width) || width < 0.1 || Math.abs(width * 10 - unit(width)) > 1e-6)
      errors.push('Задай ширину пластины по дуге с точностью до 0,1 мм.');
    else if (platesPerBand(c.diameter, width) < 1)
      errors.push('Ширина пластины вместе с промежутком 15 мм превышает окружность трубы.');
    if (!Number.isSafeInteger(perJoint) || perJoint < 1 || !Number.isSafeInteger(perJoint * joints))
      errors.push('Количество пластин на один стык должно быть положительным целым числом.');
  }
  return errors.concat(validatePainting(c), validateCuttingLabor(c));
}

function prepare(c) {
  const types = new Map();
  let uncutCount = 0;
  c.rows.forEach((row, i) => {
    const parts = pileParts(row.length);
    const partCount = parts.length;
    if (partCount === 2) uncutCount += row.quantity;
    // Pad every piece and the stock by the same gap to model only interior spaces.
    const part = parts.at(-1), length = packedUnits(part);
    if (!types.has(length)) types.set(length, { length, items: [] });
    for (let j = 0; j < row.quantity; j++) {
      const pileId = `${i + 1}.${j + 1}`;
      const id = partCount === 1 ? pileId : `${pileId}/2`;
      types.get(length).items.push({ id, pileId, row: i + 1, length: part, part: partCount, partCount });
    }
  });
  return {types: [...types.values()].sort((a, b) => b.length - a.length), uncutCount};
}
function greedy(types, capacity, bound) {
  const items = types.flatMap((t, i) => t.items.map(() => ({ type: i, length: t.length })));
  let best;
  let seed = 3107;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const attempts = items.length > 2000 ? 8 : items.length > 500 ? 24 : 64;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const ordered = [...items];
    if (attempt > 1) for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1)); [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
    if (attempt === 1) ordered.reverse();
    const bins = [];
    for (const item of ordered) {
      let pick = -1, free = Infinity;
      for (let i = 0; i < bins.length; i++) if (bins[i].free >= item.length && bins[i].free < free) {
        pick = i; free = bins[i].free;
      }
      if (pick < 0) { bins.push({ free: capacity, counts: types.map(() => 0) }); pick = bins.length - 1; }
      bins[pick].free -= item.length; bins[pick].counts[item.type]++;
    }
    if (!best || bins.length < best.length) best = bins;
    if (best.length === bound) break;
  }
  return best.map(b => b.counts);
}
function packByLength(types, capacity) {
  const plan = [], tails = [];
  for (const [index, {length, items}] of types.entries()) {
    const perPipe = Math.floor(capacity / length);
    const fullPipes = Math.floor(items.length / perPipe);
    for (let i = 0; i < fullPipes; i++) {
      const counts = types.map(() => 0);
      counts[index] = perPipe;
      plan.push(counts);
    }
    const quantity = items.length % perPipe;
    if (quantity) tails.push({index, quantity, occupied: quantity * length});
  }

  // Keep the remaining pieces of each length together as one group.
  const tailPipes = [];
  tails.sort((a, b) => b.occupied - a.occupied);
  for (const {index, quantity, occupied} of tails) {
    let pipe;
    for (const candidate of tailPipes) {
      if (candidate.free >= occupied && (!pipe || candidate.free < pipe.free)) pipe = candidate;
    }
    if (!pipe) {
      pipe = {counts: types.map(() => 0), free: capacity};
      tailPipes.push(pipe);
    }
    pipe.counts[index] = quantity;
    pipe.free -= occupied;
  }
  plan.push(...tailPipes.map(pipe => pipe.counts));
  return plan.sort((a, b) => a.findIndex(Boolean) - b.findIndex(Boolean));
}
function lowerBound(types, capacity) {
  let bound = Math.ceil(types.reduce((s, t) => s + t.length * t.items.length, 0) / capacity);
  for (let k = 1; k <= 50; k++) {
    const count = types.reduce((s, t) => s + (t.length * (k + 1) > capacity ? t.items.length : 0), 0);
    bound = Math.max(bound, Math.ceil(count / k));
  }
  return bound;
}
function enumeratePatterns(types, capacity, options) {
  const patterns = [], counts = types.map(() => 0), deadline = performance.now() + (options.patternTimeMs ?? 1200);
  let complete = true, visits = 0;
  function visit(i, rest, n) {
    if (++visits > (options.patternVisitLimit ?? 250000) || patterns.length >= (options.patternLimit ?? 30000) || performance.now() > deadline) {
      complete = false; return;
    }
    if (i === types.length) {
      // Covering formulation: non-maximal patterns are dominated. Extra pieces
      // are trimmed after solving, so the actual order is still filled exactly.
      if (n && !types.some((t, j) => counts[j] < t.items.length && t.length <= rest)) patterns.push([...counts]);
      return;
    }
    const max = Math.min(types[i].items.length, Math.floor(rest / types[i].length));
    for (let q = max; q >= 0; q--) {
      counts[i] = q; visit(i + 1, rest - q * types[i].length, n + q);
      if (!complete) return;
    }
    counts[i] = 0;
  }
  visit(0, capacity, 0);
  return { patterns, complete };
}
function patternModel(types, patterns, seed) {
  const keys = new Map(patterns.map((p, i) => [p.join(','), i]));
  for (const p of seed) if (!keys.has(p.join(','))) { keys.set(p.join(','), patterns.length); patterns.push(p); }
  const start = new Float64Array(patterns.length);
  for (const p of seed) start[keys.get(p.join(','))]++;
  const starts = [0], indices = [], values = [];
  for (const p of patterns) {
    p.forEach((q, i) => { if (q) { indices.push(i); values.push(q); } }); starts.push(indices.length);
  }
  return {
    data: { numCols: patterns.length, numRows: types.length, colCost: patterns.map(() => 1),
      colLower: patterns.map(() => 0), colUpper: patterns.map(() => seed.length),
      rowLower: types.map(t => t.items.length), rowUpper: types.map(() => Infinity),
      integrality: patterns.map(() => 1),
      matrix: { format: 'csc', numRows: types.length, numCols: patterns.length, starts, indices, values } },
    start,
    decode(solution) {
      const remaining = types.map(t => t.items.length), bins = [];
      for (let j = 0; j < patterns.length; j++) {
        if (!Number.isFinite(solution[j]) || Math.abs(solution[j] - Math.round(solution[j])) > 1e-5 || solution[j] < -1e-5)
          throw new Error('Оптимизатор вернул нецелое количество труб.');
        for (let k = 0; k < Math.round(solution[j]); k++) {
          const p = patterns[j].map((q, i) => { const take = Math.min(remaining[i], q); remaining[i] -= take; return take; });
          if (p.some(q => q)) bins.push(p);
        }
      }
      if (remaining.some(q => q)) throw new Error('Оптимизатор не выполнил весь заказ.');
      return bins;
    },
  };
}

// Fallback complete formulation: integer quantities of each length in each
// candidate pipe, plus a binary variable indicating whether the pipe is used.
// This avoids claiming optimality for an incomplete set of enumerated patterns.
function assignmentModel(types, capacity, seed, lower) {
  const b = seed.length, t = types.length, n = b + b * t;
  const costs = Array(n).fill(0), lo = Array(n).fill(0), hi = Array(n).fill(1), start = new Float64Array(n);
  const rows = [], rowLower = [], rowUpper = [];
  const addRow = (entries, low, high) => { rows.push(entries); rowLower.push(low); rowUpper.push(high); };
  const x = (i, j) => b + j * t + i;
  const sorted = [...seed].sort((a, z) => z.reduce((s, q, i) => s + q * types[i].length, 0) - a.reduce((s, q, i) => s + q * types[i].length, 0));
  for (let j = 0; j < b; j++) {
    costs[j] = 1; start[j] = 1; if (j < lower) lo[j] = 1;
    const cap = [[j, -capacity]];
    for (let i = 0; i < t; i++) {
      hi[x(i, j)] = Math.min(types[i].items.length, Math.floor(capacity / types[i].length));
      start[x(i, j)] = sorted[j][i]; cap.push([x(i, j), types[i].length]);
    }
    addRow(cap, -Infinity, 0);
    if (j + 1 < b) {
      addRow([[j, 1], [j + 1, -1]], 0, Infinity);
      addRow(types.flatMap((type, i) => [[x(i, j), type.length], [x(i, j + 1), -type.length]]), 0, Infinity);
    }
  }
  for (let i = 0; i < t; i++) addRow(Array.from({ length: b }, (_, j) => [x(i, j), 1]), types[i].items.length, types[i].items.length);
  const starts = [0], indices = [], values = [];
  for (const row of rows) { for (const [i, v] of row) { indices.push(i); values.push(v); } starts.push(indices.length); }
  return { data: { numCols: n, numRows: rows.length, colCost: costs, colLower: lo, colUpper: hi,
      rowLower, rowUpper, integrality: Array(n).fill(1),
      matrix: { format: 'csr', numRows: rows.length, numCols: n, starts, indices, values } }, start,
    decode(solution) {
      return Array.from({ length: b }, (_, j) => types.map((_, i) => {
        const value = solution[x(i, j)];
        if (!Number.isFinite(value) || Math.abs(value - Math.round(value)) > 1e-5 || value < -1e-5) throw new Error('Некорректное количество свай.');
        return Math.round(value);
      })).filter(p => p.some(q => q));
    },
  };
}
function checkPlan(plan, types, capacity) {
  const counts = types.map(() => 0);
  for (const p of plan) {
    if (p.length !== types.length || p.some(q => !Number.isInteger(q) || q < 0)) throw new Error('Неверный состав схемы.');
    if (!p.some(Boolean)) throw new Error('В схеме есть пустая труба.');
    if (p.reduce((s, q, i) => s + q * types[i].length, 0) > capacity) throw new Error('Схема превышает длину трубы.');
    p.forEach((q, i) => counts[i] += q);
  }
  if (counts.some((q, i) => q !== types[i].items.length)) throw new Error('Количество свай в схемах не совпало с заказом.');
}
function resultFor(config, {types, uncutCount}, plan, bound, meta) {
  const capacity = packedUnits(config.stock); checkPlan(plan, types, capacity);
  const queues = types.map(t => [...t.items]);
  const bins = plan.map((p, i) => {
    const members = p.flatMap((q, j) => queues[j].splice(0, q));
    const paddedLength = p.reduce((s, q, j) => s + q * types[j].length, 0);
    return { number: i + 1, blocks: members.map(m => ({ members: [m], length: m.length })),
      occupied: mm(paddedLength - gap), gapLength: mm((members.length - 1) * gap), offcut: mm(capacity - paddedLength) };
  });
  const cutNet = types.reduce((s, t) => s + (t.length - gap) * t.items.length, 0);
  const uncutLength = unit(FIRST_PART) * uncutCount;
  const net = cutNet + uncutLength, stockTotal = plan.length * (capacity - gap) + uncutLength;
  const quantity = config.rows.reduce((sum, row) => sum + row.quantity, 0);
  const gaps = (quantity - plan.length) * gap;
  const pieceCount = quantity + uncutCount;
  const plates = uncutCount ? planPlates(bins, config.plate, config.diameter, uncutCount) : null;
  const mixedCount = plan.filter(p => p.filter(Boolean).length > 1).length;
  return { config: structuredClone(config), bins, count: plan.length + uncutCount, lowerBound: bound + uncutCount, optimal: bound === plan.length,
    net: mm(net), stockTotal: mm(stockTotal), offcut: mm(stockTotal - net - gaps), utilization: net / stockTotal * 100,
    pileGap: PILE_GAP, gapTotal: mm(gaps),
    quantity, pieceCount, joints: uncutCount, uncutCount, plates, mixedCount,
    welding: planWelding(config.tipCutLength, quantity), ...meta };
}
export function calculateByLength(config) {
  const errors = validate(config);
  if (errors.length) throw new Error(errors.join('\n'));
  const prepared = prepare(config), {types} = prepared, capacity = packedUnits(config.stock);
  const plan = packByLength(types, capacity);
  return resultFor(config, prepared, plan, lowerBound(types, capacity), {
    byLength: true, painting: planPainting(config), labor: planCuttingLabor(config),
  });
}
let runtime;
export async function calculate(config, options = {}, context = {}) {
  const errors = validate(config); if (errors.length) throw new Error(errors.join('\n'));
  const c = structuredClone(config), prepared = prepare(c), {types, uncutCount} = prepared;
  const capacity = packedUnits(c.stock), began = performance.now();
  const painting = planPainting(c);
  const labor = planCuttingLabor(c);
  let bound = lowerBound(types, capacity), best = greedy(types, capacity, bound);
  if (context.previous) {
    // Only a previous result for this exact immutable order is a valid incumbent.
    const prev = context.previous;
    if (JSON.stringify(prev.config) === JSON.stringify(c) && prev.uncutCount === uncutCount && prev.pileGap === PILE_GAP) {
      const index = new Map(types.map((t, i) => [t.length, i]));
      const plan = prev.bins.map(bin => {
        const p = types.map(() => 0);
        for (const block of bin.blocks) for (const member of block.members) p[index.get(packedUnits(member.length))]++;
        return p;
      });
      checkPlan(plan, types, capacity);
      if (plan.length < best.length) best = plan;
      const previousCutBound = prev.lowerBound - uncutCount;
      if (Number.isInteger(previousCutBound) && previousCutBound <= best.length) bound = Math.max(bound, previousCutBound);
    }
  }
  const make = (reason, extra = {}) => resultFor(c, prepared, best, bound, { reason, elapsedMs: Math.round(performance.now() - began), painting, labor, ...extra });
  context.onProgress?.({ result: make('searching') });
  if (best.length === bound && !options.forceMip) return make('bound');
  const extended = options.timeLimitSeconds >= 90;
  const generated = enumeratePatterns(types, capacity, extended
    ? { patternTimeMs: 2500, patternVisitLimit: 800000, ...options }
    : options);
  // Very large assignment models would grow with the product of lengths and tubes.
  // An incomplete pattern model may improve the plan but cannot prove its minimum.
  const formulation = generated.complete ? 'patterns'
    : best.length * (types.length + 1) <= (options.assignmentColumnLimit ?? 60000) ? 'assignment' : 'restricted-patterns';
  context.onProgress?.({ phase: 'optimizing', formulation });
  runtime ??= (context.loadRuntime ?? loadHighs)();
  const highs = await runtime;
  const spec = formulation === 'assignment' ? assignmentModel(types, capacity, best, bound) : patternModel(types, generated.patterns, best);
  const model = highs.createModel(spec.data);
  try {
    model.options.set({ output_flag: false, time_limit: options.timeLimitSeconds ?? 30, mip_rel_gap: 0, mip_abs_gap: 0, random_seed: 3107 });
    model.setSolution({ colValue: spec.start });
    let lastEmit = 0;
    model.run({ [highs.constants.callbackType.mipImprovingSolution](event) {
      const values = event.data.mip_solution;
      if (!values) return;
      const candidate = spec.decode(values); checkPlan(candidate, types, capacity);
      if (candidate.length < best.length) best = candidate;
      if (performance.now() - lastEmit > 250) { context.onProgress?.({ result: make('searching') }); lastEmit = performance.now(); }
    } });
    if (model.info.get('primal_solution_status') === highs.constants.solutionStatus.feasible) {
      const candidate = spec.decode(model.getSolution().colValue); checkPlan(candidate, types, capacity);
      if (candidate.length <= best.length) best = candidate;
    }
    if (formulation !== 'restricted-patterns') {
      const dual = model.info.get('mip_dual_bound');
      if (Number.isFinite(dual)) bound = Math.max(bound, Math.ceil(dual - 1e-5));
      if (model.getModelStatus() === highs.constants.modelStatus.optimal) bound = best.length;
    }
    if (bound > best.length) throw new Error('Границы оптимизатора не согласуются с проверенным планом.');
    const status = model.getModelStatus();
    const reason = bound === best.length ? 'optimal' : formulation === 'restricted-patterns' ? 'model-limit'
      : status === highs.constants.modelStatus.timeLimit ? 'time-limit' : 'unavailable';
    return make(reason, { formulation, nodes: Number(model.info.get('mip_node_count')) });
  } finally { model.dispose(); }
}
