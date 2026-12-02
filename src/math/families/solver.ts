/**
 * The τ solver (DESIGN.md §5.4): given τ in the upper half-plane, produce
 * profile curves on S² whose Hopf tori realize the lattice class of τ —
 * replacing every hand-derived tau.js with enumeration + three solve strata.
 *
 * Realizable region for τ′ = (A + iL)/(4π): 0 < Re τ′ ≤ ½ (A ∈ (0, 2π]) and
 * |τ′ − ½| ≥ ½ (spherical isoperimetric inequality L² ≥ A(4π − A)).
 *
 * Enumeration, not selection: each SL₂(ℤ) representative in the region is a
 * genuinely different embedding; candidates are returned sorted by achieved L
 * (shortest first — the fattest torus).
 */
import { Complex, egcd } from '@/math/core'

import { Mat2Z } from '@/math/arithmetic'

import { HopfTorus, LatitudeCircle, type ProfileCurve, WavyCircle } from '@/math/hopf'

import { Lattice, mobius } from '@/math/lattice'

const TWO_PI = 2 * Math.PI
const REGION_TOL = 1e-9

export type Stratum = 'boundary' | 'wall' | 'interior'

export interface Candidate {
  curve: ProfileCurve
  /** Exact bookkeeping: g·τ = τ′ (before reflection); flip mirrors the curve. */
  rep: { g: Mat2Z; flip: boolean }
  /** Lobe count used (smallest that converged, unless pinned). */
  n: number
  stratum: Stratum
  /** What the sampled curve ACTUALLY integrates to — matchLattices consumes these. */
  achieved: { A: number; L: number }
  /** Relative miss of the target (A, L). */
  residual: number
  /** The representative realized: τ′ = achieved (A + iL)/(4π). */
  tauPrime: Complex
}

export interface SolveOptions {
  /** Pin the lobe count (artistic override). */
  n?: number
  /**
   * θ skew, artistic, default 0. |2n·skew| < 1 keeps θ monotone; larger values
   * (the paper's look is 2n·skew = 1.6) let θ backtrack into loops. No ceiling:
   * whatever you pass is used; an (n, skew) the solve can't realize returns [].
   */
  skew?: number
  /** How many candidates to return (default 6). See solveProfileCurve on ordering. */
  maxCandidates?: number
  /**
   * Resolution of the SOLVE: how finely the area/length integrals are sampled
   * while hitting the target (A, L). Default 512.
   */
  samples?: number
  /**
   * Resolution of the RETURNED TORUS, if it should differ from the solve.
   * Defaults to `samples`.
   *
   * These are separate because they are paid at different times. `samples` is
   * paid once, here — and it is cheap: the Newton solve is a couple of ms even
   * at 512. `torusSamples` fixes the torus's spectral interpolants, so it is
   * paid at construction (~41 ms at 512, ~7 ms at 128) and then again inside
   * EVERY subsequent hopf.rollUp, whose cost is linear in it, for as long as
   * that torus lives. An animation folding a 96² sheet calls rollUp ~9000 times
   * a frame: 512 costs ~70 ms/frame against ~19 ms at 128.
   *
   * ACCURACY, HONESTLY. `achieved` is measured ON the returned torus, so when
   * torusSamples equals samples the solve is graded by the same discretization
   * it optimized, and residual comes back ~1e-14 — self-consistent, not
   * necessarily true. Setting torusSamples BELOW samples grades it on a
   * different grid and exposes the real discretization error: ~1e-3 in τ′ at
   * 128 against 512. The geometry error is the same either way; only the
   * reporting differs. So a light torus is fine for interaction (0.1% of shape
   * is invisible), and matching resolutions is what you want for a final
   * figure — but do not read a matched residual as proof of accuracy.
   */
  torusSamples?: number
}

export interface DirectSolveOptions extends SolveOptions {
  /** Pin the lobe count. Ignored by the enumerating solver's stratum search. */
  n?: number
  /**
   * Choose the lobe count to land the wave amplitude b near this value, instead
   * of taking the fewest lobes that converge.
   *
   * WHY THE DEFAULT IS UGLY. The stratum search returns the FIRST n that
   * works — the fewest lobes — and for a fixed (A, L) fewer lobes must each
   * swing further: at τ′ = 0.3 + 1.2i the family runs from n = 4 with b = 0.881
   * (an amplitude of 50° in φ) down to n = 14 with b = 0.242. The cheapest
   * answer is therefore the most violent-looking curve in the family, every
   * time. Targeting an amplitude instead picks n = 7 at b = 0.490 there, which
   * is the same neighbourhood as hand-tuned profile curves (~0.4–0.55).
   *
   * Ignored when `n` is pinned, or on the region boundary where the curve is a
   * latitude circle and has no amplitude to choose.
   */
  targetAmplitude?: number
  /**
   * Try this lobe count first, and fall back to the normal choice if it does
   * not converge. Unlike `n`, which pins and fails, this is a preference.
   *
   * Every (A, L) has a MINIMUM lobe count below which no curve in the family
   * fits — at Im τ′ = 1.4 nothing under n = 4 exists — so a fixed table of
   * lobes per region has to degrade rather than blank out.
   */
  preferredLobes?: number
}

// ---------------------------------------------------------------------------
// Wavy-family integrals with analytic partials (spectral trapezoid)
// ---------------------------------------------------------------------------

interface WavyIntegrals {
  A: number
  L: number
  dA: [number, number] // ∂/∂φ₀, ∂/∂b
  dL: [number, number]
}

function wavyIntegrals(phi0: number, b: number, n: number, skew: number, m: number): WavyIntegrals {
  let A = 0
  let L = 0
  let dA0 = 0
  let dAb = 0
  let dL0 = 0
  let dLb = 0
  for (let j = 0; j < m; j++) {
    const t = (TWO_PI * j) / m
    const c = Math.cos(n * t)
    const phi = phi0 + b * c
    const dPhi = -b * n * Math.sin(n * t)
    const dTheta = 1 + 2 * n * skew * Math.cos(2 * n * t)
    const sinPhi = Math.sin(phi)
    const cosPhi = Math.cos(phi)
    // A = ∫ (1 − cos φ)·θ′
    A += (1 - cosPhi) * dTheta
    dA0 += sinPhi * dTheta
    dAb += sinPhi * c * dTheta
    // L = ∫ g, g = √(θ′² sin²φ + φ′²)
    const g = Math.sqrt(dTheta * dTheta * sinPhi * sinPhi + dPhi * dPhi)
    L += g
    // ∂g/∂φ₀ = θ′² sinφ cosφ / g;  ∂g/∂b = (θ′² sinφ cosφ·c + φ′·∂φ′/∂b)/g
    const common = dTheta * dTheta * sinPhi * cosPhi
    dL0 += common / g
    dLb += (common * c + dPhi * (-n * Math.sin(n * t))) / g
  }
  const h = TWO_PI / m
  return { A: A * h, L: L * h, dA: [dA0 * h, dAb * h], dL: [dL0 * h, dLb * h] }
}

// ---------------------------------------------------------------------------
// Strata solves
// ---------------------------------------------------------------------------

const PHI_MARGIN = 1e-6

/** Wall Re τ′ = ½: φ₀ = π/2 pinned by symmetry; monotone 1-D solve of b for L. */
function solveWall(targetL: number, n: number, skew: number, m: number): WavyCircle | null {
  const bMax = Math.PI / 2 - PHI_MARGIN
  const at = (b: number) => wavyIntegrals(Math.PI / 2, b, n, skew, m).L
  if (targetL < at(0) - 1e-12) return null
  if (targetL > at(bMax)) return null // this lobe count cannot reach so long a curve
  let lo = 0
  let hi = bMax
  for (let iter = 0; iter < 80; iter++) {
    const mid = (lo + hi) / 2
    if (at(mid) < targetL) lo = mid
    else hi = mid
  }
  const b = (lo + hi) / 2
  return new WavyCircle({ phi0: Math.PI / 2, b, n, skew })
}

/** Interior: damped 2-D Newton on (φ₀, b) with analytic Jacobian. */
function solveInterior(targetA: number, targetL: number, n: number, skew: number, m: number): WavyCircle | null {
  // Seed φ₀ from the latitude circle matching A (its L is the isoperimetric
  // minimum), then warm-start b by a 1-D bisection on L at fixed φ₀ —
  // continuation that puts Newton inside its convergence basin.
  let phi0 = Math.acos(1 - targetA / TWO_PI)
  const inBounds = (p: number, amp: number) =>
    p - Math.abs(amp) > PHI_MARGIN && p + Math.abs(amp) < Math.PI - PHI_MARGIN
  const bCap = Math.min(phi0, Math.PI - phi0) - PHI_MARGIN
  if (wavyIntegrals(phi0, bCap, n, skew, m).L < targetL) return null // this n cannot reach
  let lo = 0
  let hi = bCap
  for (let iter = 0; iter < 40; iter++) {
    const mid = (lo + hi) / 2
    if (wavyIntegrals(phi0, mid, n, skew, m).L < targetL) lo = mid
    else hi = mid
  }
  let b = (lo + hi) / 2
  const scale = Math.abs(targetA) + Math.abs(targetL)
  for (let iter = 0; iter < 60; iter++) {
    const { A, L, dA, dL } = wavyIntegrals(phi0, b, n, skew, m)
    const rA = A - targetA
    const rL = L - targetL
    if ((Math.abs(rA) + Math.abs(rL)) / scale < 1e-14) {
      return new WavyCircle({ phi0, b: Math.abs(b), n, skew })
    }
    const det = dA[0] * dL[1] - dA[1] * dL[0]
    if (Math.abs(det) < 1e-14) return null
    const stepP = (rA * dL[1] - rL * dA[1]) / det
    const stepB = (rL * dA[0] - rA * dL[0]) / det
    // damp until the step stays inside the family bounds
    let damp = 1
    while (damp > 1e-6 && !inBounds(phi0 - damp * stepP, b - damp * stepB)) damp /= 2
    if (damp <= 1e-6) return null
    phi0 -= damp * stepP
    b -= damp * stepB
  }
  return null
}

// ---------------------------------------------------------------------------
// SL₂(ℤ) representative enumeration
// ---------------------------------------------------------------------------

interface Representative {
  tauPrime: Complex
  g: Mat2Z
  flip: boolean
}

/**
 * All τ′ = g·τ in the realizable region with Im τ′ ≥ Im(reduced τ)/bound,
 * i.e. |c·τ₀ + d|² ≤ bound over coprime (c, d); Re is T-shifted into (−½, ½]
 * and negative-Re representatives are reflected (flip = mirrored curve).
 */
function enumerateRepresentatives(tau: Complex, bound: number): Representative[] {
  const { tau: tau0, g: g0 } = new Lattice(tau).reduce()
  const reps: Representative[] = []
  const seen = new Set<string>()
  const cMax = Math.floor(Math.sqrt(bound) / tau0.im)
  for (let c = 0; c <= cMax; c++) {
    const dRadius = Math.sqrt(Math.max(0, bound - c * c * tau0.im * tau0.im))
    const dCenter = -c * tau0.re
    const dLo = Math.ceil(dCenter - dRadius)
    const dHi = Math.floor(dCenter + dRadius)
    for (let d = dLo; d <= dHi; d++) {
      if (c === 0 && d !== 1) continue // (0, ±1) give the same class; keep d = 1
      if (c > 0 && gcdInt(c, Math.abs(d)) !== 1) continue
      // complete to det 1: a·d − b·c = 1
      const { g: gg, x, y } = egcd(BigInt(d), BigInt(-c))
      if (gg !== 1n) continue
      let h = new Mat2Z(x, y, BigInt(c), BigInt(d))
      let t1 = mobius(h, tau0)
      // T-shift Re into (−½, ½]
      const m = Math.ceil(t1.re - 0.5 - REGION_TOL)
      if (m !== 0) {
        h = new Mat2Z(1n, BigInt(-m), 0n, 1n).mul(h)
        t1 = new Complex(t1.re - m, t1.im)
      }
      // reflect negative Re (extended fundamental domain; Re ±½ are T-equivalent)
      let flip = false
      let tp = t1
      if (t1.re < -REGION_TOL) {
        flip = true
        tp = new Complex(-t1.re, t1.im)
      } else if (t1.re < REGION_TOL) {
        continue // Re ≈ 0: rectangular classes appear via their boundary-circle representative
      }
      if (!inRealizableRegion(tp)) continue
      const key = `${tp.re.toFixed(9)},${tp.im.toFixed(9)}`
      if (seen.has(key)) continue
      seen.add(key)
      reps.push({ tauPrime: tp, g: h.mul(g0), flip })
    }
  }
  return reps
}

function gcdInt(a: number, b: number): number {
  while (b !== 0) [a, b] = [b, a % b]
  return a
}

// ---------------------------------------------------------------------------
// The solver
// ---------------------------------------------------------------------------

/** Is τ′ in the realizable region {0 < Re τ′ ≤ ½} ∖ {|τ′ − ½| < ½}? */
export function inRealizableRegion(t: Complex): boolean {
  const dx = t.re - 0.5
  return t.re > REGION_TOL && t.re <= 0.5 + REGION_TOL && dx * dx + t.im * t.im >= 0.25 - REGION_TOL
}

/** A τ′ solved, with the torus that measured it. */
export interface DirectSolution {
  candidate: Candidate
  /** Built at `torusSamples` — handed back so callers need not rebuild it. */
  torus: HopfTorus
}

/**
 * Largest lobe count the stratum search will try.
 *
 * The tall thin corner of the realizable region — small Re τ′, large Im τ′, a
 * long curve enclosing little area — needs a lot of wiggles: τ′ = 0.1 + 2.2i is
 * realized first at n = 13. At the old cap of 8, 28% of a sampled region was
 * mathematically realizable but returned nothing, so a caller dragging through
 * moduli space would hit dead zones with no reason given.
 *
 * Raising it cannot change an existing result: the search returns the FIRST n
 * that converges, so everything solvable at n ≤ 8 still solves at n ≤ 8 and to
 * the same curve. It only costs more where the old code was going to fail.
 */
const N_MAX = 24

/**
 * Solve ONE representative and package it. The single place a Candidate is
 * built, so the direct and enumerating entry points cannot drift apart.
 */
function solveRepresentative(
  tauPrime: Complex,
  rep: { g: Mat2Z; flip: boolean },
  opts: SolveOptions,
): DirectSolution | null {
  const samples = opts.samples ?? 512
  const targetA = 4 * Math.PI * tauPrime.re
  const targetL = 4 * Math.PI * tauPrime.im
  const solved = solveStrata(tauPrime, targetA, targetL, opts.n, opts.skew ?? 0, N_MAX, samples)
  if (!solved) return null

  let torus: HopfTorus
  try {
    torus = new HopfTorus(solved.curve, { samples: opts.torusSamples ?? samples })
  } catch {
    return null // the profile left the chart (φ ∉ (0, π)) — not a usable torus
  }
  const achieved = { A: torus.area, L: torus.length }
  return {
    torus,
    candidate: {
      curve: solved.curve,
      rep,
      n: solved.n,
      stratum: solved.stratum,
      achieved,
      residual: (Math.abs(achieved.A - targetA) + Math.abs(achieved.L - targetL)) / (targetA + targetL),
      tauPrime: new Complex(achieved.A, achieved.L).scale(1 / (4 * Math.PI)),
    },
  }
}

/**
 * Solve for a profile curve realizing τ′ DIRECTLY — no SL₂(ℤ) enumeration.
 *
 * solveProfileCurve answers "which embeddings realize the lattice class of τ?",
 * and to do it it searches representatives. A caller that is DRAGGING the
 * parallelogram already knows the answer: it is holding (ω₁, ω₂) = 2π·(1, τ′),
 * so the representative is the identity and the only question is which profile
 * curve has area 4π·Re τ′ and length 4π·Im τ′. Skipping the search is not an
 * approximation — it is declining to look for something already in hand — and
 * it is the difference between ~100 ms and a few ms per frame.
 *
 * Returns null when τ′ is outside the realizable region or no lobe count in
 * range converges. τ′ ON the region boundary is a latitude circle (closed form).
 */
export function solveProfileAt(tauPrime: Complex, opts: DirectSolveOptions = {}): DirectSolution | null {
  if (!inRealizableRegion(tauPrime)) return null
  const rep = { g: Mat2Z.ID, flip: false }
  if (opts.n === undefined && opts.preferredLobes !== undefined) {
    const wanted = solveRepresentative(tauPrime, rep, { ...opts, n: opts.preferredLobes })
    if (wanted) return wanted
  }
  const n = opts.n ?? pickLobeCount(tauPrime, opts)
  return solveRepresentative(tauPrime, rep, n === undefined ? opts : { ...opts, n })
}

/**
 * The lobe count whose wave amplitude sits closest to `targetAmplitude`, or
 * undefined to leave the choice to the stratum search.
 *
 * Scans with solveStrata alone — no HopfTorus per candidate, which is the
 * expensive part — so the whole sweep costs about as much as one full solve.
 */
function pickLobeCount(tauPrime: Complex, opts: DirectSolveOptions): number | undefined {
  const target = opts.targetAmplitude
  if (target === undefined) return undefined
  const samples = opts.samples ?? 512
  const targetA = 4 * Math.PI * tauPrime.re
  const targetL = 4 * Math.PI * tauPrime.im

  let best: number | undefined
  let bestMiss = Infinity
  for (let n = 1; n <= N_MAX; n++) {
    const solved = solveStrata(tauPrime, targetA, targetL, n, opts.skew ?? 0, N_MAX, samples)
    if (!solved) continue
    // A latitude circle is the whole answer on the boundary and has no
    // amplitude to tune; take it and stop looking.
    if (!(solved.curve instanceof WavyCircle)) return n
    const miss = Math.abs(solved.curve.b - target)
    if (miss < bestMiss) {
      bestMiss = miss
      best = n
    }
  }
  return best
}

/**
 * Solve for profile curves realizing the lattice class of τ, over every SL₂(ℤ)
 * representative that lands in the realizable region. Each representative is a
 * genuinely different embedding of the same lattice class.
 *
 * ORDER IS A POLICY, NOT AN IDENTITY: candidates come back sorted by achieved L
 * ascending — fattest torus first (DESIGN §5.4). So `maxCandidates: 1` means
 * "the fattest embedding", NOT "the representative nearest the τ I passed", and
 * those are usually different points of the upper half-plane. If you know which
 * τ′ you want, call solveProfileAt with it; if you want to choose among
 * embeddings, take several and pick on `tauPrime`.
 */
export function solveProfileCurve(tau: Complex, opts: SolveOptions = {}): Candidate[] {
  const maxCandidates = opts.maxCandidates ?? 6

  // Widen the search until enough representatives solve. Enumeration is cheap
  // and monotone (each bound's set contains the last), while SOLVING is the
  // expensive part — so results accumulate across bounds and each τ′ is solved
  // at most once. The final set is identical to re-solving from scratch at the
  // largest bound reached, for a fraction of the Newton iterations.
  const candidates: Candidate[] = []
  const solvedAt = new Set<string>()
  for (let bound = 4; bound <= 64 && candidates.length < maxCandidates; bound *= 2) {
    for (const rep of enumerateRepresentatives(tau, bound)) {
      const key = `${rep.tauPrime.re.toFixed(9)},${rep.tauPrime.im.toFixed(9)}`
      if (solvedAt.has(key)) continue
      solvedAt.add(key)
      const solution = solveRepresentative(rep.tauPrime, { g: rep.g, flip: rep.flip }, opts)
      if (solution) candidates.push(solution.candidate)
    }
  }
  candidates.sort((a, b) => a.achieved.L - b.achieved.L)
  return candidates.slice(0, maxCandidates)
}

function solveStrata(
  tauPrime: Complex,
  targetA: number,
  targetL: number,
  pinnedN: number | undefined,
  skew: number,
  nMax: number,
  samples: number,
): { curve: ProfileCurve; n: number; stratum: Stratum } | null {
  const dx = tauPrime.re - 0.5
  const onBoundary = Math.abs(dx * dx + tauPrime.im * tauPrime.im - 0.25) < REGION_TOL
  const onWall = Math.abs(tauPrime.re - 0.5) < REGION_TOL

  if (onBoundary) {
    // latitude circle in closed form: A = 2π(1 − cos φ₀)
    const phi0 = Math.acos(1 - targetA / TWO_PI)
    return { curve: new LatitudeCircle(phi0), n: 0, stratum: 'boundary' }
  }
  const ns = pinnedN !== undefined ? [pinnedN] : Array.from({ length: nMax }, (_, i) => i + 1)
  for (const n of ns) {
    if (onWall) {
      const curve = solveWall(targetL, n, skew, samples)
      if (curve) return { curve, n, stratum: 'wall' }
    } else {
      const curve = solveInterior(targetA, targetL, n, skew, samples)
      if (curve) return { curve, n, stratum: 'interior' }
    }
  }
  return null
}
