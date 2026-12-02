/**
 * LiveTorus — "the parallelogram is in the user's hand": a Hopf torus rebuilt
 * from τ′ fast enough to follow a drag, with the E(F_{p^k}) points riding along.
 *
 * WHAT IS BEING DRAGGED. A Hopf torus has lattice (ω₁, ω₂) = 2π·(1, τ′), so the
 * parallelogram's free corner IS τ′ and nothing else. Moving it asks: which
 * profile curve on S² has area 4π·Re τ′ and length 4π·Im τ′? That is
 * solveProfileAt — a direct solve, no SL₂(ℤ) enumeration, because the caller
 * already knows the representative it wants (measured: ~9 ms at 128 samples,
 * versus ~100 ms and often the WRONG representative through solveProfileCurve).
 *
 * TWO QUALITIES. Both SOLVE at full accuracy — the Newton solve is only a
 * couple of ms, so there is nothing to gain by degrading it. What `drag` lowers
 * is the resolution of the TORUS it builds, which is the expensive part: the
 * torus's interpolants are re-evaluated inside every rollUp, thousands of times
 * per animation frame. `drag` also keeps the previous projection pole, because
 * rollUpPole costs ~100 ms and changes only slowly as τ′ moves — recomputing it
 * per frame is the one thing that would make this unusable. A stale pole shows
 * up as a slightly billowed mid-fold, never as a wrong shape; a light torus
 * costs ~1e-3 in τ′, which is 0.1% of a shape nobody can see moving.
 *
 * WHAT SURVIVES THE DRAG, AND WHAT DOES NOT. The points live at rational
 * coordinates (x/N, y/N) in the lattice basis, so the group ℤ/n₁ × ℤ/n₂ and its
 * embedding in ℂ/Λ are defined for EVERY τ′ and deform continuously with the
 * parallelogram. What does not survive is the identification with a particular
 * E(F_q): that needs τ′ to be the CM point of the curve's quadratic form. Off
 * that point this is an honest flat torus carrying an honest finite group —
 * simply not that curve's. `isArithmetic` reports which case you are in.
 */
import type { CurveData, CurvePoints } from '@/math/arithmetic'
import { pointsOver, tauOf } from '@/math/arithmetic'
import { Complex, type Vec3 } from '@/math/core'
import { type Candidate, inRealizableRegion, solveProfileAt, solveProfileCurve } from '@/math/families'
import { type HopfTorus, S3Projection, rollUpFold, rollUpPole } from '@/math/hopf'
import { reducedBasis } from '@/math/lattice'

/** How close τ′ must sit to the curve's own CM point to still be that curve. */
const ARITHMETIC_TOL = 1e-9

export interface LiveTorusOptions {
  /** TORUS resolution while dragging (default 128) and when settled (default 512).
   *  The solve itself always runs at SOLVE_SAMPLES. */
  dragSamples?: number
  settleSamples?: number
  /** Wave amplitude to aim at when no banded lobe count fits (default 0.5). */
  targetAmplitude?: number
  /** Lobe count to prefer for a representative. Default: lobesByHeight. */
  lobesFor?: (tauPrime: Complex) => number
}

/** Resolution of the Newton solve — always full: it costs ~2 ms. */
const SOLVE_SAMPLES = 512

/**
 * Lobe count by height, the way the hand-built demos were laid out: a few
 * families, each used over a band of moduli space, rather than one rule.
 *
 * Im τ′ is the right thing to cut on because L = 4π·Im τ′ IS the curve's
 * length, and length is what forces lobes — a long curve enclosing a small area
 * has nowhere to go but into wiggles. The bands are set so the resulting wave
 * amplitude stays in the 0.4–0.6 range that hand-tuned profiles sit in:
 *
 *   Im τ′ < 0.7   n = 3    b ≈ 0.18–0.42
 *   0.7 – 1.1     n = 5    b ≈ 0.41–0.56
 *   1.1 – 1.5     n = 7    b ≈ 0.49–0.59
 *   1.5 – 2.4     n = 11   b ≈ 0.43–0.61
 *   ≥ 2.4         n = 15   (extending the pattern; at n = 11 the amplitude has
 *                           climbed past 0.67 by Im 2.4 and 1.25 by Im 2.8)
 *
 * The torus type jumps at each cut, on purpose: a curve with 5 lobes cannot
 * become one with 7 continuously, and pretending otherwise is what produced the
 * over-wiggled curves in the first place.
 */
export const LOBE_BANDS: { below: number; lobes: number }[] = [
  { below: 0.7, lobes: 3 },
  { below: 1.1, lobes: 5 },
  { below: 1.5, lobes: 7 },
  { below: 2.4, lobes: 11 },
  { below: Infinity, lobes: 15 },
]

/** The banded lobe count for a representative. */
export function lobesByHeight(tauPrime: Complex): number {
  return (LOBE_BANDS.find((band) => tauPrime.im < band.below) ?? LOBE_BANDS[LOBE_BANDS.length - 1]!).lobes
}

export interface LiveTorusState {
  hopf: HopfTorus
  candidate: Candidate
  /** Flat coordinates of the group, parallel to E.points(). */
  flat: Complex[]
  /**
   * The basis to DRAW a fundamental domain in: the same lattice as
   * hopf.lattice, reduced. The Hopf basis (fiber, edge) is a Dehn twist away
   * from the natural one, so a rectangular lattice draws as a slanted
   * parallelogram in it; rolling up this basis instead gives the same torus and
   * an honest flat picture. See reducedBasis.
   */
  sheet: [Complex, Complex]
  /** fold(z, τ): τ = 1 is the torus, τ → 0 the flat parallelogram. */
  fold: (z: Complex, tau: number) => Vec3
}

export class LiveTorus {
  /** The group. Depends on the curve and k ONLY — never on τ′, so a drag never recomputes it. */
  E: CurvePoints

  private data: CurveData
  private _k: number
  private _tau: Complex
  private _homeTau: Complex
  private state: LiveTorusState | null = null
  private readonly proj = new S3Projection()
  private poleTau: Complex | null = null // τ′ the current pole was chosen for
  private readonly dragSamples: number
  private readonly settleSamples: number
  private readonly targetAmplitude: number
  private readonly lobesFor: (tauPrime: Complex) => number
  /** Lobe count in play, held across a drag for continuity. */
  private lobes: number | undefined

  constructor(data: CurveData, k: number, opts: LiveTorusOptions = {}) {
    this.data = data
    this._k = k
    this.dragSamples = opts.dragSamples ?? 128
    this.settleSamples = opts.settleSamples ?? 512
    this.targetAmplitude = opts.targetAmplitude ?? 0.5
    this.lobesFor = opts.lobesFor ?? lobesByHeight
    this.E = pointsOver(data, k)
    this._homeTau = homeTauFor(data)
    this._tau = this._homeTau
  }

  get tau(): Complex {
    return this._tau
  }

  /** τ′ of the curve's own lattice: the one point where this is that elliptic curve. */
  get homeTau(): Complex {
    return this._homeTau
  }

  get k(): number {
    return this._k
  }

  /** The last successfully solved state, or null before the first solve. */
  get current(): LiveTorusState | null {
    return this.state
  }

  /** Is τ′ the curve's own CM point — i.e. are these really E(F_{p^k})'s points? */
  get isArithmetic(): boolean {
    return Math.hypot(this._tau.re - this._homeTau.re, this._tau.im - this._homeTau.im) < ARITHMETIC_TOL
  }

  /** Swap the curve; τ′ jumps to its CM point. */
  setCurve(data: CurveData, k = this._k): boolean {
    this.data = data
    this._k = k
    this.E = pointsOver(data, k)
    this._homeTau = homeTauFor(data)
    this.poleTau = null
    return this.setTau(this._homeTau, 'settle')
  }

  /** Change the field extension, keeping τ′ where it is. */
  setK(k: number): boolean {
    this._k = k
    this.E = pointsOver(this.data, k)
    return this.setTau(this._tau, 'settle')
  }

  /** Return to the curve's own lattice. */
  goHome(): boolean {
    return this.setTau(this._homeTau, 'settle')
  }

  /**
   * Move τ′ and rebuild. Returns false — leaving the previous state intact — when
   * τ′ is unrealizable or the solve does not converge, so a drag that wanders out
   * of the region freezes on the last good torus instead of blanking the screen.
   */
  setTau(tau: Complex, quality: 'drag' | 'settle'): boolean {
    if (!inRealizableRegion(tau)) return false
    // HOLD THE LOBE COUNT WHILE DRAGGING. Re-choosing n every frame makes the
    // curve hop between families and the torus visibly snaps; keeping it means
    // only (φ₀, b) move, which deforms smoothly — and it skips the scan. A
    // settle re-chooses, so the shape is right once the hand comes off.
    const held = quality === 'drag' ? this.lobes : undefined
    const solution =
      (held !== undefined ? this.solveWith(tau, quality, { n: held }) : null) ??
      this.solveWith(tau, quality, {
        preferredLobes: this.lobesFor(tau),
        targetAmplitude: this.targetAmplitude,
      })
    if (!solution) return false

    const { torus: hopf, candidate } = solution
    const [w1, w2] = hopf.lattice
    // Rational coordinates in the lattice basis — see the header: this is what
    // lets the group ride a lattice that is no longer the curve's own.
    const flat = this.E.points().map((P) => w1.scale(P.x / this.E.N).add(w2.scale(P.y / this.E.N)))
    const center = w1.scale(0.5).add(w2.scale(0.5))

    // The pole is the expensive part and changes slowly; a drag inherits it.
    if (quality === 'settle' || this.poleTau === null) {
      this.proj.pole = rollUpPole(hopf, center)
      this.poleTau = tau
    }
    this._tau = tau
    this.lobes = candidate.n
    this.state = {
      hopf,
      candidate,
      flat,
      sheet: reducedBasis(w1, w2),
      fold: rollUpFold(hopf, this.proj, center),
    }
    return true
  }

  private solveWith(
    tau: Complex,
    quality: 'drag' | 'settle',
    extra: { n?: number; targetAmplitude?: number; preferredLobes?: number },
  ): ReturnType<typeof solveProfileAt> {
    return solveProfileAt(tau, {
      samples: SOLVE_SAMPLES,
      torusSamples: quality === 'drag' ? this.dragSamples : this.settleSamples,
      ...extra,
    })
  }

  /** Recompute at full quality (and re-pick the pole) — call when a drag ends. */
  settle(): boolean {
    this.poleTau = null
    return this.setTau(this._tau, 'settle')
  }
}

/**
 * Where a catalog curve's τ lands as a τ′ in the realizable region.
 *
 * This is NOT a reduction to the standard fundamental domain: the region
 * {0 < Re τ′ ≤ ½} ∖ {|τ′ − ½| < ½} excludes Re τ′ = 0 (zero area), so the
 * square lattice τ = i is outside it and reaches it only through an SL₂(ℤ)
 * representative — τ = i is realized at τ′ = ½ + ½i. Finding that representative
 * is exactly what solveProfileCurve's enumeration does, so this pays its full
 * cost (~0.3–0.8 s) ONCE per curve rather than reimplementing it. The drag never
 * calls this.
 */
function homeTauFor(data: CurveData): Complex {
  const candidates = solveProfileCurve(tauOf(data.form))
  const home = candidates[0]?.tauPrime
  if (!home || !inRealizableRegion(home)) {
    throw new Error(`no realizable τ′ found for this curve's τ = ${tauOf(data.form).re}+${tauOf(data.form).im}i`)
  }
  return home
}
