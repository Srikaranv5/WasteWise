import { Html, Line, OrbitControls, useCursor } from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type CSSProperties } from 'react'
import { InstancedMesh, Color, Object3D, Shape, OrthographicCamera, Vector3, Group, Mesh } from 'three'
import { toWorld, WORLD_SCALE } from '../../domain/geometry'
import type { City, Point } from '../../domain/model'
import { truckPosition, type BinMarker, type MapSceneProps, type TruckMarker } from '../city2d/mapPresentation'
import GeographicGround from './GeographicGround'

type XYZ = [number, number, number]
interface Instance {
  readonly position: XYZ
  readonly size: XYZ
  readonly color: string
  readonly rotation?: number
}
type ShapeKind = 'box' | 'sphere' | 'trunk' | 'crown'

function Batch({ instances, shape = 'box' }: { instances: readonly Instance[]; shape?: ShapeKind }) {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    if (!mesh.current) return
    const object = new Object3D()
    const color = new Color()
    instances.forEach((entry, index) => {
      object.position.set(...entry.position)
      object.scale.set(...entry.size)
      object.rotation.set(0, entry.rotation ?? 0, 0)
      object.updateMatrix()
      mesh.current?.setMatrixAt(index, object.matrix)
      mesh.current?.setColorAt(index, color.set(entry.color))
    })
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
    mesh.current.computeBoundingSphere()
  }, [instances])

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, instances.length]}>
      {shape === 'box' && <boxGeometry />}
      {shape === 'sphere' && <icosahedronGeometry args={[0.5, 0]} />}
      {shape === 'trunk' && <cylinderGeometry args={[0.35, 0.48, 1, 5]} />}
      {shape === 'crown' && <coneGeometry args={[0.5, 1, 6]} />}
      <meshStandardMaterial roughness={0.93} />
    </instancedMesh>
  )
}

function planarShape(boundary: readonly Point[]): Shape {
  const shape = new Shape()
  boundary.forEach((point, index) => {
    const [x, , z] = toWorld(point)
    if (index === 0) shape.moveTo(x, -z)
    else shape.lineTo(x, -z)
  })
  shape.closePath()
  return shape
}

const BUILDING_COLORS = {
  residential: ['#577773', '#74908c', '#698890'],
  commercial: ['#4e7585', '#647b8b', '#547087'],
  downtown: ['#678a99', '#688ab0', '#829dab'],
  industrial: ['#6d7a79', '#5e727c', '#657b83'],
  recreational: ['#648e7e', '#789482', '#628375'],
}

function cityCenter(city: City): Point {
  return { x: (city.bounds.min.x + city.bounds.max.x) / 2, y: (city.bounds.min.y + city.bounds.max.y) / 2 }
}

const Ground = memo(function Ground({ city, nodes }: Pick<MapSceneProps, 'city' | 'nodes'>) {
  const { min, max } = city.bounds
  const width = (max.x - min.x) * WORLD_SCALE
  const depth = (max.y - min.y) * WORLD_SCALE
  const districts = useMemo(() => city.districts.map((district) => ({
    district,
    shape: planarShape(district.boundary),
    color: new Color(district.color).lerp(new Color('#18343b'), 0.76),
    border: new Color(district.color).lerp(new Color('#193941'), 0.5),
  })), [city.districts])

  const roads = useMemo(() => {
    return city.edges.flatMap((edge) => {
      const from = nodes.get(edge.from)?.position
      const to = nodes.get(edge.to)?.position
      if (!from || !to) return []
      const length = Math.hypot(to.x - from.x, to.y - from.y) * WORLD_SCALE
      return [{
        position: toWorld({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, 0.007),
        size: [length + 0.39, 0.08, 0.44] as XYZ,
        rotation: Math.atan2(to.y - from.y, to.x - from.x),
        color: '#273f49',
      }]
    })
  }, [city.edges, nodes])
  const pavement = useMemo(() => roads.map((road) => ({
    ...road,
    position: [road.position[0], road.position[1] + 0.035, road.position[2]] as XYZ,
    size: [road.size[0] - 0.04, 0.04, 0.36] as XYZ,
    color: '#192e3d',
  })), [roads])
  const markings = useMemo(() => city.edges.flatMap((edge) => {
    const from = nodes.get(edge.from)?.position
    const to = nodes.get(edge.to)?.position
    if (!from || !to) return []
    const length = Math.hypot(to.x - from.x, to.y - from.y) * WORLD_SCALE
    const count = Math.max(1, Math.floor(length / 0.72))
    return Array.from({ length: count }, (_, index) => {
      const progress = (index + 1) / (count + 1)
      return {
        position: toWorld({ x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress }, 0.014),
        size: [0.23, 0.012, 0.019] as XYZ,
        color: '#526875',
        rotation: Math.atan2(to.y - from.y, to.x - from.x),
      }
    })
  }), [city.edges, nodes])

  const buildings = useMemo(() => city.buildings.map((building, index) => ({
    position: toWorld(building.position, building.heightKm / 2 + 0.002),
    size: [building.widthKm * WORLD_SCALE, building.heightKm * WORLD_SCALE, building.depthKm * WORLD_SCALE] as XYZ,
    color: BUILDING_COLORS[building.districtId][index % 3],
  })), [city.buildings])
  const roofTrim = useMemo(() => buildings.flatMap((building, index) => {
    if (index % 5 === 0) return []
    const [x, y, z] = building.position
    const [width, height, depth] = building.size
    return [{
      position: [x, y + height / 2 + 0.03, z] as XYZ,
      size: [width * 0.87, 0.06, depth * 0.87] as XYZ,
      color: new Color(building.color).lerp(new Color('#afc4bb'), 0.32).getStyle(),
    }]
  }), [buildings])

  const trees = useMemo(() => ({
    trunk: city.trees.map((position) => ({
      position: toWorld(position, 0.014), size: [0.085, 0.28, 0.085] as XYZ, color: '#536455',
    })),
    crown: city.trees.map((position, index) => ({
      position: toWorld(position, 0.034), size: [0.35, 0.48, 0.35] as XYZ,
      color: ['#3e886e', '#438371', '#4a9877'][index % 3],
    })),
  }), [city.trees])

  const depot = nodes.get(city.depotNodeId)?.position
  return (
    <group>
      <mesh position={toWorld(cityCenter(city), -0.023)}>
        <boxGeometry args={[width + 0.3, 0.4, depth + 0.3]} />
        <meshStandardMaterial color="#1d3945" roughness={1} />
      </mesh>
      {districts.filter(({ district }) => district.boundary.length >= 3).map(({ district, shape, color, border }) => (
        <group key={district.id}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position-y={0.003}>
            <shapeGeometry args={[shape]} />
            <meshStandardMaterial color={color} roughness={1} />
          </mesh>
          <Line points={[...district.boundary, district.boundary[0]].map((point) => toWorld(point, 0.002))}
            color={border} lineWidth={1} transparent opacity={0.9} />
          <Html position={toWorld(district.center, 0.132)} center className="ww-three-label" zIndexRange={[5, 2]}
            style={{ pointerEvents: 'none' }}><span>{district.name}</span></Html>
        </group>
      ))}
      {roads.length > 0 && <Batch instances={roads} />}
      {pavement.length > 0 && <Batch instances={pavement} />}
      {markings.length > 0 && <Batch instances={markings} />}
      {buildings.length > 0 && <Batch instances={buildings} />}
      {roofTrim.length > 0 && <Batch instances={roofTrim} />}
      {trees.trunk.length > 0 && <Batch instances={trees.trunk} shape="trunk" />}
      {trees.crown.length > 0 && <Batch instances={trees.crown} shape="crown" />}
      {depot && (
        <group position={toWorld(depot)}>
          <mesh position={[1.29, 0.035, 1.25]}>
            <boxGeometry args={[1.98, 0.06, 1.83]} />
            <meshStandardMaterial color="#38596c" />
          </mesh>
          <mesh position={[1.29, 0.30, 1.70]}>
            <boxGeometry args={[1.65, 0.52, 0.72]} />
            <meshStandardMaterial color="#578ba9" />
          </mesh>
          <Html position={[1.29, 0.65, 1.7]} center className="ww-three-label" style={{ pointerEvents: 'none' }} zIndexRange={[6, 4]}>
            <span>Depot</span>
          </Html>
        </group>
      )}
    </group>
  )
})

function BinPins({ markers, selectedBinId, onSelectBin, reducedMotion }: Pick<
  MapSceneProps, 'markers' | 'selectedBinId' | 'onSelectBin' | 'reducedMotion'
>) {
  const mesh = useRef<InstancedMesh>(null)
  const pulse = useRef<Mesh>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const lookup = useMemo(() => new Map(markers.map((marker) => [marker.spec.id, marker])), [markers])
  const selected = selectedBinId ? lookup.get(selectedBinId) : undefined
  const hover = hoverId ? lookup.get(hoverId) : undefined
  useCursor(Boolean(hover))

  useLayoutEffect(() => {
    if (!mesh.current) return
    const object = new Object3D()
    const tint = new Color()
    markers.forEach((marker, index) => {
      object.position.set(...toWorld(marker.spec.position, 0.035))
      const size = marker.spec.id === selectedBinId ? 0.235 : 0.158
      object.scale.set(size, size, size)
      object.updateMatrix()
      mesh.current?.setMatrixAt(index, object.matrix)
      mesh.current?.setColorAt(index, tint.set(marker.color))
    })
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
    mesh.current.computeBoundingSphere()
  }, [markers, selectedBinId])

  useFrame(({ clock }) => {
    if (!pulse.current) return
    const scale = reducedMotion ? 1 : 1 + Math.sin(clock.elapsedTime * 3) * 0.14
    pulse.current.scale.setScalar(scale)
  })

  const markerFromEvent = (event: ThreeEvent<PointerEvent | MouseEvent>): BinMarker | undefined => (
    event.instanceId === undefined ? undefined : markers[event.instanceId]
  )

  return (
    <group>
      {markers.length > 0 && (
        <instancedMesh ref={mesh} args={[undefined, undefined, markers.length]}
          onPointerMove={(event) => { event.stopPropagation(); setHoverId(markerFromEvent(event)?.spec.id ?? null) }}
          onPointerOut={() => setHoverId(null)}
          onClick={(event) => {
            event.stopPropagation()
            const marker = markerFromEvent(event)
            if (marker) onSelectBin(marker.spec.id)
          }}>
          <boxGeometry />
          <meshStandardMaterial roughness={0.6} />
        </instancedMesh>
      )}
      {selected && (
        <mesh ref={pulse} position={toWorld(selected.spec.position, 0.04)} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined}>
          <ringGeometry args={[0.21, 0.235, 24]} />
          <meshBasicMaterial color="#d6fff2" />
        </mesh>
      )}
      {(hover ?? selected) && <BinLabel marker={hover ?? selected} />}
    </group>
  )
}

function BinLabel({ marker }: { marker: BinMarker | undefined }) {
  if (!marker) return null
  return (
    <Html position={toWorld(marker.spec.position, 0.075)} center zIndexRange={[10, 8]} className="ww-three-label" style={{ pointerEvents: 'none' }}>
      <span>{marker.spec.id} · {Math.round(marker.fraction * 100)}%</span>
    </Html>
  )
}

const TRUCK_SCALE = 1.8
const TRUCK_CHIP_HEIGHT = 0.9

function TruckMesh({ truck, nodes, readClock, onSelectTruck, geographic }: {
  truck: TruckMarker
  nodes: MapSceneProps['nodes']
  readClock: MapSceneProps['readClock']
  onSelectTruck: MapSceneProps['onSelectTruck']
  geographic: boolean
}) {
  const group = useRef<Group>(null)
  const serviceMarker = useRef<Mesh>(null)
  const chip = useRef<HTMLSpanElement>(null)
  const [hover, setHover] = useState(false)
  useCursor(hover)
  useFrame(() => {
    if (!group.current) return
    const pose = truckPosition(truck, readClock(), nodes)
    group.current.position.set(...toWorld(pose, 0.019))
    group.current.rotation.y = pose.bearing
    if (serviceMarker.current) serviceMarker.current.visible = pose.service
    chip.current?.classList.toggle('is-service', pose.service)
  })
  return (
    <group ref={group} onPointerOver={(event) => { event.stopPropagation(); setHover(true) }}
      onPointerOut={() => setHover(false)} onClick={(event) => { event.stopPropagation(); onSelectTruck(truck.selected ? null : truck.id) }}>
      {/* The halo and screen-sized chip keep the truck readable at overview zoom and above buildings. */}
      <mesh position={[0, 0.012, 0]} rotation-x={-Math.PI / 2} raycast={() => undefined}>
        <circleGeometry args={[geographic ? (truck.selected ? .21 : .16) : (truck.selected ? .78 : .62), 28]} />
        <meshBasicMaterial color={truck.color} transparent opacity={truck.selected ? 0.42 : 0.28} depthWrite={false} />
      </mesh>
      <group scale={geographic ? 0.26 : TRUCK_SCALE}>
      <mesh position={[-0.12, 0.16, 0]}>
        <boxGeometry args={[0.36, 0.22, 0.22]} />
        <meshStandardMaterial color={truck.color} metalness={0.1} />
      </mesh>
      <mesh position={[0.16, 0.13, 0]}>
        <boxGeometry args={[0.20, 0.17, 0.22]} />
        <meshStandardMaterial color={truck.color} />
      </mesh>
      <mesh position={[0.262, 0.16, 0]}>
        <boxGeometry args={[0.014, 0.07, 0.17]} />
        <meshStandardMaterial color="#143543" roughness={0.38} />
      </mesh>
      {([-1, 1] as const).flatMap((side) => [-0.19, 0.17].map((offset) => (
        <mesh key={`${side}-${offset}`} position={[offset, 0.052, 0.112 * side]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.048, 0.048, 0.035, 10]} />
          <meshStandardMaterial color="#111d28" />
        </mesh>
      )))}
      <mesh ref={serviceMarker} position={[-0.02, 0.30, 0]}>
        <sphereGeometry args={[0.045, 10, 8]} />
        <meshBasicMaterial color="#ffda91" />
      </mesh>
      </group>
      <Html position={[0, geographic ? .28 : TRUCK_CHIP_HEIGHT, 0]} center zIndexRange={[9, 7]} className="ww-three-truck-anchor"
        style={{ pointerEvents: 'none' }}>
        <span ref={chip} className={'ww-three-truck' + (truck.selected ? ' is-selected' : '')}
          style={{ '--truck': truck.color } as CSSProperties} data-truck={truck.id}>
          <i aria-hidden="true" />{(truck.selected || hover) && <b>{truck.id}</b>}
        </span>
      </Html>
    </group>
  )
}

function VehicleLayer({ routes, trucks, nodes, readClock, onSelectTruck, city }: Pick<
  MapSceneProps, 'routes' | 'trucks' | 'nodes' | 'readClock' | 'onSelectTruck' | 'city'
>) {
  return (
    <group>
      {routes.filter((route) => route.points.length > 1).map((route) => (
        <Line key={route.truckId + route.kind} points={route.points.map((point) => toWorld(point, city.metadata ? .0025 : .019))}
          color={route.color} lineWidth={route.emphasized ? 3 : 1.3}
          transparent opacity={route.emphasized ? 0.91 : 0.32} raycast={() => undefined} />
      ))}
      {trucks.map((truck) => (
        <TruckMesh key={truck.id} truck={truck} nodes={nodes} readClock={readClock} onSelectTruck={onSelectTruck} geographic={!!city.metadata} />
      ))}
    </group>
  )
}

interface CameraFrame {
  readonly focus: XYZ
  readonly position: XYZ
  readonly span: number
}

function cameraFrame(city: City, topDown: boolean): CameraFrame {
  const focus = toWorld(cityCenter(city))
  const span = Math.max(city.bounds.max.x - city.bounds.min.x, city.bounds.max.y - city.bounds.min.y) * WORLD_SCALE
  return {
    focus,
    span,
    position: topDown ? [focus[0], span * 1.9, focus[2] + span * 0.08]
      : [focus[0] + span * 0.96, span * 1.27, focus[2] + span * 1.38],
  }
}

function CameraRig({ frame, resetCount, reducedMotion }: {
  frame: CameraFrame; resetCount: number; reducedMotion: boolean;
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const pending = useRef<{ readonly position: Vector3; readonly target: Vector3; readonly zoom: number; elapsed: number } | null>(null)
  const seenReset = useRef(-1)
  const camera = useThree((state) => state.camera)
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)
  const invalidate = useThree((state) => state.invalidate)
  const startZoom = Math.max(1, Math.min(width / 1.65, height / 1.11) / frame.span)
  const target = useMemo(() => new Vector3(...frame.focus), [frame])
  const position = useMemo(() => new Vector3(...frame.position), [frame])

  useLayoutEffect(() => {
    if (!(camera instanceof OrthographicCamera) || !controls.current) return
    if (seenReset.current >= 0 && seenReset.current !== resetCount && !reducedMotion) {
      pending.current = {
        position: camera.position.clone(), target: controls.current.target.clone(), zoom: camera.zoom, elapsed: 0,
      }
      invalidate()
    } else {
      camera.position.copy(position)
      controls.current.target.copy(target)
      camera.zoom = startZoom
      camera.updateProjectionMatrix()
      controls.current.update()
    }
    seenReset.current = resetCount
  }, [camera, invalidate, position, reducedMotion, resetCount, startZoom, target])

  useFrame((_, delta) => {
    if (!pending.current || !(camera instanceof OrthographicCamera) || !controls.current) return
    const motion = pending.current
    motion.elapsed += delta
    const progress = Math.min(1, motion.elapsed / 0.34)
    const t = 1 - (1 - progress) ** 3
    camera.position.lerpVectors(motion.position, position, t)
    controls.current.target.lerpVectors(motion.target, target, t)
    camera.zoom = motion.zoom + (startZoom - motion.zoom) * t
    camera.updateProjectionMatrix()
    controls.current.update()
    if (progress === 1) pending.current = null
    else invalidate()
  })

  return (
    <OrbitControls ref={controls} enableDamping={!reducedMotion} dampingFactor={0.16} enablePan
      minPolarAngle={0.035} maxPolarAngle={Math.PI * 0.485}
      minZoom={startZoom * 0.55} maxZoom={startZoom * 4.8} keyEvents
      onStart={() => { pending.current = null }} />
  )
}

function ContextMonitor({ onContextLost }: { onContextLost: () => void }) {
  const canvas = useThree((state) => state.gl.domElement)
  useEffect(() => {
    const onLost = (event: Event) => { event.preventDefault(); onContextLost() }
    canvas.addEventListener('webglcontextlost', onLost)
    return () => canvas.removeEventListener('webglcontextlost', onLost)
  }, [canvas, onContextLost])
  return null
}

export default function CityScene(scene: MapSceneProps & { readonly onContextLost: () => void }) {
  const frame = useMemo(() => cameraFrame(scene.city, scene.topDown), [scene.city, scene.topDown])
  const camera = useMemo(() => ({
    position: frame.position, near: 0.1, far: Math.max(100, frame.span * 6),
  }), [frame])
  const pulse = !scene.reducedMotion && !scene.lowQuality && scene.markers.some((marker) => marker.spec.id === scene.selectedBinId)
  return (
    <div className="ww-city-three">
      <Canvas orthographic camera={camera} dpr={scene.lowQuality ? 0.68 : [1, 1.45]} frameloop={scene.animated || pulse ? 'always' : 'demand'}
        gl={{ alpha: false, antialias: true, powerPreference: 'low-power' }} aria-label="3D city canvas">
        <color attach="background" args={['#0b1720']} />
        <ambientLight intensity={1.27} />
        <hemisphereLight args={['#bdd7ec', '#252e4a', 1.06]} />
        <directionalLight position={[20, 35, 15]} color="#f4ffff" intensity={1.18} />
        {scene.city.metadata ? <GeographicGround city={scene.city} nodes={scene.nodes} layers={scene.layers} />
          : <Ground city={scene.city} nodes={scene.nodes} />}
        <BinPins {...scene} reducedMotion={scene.reducedMotion || scene.lowQuality} />
        <VehicleLayer {...scene} />
        <CameraRig frame={frame} resetCount={scene.resetCount} reducedMotion={scene.reducedMotion} />
        <ContextMonitor onContextLost={scene.onContextLost} />
      </Canvas>
      <div className="ww-city-orbit-help">Drag to orbit · Scroll to zoom · Right-drag to pan</div>
    </div>
  )
}
