import { describe, expect, it } from 'vitest'

import { PadTransform } from '@/author/inset-pad'

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 9)

describe('PadTransform', () => {
  it('puts the frame corners on the padded box corners', () => {
    const t = new PadTransform(200, 100, 10, { x: [0, 4], y: [0, 2] })
    expect(t.toPx(0, 0)).toEqual([10, 90]) // data origin: bottom left
    expect(t.toPx(4, 2)).toEqual([190, 10]) // far corner: top right
  })

  it('inverts itself', () => {
    const t = new PadTransform(220, 240, 12, { x: [-1, 3], y: [2, 10] })
    for (const [x, y] of [
      [-1, 2],
      [0, 5],
      [2.5, 9.25],
      [3, 10],
    ] as [number, number][]) {
      const [px, py] = t.toPx(x, y)
      const [bx, by] = t.toData(px, py)
      close(bx, x)
      close(by, y)
    }
  })

  it('stretches each axis independently by default', () => {
    const t = new PadTransform(200, 100, 0, { x: [0, 1], y: [0, 1] })
    expect(t.scaleX).toBe(200)
    expect(t.scaleY).toBe(100)
  })

  it('uses one scale — the shorter fit — when uniform', () => {
    const t = new PadTransform(200, 100, 0, { x: [0, 1], y: [0, 1], uniform: true })
    expect(t.scaleX).toBe(100)
    expect(t.scaleY).toBe(100)
    // the frame still fits: its far corner lands inside the box
    const [px, py] = t.toPx(1, 1)
    expect(px).toBeLessThanOrEqual(200)
    expect(py).toBeGreaterThanOrEqual(0)
  })

  it('reproduces the LatticePad framing it was extracted from', () => {
    // The pad shows 0 ≤ Re ω ≤ 0.62·2π and 0 ≤ Im ω ≤ maxIm·2π at equal scale,
    // inside a 12 px margin — the hand-rolled arithmetic this replaced.
    const [w, h, pad, maxIm] = [220, 240, 12, 3]
    const twoPi = 2 * Math.PI
    const t = new PadTransform(w, h, pad, {
      x: [0, twoPi * 0.62],
      y: [0, twoPi * maxIm],
      uniform: true,
    })
    const expected = Math.min((w - 24) / (twoPi * 0.62), (h - 24) / (twoPi * maxIm))
    close(t.scale, expected)
    const [px, py] = t.toPx(1.5, 2.5)
    close(px, 12 + 1.5 * expected)
    close(py, h - 12 - 2.5 * expected)
  })

  it('survives a degenerate axis instead of returning NaN', () => {
    // A one-row group pad: the y range collapses to a point.
    const t = new PadTransform(200, 100, 10, { x: [0, 5], y: [0, 0] })
    expect(t.scaleY).toBe(0)
    const [, py] = t.toPx(0, 0)
    expect(Number.isFinite(py)).toBe(true)
    expect(t.toData(50, 50).every(Number.isFinite)).toBe(true)
  })
})
