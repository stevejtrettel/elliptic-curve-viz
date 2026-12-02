/**
 * LatticePlane — the lattice Λ = ω₁ℤ + ω₂ℤ drawn on a plane by a fragment
 * shader: the parallelogram TILING the plane, the fundamental domain picked out
 * of it, the basis vectors as arrows, and the lattice points.
 *
 * Ported from threejs-demos (`math/lattices/LatticePlane` + `lattice.frag.glsl`),
 * trimmed to the layers this repo needs. Everything is computed per pixel from
 * ω₁ and ω₂ as uniforms, which is the point: changing the lattice is two uniform
 * writes, so it costs nothing to drag, and the tiling stays sharp at any zoom
 * without a single line of geometry.
 *
 * The plane lies in its own local xy and is drawn from `position.xy`, so it can
 * be rotated into place in the scene without disturbing the lattice coordinates.
 */
import * as THREE from 'three'

import { Complex } from '@/math/core'

const VERTEX = /* glsl */ `
varying vec2 vLocal;
void main() {
  // Local position, so the lattice is unaffected by how the plane is posed.
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FRAGMENT = /* glsl */ `
precision highp float;

uniform vec2  uOmega1;
uniform vec2  uOmega2;
uniform bool  uShowGrid;
uniform bool  uShowPoints;
uniform bool  uShowDomain;
uniform bool  uShowBasis;
uniform float uPointRadius;
uniform float uLineWidth;
uniform float uBasisWidth;
uniform vec3  uBackgroundColor;
uniform vec3  uGridColor;
uniform vec3  uPointColor;
uniform vec3  uDomainColor;
uniform vec3  uBasisColor;
uniform float uDomainAlpha;
uniform float uOpacity;

varying vec2 vLocal;

/** (a, b) with p = a·ω₁ + b·ω₂. */
vec2 toLatticeCoords(vec2 p, vec2 w1, vec2 w2) {
  float det = w1.x * w2.y - w1.y * w2.x;
  return vec2((p.x * w2.y - p.y * w2.x) / det, (w1.x * p.y - w1.y * p.x) / det);
}

/** Distance to the nearest edge of the tiling, in world units. */
float distToGrid(vec2 p, vec2 w1, vec2 w2) {
  vec2 ab = toLatticeCoords(p, w1, w2);
  float fracA = abs(fract(ab.x + 0.5) - 0.5);
  float fracB = abs(fract(ab.y + 0.5) - 0.5);
  float det = abs(w1.x * w2.y - w1.y * w2.x);
  // Cell heights: turning a fractional coordinate into a true distance.
  return min(fracA * det / length(w2), fracB * det / length(w1));
}

float distToNearestPoint(vec2 p, vec2 w1, vec2 w2) {
  vec2 ab = toLatticeCoords(p, w1, w2);
  vec2 base = floor(ab + 0.5);
  float best = 1e10;
  for (int di = -1; di <= 1; di++) {
    for (int dj = -1; dj <= 1; dj++) {
      vec2 c = base + vec2(float(di), float(dj));
      best = min(best, length(p - (c.x * w1 + c.y * w2)));
    }
  }
  return best;
}

float distToSegment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
  return length(p - (a + t * ab));
}

float distToArrow(vec2 p, vec2 tip, float head) {
  float shaft = distToSegment(p, vec2(0.0), tip);
  vec2 dir = normalize(tip);
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 back = tip - dir * head;
  return min(shaft, min(distToSegment(p, tip, back + perp * head * 0.5),
                        distToSegment(p, tip, back - perp * head * 0.5)));
}

void main() {
  vec2 p = vLocal;
  vec3 color = uBackgroundColor;

  if (uShowDomain) {
    vec2 ab = toLatticeCoords(p, uOmega1, uOmega2);
    if (ab.x >= 0.0 && ab.x < 1.0 && ab.y >= 0.0 && ab.y < 1.0) {
      color = mix(color, uDomainColor, uDomainAlpha);
    }
  }
  if (uShowGrid) {
    float d = distToGrid(p, uOmega1, uOmega2);
    color = mix(color, uGridColor, 1.0 - smoothstep(0.0, uLineWidth, d));
  }
  if (uShowBasis) {
    float d = min(distToArrow(p, uOmega1, length(uOmega1) * 0.12),
                  distToArrow(p, uOmega2, length(uOmega2) * 0.12));
    color = mix(color, uBasisColor, 1.0 - smoothstep(0.0, uBasisWidth, d));
  }
  if (uShowPoints) {
    float d = distToNearestPoint(p, uOmega1, uOmega2);
    color = mix(color, uPointColor, 1.0 - smoothstep(uPointRadius * 0.8, uPointRadius, d));
  }

  gl_FragColor = vec4(color, uOpacity);
}
`

export interface LatticePlaneOptions {
  /** Side length of the plane in world units — how much of the tiling you see. */
  size?: number
  showGrid?: boolean
  showPoints?: boolean
  showDomain?: boolean
  showBasis?: boolean
  pointRadius?: number
  lineWidth?: number
  basisWidth?: number
  backgroundColor?: THREE.ColorRepresentation
  gridColor?: THREE.ColorRepresentation
  pointColor?: THREE.ColorRepresentation
  domainColor?: THREE.ColorRepresentation
  basisColor?: THREE.ColorRepresentation
  domainAlpha?: number
  opacity?: number
}

export class LatticePlane extends THREE.Mesh {
  readonly size: number
  private readonly uniforms: Record<string, THREE.IUniform>

  constructor(w1: Complex, w2: Complex, options: LatticePlaneOptions = {}) {
    const size = options.size ?? 20
    const uniforms: Record<string, THREE.IUniform> = {
      uOmega1: { value: new THREE.Vector2(w1.re, w1.im) },
      uOmega2: { value: new THREE.Vector2(w2.re, w2.im) },
      uShowGrid: { value: options.showGrid ?? true },
      uShowPoints: { value: options.showPoints ?? true },
      uShowDomain: { value: options.showDomain ?? true },
      uShowBasis: { value: options.showBasis ?? true },
      uPointRadius: { value: options.pointRadius ?? 0.12 },
      uLineWidth: { value: options.lineWidth ?? 0.03 },
      uBasisWidth: { value: options.basisWidth ?? 0.06 },
      uBackgroundColor: { value: new THREE.Color(options.backgroundColor ?? 0xf4f1ee) },
      uGridColor: { value: new THREE.Color(options.gridColor ?? 0x8a99a8) },
      uPointColor: { value: new THREE.Color(options.pointColor ?? 0x1a2733) },
      uDomainColor: { value: new THREE.Color(options.domainColor ?? 0x2f6fd0) },
      uBasisColor: { value: new THREE.Color(options.basisColor ?? 0x2f6fd0) },
      uDomainAlpha: { value: options.domainAlpha ?? 0.22 },
      uOpacity: { value: options.opacity ?? 1 },
    }

    super(
      new THREE.PlaneGeometry(size, size),
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms,
        side: THREE.DoubleSide,
        transparent: (options.opacity ?? 1) < 1,
      }),
    )
    this.size = size
    this.uniforms = uniforms
  }

  /** Two uniform writes — the whole cost of reshaping the tiling. */
  setLattice(w1: Complex, w2: Complex): void {
    ;(this.uniforms.uOmega1!.value as THREE.Vector2).set(w1.re, w1.im)
    ;(this.uniforms.uOmega2!.value as THREE.Vector2).set(w2.re, w2.im)
  }

  setLayer(layer: 'grid' | 'points' | 'domain' | 'basis', on: boolean): void {
    const key = { grid: 'uShowGrid', points: 'uShowPoints', domain: 'uShowDomain', basis: 'uShowBasis' }[layer]
    this.uniforms[key]!.value = on
  }

  /**
   * Local plane coordinates of a point in world space — the inverse of the
   * vertex shader, for hit-testing a drag against the lattice.
   */
  toLocal(world: THREE.Vector3): Complex {
    const local = this.worldToLocal(world.clone())
    return new Complex(local.x, local.y)
  }

  dispose(): void {
    this.geometry.dispose()
    ;(this.material as THREE.Material).dispose()
  }
}
