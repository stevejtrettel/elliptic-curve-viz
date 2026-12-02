import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ProjectivePlaneMesh, colored } from '@/geometry'
import { FiniteField, ProjectivePlane, fittedGridEmbedding, gridEmbedding, ySquaredCubic } from '@/math/finite-field'

const planeOver = (p: number) => new ProjectivePlane(new FiniteField(p), gridEmbedding)

function instanced(group: THREE.Object3D): THREE.InstancedMesh[] {
  const found: THREE.InstancedMesh[] = []
  group.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) found.push(o as THREE.InstancedMesh)
  })
  return found
}

const totalInstances = (group: THREE.Object3D) => instanced(group).reduce((n, m) => n + m.count, 0)

describe('ProjectivePlaneMesh point layers', () => {
  it('draws only the layer points when the background lattice is off', () => {
    const p = 101
    const curve = ySquaredCubic(p, [1, 1, 0, 1])
    const points = curve.points()
    const mesh = new ProjectivePlaneMesh(planeOver(p), {
      layers: [{ points, material: colored(0x7d46bd), radius: 0.2 }],
      background: false,
    })
    // The plane has p²+p+1 = 10303 points; the curve has ~p. Drawing the plane
    // would be a hundredfold cost for points nobody asked to see.
    expect(totalInstances(mesh)).toBe(points.length)
    expect(points.length).toBeLessThan(2 * p)
  })

  it('draws the whole plane when the background lattice is on', () => {
    const p = 7
    const points = ySquaredCubic(p, [1, 1, 0, 1]).points()
    const mesh = new ProjectivePlaneMesh(planeOver(p), {
      layers: [{ points, material: colored(0x7d46bd), radius: 0.2 }],
      background: true,
    })
    expect(totalInstances(mesh)).toBe(p * p + p + 1)
  })

  it('gives a point to the LAST layer that claims it, once', () => {
    const p = 5
    const shared: [number, number][] = [
      [0, 1],
      [0, -1],
    ]
    const mesh = new ProjectivePlaneMesh(planeOver(p), {
      layers: [
        { points: shared, material: colored(0xff0000), radius: 0.2 },
        { points: [shared[0]!], material: colored(0x00ff00), radius: 0.3 },
      ],
      background: false,
    })
    expect(totalInstances(mesh)).toBe(2)
    const counts = instanced(mesh).map((m) => m.count)
    expect(counts).toEqual([1, 1]) // first layer kept only the unclaimed point
  })

  it('recognizes non-canonical homogeneous coordinates as the same point', () => {
    const p = 5
    const mesh = new ProjectivePlaneMesh(planeOver(p), {
      layers: [{ points: [[0, 1, 0], [0, 2, 0], [0, -1, 0]], material: colored(), radius: 0.2 }],
      background: false,
    })
    // [0:1:0], [0:2:0] and [0:-1:0] are one point of P²(F_5).
    expect(totalInstances(mesh)).toBe(1)
  })
})

describe('ProjectivePlaneMesh rendering contract', () => {
  const build = () =>
    new ProjectivePlaneMesh(planeOver(5), {
      layers: [{ points: [[0, 1] as [number, number]], material: colored(0x3366cc), radius: 0.25 }],
      background: false,
    })

  it('carries the layer color on the instances over a white base material', () => {
    const mesh = build()
    const [cloud] = instanced(mesh)
    const base = cloud!.material as THREE.MeshStandardMaterial
    // White base × instance tint = the layer's color, in live rendering; the
    // trace bake reads the tint directly. Both give 0x3366cc.
    expect(base.color.getHex()).toBe(0xffffff)
    const tint = new THREE.Color()
    tint.fromBufferAttribute(cloud!.instanceColor as THREE.BufferAttribute, 0)
    expect(tint.getHex()).toBe(0x3366cc)
  })

  it('puts the radius in the instance scale, not the sphere geometry', () => {
    const mesh = build()
    const [cloud] = instanced(mesh)
    expect((cloud!.geometry as THREE.SphereGeometry).parameters.radius).toBe(1)
    const m = new THREE.Matrix4()
    cloud!.getMatrixAt(0, m)
    const scale = new THREE.Vector3()
    m.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale)
    expect(scale.x).toBeCloseTo(0.25)
  })

  it('swaps to a baked mesh in trace mode and back', () => {
    const mesh = build()
    const [cloud] = instanced(mesh)
    const isBake = (o: THREE.Object3D) => !(o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.Mesh).isMesh

    mesh.setMode('trace')
    expect(cloud!.visible).toBe(false)
    const baked = mesh.children.filter(isBake) as THREE.Mesh[]
    expect(baked.length).toBe(1)
    expect(baked[0]!.visible).toBe(true)
    // The bake keeps the color, as per-vertex RGBA (in the linear working
    // space three.js stores colors in, not sRGB bytes).
    const col = baked[0]!.geometry.getAttribute('color')
    const want = new THREE.Color(0x3366cc)
    expect(col.itemSize).toBe(4)
    expect(col.getX(0)).toBeCloseTo(want.r)
    expect(col.getY(0)).toBeCloseTo(want.g)
    expect(col.getZ(0)).toBeCloseTo(want.b)
    expect(col.getW(0)).toBe(1)

    mesh.setMode('live')
    expect(cloud!.visible).toBe(true)
    expect((mesh.children.filter(isBake)[0] as THREE.Mesh).visible).toBe(false)
  })
})

describe('fittedGridEmbedding', () => {
  it('spans the same frame at every prime, so growing p densifies', () => {
    for (const p of [5, 23, 101, 1021]) {
      const embed = fittedGridEmbedding(p, 3)
      const half = (p - 1) / 2
      expect(embed(p, [half, half, 1])[0]).toBeCloseTo(3)
      expect(embed(p, [-half, -half, 1])[2]).toBeCloseTo(-3)
    }
  })

  it('keeps the infinity halo a constant gap outside the patch corners', () => {
    for (const p of [5, 101, 1021]) {
      const embed = fittedGridEmbedding(p, 3, 0.6)
      const [x, , z] = embed(p, [0, 1, 0])
      const cornerRadius = Math.hypot(3, 3)
      expect(Math.hypot(x, z)).toBeCloseTo(cornerRadius + 0.6)
    }
  })
})
