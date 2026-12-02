/**
 * A CM elliptic curve's points, honestly placed on its Hopf torus, for the
 * gallery demos (frobenius-torus, group-torus).
 *
 * THE TORUS depends only on the curve: its lattice class τ. We find the
 * representative τ′ Pinkall's construction realizes (solveProfileCurve, once),
 * then re-solve at that τ′ with the banded lobe count the other gallery tori
 * use (solveProfileAt + lobesByHeight), so every torus in the collection has
 * the same calm look. The fold's projection pole is chosen once per curve.
 *
 * THE POINTS are E(F_{p^k}) = ker(Mᵏ − I), exact, as (x + yτ)/N ∈ ℂ/Λ, carried
 * to the Hopf lattice by the homothety λ of matchLattices — the same map
 * buildTorusScene uses, not a coordinate relabelling, so Frobenius really is
 * multiplication by a complex number on this flat torus.
 *
 * Point sizes are set on the FLAT torus and carried through the conformal
 * factor of the projection, so equal discs downstairs stay equal discs on the
 * curved surface.
 */
import * as THREE from 'three'

import { lobesByHeight } from '@/author/live-torus'
import { type CurveData, type CurvePoints, type TorusPoint, pointsOver, tauOf } from '@/math/arithmetic'
import { Complex, Vec3, Vec4 } from '@/math/core'
import { solveProfileAt, solveProfileCurve } from '@/math/families'
import { HopfTorus, S3Projection, rollUpFold, rollUpPole } from '@/math/hopf'
import { matchLattices, reducedBasis } from '@/math/lattice'

export interface CurveTorus {
  hopf: HopfTorus
  /** λ: (x + yτ)/N ↦ λ·(x + yτ)/N ∈ ℂ/Λ_Hopf (after conjugation when flip). */
  lambda: Complex
  flip: boolean
  /** The reduced basis of Λ_Hopf — the honest drawn fundamental domain. */
  sheet: [Complex, Complex]
  /** ℂ/Λ_Hopf → ℝ³ (the torus in S³, stereographically projected). */
  fold: (z: Complex) => Vec3
  /** Conformal factor of fold at z: world length per flat length. */
  stretch: (z: Complex) => number
}

const cache = new Map<string, CurveTorus>()

/**
 * 'fold' — the pole rollUpPole picks (keeps the roll-up animation calm; the
 * look of the other gallery tori). 'far' — the point of S³ farthest from the
 * torus, which makes the projection as even as it can be: the conformal
 * factor varies least over the surface, so areas on the flat torus stay
 * comparable on screen. Both are honest stereographic projections.
 */
export type PoleChoice = 'fold' | 'far'

export function curveTorus(data: CurveData, pole: PoleChoice = 'fold'): CurveTorus {
  const key = `${data.form.a},${data.form.b},${data.form.c}|${pole}`
  const hit = cache.get(key)
  if (hit) return hit

  const tau = tauOf(data.form)
  const home = solveProfileCurve(tau)[0]
  if (!home) throw new Error(`no Hopf torus realizes τ = ${tau.re} + ${tau.im}i`)
  const calm = solveProfileAt(home.tauPrime, {
    samples: 512,
    torusSamples: 512,
    preferredLobes: lobesByHeight(home.tauPrime),
    targetAmplitude: 0.5,
  })
  const hopf = calm?.torus ?? new HopfTorus(home.curve)
  const flip = home.rep.flip
  const { lambda } = matchLattices(flip ? new Complex(-tau.re, tau.im) : tau, hopf.area, hopf.length)

  const [w1, w2] = hopf.lattice
  const center = w1.scale(0.5).add(w2.scale(0.5))
  const proj = new S3Projection()
  proj.pole = pole === 'far' ? farPole(hopf) : rollUpPole(hopf, center)
  const fold1 = rollUpFold(hopf, proj, center)
  const fold = (z: Complex) => fold1(z, 1)
  const eps = 1e-4
  const stretch = (z: Complex) => {
    const a = fold(z)
    const b = fold(new Complex(z.re + eps, z.im))
    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / eps
  }
  const out: CurveTorus = { hopf, lambda, flip, sheet: reducedBasis(w1, w2), fold, stretch }
  cache.set(key, out)
  return out
}

/** The point of S³ farthest from the torus (max-min distance over a sample grid). */
function farPole(hopf: HopfTorus): Vec4 {
  const [w1, w2] = hopf.lattice
  const grid: Vec4[] = []
  for (let a = 0; a < 1; a += 1 / 40)
    for (let b = 0; b < 1; b += 1 / 40) grid.push(hopf.rollUp(w1.scale(a).add(w2.scale(b))))
  // candidates: a deterministic spread over S³ (normalized lattice points), plus antipodes of the torus
  const cands: Vec4[] = grid.filter((_, i) => i % 7 === 0).map((x) => new Vec4(-x.x, -x.y, -x.z, -x.w))
  const s = [-1, -0.5, 0, 0.5, 1]
  for (const x of s) for (const y of s) for (const z of s) for (const w of s) {
    const n = Math.hypot(x, y, z, w)
    if (n > 0) cands.push(new Vec4(x / n, y / n, z / n, w / n))
  }
  const score = (c: Vec4) => {
    let m = Infinity
    for (const x of grid) m = Math.min(m, Math.hypot(x.x - c.x, x.y - c.y, x.z - c.z, x.w - c.w))
    return m
  }
  let best = cands[0]!, bestS = -1
  for (const c of cands) { const sc = score(c); if (sc > bestS) { bestS = sc; best = c } }
  // polish: a few rounds of local random search around the best
  let step = 0.2
  let seed = 1
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let round = 0; round < 6; round++, step *= 0.5)
    for (let t = 0; t < 40; t++) {
      const c = new Vec4(best.x + step * rnd(), best.y + step * rnd(), best.z + step * rnd(), best.w + step * rnd()).normalize()
      const sc = score(c)
      if (sc > bestS) { bestS = sc; best = c }
    }
  return best
}

/** Reduce z into the fundamental parallelogram {aω₁ + bω₂ : a, b ∈ [0, 1)}. */
export function toFundamental(z: Complex, [w1, w2]: [Complex, Complex]): Complex {
  const det = w1.re * w2.im - w1.im * w2.re
  const frac = (x: number) => {
    const f = x - Math.floor(x)
    return f > 1 - 1e-9 ? 0 : f
  }
  const a = (z.re * w2.im - z.im * w2.re) / det
  const b = (w1.re * z.im - w1.im * z.re) / det
  return w1.scale(frac(a)).add(w2.scale(frac(b)))
}

/** The translate of z mod Λ nearest to `near`. */
export function nearestTranslate(z: Complex, near: Complex, [w1, w2]: [Complex, Complex]): Complex {
  const det = w1.re * w2.im - w1.im * w2.re
  const d = z.sub(near)
  const a = Math.round((d.re * w2.im - d.im * w2.re) / det)
  const b = Math.round((w1.re * d.im - w1.im * d.re) / det)
  let best = z
  let bestLen = Infinity
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const c = z.sub(w1.scale(a + i)).sub(w2.scale(b + j))
      const l = Math.hypot(c.re - near.re, c.im - near.im)
      if (l < bestLen) { bestLen = l; best = c }
    }
  return best
}

export interface PlacedPoints {
  E: CurvePoints
  pts: TorusPoint[]
  /** Flat positions in the fundamental parallelogram of hopf.lattice. */
  flat: Complex[]
  /** The flat image of the coordinate unit vectors: P ↦ x·unit₀ + y·unit₁ mod Λ. */
  unit: [Complex, Complex]
  index: Map<string, number>
}

export const pointKey = (P: TorusPoint) => `${P.x},${P.y}`

export function placePoints(data: CurveData, k: number, T: CurveTorus): PlacedPoints {
  const E = pointsOver(data, k)
  const pts = E.points()
  const tau = tauOf(data.form)
  const flat = pts.map((P) => {
    let z = E.toComplex(P)
    if (T.flip) z = z.conj()
    return toFundamental(T.lambda.mul(z), T.hopf.lattice)
  })
  const unitTau = T.flip ? tau.conj() : tau
  const unit: [Complex, Complex] = [T.lambda.scale(1 / E.N), T.lambda.mul(unitTau).scale(1 / E.N)]
  const index = new Map(pts.map((P, i) => [pointKey(P), i]))
  return { E, pts, flat, unit, index }
}

/** Typical spacing between points on the flat torus. */
export function flatSpacing(T: CurveTorus, count: number): number {
  const [w1, w2] = T.hopf.lattice
  return Math.sqrt(Math.abs(w1.re * w2.im - w1.im * w2.re) / Math.max(1, count))
}

// ── renderables ────────────────────────────────────────────────────────────

/** Balls at given world positions, one draw call. Raycastable (instanceId). */
export class Balls extends THREE.InstancedMesh {
  constructor(capacity: number, material: THREE.Material, detail: [number, number] = [18, 12]) {
    super(new THREE.SphereGeometry(1, detail[0], detail[1]), material, capacity)
    this.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
    this.count = 0
    this.frustumCulled = false
  }

  set(positions: Vec3[], radii: number[], colors: THREE.Color[]): void {
    const m = new THREE.Matrix4()
    this.count = positions.length
    positions.forEach((p, i) => {
      const r = radii[i]!
      m.makeScale(r, r, r).setPosition(p.x, p.y, p.z)
      this.setMatrixAt(i, m)
      this.setColorAt(i, colors[i]!)
    })
    this.instanceMatrix.needsUpdate = true
    if (this.instanceColor) this.instanceColor.needsUpdate = true
    this.boundingBox = null
    this.computeBoundingSphere()
  }
}

/** A tube along a flat polyline, rolled onto the torus. */
export function tubeAlong(
  T: CurveTorus,
  flatPts: Complex[],
  radius: number,
  material: THREE.Material,
  opts: { closed?: boolean; samplesPerUnit?: number } = {},
): THREE.Mesh {
  const per = opts.samplesPerUnit ?? 24
  const out: THREE.Vector3[] = []
  const n = flatPts.length
  const segs = opts.closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const a = flatPts[i]!, b = flatPts[(i + 1) % n]!
    const steps = Math.max(4, Math.ceil(Math.hypot(b.re - a.re, b.im - a.im) * per))
    for (let s = 0; s < steps; s++) {
      const p = T.fold(a.add(b.sub(a).scale(s / steps)))
      out.push(new THREE.Vector3(p.x, p.y, p.z))
    }
  }
  if (!opts.closed) {
    const p = T.fold(flatPts[n - 1]!)
    out.push(new THREE.Vector3(p.x, p.y, p.z))
  }
  const curve = new THREE.CatmullRomCurve3(out, !!opts.closed, 'centripetal')
  return new THREE.Mesh(new THREE.TubeGeometry(curve, out.length * 2, radius, 8, !!opts.closed), material)
}

/** Dispose and remove every child of a group. */
export function clearGroup(g: THREE.Group): void {
  for (const c of [...g.children]) {
    g.remove(c)
    const m = c as THREE.Mesh
    m.geometry?.dispose()
  }
}

/** The torus as an indexed mesh over the reduced fundamental domain; uv = sheet coordinates. */
export function torusGeometry(T: CurveTorus, seg = 200): THREE.BufferGeometry {
  const [w1, w2] = T.sheet
  const pos = new Float32Array((seg + 1) * (seg + 1) * 3)
  const uv = new Float32Array((seg + 1) * (seg + 1) * 2)
  let a = 0, u = 0
  for (let i = 0; i <= seg; i++)
    for (let j = 0; j <= seg; j++) {
      const p = T.fold(w1.scale(j / seg).add(w2.scale(i / seg)))
      pos[a++] = p.x; pos[a++] = p.y; pos[a++] = p.z
      uv[u++] = j / seg; uv[u++] = i / seg
    }
  const index: number[] = []
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < seg; j++) {
      const q = i * (seg + 1) + j
      index.push(q, q + 1, q + seg + 1, q + seg + 1, q + 1, q + seg + 2)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

/**
 * Click-to-pick on a canvas: a click (not an orbit drag) is raycast against the
 * torus and the balls; a hit on the surface takes the nearest ball within a few
 * radii. Calls back with the instance index, or null for a miss.
 */
export function onPick(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  surface: THREE.Object3D,
  balls: Balls,
  near: (hit: THREE.Vector3) => number | null,
  cb: (i: number | null) => void,
): void {
  const ray = new THREE.Raycaster()
  let down: [number, number] | null = null
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY] })
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera)
    const first = ray.intersectObjects([surface, balls], false)[0]
    if (!first) return cb(null)
    if (first.object === balls && first.instanceId !== undefined) return cb(first.instanceId)
    cb(near(first.point))
  })
}
