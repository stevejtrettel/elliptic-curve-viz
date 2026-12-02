/**
 * The authoring page shared by gallery/hopf-tori and gallery/unroll: one Hopf
 * torus (or a row of fold stages of one), every look decision on a dial, path
 * trace + export from the panel, Save → gallery/<name>/piece.json, which the
 * piece boots back into.
 *
 *   mode 'torus'  — a single torus, t = 1.
 *   mode 'unroll' — the isometric fold t ∈ (0, 1]: one stage, or N stages from
 *                   tFrom to tTo laid out in a row / diagonal / column.
 *
 * window.__piece = { get, set(patch), render({samples,width,height}) → data URL }
 * drives stills from a script.
 */
import * as THREE from 'three'

import { RollUpSurface } from '@/geometry/roll-up-surface'
import {
  App,
  ControlPanel,
  type ExportControlsHandle,
  STUDIOS,
  addExportControls,
  addStudioControls,
  bright,
  colored,
  dark,
  paperWhite,
  velvetDark,
} from '@/studio'

import {
  type Fold,
  LINES_DEFAULT,
  LOOK_DEFAULT,
  type LinesState,
  type LookState,
  POLE_NORTH,
  type Pattern,
  type PieceHook,
  type PoleState,
  SHAPE_DEFAULT,
  type ShapeState,
  type Solved,
  TAU_PRESETS,
  applyLook,
  blobToDataUrl,
  cellsFor,
  disposeGroup,
  evenPole,
  foldFor,
  latticeLines,
  oklch,
  solveShape,
} from './kit'

export interface UnrollState {
  /** Fold parameter of a single stage. */
  t: number
  /** Number of stages; 1 = just t. */
  stages: number
  tFrom: number
  tTo: number
  layout: 'row' | 'diagonal' | 'column'
  /** Gap between stages, in units of the flat sheet's radius. */
  spacing: number
  /** Turn every stage so the flat sheet would lie horizontal. */
  level: boolean
  /** Drop every stage so its lowest point rests on the same floor. */
  ground: boolean
}

export interface PieceState {
  shape: ShapeState
  pole: PoleState
  /** Recompute the even (non-billowing) pole on every rebuild instead of using `pole`. */
  autoPole: boolean
  look: LookState
  lines: LinesState
  /** ℝ³ orientation of the whole object (Euler XYZ, radians). */
  orient: [number, number, number]
  res: number
  unroll: UnrollState
}

interface SavedPiece {
  state: PieceState
  camera?: { position: number[]; target: number[]; fov: number }
  export?: { aspect: string; longEdge: number }
  studio?: string
  studioLook?: { background?: number | null; exposure?: number; envIntensity?: number; floorOffset?: number; keyLightX?: number; lights?: number[] }
}

const UNROLL_DEFAULT: UnrollState = { t: 1, stages: 1, tFrom: 0.05, tTo: 1, layout: 'row', spacing: 0.4, level: true, ground: true }

function defaults(mode: 'torus' | 'unroll'): PieceState {
  return {
    shape: { ...SHAPE_DEFAULT },
    pole: { ...POLE_NORTH },
    autoPole: mode === 'unroll',
    look: structuredClone(LOOK_DEFAULT),
    lines: structuredClone(LINES_DEFAULT),
    orient: [0, 0, 0],
    res: 256,
    unroll: { ...UNROLL_DEFAULT, ...(mode === 'unroll' ? { stages: 5 } : {}) },
  }
}

/** Deep-merge plain objects; arrays and scalars replace. */
function merge<T>(into: T, patch: unknown): T {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return into
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    const cur = (into as Record<string, unknown>)[k]
    if (v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur)) merge(cur, v)
    else (into as Record<string, unknown>)[k] = v
  }
  return into
}

export function mountHopfPiece(opts: { name: string; title: string; mode: 'torus' | 'unroll'; saved?: SavedPiece | undefined }): void {
  const { name, title, mode, saved } = opts
  const state = defaults(mode)
  if (saved?.state) merge(state, saved.state)

  const app = new App()
  const material = new THREE.MeshPhysicalMaterial()
  const lineMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 0.3 })

  /** object = orient(rotation) ∘ stages; each stage = level(rotation) ∘ centre(offset) ∘ surface+lines */
  const object = new THREE.Group()
  app.stage.add(object)

  interface Stage {
    t: number
    level: THREE.Group
    centre: THREE.Group
    surface: RollUpSurface
    lines: THREE.Group
  }
  let stages: Stage[] = []
  let solved: Solved | null = null
  let fold: Fold | null = null
  let status = ''

  const stageTs = (): number[] => {
    const u = state.unroll
    if (mode === 'torus') return [1]
    if (u.stages <= 1) return [u.t]
    return Array.from({ length: u.stages }, (_, i) => u.tFrom + ((u.tTo - u.tFrom) * i) / (u.stages - 1))
  }

  function buildStages(): void {
    for (const s of stages) {
      s.surface.geometry.dispose()
      disposeGroup(s.lines)
    }
    object.clear()
    stages = stageTs().map((t) => {
      const level = new THREE.Group()
      const centre = new THREE.Group()
      const surface = new RollUpSurface({ segments: [state.res, state.res], material })
      surface.castShadow = surface.receiveShadow = true
      const lines = new THREE.Group()
      centre.add(surface, lines)
      level.add(centre)
      object.add(level)
      return { t, level, centre, surface, lines }
    })
  }

  function resolveShape(): boolean {
    const s = solveShape(state.shape)
    if (!s) {
      status = 'no Hopf torus for these settings'
      return false
    }
    solved = s
    if (state.autoPole) Object.assign(state.pole, evenPole(s))
    const reps = s.reps.length
    status = `τ′ = ${s.candidate.tauPrime.re.toFixed(3)} + ${s.candidate.tauPrime.im.toFixed(3)}i · ${s.candidate.n} lobes · rep ${Math.min(state.shape.rep, reps - 1) + 1}/${reps}`
    return true
  }

  function restyle(): void {
    if (!solved) return
    applyLook(material, state.look, cellsFor(solved.sheet, state.look.density))
    lineMaterial.color.set(oklch(state.lines.color))
    lineMaterial.needsUpdate = true
    app.refreshMaterials()
  }

  /** The flat sheet's normal → +y, so the unrolled stages lie on the table. */
  function levelQuaternion(): THREE.Quaternion {
    const q = new THREE.Quaternion()
    if (!solved || !fold || !state.unroll.level || mode === 'torus') return q
    const [w1, w2] = solved.sheet
    const z0 = solved.center.sub(w1.scale(0.5)).sub(w2.scale(0.5))
    const p0 = fold(z0, 0.02), pa = fold(z0.add(w1), 0.02), pb = fold(z0.add(w2), 0.02)
    const a = new THREE.Vector3(pa.x - p0.x, pa.y - p0.y, pa.z - p0.z)
    const b = new THREE.Vector3(pb.x - p0.x, pb.y - p0.y, pb.z - p0.z)
    const n = a.cross(b).normalize()
    if (n.lengthSq() > 0.5) q.setFromUnitVectors(n, new THREE.Vector3(0, 1, 0))
    return q
  }

  function refold(): void {
    if (!solved) return
    fold = foldFor(solved, state.pole)
    const f = fold
    const q = levelQuaternion()
    const [w1, w2] = solved.sheet
    let maxR = 0
    for (const s of stages) {
      s.surface.setLattice(w1, w2)
      s.surface.update((z) => f(z, s.t))
      s.surface.geometry.computeBoundingBox()
      s.surface.geometry.computeBoundingSphere()
      const c = s.surface.geometry.boundingBox!.getCenter(new THREE.Vector3())
      s.centre.position.copy(c).negate()
      s.level.quaternion.copy(q)
      maxR = Math.max(maxR, s.surface.geometry.boundingSphere!.radius)
      disposeGroup(s.lines)
      if (state.lines.fibers + state.lines.parallels > 0) s.lines.add(latticeLines(solved, f, s.t, state.lines, lineMaterial))
    }
    // lay the stages out
    const gap = maxR * (2 + state.unroll.spacing)
    const n = stages.length
    stages.forEach((s, i) => {
      const k = i - (n - 1) / 2
      const L = state.unroll.layout
      s.level.position.set(L === 'column' ? 0 : k * gap, L === 'row' ? 0 : -k * gap * (L === 'diagonal' ? 0.6 : 1), 0)
    })
    object.rotation.set(...state.orient)
    if (state.unroll.ground && mode === 'unroll' && state.unroll.layout !== 'column') {
      object.updateMatrixWorld(true)
      const lows = stages.map((s) => new THREE.Box3().setFromObject(s.level).min.y)
      const floor = Math.min(...lows)
      stages.forEach((s, i) => (s.level.position.y += floor - lows[i]!))
    }
    app.invalidate()
  }

  function rebuildAll(): void {
    buildStages()
    if (resolveShape()) {
      restyle()
      refold()
    }
    statusLabel?.set(status)
  }

  // ── save / load ─────────────────────────────────────────────────────────────
  let exportHandle: ExportControlsHandle | null = null
  const serialize = (): SavedPiece => ({
    state: structuredClone(state),
    camera: { position: app.camera.position.toArray(), target: app.controls.target.toArray(), fov: app.camera.fov },
    ...(exportHandle ? { export: exportHandle.state() } : {}),
    studio: studioHandle.spec.name,
    studioLook: {
      background: app.backgroundColor,
      exposure: app.renderer.toneMappingExposure,
      envIntensity: app.scene.environmentIntensity,
      floorOffset: app.floorOffset,
      keyLightX: app.keyLightX,
      lights: app.lightIntensities,
    },
  })

  // ── boot ──────────────────────────────────────────────────────────────────
  let statusLabel: { set(s: string): void } | null = null
  rebuildAll()
  let studioHandle = app.setStudio((saved?.studio && STUDIOS[saved.studio]) || paperWhite)
  app.frame({ azimuth: 0.5, elevation: 0.45, fill: 0.8 })
  if (saved?.camera) {
    app.camera.position.fromArray(saved.camera.position)
    app.controls.target.fromArray(saved.camera.target)
    app.camera.fov = saved.camera.fov
    app.camera.updateProjectionMatrix()
    app.controls.update()
  }
  const sl = saved?.studioLook
  if (sl) {
    if (sl.background !== undefined && sl.background !== null) app.setBackground(sl.background)
    if (sl.exposure !== undefined) app.renderer.toneMappingExposure = sl.exposure
    if (sl.envIntensity !== undefined) app.scene.environmentIntensity = sl.envIntensity
    if (sl.floorOffset !== undefined) app.setFloorOffset(sl.floorOffset)
    if (sl.keyLightX !== undefined) app.setKeyLightX(sl.keyLightX)
    if (sl.lights) app.setLightIntensities(sl.lights)
  }
  app.start()

  // ── controls ────────────────────────────────────────────────────────────────
  const panel = new ControlPanel({ title, width: 440 })
  const debounce = (fn: () => void, ms = 180) => {
    let h: number | undefined
    return () => {
      clearTimeout(h)
      h = window.setTimeout(fn, ms)
    }
  }
  const reshape = debounce(() => rebuildAll())

  // Shape
  const shapeTab = panel.tab('Shape')
  statusLabel = shapeTab.label('', status)
  shapeTab.dropdown(
    'Preset',
    { options: [{ label: '—', value: '' }, ...TAU_PRESETS.map((p, i) => ({ label: p.label, value: String(i) }))], value: '' },
    (v) => {
      if (v === '') return
      const p = TAU_PRESETS[Number(v)]!
      state.shape.re = p.re
      state.shape.im = p.im
      reSl.set(p.re)
      imSl.set(p.im)
      rebuildAll()
    },
  )
  const reSl = shapeTab.slider('Re τ', { min: -0.5, max: 0.5, step: 0.005, value: state.shape.re }, (v) => ((state.shape.re = v), reshape()))
  const imSl = shapeTab.slider('Im τ', { min: 0.5, max: 8, step: 0.01, value: state.shape.im }, (v) => ((state.shape.im = v), reshape()))
  shapeTab.slider('Representative', { min: 0, max: 7, step: 1, value: state.shape.rep }, (v) => ((state.shape.rep = v), reshape()))
  shapeTab.slider('Lobes (0 = auto)', { min: 0, max: 24, step: 1, value: state.shape.lobes }, (v) => ((state.shape.lobes = v), reshape()))
  shapeTab.slider('Target amplitude', { min: 0, max: 1, step: 0.01, value: state.shape.amplitude }, (v) => ((state.shape.amplitude = v), reshape()))
  shapeTab.slider('Skew', { min: -0.4, max: 0.4, step: 0.005, value: state.shape.skew }, (v) => ((state.shape.skew = v), reshape()))
  shapeTab.slider('Torus samples', { min: 128, max: 2048, step: 64, value: state.shape.samples }, (v) => ((state.shape.samples = v), reshape()))
  shapeTab.slider('Mesh resolution', { min: 64, max: 1024, step: 32, value: state.res }, (v) => ((state.res = v), reshape()))

  if (mode === 'unroll') {
    const foldTab = panel.tab('Fold')
    const refoldAll = debounce(() => rebuildAll(), 60)
    foldTab.slider('t (single stage)', { min: 0.02, max: 1, step: 0.005, value: state.unroll.t }, (v) => ((state.unroll.t = v), refoldAll()))
    foldTab.slider('Stages (1 = single)', { min: 1, max: 9, step: 1, value: state.unroll.stages }, (v) => ((state.unroll.stages = v), refoldAll()))
    foldTab.slider('t from', { min: 0.02, max: 1, step: 0.005, value: state.unroll.tFrom }, (v) => ((state.unroll.tFrom = v), refoldAll()))
    foldTab.slider('t to', { min: 0.02, max: 1, step: 0.005, value: state.unroll.tTo }, (v) => ((state.unroll.tTo = v), refoldAll()))
    foldTab.dropdown(
      'Layout',
      { options: ['row', 'diagonal', 'column'].map((l) => ({ label: l, value: l })), value: state.unroll.layout },
      (v) => ((state.unroll.layout = v as UnrollState['layout']), refold()),
    )
    foldTab.slider('Spacing', { min: -1.5, max: 3, step: 0.02, value: state.unroll.spacing }, (v) => ((state.unroll.spacing = v), refold()))
    foldTab.toggle('Level the sheet', state.unroll.level, (v) => ((state.unroll.level = v), refold()))
    foldTab.toggle('Rest on the floor', state.unroll.ground, (v) => ((state.unroll.ground = v), refold()))
  }

  // Projection
  const projTab = panel.tab('Projection')
  projTab.label('Pole', 'the point of S³ sent to infinity')
  const psiSl = projTab.slider('Pole ψ', { min: 0, max: Math.PI, step: 0.005, value: state.pole.psi }, (v) => ((state.pole.psi = v), refold()))
  const thSl = projTab.slider('Pole θ', { min: 0, max: Math.PI, step: 0.005, value: state.pole.theta }, (v) => ((state.pole.theta = v), refold()))
  const phSl = projTab.slider('Pole φ', { min: 0, max: 2 * Math.PI, step: 0.005, value: state.pole.phi }, (v) => ((state.pole.phi = v), refold()))
  const setPole = (p: PoleState) => {
    Object.assign(state.pole, p)
    psiSl.set(p.psi)
    thSl.set(p.theta)
    phSl.set(p.phi)
    refold()
  }
  projTab.toggle('Auto even pole (recompute on rebuild)', state.autoPole, (v) => {
    state.autoPole = v
    if (v && solved) setPole(evenPole(solved))
  })
  projTab.button('North pole', () => setPole({ ...POLE_NORTH }))
  projTab.button('Even pole (no billowing)', () => solved && setPole(evenPole(solved)))
  projTab.section('Object orientation')
  ;(['X', 'Y', 'Z'] as const).forEach((ax, i) =>
    projTab.slider(`Rotate ${ax}`, { min: -Math.PI, max: Math.PI, step: 0.005, value: state.orient[i]! }, (v) => {
      state.orient[i] = v
      object.rotation.set(...state.orient)
      app.invalidate()
    }),
  )
  projTab.button('Reframe', () => app.frame({ azimuth: 0.5, elevation: 0.45, fill: 0.8 }))

  // Surface
  const surfTab = panel.tab('Surface')
  const relook = debounce(() => restyle(), 60)
  surfTab.dropdown(
    'Pattern',
    { options: (['checker', 'grid', 'bands', 'spectrum', 'solid'] as Pattern[]).map((p) => ({ label: p, value: p })), value: state.look.pattern },
    (v) => ((state.look.pattern = v as Pattern), relook()),
  )
  surfTab.slider('Density (cells, short side)', { min: 1, max: 40, step: 1, value: state.look.density }, (v) => ((state.look.density = v), relook()))
  surfTab.slider('Line width', { min: 0.01, max: 0.5, step: 0.005, value: state.look.line }, (v) => ((state.look.line = v), relook()))
  const ink = (label: string, c: [number, number, number]) => {
    surfTab.section(label)
    surfTab.slider('L', { min: 0, max: 1, step: 0.005, value: c[0] }, (v) => ((c[0] = v), relook()))
    surfTab.slider('C', { min: 0, max: 0.37, step: 0.002, value: c[1] }, (v) => ((c[1] = v), relook()))
    surfTab.slider('h', { min: 0, max: 360, step: 1, value: c[2] }, (v) => ((c[2] = v), relook()))
  }
  ink('Ink A', state.look.inkA)
  ink('Ink B', state.look.inkB)
  surfTab.section('Finish')
  surfTab.slider('Roughness', { min: 0, max: 1, step: 0.01, value: state.look.roughness }, (v) => ((state.look.roughness = v), relook()))
  surfTab.slider('Clearcoat', { min: 0, max: 1, step: 0.01, value: state.look.clearcoat }, (v) => ((state.look.clearcoat = v), relook()))
  surfTab.slider('Metalness', { min: 0, max: 1, step: 0.01, value: state.look.metalness }, (v) => ((state.look.metalness = v), relook()))
  surfTab.slider('Transmission (glass)', { min: 0, max: 1, step: 0.01, value: state.look.transmission }, (v) => ((state.look.transmission = v), relook()))
  surfTab.slider('Thickness', { min: 0, max: 2, step: 0.01, value: state.look.thickness }, (v) => ((state.look.thickness = v), relook()))
  surfTab.slider('IOR', { min: 1, max: 2.4, step: 0.01, value: state.look.ior }, (v) => ((state.look.ior = v), relook()))

  // Lines
  const linesTab = panel.tab('Lines')
  const relines = debounce(() => refold(), 120)
  linesTab.slider('Hopf fibers', { min: 0, max: 64, step: 1, value: state.lines.fibers }, (v) => ((state.lines.fibers = v), relines()))
  linesTab.slider('Transversals', { min: 0, max: 64, step: 1, value: state.lines.parallels }, (v) => ((state.lines.parallels = v), relines()))
  linesTab.slider('Tube radius', { min: 0.002, max: 0.08, step: 0.001, value: state.lines.radius }, (v) => ((state.lines.radius = v), relines()))
  linesTab.slider('L', { min: 0, max: 1, step: 0.005, value: state.lines.color[0] }, (v) => ((state.lines.color[0] = v), relook()))
  linesTab.slider('C', { min: 0, max: 0.37, step: 0.002, value: state.lines.color[1] }, (v) => ((state.lines.color[1] = v), relook()))
  linesTab.slider('h', { min: 0, max: 360, step: 1, value: state.lines.color[2] }, (v) => ((state.lines.color[2] = v), relook()))

  // Scene: trace + save
  const sceneTab = panel.tab('Scene')
  sceneTab.button('Path trace on/off', () => {
    app.mode = app.mode === 'trace' ? 'live' : 'trace'
    app.invalidate()
  })
  const saveStatus = sceneTab.label('', '')
  sceneTab.button('Save', () => {
    void (async () => {
      try {
        const res = await fetch(`/api/save-piece?demo=${name}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(serialize(), null, 2),
        })
        if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
        saveStatus.set('saved ✓ — reload to confirm')
      } catch (e) {
        saveStatus.set(`save failed: ${String(e)}`)
      }
    })()
  })

  addStudioControls(panel, app, studioHandle, {
    renderName: name,
    capture: false,
    studios: [paperWhite, bright, colored, dark, velvetDark],
    onStudioChange: (h) => {
      studioHandle = h
    },
  })
  exportHandle = addExportControls(panel, app, {
    renderName: name,
    ...(saved?.export?.aspect !== undefined ? { aspect: saved.export.aspect } : {}),
    ...(saved?.export?.longEdge !== undefined ? { longEdge: saved.export.longEdge } : {}),
    sidecar: () => ({ piece: serialize() }),
  })
  panel.mount(document.body)

  // ── headless hook ─────────────────────────────────────────────────────────
  const hook: PieceHook = {
    get: () => serialize(),
    set: (patch) => {
      const p = patch as { state?: Partial<PieceState>; camera?: SavedPiece['camera']; frame?: { azimuth?: number; elevation?: number; fill?: number }; studio?: string }
      if (p.state) merge(state, p.state)
      if (p.studio && STUDIOS[p.studio]) studioHandle = app.setStudio(STUDIOS[p.studio]!)
      rebuildAll()
      if (p.frame) app.frame(p.frame)
      if (p.camera) {
        app.camera.position.fromArray(p.camera.position)
        app.controls.target.fromArray(p.camera.target)
        app.camera.fov = p.camera.fov
        app.camera.updateProjectionMatrix()
        app.controls.update()
      }
      app.invalidate()
    },
    render: async ({ samples = 256, width, height }) => {
      app.refreshMaterials()
      const out = await app.renderFinal({ samples, ...(width && height ? { width, height } : {}) })
      return await blobToDataUrl(out.image)
    },
  }
  ;(window as unknown as { __piece: PieceHook; __app: App }).__piece = hook
  ;(window as unknown as { __app: App }).__app = app
}
