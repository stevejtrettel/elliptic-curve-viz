/**
 * hopf-moduli — choose a flat torus, see it in S³.
 *
 * Every flat torus is ℂ/Λ for a lattice Λ, determined up to similarity by its
 * modulus τ in the fundamental domain F = {|Re τ| ≤ ½, |τ| ≥ 1}. Pinkall: every
 * one of them is a Hopf torus — the preimage of a closed curve on S² whose
 * length and enclosed area are read off from τ. Drag the point around F and the
 * torus is rebuilt for the new lattice, drawn with a representative profile
 * curve (LiveTorus picks a lobe count that keeps the curve calm).
 *
 * Rectangular lattices (Re τ = 0) come out as round tori: the profile curve is
 * a circle. The lobes appear as the lattice leans.
 *
 * Gallery pilot; house style from ../_gallery/house.
 */
import * as THREE from 'three'

import { LiveTorus } from '@/author/live-torus'
import { ModuliPad } from '@/author/moduli-pad'
import { RollUpSurface } from '@/geometry/roll-up-surface'
import type { CurveData } from '@/math/arithmetic'
import { Complex } from '@/math/core'
import { inRealizableRegion } from '@/math/families'
import { App } from '@/studio/app'

import {
  cellsFor, glossyMaterial, inksFor, installHouseStyle, latticeTexture, lookFromUrl, palette, studioFor, swatchFor,
} from '../_gallery/house'

const LOOK = lookFromUrl()
const P = palette(LOOK)

// Hexagonal seed: disc −3, τ′ = ½ + (√3/2)i.
const SEED: CurveData = { form: { a: 1n, b: 1n, c: 1n }, trace: 1n, p: 7n, sign: 1 }

installHouseStyle(LOOK)
// The modulus readout sits in the top-left corner, never on the picture.
const tauLine = document.createElement('p')
tauLine.className = 'lc-meta'
Object.assign(tauLine.style, {
  position: 'fixed', left: window.innerWidth <= 640 ? '16px' : '28px', top: window.innerWidth <= 640 ? '16px' : '24px',
  margin: '0', font: "italic 16px/1.35 'EB Garamond', Georgia, serif", color: P.secondary, pointerEvents: 'none',
})
document.body.appendChild(tauLine)
const showTau = (t: { re: number; im: number }) => {
  const sign = t.im >= 0 ? '+' : '−'
  tauLine.textContent = `τ = ${t.re.toFixed(3)} ${sign} ${Math.abs(t.im).toFixed(3)}i`
}

const live = new LiveTorus(SEED, 1, { dragSamples: 128, settleSamples: 512 })
const app = new App()
const material = glossyMaterial()
const surface = new RollUpSurface({ segments: [200, 200], material })
app.stage.add(surface)

/** The reduced modulus in F — what the colour follows. */
let reduced = new Complex(0.5, Math.sqrt(3) / 2)
let lastKey = ''
function sync(reframe = false): void {
  const state = live.current
  if (!state) return
  showTau(reduced)
  const [w1, w2] = state.sheet
  surface.setLattice(w1, w2)
  const cells = cellsFor(w1.abs(), w2.abs())
  const key = `${cells.join()}|${reduced.re.toFixed(3)},${reduced.im.toFixed(3)}`
  if (key !== lastKey) {
    lastKey = key
    material.map?.dispose()
    material.map = latticeTexture(inksFor(reduced, LOOK), cells[0], cells[1])
    material.needsUpdate = true
  }
  surface.update((z: Complex) => state.fold(z, 1))
  // portrait: fill is measured against the vertical FOV, so shrink it to fit the width
  if (reframe) app.frame({ azimuth: 0.5, elevation: 0.5, fill: 0.74 * Math.min(1, window.innerWidth / window.innerHeight) })
  app.invalidate()
}

// ── the moduli pad, in a site card ──────────────────────────────────────────

/** The moduli pad, painted with the colour each point of F gives its torus. */
class ColouredModuliPad extends ModuliPad {
  protected override render(ctx: CanvasRenderingContext2D): void {
    const step = 0.02
    for (let re = -0.5; re < 0.5 - 1e-9; re += step) {
      const floor = Math.sqrt(1 - Math.min(re * re, (re + step) * (re + step)))
      for (let im = floor - step; im < 2.3; im += step) {
        const [x0, y0] = this.toPx(re, im + step)
        const [x1, y1] = this.toPx(re + step, im)
        ctx.fillStyle = swatchFor({ re: re + step / 2, im: im + step / 2 }, LOOK)
        ctx.fillRect(x0, y0, x1 - x0 + 0.6, y1 - y0 + 0.6)
      }
    }
    // clear the sliver under the arc so the domain's lower edge is the arc itself
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    ctx.beginPath()
    const [cx, cy] = this.toPx(0, 0)
    const [rx] = this.toPx(1, 0)
    ctx.arc(cx, cy, rx - cx, 0, 2 * Math.PI)
    ctx.fill()
    ctx.restore()
    super.render(ctx)
  }

  // No text on the pad: the current τ is reported in the title block (the info panel).
  protected override text(): void {}
}

const narrow = window.innerWidth < 640
const pad = new ColouredModuliPad(live.tau, {
  anchor: 'bottom-left',
  margin: narrow ? 16 : 28,
  size: narrow ? [170, 210] : [230, 280],
  maxIm: 2.2,
  allowed: (t) => inRealizableRegion(t),
  onDrag: (rep, r) => { reduced = r; if (live.setTau(rep, 'drag')) sync() },
  onCommit: (_rep, r) => { reduced = r; live.settle(); sync() },
})
Object.assign(pad.domElement.style, {
  background: P.card,
  border: `1px solid ${P.border}`,
  borderRadius: '14px',
  boxShadow: 'none',
  backdropFilter: 'blur(8px)',
})
pad.setFrame({ x: [-0.62, 0.62], y: [0.72, 2.25], uniform: true })
pad.mount(document.body)

// ── go ───────────────────────────────────────────────────────────────────────

app.setStudio(studioFor(LOOK))
if (LOOK === 'paper') app.setBackground(0xf7f5f0)
live.setTau(live.tau, 'settle')
sync(true)

app.controls.autoRotate = true
app.controls.autoRotateSpeed = 0.5
app.controls.addEventListener('start', () => { app.controls.autoRotate = false })
app.start()

// Test hook for stills: window.__setTau(re, im) jumps to a reduced τ's representative.
;(window as unknown as Record<string, unknown>).__setTau = (re: number, im: number, fre = re, fim = im) => {
  pad.setRepresentative(new Complex(re, im))
  reduced = new Complex(fre, fim)
  if (live.setTau(new Complex(re, im), 'settle')) sync(true)
}

export {}
void THREE
