import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Sphere,
  SphereGeometry,
  Vector3,
} from 'three'
import type { GeographicCity } from '../../../domain/model'
import { toWorld } from '../../../domain/geometry'
import { PAINT, carModel, lampModel } from '../models'
import { createNetwork, green, seedTraffic, stepTraffic } from './trafficSimulation'

export default function TrafficSystem({
  city,
  count,
  running,
  resetKey,
}: {
  city: GeographicCity
  count: number
  running: boolean
  resetKey: object
}) {
  const network = useMemo(() => createNetwork(city), [city])
  const fleet = useMemo(() => ({ cars: seedTraffic(network, 200), seconds: 0, resetKey }), [network, resetKey])
  const batch = useMemo(() => {
    const group = new Group(),
      object = new Object3D()
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.18 })
    const bounds = new Sphere(
      new Vector3(...toWorld(city.districts[0].center)),
      Math.hypot(city.bounds.max.x - city.bounds.min.x, city.bounds.max.y - city.bounds.min.y) * 10,
    )
    const models = Array.from({ length: 36 }, (_, i) => {
      const mesh = new InstancedMesh(carModel(i % 3, PAINT[Math.floor(i / 3) % 6], i >= 18), material, 200)
      mesh.count = 0
      mesh.castShadow = i >= 18
      mesh.boundingSphere = bounds
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      group.add(mesh)
      return mesh
    })
    const heads = city.edges.flatMap((edge) => {
      const line = edge.geometry
      if (!line || line.length < 2) return []
      return [
        { id: edge.to, a: line.at(-2)!, b: line.at(-1)! },
        ...(!edge.directed ? [{ id: edge.from, a: line[1], b: line[0] }] : []),
      ].flatMap(({ id, a, b }) => {
        const signal = network.signals.get(id)
        if (!signal) return []
        const angle = Math.atan2(b.y - a.y, b.x - a.x)
        const dx = Math.cos(angle),
          dy = Math.sin(angle)
        const side =
          edge.roadClass === 'Major Arterial' ? 0.0105 : edge.roadClass === 'Minor Arterial' ? 0.0085 : 0.006
        return [
          { signal, angle, position: toWorld({ x: b.x - dx * 0.01 + dy * side, y: b.y - dy * 0.01 - dx * side }) },
        ]
      })
    })
    const poles = new InstancedMesh(lampModel(true), material, heads.length)
    const lensGeometry = new SphereGeometry(0.0013, 8, 6)
    const lensMat = new MeshBasicMaterial()
    const lights = new InstancedMesh(lensGeometry, lensMat, heads.length * 2)
    heads.forEach(({ position, angle }, i) => {
      object.position.set(...position)
      object.rotation.y = angle
      object.updateMatrix()
      poles.setMatrixAt(i, object.matrix)
      for (let j = 0; j < 2; j++) {
        object.position.set(
          position[0] - 0.0026 * Math.cos(angle),
          0.037 - j * 0.004,
          position[2] + 0.0026 * Math.sin(angle),
        )
        object.updateMatrix()
        lights.setMatrixAt(i * 2 + j, object.matrix)
      }
    })
    group.add(poles, lights)
    return {
      group,
      models,
      heads,
      lights,
      object,
      colors: ['#4cff93', '#ff4d34', '#312e29'].map((v) => new Color(v)),
      dispose() {
        for (const m of [...models, poles, lights]) {
          m.geometry.dispose()
          m.dispose()
        }
        material.dispose()
        lensMat.dispose()
      },
    }
  }, [city, network])
  useEffect(() => () => batch.dispose(), [batch])
  useFrame(({ camera }, delta) => {
    if (running) {
      const dt = Math.min(0.08, delta)
      fleet.seconds += dt
      stepTraffic(fleet.cars, count, network.signals, fleet.seconds, dt)
    }
    for (const model of batch.models) model.count = 0
    for (let i = 0; i < Math.min(count, fleet.cars.length); i++) {
      const v = fleet.cars[i],
        obj = batch.object
      obj.position.set(v.x * 10, 0.001, -v.y * 10)
      const detail = obj.position.distanceToSquared(camera.position) < 8
      const mesh = batch.models[(detail ? 18 : 0) + (Math.floor(v.id / 3) % 6) * 3 + v.kind]
      obj.rotation.y = v.heading
      obj.updateMatrix()
      mesh.setMatrixAt(mesh.count++, obj.matrix)
    }
    for (const model of batch.models) if (model.count) model.instanceMatrix.needsUpdate = true
    batch.heads.forEach(({ signal, angle }, i) => {
      const go = green(signal, angle, fleet.seconds)
      batch.lights.setColorAt(i * 2, batch.colors[go ? 2 : 1])
      batch.lights.setColorAt(i * 2 + 1, batch.colors[go ? 0 : 2])
    })
    if (batch.lights.instanceColor) batch.lights.instanceColor.needsUpdate = true
  })
  return <primitive object={batch.group} />
}
