/**
 * Branches: the bookkeeping that lets a lattice be PLOTTED in the standard
 * fundamental domain while being EDITED where it actually lives.
 *
 * A modulus is a point of ℍ/SL₂(ℤ). Every picture of moduli space picks one
 * fundamental domain — conventionally F = {|Re τ| ≤ ½, |τ| ≥ 1} — and draws the
 * reduced representative there. But a Hopf torus is not a modulus: it is a
 * specific lattice 2π·(1, τ′) with τ′ in Pinkall's realizable region
 *
 *   R = {0 < Re τ′ ≤ ½} ∖ {|τ′ − ½| < ½}
 *
 * and R is not F. So the point you see and the lattice you have are two
 * different representatives of the same class, related by some g ∈ SL₂(ℤ).
 *
 * A Branch stores that g. Dragging the plotted point then moves the ACTUAL
 * lattice along the same branch — τ′ = g⁻¹·τ_F — instead of re-reducing and
 * jumping to whichever representative a fresh solve happens to prefer.
 *
 * WHERE THE WALLS ARE. R contains F outright (F's nearest approach to the
 * forbidden disk is its corner ρ = ½ + i√3/2, at distance 0.866 from ½ where
 * only 0.5 is required), so on the identity branch every point of F is
 * reachable and no wall exists. On any other branch the reachable set is
 * g(R) ∩ F, a proper subregion — and its edges are real walls: the embedding
 * runs out there, and reaching the far side means travelling by another route,
 * not teleporting to a different representative.
 */
import { Mat2Z } from '@/math/arithmetic'
import { Complex } from '@/math/core'

import { Lattice, mobius } from './lattice'

/**
 * The reduced basis of the lattice ℤω₁ + ℤω₂ — the same lattice, written in its
 * shortest, least sheared basis.
 *
 * WHY A ROLL-UP WANTS THIS. A Hopf torus arrives in the basis (fiber, edge) =
 * 2π·(1, τ′), and that basis is a shear — a Dehn twist — away from the natural
 * one. On Pinkall's boundary circle the lattice is genuinely RECTANGULAR
 * (τ′ = ½+½i is a square, 0.2+0.4i is a 1:2 rectangle, 0.1+0.3i is 1:3), but
 * drawn in the Hopf basis every one of them is a slanted parallelogram and the
 * rectangularity is invisible. Rolling up the reduced basis instead costs
 * nothing — any fundamental domain of the same lattice rolls to the same torus
 * — and makes the flat picture show what the lattice actually is.
 *
 * For g = [[a,b],[c,d]] reducing τ, the matching basis is (dω₁ + cω₂, bω₁ + aω₂).
 */
export function reducedBasis(w1: Complex, w2: Complex): [Complex, Complex] {
  const { g } = new Lattice(w2.div(w1)).reduce()
  return [
    w1.scale(Number(g.d)).add(w2.scale(Number(g.c))),
    w1.scale(Number(g.b)).add(w2.scale(Number(g.a))),
  ]
}

/** τ ∈ F = {|Re τ| ≤ ½, |τ| ≥ 1}, the standard fundamental domain. */
export function inFundamentalDomain(tau: Complex, tol = 1e-9): boolean {
  return Math.abs(tau.re) <= 0.5 + tol && tau.re * tau.re + tau.im * tau.im >= 1 - tol
}

/**
 * Put τ′ in Pinkall's normalized strip 0 ≤ Re τ′ ≤ ½, without changing the
 * surface it names.
 *
 * The strip is a NORMALIZATION, not a restriction, and this is the map that
 * makes that true. Two moves generate it, and neither changes the torus:
 *
 *   τ′ ↦ τ′ + 1   The area A = 4π·Re τ′ of a curve on S² is only defined modulo
 *                 the sphere's total area 4π, and τ′ + 1 is anyway a different
 *                 basis of the same lattice (it is T ∈ SL₂(ℤ)).
 *   τ′ ↦ 1 − τ̄′   Swapping which side of the curve is "inside" sends A ↦ 4π − A
 *                 and fixes L. Same curve, same surface.
 *
 * So: reduce Re modulo 1, then reflect the upper half of the period onto the
 * lower. Anything asking "can this lattice be built?" must normalize first, or
 * it will call a perfectly ordinary torus impossible merely because its
 * representative drifted out of the strip — which is what happens the instant a
 * drag follows a branch, since branches do not respect the strip at all.
 */
export function normalizeRepresentative(tau: Complex): Complex {
  let re = tau.re - Math.floor(tau.re) // [0, 1)
  if (re > 0.5) re = 1 - re // (0, ½]
  return new Complex(re, tau.im)
}

/** Inverse of a determinant-1 integer matrix: [[a,b],[c,d]]⁻¹ = [[d,−b],[−c,a]]. */
export function inverseSL2(g: Mat2Z): Mat2Z {
  const det = g.det()
  if (det !== 1n && det !== -1n) throw new Error(`not invertible over ℤ: det = ${det}`)
  const inv = new Mat2Z(g.d, -g.b, -g.c, g.a)
  return det === 1n ? inv : inv.scale(-1n)
}

/**
 * A lattice held simultaneously as the representative you are editing and the
 * point you are plotting, with the group element relating them.
 */
export class Branch {
  /** The representative in play — for a Hopf torus, the τ′ in R. */
  readonly representative: Complex
  /** Where it plots: the reduced representative in F. */
  readonly reduced: Complex
  /** g·representative = reduced. */
  readonly g: Mat2Z

  private readonly gInv: Mat2Z

  constructor(representative: Complex) {
    this.representative = representative
    const { tau, g } = new Lattice(representative).reduce()
    this.reduced = tau
    this.g = g
    this.gInv = inverseSL2(g)
  }

  /**
   * The representative this branch assigns to a point of the plotted domain.
   * Staying on the branch is what keeps a drag continuous: re-reducing instead
   * would be free to hand back a different embedding at every step.
   */
  representativeFor(tauF: Complex): Complex {
    return mobius(this.gInv, tauF)
  }

  /**
   * Walk from `from` toward `to` in the PLOTTED domain, stopping at the last
   * point `allowed` accepts. Returns `to` when the whole segment is allowed,
   * and `from` when even the first step is not.
   *
   * The predicate is given the PLOTTED point, not the representative, because a
   * caller usually has conditions on both — "stay in the fundamental domain"
   * lives here, "the representative must be realizable" lives on the other side
   * of `representativeFor`, and only the caller knows to demand both.
   *
   * This is what "stop at the wall" means: the drag slides up to the edge of
   * the branch's reachable set and halts there, rather than jumping to whatever
   * other representative could have realized the far side.
   */
  slideTo(from: Complex, to: Complex, allowed: (plotted: Complex) => boolean, steps = 24): Complex {
    if (allowed(to)) return to
    // Bisect on the segment: `lo` is known good, `hi` known bad.
    let lo = 0
    let hi = 1
    const at = (t: number) => new Complex(from.re + t * (to.re - from.re), from.im + t * (to.im - from.im))
    for (let i = 0; i < steps; i++) {
      const mid = (lo + hi) / 2
      if (allowed(at(mid))) lo = mid
      else hi = mid
    }
    return at(lo)
  }
}
