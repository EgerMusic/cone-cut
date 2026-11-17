// All dimensions are integer tenths of a millimetre inside the solver.
const u = n => Math.round(n * 10);
const mm = n => n / 10;
export const EXAMPLE = { diameter: 325, cone: 500, stock: 12000, rows: [{ length: 6100, quantity: 8 }, { length: 4200, quantity: 6 }, { length: 3000, quantity: 6 }] };
export const pairSaving = c => Math.max(0, c.cone - 100);
export function validate(c) {
  const errors = [];
  for (const [key, name, min, max] of [['diameter','Диаметр',1,3000],['cone','Длина конуса',100,100000],['stock','Длина трубы',1,100000]]) {
    const v = c[key];
    if (!Number.isFinite(v) || v < min || v > max || Math.abs(v * 10 - Math.round(v * 10)) > 1e-6) errors.push(`${name}: от ${min} до ${max} мм, не более одного знака после запятой.`);
  }
  if (!Array.isArray(c.rows) || !c.rows.length || c.rows.length > 50) errors.push('Добавь от 1 до 50 позиций заказа.');
  let count = 0;
  for (const [i, r] of (Array.isArray(c.rows) ? c.rows : []).entries()) {
    if (!Number.isFinite(r.length) || r.length <= 0 || r.length > 100000 || Math.abs(r.length * 10 - Math.round(r.length * 10)) > 1e-6) errors.push(`Позиция ${i+1}: нужна положительная длина с точностью до 0,1 мм.`);
    if (r.length < c.cone) errors.push(`Позиция ${i+1}: заготовка короче конусного участка.`);
    if (r.length > c.stock) errors.push(`Позиция ${i+1}: заготовка длиннее исходной трубы.`);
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
  const gap=0, delta=u(pairSaving(c)), capacity=u(c.stock);
  const items=c.rows.flatMap((r, row) => Array.from({length:r.quantity}, (_,i)=>({id:`${row+1}.${i+1}`, row:row+1, length:u(r.length)}))).sort((a,b)=>b.length-a.length);
  const block = members => ({ members, weight: members.reduce((s,x)=>s+x.length,0) - (members.length===2 ? delta : 0) });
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
  // Pairing can be postponed until a pipe's members are known: its occupied
  // length is sum(lengths) - floor(member count / 2) * saving.
  const makeBins = lists => lists.map(members => {
    const blocks=[];
    const sorted=[...members].sort((a,b)=>b.length-a.length);
    for(let i=0;i<sorted.length;i++) {
      blocks.push(block(paired && i+1<sorted.length ? [sorted[i],sorted[++i]] : [sorted[i]]));
    }
    return {blocks,free:capacity-blocks.reduce((s,b)=>s+b.weight,0)};
  });
  for(let attempt=0;attempt<80;attempt++) {
    const ordered=[...items];
    if(attempt>0) for(let i=ordered.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[ordered[i],ordered[j]]=[ordered[j],ordered[i]];}
    const lists=[], used=[];
    for(const item of ordered){
      let pick=-1,rest=Infinity;
      for(let j=0;j<lists.length;j++){
        const cost=item.length-(paired && lists[j].length%2===1?delta:0);
        const free=capacity-used[j]-cost;
        if(free>=0 && free<rest){pick=j;rest=free;}
      }
      if(pick<0){lists.push([item]);used.push(item.length);}
      else {used[pick]+=item.length-(paired && lists[pick].length%2===1?delta:0);lists[pick].push(item);}
    }
    const candidate=makeBins(lists);
    if(candidate.length<best.length || (candidate.length===best.length && candidate.reduce((s,b)=>s+b.free,0)>best.reduce((s,b)=>s+b.free,0)))best=candidate;
  }
  // Each feasible pipe also fits the relaxed weights length - saving/2.
  // At most k weights greater than capacity/(k+1) fit into one pipe.
  for(let k=1;k<=40;k++){
    const large=items.filter(x=>(2*x.length-(paired?delta:0))*(k+1)>2*capacity).length;
    lower=Math.max(lower,Math.ceil(large/k));
  }
  let nodes=0, aborted=false;
  const deadline=performance.now()+(options.timeLimitMs ?? 4000), limit=options.nodeLimit ?? 350000;
  let searchReason='bound';
  // Search complete pipe patterns by quantities, rather than expanding every
  // identical blank into a distinct branch. All feasible patterns must be
  // enumerated before a failed feasibility search can prove a lower bound.
  const lengths=[...new Set(items.map(x=>x.length))];
  if(items.length>(options.patternMinItems ?? 32) && lengths.length<=8 && lower<best.length){
    const counts=lengths.map(l=>items.filter(x=>x.length===l).length),patterns=[],current=lengths.map(()=>0);
    let complete=true,visits=0;
    function enumerate(index,sum,n){
      if(++visits>150000 || patterns.length>=25000 || performance.now()>deadline){complete=false;return;}
      if(index===lengths.length){if(n)patterns.push({counts:[...current],occupied:sum-(paired?Math.floor(n/2)*delta:0)});return;}
      for(let q=0;q<=counts[index];q++){
        const nextSum=sum+q*lengths[index],nextN=n+q;
        if(nextSum-(paired?Math.floor(nextN/2)*delta:0)>capacity)break;
        current[index]=q;enumerate(index+1,nextSum,nextN);if(!complete)return;
      }
      current[index]=0;
    }
    enumerate(0,0,0);
    if(complete){
      const byType=lengths.map((_,i)=>patterns.filter(p=>p.counts[i]>0).sort((a,b)=>b.occupied-a.occupied));
      for(let target=lower;target<best.length;target++){
        const memo=new Set(),chosen=[];
        function searchCounts(left,slots,start=0){
          if(++nodes>limit || (nodes%128===0 && performance.now()>deadline)){aborted=true;return false;}
          const index=left.findIndex(n=>n>0);if(index<0)return true;if(!slots)return false;
          const n=left.reduce((s,q)=>s+q,0),sum=left.reduce((s,q,i)=>s+q*lengths[i],0);
          if(sum-(paired?Math.floor(n/2)*delta:0)>slots*capacity)return false;
          const key=slots+'|'+start+'|'+left.join(',');if(memo.has(key))return false;
          for(let pi=start;pi<byType[index].length;pi++){
            const pattern=byType[index][pi];
            if(pattern.counts.some((q,i)=>q>left[i]))continue;
            chosen.push(pattern);
            const next=left.map((q,i)=>q-pattern.counts[i]);
            if(searchCounts(next,slots-1,next[index]>0?pi:0))return true;
            chosen.pop();if(aborted)return false;
          }
          memo.add(key);return false;
        }
        if(searchCounts(counts,target)){
          const queues=lengths.map(l=>items.filter(x=>x.length===l));
          best=makeBins(chosen.map(p=>p.counts.flatMap((q,i)=>queues[i].splice(0,q))));lower=best.length;break;
        }
        if(aborted)break;lower=target+1;
      }
      searchReason=aborted?'limit':'complete';
    }else searchReason='pattern-limit';
  }else if(items.length>32 && lower<best.length)searchReason='large-order';
  // Exhaustively choose the largest remaining item as a singleton or paired with
  // every remaining length, then place that block in each distinct residual bin.
  // Equal lengths / residual capacities are interchangeable; IDs remain unique.
  if(items.length<=(options.exactLimit ?? 32) && lower<best.length){
    searchReason='complete';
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
  if(aborted)searchReason='limit';
  const resultBins=best.map((bin,i)=>{
    const blocks=bin.blocks.map(b=>({members:b.members.map(m=>({...m,length:mm(m.length)})),length:mm(b.weight-gap),paired:b.members.length===2}));
    const pairs=blocks.filter(b=>b.paired).length;
    const net=blocks.flatMap(b=>b.members).reduce((s,m)=>s+u(m.length),0)-pairs*delta;
    const process=0;
    const occupied=net, offcut=u(c.stock)-occupied;
    return {number:i+1,blocks,pairs,net:mm(net),process:mm(process),occupied:mm(occupied),offcut:mm(offcut),waste:mm(u(c.stock)-net)};
  });
  const sum=key=>mm(resultBins.reduce((s,b)=>s+u(b[key]),0));
  const stockTotal=mm(resultBins.length*u(c.stock));
  return {mode:paired?'paired':'ordinary',bins:resultBins,count:resultBins.length,lowerBound:lower,optimal:lower===resultBins.length,nodes,aborted,searchReason,net:sum('net'),occupied:sum('occupied'),offcut:sum('offcut'),waste:sum('waste'),pairs:resultBins.reduce((s,b)=>s+b.pairs,0),stockTotal,utilization:sum('net')/stockTotal*100};
}
export function calculate(c, options={}) {
  const errors=validate(c); if(errors.length) throw new Error(errors.join('\n'));
  return {config:structuredClone(c),ordinary:solve(c,false,options),paired:solve(c,true,options)};
}
