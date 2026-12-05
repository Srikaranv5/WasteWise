import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Author in metres. One world unit in the geographic scene is 100 metres.
export class Model {
  private pieces: BufferGeometry[] = []
  part(shape: BufferGeometry, color: string, x: number, y: number, z: number, tilt = 0) {
    const geo = shape.index ? shape.toNonIndexed() : shape
    if (geo !== shape) shape.dispose()
    geo.deleteAttribute('uv')
    const rgb = new Color(color)
    const colors = new Float32Array(geo.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
    this.pieces.push(geo.rotateZ(tilt).translate(x, y, z))
  }
  box(color: string, x: number, y: number, z: number, l: number, h: number, w: number, tilt = 0) {
    this.part(new BoxGeometry(l, h, w), color, x, y, z, tilt)
  }
  wheel(x: number, z: number, r: number) {
    this.part(new CylinderGeometry(r, r, 0.21, 12).rotateX(Math.PI / 2), '#232730', x, r, z)
    this.part(new CylinderGeometry(r * 0.56, r * 0.56, 0.23, 10).rotateX(Math.PI / 2), '#abb4b5', x, r, z)
  }
  finish() {
    const result = mergeGeometries(this.pieces)!
    for (const piece of this.pieces) piece.dispose()
    result.scale(0.01, 0.01, 0.01)
    result.computeBoundingSphere()
    return result
  }
}
export const PAINT = ['#d8d8cc', '#bb5b47', '#487289', '#365552', '#d7a657', '#7b788b']
export function carModel(kind: number, paint: string, detailed: boolean) {
  const m = new Model()
  const van = kind === 2,
    suv = kind === 1
  const l = van ? 5.3 : suv ? 4.7 : 4.35,
    w = van ? 2.05 : 1.86
  const h = van ? 2.45 : suv ? 1.85 : 1.48
  m.box(paint, 0, 0.72, 0, l, 0.68, w)
  m.box('#354854', -0.18, (h + 1) / 2, 0, l * 0.57, h - 1, w * 0.89)
  m.box(paint, -0.18, h, 0, l * 0.53, 0.13, w * 0.9)
  if (van) m.box(paint, -0.84, 1.59, 0, l * 0.56, 1.6, w * 0.98)
  if (detailed) {
    m.box('#819ba5', l * 0.23, h * 0.78, 0, 0.08, (h - 1) * 0.85, w * 0.83, -0.17)
    for (const side of [-1, 1]) {
      for (const axle of [-l * 0.3, l * 0.3]) m.wheel(axle, side * w * 0.48, 0.34)
      m.box(paint, -0.12, (h + 1) / 2, side * w * 0.45, 0.13, h - 1, 0.04)
      m.box('#fff0c8', l * 0.5, 0.76, side * w * 0.32, 0.05, 0.18, 0.38)
      m.box('#c9332f', -l * 0.5, 0.8, side * w * 0.34, 0.06, 0.18, 0.25)
    }
  }
  return m.finish()
}
export function truckModel(paint: string) {
  const m = new Model()
  m.box('#323e44', 0, 0.82, 0, 8.7, 0.44, 2.22)
  m.box(paint, 3.05, 1.88, 0, 2.25, 2.1, 2.4)
  m.box('#334d59', 4.19, 2.27, 0, 0.09, 0.85, 2.17)
  m.box('#d7e3df', 3.05, 3.03, 0, 2.34, 0.19, 2.48)
  m.box(paint, -0.84, 2.06, 0, 5.3, 2.38, 2.45)
  m.part(new CylinderGeometry(1, 1, 5.2, 16).rotateZ(Math.PI / 2).scale(1, 0.48, 1.19), '#98aaa3', -0.84, 3.1, 0)
  m.box('#31443e', 4.2, 1.67, 0, 0.09, 0.36, 1.07)
  for (let line = 0; line < 4; line++) m.box('#8fa19b', 4.25, 1.52 + line * 0.085, 0, 0.04, 0.021, 1)
  m.box('#ecab46', 3.07, 3.2, -0.83, 0.32, 0.23, 0.28)
  m.box('#364142', -3.86, 1.35, 0, 0.94, 0.98, 2.24, -0.22)
  m.box('#76877c', -4.34, 1.15, 0, 0.3, 0.32, 2.42)
  for (const side of [-1, 1]) {
    m.box('#304750', 3.02, 2.29, side * 1.21, 1.52, 0.83, 0.07)
    m.box('#f2e6b9', 4.21, 1.2, side * 0.8, 0.08, 0.23, 0.45)
    m.box('#e9edde', -0.83, 2.2, side * 1.24, 4.65, 0.3, 0.04)
    for (const x of [-2.8, -1.7, -0.6, 0.5, 1.45]) m.box('#688076', x, 2.08, side * 1.25, 0.095, 2.15, 0.08)
    m.box('#718086', 3.72, 2.38, side * 1.35, 0.37, 0.08, 0.37)
    m.box('#28373c', 3.86, 2.27, side * 1.49, 0.15, 0.34, 0.14)
    m.box('#edf1dd', -1.5, 2.34, side * 1.3, 0.44, 0.085, 0.035, 0.8)
    m.box('#edf1dd', -1.26, 2.34, side * 1.3, 0.44, 0.085, 0.035, -0.8)
    m.box('#edf1dd', -1.02, 2.34, side * 1.3, 0.44, 0.085, 0.035, 0.8)
    m.box('#edf1dd', -0.78, 2.34, side * 1.3, 0.44, 0.085, 0.035, -0.8)
    m.box('#de992e', -3.68, 2.09, side * 1.24, 0.19, 1.9, 0.16, -0.32)
    for (const x of [-2.72, -1.48, 3.14]) m.wheel(x, side * 1.19, 0.54)
  }
  return m.finish()
}
export function binModel(recycling: boolean) {
  const m = new Model()
  const accent = recycling ? '#267ab7' : '#536b64'
  m.box('#37423e', 0, 0.08, 0, 1.04, 0.14, 0.65)
  m.box('#a8b1a7', 0, 0.52, 0, 1.06, 0.78, 0.62)
  for (const side of [-1, 1]) {
    m.box(accent, 0, 0.51, side * 0.322, 0.94, 0.64, 0.032)
    for (let i = -3; i <= 3; i++) m.box('#687771', i * 0.13, 0.48, side * 0.344, 0.014, 0.51, 0.012)
    m.box('#192523', 0, 0.93, side * 0.29, 0.81, 0.22, 0.07)
    m.box('#c4cabf', 0, 0.815, side * 0.34, 0.9, 0.045, 0.12)
    if (recycling) {
      m.box('#287baa', 0.235, 0.53, side * 0.356, 0.44, 0.53, 0.033)
      m.box('#b9c5bd', 0.035, 0.95, side * 0.33, 0.055, 0.2, 0.1)
    }
    for (const x of [-0.44, 0.44])
      for (const y of [0.27, 0.72]) m.box('#cfdbd0', x, y, side * 0.354, 0.026, 0.026, 0.01)
    if (recycling)
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3
        m.box(
          '#e8f0e5',
          0.235 + 0.09 * Math.cos(a),
          0.56 + 0.09 * Math.sin(a),
          side * 0.38,
          0.123,
          0.028,
          0.018,
          a + Math.PI / 2,
        )
        m.part(
          new CylinderGeometry(0, 0.041, 0.075, 3),
          '#e8f0e5',
          0.235 + 0.09 * Math.cos(a) - 0.052 * Math.sin(a),
          0.56 + 0.09 * Math.sin(a) + 0.052 * Math.cos(a),
          side * 0.38,
          a,
        )
      }
  }
  for (const end of [-1, 1]) m.box('#8c9b91', end * 0.49, 0.96, 0, 0.08, 0.28, 0.64)
  m.box('#485b52', 0, 1.117, 0, 1.16, 0.12, 0.75)
  m.box('#9eaba2', 0, 1.189, 0, 1.02, 0.035, 0.63)
  return m.finish()
}
export function treeModel(detailed = true) {
  const m = new Model()
  m.part(new CylinderGeometry(0.16, 0.25, 3.7, 7), '#786552', 0, 1.85, 0)
  m.part(new IcosahedronGeometry(2.3, 1).scale(1, 1.25, 1), '#567b51', 0, 4.65, 0)
  for (let cluster = 0; cluster < (detailed ? 6 : 1); cluster++) {
    const angle = cluster * 2.4
    const leaves = new IcosahedronGeometry(1.45, detailed ? 1 : 0).scale(0.9, 1.16, 1)
    const vertices = leaves.attributes.position
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i),
        y = vertices.getY(i),
        z = vertices.getZ(i)
      const shape = 1 + 0.115 * Math.sin(5 * x + 3 * y + 7 * z + cluster)
      vertices.setXYZ(i, x * shape, y * shape, z * shape)
    }
    leaves.computeVertexNormals()
    m.part(
      leaves,
      ['#669357', '#779957', '#507650'][cluster % 3],
      1.33 * Math.cos(angle),
      4.5 + cluster * 0.25,
      1.27 * Math.sin(angle),
    )
  }
  return m.finish()
}
export function lampModel(signal: boolean) {
  const m = new Model()
  m.part(new CylinderGeometry(0.08, 0.15, 5.4, 8), '#667477', 0, 2.7, 0)
  m.box('#788488', 0.55, 5.4, 0, 1.15, 0.13, 0.13)
  m.box('#f7e9b9', 1.12, 5.33, 0, 0.68, 0.13, 0.37)
  if (signal) m.box('#d79b38', 0, 3.48, 0, 0.47, 1.22, 0.48)
  return m.finish()
}
