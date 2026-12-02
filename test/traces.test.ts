import { describe, expect, it } from 'vitest'

import type { Polynomial } from '@/math/core'
import {
  CM_SUPERSINGULAR_DENSITY,
  cmDensity,
  countPointsOverFp,
  normalizedTrace,
  primesUpTo,
  satoTateDensity,
  traceOverFp,
  ySquaredCubic,
} from '@/math/finite-field'

/**
 * The conductor-11 curve, y² − y = x³ − x² − 10x − 20 — the one the gallery's
 * "one curve" section follows across characteristics. Completing the square and
 * multiplying by 4 puts it in the form this module reads:
 *   4y² − 4y = 4x³ − 4x² − 40x − 80  ⇒  (2y − 1)² = 4x³ − 4x² − 40x − 79.
 * A non-monic cubic, which is exactly why the leading coefficient is carried.
 */
const CONDUCTOR_11: Polynomial = [-79, -40, -4, 4]

/** y² = x³ + 1 — CM by ℚ(√−3); supersingular exactly at the primes p ≡ 2 mod 3. */
const CM_DISC_3: Polynomial = [1, 0, 0, 1]

describe('countPointsOverFp', () => {
  it('agrees with the point list it refuses to build', () => {
    const curves: Polynomial[] = [CONDUCTOR_11, CM_DISC_3, [1, 1, 0, 1], [5, 0, 2, 3], [0, -1, 0, 1]]
    for (const f of curves) {
      for (const p of primesUpTo(300)) {
        const counted = countPointsOverFp(p, f)
        let listed: number | null = null
        try {
          const curve = ySquaredCubic(p, f)
          listed = curve.singular ? null : curve.points().length
        } catch {
          listed = null // p = 2, or the reduction is not a cubic
        }
        expect(counted).toBe(listed)
      }
    }
  })

  it('returns null where the reduction is not an elliptic curve', () => {
    expect(countPointsOverFp(2, CONDUCTOR_11)).toBeNull() // squaring is a bijection
    expect(countPointsOverFp(9, CONDUCTOR_11)).toBeNull() // not prime
    expect(countPointsOverFp(11, CONDUCTOR_11)).toBeNull() // bad reduction: conductor 11
    expect(countPointsOverFp(5, [1, 0, 0, 5])).toBeNull() // leading coefficient dies
    expect(countPointsOverFp(7, [0, 0, 0, 0, 1])).toBeNull() // quartic
    expect(countPointsOverFp(7, [0, 0, 0, 1])).toBeNull() // y² = x³, a cusp
  })

  it('reproduces the conductor-11 curve, including the gallery p-series', () => {
    // a₂ … a₁₃ are the classical values for this curve; a₂₃, a₁₀₁, a₁₀₇ are the
    // traces the gallery's p23 / p101 / p107 pieces are built from, and their
    // discriminants a² − 4p are the −91, −104 those blurbs quote.
    const expected: [p: number, a: number | null][] = [
      [2, null],
      [3, -1],
      [5, 1],
      [7, -2],
      [11, null], // bad reduction — the conductor
      [13, 4],
      [23, -1],
      [101, 2],
      [107, 18],
    ]
    for (const [p, a] of expected) expect(traceOverFp(p, CONDUCTOR_11)).toBe(a)
    expect(23 * 4 - 1).toBe(91) // a² − 4p = −91 at p = 23
    expect(4 * 107 - 18 * 18).toBe(104) // and −104 at p = 107
  })

  it('stays inside the Hasse window over a long sweep', () => {
    for (const f of [CONDUCTOR_11, CM_DISC_3]) {
      for (const p of primesUpTo(3000)) {
        const a = traceOverFp(p, f)
        if (a === null) continue
        expect(Math.abs(a)).toBeLessThanOrEqual(2 * Math.sqrt(p))
        expect(Math.abs(normalizedTrace(a, p))).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('primesUpTo', () => {
  it('counts π(x) correctly', () => {
    expect(primesUpTo(1)).toEqual([])
    expect(primesUpTo(10)).toEqual([2, 3, 5, 7])
    expect(primesUpTo(100)).toHaveLength(25)
    expect(primesUpTo(10000)).toHaveLength(1229)
    expect(primesUpTo(20000)).toHaveLength(2262)
  })
})

describe('the two limit laws', () => {
  const integrate = (density: (x: number) => number, from = -1, to = 1, steps = 200000): number => {
    let sum = 0
    const h = (to - from) / steps
    for (let i = 0; i < steps; i++) sum += density(from + (i + 0.5) * h) * h
    return sum
  }

  it('Sato–Tate is a probability density that vanishes at the edges', () => {
    expect(integrate(satoTateDensity)).toBeCloseTo(1, 3)
    expect(satoTateDensity(0)).toBeCloseTo(2 / Math.PI, 12)
    expect(satoTateDensity(1)).toBe(0)
    expect(satoTateDensity(-1)).toBe(0)
    expect(satoTateDensity(1.5)).toBe(0)
  })

  it('the CM density carries only half the mass — the rest is the atom at 0', () => {
    // The missing ½ is ½·δ₀, the supersingular primes; no density holds it.
    expect(integrate(cmDensity)).toBeCloseTo(1 - CM_SUPERSINGULAR_DENSITY, 2)
    expect(cmDensity(1)).toBe(Infinity)
    // and it diverges at the edges exactly where Sato–Tate vanishes
    expect(cmDensity(0.999)).toBeGreaterThan(satoTateDensity(0.999))
    expect(cmDensity(0)).toBeLessThan(satoTateDensity(0))
  })
})

describe('the phenomenon the demo is about', () => {
  const supersingularFraction = (f: Polynomial, maxPrime: number): number => {
    let good = 0
    let zero = 0
    for (const p of primesUpTo(maxPrime)) {
      const a = traceOverFp(p, f)
      if (a === null) continue
      good++
      if (a === 0) zero++
    }
    return zero / good
  }

  it('finds a_p = 0 at half the primes of a CM curve', () => {
    // Deuring: for CM by an order in K, the primes inert in K are exactly the
    // supersingular ones, and they have density ½.
    expect(supersingularFraction(CM_DISC_3, 5000)).toBeCloseTo(CM_SUPERSINGULAR_DENSITY, 1)
  })

  it('and almost never for a curve without CM', () => {
    // Elkies: infinitely many supersingular primes, but density 0 — a handful
    // below 5000, nothing like a half.
    expect(supersingularFraction(CONDUCTOR_11, 5000)).toBeLessThan(0.02)
  })
})
