/**
 * group-law — P + Q, drawn three ways, on one curve.
 *
 * Pick two points and watch the same addition happen by three mechanisms:
 *
 *   COVER   the universal cover ℂ. The preimage of E(F_p) is an entire LATTICE
 *           of dots — a refinement of Λ of index |E| — with the fundamental
 *           domains tiling underneath, one copy of the group in each. Addition
 *           here is not a construction: O, P, Q and P + Q are the corners of a
 *           PARALLELOGRAM, the two edges out of the origin are the lines to P
 *           and to Q, the other two are those lines translated, and the sum is
 *           the far vertex. That vertex is generally NOT in the base domain; it
 *           is congruent to the drawn point mod Λ, and both are marked with the
 *           translation between them, because that congruence IS "mod Λ".
 *
 *   PATCH   the affine patch over F_p. The chord through P and Q wraps around
 *           the cell — it is a real line of slope m, so it leaves the top and
 *           re-enters at the bottom — strikes the curve in exactly one more
 *           point R, and P + Q is R reflected in y ↦ −y. Both the wrap and the
 *           reflection are drawn, so the construction can be followed by eye.
 *
 *   TORUS   the cover picture lifted by the parameterization: the same
 *           parallelogram, its straight edges now geodesics that wrap.
 *
 * WHY THEY AGREE is the content: ℂ/Λ ≅ E(F_p) carries vector addition to the
 * chord-and-tangent law. The cover view is the one that explains the other two.
 *
 * THE TWO SIDES ARE MATCHED BY INDEX. `CubicGroup.points()` and
 * `CurvePoints.points()` both enumerate i·g₁ + j·g₂ with i outermost, so index
 * i means the same element in both — a CHOICE of isomorphism (any automorphism
 * of ℤ/n₁ × ℤ/n₂ would serve), made once, here.
 */
import * as THREE from 'three'

import {
  CURVES,
  CurveScene,
  additionParallelogram,
  coverLattice,
  rollUpSegments,
  shortestLift,
  wrapChord,
} from '@/author'
import { LatticePlane, PointCloud, ProjectivePlaneMesh, TubeSet, colored, matte } from '@/geometry'
import { Complex } from '@/math/core'
import {
  CubicGroup,
  FiniteField,
  ProjectivePlane,
  type ProjectivePoint,
  fittedGridEmbedding,
  ySquaredCubic,
} from '@/math/finite-field'
import { App, ControlPanel, paperWhite, saveScreenshot } from '@/studio'

type View = 'cover' | 'patch' | 'torus'

const FRAME = 3 // world half-width of the affine patch
const CELLS = 3.2 // how many fundamental domains across the cover

const DIM = 0x8fa6bf
const O_COLOR = 0x1a2733
const P_COLOR = 0xe0a23c
const Q_COLOR = 0x4a9d6f
const SUM_COLOR = 0x7b5ea7
const THIRD_COLOR = 0xe0625f
const LINE_COLOR = 0x5b6b7c

/**
 * Curves that can be drawn in the patch — the torus side needs only the
 * quadratic form, but the F_p side needs the equation whose solutions it plots.
 * Ordered by size, and labelled with it, because size is what decides whether
 * this demo shows you anything.
 */
const CATALOG = CURVES.filter((c) => c.data.equation)
  .map((curve) => ({ curve, size: Number(curve.data.p) + 1 - Number(curve.data.trace) }))
  .sort((a, b) => a.size - b.size)

/**
 * Start on the smallest curve with room to move. The F₅ curves in the catalog
 * have 2–6 points, where the group is too small to be worth an addition — every
 * sum is forced, and a chord over F₅ has almost nowhere to wrap. Twenty points
 * is where both pictures start saying something; that lands on p = 23.
 */
const ENOUGH_POINTS = 20
let curveIndex = Math.max(
  0,
  CATALOG.findIndex((c) => c.size >= ENOUGH_POINTS),
)
let view: View = 'cover'
let iP = 1
let iQ = 2

const app = new App()
let group!: CubicGroup
let scene!: CurveScene
let staged: THREE.Group | null = null
const torusExtras: THREE.Object3D[] = []

function loadCurve(): void {
  const entry = CATALOG[curveIndex]!.curve
  const { equation, p } = entry.data
  group = new CubicGroup(ySquaredCubic(Number(p), [Number(equation!.g), Number(equation!.f), 0, 1]))

  scene?.dispose()
  scene = new CurveScene({
    curve: entry.data,
    k: 1, // both descriptions must be E(F_p) for the index correspondence to hold
    colorMode: 'uniform',
    color: DIM,
    pointRadius: 0.05,
    onChange: () => app.invalidate(),
  })
  iP = Math.min(iP, group.size - 1)
  iQ = Math.min(iQ, group.size - 1)
}

/** The two chosen points, as lifts to ℂ nearest the origin, and their sum. */
function corners(): { zP: Complex; zQ: Complex; far: Complex } {
  const { flat, hopf } = scene.scene
  const zP = shortestLift(flat[iP]!, hopf.lattice)
  const zQ = shortestLift(flat[iQ]!, hopf.lattice)
  return { zP, zQ, far: zP.add(zQ) }
}

// ── view 1: the universal cover ─────────────────────────────────────────────
function buildCover(): THREE.Group {
  const { flat, hopf } = scene.scene
  const [w1, w2] = hopf.lattice
  const span = CELLS * Math.max(Math.hypot(w1.re, w1.im), Math.hypot(w2.re, w2.im))
  const holder = new THREE.Group()

  // the fundamental domains, tiled, with the base one shaded
  const plane = new LatticePlane(w1, w2, {
    size: span,
    pointRadius: 0.02 * span,
    lineWidth: 0.004 * span,
    showBasis: true,
  })
  plane.rotation.x = -Math.PI / 2 // lie flat, like a figure on paper
  holder.add(plane)

  // Rotated flat, the cover's (re, im) reads as world (x, −z).
  const at = (z: Complex, y = 0.02 * span) => new THREE.Vector3(z.re, y, -z.im)

  // THE LATTICE OF DOTS: every representative of every point of E, across the
  // window — not one cell's worth. Reach far enough to fill the visible plane.
  const reach = latticeReach([w1, w2], span / 2)
  const cover = coverLattice(flat, [w1, w2], reach)
  const dotRadius = 0.012 * span
  const cloud = new THREE.InstancedMesh(new THREE.SphereGeometry(dotRadius, 14, 10), matte(DIM), cover.length)
  const m = new THREE.Matrix4()
  cover.forEach(({ z }, i) => cloud.setMatrixAt(i, m.identity().setPosition(at(z))))
  cloud.instanceMatrix.needsUpdate = true
  cloud.castShadow = true
  holder.add(cloud)

  // the parallelogram: the two edges out of O, and the two translates
  const { zP, zQ, far } = corners()
  const edges = additionParallelogram(zP, zQ)
  const edgeStyle = [
    [P_COLOR, 0.9],
    [Q_COLOR, 0.9],
    [P_COLOR, 0.5],
    [Q_COLOR, 0.5],
  ] as [number, number][]
  edges.forEach(([from, to], i) => {
    const [color, weight] = edgeStyle[i]!
    holder.add(rod(at(from), at(to), 0.008 * span * weight, matte(color)))
  })

  for (const [z, color, size] of [
    [new Complex(0, 0), O_COLOR, 1.5],
    [zP, P_COLOR, 1.9],
    [zQ, Q_COLOR, 1.9],
    [far, SUM_COLOR, 2.2],
  ] as [Complex, number, number][]) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(dotRadius * size, 20, 14), matte(color))
    ball.position.copy(at(z, 0.03 * span))
    ball.castShadow = true
    holder.add(ball)
  }

  // …and where that far vertex lands once reduced mod Λ
  const sumIndex = group.indexOf(group.add(group.points()[iP]!, group.points()[iQ]!))
  if (sumIndex !== null) {
    const drawn = flat[sumIndex]!
    const ball = new THREE.Mesh(new THREE.SphereGeometry(dotRadius * 1.6, 20, 14), matte(SUM_COLOR))
    ball.position.copy(at(drawn, 0.03 * span))
    holder.add(ball)
    if (Math.hypot(far.re - drawn.re, far.im - drawn.im) > 1e-9) {
      holder.add(rod(at(far, 0.03 * span), at(drawn, 0.03 * span), 0.003 * span, matte(SUM_COLOR)))
    }
  }
  return holder
}

/** How many lattice steps each way are needed to cover a disc of radius `r`. */
function latticeReach([w1, w2]: [Complex, Complex], r: number): [number, number] {
  const det = Math.abs(w1.re * w2.im - w1.im * w2.re)
  // A step in one direction moves at least (area / length of the other) away.
  const h1 = det / Math.hypot(w2.re, w2.im)
  const h2 = det / Math.hypot(w1.re, w1.im)
  return [Math.ceil(r / h1) + 1, Math.ceil(r / h2) + 1]
}

// ── view 2: the affine patch, where the chord wraps ─────────────────────────
function buildPatch(): THREE.Group {
  const p = group.field.p
  const points = group.points()
  const P = points[iP]!
  const Q = points[iQ]!
  const third = group.thirdOn(P, Q)
  const sum = group.add(P, Q)
  const chord = group.chordOf(P, Q)

  const plane = new ProjectivePlane(new FiniteField(p), fittedGridEmbedding(p, FRAME, 0.6))
  const radius = (0.3 * FRAME) / Math.sqrt(p)
  const holder = new THREE.Group()
  holder.add(
    new ProjectivePlaneMesh(plane, {
      layers: [
        { points, material: colored(DIM), radius: radius * 0.85 },
        { points: [third], material: colored(THIRD_COLOR), radius: radius * 1.15 },
        { points: [P], material: colored(P_COLOR), radius: radius * 1.35 },
        { points: [Q], material: colored(Q_COLOR), radius: radius * 1.35 },
        { points: [sum], material: colored(SUM_COLOR), radius: radius * 1.35 },
      ],
      background: false,
      showGridLines: p <= 41,
      gridLineRadius: radius * 0.07,
    }),
  )

  const world = (x: number, y: number) => {
    const [wx, wy, wz] = plane.embed(p, [x, y, 1])
    return new THREE.Vector3(wx, wy, wz)
  }

  // the chord, cut where it leaves the cell and re-enters
  if (chord) {
    for (const [[x0, y0], [x1, y1]] of wrapChord(chord, p)) {
      holder.add(rod(world(x0, y0), world(x1, y1), radius * 0.22, matte(LINE_COLOR)))
    }
  }
  // and the reflection R ↦ −R that turns the third point into the sum
  if (third[2] !== 0 && third[1] !== 0) {
    holder.add(rod(world(third[0], third[1]), world(sum[0], sum[1]), radius * 0.3, matte(SUM_COLOR)))
  }
  return holder
}

/** A thin cylinder from `from` to `to`. */
function rod(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const along = new THREE.Vector3().subVectors(to, from)
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, along.length(), 10), material)
  mesh.position.copy(from).addScaledVector(along, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize())
  mesh.castShadow = true
  return mesh
}

// ── view 3: the cover picture, lifted by the parameterization ──────────────
function buildTorus(): THREE.Group {
  const { hopf } = scene.scene
  const { zP, zQ, far } = corners()
  const edges = additionParallelogram(zP, zQ)

  // Edges 0 and 2 are translates of each other, as are 1 and 3 — same colors as
  // the cover, so the same parallelogram is recognizable rolled up.
  for (const [pick, color] of [
    [[0, 2], P_COLOR],
    [[1, 3], Q_COLOR],
  ] as [number[], number][]) {
    const tubes = new TubeSet(
      rollUpSegments(
        hopf,
        pick.map((i) => edges[i]!),
      ),
      { radius: 0.018, material: colored(color) },
    )
    scene.group.add(tubes)
    torusExtras.push(tubes)
  }

  // the four corners, marked on the torus exactly as in the cover
  const marks = [new Complex(0, 0), zP, zQ, far]
  const colors = new Float32Array(marks.length * 3)
  ;[O_COLOR, P_COLOR, Q_COLOR, SUM_COLOR].forEach((hex, i) => {
    const c = new THREE.Color(hex)
    colors.set([c.r, c.g, c.b], 3 * i)
  })
  const corners3 = new PointCloud(
    marks.map((z) => hopf.rollUp(z, { exact: true })),
    { baseRadius: 0.09, colors },
  )
  scene.group.add(corners3)
  torusExtras.push(corners3)

  const holder = new THREE.Group()
  holder.add(scene.group)
  return holder
}

// ── switching ──────────────────────────────────────────────────────────────
function rebuild(): void {
  if (staged) app.stage.remove(staged)
  for (const extra of torusExtras) scene.group.remove(extra)
  torusExtras.length = 0

  staged = view === 'cover' ? buildCover() : view === 'patch' ? buildPatch() : buildTorus()
  app.stage.add(staged)
  report()
  app.invalidate()
}

function frame(): void {
  if (view === 'torus') app.frame({ azimuth: 0.4, elevation: 0.5, fill: 0.85 })
  else app.frame({ azimuth: 0, elevation: Math.PI / 2 - 0.02, fill: 0.92 })
}

// ── panel ──────────────────────────────────────────────────────────────────
const panel = new ControlPanel({ title: 'group-law' })
const tab = panel.tab('Add')
const viewTab = panel.tab('View')

const name = (pt: ProjectivePoint) => (pt[2] === 0 ? 'O' : `(${pt[0]}, ${pt[1]})`)

const pDrop = tab.dropdown('P', { options: [], value: '0' }, (v) => {
  iP = Number(v)
  rebuild()
})
const qDrop = tab.dropdown('Q', { options: [], value: '0' }, (v) => {
  iQ = Number(v)
  rebuild()
})
const sumLabel = tab.label('P + Q')
const thirdLabel = tab.label('Third point')
const groupLabel = tab.label('Group')

function refreshPointMenus(): void {
  const options = group.points().map((pt, i) => ({ label: `${i}: ${name(pt)}`, value: String(i) }))
  pDrop.setOptions(options, String(iP))
  qDrop.setOptions(options, String(iQ))
}

function report(): void {
  const points = group.points()
  const [P, Q] = [points[iP]!, points[iQ]!]
  sumLabel.set(`${name(P)} + ${name(Q)} = ${name(group.add(P, Q))}`)
  thirdLabel.set(`${name(group.thirdOn(P, Q))} — reflected to give the sum`)
  const [n1, n2] = group.structure
  groupLabel.set(`${n1 === 1 ? `Z/${n2}` : `Z/${n1} x Z/${n2}`} · ${group.size} points · F_${group.field.p}`)
}

viewTab.dropdown(
  'View',
  {
    options: [
      { label: 'Universal cover (parallelogram)', value: 'cover' },
      { label: 'Affine patch over F_p (chord)', value: 'patch' },
      { label: 'Hopf torus (lifted)', value: 'torus' },
    ],
    value: view,
  },
  (v) => {
    view = v as View
    rebuild()
    frame()
  },
)

viewTab.dropdown(
  'Curve',
  {
    options: CATALOG.map((c, i) => ({ label: `${c.curve.label} — ${c.size} points`, value: String(i) })),
    value: String(curveIndex),
  },
  (v) => {
    curveIndex = Number(v)
    loadCurve()
    refreshPointMenus()
    rebuild()
    frame()
  },
)

viewTab.toggle('Path trace', false, (on) => {
  app.mode = on ? 'trace' : 'live'
})
viewTab.button('Screenshot', () => void saveScreenshot(app, 'group-law.png'))

app.setStudio(paperWhite)
panel.mount(document.body)
loadCurve()
refreshPointMenus()
rebuild()
frame()
app.start()

export {}
