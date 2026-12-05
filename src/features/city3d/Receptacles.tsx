import { Html, useCursor } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Sphere,
  Vector3,
} from 'three'
import type { BinMarker, MapSceneProps } from '../city2d/mapPresentation'
import { toWorld, fillColor } from '../../domain/geometry'
import { binModel } from './models'

export default function Receptacles({
  markers,
  selectedBinId,
  onSelectBin,
  status,
  readClock,
  fillAt,
  useFillColor,
}: Pick<MapSceneProps, 'markers' | 'selectedBinId' | 'onSelectBin' | 'readClock'> & {
  status: boolean
  fillAt: MapSceneProps['living']['fillAt']
  useFillColor: boolean
}) {
  const liveLabel = useRef<HTMLSpanElement>(null)
  const [hover, setHover] = useState<string | null>(null)
  useCursor(!!hover)
  const selected = markers.find((m) => m.spec.id === selectedBinId)
  const [nearId, setNearId] = useState<string | null>(null)
  const label = markers.find((m) => m.spec.id === hover) ?? selected ?? markers.find((m) => m.spec.id === nearId)
  const capacity = markers.length
  const points = useMemo(() => markers.map((m) => new Vector3(...toWorld(m.spec.position, 0.0001))), [markers])
  const meshes = useMemo(() => {
    const metal = new MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.3 })
    const ink = new MeshBasicMaterial()
    const geometries = [
      binModel(false),
      binModel(true),
      new CylinderGeometry(1, 1, 0.5, 16),
      new BoxGeometry(1, 1, 1),
    ]
    const batches = geometries.map((geo, i) => new InstancedMesh(geo, i >= 2 ? ink : metal, capacity))
    const ids: BinMarker[][] = [[], [], [], []]
    const object = new Object3D()
    const tint = new Color()
    const sphere = new Sphere(new Vector3(), Infinity)
    for (const mesh of batches) {
      mesh.boundingSphere = sphere
      mesh.count = 0
    }
    return {
      batches,
      ids,
      object,
      tint,
      levels: new Map<string, number>(),
      dispose() {
        for (const mesh of batches) {
          mesh.geometry.dispose()
          mesh.dispose()
        }
        metal.dispose()
        ink.dispose()
      },
    }
  }, [capacity])
  useEffect(() => () => meshes.dispose(), [meshes])
  useFrame(({ camera }, delta) => {
    const { batches, ids, object, tint } = meshes
    for (let i = 0; i < 4; i++) {
      batches[i].count = 0
      ids[i].length = 0
    }
    let nearest: string | null = null,
      range = 0.105
    const minute = readClock()
    if (label && liveLabel.current) {
      const percent = Math.round((100 * fillAt(label.spec.id, minute)) / label.spec.capacityL)
      const value = percent + '%' + (percent >= 100 ? ' · At capacity' : '')
      if (liveLabel.current.textContent !== value) liveLabel.current.textContent = value
    }
    markers.forEach((m, i) => {
      const fraction = Math.min(1, fillAt(m.spec.id, minute) / m.spec.capacityL)
      const p = points[i],
        distance = camera.position.distanceTo(p)
      if (distance < range) {
        range = distance
        nearest = m.spec.id
      }
      const kind =
        distance > 1.8 ? 2 : Number(m.spec.category === 'recycling' || Number(m.spec.id.slice(-2)) % 3 === 0)
      if (kind === 2 && !status && m.spec.id !== selectedBinId) return
      const mesh = batches[kind]
      object.position.copy(p)
      const access = m.spec.metadata?.roadAccessPosition
      object.rotation.y = access ? Math.atan2(access.x - m.spec.position.x, m.spec.position.y - access.y) : 0
      object.scale.setScalar(kind === 2 ? Math.min(0.1, Math.max(0.018, distance * 0.00165)) : 1)
      if (kind === 2) {
        object.position.y = 0.045
        mesh.setColorAt(
          mesh.count,
          tint.set(m.spec.id === hover ? '#fffbd4' : useFillColor ? fillColor(fraction) : m.color),
        )
      } else {
        mesh.setColorAt(mesh.count, tint.set(m.spec.id === hover ? '#fff4bc' : '#ffffff'))
      }
      object.updateMatrix()
      ids[kind].push(m)
      mesh.setMatrixAt(mesh.count++, object.matrix)
      if (kind !== 2 && status) {
        const level = meshes.levels.get(m.spec.id) ?? fraction
        const fill = level + (fraction - level) * (1 - Math.exp(-Math.min(0.1, delta) * 14))
        meshes.levels.set(m.spec.id, fill)
        const band = batches[3]
        object.position.y = 0.01215
        object.scale.set(0.009 * Math.max(0.03, fill), 0.00045, 0.0008)
        object.updateMatrix()
        ids[3].push(m)
        band.setMatrixAt(band.count, object.matrix)
        band.setColorAt(band.count++, tint.set(fillColor(fraction)))
      }
    })
    if (nearest !== nearId) setNearId(nearest)
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  })
  function hit(batch: number, e: ThreeEvent<MouseEvent | PointerEvent>) {
    return e.instanceId === undefined ? undefined : meshes.ids[batch][e.instanceId]
  }
  return (
    <group>
      {meshes.batches.map((mesh, i) => (
        <primitive
          key={mesh.uuid}
          object={mesh}
          onPointerMove={(e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation()
            setHover(hit(i, e)?.spec.id ?? null)
          }}
          onPointerOut={() => setHover(null)}
          onClick={(e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation()
            const bin = hit(i, e)
            if (bin) onSelectBin(bin.spec.id)
          }}
        />
      ))}
      {selected && (
        <mesh
          position={toWorld(selected.spec.position, 0.00023)}
          rotation-x={-Math.PI / 2}
          raycast={() => undefined}
        >
          <ringGeometry args={[0.008, 0.0095, 40]} />
          <meshBasicMaterial color="#fff9cb" />
        </mesh>
      )}
      {label && (
        <Html
          center
          position={toWorld(label.spec.position, 0.0017)}
          zIndexRange={[10, 8]}
          className="ww-three-label"
          style={{ pointerEvents: 'none' }}
        >
          <span className="ww-bin-tag">
            {label.spec.id} · {label.spec.category} ·{' '}
            <span ref={liveLabel}>{Math.round(label.fraction * 100)}%</span>
            <i
              style={{ width: Math.min(100, label.fraction * 100) + '%', background: fillColor(label.fraction) }}
            />
          </span>
        </Html>
      )}
    </group>
  )
}
