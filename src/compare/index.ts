/**
 * Comparisons of two numbers with a small tolerance (`compare.eq`, `compare.lt`...), for the plain numbers of a bar
 * loop. JavaScript's `==`, `<`... compare exactly: `0.1 + 0.2 === 0.3` is false.
 *
 * Rules:
 * - an absolute tolerance of 1e-10: `a` equals `b` when `|a - b| <= 1e-10`, `a < b` when `b - a > 1e-10` (the same
 *   for every magnitude; `compare.eq(0.1 + 0.2, 0.3)` is true)
 * - every comparison with an na (NaN) operand is false, `compare.ne` included
 * - built-in functions (`ta.crossover`, `ta.pivothigh`, `ta.highestbars`...) compare exactly
 *
 * The `Series` comparison methods (`gt`, `gte`, `lt`, `lte`, `eq`, `neq`) follow the same rules.
 */

/** Tolerance of the comparisons: two numbers closer than 1e-10 are equal. */
export const EPSILON = 1e-10;

const valid = (a: number, b: number): boolean => !Number.isNaN(a) && !Number.isNaN(b);

/**
 * Tests whether two numbers are equal, within a tolerance of 1e-10.
 * False when either number is na (NaN).
 * @param a - The first number.
 * @param b - The second number.
 * @returns True when `|a - b| <= 1e-10`.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (compare.eq(c.close, c.open)) label.new(c.i, c.high, "Doji");
 * });
 * ```
 */
export function eq(a: number, b: number): boolean {
  return valid(a, b) && Math.abs(a - b) <= EPSILON;
}

/**
 * Tests whether two numbers differ by more than 1e-10.
 * False when either number is na (NaN), unlike JavaScript's `!==`.
 * @param a - The first number.
 * @param b - The second number.
 * @returns True when `|a - b| > 1e-10`.
 * @example
 * ```js
 * const moved = eachBar((c) => (compare.ne(c.close, c.get(close, 1)) ? 1 : 0));
 * ```
 */
export function ne(a: number, b: number): boolean {
  return valid(a, b) && Math.abs(a - b) > EPSILON;
}

/**
 * Tests whether `a` is less than `b` by more than 1e-10.
 * False when either number is na (NaN).
 * @param a - The first number.
 * @param b - The second number.
 * @returns True when `b - a > 1e-10`.
 * @example
 * ```js
 * const below = eachBar((c) => (compare.lt(c.close, c.open) ? 1 : 0));
 * ```
 */
export function lt(a: number, b: number): boolean {
  return valid(a, b) && b - a > EPSILON;
}

/**
 * Tests whether `a` is less than or equal to `b`, within a tolerance of 1e-10.
 * False when either number is na (NaN).
 * @param a - The first number.
 * @param b - The second number.
 * @returns True when `a - b <= 1e-10`.
 * @example
 * ```js
 * const notAbove = eachBar((c) => (compare.le(c.close, c.open) ? 1 : 0));
 * ```
 */
export function le(a: number, b: number): boolean {
  return valid(a, b) && a - b <= EPSILON;
}

/**
 * Tests whether `a` is greater than `b` by more than 1e-10.
 * False when either number is na (NaN).
 * @param a - The first number.
 * @param b - The second number.
 * @returns True when `a - b > 1e-10`.
 * @example
 * ```js
 * const ma = ta.sma(close, 20);
 * const above = eachBar((c) => (compare.gt(c.close, c.get(ma)) ? 1 : 0));
 * ```
 */
export function gt(a: number, b: number): boolean {
  return valid(a, b) && a - b > EPSILON;
}

/**
 * Tests whether `a` is greater than or equal to `b`, within a tolerance of 1e-10.
 * False when either number is na (NaN).
 * @param a - The first number.
 * @param b - The second number.
 * @returns True when `b - a <= 1e-10`.
 * @example
 * ```js
 * const notBelow = eachBar((c) => (compare.ge(c.close, c.open) ? 1 : 0));
 * ```
 */
export function ge(a: number, b: number): boolean {
  return valid(a, b) && b - a <= EPSILON;
}
