import { useFrame } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import {
  AdditiveBlending,
  PlaneGeometry,
  ShaderMaterial,
  type IUniform,
  BufferGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
} from 'three'
import type { GeographicCity, Point } from '../../domain/model'
import { toWorld } from '../../domain/geometry'
import { createRandom } from '../../engine/world/random'
import { Model, lampModel, treeModel } from './models'

type Vertex = [number, number, number]
const at = (p: Point, h: number): Vertex => [p.x * 10, h, -p.y * 10]
function surface(triangles: number[]) {
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(triangles, 3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}
function quad(out: number[], a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
  out.push(...a, ...b, ...c, ...a, ...c, ...d)
}
function inside(p: Point, ring: readonly Point[]) {
  let yes = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) yes = !yes
  }
  return yes
}
function streets(city: GeographicCity) {
  const asphalt: number[] = [],
    curb: number[] = [],
    paint: number[] = [],
    yellow: number[] = []
  const junction = new Map<string, number>()
  const radius = new Map<string, number>()
  const nodes = new Map(city.nodes.map((n) => [n.id, n.position]))
  for (const e of city.edges) for (const id of [e.from, e.to]) junction.set(id, (junction.get(id) ?? 0) + 1)
  const random = createRandom(city.seed, 451),
    trees: Point[] = [],
    lamps: Point[] = []
  // Bounding boxes make checks against the real roof outlines inexpensive.
  const roofs = city.buildings.flatMap((b) =>
    b.footprint ? [{ ring: b.footprint[0], x: b.position.x, y: b.position.y, w: b.widthKm, h: b.depthKm }] : [],
  )
  const clearRoof = (p: Point) =>
    !roofs.some((b) => Math.abs(p.x - b.x) < b.w + 0.003 && Math.abs(p.y - b.y) < b.h + 0.003 && inside(p, b.ring))
  const segments: { a: Point; b: Point; w: number }[] = []
  for (const e of city.edges) {
    const line = e.geometry ?? [nodes.get(e.from)!, nodes.get(e.to)!]
    const major = e.roadClass?.includes('Arterial'),
      w = e.roadClass === 'Major Arterial' ? 0.0095 : major ? 0.0075 : 0.0045
    for (const id of [e.from, e.to]) radius.set(id, Math.max(radius.get(id) ?? 0, w))
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        len = Math.hypot(b.x - a.x, b.y - a.y)
      if (len < 0.00001) continue
      segments.push({ a, b, w })
      const dx = (b.x - a.x) / len,
        dy = (b.y - a.y) / len
      const p = (s: number, t: number): Point => ({ x: a.x + dx * s - dy * t, y: a.y + dy * s + dx * t })
      function strip(out: number[], s: number, end: number, left: number, right: number, h: number) {
        quad(out, at(p(s, right), h), at(p(end, right), h), at(p(end, left), h), at(p(s, left), h))
      }
      strip(asphalt, -0.00012, len + 0.00012, w, -w, 0.0011)
      strip(curb, -0.00015, len + 0.00015, w + 0.0018, -w - 0.0018, 0.00065)
      if (major && len > 0.01) {
        for (let d = 0.005; d < len - 0.004; d += 0.01) {
          strip(e.directed ? paint : yellow, d, Math.min(len - 0.004, d + 0.004), 0.000085, -0.000085, 0.00155)
          if (w > 0.009)
            for (const side of [-1, 1])
              strip(
                paint,
                d,
                Math.min(len - 0.004, d + 0.003),
                side * w * 0.52 + 0.000075,
                side * w * 0.52 - 0.000075,
                0.00158,
              )
        }
      }
      if (major && i === 1 && (junction.get(e.from) ?? 0) > 2 && len > 0.02) {
        for (let side = -w + 0.001; side < w - 0.001; side += 0.00125)
          strip(paint, 0.009, 0.0116, side + 0.00059, side, 0.00164)
      }
      for (let d = 0.019; d < len - 0.013; d += 0.043) {
        const pos = p(d, (w + 0.0012) * (random() > 0.5 ? 1 : -1))
        if (clearRoof(pos)) (major ? lamps : trees).push(pos)
      }
    }
  }
  for (const [id, w] of radius) {
    const p = nodes.get(id)!
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6,
        next = ((i + 1) * Math.PI) / 6
      asphalt.push(
        ...at(p, 0.00122),
        ...at({ x: p.x + w * Math.cos(angle), y: p.y + w * Math.sin(angle) }, 0.00122),
        ...at({ x: p.x + w * Math.cos(next), y: p.y + w * Math.sin(next) }, 0.00122),
      )
    }
  }
  function clearRoad(p: Point, extra: number) {
    return !segments.some(({ a, b, w }) => {
      if (
        p.x < Math.min(a.x, b.x) - w - extra ||
        p.x > Math.max(a.x, b.x) + w + extra ||
        p.y < Math.min(a.y, b.y) - w - extra ||
        p.y > Math.max(a.y, b.y) + w + extra
      )
        return false
      const dx = b.x - a.x,
        dy = b.y - a.y,
        t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)))
      return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y) < w + extra
    })
  }
  for (const area of city.areas ?? [])
    if (area.kind === 'park')
      for (const rings of area.polygons) {
        const ring = rings[0],
          xs = ring.map((p) => p.x),
          ys = ring.map((p) => p.y)
        const x = Math.min(...xs),
          y = Math.min(...ys),
          w = Math.max(...xs) - x,
          h = Math.max(...ys) - y
        for (let i = 0; i < Math.min(900, Math.ceil(w * h * 8000)); i++) {
          const p = { x: x + random() * w, y: y + random() * h }
          if (inside(p, ring) && !rings.slice(1).some((r) => inside(p, r)) && clearRoof(p) && clearRoad(p, 0.0025))
            trees.push(p)
        }
      }
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })
  function instances(positions: Point[], geometry: BufferGeometry) {
    const mesh = new InstancedMesh(geometry, material, positions.length)
    const obj = new Object3D()
    positions.forEach((point, i) => {
      obj.position.set(...toWorld(point))
      obj.rotation.y = random() * 6.28
      obj.scale.setScalar(0.87 + random() * 0.24)
      obj.updateMatrix()
      mesh.setMatrixAt(i, obj.matrix)
    })
    mesh.computeBoundingSphere()
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }
  const vent = new Model()
  vent.box('#8c918b', 0, 0.45, 0, 1.65, 0.9, 1.15)
  vent.box('#535d60', 0, 0.93, 0, 1.31, 0.1, 0.9)
  const roofUnits = city.buildings.filter(
    (b, i) => i % 4 === 0 && b.heightKm > 0.01 && b.footprint && inside(b.position, b.footprint[0]),
  )
  const vents = instances(
    roofUnits.map((b) => b.position),
    vent.finish(),
  )
  const obj = new Object3D()
  roofUnits.forEach((b, i) => {
    obj.position.set(...toWorld(b.position, b.heightKm))
    obj.updateMatrix()
    vents.setMatrixAt(i, obj.matrix)
  })
  vents.computeBoundingSphere()
  function tiled(positions: Point[], geometry: BufferGeometry) {
    const tiles = new Map<string, Point[]>()
    for (const point of positions) {
      const key = Math.floor(point.x * 3) + ',' + Math.floor(point.y * 3)
      const tile = tiles.get(key)
      if (tile) tile.push(point)
      else tiles.set(key, [point])
    }
    return [...tiles.values()].map((tile) => instances(tile, geometry))
  }
  const treeGeometry = treeModel(),
    treeLow = treeModel(false)
  const treeTiles = tiled(
    trees.filter((p) => clearRoad(p, 0.0004)),
    treeGeometry,
  )
  const lampTiles = tiled(
    lamps.filter((p) => clearRoad(p, 0.0002)),
    lampModel(false),
  )
  for (const tile of [...treeTiles, ...lampTiles]) tile.castShadow = false
  const furniture = [...treeTiles, ...lampTiles]
  const surfaces = [asphalt, curb, paint, yellow].map(surface)
  return {
    surfaces,
    treeGeometry,
    treeLow,
    treeTiles,
    lampTiles,
    furniture,
    vents,
    dispose() {
      for (const s of surfaces) s.dispose()
      for (const geometry of new Set([
        treeGeometry,
        treeLow,
        ...[...furniture, vents].map((mesh) => mesh.geometry),
      ]))
        geometry.dispose()
      for (const mesh of [...furniture, vents]) mesh.dispose()
      material.dispose()
    },
  }
}
function pavement(color: string, concrete: boolean) {
  const material = new MeshStandardMaterial({ color, roughness: 0.96 })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 groundMetres;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngroundMetres=position.xz*100.;',
      )
    shader.fragmentShader =
      'varying vec2 groundMetres;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 tile=groundMetres*14.;
      float detail=1.-smoothstep(.18,.9,max(fwidth(tile.x),fwidth(tile.y)));
      float grain=fract(sin(dot(floor(mod(tile,200.)),vec2(17.17,7.31)))*4310.);
      diffuseColor.rgb*=1.+(grain-.49)*detail*.34;
      ${
        concrete
          ? `vec2 seam=min(fract(groundMetres/.98),1.-fract(groundMetres/.98));
      float joints=smoothstep(.005,.016,min(seam.x,seam.y));
      diffuseColor.rgb*=mix(1.,.73+.27*joints,1.-smoothstep(.04,.35,fwidth(groundMetres.x)+fwidth(groundMetres.y)));`
          : ''
      }
    `,
      )
  }
  material.customProgramCacheKey = () => (concrete ? 'sidewalk' : 'asphalt')
  return material
}

export default memo(function Streets({
  city,
  roads,
  buildings,
  detail,
  night,
}: {
  city: GeographicCity
  roads: boolean
  buildings: boolean
  detail: boolean
  night: IUniform<number>
}) {
  const data = useMemo(() => streets(city), [city])
  const pools = useMemo(() => {
    const geometry = new PlaneGeometry(0.105, 0.105).rotateX(-Math.PI / 2).translate(0.012, 0.002, 0)
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { night },
      vertexShader:
        'varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 v;uniform float night;void main(){float falloff=max(0.,1.-length(v)*2.);gl_FragColor=vec4(1.,.76,.40,falloff*falloff*night*.24);}',
    })
    const tiles = data.lampTiles.map((tile) => {
      const mesh = new InstancedMesh(geometry, material, tile.count)
      mesh.instanceMatrix = tile.instanceMatrix
      mesh.boundingSphere = tile.boundingSphere
      mesh.renderOrder = 2
      return mesh
    })
    return {
      tiles,
      dispose() {
        tiles.forEach((tile) => tile.dispose())
        material.dispose()
        geometry.dispose()
      },
    }
  }, [data, night])
  useEffect(() => () => pools.dispose(), [pools])
  const plainRoads = useMemo(
    () => [new MeshStandardMaterial({ color: '#505458' }), new MeshStandardMaterial({ color: '#a6a296' })],
    [],
  )
  useEffect(() => () => plainRoads.forEach((material) => material.dispose()), [plainRoads])
  const materials = useMemo(
    () => [
      pavement('#505458', false),
      pavement('#a6a296', true),
      new MeshStandardMaterial({ color: '#e3ded0' }),
      new MeshStandardMaterial({ color: '#e2b773' }),
    ],
    [],
  )
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])
  useEffect(() => () => data.dispose(), [data])
  useFrame(({ camera }) => {
    for (const tile of pools.tiles) tile.visible = night.value > 0.03
    for (const tile of data.treeTiles) {
      const sphere = tile.boundingSphere
      if (sphere)
        tile.geometry =
          detail && camera.position.distanceTo(sphere.center) - sphere.radius < 2.6
            ? data.treeGeometry
            : data.treeLow
    }
  })
  return (
    <group>
      {roads &&
        data.surfaces.map((geometry, i) => (
          <mesh
            key={i}
            geometry={geometry}
            material={detail || i >= 2 ? materials[i] : plainRoads[i]}
            receiveShadow
          />
        ))}
      {roads && data.furniture.map((m) => <primitive key={m.uuid} object={m} />)}
      {detail && roads && pools.tiles.map((m) => <primitive key={m.uuid} object={m} />)}
      {detail && buildings && <primitive object={data.vents} />}
    </group>
  )
})
