export const fmt = n => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(n);
export const pipeWord = n => n % 10 === 1 && n % 100 !== 11 ? 'труба'
  : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'трубы' : 'труб';
export function groupBins(bins) {
  const groups = new Map();
  for (const bin of bins) {
    const lengths = bin.blocks.map(b => Math.round(b.length * 10)).sort((a, b) => b - a).join(',');
    const cut = bin.plateCut;
    const key = cut ? `${lengths}|${cut.bands},${cut.lastBand}` : lengths;
    if (!groups.has(key)) groups.set(key, { ...bin, quantity: 0 });
    groups.get(key).quantity++;
  }
  return [...groups.values()].sort((a, b) => b.quantity - a.quantity || b.occupied - a.occupied);
}
