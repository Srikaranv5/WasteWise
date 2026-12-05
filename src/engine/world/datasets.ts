import type { DatasetId } from '../../domain/datasets'
import type { GeographicCity, Point } from '../../domain/model'
import { torontoInstant } from '../simulation/calendar'
import { roadGraph } from '../routing/roads'

function check(condition: unknown, detail: string): asserts condition {
  if (!condition) throw new Error(`Invalid Toronto dataset. ${detail}`)
}

function record(value: unknown): Record<string, unknown> {
  check(typeof value === 'object' && value !== null && !Array.isArray(value), 'Expected a record.')
  return value as Record<string, unknown>
}

function list(value: unknown): unknown[] {
  check(Array.isArray(value), 'Expected a list.')
  return value
}

function text(value: unknown): value is string { return typeof value === 'string' && value.length > 0 }
function finite(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) }
function sha256(value: unknown) { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) }

function point(value: unknown): Point {
  const { x, y } = record(value)
  check(finite(x) && finite(y) && Math.abs(x) < 20 && Math.abs(y) < 20, 'Invalid local coordinate.')
  return { x, y }
}

function samePoint(a: Point, b: Point) { return a.x === b.x && a.y === b.y }

function ring(value: unknown): void {
  const points = list(value).map(point)
  const area = points.reduce((sum, current, index) => {
    const next = points[(index + 1) % points.length]
    return sum + current.x * next.y - current.y * next.x
  }, 0)
  check(points.length >= 3 && Math.abs(area) > 1e-10, 'Invalid polygon ring.')
}

function polygon(value: unknown): void {
  const rings = list(value)
  check(rings.length > 0, 'Missing polygon outline.')
  rings.forEach(ring)
}

function uniqueId(value: unknown, seen: Set<string>) {
  check(text(value) && /^[\w-]+$/.test(value) && !Object.hasOwn(Object.prototype, value)
    && !seen.has(value), `Invalid or duplicate identifier ${String(value)}.`)
  seen.add(value)
  return value
}

export function validateGeographicCity(value: unknown, expected: DatasetId = 'toronto'): GeographicCity {
  const data = record(value)
  const metadata = record(data.metadata)
  check(text(data.id) && text(data.name) && Number.isSafeInteger(data.seed), 'Missing city identity or seed.')
  check(metadata.datasetId === expected && metadata.mode === 'geographic' && metadata.version === 1
    && text(metadata.regionName) && text(metadata.importedAt) && sha256(metadata.datasetChecksum), 'Unsupported dataset identity or version.')
  ring(metadata.pilotBoundary)
  const projection = record(metadata.projection)
  const origin = list(projection.originMetres)
  const geographicBounds = list(projection.geographicBounds)
  check(projection.crs === 'EPSG:26917' && projection.units === 'km' && projection.axes === 'east,north'
    && origin.length === 2 && origin.every(finite) && geographicBounds.length === 4 && geographicBounds.every(finite),
  'Unsupported coordinate reference system.')
  const bounds = record(data.bounds)
  const min = point(bounds.min)
  const max = point(bounds.max)
  check(min.x < max.x && min.y < max.y, 'City bounds have no area.')
  const sources = new Set<string>()
  for (const entry of list(metadata.sources)) {
    const source = record(entry)
    uniqueId(source.id, sources)
    check(['title', 'publisher', 'sourceUrl', 'resourceUrl', 'retrievedAt', 'licence', 'licenceUrl', 'attribution',
      'processing', 'limitations'].every((field) => text(source[field])) && sha256(source.checksum), 'Incomplete source attribution.')
  }
  const hasSource = (id: unknown) => text(id) && sources.has(id)
  const facility = record(metadata.facility)
  point(facility.position)
  check(text(facility.name) && text(facility.address) && text(facility.type) && text(facility.sourceRecordId)
    && hasSource(facility.sourceId) && finite(facility.roadAccessDistanceMetres) && facility.roadAccessDistanceMetres >= 0,
  'Missing documented facility.')
  const schedule = record(metadata.collection)
  check(schedule.serviceProfile === 'public-litter' && text(schedule.startDate)
    && finite(schedule.fallbackDaysPerWeek) && Number.isInteger(schedule.fallbackDaysPerWeek)
    && schedule.fallbackDaysPerWeek >= 1 && schedule.fallbackDaysPerWeek <= 7, 'Invalid public litter service profile.')
  torontoInstant(schedule.startDate, 0)
  const nodeIds = new Set<string>()
  const positions = new Map<string, Point>()
  for (const entry of list(data.nodes)) {
    const node = record(entry)
    positions.set(uniqueId(node.id, nodeIds), point(node.position))
  }
  check(text(data.depotNodeId) && positions.has(data.depotNodeId), 'Depot is outside the road graph.')
  for (const entry of list(data.edges)) {
    const edge = record(entry)
    check(text(edge.from) && text(edge.to) && edge.from !== edge.to && positions.has(edge.from) && positions.has(edge.to)
      && typeof edge.directed === 'boolean' && finite(edge.distanceKm) && edge.distanceKm > 0
      && text(edge.sourceId) && text(edge.roadClass), 'Invalid directed road edge.')
    const geometry = list(edge.geometry).map(point)
    check(geometry.length >= 2 && samePoint(geometry[0], positions.get(edge.from)!)
      && samePoint(geometry.at(-1)!, positions.get(edge.to)!), 'Road geometry does not join its endpoints.')
    const length = geometry.slice(1).reduce((sum, next, index) => {
      const previous = geometry[index]
      return sum + Math.hypot(next.x - previous.x, next.y - previous.y)
    }, 0)
    check(Math.abs(length - edge.distanceKm) < 1e-7, 'Road length differs from its polyline.')
  }
  const districts = new Set<string>()
  for (const entry of list(data.districts)) {
    const district = record(entry)
    uniqueId(district.id, districts)
    check(text(district.name) && text(district.color), 'Missing district name or color.')
    point(district.center)
    ring(district.boundary)
  }
  const binIds = new Set<string>()
  let matched = 0
  let documented = 0
  for (const entry of list(data.bins)) {
    const bin = record(entry)
    uniqueId(bin.id, binIds)
    point(bin.position)
    check(text(bin.districtId) && districts.has(bin.districtId) && text(bin.nodeId) && positions.has(bin.nodeId)
      && finite(bin.capacityL) && bin.capacityL > 0 && finite(bin.baseRateLPerHour) && bin.baseRateLPerHour >= 0
      && (bin.category === 'general' || bin.category === 'recycling'), 'Invalid public litter target.')
    const details = record(bin.metadata)
    const lonLat = list(details.originalPosition)
    check((details.provenance === 'municipal-record' || details.provenance === 'estimated') && hasSource(details.sourceId)
      && text(details.sourceRecordId) && details.serviceProfile === 'public-litter' && text(details.receptacleType)
      && finite(details.snapDistanceMetres) && details.snapDistanceMetres >= 0 && details.snapDistanceMetres <= 40
      && lonLat.length === 2 && lonLat.every(finite)
      && samePoint(point(details.roadAccessPosition), positions.get(bin.nodeId)!), 'Invalid bin location or road access.')
    if (details.provenance === 'municipal-record') documented += 1
    if (details.collectionFrequency !== undefined) {
      const frequency = record(details.collectionFrequency)
      check(finite(frequency.daysPerWeek) && Number.isInteger(frequency.daysPerWeek)
        && frequency.daysPerWeek >= 1 && frequency.daysPerWeek <= 7 && hasSource(frequency.sourceId)
        && text(frequency.sourceRecordId) && (frequency.match === 'source-id' || frequency.match === 'spatial'),
      'Invalid published collection frequency.')
      matched += 1
    }
  }
  const coverage = record(metadata.coverage)
  check(documented > 0 && coverage.documentedBins === documented && coverage.estimatedBins === binIds.size - documented
    && coverage.matchedFrequencies === matched, 'Location counts differ from the manifest.')
  const buildingIds = new Set<string>()
  for (const entry of list(data.buildings)) {
    const building = record(entry)
    uniqueId(building.id, buildingIds)
    point(building.position)
    polygon(building.footprint)
    check(hasSource(building.sourceId) && finite(building.heightKm) && building.heightKm > 0
      && (building.heightProvenance === 'documented' || building.heightProvenance === 'estimated'), 'Invalid building height.')
  }
  list(data.trees).forEach(point)
  const calendars = new Set<string>()
  for (const entry of list(data.residentialCalendars)) {
    const calendar = record(entry)
    uniqueId(calendar.id, calendars)
    check(calendar.serviceProfile === 'residential-curbside' && calendar.timeZone === 'America/Toronto'
      && text(calendar.validFrom) && text(calendar.validTo) && calendar.validFrom <= calendar.validTo && hasSource(calendar.sourceId),
    'Invalid residential calendar metadata.')
    torontoInstant(calendar.validFrom, 0)
    torontoInstant(calendar.validTo, 0)
    let previous = ''
    for (const entry of list(calendar.events)) {
      const event = record(entry)
      check(text(event.date) && event.date > previous && event.date >= calendar.validFrom && event.date <= calendar.validTo
        && list(event.categories).every((key) => key === 'organic' || key === 'general' || key === 'recycling'),
      'Invalid or unordered residential collection date.')
      torontoInstant(event.date, 0)
      previous = event.date
    }
  }
  for (const entry of list(data.areas)) {
    const area = record(entry)
    check(text(area.id) && text(area.name) && hasSource(area.sourceId)
      && ['public-litter', 'residential-curbside', 'park', 'water'].includes(String(area.kind))
      && (area.calendarId === undefined || (text(area.calendarId) && calendars.has(area.calendarId))), 'Invalid contextual map layer.')
    list(area.polygons).forEach(polygon)
  }
  const city = data as unknown as GeographicCity
  const graph = roadGraph(city)
  check(city.nodes.every(({ id }) => graph.supportsDepotRoundTrip(id)), 'The depot cannot serve the entire imported road graph.')
  return city
}
