// All dimensions are integer tenths of a millimetre inside the solver.
const u = n => Math.round(n * 10);
const mm = n => n / 10;
export const EXAMPLE = { diameter: 325, thickness: 8, steel: '09Г2С', cone: 500, stock: 12000, gap: 5, allowance: 20, clamp: 100, saving: 400, rows: [{ length: 6100, quantity: 8 }, { length: 4200, quantity: 6 }, { length: 3000, quantity: 6 }] };
export function validate(c) {
  const errors = [];
  for (const [key, name, min, max] of [['diameter','Диаметр',1,3000],['thickness','Толщина',0.1,200],['cone','Длина конуса',0.1,100000],['stock','Длина трубы',1,100000],['gap','Зазор',0,10000],['allowance','Припуск пары',0,10000],['clamp','Зажим',0,100000],['saving','Экономия пары',0,100000]]) {
    const v = c[key];
    if (!Number.isFinite(v) || v < min || v > max || Math.abs(v * 10 - Math.round(v * 10)) > 1e-6) errors.push(`${name}: от ${min} до ${max} мм, не более одного знака после запятой.`);
  }
  if (c.thickness * 2 >= c.diameter) errors.push('Толщина стенки должна быть меньше половины диаметра.');
  if (typeof c.steel !== 'string' || !c.steel.trim() || c.steel.length > 40) errors.push('Укажи марку стали (до 40 символов).');
  if (c.clamp >= c.stock) errors.push('Зажим должен быть короче исходной трубы.');
  if (c.saving > c.cone) errors.push('Экономия не может превышать длину конусного участка. Она задаётся вручную и не вычисляется из длины конуса.');
  if (!Array.isArray(c.rows) || !c.rows.length || c.rows.length > 50) errors.push('Добавь от 1 до 50 позиций заказа.');
  let count = 0;
  for (const [i, r] of (Array.isArray(c.rows) ? c.rows : []).entries()) {
    if (!Number.isFinite(r.length) || r.length <= 0 || r.length > 100000 || Math.abs(r.length * 10 - Math.round(r.length * 10)) > 1e-6) errors.push(`Позиция ${i+1}: нужна положительная длина с точностью до 0,1 мм.`);
    if (r.length < c.cone) errors.push(`Позиция ${i+1}: заготовка короче конусного участка.`);
    if (r.length > c.stock - c.clamp) errors.push(`Позиция ${i+1}: заготовка не помещается в трубу с учётом зажима.`);
    if (!Number.isInteger(r.quantity) || r.quantity < 1 || r.quantity > 500) errors.push(`Позиция ${i+1}: количество — целое число от 1 до 500.`);
    count += r.quantity;
  }
  if (count > 500) errors.push('В одном расчёте поддерживается до 500 свай. Количество закупаемых труб не ограничено.');
  return errors;
}
function pack(blocks, capacity) {
  const bins = [];
  for (const block of [...blocks].sort((a,b) => b.weight-a.weight)) {
    let best = -1, rest = Infinity;
    bins.forEach((b,i) => { if (b.free >= block.weight && b.free-block.weight < rest) { best=i; rest=b.free-block.weight; } });
    if (best < 0) { bins.push({ free: capacity, blocks: [] }); best=bins.length-1; }
    bins[best].free -= block.weight; bins[best].blocks.push(block);
  }
  return bins;
}
function solve(c, paired, options) {
  const gap=u(c.gap), delta=u(c.saving)-u(c.allowance)+gap, capacity=u(c.stock)-u(c.clamp)+gap;
  const items=c.rows.flatMap((r, row) => Array.from({length:r.quantity}, (_,i)=>({id:`${row+1}.${i+1}`, row:row+1, length:u(r.length)}))).sort((a,b)=>b.length-a.length);
  const block = members => ({ members, weight: members.reduce((s,x)=>s+x.length,0) + gap - (members.length===2 ? u(c.saving)-u(c.allowance) : 0) });
  let best=pack(items.map(x=>block([x])),capacity);
  let seed=9137;
  const rand=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
  if (paired && delta>0) {
    for (let attempt=0; attempt<96; attempt++) {
      const left=[...items], blocks=[];
      if(attempt>2) for(let i=left.length-1;i>0;i--){const j=Math.floor(rand()*(i+1)); [left[i],left[j]]=[left[j],left[i]];}
      while(left.length){
        const a=left.shift(); let j=-1;
        for(let k=0;k<left.length;k++) if(block([a,left[k]]).weight<=capacity){j=k; if(attempt!==1) break;}
        if(j>=0 && (attempt<3 || rand()>0.12)) blocks.push(block([a,left.splice(j,1)[0]])); else blocks.push(block([a]));
      }
      const candidate=pack(blocks,capacity);
      const pairs=b=>b.reduce((s,x)=>s+x.blocks.filter(y=>y.members.length===2).length,0);
      if(candidate.length<best.length || (candidate.length===best.length && pairs(candidate)>pairs(best))) best=candidate;
    }
  }
  const total=items.reduce((s,x)=>s+x.length+gap,0);
  const discount=paired ? Math.floor(items.length/2)*Math.max(0,delta) : 0;
  let lower=Math.max(1,Math.ceil((total-discount)/capacity));
  let nodes=0, aborted=false;
  const deadline=performance.now()+(options.timeLimitMs ?? 2200), limit=options.nodeLimit ?? 350000;
  // Exhaustively choose the largest remaining item as a singleton or paired with
  // every remaining length, then place that block in each distinct residual bin.
  // Equal lengths / residual capacities are interchangeable; IDs remain unique.
  if(items.length<=(options.exactLimit ?? 32) && lower<best.length){
    for(let target=lower; target<best.length; target++){
      const bins=Array.from({length:target},()=>({free:capacity,blocks:[]}));
      const memo=new Set();
      function search(left){
        nodes++;
        if(nodes>limit || (nodes%256===0 && performance.now()>deadline)){aborted=true;return false;}
        if(!left.length) return true;
        const sum=left.reduce((s,x)=>s+x.length+gap,0)-(paired?Math.floor(left.length/2)*Math.max(0,delta):0);
        if(sum>bins.reduce((s,b)=>s+b.free,0)) return false;
        const key=left.map(x=>x.length).join(',')+'|'+bins.map(b=>b.free).sort((a,b)=>a-b).join(',');
        if(memo.has(key)) return false;
        const a=left[0], choices=[];
        if(paired && delta>0){const seen=new Set();for(let j=1;j<left.length;j++) if(!seen.has(left[j].length)){seen.add(left[j].length);choices.push(j);}}
        choices.push(-1);
        for(const partner of choices){
          const b=block(partner<0?[a]:[a,left[partner]]);
          const next=left.filter((_,i)=>i!==0 && i!==partner), seen=new Set();
          for(const bin of [...bins].sort((a,b)=>a.free-b.free)){
            if(bin.free<b.weight || seen.has(bin.free)) continue;
            seen.add(bin.free); bin.free-=b.weight; bin.blocks.push(b);
            if(search(next)) return true;
            bin.blocks.pop(); bin.free+=b.weight;
            if(aborted) return false;
          }
        }
        memo.add(key); return false;
      }
      if(search(items)){best=bins.filter(b=>b.blocks.length);lower=best.length;break;}
      if(aborted) break;
      lower=target+1;
    }
  }
  const resultBins=best.map((bin,i)=>{
    const blocks=bin.blocks.map(b=>({members:b.members.map(m=>({...m,length:mm(m.length)})),length:mm(b.weight-gap),paired:b.members.length===2}));
    const pairs=blocks.filter(b=>b.paired).length;
    const net=blocks.flatMap(b=>b.members).reduce((s,m)=>s+u(m.length),0)-pairs*u(c.saving);
    const process=pairs*u(c.allowance)+Math.max(0,blocks.length-1)*gap;
    const occupied=net+process, offcut=u(c.stock)-u(c.clamp)-occupied;
    return {number:i+1,blocks,pairs,net:mm(net),process:mm(process),occupied:mm(occupied),offcut:mm(offcut),waste:mm(u(c.stock)-net)};
  });
  const sum=key=>mm(resultBins.reduce((s,b)=>s+u(b[key]),0));
  const stockTotal=mm(resultBins.length*u(c.stock));
  return {mode:paired?'paired':'ordinary',bins:resultBins,count:resultBins.length,lowerBound:lower,optimal:lower===resultBins.length,nodes,aborted,net:sum('net'),occupied:sum('occupied'),offcut:sum('offcut'),process:sum('process'),clamp:resultBins.length*c.clamp,waste:sum('waste'),pairs:resultBins.reduce((s,b)=>s+b.pairs,0),stockTotal,utilization:sum('net')/stockTotal*100};
}
export function calculate(c, options={}) {
  const errors=validate(c); if(errors.length) throw new Error(errors.join('\n'));
  return {config:structuredClone(c),ordinary:solve(c,false,options),paired:solve(c,true,options)};
}
