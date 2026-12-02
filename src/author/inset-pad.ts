/**
 * InsetPad — the small 2D canvas that sits in the corner of a 3D demo.
 *
 * Some things are honestly two-dimensional: a parameter τ′ with a region where
 * it is realizable, a finite group as a rectangle of dots, a distribution of
 * traces. Drawing those inside the 3D scene costs a camera you must not disturb
 * and a projection that distorts the very thing being read. A flat inset draws
 * them at true scale, one pixel wide, always facing you.
 *
 * WHAT IS SHARED, and it is only ever these three things:
 *
 *  1. **The canvas** — device-pixel-ratio scaling, the chrome, anchoring to a
 *     corner, mount/dispose. Every pad wants the same.
 *  2. **The transform** — data coordinates ↔ pixels, from a declared frame.
 *     Split out as `PadTransform`, a pure object, because it is the part with
 *     arithmetic in it and therefore the part worth testing without a browser.
 *  3. **The pointer** — capture, a drag flag, and hooks fed *data* coordinates
 *     rather than pixels, so a subclass never converts by hand.
 *
 * Drawing is entirely the subclass's: `render` is called with a context already
 * scaled to CSS pixels and cleared. Redraws coalesce to one per animation frame,
 * so a pad may call `requestDraw()` from every pointer move without care.
 */

/** The data rectangle the pad shows: `x` across the width, `y` up the height. */
export interface PadFrame {
  x: [min: number, max: number]
  y: [min: number, max: number]
  /**
   * Equal scale on both axes — for a frame where shape is meaningful (a lattice,
   * a disk). The shorter demand wins, so the frame is fully visible with slack
   * on the other axis. Default false: each axis is stretched to fill.
   */
  uniform?: boolean
}

/** Data ↔ pixels for a padded box. Pure: no DOM, no state beyond its numbers. */
export class PadTransform {
  readonly scaleX: number
  readonly scaleY: number

  constructor(
    readonly width: number,
    readonly height: number,
    readonly padding: number,
    readonly frame: PadFrame,
  ) {
    const spanX = frame.x[1] - frame.x[0]
    const spanY = frame.y[1] - frame.y[0]
    const fitX = spanX === 0 ? 0 : (width - 2 * padding) / spanX
    const fitY = spanY === 0 ? 0 : (height - 2 * padding) / spanY
    const uniform = frame.uniform === true ? Math.min(fitX, fitY) : null
    this.scaleX = uniform ?? fitX
    this.scaleY = uniform ?? fitY
  }

  /** Data → CSS pixels. y is flipped: data up the screen, pixels down it. */
  toPx(x: number, y: number): [number, number] {
    return [
      this.padding + (x - this.frame.x[0]) * this.scaleX,
      this.height - this.padding - (y - this.frame.y[0]) * this.scaleY,
    ]
  }

  /** CSS pixels → data. The inverse of `toPx` wherever the scales are nonzero. */
  toData(px: number, py: number): [number, number] {
    return [
      this.frame.x[0] + (this.scaleX === 0 ? 0 : (px - this.padding) / this.scaleX),
      this.frame.y[0] + (this.scaleY === 0 ? 0 : (this.height - this.padding - py) / this.scaleY),
    ]
  }

  /** Pixels per unit, for radii and line widths that must not depend on axis. */
  get scale(): number {
    return Math.min(this.scaleX, this.scaleY)
  }
}

/**
 * Where the pad sits. 'center' is for the case where the 2D picture IS the
 * subject rather than an annotation on a 3D one — same canvas, same transform,
 * just not tucked in a corner.
 */
export type PadAnchor = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right' | 'center'

export interface InsetPadOptions {
  /** CSS pixels. Default [220, 240]. */
  size?: [number, number]
  /** Inner margin, in CSS pixels, inside which the frame is drawn. Default 12. */
  padding?: number
  /** Corner of the viewport to sit in, or 'center'. Default 'bottom-left'. */
  anchor?: PadAnchor
  /** Distance from that corner, in CSS pixels. Ignored when centered. Default 12. */
  margin?: number
}

/** The palette the pads share, so several open at once read as one instrument. */
export const PAD_PALETTE = {
  ink: '#1a2733',
  faint: '#9fb2c4',
  region: 'rgba(120, 160, 200, 0.16)',
  sheet: 'rgba(120, 160, 200, 0.30)',
  handle: '#2f6fd0',
  point: '#e0a23c',
  bad: '#e0625f',
  paper: '#ffffff',
} as const

export abstract class InsetPad {
  readonly domElement: HTMLCanvasElement
  protected readonly ctx: CanvasRenderingContext2D
  protected readonly width: number
  protected readonly height: number
  protected transform: PadTransform

  private readonly padding: number
  private _dragging = false
  private pendingDraw = 0

  constructor(frame: PadFrame, opts: InsetPadOptions = {}) {
    const [w, h] = opts.size ?? [220, 240]
    this.width = w
    this.height = h
    this.padding = opts.padding ?? 12
    this.transform = new PadTransform(w, h, this.padding, frame)

    const canvas = document.createElement('canvas')
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.cssText = `position:fixed; ${anchorCss(opts.anchor ?? 'bottom-left', opts.margin ?? 12)}
       width:${w}px; height:${h}px; background:rgba(255,255,255,0.9);
       border:1px solid #c8d2dc; border-radius:8px; box-shadow:0 4px 16px rgba(0,0,0,0.18);
       cursor:crosshair; touch-action:none; z-index:900;`
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('InsetPad needs a 2D canvas context')
    // Once, at construction: the pad is a fixed size, so everything after this
    // is in CSS pixels and no draw has to know about the device ratio.
    ctx.scale(dpr, dpr)
    this.ctx = ctx
    this.domElement = canvas

    canvas.addEventListener('pointerdown', this.handleDown)
    canvas.addEventListener('pointermove', this.handleMove)
    canvas.addEventListener('pointerup', this.handleUp)
    canvas.addEventListener('pointercancel', this.handleUp)
    canvas.addEventListener('pointerleave', this.handleLeave)
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.domElement)
    this.requestDraw()
  }

  dispose(): void {
    if (this.pendingDraw) cancelAnimationFrame(this.pendingDraw)
    this.domElement.remove()
  }

  /** Is a drag in progress? */
  get dragging(): boolean {
    return this._dragging
  }

  /** Re-declare what the pad shows — a new range, a new aspect. Redraws. */
  setFrame(frame: PadFrame): void {
    this.transform = new PadTransform(this.width, this.height, this.padding, frame)
    this.requestDraw()
  }

  /** Ask for a redraw. Many calls in one frame cost one draw. */
  requestDraw(): void {
    if (this.pendingDraw) return
    this.pendingDraw = requestAnimationFrame(() => {
      this.pendingDraw = 0
      this.ctx.clearRect(0, 0, this.width, this.height)
      this.render(this.ctx)
    })
  }

  /** Draw the pad. The context is scaled to CSS pixels and already cleared. */
  protected abstract render(ctx: CanvasRenderingContext2D): void

  // ── pointer hooks, in DATA coordinates ────────────────────────────────────
  // Declared, not defined: a pad implements the ones it cares about and the
  // base calls them optionally, so there are no empty overridables to inherit.
  /** Pointer pressed. Return false to decline the drag (a miss on a handle). */
  protected onDragStart?(x: number, y: number, event: PointerEvent): boolean
  protected onDragMove?(x: number, y: number, event: PointerEvent): void
  protected onDragEnd?(x: number, y: number, event: PointerEvent): void
  /** Pointer moved with no button down; `null` when it left the pad. */
  protected onHover?(x: number | null, y: number | null, event: PointerEvent | null): void

  protected toPx(x: number, y: number): [number, number] {
    return this.transform.toPx(x, y)
  }

  /** Small monospace text in the pad's own idiom, at CSS-pixel coordinates. */
  protected text(ctx: CanvasRenderingContext2D, str: string, px: number, py: number): void {
    ctx.fillStyle = PAD_PALETTE.ink
    ctx.font = '10px ui-monospace, Menlo, monospace'
    ctx.fillText(str, px, py)
  }

  private at(event: PointerEvent): [number, number] {
    const rect = this.domElement.getBoundingClientRect()
    return this.transform.toData(event.clientX - rect.left, event.clientY - rect.top)
  }

  private readonly handleDown = (event: PointerEvent): void => {
    const [x, y] = this.at(event)
    if (this.onDragStart?.(x, y, event) !== true) return
    this._dragging = true
    this.domElement.setPointerCapture(event.pointerId)
  }

  private readonly handleMove = (event: PointerEvent): void => {
    const [x, y] = this.at(event)
    if (this._dragging) this.onDragMove?.(x, y, event)
    else this.onHover?.(x, y, event)
  }

  private readonly handleUp = (event: PointerEvent): void => {
    if (!this._dragging) return
    this._dragging = false
    this.domElement.releasePointerCapture(event.pointerId)
    const [x, y] = this.at(event)
    this.onDragEnd?.(x, y, event)
  }

  private readonly handleLeave = (): void => {
    if (!this._dragging) this.onHover?.(null, null, null)
  }
}

function anchorCss(anchor: PadAnchor, margin: number): string {
  if (anchor === 'center') return 'top:50%; left:50%; transform:translate(-50%, -50%);'
  const [vertical, horizontal] = anchor.split('-')
  return `${vertical}:${margin}px; ${horizontal}:${margin}px;`
}
