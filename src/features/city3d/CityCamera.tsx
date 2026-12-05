import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, type ComponentRef } from 'react'
import { Vector3 } from 'three'
import { toWorld } from '../../domain/geometry'
import { truckPosition, type MapSceneProps } from '../city2d/mapPresentation'
import type { CameraMode } from './graphics'

export default function CityCamera({
  scene,
  mode,
  onExplore,
}: {
  scene: MapSceneProps
  mode: CameraMode
  onExplore: () => void
}) {
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null)
  const { camera, size, invalidate } = useThree()
  const aim = useMemo(() => new Vector3(), []),
    eye = useMemo(() => new Vector3(), [])
  const transition = useRef(false),
    started = useRef(false)
  const previous = useRef<{ aim: Vector3; eye: Vector3 } | null>(null)
  const lastMode = useRef<CameraMode>('overview')
  const { city, resetCount, topDown, selectedBinId, reducedMotion } = scene
  const truck = scene.trucks.find((t) => t.selected) ?? scene.trucks[0]
  const bin = city.bins.find((b) => b.id === selectedBinId) ?? city.bins[0]
  const focus = useMemo(() => new Vector3(...toWorld(city.districts[0].center)), [city])
  useLayoutEffect(() => {
    if (!ref.current) return
    const old = lastMode.current
    if (['overview', 'free'].includes(old) && ['street', 'bin', 'follow'].includes(mode)) {
      previous.current = { eye: camera.position.clone(), aim: ref.current.target.clone() }
    }
    lastMode.current = mode
    if (mode === 'free') {
      if (!previous.current) return
      eye.copy(previous.current.eye)
      aim.copy(previous.current.aim)
      previous.current = null
    } else if (mode === 'street' || mode === 'bin') {
      const access = bin.metadata?.roadAccessPosition ?? bin.position
      aim.set(...toWorld(bin.position, 0.00074))
      const direction = new Vector3(access.x - bin.position.x, 0, bin.position.y - access.y)
      if (direction.lengthSq() < 1e-10) direction.set(1, 0, 0)
      direction.normalize()
      eye.copy(aim).addScaledVector(direction, 0.034)
      eye.x += direction.z * 0.014
      eye.z -= direction.x * 0.014
      eye.y = 0.02
      if (mode === 'street') {
        const road = city.edges.find((edge) => edge.from === bin.nodeId || edge.to === bin.nodeId)
        const line = road?.geometry
        if (line && line.length > 1) {
          const i = road?.to === bin.nodeId ? line.length - 2 : 0
          const tangent = new Vector3(line[i + 1].x - line[i].x, 0, line[i].y - line[i + 1].y).normalize()
          eye
            .set(...toWorld(bin.position, 0.0023))
            .addScaledVector(tangent, -0.085)
            .addScaledVector(direction, 0.012)
          aim.set(...toWorld(access, 0.0015)).addScaledVector(tangent, 0.195)
        }
      }
    } else if (mode === 'overview') {
      const bounds = city.metadata.pilotBoundary
      const xs = bounds.map((p) => p.x),
        ys = bounds.map((p) => p.y)
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 10
      aim.copy(focus)
      eye
        .copy(aim)
        .add(
          new Vector3(topDown ? 0 : 0.49, topDown ? 1.30 : 0.78, topDown ? 0.001 : 0.74).multiplyScalar(
            span * Math.max(1, size.height / size.width) * (topDown ? 1 : .93),
          ),
        )
    }
    if (!started.current || reducedMotion) {
      if (mode !== 'follow') {
        camera.position.copy(eye)
        ref.current.target.copy(aim)
        ref.current.update()
      }
      transition.current = false
    } else transition.current = true
    started.current = true
    invalidate()
  }, [
    mode,
    bin,
    focus,
    camera,
    city,
    topDown,
    resetCount,
    size.width,
    size.height,
    aim,
    eye,
    invalidate,
    reducedMotion,
  ])
  useFrame((_, delta) => {
    const ctrl = ref.current
    if (!ctrl) return
    if (mode === 'follow' && truck) {
      const p = truckPosition(truck, scene.readClock(), scene.nodes)
      aim.set(...toWorld(p, 0.0018))
      eye.copy(aim)
      eye.x -= Math.cos(p.bearing) * 0.155
      eye.z += Math.sin(p.bearing) * 0.155
      eye.y += 0.085
      transition.current = true
    }
    if (transition.current) {
      const t = reducedMotion ? 1 : 1 - Math.exp(-Math.min(0.08, delta) * 9)
      camera.position.lerp(eye, t)
      ctrl.target.lerp(aim, t)
      if (camera.position.distanceToSquared(eye) + ctrl.target.distanceToSquared(aim) < 0.00000001) {
        camera.position.copy(eye)
        ctrl.target.copy(aim)
        transition.current = false
      }
      ctrl.update()
      if (transition.current) invalidate()
    }
    const x = Math.max(city.bounds.min.x * 10, Math.min(city.bounds.max.x * 10, ctrl.target.x))
    const z = Math.max(-city.bounds.max.y * 10, Math.min(-city.bounds.min.y * 10, ctrl.target.z))
    camera.position.x += x - ctrl.target.x
    camera.position.z += z - ctrl.target.z
    ctrl.target.x = x
    ctrl.target.z = z
    // Keep enough depth precision to separate asphalt, curb and markings at overview distance.
    const near = Math.max(0.001, Math.min(0.6, camera.position.distanceTo(ctrl.target) * 0.015))
    if (Math.abs(camera.near - near) > near * 0.03) {
      camera.near = near
      camera.updateProjectionMatrix()
    }
  })
  return (
    <OrbitControls
      ref={ref}
      makeDefault
      enableDamping={!reducedMotion}
      dampingFactor={0.15}
      keyEvents
      minDistance={0.019}
      maxDistance={85}
      minPolarAngle={0.009}
      maxPolarAngle={Math.PI * 0.494}
      onStart={() => {
        transition.current = false
        previous.current = null
        if (mode !== 'free') onExplore()
      }}
    />
  )
}
