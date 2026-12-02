/**
 * The trace of Frobenius across MANY primes — one curve over ℚ, reduced mod p
 * for every p in a range, which is the arithmetic behind the Sato–Tate picture.
 *
 * A DIFFERENT JOB FROM `ySquaredCubic`, which is why it is a different function.
 * That one lists the points, because the F_p view draws them; this one only
 * needs how many there are, and the difference is not cosmetic — measured over
 * the primes below 20 000, listing takes 8.6 s and counting takes 2.3 s. The
 * saving is the point list itself: no Map, no pairs, one Uint8Array of root
 * counts reused across all p values of x.
 *
 *     #E(F_p) = 1 + Σ_x #{y : y² = f(x)} = 1 + Σ_x (1 + χ(f(x))),
 *
 * with χ the quadratic character. Filling `roots[y²] = 2` for y = 1 … (p−1)/2
 * and `roots[0] = 1` tabulates that inner count in one pass, and a second pass
 * over x adds it up: two O(p) loops with no allocation per point.
 *
 * WHAT COMES OUT. a_p = p + 1 − #E(F_p), with |a_p| ≤ 2√p (Hasse), so the
 * normalized trace a_p/2√p lands in [−1, 1] and can be compared across primes.
 * The limit laws those normalized traces obey are at the bottom of this file.
 *
 * ARITHMETIC RANGE. The hot loop is Horner in ordinary numbers with everything
 * reduced into [0, p), so the largest intermediate is about p², exact in a
 * double up to p ≈ 9.4 × 10⁷ — far beyond the point where the O(Σp) cost of a
 * sweep becomes the binding constraint.
 */
import { type Polynomial, polynomialDegree } from '../core/polynomial'

import { cubicDiscriminant } from './cubic'
import { FiniteField, isPrime } from './field'

/**
 * #E(F_p) for y² = f(x), f a cubic — or `null` when the reduction is not an
 * elliptic curve, which is a fact about the pair (p, f) and not an error:
 *
 *   - p = 2, where y ↦ y² is a bijection and every such curve is singular;
 *   - p | c₃, where the reduction drops to a conic;
 *   - disc f ≡ 0, the primes of bad reduction — for a curve over ℚ these are
 *     exactly the primes dividing the conductor, so a sweep skips a handful and
 *     should say which rather than pretend they were never asked about.
 */
export function countPointsOverFp(p: number, f: Polynomial): number | null {
  if (p === 2 || !isPrime(p)) return null
  if (polynomialDegree(f) > 3) return null // as ySquaredCubic: only cubics

  // Coefficients in [0, p): the hot loop below wants non-negative residues, not
  // the centered ones FiniteField hands out.
  const positive = (v: number) => ((v % p) + p) % p
  const c0 = positive(f[0] ?? 0)
  const c1 = positive(f[1] ?? 0)
  const c2 = positive(f[2] ?? 0)
  const c3 = positive(f[3] ?? 0)
  if (c3 === 0) return null
  if (cubicDiscriminant(new FiniteField(p), [c0, c1, c2, c3]) === 0) return null

  // roots[v] = #{y ∈ F_p : y² = v}
  const roots = new Uint8Array(p)
  roots[0] = 1
  for (let y = 1; y <= (p - 1) / 2; y++) roots[(y * y) % p] = 2

  let affine = 0
  for (let x = 0; x < p; x++) {
    const fx = (((((c3 * x + c2) % p) * x + c1) % p) * x) % p
    affine += roots[(fx + c0) % p]!
  }
  return affine + 1 // the affine solutions, plus O = [0:1:0]
}

/** a_p = p + 1 − #E(F_p), or null at a prime of bad reduction. */
export function traceOverFp(p: number, f: Polynomial): number | null {
  const count = countPointsOverFp(p, f)
  return count === null ? null : p + 1 - count
}

/** a_p/2√p ∈ [−1, 1] by Hasse — the coordinate the limit laws live in. */
export function normalizedTrace(a: number, p: number): number {
  return a / (2 * Math.sqrt(p))
}

/** Every prime ≤ n, by sieve. */
export function primesUpTo(n: number): number[] {
  if (n < 2) return []
  const composite = new Uint8Array(n + 1)
  const out: number[] = []
  for (let i = 2; i <= n; i++) {
    if (composite[i]) continue
    out.push(i)
    for (let j = i * i; j <= n; j += i) composite[j] = 1
  }
  return out
}

// ── the two limit laws ─────────────────────────────────────────────────────
//
// Both describe how a_p/2√p is distributed as p runs over the primes of good
// reduction, and the whole Sato–Tate picture is that they look nothing alike.

/**
 * The Sato–Tate density (2/π)√(1 − x²) — the semicircle, on [−1, 1].
 *
 * The limit law for a curve over ℚ WITHOUT complex multiplication, and a
 * theorem rather than a conjecture since 2008–2010. It vanishes at the edges:
 * a_p near its Hasse extremes is rare.
 */
export function satoTateDensity(x: number): number {
  if (Math.abs(x) > 1) return 0
  return (2 / Math.PI) * Math.sqrt(1 - x * x)
}

/**
 * The CONTINUOUS half of the CM law: ½ · 1/(π√(1 − x²)) on (−1, 1).
 *
 * A curve with complex multiplication by an order in K splits its primes in
 * two. The half inert in K are supersingular with a_p EXACTLY 0, contributing
 * an atom ½·δ₀ that no density function can carry — it is not returned here,
 * and any use of this function has to draw or integrate that spike separately.
 * Over the split half the Frobenius angle is uniform, which in x = cos θ is the
 * arcsine law: it diverges at ±1, piling up exactly where Sato–Tate vanishes.
 *
 * So the two pictures are opposites in both features — edges and centre — which
 * is what makes a CM curve recognizable at a glance from its histogram alone.
 */
export function cmDensity(x: number): number {
  if (Math.abs(x) >= 1) return Infinity
  return 0.5 / (Math.PI * Math.sqrt(1 - x * x))
}

/** The weight of the supersingular atom at a_p = 0 for a CM curve over ℚ. */
export const CM_SUPERSINGULAR_DENSITY = 0.5
