/**
 * House style for gallery demos (stevejtrettel.site): the site's palette and
 * type, a title block, one pill bar for controls, and the shared lattice
 * texture. Every gallery demo imports from here so they read as one collection.
 *
 * Site tokens are docs/DESIGN.md in sjtSite: warm paper #F7F5F0, soft ink,
 * steel-blue accent; EB Garamond for words, IBM Plex Sans for UI.
 */
import * as THREE from 'three'

import { paperWhite, velvetDark } from '@/studio/studios'
import type { StudioSpec } from '@/studio/specs'

export type Look = 'paper' | 'dark'

export const lookFromUrl = (): Look => (new URLSearchParams(location.search).get('look') === 'dark' ? 'dark' : 'paper')

const PALETTE = {
  paper: { bg: '#f7f5f0', ink: '#2c2c2c', secondary: '#6b6b6b', accent: '#3d5a80', border: '#ddd9d2', card: 'rgba(247,245,240,0.8)', onAccent: '#fff' },
  dark: { bg: '#1e1d1b', ink: '#d5d3cf', secondary: '#9a9894', accent: '#7a9abb', border: '#383735', card: 'rgba(30,29,27,0.72)', onAccent: '#1e1d1b' },
}

export const palette = (look: Look) => PALETTE[look]

/** Studio: the paper-white rig on the site's paper, with no floor edge. */
export function studioFor(look: Look): StudioSpec {
  if (look === 'dark') return velvetDark
  const { backdrop: _floor, ...rig } = paperWhite
  return {
    ...rig,
    name: 'site-paper',
    environment: { kind: 'gradient', top: 0xffffff, bottom: 0xe8e4dc, exponent: 2, intensity: 0.6, background: 0xf7f5f0 },
  }
}

/** Fonts, base CSS, and the shared component classes (.g-title, .g-bar, .g-chip, …). */
export function installHouseStyle(look: Look): void {
  const p = palette(look)
  const fonts = document.createElement('link')
  fonts.rel = 'stylesheet'
  fonts.href = 'https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;1,400&family=IBM+Plex+Sans:wght@400;500&display=swap'
  document.head.appendChild(fonts)

  const css = document.createElement('style')
  css.textContent = `
    body { margin: 0; overflow: hidden; background: ${p.bg}; }
    .g-title { position: fixed; left: 28px; top: 24px; color: ${p.ink}; pointer-events: none; }
    .g-title h1 { margin: 0; font: 500 22px/1.2 'EB Garamond', Georgia, serif; letter-spacing: 0.01em; }
    .g-title p { margin: 4px 0 0; font: italic 16px/1.35 'EB Garamond', Georgia, serif; color: ${p.secondary}; max-width: 32ch; }
    .g-card { background: ${p.card}; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border: 1px solid ${p.border}; }
    .g-bar { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%);
      display: flex; align-items: center; gap: 14px; padding: 8px 14px; border-radius: 999px;
      font: 400 13px/1 'IBM Plex Sans', 'Helvetica Neue', sans-serif; color: ${p.ink}; }
    .g-chip { border: 0; background: none; font: inherit; color: ${p.secondary}; padding: 6px 10px; border-radius: 999px; cursor: pointer; }
    .g-chip.on { color: ${p.onAccent}; background: ${p.accent}; }
    .g-sep { width: 1px; height: 18px; background: ${p.border}; }
    .g-play { width: 28px; height: 28px; border-radius: 50%; border: 1px solid ${p.border}; background: none; color: ${p.ink}; cursor: pointer; font-size: 11px; }
    .g-range { -webkit-appearance: none; appearance: none; width: 160px; height: 2px; background: ${p.border}; outline: none; }
    .g-range::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: ${p.accent}; cursor: pointer; }
    .g-label { color: ${p.secondary}; font-size: 12px; }
    .g-readout { font: italic 17px/1.3 'EB Garamond', Georgia, serif; color: ${p.ink}; }
    @media (max-width: 640px) {
      .g-bar { flex-wrap: wrap; justify-content: center; border-radius: 16px; width: calc(100% - 32px); box-sizing: border-box; bottom: 16px; }
      .g-title { left: 16px; top: 16px; } }
  `
  document.head.appendChild(css)
}

export function addTitle(title: string, caption: string): void {
  const el = document.createElement('div')
  el.className = 'g-title'
  const h = document.createElement('h1')
  h.textContent = title
  const c = document.createElement('p')
  c.textContent = caption
  el.append(h, c)
  document.body.appendChild(el)
}

/** The bottom pill bar; append controls to it. */
export function addBar(): HTMLDivElement {
  const bar = document.createElement('div')
  bar.className = 'g-bar g-card'
  document.body.appendChild(bar)
  return bar
}

/**
 * Colour as a function of the modulus. A torus is coloured by a gradient
 * between two inks, and both inks drift as τ moves through the fundamental
 * domain: Re τ (the lean) turns the hue, Im τ (the height) deepens the pair.
 * Muted OKLCH throughout, so lightness reads evenly across hues.
 */
export interface Inks { a: string; b: string; hue: number }

export function inksFor(tau: { re: number; im: number }, look: Look): Inks {
  // |Re τ| and Im τ are invariant under both identifications of F's boundary
  // (τ ~ τ ± 1 on the sides, τ ~ −τ̄ on the arc), so this is a colouring of
  // moduli space itself: continuous across every seam.
  const lean = Math.min(0.5, Math.abs(tau.re)) * 2                // 0 rectangular … 1 hexagonal corner
  const height = Math.max(0, Math.min(1, (tau.im - 0.866) / 1.4)) // 0 at ρ, 1 high up
  const hue = 235 + 115 * lean                                    // steel blue → rose
  const L = (look === 'dark' ? 0.62 : 0.52) - 0.06 * height
  const C = 0.17 + 0.04 * height
  return {
    hue,
    a: `oklch(${L} ${C} ${hue})`,
    b: `oklch(${L + 0.2} ${C * 0.85} ${hue + 60})`,
  }
}

/** The pad's swatch for one point of moduli space (lighter, for a background). */
export function swatchFor(tau: { re: number; im: number }, look: Look): string {
  const { hue } = inksFor(tau, look)
  const height = Math.max(0, Math.min(1, (tau.im - 0.866) / 1.4))
  return look === 'dark'
    ? `oklch(${0.38 + 0.06 * height} 0.06 ${hue + 30})`
    : `oklch(${0.84 - 0.12 * height} ${0.08 + 0.04 * height} ${hue + 30})`
}

/**
 * The lattice texture: a gradient a → b → a along ω₂ (the profile curve, so it
 * closes up), with quiet tonal checks — fiberCells × curveCells, both even.
 */
export function latticeTexture(inks: Inks, fiberCells: number, curveCells: number, size = 512): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 0, size)
  grad.addColorStop(0, inks.a)
  grad.addColorStop(0.5, inks.b)
  grad.addColorStop(1, inks.a)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const cw = size / fiberCells, ch = size / curveCells
  ctx.fillStyle = 'rgba(20, 22, 28, 0.15)'
  for (let i = 0; i < fiberCells; i++)
    for (let j = 0; j < curveCells; j++)
      if ((i + j) % 2) ctx.fillRect(i * cw, j * ch, cw, ch)
  // hairlines on the cell edges: a drawn lattice, not a printed one
  ctx.strokeStyle = 'rgba(20, 22, 28, 0.22)'
  ctx.lineWidth = 1.2
  for (let i = 0; i <= fiberCells; i++) { ctx.beginPath(); ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, size); ctx.stroke() }
  for (let j = 0; j <= curveCells; j++) { ctx.beginPath(); ctx.moveTo(0, j * ch); ctx.lineTo(size, j * ch); ctx.stroke() }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

/** Even cell counts giving roughly square checks on a ω₁ × ω₂ sheet. */
export function cellsFor(w1Length: number, w2Length: number, base = 8): [number, number] {
  return [base, Math.max(2, 2 * Math.round((base / 2) * (w2Length / w1Length)))]
}

export function glossyMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.25, side: THREE.DoubleSide })
}

/**
 * An OKLCH ink as a three.js colour (linear working space), for materials and
 * instance colours — three's CSS parser does not read oklch(). Out-of-gamut
 * channels are clamped. The CSS string for the same ink is `oklchCss`.
 */
export function oklchColor(L: number, C: number, h: number): THREE.Color {
  const hr = (h * Math.PI) / 180
  const a = C * Math.cos(hr), b = C * Math.sin(hr)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  return new THREE.Color().setRGB(
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
    THREE.LinearSRGBColorSpace,
  )
}

export const oklchCss = (L: number, C: number, h: number): string => `oklch(${L} ${C} ${h})`
