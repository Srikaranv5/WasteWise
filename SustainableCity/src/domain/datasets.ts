import type { Point, WasteCategory } from './model'

export type DatasetId = 'harbor' | 'toronto'
export type ServiceProfile = 'public-litter' | 'residential-curbside'
export type LocationProvenance = 'municipal-record' | 'openstreetmap-record' | 'estimated' | 'procedural'
export type PolygonRings = readonly (readonly Point[])[]

export interface SourceReference {
  readonly id: string
  readonly publisher: string
  readonly title: string
  readonly sourceUrl: string
  readonly resourceUrl: string
  readonly retrievedAt: string
  readonly updatedAt?: string
  readonly licence: string
  readonly licenceUrl: string
  readonly attribution: string
  readonly checksum: string
  readonly originalCrs?: string
  readonly sourceRecords: number
  readonly processing: string
  readonly limitations: string
}

export interface CollectionFrequency {
  readonly daysPerWeek: number
  readonly sourceId: string
  readonly sourceRecordId: string
  readonly match: 'source-id' | 'spatial'
}

export interface BinMetadata {
  readonly provenance: LocationProvenance
  readonly sourceId: string
  readonly sourceRecordId: string
  readonly originalPosition: readonly [longitude: number, latitude: number]
  readonly roadAccessPosition: Point
  readonly snapDistanceMetres: number
  readonly serviceProfile: ServiceProfile
  readonly serviceAreaId?: string
  readonly receptacleType: string
  readonly street?: string
  readonly collectionFrequency?: CollectionFrequency
}

export interface GeographicArea {
  readonly id: string
  readonly name: string
  readonly kind: 'park' | 'water' | 'public-litter' | 'residential-curbside'
  readonly polygons: readonly PolygonRings[]
  readonly sourceId: string
  readonly calendarId?: string
}

export interface DatedCollectionEvent {
  readonly date: string
  readonly categories: readonly WasteCategory[]
  readonly minuteOfDay?: number
}

export interface CollectionCalendar {
  readonly id: string
  readonly serviceProfile: 'residential-curbside'
  readonly timeZone: 'America/Toronto'
  readonly validFrom: string
  readonly validTo: string
  readonly sourceId: string
  readonly events: readonly DatedCollectionEvent[]
}

export type CollectionSchedule =
  | { readonly serviceProfile: 'public-litter'; readonly startDate: string; readonly fallbackDaysPerWeek: number }
  | { readonly serviceProfile: 'residential-curbside'; readonly startDate: string; readonly calendar: CollectionCalendar }

export interface CityDatasetMetadata {
  readonly datasetId: DatasetId
  readonly version: number
  readonly mode: 'geographic'
  readonly regionName: string
  readonly importedAt: string
  readonly datasetChecksum: string
  readonly pilotBoundary: readonly Point[]
  readonly projection: {
    readonly crs: 'EPSG:26917'
    readonly originMetres: readonly [easting: number, northing: number]
    readonly units: 'km'
    readonly axes: 'east,north'
    readonly geographicBounds: readonly [west: number, south: number, east: number, north: number]
  }
  readonly sources: readonly SourceReference[]
  readonly collection: CollectionSchedule
  readonly coverage: {
    readonly documentedBins: number
    readonly estimatedBins: number
    readonly matchedFrequencies: number
  }
  readonly facility: {
    readonly name: string
    readonly address: string
    readonly type: string
    readonly sourceId: string
    readonly sourceRecordId: string
    readonly position: Point
    readonly roadAccessDistanceMetres: number
  }
}
