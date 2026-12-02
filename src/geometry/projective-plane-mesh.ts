/**
 * ProjectivePlaneMesh: the F_p×F_p view as three.js geometry. Every point of
 * P²(F_p) is a sphere; a generic layer system paints the curve's points (and
 * any other highlighted sets) over a glass background, last layer winning.
 * Optional grid-line tubes trace the embedding, and projective lines are drawn
 * as curves through the embedding (split at wraps for periodic embeddings).
 *
 * Unlike PointCloud/TubeSet this is a plain ℝ³ THREE.Group, NOT an
 * S3Renderable — the F_p view never touches S³.
 *
 * SIZED FOR LARGE p. A curve over F_p has about p points but the plane it sits
 * in has p²+p+1, so nothing here may touch the whole plane unless the caller
 * actually asked for the background lattice: layers are drawn from their own
 * point lists, and `plane.allPoints()` runs only when `background` is on. Each
 * layer is one InstancedMesh sharing a sphere, with the merged trace bake that
 * PointCloud uses (DESIGN §6 — the tracer has no instancing), so p ≈ 1000
 * is a thousand instances and one draw call rather than a thousand meshes.
 */
import * as THREE from 'three'

import { ProjectivePlane, type ProjectivePoint } from '@/math/finite-field'

import { TraceBaker } from './bake-instanced'
import { colored, glass } from './materials'

export interface PointLayer {
  /** Points as [X,Y,Z] projective, or [x,y] affine (auto-lifted to [x,y,1]). */
  points: ProjectivePoint[] | [number, number][]
  material: THREE.Material
  radius: number
}

export interface LineSpec {
  from: ProjectivePoint
  to: ProjectivePoint
  material: THREE.Material
  radius: number
}

export interface ProjectivePlaneMeshOptions {
  layers?: PointLayer[]
  lines?: LineSpec[]
  /**
   * Draw the p²+p+1 lattice points not claimed by any layer as background
   * spheres. false = plot ONLY the solutions (the layer points) — the standard
   * F_p scatter, and what keeps large p cheap (≈p spheres, not p²). Default true.
   */
  background?: boolean
  bgMaterial?: THREE.Material
  bgRadius?: number
  infinityBgMaterial?: THREE.Material
  infinityBgRadius?: number
  showGridLines?: boolean
  gridLineMaterial?: THREE.Material
  gridLineRadius?: number
}

/** Read a layer point as homogeneous coordinates ([x, y] is shorthand for [x:y:1]). */
function homogeneous(pt: number[]): ProjectivePoint {
  return pt.length === 2 ? [pt[0]!, pt[1]!, 1] : [pt[0]!, pt[1]!, pt[2]!]
}

export class ProjectivePlaneMesh extends THREE.Group {
  private readonly bakers: TraceBaker[] = []
  /** Materials this mesh cloned (and therefore owns); layer materials are the caller's. */
  private readonly ownedMaterials: THREE.Material[] = []

  constructor(plane: ProjectivePlane, options: ProjectivePlaneMeshOptions = {}) {
    super()

    const {
      layers = [],
      lines = [],
      background = true,
      bgMaterial = glass(),
      bgRadius = 0.1,
      infinityBgMaterial,
      infinityBgRadius,
      showGridLines = false,
      gridLineMaterial,
      gridLineRadius = 0.02,
    } = options

    // Claim points for layers, LAST layer winning: walk backwards and skip
    // anything a later layer already took (this also de-duplicates a layer
    // against itself). Points are canonicalized first, so [2:2:2] and [1:1:1]
    // are recognized as the same point of P²(F_p).
    const claimed = new Set<string>()
    const perLayer: THREE.Vector3[][] = layers.map(() => [])
    for (let i = layers.length - 1; i >= 0; i--) {
      for (const raw of layers[i]!.points) {
        const pt = plane.field.normalize(homogeneous(raw as number[]))
        const key = pt.join(',')
        if (claimed.has(key)) continue
        claimed.add(key)
        const [x, y, z] = plane.pointAt(pt)
        perLayer[i]!.push(new THREE.Vector3(x, y, z))
      }
    }
    layers.forEach((layer, i) => this.addPoints(perLayer[i]!, layer.radius, layer.material))

    // The background lattice is the only thing that costs O(p²) — it is p²+p+1
    // spheres by definition, so it is off by default and impractical past small p.
    if (background) {
      const affine: THREE.Vector3[] = []
      const atInfinity: THREE.Vector3[] = []
      for (const { proj, pos, isInfinity } of plane.allPoints()) {
        if (claimed.has(proj.join(','))) continue
        ;(isInfinity ? atInfinity : affine).push(new THREE.Vector3(pos[0], pos[1], pos[2]))
      }
      this.addPoints(affine, bgRadius, bgMaterial)
      this.addPoints(atInfinity, infinityBgRadius ?? bgRadius, infinityBgMaterial ?? bgMaterial)
    }

    const p = plane.field.p
    const half = (p - 1) / 2

    // Detect a periodic (torus-like) embedding: does x = -half wrap onto half+1?
    const testA = plane.embed(p, [-half, 0, 1])
    const testB = plane.embed(p, [half + 1, 0, 1])
    const wrapDist = Math.hypot(testA[0] - testB[0], testA[1] - testB[1], testA[2] - testB[2])
    const closed = wrapDist < 0.01

    const lo = closed ? 0 : -half - 0.5
    const hi = closed ? p : half + 0.5

    // Grid lines: one per row and column of F_p.
    if (showGridLines) {
      const lineMat = gridLineMaterial ?? colored(0xc9eaff)
      const N = 64
      for (const i of plane.field.elements()) {
        this.add(
          makeEmbeddedCurve((t) => plane.embed(p, [lerp(lo, hi, t), i, 1]), N, gridLineRadius, lineMat, closed),
        )
        this.add(
          makeEmbeddedCurve((t) => plane.embed(p, [i, lerp(lo, hi, t), 1]), N, gridLineRadius, lineMat, closed),
        )
      }
    }

    // Projective lines drawn through the embedding.
    for (const line of lines) {
      const eq = plane.field.lineEquation(line.from, line.to)
      const N = Math.max(128, p * 8)
      const jumpThreshold = p * 0.4

      const samples: THREE.Vector3[] = []
      for (let i = 0; i <= N; i++) {
        const t = lerp(lo, hi, i / N)
        let x: number
        let y: number
        if (eq.vertical) {
          x = eq.x0
          y = t
        } else {
          x = t
          // Real m·t + c, wrapped by centered-mod; torus embeddings handle
          // periodicity via sin/cos, the grid via this reduction.
          y = centeredMod(eq.m * t + eq.c, p)
        }
        const pos = plane.embed(p, [x, y, 1])
        samples.push(new THREE.Vector3(pos[0], pos[1], pos[2]))
      }

      // Split at wrap jumps (large ℝ³ gap between consecutive samples).
      const segments: THREE.Vector3[][] = [[samples[0]!]]
      for (let i = 1; i < samples.length; i++) {
        if (samples[i]!.distanceTo(samples[i - 1]!) > jumpThreshold) segments.push([])
        segments[segments.length - 1]!.push(samples[i]!)
      }

      const isClosed = closed && segments.length === 1
      for (const seg of segments) {
        if (seg.length < 2) continue
        const curve = new THREE.CatmullRomCurve3(seg, isClosed)
        const tubeSegs = Math.max(seg.length, 32)
        const geom = new THREE.TubeGeometry(curve, tubeSegs, line.radius, 8, isClosed)
        this.add(new THREE.Mesh(geom, line.material))
      }
    }
  }

  /**
   * One InstancedMesh for a set of same-colored, same-sized points.
   *
   * The color contract is bake-instanced.ts's: the trace bake reads each
   * sphere's color from `instanceColor` and forces the material white. So the
   * layer's color is copied onto the instances and the material is cloned with
   * a white base — live rendering multiplies the two back to the original
   * color, and the two modes agree. The radius rides in the instance SCALE (not
   * the sphere's own radius) for the same reason: the bake rebuilds the sphere
   * from a unit template and applies the instance matrix.
   */
  private addPoints(positions: THREE.Vector3[], radius: number, material: THREE.Material): void {
    if (positions.length === 0) return

    const source = material as THREE.MeshStandardMaterial
    const tint = source.color ? source.color.clone() : new THREE.Color(1, 1, 1)
    const base = material.clone() as THREE.MeshStandardMaterial
    if (base.color) base.color.setRGB(1, 1, 1)
    this.ownedMaterials.push(base)

    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 16), base, positions.length)
    const dummy = new THREE.Object3D()
    for (let i = 0; i < positions.length; i++) {
      dummy.position.copy(positions[i]!)
      dummy.scale.setScalar(radius)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, tint)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
    this.add(mesh)
    this.bakers.push(new TraceBaker(this, () => mesh))
  }

  /** Swap the instanced points for their merged bake (the tracer has no instancing). */
  setMode(mode: 'live' | 'trace'): void {
    for (const baker of this.bakers) baker.setMode(mode)
  }

  /** Release every geometry and cloned material this group built. */
  dispose(): void {
    for (const baker of this.bakers) baker.dispose()
    this.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose()
      if (obj instanceof THREE.InstancedMesh) obj.dispose()
    })
    for (const material of this.ownedMaterials) material.dispose()
  }
}

/** Centered mod for non-integer x: reduce to [-(p-1)/2, (p-1)/2]. */
function centeredMod(x: number, p: number): number {
  const half = (p - 1) / 2
  let r = ((x % p) + p) % p
  if (r > half) r -= p
  return r
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function makeEmbeddedCurve(
  fn: (t: number) => [number, number, number],
  samples: number,
  radius: number,
  material: THREE.Material,
  closed: boolean,
): THREE.Mesh {
  const pts: THREE.Vector3[] = []
  for (let i = 0; i <= samples; i++) {
    const pos = fn(i / samples)
    pts.push(new THREE.Vector3(pos[0], pos[1], pos[2]))
  }
  const curve = new THREE.CatmullRomCurve3(pts, closed)
  const geom = new THREE.TubeGeometry(curve, samples, radius, 8, closed)
  return new THREE.Mesh(geom, material)
}
