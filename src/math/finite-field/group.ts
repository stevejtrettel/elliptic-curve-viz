/**
 * The chord-and-tangent group law on y² = f(x) over F_p — the elliptic curve's
 * arithmetic, computed on the literal points the F_p×F_p view already draws.
 *
 * THE GEOMETRY. Take O = [0:1:0] as the identity. It is an inflection point of
 * Y²Z = c₃X³ + c₂X²Z + c₁XZ² + c₀Z³ (the line Z = 0 meets the curve there three
 * times), and the lines through it are exactly the vertical lines x = const, so
 * −(x, y) = (x, −y). Then three collinear points sum to O, and P + Q is the
 * reflection of the third point on the line PQ.
 *
 * That is one substitution. With y = λx + ν the equation becomes
 * c₃x³ + (c₂ − λ²)x² + … = 0, whose roots are the three x-coordinates, so
 *
 *     x₃ = (λ² − c₂)/c₃ − x₁ − x₂,      y₃ = λ(x₁ − x₃) − y₁,
 *
 * with λ = (y₂ − y₁)/(x₂ − x₁), or (3c₃x² + 2c₂x + c₁)/(2y) when P = Q. c₀ and
 * c₁ do not appear in x₃ — they are absorbed into the other two roots — and the
 * leading c₃ is carried explicitly rather than normalized away, because the view
 * lets you type any cubic and a non-monic one is a perfectly good curve.
 *
 * WHY THIS MIRRORS CurvePoints. The same group reaches this repo two ways: as
 * ker(Mᵏ − I) on the analytic side (math/arithmetic) and as solutions of an
 * equation here. The two are made to expose the SAME vocabulary — `size`,
 * `structure`, `generators`, `add`, `mul`, `order`, `points`, `indexOf` — and in
 * particular `points()` enumerates i·g₁ + j·g₂ in the identical order, so an
 * index into one is an index into the other. That shared index is the whole
 * bridge between the equation picture and the torus picture; it is a CHOICE of
 * isomorphism (any automorphism of ℤ/n₁ × ℤ/n₂ would do as well), and choosing
 * it here in one place is what keeps it honest.
 *
 * SINGULAR CUBICS are rejected. The chord-and-tangent construction does make a
 * group out of the smooth locus of a nodal or cuspidal cubic (≅ F_p^× or F_p⁺),
 * but that group is not this one and the formulas below divide by zero on the
 * singularity. The view still draws such a curve — it just has no group.
 *
 * COST. Constructing the group finds its structure, which costs an order
 * computation per point: O(|E| log |E|) group operations, each carrying one
 * inversion. That is milliseconds at the sizes the views use and it is NOT on
 * the path for merely counting points — |E| is `affinePoints().length + 1`,
 * straight from `ySquaredCubic`, with no group law involved.
 */
import type { FiniteField, ProjectivePoint } from './field'
import { type CubicCurve, POINT_AT_INFINITY } from './cubic'

/** A line in the affine patch: x = x₀, or y = slope·x + intercept. */
export type Chord = { vertical: true; x0: number } | { vertical: false; slope: number; intercept: number }

const isInfinity = (P: ProjectivePoint): boolean => P[2] === 0
const key = (P: ProjectivePoint): string => `${P[0]},${P[1]},${P[2]}`

/** E(F_p) for a smooth cubic y² = f(x), as an exact finite abelian group. */
export class CubicGroup {
  readonly field: FiniteField
  /** |E(F_p)| — the affine solutions plus O. */
  readonly size: number
  /** The trace of Frobenius, a_p = p + 1 − |E|. Hasse: |a_p| ≤ 2√p. */
  readonly trace: number
  /** ℤ/n₁ × ℤ/n₂ with n₁ | n₂. */
  readonly structure: [n1: number, n2: number]
  /** 0, 1 or 2 generators of orders n₁ ≤ n₂ (trivial factors omitted). */
  readonly generators: ProjectivePoint[]
  readonly identity: ProjectivePoint = [...POINT_AT_INFINITY] as ProjectivePoint

  private readonly c: [number, number, number, number]
  private readonly all: ProjectivePoint[]
  private readonly index: Map<string, number>
  private readonly orderCache = new Map<string, number>()

  constructor(readonly curve: CubicCurve) {
    if (curve.singular) {
      throw new Error('a singular cubic has no group law — f has a repeated root')
    }
    this.field = curve.field
    const [c0 = 0, c1 = 0, c2 = 0, c3 = 0] = curve.f
    this.c = [c0, c1, c2, c3]

    const affine = curve.affinePoints()
    this.size = affine.length + 1
    this.trace = curve.field.p + 1 - this.size

    const points = [...affine.map(([x, y]) => [x, y, 1] as ProjectivePoint), this.identity]
    const { structure, generators } = this.decompose(points)
    this.structure = structure
    this.generators = generators

    this.all = this.enumerate()
    this.index = new Map(this.all.map((P, i) => [key(P), i]))
  }

  // ── the group law ─────────────────────────────────────────────────────────

  neg(P: ProjectivePoint): ProjectivePoint {
    if (isInfinity(P)) return [...this.identity] as ProjectivePoint
    return [P[0], this.field.mod(-P[1]), 1]
  }

  add(P: ProjectivePoint, Q: ProjectivePoint): ProjectivePoint {
    if (isInfinity(P)) return [...Q] as ProjectivePoint
    if (isInfinity(Q)) return [...P] as ProjectivePoint
    const F = this.field
    const [x1, y1] = P
    const [x2, y2] = Q
    const [, c1, c2, c3] = this.c

    // The vertical line: Q = −P, so the third intersection is O itself. This
    // also catches P = Q with y = 0, where the tangent is vertical and the
    // doubling formula would divide by zero.
    if (x1 === x2 && y1 === F.mod(-y2)) return [...this.identity] as ProjectivePoint

    const lambda =
      x1 === x2 && y1 === y2
        ? F.div(F.add(F.mul(3, F.mul(c3, F.mul(x1, x1))), F.add(F.mul(2, F.mul(c2, x1)), c1)), F.mul(2, y1))
        : F.div(F.sub(y2, y1), F.sub(x2, x1))

    const x3 = F.sub(F.div(F.sub(F.mul(lambda, lambda), c2), c3), F.add(x1, x2))
    const y3 = F.sub(F.mul(lambda, F.sub(x1, x3)), y1)
    return [x3, y3, 1]
  }

  /** m·P by double-and-add; m may be negative or larger than the group. */
  mul(m: number, P: ProjectivePoint): ProjectivePoint {
    if (!Number.isInteger(m)) throw new RangeError(`mul: m must be an integer, got ${m}`)
    let n = m % this.size
    if (n < 0) n += this.size
    let result = [...this.identity] as ProjectivePoint
    let base = [...P] as ProjectivePoint
    while (n > 0) {
      if (n & 1) result = this.add(result, base)
      base = this.add(base, base)
      n >>= 1
    }
    return result
  }

  /**
   * The third point where the line through P and Q meets the curve — the point
   * the chord construction lands on before reflecting. P + Q is its negative.
   */
  thirdOn(P: ProjectivePoint, Q: ProjectivePoint): ProjectivePoint {
    return this.neg(this.add(P, Q))
  }

  /**
   * The chord itself: the line through P and Q, for drawing.
   *
   * Lines through O = [0:1:0] are exactly the vertical ones, so a vertical
   * chord is the case where one of the three intersection points is O — which
   * is also the case where the chord construction "escapes to infinity". When
   * P = Q the chord is the TANGENT, with slope from implicit differentiation of
   * y² = f(x); when additionally y = 0 that tangent is vertical.
   *
   * Returns null only for O + O, where there is no line to draw.
   */
  chordOf(P: ProjectivePoint, Q: ProjectivePoint): Chord | null {
    const F = this.field
    const [, c1, c2, c3] = this.c
    if (isInfinity(P) && isInfinity(Q)) return null
    if (isInfinity(P)) return { vertical: true, x0: Q[0] }
    if (isInfinity(Q)) return { vertical: true, x0: P[0] }

    const [x1, y1] = P
    const [x2, y2] = Q
    // Q = −P (which at P = Q means y = 0): the chord is vertical and the third
    // point is O.
    if (x1 === x2 && y1 === F.mod(-y2)) return { vertical: true, x0: x1 }

    const slope =
      x1 === x2 && y1 === y2
        ? F.div(F.add(F.mul(3, F.mul(c3, F.mul(x1, x1))), F.add(F.mul(2, F.mul(c2, x1)), c1)), F.mul(2, y1))
        : F.div(F.sub(y2, y1), F.sub(x2, x1))
    return { vertical: false, slope, intercept: F.sub(y1, F.mul(slope, x1)) }
  }

  /** Is P a point of the curve? */
  isOn(P: ProjectivePoint): boolean {
    if (isInfinity(P)) return P[0] === 0 && P[1] !== 0
    if (P[2] !== 1) return false
    const F = this.field
    const [c0, c1, c2, c3] = this.c
    const x = P[0]
    const fx = F.add(F.mul(F.add(F.mul(F.add(F.mul(c3, x), c2), x), c1), x), c0)
    return F.mul(P[1], P[1]) === fx
  }

  // ── structure ─────────────────────────────────────────────────────────────

  /**
   * Order of P: start at |E| (which annihilates every point) and strip prime
   * factors while the smaller exponent still kills it. O(log |E|) scalar
   * multiplications, rather than walking the cyclic subgroup.
   */
  order(P: ProjectivePoint): number {
    const cached = this.orderCache.get(key(P))
    if (cached !== undefined) return cached
    let m = this.size
    for (const q of primeFactors(this.size)) {
      while (m % q === 0 && isInfinity(this.mul(m / q, P))) m /= q
    }
    this.orderCache.set(key(P), m)
    return m
  }

  /** Every point as i·g₁ + j·g₂ — the same enumeration as CurvePoints.points(). */
  points(): ProjectivePoint[] {
    return this.all.map((P) => [...P] as ProjectivePoint)
  }

  /** Position of P in `points()`, or null if P is not on the curve. */
  indexOf(P: ProjectivePoint): number | null {
    return this.index.get(key(P)) ?? null
  }

  private enumerate(): ProjectivePoint[] {
    const [g1, g2] = this.generators
    const o1 = g1 ? this.order(g1) : 1
    const o2 = g2 ? this.order(g2) : 1
    const out: ProjectivePoint[] = []
    let P = this.identity
    for (let i = 0; i < o1; i++) {
      let Q = P
      for (let j = 0; j < o2; j++) {
        out.push(Q)
        if (g2) Q = this.add(Q, g2)
      }
      if (g1) P = this.add(P, g1)
    }
    return out
  }

  /**
   * ℤ/n₁ × ℤ/n₂ from the points themselves.
   *
   * An element of maximal order in a finite abelian group generates a direct
   * summand, so a point P of order n₂ = the exponent splits E = ⟨P⟩ ⊕ C with
   * C ≅ ℤ/n₁, n₁ = |E|/n₂. Any point of order n₁ meeting ⟨P⟩ only at O
   * generates C; independence is checked against ⟨P⟩ outright, which at these
   * sizes (n₁ ≤ √|E|) is cheaper than a pairing.
   */
  private decompose(points: ProjectivePoint[]): {
    structure: [number, number]
    generators: ProjectivePoint[]
  } {
    let big = this.identity
    let n2 = 1
    for (const P of points) {
      const o = this.order(P)
      if (o > n2) {
        n2 = o
        big = P
      }
      if (n2 === this.size) break // cyclic, and most points generate it
    }
    const n1 = this.size / n2
    if (n1 === 1) return { structure: [1, n2], generators: n2 === 1 ? [] : [big] }

    const cyclic = new Set<string>()
    let R = this.identity
    for (let i = 0; i < n2; i++) {
      cyclic.add(key(R))
      R = this.add(R, big)
    }

    for (const Q of points) {
      if (this.order(Q) !== n1) continue
      let independent = true
      let S = Q
      for (let i = 1; i < n1 && independent; i++) {
        if (cyclic.has(key(S))) independent = false
        S = this.add(S, Q)
      }
      if (independent) return { structure: [n1, n2], generators: [Q, big] }
    }
    // Unreachable for an elliptic curve over F_p, whose group has rank ≤ 2.
    throw new Error(`no complement to the order-${n2} generator: |E| = ${this.size} is not ℤ/n₁ × ℤ/n₂`)
  }
}

/** The distinct primes dividing n > 0, by trial division. */
function primeFactors(n: number): number[] {
  const out: number[] = []
  let m = n
  for (let q = 2; q * q <= m; q++) {
    if (m % q !== 0) continue
    out.push(q)
    while (m % q === 0) m /= q
  }
  if (m > 1) out.push(m)
  return out
}
