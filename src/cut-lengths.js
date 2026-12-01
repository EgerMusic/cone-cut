export const PILE_GAP = 10;

export function packedUnits(length) {
  return Math.round(length * 10) + PILE_GAP * 10;
}

export function cutPositions(blocks) {
  let start = 0;
  return blocks.map(block => {
    const end = start + Math.round(block.length * 10);
    const piece = {block, start: start / 10, end: end / 10};
    start = end + PILE_GAP * 10;
    return piece;
  });
}
