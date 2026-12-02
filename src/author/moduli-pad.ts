/**
 * ModuliPad — the modulus of the current lattice, plotted in the standard
 * fundamental domain F = {|Re τ| ≤ ½, |τ| ≥ 1}, and draggable there.
 *
 * WHAT IS AND IS NOT CONSTRAINED. Pinkall's construction realizes EVERY
 * modulus: F sits entirely inside the realizable region R (F's nearest approach
 * to the forbidden disk is its corner ρ = ½ + i√3/2, at distance 0.866 from ½,
 * where 0.5 suffices). So this pad draws no forbidden zone — there is none.
 * What is constrained is the REPRESENTATIVE: the lattice you hold is a specific
 * τ′ ∈ R, and dragging the plotted point moves it along its own branch,
 * τ′ = g⁻¹·τ_F, so the embedding stays continuous instead of jumping to
 * whichever representative a fresh solve prefers.
 *
 * That branch is what creates walls. On the identity branch the reachable set
 * is all of F and no wall exists. On any other branch it is g(R) ∩ F, a proper
 * subregion — shaded here, because a wall you cannot see is just a control that
 * stopped working. Reaching the far side means going around, not teleporting.
 */
import { Complex } from '@/math/core'
import { Branch, normalizeRepresentative, inFundamentalDomain } from '@/math/lattice'

import { InsetPad, type InsetPadOptions, PAD_PALETTE } from './inset-pad'

const TWO_PI = 2 * Math.PI
/** Resolution of the reachable-region shading, in cells across the frame. */
const MASK_RES = 56

export interface ModuliPadOptions extends InsetPadOptions {
  /** Top of the visible Im τ range. Default 2.4. */
  maxIm?: number
  /** Called continuously while dragging, with the branch's representative. */
  onDrag?: (representative: Complex, reduced: Complex) => void
  onCommit?: (representative: Complex, reduced: Complex) => void
  /** Which representatives the caller can actually realize. Default: everything. */
  allowed?: (tauPrime: Complex) => boolean
}

export class ModuliPad extends InsetPad {
  private readonly opts: ModuliPadOptions
  private branch: Branch
  private point: Complex
  /** Reachable-region mask, recomputed only when the branch changes. */
  private mask: boolean[] | null = null
  private maskKey = ''

  constructor(representative: Complex, opts: ModuliPadOptions = {}) {
    const maxIm = opts.maxIm ?? 2.4
    super({ x: [-0.72, 0.72], y: [0, maxIm], uniform: true }, opts)
    this.opts = opts
    this.branch = new Branch(representative)
    this.point = this.branch.reduced
  }

  /** Follow the lattice when it is changed from elsewhere (the floor, a preset). */
  setRepresentative(representative: Complex): void {
    this.branch = new Branch(representative)
    this.point = this.branch.reduced
    this.requestDraw()
  }

  // ── interaction ────────────────────────────────────────────────────────────
  protected override onDragStart(x: number, y: number): boolean {
    this.moveTo(x, y)
    return true
  }

  protected override onDragMove(x: number, y: number): void {
    this.moveTo(x, y)
  }

  protected override onDragEnd(): void {
    this.opts.onCommit?.(normalizeRepresentative(this.branch.representativeFor(this.point)), this.point)
  }

  /** Both conditions a plotted point must meet: inside F, and realizable. */
  private reachable(tauF: Complex): boolean {
    if (!inFundamentalDomain(tauF)) return false
    // Normalize before asking. A branch walks the representative straight out
    // of Pinkall's strip — from the hexagonal seed, g is a translation, so one
    // step inward sends Re τ′ past ½ — and testing it raw declares an ordinary
    // torus impossible, freezing the point where it sits.
    return (this.opts.allowed ?? (() => true))(normalizeRepresentative(this.branch.representativeFor(tauF)))
  }

  /** Slide toward the pointer, stopping at the wall — of F, or of the branch. */
  private moveTo(x: number, y: number): void {
    const target = new Complex(x, Math.max(y, 1e-3))
    this.point = this.branch.slideTo(this.point, target, (p) => this.reachable(p))
    this.requestDraw()
    this.opts.onDrag?.(normalizeRepresentative(this.branch.representativeFor(this.point)), this.point)
  }

  // ── drawing ────────────────────────────────────────────────────────────────
  protected override render(ctx: CanvasRenderingContext2D): void {
    this.drawReachable(ctx)
    this.drawDomain(ctx)

    const [px, py] = this.toPx(this.point.re, this.point.im)
    ctx.beginPath()
    ctx.arc(px, py, this.dragging ? 7 : 5.5, 0, TWO_PI)
    ctx.fillStyle = PAD_PALETTE.handle
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.stroke()

    this.text(ctx, `τ = ${this.point.re.toFixed(3)} + ${this.point.im.toFixed(3)}i`, 10, 14)
  }

  /** F: the two verticals Re = ±½ and the arc |τ| = 1 between them. */
  private drawDomain(ctx: CanvasRenderingContext2D): void {
    const top = this.transform.frame.y[1]
    const corner = Math.sqrt(3) / 2
    ctx.strokeStyle = PAD_PALETTE.ink
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (const re of [-0.5, 0.5]) {
      const a = this.toPx(re, corner)
      const b = this.toPx(re, top)
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
    }
    // the unit circle from −½ + i√3/2 round to ½ + i√3/2
    const steps = 48
    for (let i = 0; i <= steps; i++) {
      const angle = Math.PI - (i / steps) * (Math.PI / 3) - Math.PI / 3
      const [x, y] = this.toPx(Math.cos(angle), Math.sin(angle))
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }

  /**
   * Shade where this branch can still go. Sampled on a coarse grid and cached
   * per branch: the predicate is a Möbius map plus a region test, cheap, but
   * not at MASK_RES² per pointer move.
   */
  private drawReachable(ctx: CanvasRenderingContext2D): void {
    if (!this.opts.allowed) return
    const key = this.branch.g.toString()
    if (this.maskKey !== key || !this.mask) {
      const [x0, x1] = this.transform.frame.x
      const [y0, y1] = this.transform.frame.y
      const mask: boolean[] = []
      for (let j = 0; j < MASK_RES; j++) {
        for (let i = 0; i < MASK_RES; i++) {
          const re = x0 + ((i + 0.5) / MASK_RES) * (x1 - x0)
          const im = y0 + ((j + 0.5) / MASK_RES) * (y1 - y0)
          mask.push(this.reachable(new Complex(re, im)))
        }
      }
      this.mask = mask
      this.maskKey = key
    }

    const [x0, x1] = this.transform.frame.x
    const [y0, y1] = this.transform.frame.y
    const cw = ((x1 - x0) / MASK_RES) * this.transform.scaleX
    const ch = ((y1 - y0) / MASK_RES) * this.transform.scaleY
    ctx.fillStyle = PAD_PALETTE.region
    for (let j = 0; j < MASK_RES; j++) {
      for (let i = 0; i < MASK_RES; i++) {
        if (!this.mask[j * MASK_RES + i]) continue
        const re = x0 + (i / MASK_RES) * (x1 - x0)
        const im = y0 + ((j + 1) / MASK_RES) * (y1 - y0)
        const [px, py] = this.toPx(re, im)
        ctx.fillRect(px, py, cw + 1, ch + 1)
      }
    }
  }
}
