/**
 * hopf-tori — one Hopf torus, every look decision on a dial.
 * Authoring page: see ../_hopf/piece.ts (dials, trace, export, Save → piece.json).
 */
import { mountHopfPiece } from '../_hopf/piece'

const saved = import.meta.glob('./piece.json', { eager: true, import: 'default' })['./piece.json']

mountHopfPiece({ name: 'hopf-tori', title: 'Hopf tori', mode: 'torus', saved: saved as Parameters<typeof mountHopfPiece>[0]['saved'] })

export {}
