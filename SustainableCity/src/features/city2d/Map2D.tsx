import { CRS, divIcon, latLngBounds, type Marker as LeafletMarker } from 'leaflet'
import { memo, useEffect, useMemo, useRef } from 'react'
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Rectangle, Tooltip, useMap } from 'react-leaflet'
import { toLeaflet } from '../../domain/geometry'
import type { City } from '../../domain/model'
import { roadPoints, truckPosition, type BinMarker, type MapSceneProps } from './mapPresentation'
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

const areaStyles = {
  park: { color: '#498773', weight: .65, fillColor: '#284d43', fillOpacity: .78 },
  water: { color: '#315f78', weight: .75, fillColor: '#213f54', fillOpacity: .95 },
  'public-litter': { color: '#6cc8a6', weight: 1.4, fillColor: '#41a184', fillOpacity: .15, dashArray: '7 6' },
  'residential-curbside': { color: '#b9a0ef', weight: 1.4, fillColor: '#8d73d1', fillOpacity: .16, dashArray: '3 5' },
}

const streetNames = ['Queen St E', 'Dundas St E', 'Gerrard St E', 'Broadview Ave', 'Carlaw Ave', 'Eastern Ave', 'Commissioners St']

const GeographicLayers = memo(function GeographicLayers({ city, nodes, layers }: Pick<MapSceneProps, 'city' | 'nodes' | 'layers'>) {
  const streets = useMemo(() => streetNames.flatMap((name) => {
    const edge = city.edges.filter((item) => item.name === name).reduce<typeof city.edges[number] | undefined>(
      (longest, item) => !longest || item.distanceKm > longest.distanceKm ? item : longest, undefined,
    )
    if (!edge) return []
    const line = roadPoints(edge, nodes)
    const label = document.createElement('span')
    label.textContent = name
    return [{ name, position: toLeaflet(line[Math.floor(line.length / 2)]),
      icon: divIcon({ className: 'ww-street-label', html: label, iconSize: [95, 15], iconAnchor: [47, 7] }) }]
  }), [city, nodes])
  const footprints = useMemo(() => city.buildings.flatMap((building) => building.footprint
    ? [{ id: building.id, rings: building.footprint.map((ring) => ring.map(toLeaflet)) }] : []), [city])
  return <>
    {city.areas?.filter((area) => area.kind === 'water' || area.kind === 'park'
      || (area.kind === 'public-litter' && layers.serviceAreas) || (area.kind === 'residential-curbside' && layers.residential))
      .map((area) => <Polygon key={area.kind + area.id} positions={area.polygons.map((polygon) => polygon.map((ring) => ring.map(toLeaflet)))}
        interactive={area.kind === 'public-litter' || area.kind === 'residential-curbside'} pathOptions={areaStyles[area.kind]}>
        {(area.kind === 'public-litter' || area.kind === 'residential-curbside') && <Tooltip sticky>
          {area.name}{area.kind === 'residential-curbside' ? ' · Residential calendar context' : ' · Public litter service area'}
        </Tooltip>}
      </Polygon>)}
    {layers.buildings && footprints.map(({ id, rings }) => <Polygon key={id} positions={rings} interactive={false}
      pathOptions={{ color: '#4b6976', weight: .55, fillColor: '#344f62', fillOpacity: .83 }} />)}
    {layers.roads && streets.map(({ name, position, icon }) =>
      <Marker key={name} position={position} icon={icon} keyboard={false} interactive={false} zIndexOffset={-1_200} />)}
  </>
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
  const { city, nodes, markers, selectedBinId, onSelectBin, routes, resetCount, layers } = props
  const depot = nodes.get(city.depotNodeId)?.position
  const facility = city.metadata?.facility
  const selectedAccess = markers.find(({ spec }) => spec.id === selectedBinId)?.spec.metadata?.roadAccessPosition
  const roads = useMemo(() => city.edges.map((edge) => roadPoints(edge, nodes).map(toLeaflet)), [city.edges, nodes])
  const buildings = useMemo(() => city.metadata ? [] : city.buildings.map((building) => {
    const { x, y } = building.position
    const halfWidth = building.widthKm / 2
    const halfDepth = building.depthKm / 2
    return [
      toLeaflet({ x: x - halfWidth, y: y - halfDepth }),
      toLeaflet({ x: x + halfWidth, y: y + halfDepth }),
    ]
  }), [city])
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
      preferCanvas={!!city.metadata}
      boxZoom
      fadeAnimation={!props.reducedMotion}
      zoomAnimation={!props.reducedMotion}
      markerZoomAnimation={!props.reducedMotion}
    >
      <AutoFrame city={city} resetCount={resetCount} />
      <Rectangle bounds={bounds} interactive={false} pathOptions={{ color: '#355164', weight: 1, fillColor: '#0e1b24', fillOpacity: 0.88 }} />
      {city.metadata && <GeographicLayers city={city} nodes={nodes} layers={layers} />}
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
      {layers.roads && <>
        <Polyline positions={roads} interactive={false} pathOptions={{ color: '#1b2a35', weight: city.metadata ? 4 : 10 }} />
        <Polyline positions={roads} interactive={false} pathOptions={{ color: '#607a8a', weight: city.metadata ? 1 : 1.6, opacity: 0.72 }} />
      </>}
      {routes.map((route) => (
        <Polyline key={route.truckId + route.kind} positions={route.points.map(toLeaflet)} interactive={false}
          pathOptions={{ color: route.color, weight: route.emphasized ? 4 : 2.5, opacity: route.emphasized ? 0.95 : 0.38,
            dashArray: route.kind === 'completed' ? undefined : '10 6' }} />
      ))}
      {city.districts.map((district, index) => (
        <Marker key={district.id} position={toLeaflet(district.center)} icon={districtLabels[index]}
          keyboard={false} interactive={false} zIndexOffset={-1_000} />
      ))}
      {depot && (
        <Marker position={toLeaflet(facility?.position ?? depot)} icon={depotIcon}
          title={facility?.name ?? 'Collection depot'} zIndexOffset={500}>
          <Tooltip direction="top" offset={[0, -15]}>{facility ? <>
            <strong>{facility.name}</strong><br />{facility.address}<br />
            Documented waste facility used as an assumed simulation start/end point.
          </> : 'Collection depot'}</Tooltip>
        </Marker>
      )}
      {facility && depot && <CircleMarker center={toLeaflet(depot)} radius={4} pathOptions={{ color: '#9ceacf', fillOpacity: .9 }}>
        <Tooltip>Modeled start/end on the public road network</Tooltip>
      </CircleMarker>}
      {selectedAccess && layers.roads && <CircleMarker center={toLeaflet(selectedAccess)} radius={4}
        pathOptions={{ color: '#d4efe9', weight: 1, fillColor: '#528c8a', fillOpacity: .95 }}>
        <Tooltip>Selected receptacle’s modeled road access</Tooltip>
      </CircleMarker>}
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
