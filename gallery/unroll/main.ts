/**
 * unroll — a flat torus rolling up isometrically into S³, as stages.
 * Authoring page: see ../_hopf/piece.ts (dials, trace, export, Save → piece.json).
 */
import { mountHopfPiece } from '../_hopf/piece'

const saved = import.meta.glob('./piece.json', { eager: true, import: 'default' })['./piece.json']

mountHopfPiece({ name: 'unroll', title: 'Unrolling', mode: 'unroll', saved: saved as Parameters<typeof mountHopfPiece>[0]['saved'] })

export {}
