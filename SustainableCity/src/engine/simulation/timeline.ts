import type { City, PlaybackSegment, RoutePlan, RouteStop, RouteTimeline, TruckRoute, TruckSpec } from '../../domain/model'
import { routeLeg } from '../routing/optimization'
import { roadGraph, travelMinutes } from '../routing/roads'

export function buildTimeline(city: City, plan: RoutePlan, route: TruckRoute, truck: TruckSpec): RouteTimeline {
  const graph = roadGraph(city)
  const leg = routeLeg(graph, truck.speedKmh)
  const segments: PlaybackSegment[] = []
  let currentNode = city.depotNodeId
  let currentMinute = plan.dispatchMinute
  function travel(to: string) {
    const path = leg(currentNode, to)
    const start = currentMinute
    let travelled = 0
    for (let index = 1; index < path.nodeIds.length; index += 1) {
      const next = path.nodeIds[index]
      const distance = graph.edgeDistance(currentNode, next)
      travelled += distance
      // Geographic graph splits should not each round up to another full minute.
      const endMinute = graph.roundTravelPerLeg
        ? start + path.minutes * (index === path.nodeIds.length - 1 ? 1 : travelled / path.km)
        : currentMinute + travelMinutes(distance, truck.speedKmh)
      segments.push({
        type: 'travel', startMinute: currentMinute, endMinute,
        fromNodeId: currentNode, toNodeId: next,
        ...(graph.roundTravelPerLeg && { geometry: graph.edgeGeometry(currentNode, next) }),
      })
      currentMinute = endMinute
      currentNode = next
    }
  }
  for (const stop of route.stops) {
    travel(stop.nodeId)
    segments.push({
      type: 'service', startMinute: currentMinute, endMinute: currentMinute + stop.serviceMinutes,
      fromNodeId: currentNode, toNodeId: currentNode,
    })
    if (currentMinute !== stop.arrivalMinute) throw new Error(`Timeline misses arrival at ${stop.binId}.`)
    currentMinute += stop.serviceMinutes
  }
  travel(city.depotNodeId)
  if (currentMinute - plan.dispatchMinute !== route.durationMinutes) {
    throw new Error(`Timeline duration differs from the plan for ${truck.id}.`)
  }
  return {
    id: `${plan.id}-${route.truckId}`, planId: plan.id, route,
    startMinute: plan.dispatchMinute, endMinute: currentMinute, segments,
  }
}

interface Task {
  readonly minute: number
  readonly truckId: string
  readonly order: number
}
export type RouteTask =
  | Task & { readonly type: 'travel'; readonly segment: PlaybackSegment }
  | Task & { readonly type: 'arrival'; readonly stop: RouteStop }
  | Task & { readonly type: 'service'; readonly stop: RouteStop }
  | Task & { readonly type: 'depot'; readonly routeId: string }
  | Task & { readonly type: 'complete'; readonly routeId: string }

export function routeTasks(timeline: RouteTimeline): RouteTask[] {
  const { truckId } = timeline.route
  const tasks: RouteTask[] = []
  let service = 0
  for (const segment of timeline.segments) {
    if (segment.type === 'travel') {
      tasks.push({ type: 'travel', minute: segment.endMinute, truckId, order: tasks.length, segment })
    } else {
      const stop = timeline.route.stops[service]
      tasks.push({ type: 'arrival', minute: segment.startMinute, truckId, order: tasks.length, stop })
      tasks.push({ type: 'service', minute: segment.endMinute, truckId, order: tasks.length, stop })
      service += 1
    }
  }
  tasks.push({ type: 'depot', minute: timeline.endMinute, truckId, order: tasks.length, routeId: timeline.id })
  tasks.push({ type: 'complete', minute: timeline.endMinute, truckId, order: tasks.length, routeId: timeline.id })
  return tasks
}

export function compareTasks(a: RouteTask, b: RouteTask): number {
  return a.minute - b.minute || Number(a.type === 'complete') - Number(b.type === 'complete')
    || a.truckId.localeCompare(b.truckId) || a.order - b.order
}
