/**
 * gridSurfaceMaterial — a lit physical surface with a two-level anti-aliased
 * coordinate grid painted INTO it from the mesh's UVs.
 *
 * Ported from threejs-demos (`Materials.gridSurface` + `shaders/grid.frag.glsl`).
 * Drawing the lattice in the fragment shader rather than as separate line
 * geometry is what makes the rolled-up torus read: the lines are resolution-
 * independent, they never z-fight the surface they lie on, they stay one pixel
 * wide under any deformation, and the surface underneath can be opaque and
 * glossy instead of a translucent sheet you look through.
 *
 * WHY NOT three-custom-shader-material, which the original uses: that package
 * declares `react` and `@react-three/fiber` as peer dependencies. The source
 * repo dodges them by importing its `/vanilla` entry and tolerating unmet peers.
 * Rather than take an R3F dependency into a repo with no React for thirty lines
 * of GLSL, the same shader is injected with `onBeforeCompile`. The visual result
 * is identical; if the tradeoff ever changes, only this file does.
 *
 * NOTE — raster only. The path tracer reads material properties, not shaders, so
 * a traced frame gets the flat fill color without the grid.
 */
import * as THREE from 'three'

export interface GridSurfaceOptions {
  /** Coarse cells per UV unit. */
  gridCount?: number
  /** Coarse line half-width, in cell units. */
  lineWidth?: number
  /** Fine cells per coarse cell. */
  subCount?: number
  subWidth?: number
  gridColor?: THREE.ColorRepresentation
  subColor?: THREE.ColorRepresentation
  fillColor?: THREE.ColorRepresentation
  roughness?: number
  metalness?: number
  clearcoat?: number
  clearcoatRoughness?: number
  side?: THREE.Side
}

export interface GridSurfaceUniforms {
  uGridCount: { value: number }
  uLineWidth: { value: number }
  uSubCount: { value: number }
  uSubWidth: { value: number }
  uGridColor: { value: THREE.Color }
  uSubColor: { value: THREE.Color }
  uFillColor: { value: THREE.Color }
}

/** Declarations + the grid function, injected after <common>. */
const GRID_COMMON = /* glsl */ `
uniform float uGridCount;
uniform float uLineWidth;
uniform float uSubCount;
uniform float uSubWidth;
uniform vec3  uGridColor;
uniform vec3  uSubColor;
uniform vec3  uFillColor;

// Anti-aliased lattice lines: fwidth gives the UV footprint of one pixel, so a
// line stays the same apparent width however the surface is stretched or folded.
float gridSurfaceLine(vec2 uv, float count, float width) {
  vec2 cell = fract(uv * count);
  vec2 fw = fwidth(uv * count);
  float lU = 1.0 - smoothstep(width - fw.x, width + fw.x, cell.x)
                  * smoothstep(width - fw.x, width + fw.x, 1.0 - cell.x);
  float lV = 1.0 - smoothstep(width - fw.y, width + fw.y, cell.y)
                  * smoothstep(width - fw.y, width + fw.y, 1.0 - cell.y);
  return max(lU, lV);
}
`

/**
 * Replaces <map_fragment>. A 1×1 white map is attached purely so three defines
 * USE_MAP and supplies `vMapUv` — the same trick the original uses.
 */
const GRID_MAP_FRAGMENT = /* glsl */ `
float gridCoarse = gridSurfaceLine(vMapUv, uGridCount, uLineWidth);
float gridFine   = gridSurfaceLine(vMapUv, uGridCount * uSubCount, uSubWidth);
vec3 gridRGB = mix(uFillColor, uSubColor, gridFine);
gridRGB = mix(gridRGB, uGridColor, gridCoarse);
diffuseColor.rgb = gridRGB;
`

/** A 1×1 white texture: present only to switch on three's UV pipeline. */
function whitePixel(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  tex.needsUpdate = true
  return tex
}

export function gridSurfaceMaterial(options: GridSurfaceOptions = {}): {
  material: THREE.MeshPhysicalMaterial
  uniforms: GridSurfaceUniforms
} {
  const uniforms: GridSurfaceUniforms = {
    uGridCount: { value: options.gridCount ?? 10 },
    uLineWidth: { value: options.lineWidth ?? 0.03 },
    uSubCount: { value: options.subCount ?? 5 },
    uSubWidth: { value: options.subWidth ?? 0.02 },
    uGridColor: { value: new THREE.Color(options.gridColor ?? 0x333333) },
    uSubColor: { value: new THREE.Color(options.subColor ?? 0x888888) },
    uFillColor: { value: new THREE.Color(options.fillColor ?? 0xf0ece8) },
  }

  const material = new THREE.MeshPhysicalMaterial({
    map: whitePixel(),
    side: options.side ?? THREE.DoubleSide,
    roughness: options.roughness ?? 0.1,
    metalness: options.metalness ?? 0.1,
    clearcoat: options.clearcoat ?? 1.0,
    clearcoatRoughness: options.clearcoatRoughness ?? 0.05,
  })

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GRID_COMMON}`)
      .replace('#include <map_fragment>', GRID_MAP_FRAGMENT)
  }
  // Without a distinct key this shares a compiled program with plain physical
  // materials and the injection is silently dropped.
  material.customProgramCacheKey = () => 'grid-surface'

  return { material, uniforms }
}
