import { describe, expect, it } from 'vitest'

import { CURVES, LiveTorus, clampToRegion } from '@/author'
import { Complex } from '@/math/core'
import { inRealizableRegion, solveProfileAt, solveProfileCurve } from '@/math/families'

const TWO_PI = 2 * Math.PI
const curve = (label: string) => CURVES.find((c) => c.label === label) ?? CURVES[0]!

describe('inRealizableRegion', () => {
  it('is the strip 0 < Re ≤ ½ minus the isoperimetric disk', () => {
    expect(inRealizableRegion(new Complex(0.5, 0.5))).toBe(true) // on the disk boundary
    expect(inRealizableRegion(new Complex(0.2, 0.9))).toBe(true)
    expect(inRealizableRegion(new Complex(0.6, 1))).toBe(false) // Re > ½
    expect(inRealizableRegion(new Complex(0.3, 0.1))).toBe(false) // inside the disk
    expect(inRealizableRegion(new Complex(0, 1))).toBe(false) // Re = 0 is zero area
  })
})

describe('solveProfileAt', () => {
  it('realizes the τ′ it was asked for, to machine precision', () => {
    for (const target of [
      new Complex(0.5, 0.5),
      new Complex(0.2, 0.9),
      new Complex(0.1, 1.4),
      new Complex(0.45, 2.0),
      new Complex(0.05, 0.8),
    ]) {
      const solution = solveProfileAt(target, { samples: 256 })
      expect(solution, `no solution at ${target.re}+${target.im}i`).not.toBeNull()
      const got = solution!.candidate.tauPrime
      expect(Math.hypot(got.re - target.re, got.im - target.im)).toBeLessThan(1e-9)
    }
  })

  it('returns a torus whose lattice IS 2π·(1, τ′) — the dragged parallelogram', () => {
    const target = new Complex(0.3, 1.1)
    const { torus } = solveProfileAt(target, { samples: 256 })!
    const [w1, w2] = torus.lattice
    expect(w1.re).toBeCloseTo(TWO_PI, 9)
    expect(w1.im).toBeCloseTo(0, 12)
    expect(w2.re / TWO_PI).toBeCloseTo(target.re, 9)
    expect(w2.im / TWO_PI).toBeCloseTo(target.im, 9)
  })

  it('refuses points where no torus exists', () => {
    expect(solveProfileAt(new Complex(0.3, 0.1))).toBeNull() // inside the disk
    expect(solveProfileAt(new Complex(0.8, 1))).toBeNull() // Re > ½
    expect(solveProfileAt(new Complex(0, 1))).toBeNull() // zero area
  })

  it('agrees with the enumerating solver when handed one of its own representatives', () => {
    const viaEnum = solveProfileCurve(new Complex(0, 1))[0]!
    const direct = solveProfileAt(viaEnum.tauPrime, { samples: 512 })!
    expect(direct.candidate.tauPrime.re).toBeCloseTo(viaEnum.tauPrime.re, 9)
    expect(direct.candidate.tauPrime.im).toBeCloseTo(viaEnum.tauPrime.im, 9)
    expect(direct.torus.area).toBeCloseTo(viaEnum.achieved.A, 6)
    expect(direct.torus.length).toBeCloseTo(viaEnum.achieved.L, 6)
  })
})

describe('solve resolution vs torus resolution', () => {
  const target = new Complex(0.28, 1.15)

  it('returns a lighter torus without changing the solve', () => {
    const heavy = solveProfileAt(target, { samples: 512 })!
    const light = solveProfileAt(target, { samples: 512, torusSamples: 128 })!
    // Same profile curve — only the torus built from it differs.
    expect(light.candidate.n).toBe(heavy.candidate.n)
    expect(light.candidate.stratum).toBe(heavy.candidate.stratum)
    // The geometry agrees to the discretization error — which is RELATIVE, so
    // measure it that way: ~4e-4 of a length of ~14, not an absolute 0.005.
    expect(Math.abs(light.torus.area / heavy.torus.area - 1)).toBeLessThan(2e-3)
    expect(Math.abs(light.torus.length / heavy.torus.length - 1)).toBeLessThan(2e-3)
  })

  it('stops grading the solve by its own discretization', () => {
    // Matched resolutions measure the solve on the grid it optimized, so the
    // residual is self-consistent (~1e-14) and says nothing about true error.
    const matched = solveProfileAt(target, { samples: 128, torusSamples: 128 })!
    expect(matched.candidate.residual).toBeLessThan(1e-9)

    // Measuring on a different grid exposes the real discretization error.
    const honest = solveProfileAt(target, { samples: 512, torusSamples: 128 })!
    expect(honest.candidate.residual).toBeGreaterThan(matched.candidate.residual)
    expect(honest.candidate.residual).toBeLessThan(1e-2) // small — but not 1e-14
  })
})

describe('solveProfileCurve', () => {
  it('returns distinct representatives, fattest first', () => {
    const candidates = solveProfileCurve(new Complex(0.2, 1.3))
    expect(candidates.length).toBeGreaterThan(1)
    // sorted by achieved L ascending — the documented policy
    for (let i = 1; i < candidates.length; i++) {
      expect(candidates[i]!.achieved.L).toBeGreaterThanOrEqual(candidates[i - 1]!.achieved.L)
    }
    // accumulating across bounds must not double-count a representative
    const keys = candidates.map((c) => `${c.tauPrime.re.toFixed(6)},${c.tauPrime.im.toFixed(6)}`)
    expect(new Set(keys).size).toBe(keys.length)
    for (const c of candidates) expect(inRealizableRegion(c.tauPrime)).toBe(true)
  })

  it('honours maxCandidates by taking the fattest, not the nearest', () => {
    const tau = new Complex(0.2, 1.3)
    const all = solveProfileCurve(tau)
    const one = solveProfileCurve(tau, { maxCandidates: 1 })
    expect(one.length).toBe(1)
    // The documented trap: the single candidate is the shortest-L embedding,
    // which is NOT the representative nearest the τ that was asked about.
    expect(one[0]!.achieved.L).toBeCloseTo(all[0]!.achieved.L, 9)
    const nearest = all.reduce((best, c) =>
      Math.hypot(c.tauPrime.re - tau.re, c.tauPrime.im - tau.im) <
      Math.hypot(best.tauPrime.re - tau.re, best.tauPrime.im - tau.im)
        ? c
        : best,
    )
    expect(nearest.tauPrime.im).not.toBeCloseTo(one[0]!.tauPrime.im, 6)
  })
})

describe('clampToRegion', () => {
  it('lands every point in the region, including inside the disk', () => {
    const probes: Complex[] = []
    for (let re = -0.2; re <= 0.8; re += 0.07) {
      for (let im = -0.2; im <= 2.5; im += 0.19) probes.push(new Complex(re, im))
    }
    for (const p of probes) {
      const c = clampToRegion(p, 3)
      expect(inRealizableRegion(c), `${p.re.toFixed(2)}+${p.im.toFixed(2)}i → ${c.re}+${c.im}i`).toBe(true)
    }
  })

  it('leaves points already in the region alone', () => {
    for (const p of [new Complex(0.2, 0.9), new Complex(0.5, 1.5), new Complex(0.1, 1.2)]) {
      const c = clampToRegion(p, 3)
      expect(c.re).toBeCloseTo(p.re, 12)
      expect(c.im).toBeCloseTo(p.im, 12)
    }
  })
})

describe('LiveTorus', () => {
  it('starts on the curve’s own lattice, and knows it', () => {
    const live = new LiveTorus(curve('disc −3 · hexagonal').data, 2)
    expect(inRealizableRegion(live.homeTau)).toBe(true)
    expect(live.isArithmetic).toBe(true)
    expect(live.setTau(live.tau, 'settle')).toBe(true)
    expect(live.current).not.toBeNull()
  })

  it('carries the whole group, at rational coordinates in the dragged lattice', () => {
    const live = new LiveTorus(curve('disc −3 · hexagonal').data, 2)
    live.setTau(live.tau, 'settle')
    const target = new Complex(0.28, 1.35)
    expect(live.setTau(target, 'drag')).toBe(true)

    const state = live.current!
    expect(state.flat.length).toBe(live.E.size)

    // Every point is w1·(x/N) + w2·(y/N) for its exact integer coordinates.
    const [w1, w2] = state.hopf.lattice
    const pts = live.E.points()
    for (let i = 0; i < pts.length; i++) {
      const want = w1.scale(pts[i]!.x / live.E.N).add(w2.scale(pts[i]!.y / live.E.N))
      expect(state.flat[i]!.re).toBeCloseTo(want.re, 12)
      expect(state.flat[i]!.im).toBeCloseTo(want.im, 12)
    }
  })

  it('reports that a dragged lattice is no longer that elliptic curve', () => {
    const live = new LiveTorus(curve('disc −3 · hexagonal').data, 2)
    expect(live.isArithmetic).toBe(true)
    live.setTau(new Complex(0.31, 1.2), 'drag')
    expect(live.isArithmetic).toBe(false)
    live.goHome()
    expect(live.isArithmetic).toBe(true)
  })

  it('keeps the last good torus when a drag leaves the region', () => {
    const live = new LiveTorus(curve('disc −3 · hexagonal').data, 2)
    live.setTau(new Complex(0.25, 1.0), 'settle')
    const before = live.current!
    expect(live.setTau(new Complex(0.25, 0.2), 'drag')).toBe(false) // inside the disk
    expect(live.current).toBe(before) // unchanged, not blanked
    expect(live.tau.im).toBeCloseTo(1.0, 12)
  })

  it('folds from the flat parallelogram to the torus', () => {
    const live = new LiveTorus(curve('disc −3 · hexagonal').data, 2)
    live.setTau(live.tau, 'settle')
    const { fold, hopf } = live.current!
    const [w1, w2] = hopf.lattice

    const at = (a: number, b: number) => w1.scale(a).add(w2.scale(b))
    const edges = (t: number) => {
      const o = fold(at(0, 0), t)
      return {
        e1: fold(at(1, 0), t).sub(o),
        e2: fold(at(0, 1), t).sub(o),
        far: fold(at(1, 1), t).sub(o),
      }
    }

    // fold(z, τ) = DF·u + (τ/2)·D²F(u,u) + …, and DF is CONFORMAL, not an
    // isometry (stereographic projection scales). So the flat limit is the
    // lattice up to similarity — right shape, not right size — and it is only
    // exact in the limit, with error of order τ·|ω| that is ~1% at τ = 10⁻³.
    // The claim worth testing is therefore convergence, not a fixed tolerance:
    // the total similarity defect must vanish LINEARLY in τ.
    const len = (v: { x: number; y: number; z: number }) => Math.hypot(v.x, v.y, v.z)
    const norm1 = Math.hypot(w1.re, w1.im)
    const norm2 = Math.hypot(w2.re, w2.im)
    const flatAngle = Math.acos((w1.re * w2.re + w1.im * w2.im) / (norm1 * norm2))

    const similarityDefect = (t: number) => {
      const { e1, e2, far } = edges(t)
      const parallelogram =
        Math.hypot(far.x - (e1.x + e2.x), far.y - (e1.y + e2.y), far.z - (e1.z + e2.z)) / len(e1)
      const ratio = Math.abs(len(e1) / len(e2) - norm1 / norm2)
      const dot = e1.x * e2.x + e1.y * e2.y + e1.z * e2.z
      const angle = Math.abs(Math.acos(dot / (len(e1) * len(e2))) - flatAngle)
      return parallelogram + ratio + angle
    }

    const coarse = similarityDefect(1e-2)
    const fine = similarityDefect(1e-3)
    expect(fine).toBeLessThan(coarse)
    expect(fine / coarse).toBeCloseTo(0.1, 1)

    // At τ = 1 it is the torus: the lattice corners are all the SAME point of it.
    const corners = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)].map((z) => fold(z, 1))
    for (const c of corners.slice(1)) {
      expect(Math.hypot(c.x - corners[0]!.x, c.y - corners[0]!.y, c.z - corners[0]!.z)).toBeLessThan(1e-6)
    }
  })

  it('changes k without moving τ′', () => {
    const live = new LiveTorus(curve('disc −3 · hexagonal').data, 1)
    live.setTau(new Complex(0.3, 1.2), 'settle')
    const tau = live.tau
    const before = live.E.size
    live.setK(2)
    expect(live.E.size).toBeGreaterThan(before)
    expect(live.current!.flat.length).toBe(live.E.size)
    expect(live.tau.re).toBeCloseTo(tau.re, 12)
    expect(live.tau.im).toBeCloseTo(tau.im, 12)
  })
})
