/**
 * alpha-paraboloid — a sketch, to see whether the picture is worth building.
 *
 * Frobenius at p has eigenvalues α, ᾱ with α·ᾱ = p, so |α|² = p exactly. Plot α
 * in the plane and lift it to height p and every prime lands on the paraboloid
 * y = x² + z². Normalizing by the largest prime makes that the unit paraboloid.
 *
 * Blue = split, amber = supersingular (a_p = 0, so α = ±i√p — these run up the
 * imaginary axis). For a CM curve the blue points sit on the CM lattice; for a
 * curve without CM they do not sit on anything.
 */
import * as THREE from 'three'

import { parseCurveEquation } from '@/math/core'
import { primesUpTo, traceOverFp } from '@/math/finite-field'
import { App, ControlPanel, paperWhite, saveScreenshot } from '@/studio'

const R = 5 // world radius of the bowl's rim
const HEIGHT = 5 // world height at the rim

const PRESETS = [
  { label: 'x³ − x — CM by ℚ(i)', f: 'x^3 - x' },
  { label: 'x³ + 1 — CM by ℚ(√−3)', f: 'x^3 + 1' },
  { label: '4x³ − 4x² − 40x − 79 — conductor 11, no CM', f: '4x^3 - 4x^2 - 40x - 79' },
  { label: 'x³ + x + 1 — no CM', f: 'x^3 + x + 1' },
]
const SWEEPS = [500, 2000, 8000, 20000]

let source = PRESETS[0]!.f
let maxPrime = 2000
let radius = 0.05
let conjugates = true

const app = new App()
const geometry = new THREE.SphereGeometry(1, 10, 7)
const material = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0 })
let points: THREE.InstancedMesh | null = null

const SPLIT = new THREE.Color(0x2f6fd0)
const SUPERSINGULAR = new THREE.Color(0xe0a23c)

function rebuild(): void {
  if (points) {
    app.stage.remove(points)
    points.dispose()
  }

  const f = parseCurveEquation(source)
  const scale = 1 / Math.sqrt(maxPrime)
  const placed: { x: number; y: number; z: number; ss: boolean }[] = []
  let ss = 0

  for (const p of primesUpTo(maxPrime)) {
    const a = traceOverFp(p, f)
    if (a === null) continue
    // α = a/2 + i·√(4p − a²)/2, normalized so the rim is the unit circle.
    const re = (a / 2) * scale
    const im = (Math.sqrt(4 * p - a * a) / 2) * scale
    const y = (p / maxPrime) * HEIGHT // = (re² + im²)·HEIGHT, the paraboloid
    if (a === 0) ss++
    placed.push({ x: re * R, y, z: im * R, ss: a === 0 })
    if (conjugates) placed.push({ x: re * R, y, z: -im * R, ss: a === 0 })
  }

  points = new THREE.InstancedMesh(geometry, material, placed.length)
  const m = new THREE.Matrix4()
  placed.forEach((q, i) => {
    m.makeScale(radius * R, radius * R, radius * R).setPosition(q.x, q.y, q.z)
    points!.setMatrixAt(i, m)
    points!.setColorAt(i, q.ss ? SUPERSINGULAR : SPLIT)
  })
  points.instanceMatrix.needsUpdate = true
  if (points.instanceColor) points.instanceColor.needsUpdate = true
  points.castShadow = true
  points.receiveShadow = true
  app.stage.add(points)

  const good = conjugates ? placed.length / 2 : placed.length
  countLabel.set(`${good} primes · ${ss} supersingular (${((100 * ss) / good).toFixed(1)}%)`)
  app.invalidate()
}

// The bowl the points lie on: revolve the parabola (r, r²) about the axis.
const profile: THREE.Vector2[] = []
for (let i = 0; i <= 64; i++) {
  const r = i / 64
  profile.push(new THREE.Vector2(r * R, r * r * HEIGHT))
}
const bowl = new THREE.Mesh(
  new THREE.LatheGeometry(profile, 96),
  new THREE.MeshPhysicalMaterial({ color: 0xf2f0ec, roughness: 0.6, side: THREE.DoubleSide }),
)
bowl.receiveShadow = true
app.stage.add(bowl)

// ── panel ──────────────────────────────────────────────────────────────────
const panel = new ControlPanel({ title: 'alpha-paraboloid' })
const tab = panel.tab('Curve')
const countLabel = tab.label('Primes')

tab.dropdown('Curve', { options: PRESETS.map((c, i) => ({ label: c.label, value: String(i) })), value: '0' }, (v) => {
  source = PRESETS[Number(v)]!.f
  rebuild()
})
tab.dropdown(
  'Sweep',
  { options: SWEEPS.map((p) => ({ label: `p ≤ ${p}`, value: String(p) })), value: String(maxPrime) },
  (v) => {
    maxPrime = Number(v)
    rebuild()
  },
)
tab.slider('Point size', { min: 0.01, max: 0.15, step: 0.005, value: radius }, (v) => {
  radius = v
  rebuild()
})
tab.toggle('Conjugate ᾱ', conjugates, (v) => {
  conjugates = v
  rebuild()
})
tab.toggle('Bowl', true, (v) => {
  bowl.visible = v
  app.invalidate()
})
tab.toggle('Path trace', false, (on) => {
  app.mode = on ? 'trace' : 'live'
})
tab.button('Screenshot', () => void saveScreenshot(app, 'alpha-paraboloid.png'))

app.setStudio(paperWhite)
panel.mount(document.body)
rebuild()
app.frame({ azimuth: 0.5, elevation: 0.5, fill: 0.85 })
app.start()

export {}
