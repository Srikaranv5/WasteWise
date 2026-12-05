import type { BinSpec, Building, City, District, DistrictKind, Point, RoadEdge, RoadNode, WasteCategory } from '../../domain/model'
import { createRandom, shuffle } from './random'

const gridSize = 8
const borderKm = 0.16
const depotColumn = 3
const depotRow = 3
const districtStyle: Record<DistrictKind, [string, string]> = {
  residential: ['Cedar Heights', '#5dcf9d'],
  commercial: ['Market Quarter', '#60a5fa'],
  downtown: ['Civic Centre', '#a794f6'],
  industrial: ['Ironworks', '#e8a76a'],
  recreational: ['Harbor Park', '#39d1ca'],
}
const categories: WasteCategory[] = ['general', 'recycling', 'organic']
const districtRate: Record<DistrictKind, number> = {
  residential: 1, commercial: 1.27, downtown: 1.45, industrial: 0.78, recreational: 0.84,
}
const categoryRate: Record<WasteCategory, number> = { general: 1, recycling: 0.83, organic: 1.21 }

function axis(random: () => number): number[] {
  const coordinates = [0]
  for (let index = 1; index < gridSize; index += 1) {
    coordinates.push(coordinates[index - 1] + 0.256 + random() * 0.032)
  }
  return coordinates
}

function districtAt(point: Point, middle: Point, innerLow: Point, innerHigh: Point): DistrictKind {
  if (point.x >= innerLow.x && point.x <= innerHigh.x && point.y >= innerLow.y && point.y <= innerHigh.y) {
    return 'downtown'
  }
  if (point.y >= middle.y) return point.x < middle.x ? 'residential' : 'commercial'
  return point.x < middle.x ? 'industrial' : 'recreational'
}

function district(
  id: DistrictKind,
  coordinates: readonly [number, number][],
  center: Point,
): District {
  const [name, color] = districtStyle[id]
  return { id, name, color, center, boundary: coordinates.map(([x, y]) => ({ x, y })) }
}

function createDistricts(min: Point, max: Point, middle: Point, low: Point, high: Point): District[] {
  return [
    district('residential', [[min.x,middle.y],[low.x,middle.y],[low.x,high.y],[middle.x,high.y],
      [middle.x,max.y],[min.x,max.y]], { x: low.x * 0.43, y: (max.y + high.y) / 2 }),
    district('commercial', [[high.x,middle.y],[max.x,middle.y],[max.x,max.y],[middle.x,max.y],
      [middle.x,high.y],[high.x,high.y]], { x: (max.x + high.x) / 2, y: (max.y + high.y) / 2 }),
    district('downtown', [[low.x,low.y],[high.x,low.y],[high.x,high.y],[low.x,high.y]], middle),
    district('industrial', [[min.x,min.y],[middle.x,min.y],[middle.x,low.y],[low.x,low.y],
      [low.x,middle.y],[min.x,middle.y]], { x: low.x * 0.43, y: (min.y + low.y) / 2 }),
    district('recreational', [[middle.x,min.y],[max.x,min.y],[max.x,middle.y],[high.x,middle.y],
      [high.x,low.y],[middle.x,low.y]], { x: (max.x + high.x) / 2, y: (min.y + low.y) / 2 }),
  ]
}

function createBuildings(
  eastings: readonly number[],
  northings: readonly number[],
  getDistrict: (point: Point) => DistrictKind,
  random: () => number,
): { buildings: Building[]; trees: Point[] } {
  const buildings: Building[] = []
  const trees: Point[] = []
  for (let row = 0; row < gridSize - 1; row += 1) {
    for (let column = 0; column < gridSize - 1; column += 1) {
      if (row === depotRow - 1 && column === depotColumn) continue
      const west = eastings[column]
      const south = northings[row]
      const width = eastings[column + 1] - west
      const depth = northings[row + 1] - south
      const center = { x: west + width / 2, y: south + depth / 2 }
      const districtId = getDistrict(center)
      const isPark = (districtId === 'recreational' && random() < 0.66) || random() < 0.08
      if (isPark) {
        for (let tree = 0; tree < 9; tree += 1) {
          trees.push({ x: west + width * (0.14 + random() * 0.72), y: south + depth * (0.14 + random() * 0.72) })
        }
        continue
      }

      const lots = districtId === 'industrial' ? [0.31, 0.69] : [0.27, 0.73]
      for (const x of lots) {
        for (const y of districtId === 'industrial' ? [0.5] : [0.28, 0.72]) {
          const position = { x: west + width * x, y: south + depth * y }
          buildings.push({
            id: `BLD-${buildings.length + 1}`, districtId: getDistrict(position), position,
            widthKm: width * (0.2 + random() * 0.15),
            depthKm: depth * (districtId === 'industrial' ? 0.52 : 0.19 + random() * 0.15),
            heightKm: 0.023 + random() * (districtId === 'downtown' ? 0.17 : districtId === 'commercial' ? 0.09 : 0.045),
          })
        }
      }
      if (random() < 0.6) trees.push({ x: center.x, y: center.y })
    }
  }
  return { buildings, trees }
}

export function createCity(seed: number): City {
  if (!Number.isSafeInteger(seed)) throw new RangeError('City seed must be a safe integer.')
  const layout = createRandom(seed, 0x748a9a3f)
  const visual = createRandom(seed, 0xff1ce28a)
  const placements = createRandom(seed, 0x342a52a0)
  const eastings = axis(layout)
  const northings = axis(layout)
  const min = { x: -borderKm, y: -borderKm }
  const max = { x: eastings[gridSize - 1] + borderKm, y: northings[gridSize - 1] + borderKm }
  const middle = { x: (eastings[3] + eastings[4]) / 2, y: (northings[3] + northings[4]) / 2 }
  const low = { x: eastings[2], y: northings[2] }
  const high = { x: eastings[5], y: northings[5] }
  const getDistrict = (point: Point) => districtAt(point, middle, low, high)
  const districts = createDistricts(min, max, middle, low, high)
  const nodes: RoadNode[] = []
  const edges: RoadEdge[] = []
  for (let row = 0; row < gridSize; row += 1) {
    for (let column = 0; column < gridSize; column += 1) {
      const node = { id: `N-${row}-${column}`, position: { x: eastings[column], y: northings[row] } }
      nodes.push(node)
      if (column > 0) edges.push({ from: `N-${row}-${column - 1}`, to: node.id, distanceKm: eastings[column] - eastings[column - 1] })
      if (row > 0) edges.push({ from: `N-${row - 1}-${column}`, to: node.id, distanceKm: northings[row] - northings[row - 1] })
    }
  }
  const depotNodeId = `N-${depotRow}-${depotColumn}`
  function inDepotBlock(point: Point): boolean {
    return point.x > eastings[depotColumn] && point.x < eastings[depotColumn + 1]
      && point.y > northings[depotRow - 1] && point.y < northings[depotRow]
  }
  const candidates = nodes.filter((node) => node.id !== depotNodeId).flatMap((node) =>
    [[-0.033,-0.028],[-0.033,0.028],[0.033,-0.028],[0.033,0.028]].map(([x, y]) => {
      const position = { x: node.position.x + x, y: node.position.y + y }
      return { nodeId: node.id, position, districtId: getDistrict(position) }
    }),
  ).filter(({ position }) => !inDepotBlock(position))
  const bins: BinSpec[] = []
  for (const district of districts) {
    const slots = shuffle(candidates.filter((candidate) => candidate.districtId === district.id), placements).slice(0, 20)
    for (const slot of slots) {
      const category = categories[Math.floor(placements() * categories.length)]
      const capacityL = (category === 'organic' ? [240, 360, 480] : [360, 480, 660])[Math.floor(placements() * 3)]
      const hotspot = placements() < 0.24 ? 1.85 : 1
      bins.push({
        id: `BIN-${String(bins.length + 1).padStart(3, '0')}`, ...slot, category, capacityL,
        baseRateLPerHour: capacityL * (0.0045 + placements() * 0.013) * districtRate[district.id] * categoryRate[category] * hotspot,
      })
    }
  }
  return {
    id: `harbor-city-${seed}`, name: 'Harbor City', seed, nodes, edges, districts, bins,
    ...createBuildings(eastings, northings, getDistrict, visual),
    depotNodeId, bounds: { min, max },
  }
}
