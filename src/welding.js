export const WELDING_NORMS = {
  wireKgPerMetre: 0.32,
  gasLitresPerKg: 4.4,
};

export function planWelding(tipCutLength, quantity) {
  if (tipCutLength === undefined) return null;
  const seamMetresPerPile = tipCutLength / 2 / 1000;
  const wireKgPerPile = seamMetresPerPile * WELDING_NORMS.wireKgPerMetre;
  const gasLitresPerPile = wireKgPerPile * WELDING_NORMS.gasLitresPerKg;
  return {
    seamMetresPerPile,
    seamMetres: seamMetresPerPile * quantity,
    wireKgPerPile,
    wireKg: wireKgPerPile * quantity,
    gasLitresPerPile,
    gasLitres: gasLitresPerPile * quantity,
  };
}
