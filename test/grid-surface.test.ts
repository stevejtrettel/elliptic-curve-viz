import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { LatticePlane, RollUpSurface, gridSurfaceMaterial } from '@/geometry'
import { Complex, Vec3 } from '@/math/core'

/** Run the material's onBeforeCompile against a stand-in for three's shader object. */
function compile(material: THREE.Material) {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    // The two chunks the injection targets, as three emits them.
    fragmentShader: ['#include <common>', 'void main() {', '#include <map_fragment>', '}'].join('\n'),
    vertexShader: '',
  }
  material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as never)
  return shader
}

describe('gridSurfaceMaterial', () => {
  it('is a lit physical material, not an unlit shader', () => {
    const { material } = gridSurfaceMaterial()
    expect(material).toBeInstanceOf(THREE.MeshPhysicalMaterial)
    expect(material.clearcoat).toBe(1)
    expect(material.roughness).toBe(0.1)
    // A map must be present or three never defines vMapUv and the grid is invisible.
    expect(material.map).toBeInstanceOf(THREE.DataTexture)
  })

  it('injects the grid into the shader and keeps the chunk it replaces', () => {
    const { material } = gridSurfaceMaterial()
    const shader = compile(material)
    expect(shader.fragmentShader).toContain('gridSurfaceLine')
    expect(shader.fragmentShader).toContain('diffuseColor.rgb = gridRGB')
    expect(shader.fragmentShader).toContain('#include <common>') // preserved, not clobbered
    expect(shader.fragmentShader).not.toContain('#include <map_fragment>') // replaced
  })

  it('hands its uniforms to the shader so the controls reach the GPU', () => {
    const { material, uniforms } = gridSurfaceMaterial({ gridCount: 7, fillColor: 0x102030 })
    const shader = compile(material)
    expect(shader.uniforms.uGridCount).toBe(uniforms.uGridCount)
    expect(shader.uniforms.uGridCount!.value).toBe(7)
    expect((shader.uniforms.uFillColor!.value as THREE.Color).getHex()).toBe(0x102030)
    // Live edits must be seen by the shader: same object, not a copy.
    uniforms.uGridCount.value = 12
    expect(shader.uniforms.uGridCount!.value).toBe(12)
  })

  it('uses its own program cache key, or the injection is silently dropped', () => {
    const { material } = gridSurfaceMaterial()
    const plain = new THREE.MeshPhysicalMaterial()
    expect(material.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey())
  })
})

describe('RollUpSurface', () => {
  const flatten = (z: Complex) => new Vec3(z.re, 0, z.im)

  it('lays out UVs 0..tiles so the shader draws that many domains', () => {
    const surface = new RollUpSurface({ segments: [2, 2], tiles: [3, 1] })
    const uv = surface.geometry.getAttribute('uv')
    expect(uv.count).toBe(9)
    expect(uv.getX(0)).toBe(0)
    expect(uv.getX(2)).toBe(3) // across ω₁: three tiles
    expect(uv.getY(6)).toBe(1) // across ω₂: one
  })

  it('writes vertices through the fold map, spanning tiles of the lattice', () => {
    const surface = new RollUpSurface({ segments: [2, 2], tiles: [2, 1] })
    surface.setLattice(new Complex(4, 0), new Complex(1, 3))
    surface.update(flatten)
    const pos = surface.geometry.getAttribute('position')
    const at = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)]
    expect(at(0)).toEqual([0, 0, 0])
    expect(at(2)).toEqual([8, 0, 0]) // 2·ω₁
    expect(at(6)).toEqual([1, 0, 3]) // ω₂
    expect(at(8)).toEqual([9, 0, 3]) // 2·ω₁ + ω₂
  })

  it('reuses its buffer when the lattice changes', () => {
    const surface = new RollUpSurface({ segments: [2, 2] })
    surface.setLattice(new Complex(4, 0), new Complex(0, 4))
    surface.update(flatten)
    const buffer = surface.geometry.getAttribute('position')
    const uv = surface.geometry.getAttribute('uv')

    surface.setLattice(new Complex(4, 0), new Complex(2, 6))
    surface.update(flatten)
    expect(surface.geometry.getAttribute('position')).toBe(buffer)
    // UVs must NOT move with the lattice, or the grid slides across the surface.
    expect(surface.geometry.getAttribute('uv')).toBe(uv)
    expect([buffer.getX(8), buffer.getZ(8)]).toEqual([6, 6])
  })

  it('refreshes the bounding BOX, not just the sphere, on every update', () => {
    // Box3.setFromObject reads geometry.boundingBox and computes it only when
    // null. The studio measures the stage before the first update, when every
    // position is still zero — so a box cached then is a point at the origin,
    // and the camera gets framed at zero distance onto nothing.
    const surface = new RollUpSurface({ segments: [4, 4] })
    const measure = () => new THREE.Box3().setFromObject(surface).getSize(new THREE.Vector3())

    measure() // the studio's early measurement, at all-zero positions
    surface.setLattice(new Complex(10, 0), new Complex(0, 10))
    surface.update(flatten)
    const size = measure()
    expect(size.x).toBeCloseTo(10, 6)
    expect(size.z).toBeCloseTo(10, 6)

    // and it must keep tracking, not freeze at the first real value
    surface.setLattice(new Complex(4, 0), new Complex(0, 4))
    surface.update(flatten)
    expect(measure().x).toBeCloseTo(4, 6)
  })

  it('computes normals for the lit material', () => {
    const surface = new RollUpSurface({ segments: [4, 4] })
    surface.setLattice(new Complex(1, 0), new Complex(0, 1))
    surface.update(flatten)
    const n = surface.geometry.getAttribute('normal')
    expect(Math.abs(n.getY(0))).toBeCloseTo(1, 6) // flat in xz ⇒ normal along y
  })
})

describe('LatticePlane', () => {
  it('carries the lattice as uniforms and updates in place', () => {
    const plane = new LatticePlane(new Complex(2, 0), new Complex(1, 3))
    const uniforms = (plane.material as THREE.ShaderMaterial).uniforms
    expect((uniforms.uOmega1!.value as THREE.Vector2).toArray()).toEqual([2, 0])
    expect((uniforms.uOmega2!.value as THREE.Vector2).toArray()).toEqual([1, 3])

    const before = uniforms.uOmega2!.value
    plane.setLattice(new Complex(2, 0), new Complex(0.5, 4))
    expect(uniforms.uOmega2!.value).toBe(before) // mutated, not replaced
    expect((uniforms.uOmega2!.value as THREE.Vector2).toArray()).toEqual([0.5, 4])
  })

  it('toggles layers', () => {
    const plane = new LatticePlane(new Complex(1, 0), new Complex(0, 1))
    const uniforms = (plane.material as THREE.ShaderMaterial).uniforms
    plane.setLayer('points', false)
    expect(uniforms.uShowPoints!.value).toBe(false)
    plane.setLayer('grid', false)
    expect(uniforms.uShowGrid!.value).toBe(false)
  })

  it('inverts its own pose, so a drag on a rotated plane reads true coordinates', () => {
    const plane = new LatticePlane(new Complex(1, 0), new Complex(0, 1))
    plane.rotation.x = -Math.PI / 2
    plane.position.y = -7
    plane.updateMatrixWorld(true)
    // The plane's local (3, 5) sits at world (3, -7, -5) once laid flat.
    const local = plane.toLocal(new THREE.Vector3(3, -7, -5))
    expect(local.re).toBeCloseTo(3, 6)
    expect(local.im).toBeCloseTo(5, 6)
  })
})
