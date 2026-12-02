/**
 * group-torus — adding points of an elliptic curve is adding vectors on a torus.
 *
 * E(F_{p^k}) sits in the flat torus ℂ/Λ as a finite subgroup, and the group law
 * is vector addition there: O, P, Q and P + Q are the corners of a
 * parallelogram, and the sum is the far vertex. The inset shows it in the
 * universal cover ℂ — the shortest lifts of P and Q, the parallelogram they
 * span, and, when the far vertex leaves the shaded fundamental domain, the
 * lattice translation that brings it back (that translation IS "mod Λ"). The
 * main view rolls the same picture onto the Hopf torus in S³: the straight
 * edges become geodesics of the flat torus and close up at P + Q.
 *
 * Optional overlay: the Cayley graph for a shortest generating pair — the
 * cosets of ⟨g₁⟩ and ⟨g₂⟩, each a closed geodesic through its points.
 *
 * Drag P or Q in the inset (they snap to points of the group), or click points
 * on the torus (alternately setting P and Q).
 *
 * Gallery demo; house style from ../_gallery/house.
 * URL: ?curve=<0..4>&k=<n>&P=<i>&Q=<j>&cayley=1&look=dark
 */
import * as THREE from 'three'

import { reducedGenerators } from '@/author/torus-scene'
import type { CurveData } from '@/math/arithmetic'
import { Complex, type Vec3 } from '@/math/core'
import { App } from '@/studio/app'

import {
  Balls, type CurveTorus, type PlacedPoints, clearGroup, curveTorus, flatSpacing, nearestTranslate, onPick, placePoints, toFundamental,
  torusGeometry, tubeAlong,
} from '../_gallery/curve-torus'
import {
  addBar, cellsFor, glossyMaterial, installHouseStyle, latticeTexture, lookFromUrl, oklchColor, oklchCss, palette, studioFor,
} from '../_gallery/house'

const LOOK = lookFromUrl()
const PAL = palette(LOOK)
const DARK = LOOK === 'dark'
const params = new URLSearchParams(location.search)
/** Stereographic pole: 'far' (most even projection) or 'fold' (the roll-up demos' pole). */
const POLE = params.get('pole') === 'fold' ? 'fold' : 'far'

// ── curves: small groups, so every point can be picked ──────────────────────

const curve = (p: number, trace: number, a: number, b: number, c: number): CurveData =>
  ({ p: BigInt(p), trace: BigInt(trace), sign: 1, form: { a: BigInt(a), b: BigInt(b), c: BigInt(c) } })

const CURVES = [
  { disc: -3, data: curve(7, 5, 1, 1, 1), maxK: 3 },
  { disc: -4, data: curve(5, 4, 1, 0, 1), maxK: 4 },
  { disc: -7, data: curve(11, 4, 1, 1, 2), maxK: 2 },
  { disc: -8, data: curve(11, 6, 1, 0, 2), maxK: 2 },
  { disc: -11, data: curve(5, 3, 1, 1, 3), maxK: 4 },
]

// ── inks ───────────────────────────────────────────────────────────────────

type Ink = [number, number, number]
const INK = {
  P: [0.72, 0.16, 62] as Ink, //    amber
  Q: [0.56, 0.14, 190] as Ink, //   teal
  S: [0.55, 0.21, 18] as Ink, //    crimson — the sum
  O: (DARK ? [0.9, 0.01, 80] : [0.3, 0.01, 80]) as Ink,
  rest: (DARK ? [0.62, 0.04, 255] : [0.5, 0.05, 255]) as Ink,
  g1: [0.6, 0.1, 140] as Ink, //    sage
  g2: [0.55, 0.12, 300] as Ink, //  plum
}
const TORUS_INKS = DARK
  ? { a: oklchCss(0.36, 0.02, 75), b: oklchCss(0.44, 0.02, 85), hue: 80 }
  : { a: oklchCss(0.87, 0.028, 78), b: oklchCss(0.94, 0.02, 88), hue: 80 }
const css = (i: Ink) => oklchCss(...i)
const mat = (i: Ink, rough = 0.38) => new THREE.MeshPhysicalMaterial({ color: oklchColor(...i), roughness: rough, clearcoat: 0.3 })
const fieldHtml = (p: number, d: number) => `F<sub>${p}${d > 1 ? `<sup>${d}</sup>` : ''}</sub>`

// ── page ───────────────────────────────────────────────────────────────────

installHouseStyle(LOOK)
document.title = 'Adding points on a torus'

const style = document.createElement('style')
style.textContent = `
  .gt-card { position: fixed; padding: 12px 14px; border-radius: 14px; color: ${PAL.ink};
    font: 400 13px/1.45 'IBM Plex Sans', 'Helvetica Neue', sans-serif; }
  .gt-read { right: 28px; top: 24px; min-width: 200px; }
  .gt-read h2 { margin: 0 0 4px; font: italic 18px/1.3 'EB Garamond', Georgia, serif; font-weight: 400; }
  .gt-read .sub { color: ${PAL.secondary}; font-size: 12px; margin-bottom: 8px; }
  .gt-eq { font: italic 17px/1.5 'EB Garamond', Georgia, serif; }
  .gt-eq b { font-weight: 500; font-style: normal; font-family: 'IBM Plex Sans', sans-serif; font-size: 13px; }
  .gt-inset { left: 28px; bottom: 26px; padding: 8px; }
  .gt-inset canvas { display: block; touch-action: none; cursor: grab; border-radius: 8px; }
  .g-chip { white-space: nowrap; }
  @media (max-width: 1250px) and (min-width: 641px) { .gt-inset { bottom: 92px; } }
  .gt-inset .cap { font-size: 11px; color: ${PAL.secondary}; margin: 2px 4px 0; }
  sub { font-size: 0.75em; line-height: 0; } sub sup { font-size: 0.85em; vertical-align: 0.55em; }
  @media (max-width: 640px) {
    .gt-read { right: auto; left: 16px; top: auto; bottom: 140px; min-width: 0; padding: 8px 12px; font-size: 12px; }
    .gt-read h2 { font-size: 15px; } .gt-eq { font-size: 15px; }
    .gt-inset { left: auto; right: 16px; bottom: 140px; padding: 6px; } }
`
document.head.appendChild(style)

const read = document.createElement('div')
read.className = 'gt-card gt-read g-card'
document.body.appendChild(read)

const NARROW = window.innerWidth < 640
const INSET = NARROW ? 150 : 260
const inset = document.createElement('div')
inset.className = 'gt-card gt-inset g-card'
const canvas = document.createElement('canvas')
const DPR = Math.min(2, window.devicePixelRatio || 1)
canvas.width = canvas.height = INSET * DPR
canvas.style.width = canvas.style.height = `${INSET}px`
const insetCap = Object.assign(document.createElement('div'), { className: 'cap', textContent: 'the universal cover ℂ' })
inset.append(canvas, insetCap)
document.body.appendChild(inset)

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
const fieldChips = [1, 2, 3, 4].map((kk) => {
  const b = document.createElement('button')
  b.className = 'g-chip'
  b.onclick = () => setK(kk)
  bar.appendChild(b)
  return b
})
bar.appendChild(Object.assign(document.createElement('div'), { className: 'g-sep' }))
const cayleyChip = document.createElement('button')
cayleyChip.className = 'g-chip'
cayleyChip.textContent = 'Cayley graph'
cayleyChip.onclick = () => { cayley = !cayley; drawCayley(); syncChips(); drawInset() }
bar.appendChild(cayleyChip)

// ── scene ──────────────────────────────────────────────────────────────────

const app = new App()
app.setStudio(studioFor(LOOK))
if (LOOK === 'paper') app.setBackground(0xf7f5f0)

const torusMaterial = glossyMaterial()
torusMaterial.roughness = 0.5
torusMaterial.clearcoat = 0.2
const torusMesh = new THREE.Mesh(new THREE.BufferGeometry(), torusMaterial)
const balls = new Balls(1000, new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.2 }))
const lawGroup = new THREE.Group()
const cayleyGroup = new THREE.Group()
app.stage.add(torusMesh, balls, lawGroup, cayleyGroup)

const M = { P: mat(INK.P), Q: mat(INK.Q), S: mat(INK.S), g1: mat(INK.g1, 0.5), g2: mat(INK.g2, 0.5) }

const clampInt = (x: number, lo: number, hi: number) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : lo)
let curveIndex = clampInt(Number(params.get('curve') ?? 3), 0, CURVES.length - 1)
let k = clampInt(Number(params.get('k') ?? 2), 1, CURVES[curveIndex]!.maxK)
let cayley = params.get('cayley') === '1'
let T!: CurveTorus
let G!: PlacedPoints
let positions: Vec3[] = []
let radii: number[] = []
let r0 = 0.1
let medianStretch = 1
let iP = 0, iQ = 0
let nextIsP = true

/** O, the shortest lifts of P and Q, the far vertex, and P + Q's index. */
function corners() {
  const O = new Complex(0, 0)
  const zP = nearestTranslate(G.flat[iP]!, O, T.hopf.lattice)
  const zQ = nearestTranslate(G.flat[iQ]!, O, T.hopf.lattice)
  const sum = G.E.add(G.pts[iP]!, G.pts[iQ]!)
  const iS = G.index.get(`${sum.x},${sum.y}`)!
  return { O, zP, zQ, far: zP.add(zQ), iS }
}

function buildTorus(): void {
  torusMesh.geometry.dispose()
  torusMesh.geometry = torusGeometry(T)
  const [w1, w2] = T.sheet
  const cells = cellsFor(w1.abs(), w2.abs(), 6)
  torusMaterial.map?.dispose()
  torusMaterial.map = latticeTexture(TORUS_INKS, cells[0], cells[1])
  torusMaterial.needsUpdate = true
}

function buildGroup(): void {
  G = placePoints(CURVES[curveIndex]!.data, k, T)
  positions = G.flat.map((z) => T.fold(z))
  r0 = Math.min(0.13 * flatSpacing(T, G.E.size), 0.09)
  const stretches = G.flat.map((z) => T.stretch(z))
  radii = stretches.map((st) => r0 * st)
  medianStretch = [...stretches].sort((a, b) => a - b)[Math.floor(stretches.length / 2)]!
  // a non-trivial default pair: two points of large order, not collinear when possible
  const n = G.E.size
  iP = clampInt(Number(params.get('P') ?? defaultPick('P')), 0, n - 1)
  iQ = clampInt(Number(params.get('Q') ?? defaultPick('Q')), 0, n - 1)
  params.delete('P'); params.delete('Q')
  drawCayley()
  drawLaw()
}

/** The group point whose shortest lift is nearest a target in the cover. */
function nearestTo(target: Complex): number {
  let best = 1, bestD = Infinity
  G.flat.forEach((w, i) => {
    if (i === 0) return
    const d = nearestTranslate(w, target, T.hopf.lattice).sub(target).abs()
    if (d < bestD) { bestD = d; best = i }
  })
  return Math.min(best, G.E.size - 1)
}

/** A default pair: two well-separated lifts of moderate length. */
function defaultPick(which: 'P' | 'Q'): number {
  const R = coverRadius()
  const [len, ang] = which === 'P' ? [0.36, 0.3] : [0.33, 1.75]
  return nearestTo(new Complex(R * len * Math.cos(ang), R * len * Math.sin(ang)))
}

/** Covering radius of the reduced cell (half its long diagonal). */
function coverRadius(): number {
  const [w1, w2] = T.sheet
  return 0.5 * Math.max(w1.add(w2).abs(), w1.sub(w2).abs())
}

function drawLaw(): void {
  const { O, zP, zQ, far, iS } = corners()
  const cols: THREE.Color[] = []
  const rs: number[] = []
  const restCol = oklchColor(...INK.rest)
  // markers are sized against the typical stretch, so a marker near the
  // projection's far side doesn't balloon over the picture
  const capR = r0 * medianStretch * 1.3
  const special = new Map<number, [Ink, number]>([[0, [INK.O, 1.9]], [iP, [INK.P, 2.3]], [iQ, [INK.Q, 2.3]], [iS, [INK.S, 2.6]]])
  G.flat.forEach((_, i) => {
    const s = special.get(i)
    cols.push(s ? oklchColor(...s[0]) : restCol)
    rs.push(s ? Math.min(radii[i]!, capR) * s[1] : radii[i]!)
  })
  balls.set(positions, rs, cols)

  clearGroup(lawGroup)
  const tr = 0.5 * r0
  const edge = (a: Complex, b: Complex, m: THREE.Material, w: number) => {
    if (b.sub(a).abs() < 1e-9) return
    // radius in world units: flat radius times the stretch at the midpoint
    const r = tr * w * Math.min(T.stretch(a.add(b).scale(0.5)), 1.6 * medianStretch)
    lawGroup.add(tubeAlong(T, [a, b], r, m, { samplesPerUnit: 40 }))
  }
  lawGroup.add(patch(zP, zQ))
  edge(O, zP, M.P, 1)
  edge(zQ, far, M.P, 0.75)
  edge(O, zQ, M.Q, 1)
  edge(zP, far, M.Q, 0.75)
  report(iS)
  drawInset()
  app.invalidate()
}

/** The parallelogram itself, rolled onto the torus: a translucent film over the surface. */
const patchMaterial = new THREE.MeshBasicMaterial({
  color: oklchColor(...INK.S), transparent: true, opacity: DARK ? 0.28 : 0.2, side: THREE.DoubleSide,
  depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
})
function patch(zP: Complex, zQ: Complex): THREE.Mesh {
  const n = 48
  const pos: number[] = []
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const v = T.fold(zP.scale(j / n).add(zQ.scale(i / n)))
      pos.push(v.x, v.y, v.z)
    }
  const index: number[] = []
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const q = i * (n + 1) + j
      index.push(q, q + 1, q + n + 1, q + n + 1, q + 1, q + n + 2)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  return new THREE.Mesh(g, patchMaterial)
}

function drawCayley(): void {
  clearGroup(cayleyGroup)
  if (!cayley) return
  const gens = reducedGenerators(G.E, G.unit)
  gens.forEach((g, gi) => {
    const zg = nearestTranslate(G.flat[G.index.get(`${g.x},${g.y}`)!]!, new Complex(0, 0), T.hopf.lattice)
    const m = gi === 0 ? M.g1 : M.g2
    for (const coset of G.E.cosets(g)) {
      const z0 = G.flat[G.index.get(`${coset[0]!.x},${coset[0]!.y}`)!]!
      const r = 0.16 * r0 * T.stretch(z0)
      cayleyGroup.add(tubeAlong(T, [z0, z0.add(zg.scale(coset.length))], r, m, { samplesPerUnit: 30 }))
    }
  })
  app.invalidate()
}

// ── the inset: the universal cover ─────────────────────────────────────────

let view = { cx: 0, cy: 0, scale: 1 }

function fitInset(): void {
  // a fixed window per lattice: twice the covering radius of the reduced cell
  const half = 1.12 * coverRadius()
  view = { cx: 0, cy: 0, scale: (INSET * DPR) / (2 * half) }
}
const toPx = (z: Complex): [number, number] => [(z.re - view.cx) * view.scale + (INSET * DPR) / 2, -(z.im - view.cy) * view.scale + (INSET * DPR) / 2]
const fromPx = (x: number, y: number) => new Complex((x - (INSET * DPR) / 2) / view.scale + view.cx, -(y - (INSET * DPR) / 2) / view.scale + view.cy)

function drawInset(): void {
  const ctx = canvas.getContext('2d')!
  const W = INSET * DPR
  ctx.clearRect(0, 0, W, W)
  const [w1, w2] = T.sheet
  const det = w1.re * w2.im - w1.im * w2.re
  // which lattice translates touch the window
  const corner = fromPx(0, 0)
  const reach = Math.ceil((corner.abs() * Math.max(w1.abs(), w2.abs())) / Math.abs(det)) + 1

  // the shaded fundamental domain: the reduced cell centred at O
  const cell = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([a, b]) => toPx(w1.scale(a!).add(w2.scale(b!))))
  ctx.fillStyle = DARK ? 'rgba(255,255,255,0.06)' : 'rgba(61,90,128,0.08)'
  ctx.beginPath(); cell.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill()

  // lattice cell edges
  ctx.strokeStyle = DARK ? 'rgba(255,255,255,0.18)' : 'rgba(44,44,44,0.16)'
  ctx.lineWidth = 1 * DPR
  for (let m = -reach; m <= reach + 1; m++) {
    for (const [u, v] of [[w1, w2], [w2, w1]] as [Complex, Complex][]) {
      const a = toPx(u.scale(m - 0.5).add(v.scale(-reach - 0.5)))
      const b = toPx(u.scale(m - 0.5).add(v.scale(reach + 0.5)))
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke()
    }
  }
  // the lattice Λ itself: small crosses at the lattice points
  ctx.fillStyle = PAL.secondary
  for (let m = -reach; m <= reach; m++)
    for (let n = -reach; n <= reach; n++) {
      const [x, y] = toPx(w1.scale(m).add(w2.scale(n)))
      ctx.fillRect(x - 1.5 * DPR, y - 1.5 * DPR, 3 * DPR, 3 * DPR)
    }

  // Cayley chords in the cover
  if (cayley) {
    reducedGenerators(G.E, G.unit).forEach((g, gi) => {
      const zg = nearestTranslate(G.flat[G.index.get(`${g.x},${g.y}`)!]!, new Complex(0, 0), T.hopf.lattice)
      ctx.strokeStyle = css(gi === 0 ? INK.g1 : INK.g2)
      ctx.globalAlpha = 0.55
      ctx.lineWidth = 1 * DPR
      eachCoverDot(reach, (z) => {
        const [x0, y0] = toPx(z); const [x1, y1] = toPx(z.add(zg))
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
      })
      ctx.globalAlpha = 1
    })
  }

  // the group's points, every translate
  const dotR = Math.max(1.4 * DPR, Math.min(3.2 * DPR, 0.22 * flatSpacing(T, G.E.size) * view.scale))
  ctx.fillStyle = css(INK.rest)
  eachCoverDot(reach, (z) => {
    const [x, y] = toPx(z)
    ctx.beginPath(); ctx.arc(x, y, dotR, 0, 2 * Math.PI); ctx.fill()
  })

  // the parallelogram
  const { O, zP, zQ, far, iS } = corners()
  const seg = (a: Complex, b: Complex, ink: Ink, w: number, dash: number[] = []) => {
    const [x0, y0] = toPx(a); const [x1, y1] = toPx(b)
    ctx.strokeStyle = css(ink); ctx.lineWidth = w * DPR; ctx.setLineDash(dash.map((d) => d * DPR))
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([])
  }
  ctx.fillStyle = css(INK.S); ctx.globalAlpha = 0.14
  ctx.beginPath(); [O, zP, far, zQ].forEach((z, i) => { const [x, y] = toPx(z); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y) })
  ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1
  seg(O, zP, INK.P, 2.4); seg(zQ, far, INK.P, 1.6)
  seg(O, zQ, INK.Q, 2.4); seg(zP, far, INK.Q, 1.6)
  // the sum's representative in the shaded cell, and the translation that brings it there
  const home = reducedRep(G.flat[iS]!)
  if (home.sub(far).abs() > 1e-9) seg(far, home, INK.S, 1.2, [3, 3])
  const dot = (z: Complex, ink: Ink, r: number, ring = false) => {
    const [x, y] = toPx(z)
    ctx.beginPath(); ctx.arc(x, y, r * DPR, 0, 2 * Math.PI)
    if (ring) { ctx.strokeStyle = css(ink); ctx.lineWidth = 1.5 * DPR; ctx.stroke() } else { ctx.fillStyle = css(ink); ctx.fill() }
  }
  dot(O, INK.O, 4)
  dot(zP, INK.P, 5.5)
  dot(zQ, INK.Q, 5.5)
  dot(far, INK.S, 6)
  if (home.sub(far).abs() > 1e-9) dot(home, INK.S, 6, true)
  ctx.font = `italic ${15 * DPR}px 'EB Garamond', Georgia, serif`
  const tag = (z: Complex, t: string, ink: Ink) => {
    const [x, y] = toPx(z)
    ctx.fillStyle = css(ink); ctx.fillText(t, x + 7 * DPR, y - 6 * DPR)
  }
  tag(O, 'O', INK.O); tag(zP, 'P', INK.P); tag(zQ, 'Q', INK.Q); tag(far, 'P+Q', INK.S)
}

/** The representative of z in the reduced cell centred at O. */
function reducedRep(z: Complex): Complex {
  const [w1, w2] = T.sheet
  const c = w1.add(w2).scale(0.5)
  return toFundamental(z.add(c), T.sheet).sub(c)
}

function eachCoverDot(reach: number, f: (z: Complex, i: number) => void): void {
  const [w1, w2] = T.sheet
  const W = INSET * DPR
  const pad = 8 * DPR
  G.flat.forEach((z0, i) => {
    const base = reducedRep(z0)
    for (let m = -reach; m <= reach; m++)
      for (let n = -reach; n <= reach; n++) {
        const z = base.add(w1.scale(m)).add(w2.scale(n))
        const [x, y] = toPx(z)
        if (x > -pad && x < W + pad && y > -pad && y < W + pad) f(z, i)
      }
  })
}

// inset dragging: grab the nearer of P and Q, snap to the nearest group point
let dragging: 'P' | 'Q' | null = null
canvas.addEventListener('pointerdown', (e) => {
  const z = insetPoint(e)
  const { zP, zQ } = corners()
  dragging = z.sub(zP).abs() <= z.sub(zQ).abs() ? 'P' : 'Q'
  canvas.setPointerCapture(e.pointerId)
  canvas.style.cursor = 'grabbing'
  dragTo(z)
})
canvas.addEventListener('pointermove', (e) => { if (dragging) dragTo(insetPoint(e)) })
const endDrag = () => { dragging = null; canvas.style.cursor = 'grab' }
canvas.addEventListener('pointerup', endDrag)
canvas.addEventListener('pointercancel', endDrag)

function insetPoint(e: PointerEvent): Complex {
  const rect = canvas.getBoundingClientRect()
  return fromPx(((e.clientX - rect.left) / rect.width) * INSET * DPR, ((e.clientY - rect.top) / rect.height) * INSET * DPR)
}

function dragTo(z: Complex): void {
  let best = 0, bestD = Infinity
  G.flat.forEach((w, i) => {
    const d = nearestTranslate(w, z, T.hopf.lattice).sub(z).abs()
    if (d < bestD) { bestD = d; best = i }
  })
  if (dragging === 'P' && best !== iP) { iP = best; nextIsP = false; drawLaw() }
  if (dragging === 'Q' && best !== iQ) { iQ = best; nextIsP = true; drawLaw() }
}

// ── readout ────────────────────────────────────────────────────────────────

/** Coordinates of point i in ℤ/n₁ × ℤ/n₂: points() enumerates i₁·g₁ + i₂·g₂, i₂ fastest. */
function coords(i: number): string {
  const [n1, n2] = G.E.structure
  return n1 === 1 ? `${i}` : `(${Math.floor(i / n2)}, ${i % n2})`
}

function report(iS: number): void {
  const c = CURVES[curveIndex]!
  const p = Number(c.data.p)
  const [n1, n2] = G.E.structure
  const group = n1 === 1 ? `ℤ/${n2}` : `ℤ/${n1} × ℤ/${n2}`
  read.innerHTML = `<h2>E(${fieldHtml(p, k)}) ≅ ${group}</h2>
    <div class="sub">discriminant −${-c.disc} · ${G.E.size} points</div>
    <div class="gt-eq"><span style="color:${css(INK.P)}">P</span> = ${coords(iP)}<br>
    <span style="color:${css(INK.Q)}">Q</span> = ${coords(iQ)}<br>
    <span style="color:${css(INK.S)}">P + Q</span> = ${coords(iS)}</div>`
}

function syncChips(): void {
  curveChips.forEach((b, i) => b.classList.toggle('on', i === curveIndex))
  const c = CURVES[curveIndex]!
  fieldChips.forEach((b, i) => {
    b.innerHTML = fieldHtml(Number(c.data.p), i + 1)
    b.style.display = i + 1 > c.maxK ? 'none' : ''
    b.classList.toggle('on', i + 1 === k)
  })
  cayleyChip.classList.toggle('on', cayley)
}

/**
 * Aim the camera at the parallelogram: among a ring of viewpoints around the
 * torus, the one that sees the parallelogram's centre unoccluded and most
 * nearly face-on.
 */
function frame(): void {
  const aspect = window.innerWidth / window.innerHeight
  const fill = aspect < 1 ? 1.05 * aspect : 1.0
  const { zP, zQ } = corners()
  const zc = zP.add(zQ).scale(0.5)
  const at = (z: Complex) => { const v = T.fold(z); return new THREE.Vector3(v.x, v.y, v.z) }
  const c = at(zc)
  const e = 1e-3
  const n = new THREE.Vector3().crossVectors(at(zc.add(new Complex(e, 0))).sub(c), at(zc.add(new Complex(0, e))).sub(c)).normalize()
  const { center, radius } = app.stageBounds()
  const ray = new THREE.Raycaster()
  torusMesh.updateMatrixWorld()
  let best = { azimuth: 0.5, elevation: 0.55 }, bestScore = -Infinity
  for (let ai = 0; ai < 24; ai++)
    for (const elevation of [-0.15, 0.2, 0.5, 0.8]) {
      const azimuth = (ai / 24) * 2 * Math.PI
      const eye = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
        .multiplyScalar(3 * radius).add(center)
      const dir = c.clone().sub(eye)
      const dist = dir.length()
      ray.set(eye, dir.normalize())
      const hit = ray.intersectObject(torusMesh, false)[0]
      if (!hit || hit.distance < dist - 0.02 * radius) continue // occluded
      const score = Math.abs(dir.dot(n)) + 0.15 * elevation // face-on, and a little from above
      if (score > bestScore) { bestScore = score; best = { azimuth, elevation } }
    }
  app.frame({ ...best, fill })
  const [w, h] = [window.innerWidth, window.innerHeight]
  if (aspect < 1) app.camera.setViewOffset(w, h, 0, 0.16 * h, w, h)
  else app.camera.setViewOffset(w, h, -0.06 * w, 0, w, h) // shift right of the inset
}

function setCurve(i: number): void {
  curveIndex = i
  k = Math.min(k, CURVES[i]!.maxK)
  T = curveTorus(CURVES[i]!.data, POLE)
  buildTorus()
  fitInset()
  buildGroup()
  syncChips()
  frame()
}

function setK(kk: number): void {
  k = kk
  buildGroup()
  syncChips()
}

onPick(app.renderer.domElement, app.camera, torusMesh, balls, (hit) => {
  let best = -1, bestD = Infinity
  positions.forEach((p, i) => {
    const d = Math.hypot(hit.x - p.x, hit.y - p.y, hit.z - p.z) / radii[i]!
    if (d < bestD) { bestD = d; best = i }
  })
  return bestD < 4 ? best : null
}, (i) => {
  if (i === null) return
  if (nextIsP) iP = i; else iQ = i
  nextIsP = !nextIsP
  drawLaw()
})

// ── go ─────────────────────────────────────────────────────────────────────

setCurve(curveIndex)
app.controls.autoRotate = true
app.controls.autoRotateSpeed = 0.45
app.controls.addEventListener('start', () => { app.controls.autoRotate = false })
app.start()
document.fonts?.ready.then(() => drawInset())

;(window as unknown as Record<string, unknown>).__demo = {
  setCurve, setK, set: (p: number, q: number) => { iP = p; iQ = q; drawLaw() }, get G() { return G }, frame,
  /** max |fold(zP + zQ) − position(P + Q)| over all pairs: the parallelogram closes on the sum. */
  check: () => {
    let worst = 0
    for (let a = 0; a < G.E.size; a += 3) for (let b = 0; b < G.E.size; b += 5) {
      iP = a; iQ = b
      const { far, iS } = corners()
      const v = T.fold(far), w = positions[iS]!
      worst = Math.max(worst, Math.hypot(v.x - w.x, v.y - w.y, v.z - w.z))
    }
    return worst
  },
}

export {}
