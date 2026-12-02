/**
 * RollUpSurface — the fundamental parallelogram of a lattice, drawn as ONE
 * opaque surface through a map ℂ → ℝ³, with the lattice grid painted into it by
 * gridSurfaceMaterial rather than drawn as separate geometry.
 *
 * Structure follows threejs-demos' RollUpMesh: a UV'd indexed grid whose
 * positions are rewritten every frame, so nothing is reallocated during an
 * animation. The map is the only thing that decides what you see — identity
 * gives the flat domain, rollUpFold at parameter τ gives the partly-rolled
 * Pinkall torus, and at τ = 1 the torus itself.
 *
 * UVs run 0..tiles over the domain, so the shader's grid draws `tiles` copies of
 * the fundamental parallelogram across the sheet: the lattice, tiled, riding the
 * fold. They are set once at construction — deforming the lattice moves the
 * vertices, never the UVs, which is what keeps the grid glued to the surface.
 *
 * NORMALS are recomputed from the triangles rather than by differencing the map.
 * A finite-difference normal costs four extra map evaluations per vertex, and
 * for the Hopf fold each evaluation is a spectral interpolant — far more than
 * the whole triangle pass.
 */
import * as THREE from 'three'

import { Complex, type Vec3 } from '@/math/core'

import { type GridSurfaceOptions, type GridSurfaceUniforms, gridSurfaceMaterial } from './grid-surface'

/** ℂ → ℝ³. Called once per vertex per update, so keep it cheap. */
export type FoldMap = (z: Complex) => Vec3

export interface RollUpSurfaceOptions extends GridSurfaceOptions {
  /** Tessellation across (ω₁, ω₂). Default [128, 128]. */
  segments?: [number, number]
  /** Copies of the fundamental domain drawn across the sheet. Default [1, 1]. */
  tiles?: [number, number]
  /** Use this material instead of the grid material. */
  material?: THREE.Material
}

export class RollUpSurface extends THREE.Mesh {
  readonly uniforms: GridSurfaceUniforms | null
  private readonly segments: [number, number]
  private readonly tiles: [number, number]
  private readonly pos: Float32Array
  private readonly posAttr: THREE.BufferAttribute
  private lattice: [Complex, Complex] = [new Complex(1, 0), new Complex(0, 1)]

  constructor(options: RollUpSurfaceOptions = {}) {
    super()
    this.segments = options.segments ?? [128, 128]
    this.tiles = options.tiles ?? [1, 1]

    const [su, sv] = this.segments
    const count = (su + 1) * (sv + 1)
    this.pos = new Float32Array(count * 3)
    this.posAttr = new THREE.BufferAttribute(this.pos, 3)

    const uvs = new Float32Array(count * 2)
    let at = 0
    for (let i = 0; i <= sv; i++) {
      for (let j = 0; j <= su; j++) {
        uvs[at++] = (j / su) * this.tiles[0]
        uvs[at++] = (i / sv) * this.tiles[1]
      }
    }

    const index: number[] = []
    const w = su + 1
    for (let i = 0; i < sv; i++) {
      for (let j = 0; j < su; j++) {
        const a = i * w + j
        const b = (i + 1) * w + j
        const c = i * w + j + 1
        const d = (i + 1) * w + j + 1
        index.push(a, c, b, b, c, d)
      }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(index)
    geometry.setAttribute('position', this.posAttr)
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    this.geometry = geometry

    if (options.material) {
      this.material = options.material
      this.uniforms = null
    } else {
      const { material, uniforms } = gridSurfaceMaterial(options)
      this.material = material
      this.uniforms = uniforms
    }
  }

  /** The parallelogram spanned by ω₁, ω₂. Takes effect on the next update. */
  setLattice(w1: Complex, w2: Complex): void {
    this.lattice = [w1, w2]
  }

  /** Rewrite every vertex through `fold`. This is the per-frame call. */
  update(fold: FoldMap): void {
    const [w1, w2] = this.lattice
    const [su, sv] = this.segments
    const [tu, tv] = this.tiles
    let at = 0
    for (let i = 0; i <= sv; i++) {
      const b = (i / sv) * tv
      for (let j = 0; j <= su; j++) {
        const a = (j / su) * tu
        const p = fold(new Complex(w1.re * a + w2.re * b, w1.im * a + w2.im * b))
        this.pos[at++] = p.x
        this.pos[at++] = p.y
        this.pos[at++] = p.z
      }
    }
    this.posAttr.needsUpdate = true
    this.geometry.computeVertexNormals()
    // BOTH bounds, every update. Box3.setFromObject — which app.frame() and the
    // studio use to fit the camera and the floor — reads geometry.boundingBox
    // and computes it ONLY when it is null. Refresh the sphere alone and that
    // box stays at whatever it was first computed from: for a surface whose
    // positions start as zeros, a degenerate point at the origin, which frames
    // the camera at zero distance and fills the screen with nothing.
    this.geometry.computeBoundingBox()
    this.geometry.computeBoundingSphere()
  }

  dispose(): void {
    this.geometry.dispose()
    if (this.material instanceof THREE.Material) this.material.dispose()
  }
}
