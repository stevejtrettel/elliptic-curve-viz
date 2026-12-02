import { describe, expect, it } from 'vitest'

import { CURVES, additionParallelogram, buildTorusScene, coverLattice, shortestLift, wrapChord } from '@/author'
import { CubicGroup, ySquaredCubic } from '@/math/finite-field'
import { solveProfileCurve } from '@/math/families'
import { Complex } from '@/math/core'
import { tauOf } from '@/math/arithmetic'

const SQUARE: [Complex, Complex] = [new Complex(1, 0), new Complex(0, 1)]
const SKEW: [Complex, Complex] = [new Complex(1, 0), new Complex(0.9, 0.3)]

describe('shortestLift', () => {
  it('leaves a point that is already shortest alone', () => {
    const z = new Complex(0.25, -0.1)
    const lifted = shortestLift(z, SQUARE)
    expect(lifted.re).toBeCloseTo(z.re, 12)
    expect(lifted.im).toBeCloseTo(z.im, 12)
  })

  it('is constant on a lattice class', () => {
    // NOT "returns what it was given": on a skew basis the shortest
    // representative of (0.2, 0.3) is (0.3, 0), reached by −ω₂ + ω₁. What must
    // hold is that every member of the class comes back to the same answer.
    for (const lattice of [SQUARE, SKEW]) {
      const [w1, w2] = lattice
      const z = new Complex(0.2, 0.3)
      const base = shortestLift(z, lattice)
      for (const [m, n] of [
        [3, 0],
        [0, -2],
        [5, 7],
        [-4, 9],
      ]) {
        const back = shortestLift(z.add(w1.scale(m!)).add(w2.scale(n!)), lattice)
        expect(back.re).toBeCloseTo(base.re, 9)
        expect(back.im).toBeCloseTo(base.im, 9)
      }
    }
  })

  it('really is the shortest, even on a skew basis where rounding is not', () => {
    // Rounding lattice coordinates lands in the centred cell, which for a skew
    // basis need not hold the nearest point — this is why the nine neighbours
    // are compared.
    const [w1, w2] = SKEW
    for (let i = 0; i < 40; i++) {
      const z = new Complex(-2 + i * 0.11, 1.3 - i * 0.07)
      const best = shortestLift(z, SKEW)
      const length = Math.hypot(best.re, best.im)
      for (let m = -3; m <= 3; m++) {
        for (let n = -3; n <= 3; n++) {
          const other = z.add(w1.scale(m)).add(w2.scale(n))
          expect(length).toBeLessThanOrEqual(Math.hypot(other.re, other.im) + 1e-9)
        }
      }
    }
  })
})

describe('additionParallelogram', () => {
  it('closes: both routes from O reach the same far vertex', () => {
    const [zP, zQ] = [new Complex(0.4, 0.1), new Complex(-0.2, 0.5)]
    const [toP, toQ, qToSum, pToSum] = additionParallelogram(zP, zQ)
    expect(toP![1].re).toBeCloseTo(zP.re, 12)
    expect(toQ![1].re).toBeCloseTo(zQ.re, 12)
    // the far vertex is reached from P and from Q alike
    expect(pToSum![1].re).toBeCloseTo(qToSum![1].re, 12)
    expect(pToSum![1].im).toBeCloseTo(qToSum![1].im, 12)
    expect(pToSum![1].re).toBeCloseTo(zP.re + zQ.re, 12)
  })

  it('has opposite edges equal as vectors — it is a parallelogram', () => {
    const [zP, zQ] = [new Complex(0.4, 0.1), new Complex(-0.2, 0.5)]
    const edges = additionParallelogram(zP, zQ)
    const vector = (i: number) => edges[i]![1].sub(edges[i]![0])
    // O → P is the translate of Q → sum (edges 0 and 2), and O → Q of P → sum.
    for (const [a, b] of [
      [0, 2],
      [1, 3],
    ]) {
      expect(vector(a!).re).toBeCloseTo(vector(b!).re, 12)
      expect(vector(a!).im).toBeCloseTo(vector(b!).im, 12)
    }
  })
})

describe('wrapChord', () => {
  const CURVE = new CubicGroup(ySquaredCubic(13, [1, 1, 0, 1]))

  it('stays inside the cell, however steep the line', () => {
    for (const P of CURVE.points()) {
      for (const Q of CURVE.points()) {
        const chord = CURVE.chordOf(P, Q)
        if (!chord) continue
        for (const [a, b] of wrapChord(chord, 13)) {
          for (const [, y] of [a, b]) expect(Math.abs(y)).toBeLessThanOrEqual(13 / 2 + 1e-9)
        }
      }
    }
  })

  it('passes through every F_p point of the line it draws', () => {
    // The drawn polyline must agree with the arithmetic at every integer x:
    // this is what makes "follow the line and it hits the third point" true.
    const p = 13
    const F = CURVE.field
    for (const P of CURVE.points()) {
      for (const Q of CURVE.points()) {
        const chord = CURVE.chordOf(P, Q)
        if (!chord || chord.vertical) continue
        const pieces = wrapChord(chord, p)
        for (const x of F.elements()) {
          const expected = F.add(F.mul(chord.slope, x), chord.intercept)
          const piece = pieces.find(([a, b]) => x >= a[0] - 1e-9 && x <= b[0] + 1e-9)
          expect(piece).toBeDefined()
          const [a, b] = piece!
          const t = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0])
          const y = a[1] + t * (b[1] - a[1])
          expect(F.mod(Math.round(y))).toBe(expected)
        }
      }
    }
  })

  it('cuts the cell into pieces that meet end to end, covering it exactly', () => {
    for (const slope of [0, 1, 2, 5, -3]) {
      const pieces = wrapChord({ vertical: false, slope, intercept: 1 }, 13)
      expect(pieces[0]![0][0]).toBeCloseTo(-6.5, 12)
      expect(pieces.at(-1)![1][0]).toBeCloseTo(6.5, 12)
      for (let i = 1; i < pieces.length; i++) {
        expect(pieces[i]![0][0]).toBeCloseTo(pieces[i - 1]![1][0], 12) // no gap, no overlap
      }
    }
  })

  it('cuts more often the steeper the line', () => {
    // the visible signature of wrapping — and a flat or vertical line never wraps
    const count = (slope: number) => wrapChord({ vertical: false, slope, intercept: 1 }, 13).length
    expect(count(0)).toBe(1)
    expect(count(5)).toBeGreaterThan(count(1))
    expect(wrapChord({ vertical: true, x0: 2 }, 13)).toHaveLength(1)
  })
})

describe('coverLattice', () => {
  it('repeats the group once per fundamental domain', () => {
    const flat = [new Complex(0, 0), new Complex(0.5, 0), new Complex(0, 0.5)]
    const cover = coverLattice(flat, SQUARE, [2, 1])
    expect(cover).toHaveLength(flat.length * 5 * 3)
    // every copy differs from its original by a lattice vector
    for (const { z, index } of cover) {
      const d = z.sub(flat[index]!)
      expect(d.re).toBeCloseTo(Math.round(d.re), 12)
      expect(d.im).toBeCloseTo(Math.round(d.im), 12)
    }
  })
})

describe('the far vertex is where the sum is drawn', () => {
  // The whole claim of the picture: walk the parallelogram in the universal
  // cover and you land, mod Λ, exactly on the point the torus already draws for
  // P + Q. Nothing enforces this but the mathematics being right.
  it('lands on E.add(P, Q) for every pair, on a real curve', () => {
    const curve = CURVES.find((c) => c.label.includes('disc −11'))!
    const candidate = solveProfileCurve(tauOf(curve.data.form))[0]!
    const scene = buildTorusScene(curve.data, 2, candidate)
    const { E, flat, hopf } = scene
    const points = E.points()

    for (let i = 0; i < points.length; i++) {
      for (let j = 0; j < points.length; j++) {
        const zP = shortestLift(flat[i]!, hopf.lattice)
        const zQ = shortestLift(flat[j]!, hopf.lattice)
        const farVertex = additionParallelogram(zP, zQ)[2]![1]

        const sum = E.add(points[i]!, points[j]!)
        const drawn = flat[points.findIndex((P) => P.x === sum.x && P.y === sum.y)]!
        // congruent mod Λ: the difference reduces to zero
        const difference = shortestLift(farVertex.sub(drawn), hopf.lattice)
        expect(Math.hypot(difference.re, difference.im)).toBeLessThan(1e-9)
      }
    }
  })
})
