/**
 * GroupPad — the finite group itself, as a rectangle of dots you can point at.
 *
 * E(F_{p^k}) ≅ ℤ/n₁ × ℤ/n₂ is *drawn* here as what it is: a grid. The torus
 * shows where the points sit in ℂ/Λ, the scatter shows where they sit in the
 * plane over F_p, and neither shows the group — you cannot see from either
 * picture that a point has order 6, or that these twelve points are a coset.
 * The grid shows exactly that and nothing else, which is why it belongs beside
 * the 3D view rather than inside it.
 *
 * THE INDEX IS THE CONTRACT. Cell (i, j) is index i·cols + j, which is the order
 * `CurvePoints.points()` already enumerates in — it walks i·g₁ + j·g₂ with i
 * outermost. So the pad's index, the point cloud's instance index and the
 * position/color arrays are all the same number, and a selection can travel
 * between them without a translation table. Pass `enumerationShape(E)` and the
 * grid lines up with the group by construction.
 *
 * ONE DISPLAY RULE: a cyclic group arrives as cols = 1 (its single generator is
 * the outer loop), and a 30×1 column of dots in a 220px pad is a hairline, so
 * that case is laid out across instead. It is the same index either way —
 * i·1 + 0 = i — so nothing downstream can tell the difference.
 */
import type { CurvePoints } from '@/math/arithmetic'

import { InsetPad, type InsetPadOptions, PAD_PALETTE } from './inset-pad'
import type { SelectionBus, Unsubscribe } from './selection'

const TWO_PI = 2 * Math.PI

/** Dot radius as a fraction of the cell, and the pixel range it is held in. */
const DOT_FRACTION = 0.4
const DOT_MIN = 1.2
const DOT_MAX = 7

export interface GroupPadOptions extends InsetPadOptions {
  /** Rows × columns; index = row·cols + col. See `enumerationShape`. */
  shape: [rows: number, cols: number]
  /** Publish hover/selection here, and follow what others publish. */
  bus?: SelectionBus<number>
  /** Tag put on everything this pad publishes, so a listener can skip its echo. */
  source?: unknown
  /** Line of text along the top — the group's name, usually. */
  label?: string
}

/**
 * The (rows, cols) of `CurvePoints.points()`: the orders of g₁ and g₂, with a
 * missing generator counting as 1. NOT the same as `E.structure` — a cyclic
 * group has structure [1, n] but enumerates as n rows of one.
 */
export function enumerationShape(E: CurvePoints): [number, number] {
  const [g1, g2] = E.generators
  return [g1 ? E.order(g1) : 1, g2 ? E.order(g2) : 1]
}

export class GroupPad extends InsetPad {
  private readonly rows: number
  private readonly cols: number
  /** Laid out transposed: a cyclic group runs across the pad, not down it. */
  private readonly across: boolean
  private readonly bus: SelectionBus<number> | undefined
  private readonly source: unknown
  private readonly unsubscribes: Unsubscribe[] = []

  private label: string
  private colors: Float32Array | null = null
  private highlight: Set<number> | null = null
  private hovered: number | null = null
  private selected: number | null = null

  constructor(opts: GroupPadOptions) {
    const [rows, cols] = opts.shape
    const across = cols === 1 && rows > 1
    const [wide, tall] = across ? [rows, 1] : [cols, rows]
    // Half a cell of air on every side, so edge dots are not clipped.
    super({ x: [-0.5, wide - 0.5], y: [-0.5, tall - 0.5] }, opts)
    this.rows = rows
    this.cols = cols
    this.across = across
    this.bus = opts.bus
    this.source = opts.source ?? this
    this.label = opts.label ?? ''

    if (this.bus) {
      this.unsubscribes.push(
        this.bus.hover.on((value, source) => {
          if (source === this.source) return
          this.hovered = value
          this.requestDraw()
        }),
        this.bus.selected.on(
          (value, source) => {
            if (source === this.source) return
            this.selected = value
            this.requestDraw()
          },
          { immediate: true },
        ),
      )
    }
  }

  /** Per-index RGB triples in [0, 1] — exactly what geometry/style.ts produces. */
  setColors(colors: Float32Array | null): void {
    this.colors = colors
    this.requestDraw()
  }

  /** A distinguished subset (an orbit, a coset); everything else is dimmed. */
  setHighlight(indices: Iterable<number> | null): void {
    this.highlight = indices === null ? null : new Set(indices)
    this.requestDraw()
  }

  setLabel(label: string): void {
    this.label = label
    this.requestDraw()
  }

  override dispose(): void {
    for (const off of this.unsubscribes) off()
    super.dispose()
  }

  // ── interaction ───────────────────────────────────────────────────────────
  // A press selects and does not start a drag: there is nothing here to drag.
  protected override onDragStart(x: number, y: number): boolean {
    this.publish('selected', this.indexAt(x, y))
    return false
  }

  protected override onHover(x: number | null, y: number | null): void {
    this.publish('hover', x === null || y === null ? null : this.indexAt(x, y))
  }

  private publish(channel: 'hover' | 'selected', index: number | null): void {
    if (channel === 'hover') this.hovered = index
    else this.selected = index
    this.bus?.[channel].set(index, this.source)
    this.requestDraw()
  }

  /** Nearest cell to a data coordinate, or null outside the grid. */
  private indexAt(x: number, y: number): number | null {
    const [wide, tall] = this.across ? [this.rows, 1] : [this.cols, this.rows]
    const col = Math.round(x)
    const row = Math.round(this.across ? 0 : tall - 1 - y)
    if (col < 0 || col >= wide || row < 0 || row >= tall) return null
    // `y` is still checked when across: a pointer far above the strip is a miss.
    if (this.across && Math.abs(y) > 0.5) return null
    return this.across ? col : row * this.cols + col
  }

  /** Where index i is drawn, in data coordinates. */
  private cellOf(index: number): [number, number] {
    if (this.across) return [index, 0]
    const row = Math.floor(index / this.cols)
    return [index - row * this.cols, this.rows - 1 - row]
  }

  // ── drawing ───────────────────────────────────────────────────────────────
  protected override render(ctx: CanvasRenderingContext2D): void {
    const count = this.rows * this.cols
    const radius = Math.min(DOT_MAX, Math.max(DOT_MIN, DOT_FRACTION * this.transform.scale))

    for (let i = 0; i < count; i++) {
      const [cx, cy] = this.cellOf(i)
      const [px, py] = this.toPx(cx, cy)
      const dimmed = this.highlight !== null && !this.highlight.has(i)
      ctx.globalAlpha = dimmed ? 0.18 : 1
      ctx.fillStyle = this.colorAt(i)
      ctx.beginPath()
      ctx.arc(px, py, radius, 0, TWO_PI)
      ctx.fill()
    }
    ctx.globalAlpha = 1

    this.ring(ctx, this.hovered, radius + 2.5, PAD_PALETTE.faint, 1.5)
    this.ring(ctx, this.selected, radius + 3.5, PAD_PALETTE.ink, 2)

    if (this.label) this.text(ctx, this.label, 10, 14)
  }

  private ring(
    ctx: CanvasRenderingContext2D,
    index: number | null,
    radius: number,
    color: string,
    width: number,
  ): void {
    if (index === null || index < 0 || index >= this.rows * this.cols) return
    const [cx, cy] = this.cellOf(index)
    const [px, py] = this.toPx(cx, cy)
    ctx.beginPath()
    ctx.arc(px, py, radius, 0, TWO_PI)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }

  private colorAt(index: number): string {
    if (!this.colors || this.colors.length < 3 * (index + 1)) return PAD_PALETTE.handle
    const to255 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)))
    const [r, g, b] = [this.colors[3 * index]!, this.colors[3 * index + 1]!, this.colors[3 * index + 2]!]
    return `rgb(${to255(r)}, ${to255(g)}, ${to255(b)})`
  }
}
