import { describe, expect, it } from 'vitest'

import { parseCurveEquation } from '@/math/core'
import { FiniteField, isPrime, weierstrass, ySquaredCubic } from '@/math/finite-field'

const key = (pt: number[]) => pt.join(',')

describe('isPrime', () => {
  it('agrees with the small primes', () => {
    const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 1009, 1021]
    for (const p of primes) expect(isPrime(p)).toBe(true)
    for (const n of [0, 1, 4, 9, 15, 21, 25, 1000, 1023, -7, 2.5]) expect(isPrime(n)).toBe(false)
  })
})

describe('ySquaredCubic', () => {
  it('finds the same points as the O(p²) generic solver', () => {
    for (const p of [3, 5, 7, 11, 13, 17, 23]) {
      const coefficients: [number, number][] = [
        [1, 1],
        [0, 1],
        [1, 0],
        [2, 3],
      ]
      for (const [a, b] of coefficients) {
        const generic = weierstrass(p, a, b).points()
        const fast = ySquaredCubic(p, [b, a, 0, 1]).points()
        expect(new Set(fast.map(key))).toEqual(new Set(generic.map(key)))
      }
    }
  })

  it('has exactly one point at infinity, [0:1:0]', () => {
    for (const p of [3, 5, 11, 101]) {
      const infinity = ySquaredCubic(p, [1, 1, 0, 1]).points().filter((pt) => pt[2] === 0)
      expect(infinity).toEqual([[0, 1, 0]])
    }
  })

  it('counts points inside the Hasse window', () => {
    for (const p of [5, 7, 11, 13, 17, 19, 23, 29, 101]) {
      const curve = ySquaredCubic(p, [1, 1, 0, 1])
      if (curve.singular) continue
      const n = curve.points().length
      expect(Math.abs(n - (p + 1))).toBeLessThanOrEqual(2 * Math.sqrt(p))
    }
  })

  it('agrees with the textbook count for y² = x³ + x + 1 over F_5', () => {
    const curve = ySquaredCubic(5, parseCurveEquation('y² = x³ + x + 1'))
    expect(curve.affinePoints().length).toBe(8)
    expect(curve.points().length).toBe(9)
    expect(curve.singular).toBe(false)
  })

  it('solves any cubic, not only the depressed x³ + ax + b', () => {
    // Every solution really satisfies the equation, and none is missed.
    const f = parseCurveEquation('y² = 2x³ + x² - x + 3')
    for (const p of [5, 7, 11, 13]) {
      const F = new FiniteField(p)
      const found = new Set(ySquaredCubic(p, f).affinePoints().map(key))
      const brute = new Set<string>()
      for (const x of F.elements()) {
        for (const y of F.elements()) {
          const rhs = F.add(F.add(F.mul(2, F.mul(x, F.mul(x, x))), F.mul(x, x)), F.add(F.mod(-x), 3))
          if (F.mul(y, y) === rhs) brute.add(key([x, y]))
        }
      }
      expect(found).toEqual(brute)
    }
  })

  it('flags singular cubics instead of rejecting them', () => {
    // y² = x³ has a cusp at the origin; y² = x²(x+1) has a node.
    const cusp = ySquaredCubic(7, [0, 0, 0, 1])
    expect(cusp.singular).toBe(true)
    expect(cusp.discriminant).toBe(0)
    expect(cusp.points().length).toBeGreaterThan(0)

    const node = ySquaredCubic(7, [0, 0, 1, 1])
    expect(node.singular).toBe(true)

    // Over F_3, y² = x³ + ax + b is smooth exactly when a ≢ 0 (Δ = −4a³).
    expect(ySquaredCubic(3, [1, 1, 0, 1]).singular).toBe(false)
    expect(ySquaredCubic(3, [1, 0, 0, 1]).singular).toBe(true)
  })

  it('rejects what is not an elliptic curve in this form', () => {
    expect(() => ySquaredCubic(2, [1, 1, 0, 1])).toThrow(/F₂/)
    expect(() => ySquaredCubic(9, [1, 1, 0, 1])).toThrow(/not prime/)
    expect(() => ySquaredCubic(5, [1, 1, 1])).toThrow(/not a cubic/)
    expect(() => ySquaredCubic(5, [1, 0, 0, 0, 1])).toThrow(/only cubics/)
    // Cubic over ℤ, but the leading coefficient dies mod 5.
    expect(() => ySquaredCubic(5, [1, 1, 0, 5])).toThrow(/leading coefficient/)
  })

  it('reduces coefficients mod p before solving', () => {
    const plain = ySquaredCubic(7, [1, 1, 0, 1]).points().map(key)
    const shifted = ySquaredCubic(7, [8, -6, 7, 15]).points().map(key)
    expect(new Set(shifted)).toEqual(new Set(plain))
  })
})
