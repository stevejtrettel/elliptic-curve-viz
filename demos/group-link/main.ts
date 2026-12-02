/**
 * group-link — the torus and the group, pointing at the same thing.
 *
 * Two pictures of E(F_{p^k}) side by side: the Hopf torus in the viewport, and
 * the group ℤ/n₁ × ℤ/n₂ as a grid of dots in the corner. Click a dot and the
 * point lights up on the torus; click a point on the torus and the dot lights
 * up in the grid. Neither view knows the other exists — they share a
 * SelectionBus, and that is the whole wiring.
 *
 * WHY BOTH. The torus says where a point *is*: which fiber, which subfield, how
 * the Frobenius orbits wind around. The grid says what a point *is* in the
 * group: its coordinates against a generating pair, its order, which cells its
 * orbit occupies. The second is invisible in the first — points of order 2 and
 * of order 30 look identical on the torus — and the first is invisible in the
 * second. Selecting in either fills in the other half.
 *
 * THE INDEX IS THE LANGUAGE. Both views draw the points of `E.points()` in that
 * array's order, so an index means the same point in both and the bus carries
 * plain numbers. No translation table, and nothing to keep in step.
 *
 * A hand-wired demo on top of showCurve: read top to bottom.
 */
import { GroupPad, SelectionBus, enumerationShape, showCurve } from '@/author'
import { colorByDegree } from '@/geometry'
import type { CurvePoints, TorusPoint } from '@/math/arithmetic'

const SCENE = Symbol('scene') // source tag: the 3D view's own publications

const bus = new SelectionBus<number>()

// The standard curve demo, with its own orbit picking left on — that is the
// 3D half of the link, and it already calls scene.select() for us.
const demo = showCurve({
  title: 'group-link',
  curve: 'disc −11 · p = 5',
  k: 3,
  colorBy: 'degree',
  fibers: 0,
  onChange: () => sync(),
})

const { scene } = demo
let pad: GroupPad | null = null
let padSignature = ''

/**
 * Rebuild the pad when the GROUP changes (a new curve, a new k) and refresh it
 * when anything else does. The shape is fixed at construction — it is the frame
 * the pad is drawn in — so a different group needs a different pad.
 */
function sync(): void {
  const E = scene.scene.E
  const [rows, cols] = enumerationShape(E)
  const signature = `${rows}×${cols}`
  if (signature !== padSignature) {
    pad?.dispose()
    pad = new GroupPad({
      shape: [rows, cols],
      bus,
      size: [240, 200],
      anchor: 'bottom-right',
      label: groupName(E),
    })
    pad.mount(document.body)
    padSignature = signature
  }
  pad!.setLabel(groupName(E))
  pad!.setColors(colorByDegree(E))
  // The pad shows what the torus shows: the selected point's Frobenius orbit,
  // lit against the rest of the group.
  pad!.setHighlight(scene.selected === null ? null : orbitIndices(E, scene.selected))
  bus.selected.set(scene.selected, SCENE)
}

function groupName(E: CurvePoints): string {
  const [n1, n2] = E.structure
  const group = n1 === 1 ? `Z/${n2}` : `Z/${n1} x Z/${n2}`
  return `${group} — ${E.size} points, F_p^${E.k}`
}

/** Indices of the Frobenius orbit through point `index`. */
function orbitIndices(E: CurvePoints, index: number): number[] {
  const points = E.points()
  const at = new Map(points.map((P: TorusPoint, i) => [`${P.x},${P.y}`, i]))
  const start = points[index]
  if (!start) return []
  const out: number[] = []
  let P = start
  do {
    out.push(at.get(`${P.x},${P.y}`)!)
    P = E.frobenius(P)
  } while (P.x !== start.x || P.y !== start.y)
  return out
}

// The other direction: a click in the pad drives the 3D view. `sync` will echo
// it straight back on the next recompute, which the source tag makes harmless.
bus.selected.on((index, source) => {
  if (source !== SCENE) scene.select(index)
})

sync()

export {}
