/**
 * x05-comb — the elliptic surface over the modular curve X₁(5), drawn as a
 * fine-tooth COMB of its real fibers (not a solid surface). The universal curve
 * in Tate normal form
 *   ai5x1(t) = [1−t, −t, −t, 0, 0]     (y² + (1−t)·x·y − t·y = x³ − t·x²)
 * is swept over the modular parameter t; each fiber's real locus (via
 * realWeierstrassCurve) is a thin GLASS rod, tinted on a blue→green gradient
 * across the sweep, placed at depth z = t·zSpread. The four CM fibers x05pic.nb
 * highlights (X₀(11)/X₁(11) and ±5√5) are drawn thicker in solid gallery colors.
 * The notebook's bottom picture, the comb way.
 */
import * as THREE from 'three'

import { realWeierstrassCurve, type WeierstrassAi } from '@/math/elliptic'
import { colored, glass, matte } from '@/geometry'
import { App, ControlPanel, addExportControls, addStudioControls, bright, dark, paperWhite } from '@/studio'

const app = new App()
const content = new THREE.Group()
app.stage.add(content)

const ai5x1 = (t: number): WeierstrassAi => [1 - t, -t, -t, 0, 0]

const params = {
  tMin: -2,
  tMax: 2,
  teeth: 60,
  zSpread: 3, // world depth per unit of the modular parameter t
  xMax: 3, // right clip for the fiber's unbounded branch (notebook window)
  samples: 160,
  tubeR: 0.018,
  hiR: 0.05,
}

// The four fibers x05pic.nb highlights — x15pts, the X₁(5) images of four
// special X₀(5) points. Colored by what they ARE:
//   ±5√5 (disc −20 CM pair) → GLASS with an along-the-tube blue↔orange gradient,
//     the two fibers running opposite directions
//   X₀(11) → a full RAINBOW along the tube (vertex colors)
//   X₁(11) → a muted/darker rainbow that sits well under it
const A0_ORANGE = 0xe89422 // brighter
const A0_BLUE = 0x6fb0ee // brighter
const blueC = new THREE.Color(A0_BLUE)
const orangeC = new THREE.Color(A0_ORANGE)
// glass-tint gradients for the disc−20 pair — one blue→orange, the other reversed
const blueOrange = (s: number): THREE.Color => new THREE.Color().lerpColors(blueC, orangeC, s)
const orangeBlue = (s: number): THREE.Color => new THREE.Color().lerpColors(orangeC, blueC, s)
// hue = s (mod 1) so a closed oval's rainbow meets itself seamlessly at the join
const rainbow = (s: number): THREE.Color => new THREE.Color().setHSL(s % 1, 0.72, 0.5)
const mutedRainbow = (s: number): THREE.Color => new THREE.Color().setHSL(s % 1, 0.3, 0.32)

type HiColor =
  | { kind: 'solid'; hex: number }
  | { kind: 'glass'; hex: number }
  | { kind: 'grad'; at: (s: number) => THREE.Color; glass?: boolean }
interface Highlight {
  t: number
  label: string
  color: HiColor
}
const HIGHLIGHTS: Highlight[] = [
  { t: -1.1982127, label: 'X₀(11)', color: { kind: 'grad', at: rainbow } },
  { t: -1.0, label: 'X₁(11)', color: { kind: 'grad', at: mutedRainbow } },
  { t: -0.0449937, label: '+5√5 (disc −20)', color: { kind: 'grad', glass: true, at: blueOrange } },
  { t: -1.0942270, label: '−5√5 (disc −20)', color: { kind: 'grad', glass: true, at: orangeBlue } },
]

// shared vertex-color materials for the gradient tubes (opaque + glass); solids cached
const gradMat = colored(0xffffff)
gradMat.vertexColors = true
const gradGlassMat = glass(0xffffff)
gradGlassMat.vertexColors = true
gradGlassMat.transmission = 1 // fully transparent…
gradGlassMat.roughness = 0.06 // …and clearer (crisper, brighter)
const solidMats = new Map<number, THREE.Material>()
const solidMat = (hex: number): THREE.Material => {
  let m = solidMats.get(hex)
  if (!m) {
    m = colored(hex)
    solidMats.set(hex, m)
  }
  return m
}
const glassMats = new Map<number, THREE.Material>()
const glassTintMat = (hex: number): THREE.Material => {
  let m = glassMats.get(hex)
  if (!m) {
    m = glass(hex)
    glassMats.set(hex, m)
  }
  return m
}

// Palette (tunable in the Look tab). The comb teeth are GLASS whose tint runs
// blueish→greenish across the sweep; the background is a mid warm-neutral —
// enough value for pale glass to read, and distinct from the a-series' colored
// ground and the p-series' dark wall.
const look = {
  bg: 0x8f8676, // mid warm-neutral backdrop
  glassLo: 0xa9d0ec, // glass tint at t = tMin (blueish)
  glassHi: 0xa9e6cd, // glass tint at t = tMax (greenish)
}
let combMats: THREE.Material[] = [] // per-tooth glass, rebuilt (and disposed) each pass
let wallsReady = false // walls are created after the studio (below) — guard placeWalls

const clamp01 = (s: number): number => Math.max(0, Math.min(1, s))
function lerpHex(a: number, b: number, s: number): number {
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * s)
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * s)
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * s)
  return (r << 16) | (g << 8) | bl
}
/** A glass material whose tint runs blue→green as t sweeps tMin→tMax. */
function glassForT(t: number): THREE.Material {
  const s = clamp01((t - params.tMin) / (params.tMax - params.tMin))
  return glass(lerpHex(look.glassLo, look.glassHi, s))
}
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
const parseHex = (h: string): number => parseInt(h.replace(/^#/, ''), 16)

const RADIAL = 8 // tube cross-section segments (shared so gradient rings line up)

function makeTube(v: THREE.Vector3[], closed: boolean, r: number, mat: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(v, closed, 'centripetal')
  const seg = Math.min(2000, Math.max(16, v.length * 2))
  return new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, RADIAL, closed), mat)
}

/** A tube with a per-vertex color gradient down its length: at(s), s∈[0,1] along the curve. */
function makeGradientTube(
  v: THREE.Vector3[],
  closed: boolean,
  r: number,
  at: (s: number) => THREE.Color,
  mat: THREE.Material,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(v, closed, 'centripetal')
  const seg = Math.min(2000, Math.max(16, v.length * 2))
  const geo = new THREE.TubeGeometry(curve, seg, r, RADIAL, closed)
  // TubeGeometry emits (seg+1) rings of (RADIAL+1) verts; color each ring by its s.
  // NB: the path tracer reads a 4-component RGBA color attribute — an RGB (itemSize
  // 3) one renders fine in raster but comes out BLACK in trace.
  const ringVerts = RADIAL + 1
  const count = geo.attributes.position!.count
  const colors = new Float32Array(count * 4)
  for (let idx = 0; idx < count; idx++) {
    const c = at(Math.floor(idx / ringVerts) / seg)
    const o = idx * 4
    colors[o] = c.r
    colors[o + 1] = c.g
    colors[o + 2] = c.b
    colors[o + 3] = 1
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4))
  return new THREE.Mesh(geo, mat)
}

/** Draw one fiber (all its real components) at depth z, as tubes of the given material. */
function addFiber(t: number, z: number, r: number, mat: THREE.Material): void {
  for (const c of realWeierstrassCurve(ai5x1(t), { xMax: params.xMax, samples: params.samples })) {
    if (c.points.length < 2) continue
    content.add(makeTube(c.points.map(([x, y]) => new THREE.Vector3(x, y, z)), c.closed, r, mat))
  }
}

/** Draw a highlighted fiber — solid color, or a per-vertex gradient down the tube. */
function addHighlight(h: Highlight): void {
  const z = h.t * params.zSpread
  for (const c of realWeierstrassCurve(ai5x1(h.t), { xMax: params.xMax, samples: params.samples })) {
    if (c.points.length < 2) continue
    const v = c.points.map(([x, y]) => new THREE.Vector3(x, y, z))
    content.add(
      h.color.kind === 'grad'
        ? makeGradientTube(v, c.closed, params.hiR, h.color.at, h.color.glass ? gradGlassMat : gradMat)
        : makeTube(v, c.closed, params.hiR, h.color.kind === 'glass' ? glassTintMat(h.color.hex) : solidMat(h.color.hex)),
    )
  }
}

function rebuild(): void {
  for (const c of [...content.children]) {
    content.remove(c)
    ;(c as THREE.Mesh).geometry?.dispose()
  }
  for (const m of combMats) m.dispose() // the highlight mats are shared → not disposed
  combMats = []
  const span = params.tMax - params.tMin
  for (let i = 0; i < params.teeth; i++) {
    const t = params.tMin + (span * i) / Math.max(1, params.teeth - 1)
    const mat = glassForT(t)
    combMats.push(mat)
    addFiber(t, t * params.zSpread, params.tubeR, mat)
  }
  for (const h of HIGHLIGHTS) addHighlight(h)
  if (wallsReady) placeWalls()
  app.invalidate()
}

// ── panel ─────────────────────────────────────────────────────────────────
const panel = new ControlPanel({ title: 'X₁(5) comb · elliptic surface over the modular curve' })

const comb = panel.tab('Comb')
comb.slider('teeth', { min: 5, max: 160, step: 1, value: params.teeth }, (v) => {
  params.teeth = v
  rebuild()
})
comb.slider('t min', { min: -4, max: 0, step: 0.05, value: params.tMin }, (v) => {
  params.tMin = v
  rebuild()
})
comb.slider('t max', { min: -1, max: 4, step: 0.05, value: params.tMax }, (v) => {
  params.tMax = v
  rebuild()
})
comb.slider('depth spread', { min: 0.5, max: 8, step: 0.1, value: params.zSpread }, (v) => {
  params.zSpread = v
  rebuild()
})
comb.slider('branch clip xMax', { min: 1, max: 6, step: 0.1, value: params.xMax }, (v) => {
  params.xMax = v
  rebuild()
})
comb.slider('tube radius', { min: 0.005, max: 0.06, step: 0.002, value: params.tubeR }, (v) => {
  params.tubeR = v
  rebuild()
})
comb.slider('highlight radius', { min: 0.02, max: 0.12, step: 0.005, value: params.hiR }, (v) => {
  params.hiR = v
  rebuild()
})
comb.slider('samples / fiber', { min: 40, max: 320, step: 20, value: params.samples }, (v) => {
  params.samples = v
  rebuild()
})
comb.button('Reframe', () => {
  app.frame({ azimuth: 1.15, elevation: 0.32, fill: 0.8 })
  placeWalls()
})
comb.button('Path trace', () => {
  app.mode = app.mode === 'trace' ? 'live' : 'trace'
  app.invalidate()
})

// build the comb FIRST, so the studio's lights (positioned in units of the stage
// radius) scale to the REAL scene extent — otherwise they sit far too low.
rebuild()

// mid-neutral backdrop over the bright paper environment (glass needs some value
// to read). Extra transmission bounces for the stacked glass rods.
let studioHandle = app.setStudio(paperWhite)
app.setBackground(look.bg)
app.trace.transmissiveBounces = 20

// Contrast over wash: a strong RAISED key, a DIM fill, and a RESTRAINED
// environment. The bright white paper environment is what flattens the glass
// into a uniform haze, so we pull it (and the fill) well down and let the key
// do the modeling. Exposure eased back a touch too.
const keyIdx = studioHandle.spec.lights.findIndex((s) => s.role === 'key')
const keyLight = keyIdx >= 0 ? (studioHandle.lights[keyIdx] as THREE.SpotLight) : null
const keyBaseY = keyLight ? keyLight.position.y : 1
const keyBaseI = keyLight ? keyLight.intensity : 5
if (keyLight) {
  keyLight.position.y = keyBaseY * 1.4
  keyLight.intensity = keyBaseI * 1.1
}
const fillIdx = studioHandle.spec.lights.findIndex((s) => s.role === 'fill')
const fillLight = fillIdx >= 0 ? studioHandle.lights[fillIdx] : null
const fillBaseI = fillLight ? fillLight.intensity : 2
if (fillLight) fillLight.intensity = fillBaseI * 0.4
app.scene.environmentIntensity = 0.55
app.renderer.toneMappingExposure = 0.9
// floating look: floor off by default — the back + left walls stay
if (studioHandle.floor) studioHandle.floor.visible = false

// one big backdrop wall on the −z side (reads as "right" from this camera), same
// material/color as the studio floor → the Background picker recolors it too.
const wallMat = (): THREE.Material => (studioHandle.floor?.material as THREE.Material) ?? matte(look.bg)
const backWall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wallMat())
backWall.receiveShadow = true
app.scene.add(backWall)
function placeWalls(): void {
  const b = app.stageBounds()
  const r = Math.max(b.radius, 1)
  const S = r * 18 // one large backdrop plane
  backWall.material = wallMat()
  backWall.position.set(b.center.x, b.center.y, b.center.z - r * 1.25)
  backWall.scale.set(S, S, 1)
  app.invalidate()
}
wallsReady = true

// Look: background, glass gradient, floor toggle, key-light height/intensity.
const lookTab = panel.tab('Look')
lookTab.color('Background', hex(look.bg), (h) => {
  look.bg = parseHex(h)
  app.setBackground(look.bg)
})
lookTab.color('Glass · t min (blue)', hex(look.glassLo), (h) => {
  look.glassLo = parseHex(h)
  rebuild()
})
lookTab.color('Glass · t max (green)', hex(look.glassHi), (h) => {
  look.glassHi = parseHex(h)
  rebuild()
})
lookTab.toggle('Floor', false, (on) => {
  if (studioHandle.floor) studioHandle.floor.visible = on
  app.invalidate()
})
lookTab.slider('Key light height', { min: 0.5, max: 4, step: 0.05, value: 1.4 }, (v) => {
  if (keyLight) keyLight.position.y = keyBaseY * v
  app.invalidate()
})
lookTab.slider('Key light intensity', { min: 1, max: 16, step: 0.5, value: keyBaseI * 1.1 }, (v) => {
  if (keyLight) keyLight.intensity = v
  app.invalidate()
})
lookTab.slider('Fill light', { min: 0, max: 3, step: 0.05, value: fillBaseI * 0.4 }, (v) => {
  if (fillLight) fillLight.intensity = v
  app.invalidate()
})
lookTab.slider('Environment', { min: 0, max: 1.2, step: 0.05, value: 0.55 }, (v) => {
  app.scene.environmentIntensity = v
  app.invalidate()
})
lookTab.slider('Exposure', { min: 0.4, max: 1.6, step: 0.05, value: 0.9 }, (v) => {
  app.renderer.toneMappingExposure = v
  app.invalidate()
})

addStudioControls(panel, app, studioHandle, {
  renderName: 'x05-comb',
  studios: [paperWhite, bright, dark],
  onStudioChange: (h) => {
    studioHandle = h
    app.setBackground(look.bg)
    if (studioHandle.floor) studioHandle.floor.visible = false
  },
})
addExportControls(panel, app, { renderName: 'x05-comb' })
panel.mount(document.body)

app.frame({ azimuth: 1.15, elevation: 0.32, fill: 0.8 })
placeWalls()
app.start()

export {}
