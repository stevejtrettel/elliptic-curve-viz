/**
 * sato-tate — one curve over ℚ, reduced at every prime, and the shape those
 * reductions make.
 *
 * For each prime of good reduction count #E(F_p) = p + 1 − a_p and normalize
 * a_p/2√p into [−1, 1] by Hasse. Histogram that. Two things can happen, and the
 * demo is the difference between them:
 *
 *   • WITHOUT complex multiplication the bars converge to the semicircle
 *     (2/π)√(1 − x²) — the Sato–Tate law, a theorem since 2008–2010. It vanishes
 *     at the edges: a trace near its Hasse extreme is rare.
 *
 *   • WITH complex multiplication by an order in K, the primes split in two.
 *     The half inert in K are supersingular with a_p EXACTLY zero — half the
 *     total mass piled on a single value — and over the other half the Frobenius
 *     angle is uniform, which in x = cos θ is the arcsine law, diverging at ±1.
 *     The precise opposite of the semicircle at both the centre and the edges.
 *
 * WHY THIS CURVE FAMILY MATTERS HERE. Every piece in the gallery is a CM curve,
 * and that is the hypothesis rather than a decoration: τ comes from a quadratic
 * form of negative discriminant, which exists exactly because End(E) is an order
 * in an imaginary quadratic field. The spike at a_p = 0 is the supersingular
 * primes — the trace-zero curves, which is the a0 piece. So this histogram is a
 * portrait of the property that makes the tori drawable at all.
 *
 * NOTHING IS ASSERTED ABOUT THE CURVE YOU TYPE. Both laws are always drawn, and
 * the one the data currently supports is the solid one; the verdict below the
 * plot is the measured share of primes with a_p = 0, nothing more. In practice
 * the two hypotheses are 0.5 against about 0.005 and separate within the first
 * few hundred primes, so watching which curve the bars choose IS the detection.
 *
 * The sweep runs in time-budgeted slices under requestAnimationFrame, so the
 * histogram builds in front of you instead of appearing after a freeze.
 *
 * THE IMPORTS ARE DEEP ON PURPOSE. There is no 3D here, and both barrels reach
 * App → three.js → the studio texture set, which Vite then emits as ~12 MB of
 * PNGs this page never loads. `plot-pad` and `panel` each import nothing heavy,
 * so naming them directly is the difference between a 12 MB build and a 140 kB
 * one — which matters for a page meant to go on a website.
 */
import { PlotPad, type PlotCurve } from '@/author/plot-pad'
import { type Polynomial, parseCurveEquation, polynomialDegree } from '@/math/core'
import {
  CM_SUPERSINGULAR_DENSITY,
  cmDensity,
  normalizedTrace,
  primesUpTo,
  satoTateDensity,
  traceOverFp,
} from '@/math/finite-field'
import { ControlPanel } from '@/studio/panel'

// ── how long a slice of the sweep may hold the frame ───────────────────────
// Budgeted in TIME, not in primes: the work per prime is O(p), so a fixed count
// would be a comfortable slice at p = 100 and a dropped frame at p = 20000.
// The clock is read every CLOCK_EVERY primes because reading it per prime would
// itself dominate the small ones.
const FRAME_BUDGET_MS = 8
const CLOCK_EVERY = 16
/** Primes needed before the readout is willing to call CM either way. */
const VERDICT_AFTER = 200
/** Measured supersingular share above this reads as CM; the real gap is 0.5 vs ~0.005. */
const CM_THRESHOLD = 0.25

const SEMICIRCLE = '#e0a23c'
const ARCSINE = '#7b5ea7'

const SWEEPS: { label: string; max: number }[] = [
  { label: 'p ≤ 5 000 (~0.2 s)', max: 5000 },
  { label: 'p ≤ 20 000 (~2 s)', max: 20000 },
  { label: 'p ≤ 50 000 (~14 s)', max: 50000 },
]

// The two CM presets are the two j-invariants with a curve this simple: y² = x³ + b
// has j = 0 (CM by ℚ(√−3)) and y² = x³ + ax has j = 1728 (CM by ℚ(i)). A generic
// curve needs both coefficients nonzero, which is why the non-CM presets look busier.
const PRESETS: { label: string; f: string }[] = [
  { label: 'x³ − x — CM by ℚ(i)', f: 'x^3 - x' },
  { label: 'x³ + 1 — CM by ℚ(√−3)', f: 'x^3 + 1' },
  { label: '4x³ − 4x² − 40x − 79 — conductor 11, no CM', f: '4x^3 - 4x^2 - 40x - 79' },
  { label: 'x³ + x + 1 — no CM', f: 'x^3 + x + 1' },
]

// ── state, seeded from the URL ─────────────────────────────────────────────
const url = new URLSearchParams(location.search)
let source = url.get('f') ?? PRESETS[0]!.f
let f: Polynomial
try {
  f = parseCurveEquation(source)
} catch {
  source = PRESETS[0]!.f
  f = parseCurveEquation(source)
}
let maxPrime = Number(url.get('max') ?? SWEEPS[1]!.max)
if (!SWEEPS.some((s) => s.max === maxPrime)) maxPrime = SWEEPS[1]!.max

let primes: number[] = []
let samples = new Float64Array(0)
let cursor = 0 // how far through `primes` the sweep has walked
let taken = 0 // how many normalized traces are in `samples`
let supersingular = 0
let bad: number[] = []
let running = false
let startedAt = 0
let elapsed = 0

// ── the plot ───────────────────────────────────────────────────────────────
document.body.style.cssText = 'margin:0; background:#f2f0ec; font-family:ui-sans-serif, system-ui, sans-serif;'

const pad = new PlotPad({
  range: [-1, 1],
  bins: 40,
  ticks: [-1, -0.5, 0, 0.5, 1],
  anchor: 'center',
  size: [Math.min(900, window.innerWidth - 340), Math.min(540, window.innerHeight - 80)],
  padding: 28,
})
pad.mount(document.body)

/** Both laws, with the supported one solid. Rebuilt whenever the verdict moves. */
function curves(): PlotCurve[] {
  const cm = isCM()
  return [
    { density: satoTateDensity, color: SEMICIRCLE, label: 'Sato–Tate', muted: cm === true },
    { density: cmDensity, color: ARCSINE, label: 'CM (arcsine)', muted: cm === false },
  ]
}

/** true / false once there are enough primes to say, null while still sweeping. */
function isCM(): boolean | null {
  if (taken < VERDICT_AFTER) return null
  return supersingular / taken > CM_THRESHOLD
}

// ── the sweep ──────────────────────────────────────────────────────────────
function restart(): void {
  primes = primesUpTo(maxPrime)
  samples = new Float64Array(primes.length)
  cursor = 0
  taken = 0
  supersingular = 0
  bad = []
  elapsed = 0
  startedAt = performance.now()
  running = true
  pad.setSamples(samples, 0)
  pad.setCurves(curves())
  refresh()
  requestAnimationFrame(step)
}

function step(): void {
  if (!running) return
  const began = performance.now()
  while (cursor < primes.length) {
    for (let i = 0; i < CLOCK_EVERY && cursor < primes.length; i++) {
      const p = primes[cursor++]!
      const a = traceOverFp(p, f)
      if (a === null) {
        bad.push(p) // p = 2, or a prime dividing the conductor
        continue
      }
      if (a === 0) supersingular++
      samples[taken++] = normalizedTrace(a, p)
    }
    if (performance.now() - began > FRAME_BUDGET_MS) break
  }

  elapsed = performance.now() - startedAt
  pad.setSamples(samples, taken)
  pad.setCurves(curves())
  refresh()

  if (cursor < primes.length) requestAnimationFrame(step)
  else running = false
}

// ── panel ──────────────────────────────────────────────────────────────────
const panel = new ControlPanel({ title: 'sato-tate' })
const curveTab = panel.tab('Curve')
const viewTab = panel.tab('View')

const equationField = curveTab.textField('y² =', { value: source, placeholder: 'x^3 - x' }, (v) => {
  let parsed: Polynomial
  try {
    parsed = parseCurveEquation(v)
  } catch (e) {
    return (e as Error).message
  }
  // A cubic is required, but WHICH primes are bad is a per-prime question the
  // sweep answers on its own — so nothing else is rejected here.
  if (polynomialDegree(parsed) !== 3) return 'f must be a cubic — only cubics are elliptic curves'
  source = v
  f = parsed
  syncUrl()
  restart()
  return null
})

curveTab.dropdown(
  'Preset',
  { options: PRESETS.map((c, i) => ({ label: c.label, value: String(i) })), value: '0' },
  (v) => equationField.set(PRESETS[Number(v)]!.f), // set() commits, which restarts
)

curveTab.dropdown(
  'Sweep',
  { options: SWEEPS.map((s) => ({ label: s.label, value: String(s.max) })), value: String(maxPrime) },
  (v) => {
    maxPrime = Number(v)
    syncUrl()
    restart()
  },
)

curveTab.button('Restart', () => restart())

const progressLabel = curveTab.label('Primes')
const verdictLabel = curveTab.label('a_p = 0')
const badLabel = curveTab.label('Bad reduction')

viewTab.slider('Bins', { min: 10, max: 80, step: 2, value: pad.binCount }, (v) => {
  // Rebinning is a pass over the samples already taken — no re-sweep.
  pad.setBins(v)
  pad.setCurves(curves())
})

function refresh(): void {
  const done = cursor >= primes.length
  progressLabel.set(`${taken} of ${primes.length}${done ? ` · ${(elapsed / 1000).toFixed(1)} s` : ' …'}`)

  const share = taken === 0 ? 0 : supersingular / taken
  const cm = isCM()
  const verdict = cm === null ? 'too early to say' : cm ? 'CM' : 'no CM'
  verdictLabel.set(`${supersingular} (${(100 * share).toFixed(1)}%) — ${verdict}`)
  badLabel.set(bad.length === 0 ? 'none yet' : bad.join(', '))

  pad.setLabel(
    `y² = ${source}   ·   a_p / 2√p   ·   ${taken} primes` +
      (cm === true
        ? `   ·   supersingular at ${(100 * share).toFixed(0)}% (CM predicts ${100 * CM_SUPERSINGULAR_DENSITY}%)`
        : ''),
  )
}

function syncUrl(): void {
  const next = new URLSearchParams(location.search)
  next.set('f', source)
  next.set('max', String(maxPrime))
  history.replaceState(null, '', `${location.pathname}?${next}`)
}

panel.mount(document.body)
restart()

export {}
