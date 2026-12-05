import type { Point } from './model'
export const WORLD_SCALE = 10
export function toLeaflet(point: Point): [number, number] {
  return [point.y, point.x]
}
export function toWorld(point: Point, heightKm = 0): [number, number, number] {
  return [point.x * WORLD_SCALE, heightKm * WORLD_SCALE, -point.y * WORLD_SCALE]
}
export function lerpPoint(from: Point, to: Point, progress: number): Point {
  return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress }
}
export function fillFraction(fillL: number, capacityL: number): number {
  return capacityL > 0 ? fillL / capacityL : 0
}
export function fillColor(fraction: number): string {
  if (fraction >= 0.9) return '#f87171'
  if (fraction >= 0.75) return '#fb923c'
  if (fraction >= 0.5) return '#facc63'
  return '#40d8a0'
}
