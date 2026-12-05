import { Html, Line, useCursor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Group, Mesh, PCFShadowMap } from 'three'
import { toWorld } from '../../domain/geometry'
import { truckPosition, type MapSceneProps, type TruckMarker } from '../city2d/mapPresentation'
import GeographicGround from './GeographicGround'
import CityCamera from './CityCamera'
import TrafficSystem from './traffic/TrafficSystem'
import Receptacles from './Receptacles'
import { truckModel } from './models'
import { Atmosphere, ContactAndBloom, FrameMeter } from './Atmosphere'
import { PRESETS } from './graphics'

function TruckMesh({ truck, scene }: { truck: TruckMarker; scene: MapSceneProps }) {
  const group = useRef<Group>(null),
    service = useRef<Mesh>(null),
    hatch = useRef<Mesh>(null)
  const chip = useRef<HTMLSpanElement>(null)
  const [hover, setHover] = useState(false)
  const model = useMemo(() => truckModel(truck.color), [truck.color])
  useEffect(() => () => model.dispose(), [model])
  useCursor(hover)
  useFrame(() => {
    if (!group.current) return
    const minute = scene.readClock(),
      pose = truckPosition(truck, minute, scene.nodes)
    group.current.position.set(...toWorld(pose, 0.00012))
    group.current.rotation.y = pose.bearing
    const stop = pose.service
      ? truck.timeline?.route.stops.find(
          (s) => minute >= s.arrivalMinute && minute < s.arrivalMinute + s.serviceMinutes,
        )
      : undefined
    if (service.current) {
      const bin = stop && scene.city.bins.find((b) => b.id === stop.binId)
      service.current.visible = !!bin
      if (bin) {
        service.current.position.set(...toWorld(bin.position, 0.00021))
        service.current.scale.setScalar(1 + 0.24 * Math.sin((minute - stop!.arrivalMinute) * Math.PI))
      }
    }
    if (hatch.current)
      hatch.current.rotation.z = stop?.serviceMinutes
        ? 0.48 * Math.sin((Math.PI * (minute - stop.arrivalMinute)) / stop.serviceMinutes)
        : 0
    chip.current?.classList.toggle('is-service', !!stop)
    if (chip.current) chip.current.title = stop ? truck.id + ' · servicing ' + stop.binId : truck.id
  })
  return (
    <>
      <group
        ref={group}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(true)
        }}
        onPointerOut={() => setHover(false)}
        onClick={(e) => {
          e.stopPropagation()
          scene.onSelectTruck(truck.selected ? null : truck.id)
        }}
      >
        <mesh geometry={model} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.55} metalness={0.25} />
        </mesh>
        <mesh ref={hatch} position={[-0.041, 0.021, 0]}>
          <boxGeometry args={[0.006, 0.011, 0.021]} />
          <meshStandardMaterial color="#788781" />
        </mesh>
        <Html
          position={[0, 0.043, 0]}
          center
          zIndexRange={[9, 7]}
          className="ww-three-truck-anchor"
          style={{ pointerEvents: 'none' }}
        >
          <span
            ref={chip}
            className={'ww-three-truck' + (truck.selected ? ' is-selected' : '')}
            style={{ '--truck': truck.color } as CSSProperties}
            data-truck={truck.id}
          >
            <i />
            {(hover || truck.selected) && <b>{truck.id}</b>}
          </span>
        </Html>
      </group>
      <mesh ref={service} visible={false} rotation-x={-Math.PI / 2} raycast={() => undefined}>
        <ringGeometry args={[0.01, 0.016, 32]} />
        <meshBasicMaterial color="#ffce68" />
      </mesh>
    </>
  )
}
function ContextMonitor({ lost }: { lost: () => void }) {
  const canvas = useThree((s) => s.gl.domElement)
  useEffect(() => {
    const onLost = (event: Event) => {
      event.preventDefault()
      lost()
    }
    canvas.addEventListener('webglcontextlost', onLost)
    return () => canvas.removeEventListener('webglcontextlost', onLost)
  }, [canvas, lost])
  return null
}
export default function CityScene(scene: MapSceneProps & { onContextLost: () => void }) {
  const { quality, count, trafficPlaying, resetKey, cameraMode, onExplore, report, status } = scene.living
  const night = useMemo(() => ({ value: 0 }), [])
  const overlays = useMemo(
    () =>
      scene.routes
        .filter((r) => r.points.length > 1)
        .map((route) => ({ ...route, vertices: route.points.map((p) => toWorld(p, 0.00042)) })),
    [scene.routes],
  )
  return (
    <div className="ww-city-three">
      <Canvas
        camera={{ fov: 43, near: 0.001, far: 160 }}
        dpr={Math.min(window.devicePixelRatio, PRESETS[quality].dpr)}
        shadows={{ enabled: quality !== 'Performance', type: PCFShadowMap }}
        frameloop={scene.animated || scene.living.stagePreview ? 'always' : 'demand'}
        gl={{ alpha: false, antialias: true, powerPreference: 'high-performance' }}
        aria-label="3D city canvas"
      >
        <color attach="background" args={['#abc0cb']} />
        <Atmosphere
          center={scene.city.districts[0].center}
          readClock={scene.living.stagePreview ? () => 570 : scene.readClock}
          night={night}
          quality={quality}
        />
        <GeographicGround
          city={scene.city}
          layers={scene.layers}
          night={night}
          detail={quality !== 'Performance'}
        />
        <TrafficSystem
          city={scene.city}
          count={count}
          running={trafficPlaying && (scene.animated || scene.living.stagePreview)}
          resetKey={resetKey}
        />
        <Receptacles
          markers={scene.markers}
          selectedBinId={scene.selectedBinId}
          onSelectBin={scene.onSelectBin}
          readClock={scene.readClock}
          fillAt={scene.living.fillAt}
          useFillColor={!scene.layers.forecast && !scene.layers.frequency}
          status={status}
        />
        {overlays.map((route) => (
          <Line
            key={route.truckId + route.kind}
            points={route.vertices}
            color={route.color}
            lineWidth={route.emphasized ? 2.6 : 1.2}
            transparent
            opacity={route.emphasized ? 0.88 : 0.3}
            raycast={() => undefined}
          />
        ))}
        {scene.trucks.map((truck) => (
          <TruckMesh key={truck.id} truck={truck} scene={scene} />
        ))}
        <CityCamera scene={scene} mode={cameraMode} onExplore={onExplore} />
        <FrameMeter active={scene.animated || scene.living.stagePreview} onReport={report} />
        {quality === 'Ultra' && <ContactAndBloom />}
        <ContextMonitor lost={scene.onContextLost} />
      </Canvas>
      <div className="ww-city-orbit-help">Drag to orbit · Scroll to zoom · Right-drag to pan</div>
    </div>
  )
}
