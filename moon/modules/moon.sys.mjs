/** Where the moon stands: the phase from a known new moon and the mean month, right to a few hours, which is closer than an eye sees. */
const NEW = Date.UTC(2000, 0, 6, 18, 14), MONTH = 29.530588853 * 86400000;
/** 0 new … 0.5 full … 1 new again. */
export const phase = (at = Date.now()) => ((((at - NEW) % MONTH) + MONTH) % MONTH) / MONTH;
export const lit = p => (1 - Math.cos(2 * Math.PI * p)) / 2;
/** Which of the eight names fits. */
export const named = p => Math.floor(p * 8 + 0.5) % 8;
/** The lit part of a disc of radius r around (c, c), as a path; seen from the north. */
export function shape(p, c, r) {
  const k = Math.cos(2 * Math.PI * p), right = p < 0.5, rx = Math.abs(k) * r, a = right ? 1 : 0;
  return `M${c} ${c - r}A${r} ${r} 0 0 ${a} ${c} ${c + r}A${rx.toFixed(2)} ${r} 0 0 ${right === k > 0 ? 0 : 1} ${c} ${c - r}Z`;
}
