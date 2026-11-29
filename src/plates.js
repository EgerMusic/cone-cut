export const FIRST_PART = 12000;
export const MAX_PILE_LENGTH = 2 * FIRST_PART;
export const CIRCUMFERENTIAL_GAP = 15;
export const AXIAL_GAP = 20;

export function pileParts(length) {
  if (length <= FIRST_PART) return [length];
  return [FIRST_PART, Math.round(length * 10 - FIRST_PART * 10) / 10];
}

export function platesPerBand(diameter, width) {
  return Math.floor(Math.PI * diameter / (width + CIRCUMFERENTIAL_GAP));
}

export function planPlates(bins, settings, diameter, joints) {
  const { length, width, perJoint } = settings;
  const required = joints * perJoint;
  const perBand = platesPerBand(diameter, width);
  const bandLength = Math.round(length * 10);
  const gap = AXIAL_GAP * 10;
  const pitch = bandLength + gap;
  const candidates = bins.map(bin => ({
    bin, available: Math.floor((Math.round(bin.offcut * 10) + gap) / pitch), bands: 0,
  })).filter(candidate => candidate.available > 0)
    .sort((a, b) => a.bin.offcut - b.bin.offcut || a.bin.number - b.bin.number);

  let toAllocate = Math.ceil(required / perBand);
  // Use short offcuts first. A first band on a different offcut needs no 20 mm spacer.
  for (const candidate of candidates) {
    if (!toAllocate) break;
    candidate.bands = 1;
    toAllocate--;
  }
  for (const candidate of candidates) {
    if (!toAllocate) break;
    const additional = Math.min(candidate.available - candidate.bands, toAllocate);
    candidate.bands += additional;
    toAllocate -= additional;
  }

  let made = 0, bandCount = 0, reserved = 0;
  for (const {bin, bands} of candidates) {
    if (!bands) continue;
    const quantity = Math.min(required - made, bands * perBand);
    const occupied = bands * pitch - gap;
    const start = Math.round(bin.occupied * 10);
    bin.plateCut = {
      bands, quantity, lastBand: quantity - (bands - 1) * perBand,
      start: start / 10, end: (start + occupied) / 10, reserved: occupied / 10,
      remaining: (Math.round(bin.offcut * 10) - occupied) / 10,
    };
    made += quantity;
    bandCount += bands;
    reserved += occupied;
  }
  return {
    joints, required, made, shortage: required - made, perBand, bandCount,
    bandLength: length, width, perJoint, circumferentialGap: CIRCUMFERENTIAL_GAP, axialGap: AXIAL_GAP,
    reserved: reserved / 10,
    remaining: (bins.reduce((sum, bin) => sum + Math.round(bin.offcut * 10), 0) - reserved) / 10,
  };
}
