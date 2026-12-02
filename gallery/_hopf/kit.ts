/**
 * Shared kit for the Hopf-torus stills (gallery/hopf-tori, gallery/unroll).
 *
 * Owns math → mesh: solve a flat torus into a Hopf torus, project S³ → ℝ³ with
 * an explicit pole, dress the surface, draw lines on it. The pieces own
 * composition, controls and saving. No main.ts here, so the gallery loader
 * never mistakes this folder for a piece.
 *
 * ON THE PROJECTION DIALS. Stereographic projection from a pole N ∈ S³ is
 * determined, up to a similarity of ℝ³, by N alone: any S³ rotation applied
 * first only moves the picture rigidly once N is fixed. So the honest dials are
 * the three angles of N, plus an ordinary ℝ³ orientation for the object. Six
 * SO(4) sliders would be four too many.
 */
import * as THREE from 'three'

import { Complex, type Vec3, Vec4 } from '@/math/core'
import { type Candidate, solveProfileAt, solveProfileCurve } from '@/math/families'
import { type HopfTorus, S3Projection, rollUpFold, rollUpPole } from '@/math/hopf'
import { reducedBasis } from '@/math/lattice/branch'

// ── shape: lattice → Hopf torus ──────────────────────────────────────────────

export interface ShapeState {
  /** Lattice modulus τ = ω₂/ω₁, anywhere in the upper half plane. */
  re: number
  im: number
  /** Which realizable representative τ′ (the solver offers several per lattice). */
  rep: number
  /** Lobe count of the profile curve; 0 = let the solver choose. */
  lobes: number
  /** θ-skew of the profile curve (0 = untwisted). */
  skew: number
  /** Target wave amplitude when lobes = 0; 0 = fewest lobes (the violent default). */
  amplitude: number
  /** Sampling of the Hopf torus along the profile curve. */
  samples: number
}

export const SHAPE_DEFAULT: ShapeState = { re: 0, im: 1, rep: 0, lobes: 0, skew: 0, amplitude: 0.5, samples: 512 }

export const TAU_PRESETS: { label: string; re: number; im: number }[] = [
  { label: 'square', re: 0, im: 1 },
  { label: 'hexagonal', re: 0.5, im: Math.sqrt(3) / 2 },
  { label: '1 : 2', re: 0, im: 2 },
  { label: '1 : 3', re: 0, im: 3 },
  { label: '1 : 5', re: 0, im: 5 },
  { label: 'leaning 0.3 + 1.2i', re: 0.3, im: 1.2 },
  { label: 'leaning 0.25 + 2i', re: 0.25, im: 2 },
  { label: 'edge 0.5 + 1.5i', re: 0.5, im: 1.5 },
]

export interface Solved {
  hopf: HopfTorus
  candidate: Candidate
  /** Every realizable representative the solver found for this lattice. */
  reps: Candidate[]
  /** The reduced basis to lay the sheet out in (same lattice as hopf.lattice). */
  sheet: [Complex, Complex]
  center: Complex
}

const repCache = new Map<string, Candidate[]>()
function representatives(re: number, im: number, skew: number): Candidate[] {
  const key = `${re.toFixed(5)},${im.toFixed(5)},${skew.toFixed(4)}`
  let reps = repCache.get(key)
  if (!reps) {
    reps = solveProfileCurve(new Complex(re, im), { maxCandidates: 8, skew })
    repCache.set(key, reps)
  }
  return reps
}

export function solveShape(s: ShapeState): Solved | null {
  if (!(s.im > 0)) return null
  const reps = representatives(s.re, s.im, s.skew)
  const cand = reps[Math.min(Math.max(0, s.rep), reps.length - 1)]
  if (!cand) return null
  const pin = s.lobes > 0 ? { n: s.lobes } : s.amplitude > 0 ? { targetAmplitude: s.amplitude } : {}
  const sol = solveProfileAt(cand.tauPrime, { torusSamples: s.samples, skew: s.skew, ...pin })
  if (!sol) return null
  const [w1, w2] = sol.torus.lattice
  return {
    hopf: sol.torus,
    candidate: sol.candidate,
    reps,
    sheet: reducedBasis(w1, w2),
    center: w1.scale(0.5).add(w2.scale(0.5)),
  }
}

// ── projection: a pole on S³ ───────────────────────────────────────────────

export interface PoleState {
  /** Hyperspherical angles of the pole N: ψ from e_w, then (θ, φ) on the 2-sphere. */
  psi: number
  theta: number
  phi: number
}

export const POLE_NORTH: PoleState = { psi: 0, theta: 0, phi: 0 }

export function poleVec({ psi, theta, phi }: PoleState): Vec4 {
  const s = Math.sin(psi)
  return new Vec4(s * Math.sin(theta) * Math.cos(phi), s * Math.sin(theta) * Math.sin(phi), s * Math.cos(theta), Math.cos(psi))
}

export function poleAngles(v: Vec4): PoleState {
  const u = v.normalize()
  const psi = Math.acos(Math.max(-1, Math.min(1, u.w)))
  const r = Math.hypot(u.x, u.y, u.z)
  const theta = r < 1e-12 ? 0 : Math.acos(Math.max(-1, Math.min(1, u.z / r)))
  let phi = Math.atan2(u.y, u.x)
  if (phi < 0) phi += 2 * Math.PI
  return { psi, theta, phi }
}

/** The pole that keeps the whole roll-up fold from billowing (rollup-fold.ts). */
export function evenPole(solved: Solved): PoleState {
  return poleAngles(rollUpPole(solved.hopf, solved.center))
}

/** fold(z, t): t = 1 is the torus, t → 0 the flat sheet; centred on the sheet's middle. */
export type Fold = (z: Complex, t: number) => Vec3

export function foldFor(solved: Solved, pole: PoleState): Fold {
  const proj = new S3Projection()
  proj.pole = poleVec(pole)
  const f = rollUpFold(solved.hopf, proj, solved.center)
  return (z, t) => f(z, Math.max(t, 0.02)) // fold(·, 0) is a 0/0 limit
}

// ── surface dressing ──────────────────────────────────────────────────────────

export type Pattern = 'checker' | 'grid' | 'bands' | 'spectrum' | 'solid'

export interface LookState {
  pattern: Pattern
  /** Cells along the shorter side; the other side follows so cells stay square. */
  density: number
  /** OKLCH of the two inks: (L, C, h). */
  inkA: [number, number, number]
  inkB: [number, number, number]
  /** Grid line width as a fraction of a cell. */
  line: number
  roughness: number
  clearcoat: number
  metalness: number
  /** 0 = opaque; 1 = glass. */
  transmission: number
  thickness: number
  ior: number
}

export const LOOK_DEFAULT: LookState = {
  pattern: 'checker',
  density: 8,
  inkA: [0.62, 0.14, 250],
  inkB: [0.78, 0.1, 250],
  line: 0.08,
  roughness: 0.42,
  clearcoat: 0.35,
  metalness: 0,
  transmission: 0,
  thickness: 0.2,
  ior: 1.45,
}

/** OKLCH → sRGB hex string (canvas 2D does not reliably parse oklch()). */
export function oklch([L, C, hDeg]: [number, number, number]): string {
  const h = (hDeg * Math.PI) / 180
  const a = C * Math.cos(h), b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const enc = (x: number): string => {
    const c = Math.max(0, Math.min(1, x))
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
    return Math.round(v * 255).toString(16).padStart(2, '0')
  }
  return `#${enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)}${enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)}${enc(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)}`
}

export function cellsFor(sheet: [Complex, Complex], density: number): [number, number] {
  const a = sheet[0].abs(), b = sheet[1].abs()
  const m = Math.min(a, b)
  return [Math.max(1, Math.round((density * a) / m)), Math.max(1, Math.round((density * b) / m))]
}

export function surfaceTexture(look: LookState, cells: [number, number], size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const [cu, cv] = cells
  const A = oklch(look.inkA), B = oklch(look.inkB)
  const cw = size / cu, ch = size / cv
  if (look.pattern === 'solid') {
    ctx.fillStyle = A
    ctx.fillRect(0, 0, size, size)
  } else if (look.pattern === 'checker') {
    for (let i = 0; i < cu; i++)
      for (let j = 0; j < cv; j++) {
        ctx.fillStyle = (i + j) % 2 ? A : B
        ctx.fillRect(i * cw, j * ch, cw + 1, ch + 1)
      }
  } else if (look.pattern === 'grid') {
    ctx.fillStyle = B
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = A
    const lw = Math.max(1, look.line * Math.min(cw, ch))
    for (let i = 0; i <= cu; i++) ctx.fillRect(i * cw - lw / 2, 0, lw, size)
    for (let j = 0; j <= cv; j++) ctx.fillRect(0, j * ch - lw / 2, size, lw)
  } else if (look.pattern === 'bands') {
    for (let j = 0; j < cv; j++) {
      ctx.fillStyle = j % 2 ? A : B
      ctx.fillRect(0, j * ch, size, ch + 1)
    }
  } else {
    // spectrum: hue runs once along the second side, checks around the first
    const [L, C] = look.inkA
    for (let j = 0; j < cv; j++) {
      const h = look.inkA[2] + (360 * (j + 0.5)) / cv
      for (let i = 0; i < cu; i++) {
        ctx.fillStyle = oklch([(i + j) % 2 ? L : Math.min(0.95, L + 0.14), C, h % 360])
        ctx.fillRect(i * cw, j * ch, cw + 1, ch + 1)
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

export function applyLook(material: THREE.MeshPhysicalMaterial, look: LookState, cells: [number, number]): void {
  material.map?.dispose()
  material.map = surfaceTexture(look, cells)
  material.color.set(0xffffff)
  material.roughness = look.roughness
  material.clearcoat = look.clearcoat
  material.clearcoatRoughness = 0.15
  material.metalness = look.metalness
  material.transmission = look.transmission
  material.thickness = look.thickness
  material.ior = look.ior
  material.side = THREE.DoubleSide
  material.needsUpdate = true
}

// ── lines on the torus: Hopf fibers and their transversals ────────────────────

export interface LinesState {
  /** Hopf fibers (the 2π direction of the Hopf lattice). */
  fibers: number
  /** Closed curves in the other lattice direction. */
  parallels: number
  radius: number
  color: [number, number, number]
}

export const LINES_DEFAULT: LinesState = { fibers: 0, parallels: 0, radius: 0.012, color: [0.32, 0.03, 260] }

/** Tubes along closed lattice lines, at fold parameter t. */
export function latticeLines(
  solved: Solved,
  fold: Fold,
  t: number,
  lines: LinesState,
  material: THREE.Material,
): THREE.Group {
  const group = new THREE.Group()
  const [h1, h2] = solved.hopf.lattice
  const family = (count: number, along: Complex, across: Complex) => {
    for (let j = 0; j < count; j++) {
      const base = across.scale((j + 0.5) / count)
      const pts: THREE.Vector3[] = []
      const N = 400
      for (let s = 0; s < N; s++) {
        const p = fold(base.add(along.scale(s / N)), t)
        pts.push(new THREE.Vector3(p.x, p.y, p.z))
      }
      const curve = new THREE.CatmullRomCurve3(pts, t > 0.999, 'centripetal')
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, N * 2, lines.radius, 12, t > 0.999), material))
    }
  }
  family(lines.fibers, h1, h2)
  family(lines.parallels, h2, h1)
  return group
}

export function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose()
  })
  g.clear()
}

// ── headless hook ────────────────────────────────────────────────────────────

/** Exposed on window.__piece so stills can be rendered from a script. */
export interface PieceHook {
  get(): unknown
  set(patch: Record<string, unknown>): Promise<void> | void
  render(opts: { samples?: number; width?: number; height?: number }): Promise<string>
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}
