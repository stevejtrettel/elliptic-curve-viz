/**
 * hopf-unroll — a flat rectangle rolls up into a torus in S³.
 *
 * Every Hopf torus is intrinsically flat, and Pinkall's construction realizes
 * every flat torus this way. Here the flat torus is a rectangle (or the
 * hexagonal one), and the fold is the honest homotopy of `rollUpFold`: at
 * parameter t the surface is the genuine Hopf torus in the 3-sphere of radius
 * 1/t, stereographically projected, so t → 0 lays it flat and t = 1 is the torus.
 *
 * The texture is drawn on the flat sheet — hue running along the profile curve,
 * checks around the fibers — and rides the fold without stretching, because the
 * fold is an isometry at every stage.
 *
 * Gallery pilot: minimal chrome, site palette. `?look=paper|dark|plaster`
 * picks the rendering; `?fold=<0..1>` freezes the fold for stills.
 */
import * as THREE from 'three'

import { LiveTorus } from '@/author/live-torus'
import { RollUpSurface } from '@/geometry/roll-up-surface'
import type { CurveData } from '@/math/arithmetic'
import { Complex } from '@/math/core'
import { solveProfileCurve } from '@/math/families'
import { App } from '@/studio/app'

import { cellsFor, inksFor, latticeTexture, studioFor } from '../_gallery/house'

// ── configuration ──────────────────────────────────────────────────────────

const params = new URLSearchParams(location.search)
const LOOK = (params.get('look') ?? 'paper') as 'paper' | 'dark' | 'plaster'
const FROZEN = params.has('fold') ? Number(params.get('fold')) : null

const SITE = { bg: 0xf7f5f0, ink: '#2c2c2c', secondary: '#6b6b6b', accent: '#3d5a80', border: '#ddd9d2' }

/** The flat tori on offer: τ = ω₂/ω₁ of the rectangle (or hexagon). */
const SHAPES: { label: string; tau: Complex }[] = [
  { label: '1 : 1', tau: new Complex(0, 1) },
  { label: '1 : 2', tau: new Complex(0, 2) },
  { label: '1 : 3', tau: new Complex(0, 3) },
  { label: 'hexagonal', tau: new Complex(0.5, Math.sqrt(3) / 2) },
]

const TAU_MIN = 0.02 // fold(·, 0) is a 0/0 limit
const UNROLL = 4, FLAT = 1.5, ROLL = 4, HOLD = 3
const PERIOD = UNROLL + FLAT + ROLL + HOLD

// Any seed; this demo is about shape, not arithmetic.
const SEED: CurveData = { form: { a: 1n, b: 1n, c: 1n }, trace: 1n, p: 7n, sign: 1 }

// ── studio ─────────────────────────────────────────────────────────────────

const studio = studioFor(LOOK === 'dark' ? 'dark' : 'paper')

// ── texture: hue along the curve, checks around the fiber ────────────────────

function sheetTexture(fiberCells: number, curveCells: number): THREE.CanvasTexture {
  const W = 1024, H = 1024
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  if (LOOK === 'plaster') {
    ctx.fillStyle = '#f4f1ea'
    ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = '#2c2c2c'
    ctx.lineWidth = 5
    for (let i = 0; i <= fiberCells; i++) { ctx.beginPath(); ctx.moveTo((i / fiberCells) * W, 0); ctx.lineTo((i / fiberCells) * W, H); ctx.stroke() }
    for (let j = 0; j <= curveCells; j++) { ctx.beginPath(); ctx.moveTo(0, (j / curveCells) * H); ctx.lineTo(W, (j / curveCells) * H); ctx.stroke() }
  } else {
    const cw = W / fiberCells
    for (let y = 0; y < H; y++) {
      const v = 1 - (y + 0.5) / H
      const row = Math.floor(v * curveCells)
      const hue = (v * 360 + 200) % 360
      for (let i = 0; i < fiberCells; i++) {
        const light = (i + row) % 2 ? (LOOK === 'dark' ? 58 : 56) : (LOOK === 'dark' ? 40 : 40)
        ctx.fillStyle = `hsl(${hue}, ${LOOK === 'dark' ? 72 : 74}%, ${light}%)`
        ctx.fillRect(i * cw, y, cw + 1, 1)
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

const material = new THREE.MeshPhysicalMaterial({
  roughness: LOOK === 'plaster' ? 0.7 : 0.42,
  clearcoat: LOOK === 'plaster' ? 0 : 0.35,
  clearcoatRoughness: 0.15,
  side: THREE.DoubleSide,
})

// ── scene ──────────────────────────────────────────────────────────────────

const live = new LiveTorus(SEED, 1, { dragSamples: 96, settleSamples: 128 })
const app = new App()
const surface = new RollUpSurface({ segments: [96, 96], material })
app.stage.add(surface)

let roll = 1

function applyRoll(): void {
  const state = live.current
  if (!state) return
  const t = Math.max(roll, TAU_MIN)
  surface.update((z: Complex) => state.fold(z, t))
  app.invalidate()
}

/**
 * Turn the model so the FLAT sheet lies horizontal (its normal up). The fold
 * lays the parallelogram down in whatever plane the projection pole dictates,
 * which from a fixed camera is often edge-on; levelling it lets one camera see
 * both the sheet and the torus well.
 */
function levelFlatSheet(): void {
  surface.quaternion.identity()
  const pos = surface.geometry.attributes.position as THREE.BufferAttribute
  const n = pos.count
  const side = Math.round(Math.sqrt(n)) // (su+1) × (sv+1) grid, square segments
  const p0 = new THREE.Vector3().fromBufferAttribute(pos, 0)
  const pa = new THREE.Vector3().fromBufferAttribute(pos, side - 1).sub(p0)
  const pb = new THREE.Vector3().fromBufferAttribute(pos, n - side).sub(p0)
  const normal = pa.cross(pb).normalize()
  if (normal.lengthSq() > 0.5) surface.quaternion.setFromUnitVectors(normal, new THREE.Vector3(0, 1, 0))
}

function frameWholeFold(): void {
  const keep = roll
  roll = TAU_MIN; applyRoll()
  levelFlatSheet()
  const flat = app.stageBounds().radius
  roll = 1; applyRoll()
  const torus = app.stageBounds().radius
  roll = keep; applyRoll()
  // portrait: fill is measured against the vertical FOV, so shrink it to fit the width
  const aspect = Math.min(1, window.innerWidth / window.innerHeight)
  app.frame({ azimuth: 0.4, elevation: 0.72, fill: 0.8 * Math.min(1, torus / flat) * aspect })
}

/** τ′ for a lattice τ: the representative Pinkall's strip can realize. */
function tauPrimeFor(tau: Complex): Complex | null {
  return solveProfileCurve(tau)[0]?.tauPrime ?? null
}

let shapeIndex = 0
function setShape(i: number): void {
  const tp = tauPrimeFor(SHAPES[i]!.tau)
  if (!tp || !live.setTau(tp, 'settle')) return
  shapeIndex = i
  const state = live.current!
  const [w1, w2] = state.sheet
  surface.setLattice(w1, w2)
  // Square checks: cells along each side in proportion to its length.
  const cells = cellsFor(w1.abs(), w2.abs())
  material.map?.dispose()
  material.map = LOOK === 'plaster'
    ? sheetTexture(cells[0], cells[1])
    : latticeTexture(inksFor(SHAPES[i]!.tau, LOOK === 'dark' ? 'dark' : 'paper'), cells[0], cells[1])
  material.needsUpdate = true
  frameWholeFold()
  syncChips()
}

// ── chrome: shape chips, fold scrubber ──────────────────────────────

const dark = LOOK === 'dark'
const ink = dark ? '#d5d3cf' : SITE.ink
const secondary = dark ? '#9a9894' : SITE.secondary
const accent = dark ? '#7a9abb' : SITE.accent
const cardBg = dark ? 'rgba(30,29,27,0.72)' : 'rgba(247,245,240,0.78)'
const cardBorder = dark ? '#383735' : SITE.border

const fonts = document.createElement('link')
fonts.rel = 'stylesheet'
fonts.href = 'https://fonts.googleapis.com/css2?family=EB+Garamond:ital@0;1&family=IBM+Plex+Sans:wght@400;500&display=swap'
document.head.appendChild(fonts)

const css = document.createElement('style')
css.textContent = `
  body { margin: 0; overflow: hidden; }
  .hu-bar { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%);
    display: flex; align-items: center; gap: 14px; padding: 8px 14px;
    background: ${cardBg}; backdrop-filter: blur(8px); border: 1px solid ${cardBorder}; border-radius: 999px;
    font: 400 13px/1 'IBM Plex Sans', 'Helvetica Neue', sans-serif; color: ${ink}; }
  .hu-chip { border: 0; background: none; font: inherit; color: ${secondary}; padding: 6px 10px; border-radius: 999px; cursor: pointer; }
  .hu-chip.on { color: ${dark ? '#1e1d1b' : '#fff'}; background: ${accent}; }
  .hu-sep { width: 1px; height: 18px; background: ${cardBorder}; }
  .hu-play { width: 28px; height: 28px; border-radius: 50%; border: 1px solid ${cardBorder}; background: none; color: ${ink}; cursor: pointer; font-size: 11px; }
  .hu-range { -webkit-appearance: none; appearance: none; width: 160px; height: 2px; background: ${cardBorder}; outline: none; }
  .hu-range::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: ${accent}; cursor: pointer; }
  .hu-label { color: ${secondary}; font-size: 12px; }
  @media (max-width: 640px) { .hu-bar { flex-wrap: wrap; justify-content: center; border-radius: 16px; width: calc(100% - 32px); box-sizing: border-box; bottom: 16px; } }
`
document.head.appendChild(css)

const bar = document.createElement('div')
bar.className = 'hu-bar'
document.body.appendChild(bar)

const chips = SHAPES.map((s, i) => {
  const b = document.createElement('button')
  b.className = 'hu-chip'
  b.textContent = s.label
  b.onclick = () => setShape(i)
  bar.appendChild(b)
  return b
})
function syncChips(): void {
  chips.forEach((c, i) => c.classList.toggle('on', i === shapeIndex))
}

bar.appendChild(Object.assign(document.createElement('div'), { className: 'hu-sep' }))

const play = document.createElement('button')
play.className = 'hu-play'
bar.appendChild(play)
const flatLabel = Object.assign(document.createElement('span'), { className: 'hu-label', textContent: 'flat' })
bar.appendChild(flatLabel)
const scrub = document.createElement('input')
scrub.type = 'range'
scrub.className = 'hu-range'
scrub.min = '0'; scrub.max = '1'; scrub.step = '0.001'
bar.appendChild(scrub)
bar.appendChild(Object.assign(document.createElement('span'), { className: 'hu-label', textContent: 'torus' }))

let playing = FROZEN === null
function syncPlay(): void { play.textContent = playing ? '❚❚' : '▶' }
play.onclick = () => { playing = !playing; syncPlay() }
scrub.oninput = () => { playing = false; syncPlay(); roll = Number(scrub.value); applyRoll() }
syncPlay()

// ── go ─────────────────────────────────────────────────────────────────────

app.setStudio(studio)
if (LOOK !== 'dark') app.setBackground(SITE.bg)
roll = FROZEN ?? 1
setShape(0)

app.controls.autoRotate = FROZEN === null
app.controls.autoRotateSpeed = 0.4
app.controls.addEventListener('start', () => { app.controls.autoRotate = false })

const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x)
function rollAt(s: number): number {
  const p = s % PERIOD
  if (p < HOLD) return 1
  if (p < HOLD + UNROLL) return 1 - ease((p - HOLD) / UNROLL)
  if (p < HOLD + UNROLL + FLAT) return 0
  return ease((p - HOLD - UNROLL - FLAT) / ROLL)
}

let clock = 0
let last = performance.now()
function animate(now: number): void {
  requestAnimationFrame(animate)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (playing) {
    clock += dt
    const next = rollAt(clock)
    // The fold is the expensive part: refold only when it actually moves
    // (the hold phases at the torus and at the flat sheet cost nothing).
    if (Math.abs(next - roll) > 1e-5) {
      roll = next
      scrub.value = String(roll)
      applyRoll()
    }
  }
}
scrub.value = String(roll)
requestAnimationFrame(animate)
app.start()

export {}
