import { describe, expect, it } from 'vitest'

import { histogram } from '@/author/plot-pad'
import { normalizedTrace, primesUpTo, satoTateDensity, traceOverFp } from '@/math/finite-field'

const RANGE: [number, number] = [-1, 1]

describe('histogram', () => {
  it('counts every sample exactly once', () => {
    const values = [-0.9, -0.1, 0, 0.1, 0.35, 0.9]
    const counts = histogram(values, values.length, RANGE, 8)
    expect([...counts].reduce((a, b) => a + b, 0)).toBe(values.length)
  })

  it('closes the top of the range into the last bin', () => {
    // a_p/2√p reaches ±1 exactly at the Hasse extremes, so this is not a corner
    // case the samples avoid.
    const counts = histogram([1, -1], 2, RANGE, 4)
    expect(counts[0]).toBe(1)
    expect(counts[3]).toBe(1)
  })

  it('clamps samples from outside the range into the end bins', () => {
    const counts = histogram([-5, 5], 2, RANGE, 4)
    expect([counts[0], counts[3]]).toEqual([1, 1])
  })

  it('honours the live count, ignoring the tail of a partly filled buffer', () => {
    const buffer = new Float64Array(10)
    buffer[0] = 0.5
    buffer[1] = 0.5
    const counts = histogram(buffer, 2, RANGE, 4)
    expect([...counts].reduce((a, b) => a + b, 0)).toBe(2)
    expect(counts[3]).toBe(2) // and the unwritten zeros did not land in bin 2
  })

  it('reuses a buffer of the right size and replaces one of the wrong size', () => {
    const buffer = new Float64Array(4)
    buffer.fill(99)
    expect(histogram([0.5], 1, RANGE, 4, buffer)).toBe(buffer)
    expect([...buffer]).toEqual([0, 0, 0, 1]) // cleared, not accumulated onto
    expect(histogram([0.5], 1, RANGE, 8, buffer)).not.toBe(buffer)
  })

  it('puts every bin in a uniform sample at the same height', () => {
    const values = Array.from({ length: 1000 }, (_, i) => -1 + (2 * (i + 0.5)) / 1000)
    const counts = histogram(values, values.length, RANGE, 10)
    for (const c of counts) expect(c).toBe(100)
  })
})

describe('the histogram of real traces approaches Sato–Tate', () => {
  it('follows the semicircle for a curve without CM', () => {
    // Conductor 11 — the gallery's own curve. 668 primes is few for a limit
    // theorem, so the bound is the SAMPLING one: each bin holds n·pᵢ counts with
    // multinomial standard deviation √(n·pᵢ(1−pᵢ)), and the test allows 4 of them.
    // Nothing here is random — the primes and their traces are fixed — so this
    // cannot flake; it is a shape check with the noise floor accounted for.
    // (Observed worst case at this sweep: 1.8σ, in the bin left of centre.)
    const f = [-79, -40, -4, 4]
    const values: number[] = []
    for (const p of primesUpTo(5000)) {
      const a = traceOverFp(p, f)
      if (a !== null) values.push(normalizedTrace(a, p))
    }
    const bins = 10
    const width = 2 / bins
    const n = values.length
    const counts = histogram(values, n, RANGE, bins)
    for (let i = 0; i < bins; i++) {
      const predicted = satoTateDensity(-1 + (i + 0.5) * width)
      const probability = predicted * width
      const sigma = Math.sqrt(n * probability * (1 - probability)) / (n * width)
      expect(Math.abs(counts[i]! / (n * width) - predicted)).toBeLessThan(4 * sigma)
    }
  })

  it('piles half a CM curve into the bin holding zero', () => {
    // y² = x³ + 1 has CM by ℚ(√−3): the inert primes are supersingular, a_p = 0
    // exactly, and they are half of all primes — the atom the pad has to clip.
    const values: number[] = []
    for (const p of primesUpTo(5000)) {
      const a = traceOverFp(p, [1, 0, 0, 1])
      if (a !== null) values.push(normalizedTrace(a, p))
    }
    const bins = 40
    const counts = histogram(values, values.length, RANGE, bins)
    const zeroBin = counts[bins / 2]! // [0, 0.05) — the bin whose floor is 0
    expect(zeroBin / values.length).toBeGreaterThan(0.45)
    // and that bin's density towers over the tallest predicted one
    const density = zeroBin / (values.length * (2 / bins))
    expect(density).toBeGreaterThan(5 * satoTateDensity(0))
  })
})
