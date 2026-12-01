export const fmt = n => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(n);
const measureFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3, maximumSignificantDigits: 1, roundingPriority: 'morePrecision' });
export const fmtMeasure = n => measureFormat.format(n);
export function fmtDuration(minutes) {
  const total = Math.round(minutes * 60);
  const hours = Math.floor(total / 3600);
  const remainderMinutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  const parts = [];
  if (hours) parts.push(`${fmt(hours)} ч`);
  if (remainderMinutes) parts.push(`${remainderMinutes} мин`);
  if (seconds || !parts.length) parts.push(`${seconds} сек`);
  return parts.join(' ');
}
export const pipeWord = n => n % 10 === 1 && n % 100 !== 11 ? 'труба'
  : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'трубы' : 'труб';
export function groupBins(bins, keepOrder = false) {
  const groups = new Map();
  for (const bin of bins) {
    const lengths = bin.blocks.map(b => Math.round(b.length * 10)).sort((a, b) => b - a).join(',');
    const cut = bin.plateCut;
    const key = cut ? `${lengths}|${cut.bands},${cut.lastBand}` : lengths;
    if (!groups.has(key)) groups.set(key, { ...bin, quantity: 0 });
    groups.get(key).quantity++;
  }
  const grouped = [...groups.values()];
  return keepOrder ? grouped : grouped.sort((a, b) => b.quantity - a.quantity || b.occupied - a.occupied);
}
