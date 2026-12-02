/**
 * roll-up-live — the fundamental domain rolling into its Hopf torus, with the
 * lattice in your hand.
 *
 * `demos/roll-up` folds a FIXED domain. Here the lattice itself is editable: the
 * tiled plane below the torus is Λ = ω₁ℤ + ω₂ℤ, and dragging the tip of ω₂
 * reshapes it while the fold keeps looping, so the torus rebuilds under the
 * animation.
 *
 * WHY ONE HANDLE. A Hopf torus has lattice (ω₁, ω₂) = 2π·(1, τ′) — ω₁ never
 * moves — so the parallelogram's only freedom is the tip of ω₂, which IS the
 * modulus τ′. Reshaping it asks: which profile curve on S² has area 4π·Re τ′ and
 * length 4π·Im τ′? A profile curve's area lies in (0, 2π] and its length obeys
 * the spherical isoperimetric inequality L² ≥ A(4π − A), so tori exist exactly
 * over {0 < Re τ′ ≤ ½} ∖ {|τ′ − ½| < ½} — the handle is held inside it.
 *
 * NO ELLIPTIC-CURVE POINTS HERE, deliberately. E(F_{p^k}) is pinned to the
 * curve's own lattice; carrying its points through a lattice you are actively
 * deforming would draw a group that no longer belongs to anything. The honest
 * object to show while the lattice moves is the lattice — hence the tiling.
 * Points belong in the demos where the lattice is fixed.
 *
 * The graphics are ported from threejs-demos: the surface is one opaque
 * clearcoated mesh with its grid painted in the fragment shader
 * (@/geometry/grid-surface), and the tiling is drawn per pixel from ω₁, ω₂
 * (@/geometry/lattice-plane).
 */
import * as THREE from 'three'

import { LatticePad, LiveTorus, ModuliPad, clampToRegion } from '@/author'
import { LatticePlane, RollUpSurface } from '@/geometry'
import { Complex } from '@/math/core'
import { inRealizableRegion } from '@/math/families'
import type { CurveData } from '@/math/arithmetic'
import { App, ControlPanel, paperWhite, saveScreenshot } from '@/studio'

const TAU_MIN = 0.02 // fold(·, 0) is a 0/0 limit; clamp just above
const MAX_IM = 3 // top of the draggable τ′ range
const PLANE_Y = -7 // the tiling sits below the torus

// Sized from measurement: the fold rewrites every vertex every frame and
// hopf.rollUp evaluates a spectral interpolant, so cost is linear in BOTH the
// solve's sample count and the vertex count. 256 samples at 96² animates around
// 30 fps here, and the sample count does not affect τ′ accuracy (~1e-15 either
// way) — only how finely the profile curve is resolved.
const SEGMENTS: [number, number] = [96, 96]

// Any lattice will do as a seed: this demo is about the shape, not the
// arithmetic. Disc −3 gives the hexagonal τ′ = ½ + (√3/2)i.
const SEED: CurveData = { form: { a: 1n, b: 1n, c: 1n }, trace: 1n, p: 7n, sign: 1 }

// ── state ──────────────────────────────────────────────────────────────────
let roll = 1 // 1 = torus, → 0 flat
let playing = true
let dir = -1

const live = new LiveTorus(SEED, 1, { dragSamples: 128, settleSamples: 256 })
const app = new App()

const surface = new RollUpSurface({
  segments: SEGMENTS,
  gridCount: 6,
  subCount: 4,
  fillColor: 0xf0ece8,
  gridColor: 0x333333,
  subColor: 0x9aa4ad,
})
app.stage.add(surface)

// The tiling lies flat under the torus. It goes in the SCENE, not the stage:
// app.frame() fits the stage's bounding sphere, and a 34-unit plane would
// dominate a torus of radius ~8 and frame the picture on the floor instead.
const plane = new LatticePlane(new Complex(1, 0), new Complex(0, 1), { size: 34, opacity: 1 })
plane.rotation.x = -Math.PI / 2
plane.position.y = PLANE_Y
app.scene.add(plane)

/** Push the current lattice into both the surface and the tiling. */
function sync(): void {
  const state = live.current
  if (!state) return
  // The REDUCED basis, not the Hopf (fiber, edge) one: same lattice, same
  // torus, but a fundamental domain that shows rectangles as rectangles.
  const [w1, w2] = state.sheet
  surface.setLattice(w1, w2)
  plane.setLattice(w1, w2)
  applyRoll()
}

function applyRoll(): void {
  const state = live.current
  if (!state) return
  const t = Math.max(roll, TAU_MIN)
  surface.update((z: Complex) => state.fold(z, t))
  app.invalidate()
}

// ── the drag: the pad in the corner ────────────────────────────────────────
// A 2D inset, not a hit-test on the 3D plane. The pad shows the parallelogram
// at true scale with the realizable region drawn around it, it never fights the
// orbit controls for the pointer, and its whole surface is the handle — you
// press anywhere and τ′ goes there. Dragging solves at full accuracy but builds
// a light torus and inherits the projection pole; releasing re-solves at full
// resolution and re-picks the pole (~100 ms, once).
const pad = new LatticePad(live.tau, {
  maxIm: MAX_IM,
  onDrag: (tau) => setTau(tau, 'drag', 'pad'),
  onCommit: () => commit(),
})
pad.mount(document.body)

// ── the same lattice, as a point of moduli space ───────────────────────────
// Pinkall realizes EVERY modulus — F sits inside the realizable region — so
// this pad forbids nothing. What it does enforce is the BRANCH: dragging moves
// the lattice along its own representative, and stops at the wall where that
// representative leaves R rather than hopping to another one.
const moduli = new ModuliPad(live.tau, {
  anchor: 'bottom-right',
  allowed: (tauPrime) => inRealizableRegion(tauPrime),
  onDrag: (representative) => setTau(representative, 'drag', 'moduli'),
  onCommit: () => commit(),
})
moduli.mount(document.body)

/**
 * The one path every control goes through, so the floor, the parallelogram and
 * the moduli point can never disagree. `source` is only about which pad NOT to
 * write back to — moving a pad's own handle out from under the pointer mid-drag
 * makes it fight the user.
 */
function setTau(tau: Complex, quality: 'drag' | 'settle', source: 'floor' | 'pad' | 'moduli' = 'floor'): void {
  // The moduli pad has already chosen a legal representative on its branch;
  // clamping it again would drag it off that branch.
  const target = source === 'moduli' ? tau : clampToRegion(tau, MAX_IM)
  const ok = live.setTau(target, quality)
  pad.setValid(ok)
  if (ok) {
    if (source !== 'pad') pad.set(live.tau)
    if (source !== 'moduli') moduli.setRepresentative(live.tau)
    sync()
  }
  refreshReadout()
}

function commit(): void {
  live.settle()
  sync()
  refreshReadout()
}

// ── the same drag, directly on the lattice floor ───────────────────────────
// The WHOLE floor is the handle: press anywhere on it and ω₂ goes to that
// point. A small grab target on a 34-unit plane is a target you cannot find, so
// there is nothing to find — the floor is the control. Orbiting still works by
// dragging anywhere that is not the floor.
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
let draggingFloor = false

/** Where the pointer meets the lattice floor, in the plane's own coordinates. */
function floorAt(event: PointerEvent): Complex | null {
  const rect = app.renderer.domElement.getBoundingClientRect()
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
  raycaster.setFromCamera(pointer, app.camera)
  const hit = raycaster.intersectObject(plane, false)[0]
  return hit ? plane.toLocal(hit.point) : null
}

// Capture phase: OrbitControls listens on this same canvas in the bubble phase,
// so disabling it from a bubble-phase handler would come too late — it would
// already have started rotating the camera on this very event.
app.renderer.domElement.addEventListener(
  'pointerdown',
  (event) => {
    const at = floorAt(event)
    if (!at) return
    draggingFloor = true
    app.controls.enabled = false
    // ω₁ is pinned at 2π, so the point IS τ′ = ω₂/ω₁ once divided through.
    setTau(at.scale(1 / (2 * Math.PI)), 'drag')
  },
  { capture: true },
)

app.renderer.domElement.addEventListener('pointermove', (event) => {
  if (!draggingFloor) return
  const at = floorAt(event)
  if (at) setTau(at.scale(1 / (2 * Math.PI)), 'drag')
})

for (const end of ['pointerup', 'pointercancel'] as const) {
  window.addEventListener(end, () => {
    if (!draggingFloor) return
    draggingFloor = false
    app.controls.enabled = true
    commit()
  })
}

// ── panel ──────────────────────────────────────────────────────────────────
const panel = new ControlPanel({ title: 'roll-up-live' })
const latticeTab = panel.tab('Lattice')
const foldTab = panel.tab('Fold')
const renderTab = panel.tab('Render')

const tauLabel = latticeTab.label('τ′')
const shapeLabel = latticeTab.label('Profile')

function refreshReadout(): void {
  tauLabel.set(`${live.tau.re.toFixed(4)} + ${live.tau.im.toFixed(4)}i`)
  const c = live.current?.candidate
  shapeLabel.set(c ? `${c.stratum}, ${c.n} lobes` : '—')
}

latticeTab.button('Hexagonal', () => jumpTo(new Complex(0.5, Math.sqrt(3) / 2)))
latticeTab.button('Square', () => jumpTo(new Complex(0.5, 0.5)))

function jumpTo(tau: Complex): void {
  setTau(tau, 'settle')
  frame()
}

for (const [label, layer] of [
  ['Tiling', 'grid'],
  ['Lattice points', 'points'],
  ['Fundamental domain', 'domain'],
  ['Basis vectors', 'basis'],
] as const) {
  latticeTab.toggle(label, true, (on) => {
    plane.setLayer(layer, on)
    app.invalidate()
  })
}

const rollSlider = foldTab.slider('Roll (0 flat … 1 torus)', { min: 0, max: 1, step: 0.005, value: roll }, (v) => {
  roll = v
  applyRoll()
})
const playBtn = foldTab.button('Pause', () => {
  playing = !playing
  playBtn.setLabel(playing ? 'Pause' : 'Play')
})
foldTab.slider('Grid density', { min: 2, max: 16, step: 1, value: 6 }, (v) => {
  if (surface.uniforms) surface.uniforms.uGridCount.value = v
  app.invalidate()
})

const samplesLabel = renderTab.label('Samples', '—')
renderTab.toggle('Path trace', false, (on) => {
  app.mode = on ? 'trace' : 'live'
  if (!on) samplesLabel.set('—')
})
app.trace.onProgress = (s) => samplesLabel.set(String(s))
renderTab.slider('Exposure', { min: 0.2, max: 3, step: 0.05, value: app.renderer.toneMappingExposure }, (v) => {
  app.renderer.toneMappingExposure = v
})
renderTab.button('Screenshot', () => void saveScreenshot(app, 'roll-up-live.png'))

/** Frame on the rolled-up torus — the stable pose, so the camera does not pump. */
function frame(): void {
  const held = roll
  roll = 1
  applyRoll()
  app.frame({ azimuth: 0.4, elevation: 0.45, fill: 0.7 })
  roll = held
  applyRoll()
}

// ── studio, go ─────────────────────────────────────────────────────────────
app.setStudio(paperWhite)
panel.mount(document.body)

live.setTau(live.tau, 'settle')
sync()
frame()
refreshReadout()

function animate(): void {
  requestAnimationFrame(animate)
  if (!playing) return
  roll += dir * 0.006
  if (roll >= 1) {
    roll = 1
    dir = -1
  } else if (roll <= TAU_MIN) {
    roll = TAU_MIN
    dir = 1
  }
  rollSlider.set(roll)
  applyRoll()
}
requestAnimationFrame(animate)
app.start()

export {}
