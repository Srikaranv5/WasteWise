import { useEffect, useRef } from 'react'
import { TRUCK_COLORS, TRUCK_IDS } from '../../domain/config'
import { fillColor, fillFraction } from '../../domain/geometry'
import type { City, Point, SimulationSnapshot, TruckRoute } from '../../domain/model'
import { roadPoints, routePoints } from '../city2d/mapPresentation'

interface PreviewProps {
  city: City
  snapshot: SimulationSnapshot
  routes?: readonly TruckRoute[]
  selectedBinId?: string | null
  flat?: boolean
}

export default function CityPreview({ city, snapshot, routes, selectedBinId, flat = false }: PreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const context = element.getContext('2d')
    if (!context) return
    const frame = context

    function draw() {
      if (!element) return
      const { width, height } = element.getBoundingClientRect()
      if (width === 0 || height === 0) return
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      element.width = Math.round(width * ratio)
      element.height = Math.round(height * ratio)
      frame.setTransform(ratio, 0, 0, ratio, 0, 0)
      frame.fillStyle = '#0b151e'
      frame.fillRect(0, 0, width, height)

      frame.strokeStyle = '#15232e'
      frame.lineWidth = 1
      frame.beginPath()
      for (let x = 0; x < width; x += 24) {
        frame.moveTo(x, 0)
        frame.lineTo(x, height)
      }
      for (let y = 0; y < height; y += 24) {
        frame.moveTo(0, y)
        frame.lineTo(width, y)
      }
      frame.stroke()

      const { min, max } = city.bounds
      const center = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 }
      const spanX = Math.max(0.1, max.x - min.x)
      const spanY = Math.max(0.1, max.y - min.y)
      const scale = flat
        ? Math.min(width * 0.82 / spanX, height * 0.8 / spanY)
        : Math.min(width * 0.9 / (spanX + spanY), height * 0.84 / ((spanX + spanY) * .42))
      const project = (point: Point, elevation = 0): [number, number] => flat
        ? [width / 2 + (point.x - center.x) * scale, height / 2 - (point.y - center.y) * scale]
        : [
            width / 2 + (point.x - center.x + point.y - center.y) * scale,
            height * .53 + ((point.x - center.x - point.y + center.y) * .42 - elevation * 1.4) * scale,
          ]
      const polygon = (points: readonly [number, number][], fill: string, stroke?: string) => {
        if (points.length === 0) return
        frame.beginPath()
        frame.moveTo(...points[0])
        for (const point of points.slice(1)) frame.lineTo(...point)
        frame.closePath()
        frame.fillStyle = fill
        frame.fill()
        if (stroke) {
          frame.strokeStyle = stroke
          frame.lineWidth = 1
          frame.stroke()
        }
      }
      const line = (points: readonly Point[], stroke: string, lineWidth: number) => {
        if (points.length === 0) return
        frame.beginPath()
        frame.moveTo(...project(points[0]))
        for (const point of points.slice(1)) frame.lineTo(...project(point))
        frame.lineWidth = lineWidth
        frame.strokeStyle = stroke
        frame.stroke()
      }
      const circle = (point: Point, radius: number, fill: string, stroke?: string) => {
        frame.beginPath()
        frame.arc(...project(point), radius, 0, Math.PI * 2)
        frame.fillStyle = fill
        frame.fill()
        if (stroke) {
          frame.lineWidth = 1
          frame.strokeStyle = stroke
          frame.stroke()
        }
      }

      const boundary = [
        { x: min.x, y: min.y }, { x: max.x, y: min.y },
        { x: max.x, y: max.y }, { x: min.x, y: max.y },
      ].map((point) => project(point))
      if (!flat) {
        polygon(boundary.map(([x, y]) => [x, y + 9]), '#0b212a', '#24404e')
        polygon([boundary[0], boundary[1], [boundary[1][0], boundary[1][1] + 9], [boundary[0][0], boundary[0][1] + 9]], '#152b38')
        polygon([boundary[1], boundary[2], [boundary[2][0], boundary[2][1] + 9], [boundary[1][0], boundary[1][1] + 9]], '#1a3340')
      }
      polygon(boundary, '#18303b', '#37515c')

      for (const district of city.districts) {
        frame.save()
        frame.globalAlpha = .23
        polygon(district.boundary.map((point) => project(point)), district.color, district.color)
        frame.restore()
      }

      for (const area of city.areas ?? []) {
        if (area.kind !== 'water' && area.kind !== 'park') continue
        for (const [exterior] of area.polygons) polygon(exterior.map((point) => project(point)),
          area.kind === 'water' ? '#28465d' : '#294e40')
      }
      const nodes = new Map(city.nodes.map((node) => [node.id, node]))
      frame.lineCap = 'round'
      frame.lineJoin = 'round'
      for (const edge of city.edges) {
        const geometry = roadPoints(edge, nodes)
        line(geometry, '#12202b', city.metadata ? 2 : flat ? 4 : 5)
        line(geometry, '#3b5260', 1)
      }

      for (const tree of city.trees) circle(tree, flat ? 1.2 : 2.3, '#35645d')
      const buildings = [...city.buildings].sort((first, second) => (
        project(first.position)[1] - project(second.position)[1]
      ))
      for (const building of buildings) {
        const { x, y } = building.position
        const xRadius = building.widthKm / 2
        const yRadius = building.depthKm / 2
        const corners = building.footprint?.[0] ?? [
          { x: x - xRadius, y: y - yRadius },
          { x: x + xRadius, y: y - yRadius },
          { x: x + xRadius, y: y + yRadius },
          { x: x - xRadius, y: y + yRadius },
        ]
        const base = corners.map((point) => project(point))
        const roof = corners.map((point) => project(point, building.heightKm))
        if (!flat) {
          for (let index = 0; index < (building.footprint ? corners.length : 2); index += 1) {
            const next = (index + 1) % corners.length
            polygon([roof[index], roof[next], base[next], base[index]], index % 2 ? '#213644' : '#2f4857')
          }
        }
        polygon(roof, flat ? '#36515c' : '#526d7a', '#213948')
      }

      for (const route of routes ?? []) {
        const color = TRUCK_COLORS[TRUCK_IDS.findIndex((id) => id === route.truckId)] ?? '#34d399'
        const points = routePoints(city, route.pathNodeIds, nodes)
        line(points, '#0b171e', 7)
        line(points, color, 3.3)
      }

      const routeBinIds = new Set((routes ?? []).flatMap((route) => route.stops.map((stop) => stop.binId)))
      for (const bin of city.bins) {
        const fill = fillFraction(snapshot.bins[bin.id]?.fillL ?? 0, bin.capacityL)
        const isSelected = bin.id === selectedBinId
        const isRouteStop = routeBinIds.has(bin.id)
        const radius = isSelected ? 6 : isRouteStop ? 4 : fill >= .9 ? 3.7 : 2.1
        circle(bin.position, radius, fillColor(fill), isSelected ? '#fff' : '#10212a')
        if (isSelected) circle(bin.position, radius + 3, '#ffffff00', '#f1f5f9')
      }

      const depot = city.metadata?.facility.position ?? nodes.get(city.depotNodeId)?.position
      if (depot) {
        const [x, y] = project(depot)
        polygon([[x, y - 7], [x + 7, y], [x, y + 7], [x - 7, y]], '#defff5', '#234438')
        polygon([[x, y - 3.5], [x + 3.5, y], [x, y + 3.5], [x - 3.5, y]], '#23775f')
      }
    }

    draw()
    const resize = new ResizeObserver(draw)
    resize.observe(element)
    return () => resize.disconnect()
  }, [city, flat, routes, selectedBinId, snapshot])

  return <canvas
    ref={canvas}
    className="analytics-city-canvas"
    role="img"
    aria-label={flat ? 'City roads and selected collection routes' : `${city.name} isometric overview with ${city.metadata ? 'documented receptacles and modeled depot' : 'smart bins and depot'}`}
  />
}
