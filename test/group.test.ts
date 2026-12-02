import { describe, expect, it } from 'vitest'

import { CURVES } from '@/author/catalog'
import { pointsOver } from '@/math/arithmetic'
import { type ProjectivePoint, CubicGroup, ySquaredCubic } from '@/math/finite-field'

/** A spread of shapes: monic and not, with and without an x² term. */
const CASES: { p: number; f: number[] }[] = [
  { p: 3, f: [1, 1, 0, 1] }, // y² = x³ + x + 1
  { p: 5, f: [1, 1, 0, 1] },
  { p: 5, f: [3, 4, 0, 1] }, // the catalog's disc −11 curve
  { p: 7, f: [1, 0, 0, 1] }, // y² = x³ + 1
  { p: 11, f: [2, 3, 1, 1] }, // with an x² term
  { p: 13, f: [0, -1, 0, 1] }, // y² = x³ − x
  { p: 17, f: [1, 1, 0, 2] }, // non-monic: 2x³ + x + 1
  { p: 31, f: [5, 0, 2, 3] },
  { p: 101, f: [1, 1, 0, 1] },
]

const groups = CASES.map(({ p, f }) => ({ p, f, G: new CubicGroup(ySquaredCubic(p, f)) }))
const key = (P: ProjectivePoint) => P.join(',')

describe('CubicGroup — the group law', () => {
  it('is closed: every sum is again a point of the curve', () => {
    for (const { G } of groups) {
      const pts = G.points()
      for (const P of pts) {
        for (const Q of pts) expect(G.isOn(G.add(P, Q))).toBe(true)
      }
    }
  })

  it('has O = [0:1:0] as identity and (x, −y) as inverse', () => {
    for (const { G } of groups) {
      for (const P of G.points()) {
        expect(key(G.add(P, G.identity))).toBe(key(P))
        expect(key(G.add(G.identity, P))).toBe(key(P))
        expect(key(G.add(P, G.neg(P)))).toBe(key(G.identity))
      }
    }
  })

  it('is commutative and associative', () => {
    for (const { G } of groups) {
      const pts = G.points()
      // Associativity over every triple is O(|E|³); a deterministic stride
      // through the group covers the interesting cases (doublings, inverses,
      // the identity) without the cube.
      const step = Math.max(1, Math.floor(pts.length / 12))
      for (let i = 0; i < pts.length; i += step) {
        for (let j = 0; j < pts.length; j += step) {
          const [P, Q] = [pts[i]!, pts[j]!]
          expect(key(G.add(P, Q))).toBe(key(G.add(Q, P)))
          for (let l = 0; l < pts.length; l += step) {
            const R = pts[l]!
            expect(key(G.add(G.add(P, Q), R))).toBe(key(G.add(P, G.add(Q, R))))
          }
        }
      }
    }
  })

  it('doubles a 2-torsion point (y = 0) to O rather than dividing by zero', () => {
    // y² = x³ − x over F₁₃ has full 2-torsion: x = 0, ±1 all give y = 0.
    const G = new CubicGroup(ySquaredCubic(13, [0, -1, 0, 1]))
    const two = G.points().filter((P) => P[2] === 1 && P[1] === 0)
    expect(two).toHaveLength(3)
    for (const P of two) {
      expect(key(G.add(P, P))).toBe(key(G.identity))
      expect(G.order(P)).toBe(2)
    }
  })

  it('reflects the third point on a chord: P + Q = −thirdOn(P, Q)', () => {
    for (const { G } of groups.slice(0, 5)) {
      const pts = G.points()
      for (const P of pts) {
        for (const Q of pts) {
          expect(key(G.neg(G.thirdOn(P, Q)))).toBe(key(G.add(P, Q)))
        }
      }
    }
  })

  it('agrees with repeated addition, for positive, negative and wrapped m', () => {
    for (const { G } of groups.slice(0, 6)) {
      for (const P of G.points()) {
        let acc = G.identity
        for (let m = 0; m < Math.min(G.size, 20); m++) {
          expect(key(G.mul(m, P))).toBe(key(acc))
          acc = G.add(acc, P)
        }
        expect(key(G.mul(-3, P))).toBe(key(G.neg(G.mul(3, P))))
        expect(key(G.mul(G.size + 2, P))).toBe(key(G.mul(2, P)))
      }
    }
  })
})

describe('CubicGroup — structure', () => {
  it('counts |E| = affine + O, inside the Hasse window', () => {
    for (const { p, f, G } of groups) {
      expect(G.size).toBe(ySquaredCubic(p, f).affinePoints().length + 1)
      expect(G.trace).toBe(p + 1 - G.size)
      expect(Math.abs(G.trace)).toBeLessThanOrEqual(2 * Math.sqrt(p))
    }
  })

  it('is ℤ/n₁ × ℤ/n₂ with n₁ | n₂ and n₁n₂ = |E|, generated as claimed', () => {
    for (const { G } of groups) {
      const [n1, n2] = G.structure
      expect(n1 * n2).toBe(G.size)
      expect(n2 % n1).toBe(0)
      expect(G.generators).toHaveLength([n1, n2].filter((n) => n > 1).length)
      const orders = G.generators.map((g) => G.order(g))
      expect(orders).toEqual([n1, n2].filter((n) => n > 1))
    }
  })

  it('gives every point an order dividing the exponent n₂', () => {
    for (const { G } of groups) {
      const [, n2] = G.structure
      for (const P of G.points()) {
        const o = G.order(P)
        expect(n2 % o).toBe(0)
        expect(key(G.mul(o, P))).toBe(key(G.identity))
        if (o > 1) expect(key(G.mul(o - 1, P))).not.toBe(key(G.identity))
      }
    }
  })

  it('enumerates each point exactly once, and indexOf inverts it', () => {
    for (const { p, f, G } of groups) {
      const pts = G.points()
      expect(pts).toHaveLength(G.size)
      expect(new Set(pts.map(key)).size).toBe(G.size)
      expect(new Set(pts.map(key))).toEqual(new Set(ySquaredCubic(p, f).points().map(key)))
      pts.forEach((P, i) => expect(G.indexOf(P)).toBe(i))
      // and nothing else in the plane is indexed: off the curve means no index
      for (const x of G.field.elements()) {
        for (const y of G.field.elements()) {
          const P: ProjectivePoint = [x, y, 1]
          expect(G.indexOf(P) === null).toBe(!G.isOn(P))
        }
      }
    }
  })

  it('indexes i·g₁ + j·g₂ at i·o₂ + j, the CurvePoints layout', () => {
    for (const { G } of groups) {
      const [g1, g2] = G.generators
      const o1 = g1 ? G.order(g1) : 1
      const o2 = g2 ? G.order(g2) : 1
      for (let i = 0; i < o1; i++) {
        for (let j = 0; j < o2; j++) {
          const P = G.add(g1 ? G.mul(i, g1) : G.identity, g2 ? G.mul(j, g2) : G.identity)
          expect(G.indexOf(P)).toBe(i * o2 + j)
        }
      }
    }
  })

  it('carries P, Q and the third point on one chord, for every pair', () => {
    for (const { G } of groups.slice(0, 6)) {
      const F = G.field
      for (const P of G.points()) {
        for (const Q of G.points()) {
          const chord = G.chordOf(P, Q)
          if (!chord) {
            expect(P[2] === 0 && Q[2] === 0).toBe(true) // the only pair with no line is O + O
            continue
          }
          for (const R of [P, Q, G.thirdOn(P, Q)]) {
            if (R[2] === 0) {
              // lines through O = [0:1:0] are exactly the vertical ones
              expect(chord.vertical).toBe(true)
              continue
            }
            if (chord.vertical) expect(R[0]).toBe(chord.x0)
            else expect(R[1]).toBe(F.add(F.mul(chord.slope, R[0]), chord.intercept))
          }
        }
      }
    }
  })

  it('refuses a singular cubic, which has no group law here', () => {
    expect(() => new CubicGroup(ySquaredCubic(11, [0, 0, 0, 1]))).toThrow(/singular/) // cusp y² = x³
    expect(() => new CubicGroup(ySquaredCubic(11, [0, 0, 1, 1]))).toThrow(/singular/) // node y² = x³ + x²
  })
})

describe('the equation and the lattice describe the same group', () => {
  // The two halves of the repo reach E(F_p) independently: here from the literal
  // solutions of y² = x³ + fx + g, and in math/arithmetic from ker(M − I) on the
  // CM lattice. Nothing forces them to agree except the descriptors being right,
  // which makes this the sharpest available check on data/curves.json.
  const withEquation = CURVES.filter((c) => c.data.equation)

  it('has curves to compare', () => {
    expect(withEquation.length).toBeGreaterThan(0)
  })

  for (const c of withEquation) {
    const { equation, p } = c.data
    it(`${c.label} — y² = x³ + ${equation!.f}x + ${equation!.g} over F_${p}`, () => {
      const G = new CubicGroup(ySquaredCubic(Number(p), [Number(equation!.g), Number(equation!.f), 0, 1]))
      const E = pointsOver(c.data, 1)
      expect(G.trace).toBe(Number(c.data.trace))
      expect(G.size).toBe(E.size)
      expect(G.structure).toEqual(E.structure)
    })
  }
})
