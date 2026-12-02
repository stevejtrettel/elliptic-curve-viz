/**
 * Addition drawn as a parallelogram.
 *
 * On ℂ/Λ the group law is not a construction at all — it is vector addition —
 * so O, P, Q and P + Q are the four corners of a parallelogram, and the sum is
 * the far vertex. The two edges out of the origin are the lines to P and to Q;
 * the other two are those same lines translated by the opposite point. That is
 * the whole picture, and it is why the chord-and-tangent construction in the
 * F_p plane and the translation on the torus agree: they are two mechanisms
 * computing one addition.
 *
 * THE LIFT IS A CHOICE, and it is worth being explicit about which. A point of
 * ℂ/Λ has one representative per lattice translate, so "the line from O to P"
 * means one of infinitely many segments. `shortestLift` takes the shortest, so
 * the drawn edges are the ones you would draw by hand and the parallelogram
 * stays near the origin instead of racing off across the cover. On the torus
 * every choice closes up at the same point — the far vertex is P + Q whichever
 * lift is used — but they wrap differently, and the shortest wraps least.
 *
 * The far vertex zP + zQ is generally NOT the fundamental-domain representative
 * of P + Q; it is congruent to it mod Λ. Drawing both, and the translation
 * between them, is the part of the picture that shows what "mod Λ" means.
 */
import { Complex } from '@/math/core'
import type { Chord } from '@/math/finite-field'
import type { HopfTorus } from '@/math/hopf'

import type { TubeCurve } from '@/geometry/tube-set'

/** A straight segment in the universal cover ℂ. */
export type Segment = [Complex, Complex]

/** A straight piece of a wrapped line, in affine (x, y) coordinates. */
export type PlaneSegment = [[number, number], [number, number]]

/**
 * The chord through two points of E(F_p), drawn as it looks in the affine
 * patch: a line that WRAPS.
 *
 * Over F_p the chord is p points and nothing between them, but the patch is a
 * torus ℝ²/pℤ² and the line joining those points is the image of a real line of
 * slope m — which leaves the top of the cell and re-enters at the bottom |m|
 * times. Drawing it that way is what makes the chord construction legible: you
 * can follow the line from P to Q and see it strike the third point, instead of
 * having to believe a scatter of highlighted dots is collinear.
 *
 * The pieces are cut exactly, at the x where y crosses a cell boundary, and
 * each piece is reduced by the multiple of p its midpoint calls for — so every
 * piece lies inside the cell with no clipping.
 */
export function wrapChord(chord: Chord, p: number): PlaneSegment[] {
  const half = p / 2 // centered coordinates: the cell is [−p/2, p/2)
  if (chord.vertical) {
    return [
      [
        [chord.x0, -half],
        [chord.x0, half],
      ],
    ]
  }
  const { slope, intercept } = chord
  const y = (x: number) => slope * x + intercept
  if (slope === 0) {
    return [
      [
        [-half, intercept],
        [half, intercept],
      ],
    ]
  }

  const xs = [-half, half]
  const [lo, hi] = [Math.min(y(-half), y(half)), Math.max(y(-half), y(half))]
  for (let k = Math.floor((lo - half) / p) - 1; k <= Math.ceil((hi - half) / p) + 1; k++) {
    const x = (half + k * p - intercept) / slope
    if (x > -half && x < half) xs.push(x)
  }
  xs.sort((a, b) => a - b)

  const out: PlaneSegment[] = []
  for (let i = 1; i < xs.length; i++) {
    const [x0, x1] = [xs[i - 1]!, xs[i]!]
    if (x1 - x0 < 1e-12) continue
    const shift = Math.round(y((x0 + x1) / 2) / p) * p
    out.push([
      [x0, y(x0) - shift],
      [x1, y(x1) - shift],
    ])
  }
  return out
}

/**
 * The lattice of E-points in the universal cover: every representative of every
 * point, across the window, not one cell's worth.
 *
 * The preimage of E(F_p) ⊂ ℂ/Λ in ℂ is itself a lattice — a refinement of Λ of
 * index |E| — and seeing it as a lattice is the point of the cover picture. The
 * fundamental domains tile underneath it, and each holds one copy of the group.
 */
export function coverLattice(
  flat: Complex[],
  [w1, w2]: [Complex, Complex],
  reach: [number, number],
): { z: Complex; index: number }[] {
  const [m1, m2] = reach
  const out: { z: Complex; index: number }[] = []
  for (let m = -m1; m <= m1; m++) {
    for (let n = -m2; n <= m2; n++) {
      const shift = w1.scale(m).add(w2.scale(n))
      flat.forEach((z, index) => out.push({ z: z.add(shift), index }))
    }
  }
  return out
}

/**
 * The representative of z mod Λ nearest the origin.
 *
 * Rounding the lattice coordinates lands in the cell centred at 0, which is the
 * shortest representative for a reduced basis but not for a skew one — so the
 * nine translates around that cell are compared outright. Nine is enough: the
 * nearest lattice point to any z is always among the neighbours of the cell
 * containing it.
 */
export function shortestLift(z: Complex, lattice: [Complex, Complex]): Complex {
  const [w1, w2] = lattice
  const det = w1.re * w2.im - w1.im * w2.re
  const a = (z.re * w2.im - z.im * w2.re) / det
  const b = (w1.re * z.im - w1.im * z.re) / det
  let best: Complex | null = null
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const candidate = z.sub(w1.scale(Math.round(a) + i)).sub(w2.scale(Math.round(b) + j))
      if (!best || Math.hypot(candidate.re, candidate.im) < Math.hypot(best.re, best.im)) best = candidate
    }
  }
  return best!
}

/**
 * The four edges of the addition parallelogram, in the universal cover:
 * O → P and O → Q out of the origin, then each translated by the other point
 * to meet at P + Q.
 */
export function additionParallelogram(zP: Complex, zQ: Complex): Segment[] {
  const sum = zP.add(zQ)
  return [
    [new Complex(0, 0), zP],
    [new Complex(0, 0), zQ],
    [zQ, sum], // O → P, translated by Q
    [zP, sum], // O → Q, translated by P
  ]
}

/**
 * Push straight segments of ℂ onto the torus in S³. A straight line downstairs
 * is a geodesic upstairs, so these are the shortest paths between the corners —
 * and they wrap, which is the visible difference from the flat picture.
 */
export function rollUpSegments(hopf: HopfTorus, segments: Segment[], samplesPerEdge = 64): TubeCurve[] {
  return segments.map(([from, to]) => ({
    points: Array.from({ length: samplesPerEdge + 1 }, (_, i) => {
      const t = i / samplesPerEdge
      return hopf.rollUp(from.add(to.sub(from).scale(t)), { exact: true })
    }),
    closed: false,
  }))
}
