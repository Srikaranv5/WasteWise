export const PRESETS = {
  Performance: { count: 32, max: 50, dpr: 0.8 },
  Balanced: { count: 48, max: 100, dpr: 1 },
  Ultra: { count: 144, max: 200, dpr: 1.25 },
} as const
export type Preset = keyof typeof PRESETS
export type CameraMode = 'overview' | 'free' | 'street' | 'bin' | 'follow'
export interface GraphicsReport {
  fps: number
  renderer: string
  calls?: number
  triangles?: number
  geometries?: number
  textures?: number
}
