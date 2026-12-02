/**
 * LatticePad — the fundamental parallelogram as a small 2D inset you can drag.
 *
 * A Hopf torus has lattice (ω₁, ω₂) = 2π·(1, τ′), so ω₁ never moves and the
 * parallelogram has exactly ONE degree of freedom: the tip of ω₂, which IS τ′.
 * That is the whole interaction — drag one corner, and you are moving the
 * modulus.
 *
 * The pad draws the realizable region with it, because that region is not a
 * safety rail bolted on: a profile curve on S² has area A = 4π·Re τ′ ∈ (0, 2π]
 * and length L = 4π·Im τ′ obeying the spherical isoperimetric inequality
 * L² ≥ A(4π − A), which is precisely {0 < Re τ′ ≤ ½} ∖ {|τ′ − ½| < ½}. Corners
 * outside it are not tori at all, so the pad shows you the shape of what exists
 * and keeps the handle inside it.
 *
 * Drawing is in τ′ coordinates scaled by 2π, so what you see are the true ω's,
 * and the frame is `uniform` because the shape of that region is the point of
 * showing it. Canvas, chrome and pointer handling come from InsetPad.
 */
import { Complex } from '@/math/core'

import { InsetPad, type InsetPadOptions, PAD_PALETTE } from './inset-pad'

const TWO_PI = 2 * Math.PI

/** Horizontal span shown, in units of 2π: the strip is Re τ′ ≤ ½, plus air. */
const RE_SPAN = 0.62

export interface LatticePadOptions extends InsetPadOptions {
  /** Top of the visible τ′ range; the strip is always 0 ≤ Re τ′ ≤ ½. */
  maxIm?: number
  /** Called continuously while dragging — keep it fast. */
  onDrag?: (tau: Complex) => void
  /** Called once when the drag ends — do expensive work here. */
  onCommit?: (tau: Complex) => void
}

export class LatticePad extends InsetPad {
  private readonly maxIm: number
  private readonly opts: LatticePadOptions

  private tau: Complex
  private points: Complex[] = []
  private valid = true

  constructor(tau: Complex, opts: LatticePadOptions = {}) {
    const maxIm = opts.maxIm ?? 3
    super({ x: [0, TWO_PI * RE_SPAN], y: [0, TWO_PI * maxIm], uniform: true }, opts)
    this.maxIm = maxIm
    this.opts = opts
    this.tau = tau
  }

  /** Move the handle from outside (a preset, a reset) without firing callbacks. */
  set(tau: Complex): void {
    this.tau = tau
    this.requestDraw()
  }

  /** The marked points, in lattice coordinates ℂ — drawn inside the parallelogram. */
  setPoints(flat: Complex[]): void {
    this.points = flat
    this.requestDraw()
  }

  /** Flag the handle when the solver could not realize the current corner. */
  setValid(valid: boolean): void {
    this.valid = valid
    this.requestDraw()
  }

  // ── interaction: the whole pad is the handle, so a press grabs it ─────────
  protected override onDragStart(x: number, y: number): boolean {
    this.moveTo(x, y)
    return true
  }

  protected override onDragMove(x: number, y: number): void {
    this.moveTo(x, y)
  }

  protected override onDragEnd(): void {
    this.opts.onCommit?.(this.tau)
  }

  private moveTo(x: number, y: number): void {
    this.tau = clampToRegion(new Complex(x, y).scale(1 / TWO_PI), this.maxIm)
    this.requestDraw()
    this.opts.onDrag?.(this.tau)
  }

  // ── drawing ────────────────────────────────────────────────────────────────
  protected override render(ctx: CanvasRenderingContext2D): void {
    const w1 = new Complex(TWO_PI, 0)
    const w2 = this.tau.scale(TWO_PI)

    this.fillRegion(ctx)

    // the parallelogram
    const o = this.toPx(0, 0)
    const a = this.toPx(w1.re, w1.im)
    const b = this.toPx(w2.re, w2.im)
    const c = this.toPx(w1.re + w2.re, w1.im + w2.im)
    ctx.beginPath()
    ctx.moveTo(o[0], o[1])
    ctx.lineTo(a[0], a[1])
    ctx.lineTo(c[0], c[1])
    ctx.lineTo(b[0], b[1])
    ctx.closePath()
    ctx.fillStyle = PAD_PALETTE.sheet
    ctx.fill()
    ctx.strokeStyle = PAD_PALETTE.ink
    ctx.lineWidth = 1.5
    ctx.stroke()

    // the group riding on it
    ctx.fillStyle = PAD_PALETTE.point
    for (const z of this.points) {
      const [x, y] = this.toPx(z.re, z.im)
      ctx.beginPath()
      ctx.arc(x, y, 1.8, 0, TWO_PI)
      ctx.fill()
    }

    // the handle: the tip of ω₂, which is τ′
    ctx.beginPath()
    ctx.arc(b[0], b[1], this.dragging ? 7 : 5.5, 0, TWO_PI)
    ctx.fillStyle = this.valid ? PAD_PALETTE.handle : PAD_PALETTE.bad
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.stroke()

    this.text(ctx, `τ′ = ${this.tau.re.toFixed(3)} + ${this.tau.im.toFixed(3)}i`, 10, 14)
  }

  /** Shade where a torus exists: the strip minus the isoperimetric disk. */
  private fillRegion(ctx: CanvasRenderingContext2D): void {
    const s = this.transform.scale
    const strip = new Path2D()
    const topLeft = this.toPx(0, TWO_PI * this.maxIm)
    const bottomRight = this.toPx(Math.PI, 0)
    strip.rect(topLeft[0], topLeft[1], bottomRight[0] - topLeft[0], bottomRight[1] - topLeft[1])

    const centre = this.toPx(Math.PI, 0)
    const disk = new Path2D()
    disk.arc(centre[0], centre[1], Math.PI * s, 0, TWO_PI)

    ctx.save()
    ctx.fillStyle = PAD_PALETTE.region
    ctx.clip(strip)
    ctx.fillRect(0, 0, this.width, this.height)
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fill(disk)
    ctx.restore()

    ctx.strokeStyle = PAD_PALETTE.faint
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.stroke(disk)
    ctx.beginPath()
    ctx.moveTo(bottomRight[0], this.height)
    ctx.lineTo(bottomRight[0], 0)
    ctx.stroke()
    ctx.setLineDash([])
  }
}

/** Thinnest lattice the pad will hand out. Re τ′ → 0 is zero area, and the
 *  near-degenerate tori just short of it are numerically hostile. */
const RE_MIN = 0.01

/**
 * Push τ′ into {0 < Re ≤ ½} ∖ {|τ′ − ½| < ½}.
 *
 * Clamp Re into the strip first, then raise Im to the isoperimetric arc over
 * that Re — a VERTICAL push, not a radial one. Radially outward from the disk's
 * centre ½ is the nearer point, but for a handle on the left of the disk it
 * lands at Re ≤ 0, outside the strip, and clamping Re back afterwards drops it
 * inside the disk again. Pushing straight up cannot fail: for any Re ∈ (0, ½]
 * the point (Re, √(¼ − (Re − ½)²)) is exactly on the arc.
 */
export function clampToRegion(tau: Complex, maxIm: number): Complex {
  const re = Math.min(Math.max(tau.re, RE_MIN), 0.5)
  const arc = Math.sqrt(Math.max(0, 0.25 - (re - 0.5) * (re - 0.5)))
  const im = Math.max(arc, Math.min(tau.im, maxIm))
  return new Complex(re, im)
}
