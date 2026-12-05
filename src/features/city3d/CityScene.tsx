import { Html, Line, OrbitControls, useCursor } from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type CSSProperties } from 'react'
import { InstancedMesh, Color, Object3D, OrthographicCamera, Vector3, Group, Mesh } from 'three'
import { toWorld, WORLD_SCALE } from '../../domain/geometry'
import type { City, Point } from '../../domain/model'
import { truckPosition, type BinMarker, type MapSceneProps, type TruckMarker } from '../city2d/mapPresentation'
import GeographicGround from './GeographicGround'

type XYZ = [number, number, number]
function cityCenter(city: City): Point {
  return { x: (city.bounds.min.x + city.bounds.max.x) / 2, y: (city.bounds.min.y + city.bounds.max.y) / 2 }
}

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

// Trucks are drawn larger than life so they stay readable at the pilot area's overview zoom.
const TRUCK_SCALE = 0.26
const TRUCK_CHIP_HEIGHT = 0.28

function TruckMesh({ truck, nodes, readClock, onSelectTruck }: {
  truck: TruckMarker
  nodes: MapSceneProps['nodes']
  readClock: MapSceneProps['readClock']
  onSelectTruck: MapSceneProps['onSelectTruck']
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
        <circleGeometry args={[truck.selected ? .21 : .16, 28]} />
        <meshBasicMaterial color={truck.color} transparent opacity={truck.selected ? 0.42 : 0.28} depthWrite={false} />
      </mesh>
      <group scale={TRUCK_SCALE}>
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
      <Html position={[0, TRUCK_CHIP_HEIGHT, 0]} center zIndexRange={[9, 7]} className="ww-three-truck-anchor"
        style={{ pointerEvents: 'none' }}>
        <span ref={chip} className={'ww-three-truck' + (truck.selected ? ' is-selected' : '')}
          style={{ '--truck': truck.color } as CSSProperties} data-truck={truck.id}>
          <i aria-hidden="true" />{(truck.selected || hover) && <b>{truck.id}</b>}
        </span>
      </Html>
    </group>
  )
}

function VehicleLayer({ routes, trucks, nodes, readClock, onSelectTruck }: Pick<
  MapSceneProps, 'routes' | 'trucks' | 'nodes' | 'readClock' | 'onSelectTruck'
>) {
  return (
    <group>
      {routes.filter((route) => route.points.length > 1).map((route) => (
        <Line key={route.truckId + route.kind} points={route.points.map((point) => toWorld(point, .0025))}
          color={route.color} lineWidth={route.emphasized ? 3 : 1.3}
          transparent opacity={route.emphasized ? 0.91 : 0.32} raycast={() => undefined} />
      ))}
      {trucks.map((truck) => (
        <TruckMesh key={truck.id} truck={truck} nodes={nodes} readClock={readClock} onSelectTruck={onSelectTruck} />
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
        <GeographicGround city={scene.city} nodes={scene.nodes} layers={scene.layers} />
        <BinPins {...scene} reducedMotion={scene.reducedMotion || scene.lowQuality} />
        <VehicleLayer {...scene} />
        <CameraRig frame={frame} resetCount={scene.resetCount} reducedMotion={scene.reducedMotion} />
        <ContextMonitor onContextLost={scene.onContextLost} />
      </Canvas>
      <div className="ww-city-orbit-help">Drag to orbit · Scroll to zoom · Right-drag to pan</div>
    </div>
  )
}
