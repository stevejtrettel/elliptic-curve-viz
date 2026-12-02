/**
 * elliptic-fp — TYPE an elliptic curve y² = f(x) and a prime p, and see its
 * points in P²(F_p): the p² affine cells laid flat on the xz-grid, plus the one
 * point at infinity O = [0:1:0] riding just off the edge (DESIGN.md §5.1's
 * F_p×F_p view).
 *
 * The picture is exact, not a sample. Homogenizing y² = f(x) for a cubic f
 * gives Y²Z = c₃X³ + c₂X²Z + c₁XZ² + c₀Z³, which meets Z = 0 only where
 * c₃X³ = 0 — so the affine patch together with that single O IS the curve, and
 * O is drawn in its own color rather than hidden inside the point list.
 *
 * ACROSS PRIMES the frame is fixed and the grid is scaled to fit it
 * (fittedGridEmbedding), so raising p densifies the picture instead of growing
 * it, and the point radius falls off as 1/√p to match. p = 5 reads as countable
 * dots; p ≈ 1000 reads as texture. The two lattice decorations are the only
 * things that cost more than O(p) — the background lattice is p²+p+1 spheres
 * and the grid lines are 2p tubes — so each switches off above its own prime.
 *
 * Shareable: ?p=101&f=x^3-x sets the curve, and the URL tracks what you type.
 *
 * A hand-wired demo in the one-lift style: read top to bottom.
 */
import { type Polynomial, parseCurveEquation } from '@/math/core'
import {
  FiniteField,
  POINT_AT_INFINITY,
  ProjectivePlane,
  fittedGridEmbedding,
  isPrime,
  ySquaredCubic,
} from '@/math/finite-field'
import { ProjectivePlaneMesh, colored, glass } from '@/geometry'
import { App, ControlPanel, paperWhite, saveScreenshot } from '@/studio'

// ── the picture's fixed frame, and what scales inside it ───────────────────
const FRAME = 3 // world half-width of the affine patch, at every p
const HALO_GAP = 0.6 // world gap from the patch corners out to O
/** Auto point radius ≈ a fraction of the mean spacing between the ~p curve
 *  points spread over the frame (2·FRAME/√p), so dots never merge as p grows. */
const RADIUS_AT_P = (p: number) => (0.3 * FRAME) / Math.sqrt(p)
const INFINITY_BOOST = 1.35 // O is drawn slightly larger — it is one point, not p
/** Grid-line tube radius as a fraction of the auto point radius, so the lattice
 *  keeps the same weight against the dots at every p. */
const GRIDLINE_FRACTION = 0.08

/** Decorations that cost more than O(p), each capped where it stops being sane. */
const BACKGROUND_MAX_P = 151 // p²+p+1 spheres (one instanced draw, but 23k at 151)
const GRIDLINES_MAX_P = 41 // 2p separate tubes
const MAX_P = 5000 // ~p spheres in one instanced draw; the solve itself is O(p)

// ── presets: a starting point, not a curated collection ────────────────────
const PRESETS: { label: string; p: number; f: string }[] = [
  { label: 'x³ + x + 1 over F₅', p: 5, f: 'x^3 + x + 1' },
  { label: 'x³ − x over F₁₃', p: 13, f: 'x^3 - x' },
  { label: 'x³ + 1 over F₃₁', p: 31, f: 'x^3 + 1' },
  { label: 'x³ − x over F₁₀₁', p: 101, f: 'x^3 - x' },
  { label: 'x³ + x + 1 over F₂₅₁', p: 251, f: 'x^3 + x + 1' },
  { label: 'x³ + x + 1 over F₁₀₂₁', p: 1021, f: 'x^3 + x + 1' },
  { label: 'x³ − x over F₄₉₉₉', p: 4999, f: 'x^3 - x' },
  { label: 'x³ over F₁₁ (cusp)', p: 11, f: 'x^3' },
]

// ── state, seeded from the URL ─────────────────────────────────────────────
const url = new URLSearchParams(location.search)
let source = url.get('f') ?? PRESETS[0]!.f
let p = Number(url.get('p') ?? PRESETS[0]!.p)
let f: Polynomial
try {
  f = parseCurveEquation(source)
} catch {
  // A hand-edited or truncated link must not leave a blank page.
  source = PRESETS[0]!.f
  f = parseCurveEquation(source)
}
if (!isPrime(p) || p === 2 || p > MAX_P) p = PRESETS[0]!.p
let sizeScale = 1
let showInfinity = true
let gridLines = true
let background = false

const affineMat = colored(0x2f6fd0)
const infinityMat = colored(0xe0a23c)
const bgMat = glass()

// ── the scene ──────────────────────────────────────────────────────────────
const app = new App()
let mesh: ProjectivePlaneMesh | null = null

/** Rebuild the scene; returns an error message if (p, f) is not a curve. */
function rebuild(): string | null {
  if (mesh) {
    app.stage.remove(mesh)
    mesh.dispose()
    mesh = null
  }

  let curve
  try {
    curve = ySquaredCubic(p, f)
  } catch (e) {
    // Reachable without either field being invalid on its own: "5x³ + 1" is a
    // cubic until p = 5 makes its leading coefficient vanish. So the failure
    // belongs to the PAIR, and the caller decides which field wears it.
    const message = (e as Error).message
    report(null, message)
    app.invalidate()
    return message
  }

  const radius = RADIUS_AT_P(p) * sizeScale
  const plane = new ProjectivePlane(new FiniteField(p), fittedGridEmbedding(p, FRAME, HALO_GAP))
  mesh = new ProjectivePlaneMesh(plane, {
    layers: [
      { points: curve.affinePoints(), material: affineMat, radius },
      ...(showInfinity
        ? [{ points: [POINT_AT_INFINITY], material: infinityMat, radius: radius * INFINITY_BOOST }]
        : []),
    ],
    background: background && p <= BACKGROUND_MAX_P,
    bgMaterial: bgMat,
    bgRadius: radius * 0.45,
    showGridLines: gridLines && p <= GRIDLINES_MAX_P,
    gridLineRadius: RADIUS_AT_P(p) * GRIDLINE_FRACTION,
  })
  app.stage.add(mesh)
  report(curve, null)
  app.invalidate()
  return null
}

// ── panel ──────────────────────────────────────────────────────────────────
const panel = new ControlPanel({ title: 'elliptic-fp' })
const curveTab = panel.tab('Curve')
const viewTab = panel.tab('View')
const renderTab = panel.tab('Render')

const equationField = curveTab.textField('y² =', { value: source, placeholder: 'x^3 + x + 1' }, (v) => {
  let parsed: Polynomial
  try {
    parsed = parseCurveEquation(v)
  } catch (e) {
    return (e as Error).message
  }
  source = v
  f = parsed
  syncUrl()
  return rebuild()
})

const primeField = curveTab.textField('Prime p', { value: String(p), placeholder: '5' }, (v) => {
  const n = Number(v.trim())
  if (!Number.isInteger(n)) return 'p must be a whole number'
  if (n === 2) return 'over F₂ every y² = f(x) is singular — squaring is a bijection'
  if (!isPrime(n)) return `${n} is not prime`
  if (n > MAX_P) return `p ≤ ${MAX_P} here`
  p = n
  syncUrl()
  syncLimits()
  // The prime itself is fine; if the pair fails it is the equation that has to
  // change, so the message lands there.
  equationField.setError(rebuild())
  return null
})

curveTab.dropdown(
  'Preset',
  { options: PRESETS.map((c, i) => ({ label: c.label, value: String(i) })), value: '0' },
  (v) => {
    const preset = PRESETS[Number(v)]!
    primeField.set(String(preset.p)) // set() commits, so this rebuilds…
    equationField.set(preset.f) // …and so does this, with the new p already in
  },
)

viewTab.slider('Point size', { min: 0.25, max: 3, step: 0.05, value: sizeScale }, (v) => {
  sizeScale = v
  rebuild()
})
viewTab.toggle('Point at infinity', showInfinity, (v) => {
  showInfinity = v
  rebuild()
})
const gridToggle = viewTab.toggle('Grid lines', gridLines, (v) => {
  gridLines = v
  rebuild()
})
const backgroundToggle = viewTab.toggle('Background lattice', background, (v) => {
  background = v
  rebuild()
})

/** Grey out the decorations p has outgrown, saying which prime they stop at. */
function syncLimits(): void {
  gridToggle.setEnabled(p <= GRIDLINES_MAX_P)
  gridToggle.setLabel(p <= GRIDLINES_MAX_P ? 'Grid lines' : `Grid lines (p ≤ ${GRIDLINES_MAX_P})`)
  backgroundToggle.setEnabled(p <= BACKGROUND_MAX_P)
  backgroundToggle.setLabel(
    p <= BACKGROUND_MAX_P ? 'Background lattice' : `Background lattice (p ≤ ${BACKGROUND_MAX_P})`,
  )
}

// ── the readout, on the Curve tab under what produced it ───────────────────
const countLabel = curveTab.label('Points')
const statusLabel = curveTab.label('Status')

function report(curve: ReturnType<typeof ySquaredCubic> | null, error: string | null): void {
  if (!curve) {
    countLabel.set('—')
    statusLabel.set(error ?? '—')
    return
  }
  // The count is the affine solutions plus O — the whole curve, not a sample.
  countLabel.set(String(curve.points().length))
  statusLabel.set(curve.singular ? 'singular (f has a repeated root)' : 'smooth')
}

/** Keep the address bar equal to what is drawn, so any view can be linked. */
function syncUrl(): void {
  const next = new URLSearchParams(location.search)
  next.set('p', String(p))
  next.set('f', source)
  history.replaceState(null, '', `${location.pathname}?${next}`)
}

// ── Render: the few knobs a finished picture needs ─────────────────────────
// Hand-wired rather than addStudioControls, which offers the whole studio rig
// (picker, per-light sliders, backdrop, trace quality, export). This demo has
// one look; the knobs left are the ones that change the picture you save.
const samplesLabel = renderTab.label('Samples', '—')
renderTab.toggle('Path trace', false, (on) => {
  app.mode = on ? 'trace' : 'live'
  if (!on) samplesLabel.set('—')
})
app.trace.onProgress = (s) => samplesLabel.set(String(s))

renderTab.slider(
  'Exposure',
  { min: 0.2, max: 3, step: 0.05, value: app.renderer.toneMappingExposure },
  (v) => {
    app.renderer.toneMappingExposure = v
  },
)
renderTab.button('Screenshot', () => void saveScreenshot(app, 'elliptic-fp.png'))

// ── studio, camera, go (the studio supplies the matte floor) ────────────────
app.setStudio(paperWhite)
panel.mount(document.body)

syncLimits()
rebuild()
// Straight down on the patch, x across the screen and the F_p rows and columns
// square to the frame — the grid read as a figure on a page, before you orbit it.
// Azimuth 0 puts +x on the screen's horizontal; the elevation stops a hair short
// of π/2 because a camera exactly on its own up axis has no defined orientation
// (it would be free to land at any rotation).
app.frame({ azimuth: 0, elevation: Math.PI / 2 - 0.02, fill: 0.95 })
app.start()

export {}
