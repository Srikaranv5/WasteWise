import { useFrame } from '@react-three/fiber'
import Streets from './Streets'
import { facadeMaterial } from './facades'
import { Html, Line } from '@react-three/drei'
import { memo, useEffect, useMemo, useRef } from 'react'
import {
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Color,
  type IUniform,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
  ShapeGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { PolygonRings } from '../../domain/datasets'
import { toWorld, WORLD_SCALE } from '../../domain/geometry'
import type { Point } from '../../domain/model'
import { type MapSceneProps } from '../city2d/mapPresentation'

function trace(path: Path, points: readonly Point[]) {
  for (const [index, point] of points.entries()) {
    const [x, , z] = toWorld(point)
    if (index === 0) path.moveTo(x, -z)
    else path.lineTo(x, -z)
  }
  path.closePath()
  return path
}

function footprint(rings: PolygonRings) {
  const shape = new Shape()
  trace(shape, rings[0])
  shape.holes = rings.slice(1).map((hole) => trace(new Path(), hole))
  return shape
}

function geographicMesh(rings: PolygonRings, height?: number) {
  if (rings[0]?.length < 3 || !rings[0]) return undefined
  try {
    const shape = footprint(rings)
    const geometry =
      height === undefined
        ? new ShapeGeometry(shape)
        : new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, steps: 1 })
    if (!geometry.getAttribute('position').count) {
      geometry.dispose()
      return undefined
    }
    return geometry.rotateX(-Math.PI / 2)
  } catch {
    // A malformed or non-triangulable roof does not prevent the rest of the city from rendering.
    return undefined
  }
}

function merge(parts: BufferGeometry[]) {
  if (!parts.length) return undefined
  const geometry = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  geometry?.computeBoundingSphere()
  return geometry ?? undefined
}

function buildRoofMeshes(city: MapSceneProps['city']) {
  const tiles = new Map<string, { color: string; parts: BufferGeometry[] }>()
  for (const building of city.buildings) {
    if (!building.footprint) continue
    const geometry = geographicMesh(building.footprint, building.heightKm * WORLD_SCALE)
    if (!geometry) continue
    const { x, y } = building.position
    const palette = ['#bfa88e', '#bba08a', '#b89483', '#ccc2ae', '#9faaa9', '#b9aa98', '#9a887e']
    const variant = building.id.split('').reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 0)
    const tint = new Color(palette[variant % palette.length])
    const roof = new Color(['#a19d92', '#8c928e', '#bbb8ad', '#787f7c'][variant % 4])
    const normal = geometry.attributes.normal
    const rgb = new Float32Array(normal.count * 3)
    for (let i = 0; i < normal.count; i++) (normal.getY(i) > 0.7 ? roof : tint).toArray(rgb, i * 3)
    geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3))
    const color = 'facade'
    const key = Math.floor(x * 2) + ',' + Math.floor(y * 2)
    const group = tiles.get(key) ?? { color, parts: [] }
    group.parts.push(geometry)
    tiles.set(key, group)
  }
  return [...tiles].flatMap(([key, { color, parts }]) => {
    const geometry = merge(parts)
    return geometry ? [{ key, color, geometry }] : []
  })
}

const AREA_COLORS = {
  park: '#829767',
  water: '#5d8f98',
  'public-litter': '#77c2a8',
  'residential-curbside': '#b398e4',
}

export default memo(function GeographicGround({
  city,
  layers,
  night,
  detail,
}: Pick<MapSceneProps, 'city' | 'layers'> & { night: IUniform<number>; detail: boolean }) {
  const buildings = useMemo(() => buildRoofMeshes(city), [city])
  const walls = useMemo(() => facadeMaterial(night), [night])
  const blocks = useRef<Group>(null)
  const distant = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.91 }), [])
  useEffect(
    () => () => {
      walls.dispose()
      distant.dispose()
    },
    [walls, distant],
  )
  useFrame(({ camera }) => {
    for (const child of blocks.current?.children ?? []) {
      const mesh = child as Mesh
      const bounds = mesh.geometry.boundingSphere
      if (bounds)
        mesh.material = detail && camera.position.distanceTo(bounds.center) - bounds.radius < 5 ? walls : distant
    }
  })
  const land = useMemo(
    () =>
      (['park', 'water'] as const).flatMap((kind) => {
        const parts = (city.areas ?? [])
          .filter((area) => area.kind === kind)
          .flatMap(({ polygons }) =>
            polygons.map((rings) => geographicMesh(rings)).filter((part) => part !== undefined),
          )
        const geometry = merge(parts)
        return geometry ? [{ kind, geometry }] : []
      }),
    [city],
  )
  useEffect(
    () => () => {
      for (const { geometry } of [...buildings, ...land]) geometry.dispose()
    },
    [buildings, land],
  )
  const { min, max } = city.bounds
  const center = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 }
  const facility = city.metadata.facility
  const boundary = city.metadata.pilotBoundary
  return (
    <group>
      <mesh receiveShadow position={toWorld(center, -0.0151)}>
        <boxGeometry args={[(max.x - min.x) * WORLD_SCALE + 0.08, 0.3, (max.y - min.y) * WORLD_SCALE + 0.08]} />
        <meshStandardMaterial color="#a3aa8b" roughness={1} />
      </mesh>
      {land.map(({ kind, geometry }) => (
        <mesh key={kind} geometry={geometry} receiveShadow position-y={kind === 'water' ? 0.0001 : 0.0003}>
          <meshStandardMaterial color={AREA_COLORS[kind]} roughness={0.92} />
        </mesh>
      ))}
      <Streets night={night} city={city} roads={layers.roads} buildings={layers.buildings} detail={detail} />
      <group ref={blocks}>
        {layers.buildings &&
          buildings.map(({ key, geometry }) => (
            <mesh key={key} geometry={geometry} material={walls} castShadow receiveShadow />
          ))}
      </group>
      <Line
        points={[...boundary, boundary[0]].map((point) => toWorld(point, 0.00025))}
        color="#7cb8aa"
        lineWidth={1.25}
        dashed
        dashSize={0.15}
        gapSize={0.1}
      />
      {city.areas
        ?.filter(
          (area) =>
            (area.kind === 'public-litter' && layers.serviceAreas) ||
            (area.kind === 'residential-curbside' && layers.residential),
        )
        .flatMap((area) =>
          area.polygons.map(([outline], index) => (
            <Line
              key={area.kind + area.id + index}
              points={[...outline, outline[0]].map((point) => toWorld(point, 0.00022))}
              color={AREA_COLORS[area.kind]}
              lineWidth={1.1}
              dashed
              dashSize={0.1}
              gapSize={0.08}
            />
          )),
        )}
      <Html
        position={toWorld(facility.position, 0.052)}
        center
        className="ww-three-label"
        zIndexRange={[7, 4]}
        style={{ pointerEvents: 'none' }}
      >
        <span>{facility.name} · modeled depot</span>
      </Html>
    </group>
  )
})
