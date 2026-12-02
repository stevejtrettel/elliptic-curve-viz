/**
 * geometry — the renderable system (DESIGN.md §6). three.js allowed; studio is not.
 * Renderables cache S³ samples; S3Group owns the projection; style.ts maps structure
 * to color/size arrays.
 */
export * from './s3group'
export * from './torus-mesh'
export * from './point-cloud'
export * from './tube-set'
export * from './projective-plane-mesh'
export * from './domain-plaque'
export * from './grid-surface'
export * from './roll-up-surface'
export * from './lattice-plane'
export * from './base-sphere'
export * from './style'
export * from './materials'
export * from './textures'
export * from './bake-instanced'
export * from './holes'
export * from './weierstrass-surface'
