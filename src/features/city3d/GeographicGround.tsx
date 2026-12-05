import { Html, Line } from '@react-three/drei'
import { memo, useEffect, useMemo } from 'react'
import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Path, Shape, ShapeGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { PolygonRings } from '../../domain/datasets'
import { toWorld, WORLD_SCALE } from '../../domain/geometry'
import type { Point } from '../../domain/model'
import { roadPoints, type MapSceneProps } from '../city2d/mapPresentation'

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
    const geometry = height === undefined ? new ShapeGeometry(shape)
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
    const color = building.heightProvenance === 'estimated' ? '#587573' : '#607d8d'
    const key = `${Math.floor(x * 2)}:${Math.floor(y * 2)}:${color}`
    const group = tiles.get(key) ?? { color, parts: [] }
    group.parts.push(geometry)
    tiles.set(key, group)
  }
  return [...tiles].flatMap(([key, { color, parts }]) => {
    const geometry = merge(parts)
    return geometry ? [{ key, color, geometry }] : []
  })
}

function buildRoadSurface(city: MapSceneProps['city'], nodes: MapSceneProps['nodes']) {
  const positions: number[] = []
  for (const edge of city.edges) {
    const line = roadPoints(edge, nodes)
    const radius = (edge.roadClass === 'Major Arterial' ? 0.0095 : edge.roadClass === 'Minor Arterial' ? 0.0075 : 0.005) * WORLD_SCALE
    for (let index = 1; index < line.length; index += 1) {
      const [x1, y, z1] = toWorld(line[index - 1], 0.0018)
      const [x2, , z2] = toWorld(line[index], 0.0018)
      const length = Math.hypot(x2 - x1, z2 - z1)
      if (length === 0) continue
      const nx = (z1 - z2) / length * radius
      const nz = (x2 - x1) / length * radius
      const a = [x1 + nx, y, z1 + nz], b = [x1 - nx, y, z1 - nz]
      const c = [x2 - nx, y, z2 - nz], d = [x2 + nx, y, z2 + nz]
      positions.push(...a, ...d, ...b, ...b, ...d, ...c)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

const AREA_COLORS = { park: '#31564a', water: '#2d536b', 'public-litter': '#77c2a8', 'residential-curbside': '#b398e4' }

export default memo(function GeographicGround({ city, nodes, layers }: Pick<MapSceneProps, 'city' | 'nodes' | 'layers'>) {
  const buildings = useMemo(() => buildRoofMeshes(city), [city])
  const roads = useMemo(() => buildRoadSurface(city, nodes), [city, nodes])
  const land = useMemo(() => (['park', 'water'] as const).flatMap((kind) => {
    const parts = (city.areas ?? []).filter((area) => area.kind === kind).flatMap(({ polygons }) =>
      polygons.map((rings) => geographicMesh(rings)).filter((part) => part !== undefined))
    const geometry = merge(parts)
    return geometry ? [{ kind, geometry }] : []
  }), [city])
  useEffect(() => () => {
    for (const { geometry } of [...buildings, ...land]) geometry.dispose()
    roads.dispose()
  }, [buildings, land, roads])
  const { min, max } = city.bounds
  const center = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 }
  const facility = city.metadata!.facility
  const boundary = city.metadata!.pilotBoundary
  return <group>
    <mesh position={toWorld(center, -0.017)}>
      <boxGeometry args={[(max.x - min.x) * WORLD_SCALE + 0.08, 0.3, (max.y - min.y) * WORLD_SCALE + 0.08]} />
      <meshStandardMaterial color="#25414b" roughness={1} />
    </mesh>
    {land.map(({ kind, geometry }) => <mesh key={kind} geometry={geometry} position-y={kind === 'water' ? .006 : .009}>
      <meshStandardMaterial color={AREA_COLORS[kind]} roughness={.92} />
    </mesh>)}
    {layers.roads && <mesh geometry={roads}><meshStandardMaterial color="#152833" roughness={.96} /></mesh>}
    {layers.buildings && buildings.map(({ key, geometry, color }) => <mesh key={key} geometry={geometry} position-y={.018}>
      <meshStandardMaterial color={color} roughness={.91} />
    </mesh>)}
    <Line points={[...boundary, boundary[0]].map((point) => toWorld(point, .0024))} color="#7cb8aa" lineWidth={1.25} dashed dashSize={.15} gapSize={.1} />
    {city.areas?.filter((area) => (area.kind === 'public-litter' && layers.serviceAreas)
      || (area.kind === 'residential-curbside' && layers.residential)).flatMap((area) => area.polygons.map(([outline], index) =>
      <Line key={area.kind + area.id + index} points={[...outline, outline[0]].map((point) => toWorld(point, .0022))}
        color={AREA_COLORS[area.kind]} lineWidth={1.1} dashed dashSize={.1} gapSize={.08} />))}
    <Html position={toWorld(city.districts[0].center, .042)} center className="ww-three-label" zIndexRange={[6, 3]}
      style={{ pointerEvents: 'none' }}><span>{city.metadata!.regionName}</span></Html>
    <Html position={toWorld(facility.position, .052)} center className="ww-three-label" zIndexRange={[7, 4]}
      style={{ pointerEvents: 'none' }}><span>{facility.name} · modeled depot</span></Html>
  </group>
})
