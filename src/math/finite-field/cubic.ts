/**
 * y² = f(x) for a CUBIC f over F_p — an elliptic curve as its literal points in
 * P²(F_p), which is what the typed-equation demos draw.
 *
 * WHY A SEPARATE FACTORY from curve.ts's generic `weierstrass`: two reasons,
 * both mathematical rather than cosmetic.
 *
 *  1. SPEED. `field.solve` sweeps all p² pairs (x, y). But y² = f(x) is solved
 *     by one pass over x against a table of squares — O(p) work and O(p)
 *     output. That is the difference between p = 5 and p = 1021.
 *
 *  2. STRUCTURE. Homogenizing gives Y²Z = c₃X³ + c₂X²Z + c₁XZ² + c₀Z³. On the
 *     line at infinity Z = 0 this reads c₃X³ = 0, so as long as c₃ ≢ 0 there is
 *     EXACTLY ONE point at infinity, O = [0:1:0], and the curve is smooth
 *     there. The affine patch plus that single point is the whole curve — no
 *     approximation — so the view can draw O in its own right instead of
 *     discovering it inside an undifferentiated point list.
 *
 * SMOOTHNESS. For odd p the curve is smooth exactly when f has no repeated
 * root, i.e. when the cubic discriminant is nonzero mod p; a singular curve is
 * reported, not rejected (a nodal or cuspidal cubic is still a real point set
 * worth looking at, just not an elliptic curve). Characteristic 2 is excluded
 * outright and is the one hard rejection: there y ↦ y² is a bijection, so
 * y² = f(x) is the GRAPH of a function — exactly p affine points whatever f is
 * — and ∂/∂Y(Y²Z) = 2YZ vanishes identically, leaving the curve singular for
 * every f. Elliptic curves over F_2 exist but need the long Weierstrass form.
 */
import { type Polynomial, formatPolynomial, polynomialDegree } from '../core/polynomial'

import { FiniteField, type ProjectivePoint, isPrime } from './field'
import type { FiniteCurve } from './curve'

/** The one point at infinity of a cubic y² = f(x): [0:1:0]. */
export const POINT_AT_INFINITY: ProjectivePoint = [0, 1, 0]

export interface CubicCurve extends FiniteCurve {
  /** f reduced mod p, centered, always length 4 (c₀ … c₃ with c₃ ≢ 0). */
  readonly f: Polynomial
  /** The cubic discriminant of f in F_p (centered). Zero ⟺ f has a repeated root. */
  readonly discriminant: number
  /** True when the curve is NOT an elliptic curve — f has a repeated root. */
  readonly singular: boolean
  /** Affine solutions (x, y) of y² ≡ f(x), x ascending then y ascending. */
  affinePoints(): [number, number][]
}

/** Horner evaluation of f at x, reduced in F_p at every step. */
function evaluateIn(field: FiniteField, f: Polynomial, x: number): number {
  let acc = 0
  for (let i = f.length - 1; i >= 0; i--) acc = field.add(field.mul(acc, x), f[i]!)
  return acc
}

/**
 * Discriminant of c₃x³ + c₂x² + c₁x + c₀ evaluated in F_p:
 *   18c₃c₂c₁c₀ − 4c₂³c₀ + c₂²c₁² − 4c₃c₁³ − 27c₃²c₀².
 * Reduced at every step, so no term can overflow for large p.
 */
export function cubicDiscriminant(field: FiniteField, f: Polynomial): number {
  const [c0 = 0, c1 = 0, c2 = 0, c3 = 0] = f
  const m = (...xs: number[]) => xs.reduce((a, b) => field.mul(a, b), 1)
  const terms = [
    m(18, c3, c2, c1, c0),
    -m(4, c2, c2, c2, c0),
    m(c2, c2, c1, c1),
    -m(4, c3, c1, c1, c1),
    -m(27, c3, c3, c0, c0),
  ]
  return terms.reduce((acc, t) => field.add(acc, t), 0)
}

/**
 * The curve y² = f(x) over F_p for a cubic f. Coefficients are reduced mod p
 * first, so the cubic condition is c₃ ≢ 0 mod p — "x³ + 5x" over F_5 is a
 * conic, not a cubic, and is rejected as such.
 *
 * Throws (with a message meant for the user) on p = 2, non-prime p, or an f
 * that is not cubic mod p.
 */
export function ySquaredCubic(p: number, f: Polynomial, label?: string): CubicCurve {
  if (!isPrime(p)) throw new Error(`${p} is not prime`)
  if (p === 2) throw new Error('no curve y² = f(x) is elliptic over F₂ — squaring is a bijection there')

  const field = new FiniteField(p)
  const reduced: Polynomial = [0, 1, 2, 3].map((i) => field.mod(f[i] ?? 0))
  if (polynomialDegree(f) > 3) throw new Error(`degree ${polynomialDegree(f)} — only cubics are elliptic curves`)
  if (reduced[3] === 0) {
    const why = polynomialDegree(f) === 3 ? ` (leading coefficient ≡ 0 mod ${p})` : ''
    throw new Error(`not a cubic${why}`)
  }

  const discriminant = cubicDiscriminant(field, reduced)

  // Roots of Y² = v, bucketed by v: one pass over F_p, reused for every x.
  const rootsOf = new Map<number, number[]>()
  for (const y of field.elements()) {
    const square = field.mul(y, y)
    const bucket = rootsOf.get(square)
    if (bucket) bucket.push(y)
    else rootsOf.set(square, [y])
  }

  const affinePoints = (): [number, number][] => {
    const pts: [number, number][] = []
    for (const x of field.elements()) {
      for (const y of rootsOf.get(evaluateIn(field, reduced, x)) ?? []) pts.push([x, y])
    }
    return pts
  }

  return {
    field,
    f: reduced,
    discriminant,
    singular: discriminant === 0,
    label: label ?? `y² = ${formatPolynomial(reduced)} over F_${p}`,
    affinePoints,
    points: () => [
      ...affinePoints().map(([x, y]) => [x, y, 1] as ProjectivePoint),
      [...POINT_AT_INFINITY] as ProjectivePoint,
    ],
  }
}
