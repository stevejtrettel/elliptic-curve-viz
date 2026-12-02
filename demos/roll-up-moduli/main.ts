/**
 * roll-up-moduli — the quiet version: a flat torus rolling up in the middle of
 * an otherwise empty screen, and one small inset saying which torus it is.
 *
 * `demos/roll-up-live` has every control at once — the lattice floor, the
 * parallelogram, a panel, the moduli point. That is a workbench. This is the
 * picture: nothing on screen but the surface and its modulus, so the only
 * things to look at are the shape and where it sits in ℍ/SL₂(ℤ).
 *
 * Drag the inset and the torus becomes a different one, mid-fold. Pinkall's
 * construction realizes EVERY modulus — the standard fundamental domain sits
 * inside the realizable region — so nothing in the inset is out of bounds. What
 * the drag does respect is the branch: it moves the lattice along its own
 * representative and stops where that representative leaves the realizable
 * region, rather than jumping to a different embedding of the same modulus.
 * (See @/math/lattice/branch and @/author/moduli-pad.)
 *
 * The fold is the honest growing-sphere homotopy, not a bend: at parameter τ
 * the picture is the genuine radius-1/τ Pinkall torus in S³ stereographically
 * projected. τ = 1 is the torus; τ → 0 unrolls it to its flat fundamental
 * parallelogram.
 */
import { LiveTorus, ModuliPad } from '@/author'
import { RollUpSurface } from '@/geometry'
import type { CurveData } from '@/math/arithmetic'
import { Complex } from '@/math/core'
import { inRealizableRegion } from '@/math/families'
import { App, paperWhite } from '@/studio'

const TAU_MIN = 0.02 // fold(·, 0) is a 0/0 limit; clamp just above
const SEGMENTS: [number, number] = [96, 96]

// Fold timing, in seconds: unroll, rest flat, roll back up, rest as a torus.
const UNROLL = 4
const FLAT = 1.5
const ROLL = 4
const TORUS = 2.5
const PERIOD = UNROLL + FLAT + ROLL + TORUS

// Any lattice seeds it — this demo is about shape, not arithmetic. Disc −3
// gives the hexagonal τ′ = ½ + (√3/2)i.
const SEED: CurveData = { form: { a: 1n, b: 1n, c: 1n }, trace: 1n, p: 7n, sign: 1 }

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

let roll = 1

function applyRoll(): void {
  const state = live.current
  if (!state) return
  const t = Math.max(roll, TAU_MIN)
  surface.update((z: Complex) => state.fold(z, t))
  app.invalidate()
}

function sync(): void {
  const state = live.current
  if (!state) return
  surface.setLattice(state.sheet[0], state.sheet[1])
  applyRoll()
}

// ── the one inset ──────────────────────────────────────────────────────────
const moduli = new ModuliPad(live.tau, {
  anchor: 'bottom-left',
  size: [180, 200],
  allowed: (tauPrime) => inRealizableRegion(tauPrime),
  onDrag: (representative) => {
    if (live.setTau(representative, 'drag')) sync()
  },
  onCommit: () => {
    live.settle()
    sync()
  },
})
moduli.mount(document.body)

// ── camera ─────────────────────────────────────────────────────────────────
/**
 * Frame ONCE, for both ends of the fold. The flat parallelogram and the rolled
 * torus are different sizes, so fitting the torus alone lets the flat state
 * overflow the screen halfway through every loop. Measure both and pull back by
 * whichever is larger — then never touch the camera again, so nothing pumps.
 */
function frameWholeFold(): void {
  roll = TAU_MIN
  applyRoll()
  const flat = app.stageBounds().radius
  roll = 1
  applyRoll()
  const torus = app.stageBounds().radius
  app.frame({ azimuth: 0.4, elevation: 0.42, fill: 0.78 * Math.min(1, torus / flat) })
}

// Slow drift, so a still page has something to watch. It yields for good the
// moment the viewer takes the camera themselves — two things moving the camera
// is worse than either.
app.controls.autoRotate = true
app.controls.autoRotateSpeed = 0.5
app.controls.addEventListener('start', () => {
  app.controls.autoRotate = false
})

// ── go ─────────────────────────────────────────────────────────────────────
app.setStudio(paperWhite)
live.setTau(live.tau, 'settle')
sync()
frameWholeFold()

/** Eased fold: unroll, hold flat, roll up, hold as a torus. */
function rollAt(elapsed: number): number {
  const phase = elapsed % PERIOD
  const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x)
  if (phase < UNROLL) return 1 - ease(phase / UNROLL)
  if (phase < UNROLL + FLAT) return 0
  if (phase < UNROLL + FLAT + ROLL) return ease((phase - UNROLL - FLAT) / ROLL)
  return 1
}

const start = performance.now()
function animate(): void {
  requestAnimationFrame(animate)
  roll = rollAt((performance.now() - start) / 1000)
  applyRoll()
}
requestAnimationFrame(animate)
app.start()

export {}
