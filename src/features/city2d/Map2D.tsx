import { CRS, divIcon, latLngBounds, type Marker as LeafletMarker } from 'leaflet'
import { useEffect, useMemo, useRef } from 'react'
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Rectangle, Tooltip, useMap } from 'react-leaflet'
import { toLeaflet } from '../../domain/geometry'
import type { City } from '../../domain/model'
import { truckPosition, type BinMarker, type MapSceneProps } from './mapPresentation'
import 'leaflet/dist/leaflet.css'

function AutoFrame({ city, resetCount }: { city: City; resetCount: number }) {
  const map = useMap()
  useEffect(() => {
    const bounds = latLngBounds(toLeaflet(city.bounds.min), toLeaflet(city.bounds.max))
    const resize = () => map.invalidateSize({ pan: false })
    const observer = new ResizeObserver(resize)
    observer.observe(map.getContainer())
    resize()
    map.fitBounds(bounds, { padding: [25, 41], animate: false })
    return () => observer.disconnect()
  }, [city, map, resetCount])
  return null
}

function binIcon(marker: BinMarker, selected: boolean) {
  return divIcon({
    className: 'ww-bin-icon',
    html: `<span class="ww-map-pin${selected ? ' is-selected' : ''}" style="--pin:${marker.color}"></span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

const depotIcon = divIcon({
  className: 'ww-depot-icon',
  html: '<span aria-hidden="true">D</span>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
})

function TruckMarkers({ trucks, nodes, readClock, animated, onSelectTruck }: MapSceneProps) {
  const markers = useRef<Record<string, LeafletMarker | null>>({})
  const icons = useMemo(() => trucks.map((truck) => divIcon({
    className: 'ww-truck-icon',
    html: `<span class="ww-map-truck${truck.selected ? ' is-selected' : ''}" style="--truck:${truck.color}"><i></i></span>`,
    iconSize: [29, 29],
    iconAnchor: [14.5, 14.5],
  })), [trucks])

  useEffect(() => {
    let frame = 0
    const paint = () => {
      const minute = readClock()
      for (const truck of trucks) {
        const marker = markers.current[truck.id]
        if (!marker) continue
        const pose = truckPosition(truck, minute, nodes)
        marker.setLatLng(toLeaflet(pose))
        const truckElement = marker.getElement()?.firstElementChild
        if (truckElement instanceof HTMLElement) {
          truckElement.style.rotate = `${-pose.bearing}rad`
          truckElement.classList.toggle('is-service', pose.service)
        }
      }
      if (animated) frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [trucks, nodes, readClock, animated])

  return trucks.map((truck, index) => (
    <Marker
      key={truck.id}
      ref={(marker) => { markers.current[truck.id] = marker }}
      position={toLeaflet(truckPosition(truck, readClock(), nodes))}
      icon={icons[index]}
      title={truck.id}
      zIndexOffset={truck.selected ? 950 : 800}
      eventHandlers={{ click: () => onSelectTruck(truck.selected ? null : truck.id) }}
    >
      <Tooltip direction="top" offset={[0, -14]}>{truck.id}{truck.timeline ? '' : ' · Depot'}</Tooltip>
    </Marker>
  ))
}

export default function Map2D(props: MapSceneProps) {
  const { city, nodes, markers, selectedBinId, onSelectBin, routes, resetCount } = props
  const depot = nodes.get(city.depotNodeId)?.position
  const roads = useMemo(() => city.edges.flatMap((edge) => {
    const from = nodes.get(edge.from)?.position
    const to = nodes.get(edge.to)?.position
    return from && to ? [[toLeaflet(from), toLeaflet(to)]] : []
  }), [city.edges, nodes])
  const buildings = useMemo(() => city.buildings.map((building) => {
    const { x, y } = building.position
    const halfWidth = building.widthKm / 2
    const halfDepth = building.depthKm / 2
    return [
      toLeaflet({ x: x - halfWidth, y: y - halfDepth }),
      toLeaflet({ x: x + halfWidth, y: y + halfDepth }),
    ]
  }), [city.buildings])
  const districtLabels = useMemo(() => city.districts.map((district) => {
    const label = document.createElement('span')
    label.textContent = district.name
    return divIcon({ className: 'ww-district-tooltip', html: label, iconSize: [132, 24], iconAnchor: [66, 12] })
  }), [city.districts])
  const bounds = useMemo(() => latLngBounds(toLeaflet(city.bounds.min), toLeaflet(city.bounds.max)), [city.bounds])

  return (
    <MapContainer
      className="ww-leaflet"
      crs={CRS.Simple}
      bounds={bounds}
      maxBounds={bounds.pad(0.65)}
      minZoom={2}
      maxZoom={12}
      zoomSnap={0.25}
      zoomDelta={0.75}
      attributionControl={false}
      boxZoom
      fadeAnimation={!props.reducedMotion}
      zoomAnimation={!props.reducedMotion}
      markerZoomAnimation={!props.reducedMotion}
    >
      <AutoFrame city={city} resetCount={resetCount} />
      <Rectangle bounds={bounds} interactive={false} pathOptions={{ color: '#355164', weight: 1, fillColor: '#0e1b24', fillOpacity: 0.88 }} />
      {city.districts.map((district) => (
        <Polygon
          key={district.id} positions={district.boundary.map(toLeaflet)}
          pathOptions={{ color: district.color, weight: 1.2, opacity: 0.5, fillOpacity: 0.13, dashArray: '6 6' }}
          interactive={false}
        />
      ))}
      {buildings.map((footprint, index) => (
        <Rectangle key={city.buildings[index].id} bounds={footprint} interactive={false}
          pathOptions={{ color: '#405766', weight: 0.8, opacity: 0.78, fillColor: '#304652', fillOpacity: 0.77 }} />
      ))}
      {city.trees.map((position) => (
        <CircleMarker key={`${position.x}-${position.y}`} center={toLeaflet(position)} radius={2} interactive={false}
          pathOptions={{ stroke: false, fillColor: '#5a9b81', fillOpacity: 0.42 }} />
      ))}
      <Polyline positions={roads} interactive={false} pathOptions={{ color: '#1b2a35', weight: 10 }} />
      <Polyline positions={roads} interactive={false} pathOptions={{ color: '#607a8a', weight: 1.6, opacity: 0.72 }} />
      {routes.map((route) => (
        <Polyline key={route.truckId} positions={route.points.map(toLeaflet)} interactive={false}
          pathOptions={{ color: route.color, weight: route.emphasized ? 4 : 2.5, opacity: route.emphasized ? 0.95 : 0.3, dashArray: '10 6' }} />
      ))}
      {city.districts.map((district, index) => (
        <Marker key={district.id} position={toLeaflet(district.center)} icon={districtLabels[index]}
          keyboard={false} interactive={false} zIndexOffset={-1_000} />
      ))}
      {depot && (
        <Marker position={toLeaflet(depot)} icon={depotIcon} title="Collection depot" zIndexOffset={500}>
          <Tooltip direction="top" offset={[0, -15]}>Collection depot</Tooltip>
        </Marker>
      )}
      {markers.map((marker) => {
        const selected = marker.spec.id === selectedBinId
        return (
          <Marker
            key={marker.spec.id} position={toLeaflet(marker.spec.position)} icon={binIcon(marker, selected)}
            title={marker.spec.id} zIndexOffset={selected ? 1_000 : 200}
            eventHandlers={{ click: () => onSelectBin(marker.spec.id) }}
          >
            <Tooltip direction="top" offset={[0, -11]}>{marker.spec.id} · {Math.round(marker.fraction * 100)}%</Tooltip>
          </Marker>
        )
      })}
      <TruckMarkers {...props} />
    </MapContainer>
  )
}
