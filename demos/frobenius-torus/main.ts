/**
 * frobenius-torus — the points of a CM elliptic curve over F_{p^k}, on its
 * Hopf torus in S³.
 *
 * Pick a curve (one of five small CM discriminants) and a field F_{p^k}. The
 * points E(F_{p^k}) = ker(Mᵏ − I) are computed exactly and laid on the flat
 * torus ℂ/Λ of the curve's own lattice, which Pinkall's construction rolls up
 * isometrically into S³; the picture is its stereographic projection.
 *
 * Colour is the field of definition: the smallest F_{p^d} (d | k) containing
 * the point. Colours are fixed per d, so the F_p points keep their colour as
 * the field grows, and the smaller fields' points are drawn larger. Clicking a
 * point shows its Frobenius orbit — d points, joined in order; on the flat
 * torus Frobenius is multiplication by the complex number π, so the orbit is
 * an honest polygon of the CM action.
 *
 * Gallery demo; house style from ../_gallery/house.
 * URL: ?curve=<0..4>&k=<1..6>&look=dark&select=<index> (select: stills only).
 */
import * as THREE from 'three'

import type { CurveData } from '@/math/arithmetic'
import { Complex, type Vec3 } from '@/math/core'
import { App } from '@/studio/app'

import {
  Balls, type CurveTorus, type PlacedPoints, clearGroup, curveTorus, flatSpacing, nearestTranslate, onPick, placePoints, pointKey, torusGeometry, tubeAlong,
} from '../_gallery/curve-torus'
import {
  addBar, cellsFor, glossyMaterial, installHouseStyle, latticeTexture, lookFromUrl, oklchColor, oklchCss, palette, studioFor,
} from '../_gallery/house'

const LOOK = lookFromUrl()
const P = palette(LOOK)
const DARK = LOOK === 'dark'
const params = new URLSearchParams(location.search)
/** Stereographic pole: 'far' (most even projection) or 'fold' (the roll-up demos' pole). */
const POLE = params.get('pole') === 'fold' ? 'fold' : 'far'

// ── the curves ─────────────────────────────────────────────────────────────

const curve = (p: number, trace: number, a: number, b: number, c: number): CurveData =>
  ({ p: BigInt(p), trace: BigInt(trace), sign: 1, form: { a: BigInt(a), b: BigInt(b), c: BigInt(c) } })

/** Five small CM curves (data/curves.json), with the largest k that stays under ~17k points. */
const CURVES = [
  { disc: -3, data: curve(7, 5, 1, 1, 1), maxK: 5 },
  { disc: -4, data: curve(5, 4, 1, 0, 1), maxK: 6 },
  { disc: -7, data: curve(11, 4, 1, 1, 2), maxK: 4 },
  { disc: -8, data: curve(11, 6, 1, 0, 2), maxK: 4 },
  { disc: -11, data: curve(5, 3, 1, 1, 3), maxK: 6 },
]

// ── inks: one per field of definition, fixed across k ─────────────────────

const DEGREE_INK: Record<number, [number, number, number]> = {
  1: [0.57, 0.21, 27], //   crimson — F_p
  2: [0.74, 0.16, 68], //   amber
  3: [0.58, 0.15, 160], //  green
  4: [0.5, 0.18, 300], //   violet
  5: [0.6, 0.13, 220], //   blue
  6: [0.42, 0.13, 262], //  navy
}
const inkOf = (d: number) => DEGREE_INK[d] ?? [0.45, 0.1, 260]
const DIM = DARK ? oklchColor(0.42, 0.01, 80) : oklchColor(0.82, 0.012, 80)
const TORUS_INKS = DARK
  ? { a: oklchCss(0.36, 0.02, 75), b: oklchCss(0.44, 0.02, 85), hue: 80 }
  : { a: oklchCss(0.87, 0.028, 78), b: oklchCss(0.94, 0.02, 88), hue: 80 }

/** F_{p^d} as HTML. */
const fieldHtml = (p: number, d: number) => `F<sub>${p}${d > 1 ? `<sup>${d}</sup>` : ''}</sub>`

// ── page ───────────────────────────────────────────────────────────────────

installHouseStyle(LOOK)
document.title = 'Elliptic curves on the Hopf torus'

const css = document.createElement('style')
css.textContent = `
  .ft-card { position: fixed; right: 28px; top: 24px; padding: 14px 18px; border-radius: 14px; min-width: 210px;
    font: 400 13px/1.5 'IBM Plex Sans', 'Helvetica Neue', sans-serif; color: ${P.ink}; }
  .ft-card h2 { margin: 0 0 2px; font: italic 18px/1.3 'EB Garamond', Georgia, serif; font-weight: 400; }
  .ft-card .sub { color: ${P.secondary}; font-size: 12px; margin-bottom: 8px; }
  .ft-card .cap { margin: 0 0 2px; font-size: 11px; letter-spacing: 0.02em; }
  .ft-row { display: flex; align-items: center; gap: 8px; }
  .ft-row .n { margin-left: auto; color: ${P.secondary}; font-variant-numeric: tabular-nums; padding-left: 14px; }
  .ft-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .ft-sel { margin-top: 8px; padding-top: 8px; border-top: 1px solid ${P.border}; max-width: 230px; color: ${P.ink}; }
  .ft-sel:empty { display: none; }
  sub { font-size: 0.75em; line-height: 0; } sub sup { font-size: 0.85em; vertical-align: 0.55em; }
  .g-chip:disabled { opacity: 0.35; cursor: default; }
  @media (max-width: 640px) {
    .ft-card { left: 16px; right: auto; top: auto; bottom: 132px; padding: 10px 14px; min-width: 0; font-size: 12px; }
    .ft-card h2 { font-size: 16px; } .ft-sel { max-width: 200px; } }
`
document.head.appendChild(css)

const card = document.createElement('div')
card.className = 'ft-card g-card'
document.body.appendChild(card)
const cardHead = document.createElement('div')
const legend = document.createElement('div')
const selLine = document.createElement('div')
selLine.className = 'ft-sel'
card.append(cardHead, legend, selLine)

const bar = addBar()
const label = (t: string) => bar.appendChild(Object.assign(document.createElement('span'), { className: 'g-label', textContent: t }))
label('disc')
const curveChips = CURVES.map((c, i) => {
  const b = document.createElement('button')
  b.className = 'g-chip'
  b.textContent = `−${-c.disc}`
  b.onclick = () => setCurve(i)
  bar.appendChild(b)
  return b
})
bar.appendChild(Object.assign(document.createElement('div'), { className: 'g-sep' }))
const fieldChips = [1, 2, 3, 4, 5, 6].map((k) => {
  const b = document.createElement('button')
  b.className = 'g-chip'
  b.onclick = () => setK(k)
  bar.appendChild(b)
  return b
})

// ── scene ──────────────────────────────────────────────────────────────────

const app = new App()
app.setStudio(studioFor(LOOK))
if (LOOK === 'paper') app.setBackground(0xf7f5f0)

const torusMaterial = glossyMaterial()
torusMaterial.roughness = 0.5
torusMaterial.clearcoat = 0.2
const torusMesh = new THREE.Mesh(new THREE.BufferGeometry(), torusMaterial)
const ballMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.2 })
const balls = new Balls(20000, ballMaterial, [16, 12])
const orbitGroup = new THREE.Group()
const orbitMaterial = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(P.ink), roughness: 0.4 })
app.stage.add(torusMesh, balls, orbitGroup)

let curveIndex = clampInt(Number(params.get('curve') ?? 4), 0, CURVES.length - 1)
let k = clampInt(Number(params.get('k') ?? 6), 1, CURVES[curveIndex]!.maxK)
let T!: CurveTorus
let placed!: PlacedPoints
let positions: Vec3[] = []
let baseRadii: number[] = []
/** Per-point conformal factor, capped near the median: sizes markers that must stay findable. */
let markerScale: number[] = []
let degrees: number[] = []
let selected: number | null = null

function clampInt(x: number, lo: number, hi: number): number {
  return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : lo
}

/** The torus, textured with its lattice in pale paper tones so the points carry the colour. */
function buildTorus(): void {
  const [w1, w2] = T.sheet
  torusMesh.geometry.dispose()
  torusMesh.geometry = torusGeometry(T)
  const cells = cellsFor(w1.abs(), w2.abs(), 6)
  torusMaterial.map?.dispose()
  torusMaterial.map = latticeTexture(TORUS_INKS, cells[0], cells[1])
  torusMaterial.needsUpdate = true
}

function buildPoints(): void {
  const c = CURVES[curveIndex]!
  placed = placePoints(c.data, k, T)
  const { E, pts, flat } = placed
  degrees = pts.map((Pt) => E.degree(Pt))
  positions = flat.map((z) => T.fold(z))
  const spacing = flatSpacing(T, E.size)
  const r0 = Math.min(0.22 * spacing, 0.16)
  const stretches = flat.map((z) => T.stretch(z))
  const median = [...stretches].sort((a, b) => a - b)[Math.floor(stretches.length / 2)]!
  markerScale = stretches.map((st) => Math.min(st, 1.5 * median))
  baseRadii = flat.map((_, i) => {
    const d = degrees[i]!
    if (d === k) return Math.min(r0, 0.24) * stretches[i]! // honest: equal discs on the flat torus
    // the smaller fields stay findable however dense the full field gets; as
    // markers they are capped near the typical stretch so none balloons
    const r = d === 1 ? Math.max(2.1 * r0, 0.085) : Math.max(1.6 * r0, 0.055)
    return Math.min(r, 0.24) * Math.min(stretches[i]!, 1.5 * median)
  })
  selected = null
  style()
  report()
}

function style(): void {
  const { E, pts } = placed
  const inOrbit = new Set<number>()
  if (selected !== null) {
    let Q = pts[selected]!
    do {
      inOrbit.add(placed.index.get(pointKey(Q))!)
      Q = E.frobenius(Q)
    } while (pointKey(Q) !== pointKey(pts[selected]!))
  }
  const cache = new Map<number, THREE.Color>()
  const colors = degrees.map((d, i) => {
    if (selected !== null && !inOrbit.has(i)) return DIM
    let col = cache.get(d)
    if (!col) cache.set(d, (col = oklchColor(...inkOf(d))))
    return col
  })
  const orbitR = (i: number) => Math.max(baseRadii[i]! * 1.7, 0.07 * markerScale[i]!)
  const radii = baseRadii.map((r, i) => (inOrbit.has(i) ? orbitR(i) : selected !== null ? r * 0.8 : r))
  balls.set(positions, radii, colors)

  clearGroup(orbitGroup)
  if (selected !== null && inOrbit.size > 1) {
    // the orbit in Frobenius order, each step to the nearest translate
    const chain: Complex[] = []
    let Q = pts[selected]!
    let z = placed.flat[selected]!
    do {
      chain.push(z)
      Q = E.frobenius(Q)
      z = nearestTranslate(placed.flat[placed.index.get(pointKey(Q))!]!, z, T.hopf.lattice)
    } while (pointKey(Q) !== pointKey(pts[selected]!))
    chain.push(z) // back at a translate of the start
    const r = 0.3 * orbitR(selected)
    orbitGroup.add(tubeAlong(T, chain, r, orbitMaterial, { samplesPerUnit: 30 }))
  }
  app.invalidate()
}

function report(): void {
  const c = CURVES[curveIndex]!
  const p = Number(c.data.p)
  const { E } = placed
  const [n1, n2] = E.structure
  const group = n1 === 1 ? `ℤ/${n2}` : `ℤ/${n1} × ℤ/${n2}`
  cardHead.innerHTML = `<h2>E(${fieldHtml(p, k)}) ≅ ${group}</h2>
    <div class="sub">discriminant −${-c.disc} · ${E.size.toLocaleString()} points</div>
    <div class="sub cap">by smallest field of definition</div>`
  const counts = new Map<number, number>()
  for (const d of degrees) counts.set(d, (counts.get(d) ?? 0) + 1)
  legend.innerHTML = [...counts.keys()].sort((a, b) => a - b).map((d) =>
    `<div class="ft-row"><span class="ft-dot" style="background:${oklchCss(...inkOf(d))}"></span>
      <span>${fieldHtml(p, d)}</span><span class="n">${counts.get(d)!.toLocaleString()}</span></div>`).join('')
  if (selected === null) selLine.innerHTML = ''
  else {
    const d = degrees[selected]!
    selLine.innerHTML = d === 1
      ? `Fixed by Frobenius: a point of E(${fieldHtml(p, 1)}).`
      : `Frobenius orbit of ${d} points, each defined over ${fieldHtml(p, d)} and no smaller field.`
  }
}

function syncChips(): void {
  curveChips.forEach((b, i) => b.classList.toggle('on', i === curveIndex))
  const c = CURVES[curveIndex]!
  const p = Number(c.data.p)
  fieldChips.forEach((b, i) => {
    const kk = i + 1
    b.innerHTML = fieldHtml(p, kk)
    b.disabled = kk > c.maxK
    b.style.display = kk > c.maxK ? 'none' : ''
    b.classList.toggle('on', kk === k)
  })
}

function setCurve(i: number): void {
  curveIndex = i
  k = Math.min(k, CURVES[i]!.maxK)
  T = curveTorus(CURVES[i]!.data, POLE)
  buildTorus()
  buildPoints()
  syncChips()
  const aspect = window.innerWidth / window.innerHeight
  app.frame({ azimuth: 0.5, elevation: 0.55, fill: aspect < 1 ? 1.1 * aspect : 1.08 })
  // portrait: lift the picture clear of the card and bar at the bottom
  const [w, h] = [window.innerWidth, window.innerHeight]
  if (aspect < 1) app.camera.setViewOffset(w, h, 0, 0.11 * h, w, h)
  else app.camera.clearViewOffset()
}

function setK(kk: number): void {
  if (kk > CURVES[curveIndex]!.maxK) return
  k = kk
  buildPoints()
  syncChips()
}

function select(i: number | null): void {
  selected = i
  style()
  report()
}

// ── picking: a click (not a drag) selects the point under the cursor ──────

onPick(app.renderer.domElement, app.camera, torusMesh, balls, (hit) => {
  let best = -1, bestD = Infinity
  positions.forEach((p, i) => {
    const d = Math.hypot(hit.x - p.x, hit.y - p.y, hit.z - p.z) / baseRadii[i]!
    if (d < bestD) { bestD = d; best = i }
  })
  return bestD < 4 ? best : null
}, select)

// ── go ─────────────────────────────────────────────────────────────────────

setCurve(curveIndex)
const pre = params.get('select')
if (pre !== null) select(clampInt(Number(pre), 0, placed.E.size - 1))

app.controls.autoRotate = true
app.controls.autoRotateSpeed = 0.45
app.controls.addEventListener('start', () => { app.controls.autoRotate = false })
app.start()

// Test hook for stills.
;(window as unknown as Record<string, unknown>).__demo = { setCurve, setK, select, get placed() { return placed } }

export {}
