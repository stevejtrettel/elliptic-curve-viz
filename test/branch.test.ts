import { describe, expect, it } from 'vitest'

import { Mat2Z } from '@/math/arithmetic'
import { Complex } from '@/math/core'
import { inRealizableRegion, solveProfileAt } from '@/math/families'
import { Branch, normalizeRepresentative, inFundamentalDomain, inverseSL2, mobius } from '@/math/lattice'

const RHO = new Complex(0.5, Math.sqrt(3) / 2)

describe('Pinkall’s realizable region and moduli space', () => {
  it('contains the whole standard fundamental domain', () => {
    // The claim that makes moduli space unconstrained: F ⊂ R.
    let sampled = 0
    for (let re = -0.5; re <= 0.5; re += 0.01) {
      for (let im = 0.5; im <= 6; im += 0.05) {
        const tau = new Complex(re, im)
        if (!inFundamentalDomain(tau)) continue
        sampled++
        // Re τ ≤ 0 is the mirror image (the conjugate lattice); test |Re|.
        const folded = new Complex(Math.abs(tau.re), tau.im)
        if (folded.re < 1e-6) continue // Re = 0 is realized on the boundary arc
        expect(inRealizableRegion(folded), `${folded.re},${folded.im} not realizable`).toBe(true)
      }
    }
    expect(sampled).toBeGreaterThan(1000)
  })

  it('clears the forbidden disk by a wide margin at F’s worst corner', () => {
    // ρ is where F comes closest to |τ − ½| < ½; it is not close.
    expect(Math.hypot(RHO.re - 0.5, RHO.im)).toBeCloseTo(0.866, 3)
    expect(Math.hypot(RHO.re - 0.5, RHO.im)).toBeGreaterThan(0.5)
  })

  it('excludes zero area, which is why rectangular lattices need another representative', () => {
    expect(inRealizableRegion(new Complex(0, 1))).toBe(false)
    expect(inRealizableRegion(new Complex(0, 3))).toBe(false)
  })
})

describe('solver coverage of the realizable region', () => {
  it('realizes the tall thin corner, which needs many lobes', () => {
    // A long curve enclosing little area: first realized at n = 13, so a lobe
    // cap of 8 left this mathematically-realizable point unreachable.
    const tall = new Complex(0.1, 2.2)
    expect(inRealizableRegion(tall)).toBe(true)
    expect(solveProfileAt(tall, { samples: 256 })).not.toBeNull()
    expect(solveProfileAt(tall, { samples: 256, n: 8 })).toBeNull() // not at 8 lobes
  })

  it('solves nearly all of the region it declares realizable', () => {
    let inR = 0
    let solved = 0
    for (let re = 0.05; re <= 0.5; re += 0.05) {
      for (let im = 0.3; im <= 2.5; im += 0.15) {
        const p = new Complex(re, im)
        if (!inRealizableRegion(p)) continue
        inR++
        if (solveProfileAt(p, { samples: 128 })) solved++
      }
    }
    // A region the solver cannot reach is a dead zone in every drag UI built on
    // it, so the gap between "realizable" and "solvable" is worth pinning down.
    expect(solved / inR).toBeGreaterThan(0.97)
  })
})

describe('inverseSL2', () => {
  it('inverts, and inverts the Möbius action with it', () => {
    for (const g of [new Mat2Z(1n, -3n, 0n, 1n), new Mat2Z(0n, -1n, 1n, 0n), new Mat2Z(2n, 3n, 1n, 2n)]) {
      expect(inverseSL2(g).mul(g).equals(Mat2Z.ID)).toBe(true)
      const z = new Complex(0.3, 1.7)
      const back = mobius(inverseSL2(g), mobius(g, z))
      expect(back.re).toBeCloseTo(z.re, 9)
      expect(back.im).toBeCloseTo(z.im, 9)
    }
  })
})

describe('Branch', () => {
  it('plots in F while holding the representative it was given', () => {
    for (const rep of [new Complex(0.5, 0.5), new Complex(0.2, 0.9), new Complex(0.1, 1.4)]) {
      const branch = new Branch(rep)
      expect(inFundamentalDomain(branch.reduced)).toBe(true)
      // g really is the element relating the two.
      const mapped = mobius(branch.g, rep)
      expect(mapped.re).toBeCloseTo(branch.reduced.re, 9)
      expect(mapped.im).toBeCloseTo(branch.reduced.im, 9)
      // and the branch maps its own plotted point back to itself
      const round = branch.representativeFor(branch.reduced)
      expect(round.re).toBeCloseTo(rep.re, 9)
      expect(round.im).toBeCloseTo(rep.im, 9)
    }
  })

  it('has no wall on the identity branch, because F ⊂ R', () => {
    // A representative already in F reduces with g = I, so every point of F is
    // reachable and slideTo never stops short.
    const branch = new Branch(new Complex(0.2, 1.6))
    expect(branch.g.equals(Mat2Z.ID)).toBe(true)
    const to = new Complex(-0.4, 1.1)
    const allowed = (p: Complex) => inRealizableRegion(normalizeRepresentative(branch.representativeFor(p)))
    const landed = branch.slideTo(branch.reduced, to, allowed)
    expect(landed.re).toBeCloseTo(to.re, 9)
    expect(landed.im).toBeCloseTo(to.im, 9)
  })

  it('stops AT the wall on a branch that has one, and never jumps past it', () => {
    // τ′ = 0.3 + 0.7i lies in R but outside F, so its branch is non-trivial and
    // covers only part of F.
    const branch = new Branch(new Complex(0.3, 0.7))
    expect(branch.g.equals(Mat2Z.ID)).toBe(false)

    const allowed = (p: Complex) => inRealizableRegion(branch.representativeFor(p))
    const from = branch.reduced
    const far = new Complex(-0.5, 1.0)
    const landed = branch.slideTo(from, far, allowed)

    // It slid partway — roughly half — and then stopped.
    const moved = Math.hypot(landed.re - from.re, landed.im - from.im)
    const full = Math.hypot(far.re - from.re, far.im - from.im)
    expect(moved / full).toBeGreaterThan(0.05)
    expect(moved / full).toBeLessThan(0.95)

    // Where it stopped is still realizable — it stopped ON the wall...
    expect(allowed(landed)).toBe(true)
    // ...and one nudge further along the same direction is not.
    const past = new Complex(landed.re + (far.re - from.re) * 1e-3, landed.im + (far.im - from.im) * 1e-3)
    expect(allowed(past)).toBe(false)

    // The wall has a meaning. Here the representative slides down onto the
    // isoperimetric circle |τ′ − ½| = ½ — equality in L² ≥ A(4π − A), where the
    // profile curve has degenerated to a latitude circle. No curve on S² has an
    // (A, L) past it, which is exactly why the drag can go no further.
    const wall = branch.representativeFor(landed)
    expect(Math.hypot(wall.re - 0.5, wall.im)).toBeCloseTo(0.5, 3)
  })

  it('can be dragged into the interior of F from the hexagonal seed', () => {
    // The demo seeds at ρ = ½ + i√3/2, which canonicalizes to Re = −½. Testing
    // the representative WITHOUT folding declares every inward step illegal —
    // Re τ′ immediately exceeds ½ — and the point cannot be moved at all.
    const branch = new Branch(RHO)
    const unfolded = (p: Complex) =>
      inFundamentalDomain(p) && inRealizableRegion(branch.representativeFor(p))
    const folded = (p: Complex) =>
      inFundamentalDomain(p) && inRealizableRegion(normalizeRepresentative(branch.representativeFor(p)))

    const from = branch.reduced
    const inward = new Complex(-0.2, 1.5) // well inside F
    expect(branch.slideTo(from, inward, unfolded).im).toBeCloseTo(from.im, 6) // stuck
    const landed = branch.slideTo(from, inward, folded)
    expect(landed.re).toBeCloseTo(inward.re, 6)
    expect(landed.im).toBeCloseTo(inward.im, 6)
  })

  it('never leaves the fundamental domain it is plotted in', () => {
    const branch = new Branch(new Complex(0.2, 1.6))
    const reachable = (p: Complex) =>
      inFundamentalDomain(p) && inRealizableRegion(normalizeRepresentative(branch.representativeFor(p)))
    // Aim well outside F, in several directions; every landing stays inside.
    for (const to of [new Complex(2, 1.6), new Complex(0, 0.2), new Complex(-2, 1.2), new Complex(0.9, 0.9)]) {
      const landed = branch.slideTo(branch.reduced, to, reachable)
      expect(inFundamentalDomain(landed), `${landed.re},${landed.im} escaped F`).toBe(true)
    }
  })

  it('refuses to move at all when the very first step is blocked', () => {
    const branch = new Branch(new Complex(0.5, 0.5))
    const from = branch.reduced
    const landed = branch.slideTo(from, new Complex(0.5, 2.4), () => false)
    expect(landed.re).toBeCloseTo(from.re, 12)
    expect(landed.im).toBeCloseTo(from.im, 12)
  })
})
