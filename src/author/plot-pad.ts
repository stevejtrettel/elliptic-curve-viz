/**
 * PlotPad — a histogram of samples with predicted densities laid over it.
 *
 * Built for the Sato–Tate picture, where the whole content is a comparison: do
 * these normalized traces follow the semicircle, or the arcsine? So the pad is
 * shaped around making bars and predictions COMMENSURABLE rather than around
 * plotting in general.
 *
 * BARS ARE DENSITIES, not counts: height = (count in bin)/(total · bin width).
 * Counts would rescale the picture every frame as a sweep accumulates and would
 * not be comparable to a density curve at all; densities converge, so the bars
 * settle onto the prediction while the sweep runs and the y-axis stops moving.
 *
 * PREDICTIONS ARE SAMPLED AT BIN CENTRES, and drawn as a polyline through those
 * points rather than as a smooth curve. This is the honest comparison — each
 * vertex says "this is what that bar should be" — and it has a practical
 * consequence: a density with a pole (the arcsine diverges at ±1) never has to
 * be clipped, because a bin centre is never at the pole.
 *
 * THE Y-AXIS IS SET BY THE PREDICTION, not by the data, and that is deliberate.
 * A distribution with an atom in it — the CM law puts half its mass at exactly
 * a_p = 0 — produces one bar many times taller than everything else, and
 * scaling to fit it would flatten the shape that the rest of the picture is
 * about. Instead the overflowing bar is drawn to the top, capped with a break
 * mark, and labelled with the share of the samples it actually holds. You see
 * both the spike and the shape, and neither is a lie about the other.
 */
import { InsetPad, type InsetPadOptions, PAD_PALETTE } from './inset-pad'
import type { SelectionBus, Unsubscribe } from './selection'

/** Headroom over the tallest predicted bin, so the curve is not against the lid. */
const Y_HEADROOM = 1.25
/** Same, when there is no prediction and the data has to set the scale itself. */
const Y_HEADROOM_BARE = 1.15

/**
 * Bin `count` values of `values` into `bins` buckets across `range`.
 *
 * Split out from the pad because it is the arithmetic — the part worth testing
 * without a browser. The range is CLOSED at the top: a sample sitting exactly at
 * the far end belongs to the last bin, not to one past it. That matters here,
 * where the samples are a_p/2√p and Hasse makes ±1 attainable rather than a
 * limit that is never reached.
 */
export function histogram(
  values: ArrayLike<number>,
  count: number,
  range: [number, number],
  bins: number,
  into?: Float64Array,
): Float64Array {
  const out = into && into.length === bins ? into : new Float64Array(bins)
  out.fill(0)
  const width = (range[1] - range[0]) / bins
  for (let i = 0; i < count; i++) {
    const at = Math.floor((values[i]! - range[0]) / width)
    out[at < 0 ? 0 : at >= bins ? bins - 1 : at]! += 1
  }
  return out
}

export interface PlotCurve {
  /** Evaluated at bin centres only, so a pole between centres is harmless. */
  density: (x: number) => number
  color: string
  label?: string
  /** Drawn faint and dashed — a prediction the data does not currently support. */
  muted?: boolean
}

export interface PlotPadOptions extends InsetPadOptions {
  /** The x range the histogram covers. Samples outside it are clamped in. */
  range: [number, number]
  /** Initial bin count. */
  bins: number
  /** Publishes the bin under the pointer, and follows what others publish. */
  bus?: SelectionBus<number>
  source?: unknown
  /** Line of text along the top. */
  label?: string
  /** Tick positions in data coordinates. */
  ticks?: number[]
  barColor?: string
}

export class PlotPad extends InsetPad {
  private readonly range: [number, number]
  private readonly ticks: number[]
  private readonly barColor: string
  private readonly bus: SelectionBus<number> | undefined
  private readonly source: unknown
  private readonly unsubscribes: Unsubscribe[] = []

  private bins: number
  private counts: Float64Array
  private total = 0
  private samples: ArrayLike<number> = []
  private sampleCount = 0
  private curves: PlotCurve[] = []
  private label: string
  private hovered: number | null = null
  private yMax = 1

  constructor(opts: PlotPadOptions) {
    super({ x: opts.range, y: [0, 1] }, opts)
    this.range = opts.range
    this.bins = Math.max(1, Math.floor(opts.bins))
    this.counts = new Float64Array(this.bins)
    this.ticks = opts.ticks ?? []
    this.barColor = opts.barColor ?? PAD_PALETTE.handle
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
      )
    }
  }

  /** The first `count` entries of `values` are the live samples. */
  setSamples(values: ArrayLike<number>, count: number): void {
    this.samples = values
    this.sampleCount = count
    this.rebin()
  }

  setBins(bins: number): void {
    this.bins = Math.max(1, Math.floor(bins))
    this.counts = new Float64Array(this.bins)
    this.rebin()
  }

  setCurves(curves: PlotCurve[]): void {
    this.curves = curves
    this.rescale()
    this.requestDraw()
  }

  setLabel(label: string): void {
    this.label = label
    this.requestDraw()
  }

  get binCount(): number {
    return this.bins
  }

  /** The half-open interval [lo, hi) that bin i covers. */
  binRange(i: number): [number, number] {
    const w = this.binWidth
    return [this.range[0] + i * w, this.range[0] + (i + 1) * w]
  }

  /** How many samples landed in bin i. */
  countIn(i: number): number {
    return this.counts[i] ?? 0
  }

  override dispose(): void {
    for (const off of this.unsubscribes) off()
    super.dispose()
  }

  private get binWidth(): number {
    return (this.range[1] - this.range[0]) / this.bins
  }

  private rebin(): void {
    this.counts = histogram(this.samples, this.sampleCount, this.range, this.bins, this.counts)
    this.total = this.sampleCount
    this.rescale()
    this.requestDraw()
  }

  /** Density of bin i: what makes bars and predictions the same kind of thing. */
  private densityIn(i: number): number {
    if (this.total === 0) return 0
    return this.counts[i]! / (this.total * this.binWidth)
  }

  private centreOf(i: number): number {
    return this.range[0] + (i + 0.5) * this.binWidth
  }

  private rescale(): void {
    let predicted = 0
    for (const curve of this.curves) {
      for (let i = 0; i < this.bins; i++) {
        const v = curve.density(this.centreOf(i))
        if (Number.isFinite(v) && v > predicted) predicted = v
      }
    }
    if (predicted > 0) {
      this.yMax = Y_HEADROOM * predicted
    } else {
      let observed = 0
      for (let i = 0; i < this.bins; i++) observed = Math.max(observed, this.densityIn(i))
      this.yMax = Y_HEADROOM_BARE * (observed || 1)
    }
    this.setFrame({ x: this.range, y: [0, this.yMax] })
  }

  // ── interaction ───────────────────────────────────────────────────────────
  protected override onHover(x: number | null): void {
    const bin = x === null ? null : this.binAt(x)
    this.hovered = bin
    this.bus?.hover.set(bin, this.source)
    this.requestDraw()
  }

  protected override onDragStart(x: number): boolean {
    this.bus?.selected.set(this.binAt(x), this.source)
    return false
  }

  private binAt(x: number): number | null {
    if (x < this.range[0] || x > this.range[1]) return null
    const at = Math.floor((x - this.range[0]) / this.binWidth)
    return at >= this.bins ? this.bins - 1 : at
  }

  // ── drawing ───────────────────────────────────────────────────────────────
  protected override render(ctx: CanvasRenderingContext2D): void {
    this.drawBars(ctx)
    this.drawCurves(ctx)
    this.drawAxis(ctx)
    this.drawLegend(ctx)
    if (this.label) this.text(ctx, this.label, 12, 16)
    if (this.hovered !== null) this.drawReadout(ctx, this.hovered)
  }

  private drawBars(ctx: CanvasRenderingContext2D): void {
    const [baseX, baseY] = this.toPx(this.range[0], 0)
    const [endX] = this.toPx(this.range[1], 0)
    const barWidth = (endX - baseX) / this.bins

    for (let i = 0; i < this.bins; i++) {
      const density = this.densityIn(i)
      if (density === 0) continue
      const clipped = density > this.yMax
      const [, topY] = this.toPx(0, Math.min(density, this.yMax))
      const left = baseX + i * barWidth

      ctx.fillStyle = this.barColor
      ctx.globalAlpha = i === this.hovered ? 1 : 0.72
      ctx.fillRect(left + 0.5, topY, Math.max(1, barWidth - 1), baseY - topY)
      ctx.globalAlpha = 1

      if (clipped) this.drawBreak(ctx, left, barWidth, topY, this.counts[i]! / this.total)
    }
  }

  /**
   * A bar that ran off the top, marked as broken rather than simply touching
   * the lid — with the share of the samples it holds, since that number is the
   * thing the height can no longer show.
   */
  private drawBreak(ctx: CanvasRenderingContext2D, left: number, width: number, topY: number, share: number): void {
    const w = Math.max(1, width - 1)
    ctx.strokeStyle = PAD_PALETTE.paper
    ctx.lineWidth = 2
    for (const dy of [3, 7]) {
      ctx.beginPath()
      ctx.moveTo(left + 0.5, topY + dy + 2)
      ctx.lineTo(left + 0.5 + w, topY + dy - 2)
      ctx.stroke()
    }
    ctx.fillStyle = PAD_PALETTE.ink
    ctx.font = '10px ui-monospace, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`${(100 * share).toFixed(0)}%`, left + width / 2, topY - 4)
    ctx.textAlign = 'left'
  }

  private drawCurves(ctx: CanvasRenderingContext2D): void {
    for (const curve of this.curves) {
      ctx.beginPath()
      let started = false
      for (let i = 0; i < this.bins; i++) {
        const v = curve.density(this.centreOf(i))
        if (!Number.isFinite(v)) continue
        const [px, py] = this.toPx(this.centreOf(i), Math.min(v, this.yMax))
        if (started) ctx.lineTo(px, py)
        else {
          ctx.moveTo(px, py)
          started = true
        }
      }
      ctx.strokeStyle = curve.color
      ctx.lineWidth = curve.muted ? 1.25 : 2.25
      ctx.globalAlpha = curve.muted ? 0.45 : 1
      ctx.setLineDash(curve.muted ? [4, 4] : [])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }
  }

  private drawAxis(ctx: CanvasRenderingContext2D): void {
    const [x0, y0] = this.toPx(this.range[0], 0)
    const [x1] = this.toPx(this.range[1], 0)
    ctx.strokeStyle = PAD_PALETTE.ink
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y0)
    ctx.stroke()

    ctx.fillStyle = PAD_PALETTE.faint
    ctx.font = '10px ui-monospace, Menlo, monospace'
    ctx.textAlign = 'center'
    for (const t of this.ticks) {
      const [px] = this.toPx(t, 0)
      ctx.beginPath()
      ctx.moveTo(px, y0)
      ctx.lineTo(px, y0 + 4)
      ctx.strokeStyle = PAD_PALETTE.faint
      ctx.stroke()
      ctx.fillText(String(t), px, y0 + 15)
    }
    ctx.textAlign = 'left'
  }

  private drawLegend(ctx: CanvasRenderingContext2D): void {
    const labelled = this.curves.filter((c) => c.label)
    ctx.font = '10px ui-monospace, Menlo, monospace'
    ctx.textAlign = 'right'
    labelled.forEach((curve, i) => {
      const y = 16 + i * 14
      ctx.globalAlpha = curve.muted ? 0.5 : 1
      ctx.fillStyle = curve.color
      ctx.fillRect(this.width - 24, y - 8, 14, 3)
      ctx.fillStyle = PAD_PALETTE.ink
      ctx.fillText(curve.label!, this.width - 30, y - 4)
      ctx.globalAlpha = 1
    })
    ctx.textAlign = 'left'
  }

  private drawReadout(ctx: CanvasRenderingContext2D, bin: number): void {
    const [lo, hi] = this.binRange(bin)
    const n = this.counts[bin] ?? 0
    const share = this.total === 0 ? 0 : (100 * n) / this.total
    this.text(ctx, `[${lo.toFixed(3)}, ${hi.toFixed(3)})  ${n}  (${share.toFixed(1)}%)`, 12, this.height - 8)
  }
}
