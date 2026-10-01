import type { MultiLineString } from 'geojson';
import turfDistance from '@turf/distance';
import nearestPointOnLine from '@turf/nearest-point-on-line';
import { lineParts, type SegmentFeature } from '../data/trails';

export type LngLat = [lng: number, lat: number];

interface Edge {
  to: number;
  lengthM: number;
  segmentId: number;
}

/** A continuous line of a segment, as the sequence of graph nodes along it. */
interface NetworkLine {
  segmentId: number;
  nodes: number[];
}

export interface BridgedGap {
  distanceM: number;
  /** The segment whose dead end was connected, then the segment it was connected to. */
  segmentIds: [number, number];
  at: LngLat;
}

/**
 * Routing graph built from the trail segments. Every distinct vertex is a node (so lines
 * meeting on any shared vertex are connected, not only at their ends) and every pair of
 * consecutive vertices is an edge.
 */
export interface Network {
  readonly snapToleranceM: number;
  /** Segments the network was built from, indexed by segment id. */
  readonly segments: readonly SegmentFeature[];
  readonly nodes: readonly LngLat[];
  /** Edges leaving each node. A node merged into another one by snapping has none. */
  readonly adjacency: readonly Edge[][];
  readonly lines: readonly NetworkLine[];
  /** Connected component of each node, -1 for a node without edges. */
  readonly component: Int32Array;
  readonly bridgedGaps: readonly BridgedGap[];
  /** Every line in a single geometry, in the order of `lines`: used to snap points to the network. */
  readonly geometry: MultiLineString;
}

/** A point on the network, on the edge from `lines[lineIndex].nodes[edgeIndex]` to the next node. */
export interface NetworkPoint {
  lineIndex: number;
  edgeIndex: number;
  position: LngLat;
  /** Distance from the requested position to the network. */
  distanceM: number;
}

export interface Route {
  coordinates: LngLat[];
  lengthKm: number;
  /** Segments used, in travel order. */
  segmentIds: number[];
  /** Distance per segment type, longest first (`type` is null for segments without a type). */
  lengthKmByType: { type: string | null; lengthKm: number }[];
}

export interface NetworkSummary {
  nodeCount: number;
  edgeCount: number;
  /** Connected parts of the network, longest first: a route can't go from one to another. */
  components: { segmentIds: number[]; lengthKm: number }[];
  deadEnds: LngLat[];
}

export function buildNetwork(
  segments: readonly SegmentFeature[],
  { snapToleranceM }: { snapToleranceM: number },
): Network {
  const nodes: LngLat[] = [];
  const nodeByKey = new Map<string, number>();
  /** Lines going through each node, so that dead ends are only snapped to *other* lines. */
  const linesAtNode: number[][] = [];
  const lines: NetworkLine[] = [];
  const geometry: MultiLineString = { type: 'MultiLineString', coordinates: [] };

  for (const segment of segments) {
    for (const part of lineParts(segment.geometry)) {
      if (part.length < 2) continue;
      const lineIndex = lines.length;
      const lineNodes = part.map(([lng, lat]) => {
        const key = `${lng},${lat}`;
        let node = nodeByKey.get(key);
        if (node === undefined) {
          node = nodes.length;
          nodeByKey.set(key, node);
          nodes.push([lng, lat]);
          linesAtNode.push([]);
        }
        const here = linesAtNode[node];
        if (here[here.length - 1] !== lineIndex) here.push(lineIndex);
        return node;
      });
      lines.push({ segmentId: segment.id, nodes: lineNodes });
      geometry.coordinates.push(part);
    }
  }

  // Snapping: each dead end is merged (union-find) into the nearest node of another line within tolerance.
  const parent = Int32Array.from(nodes, (_, node) => node);
  const find = (node: number): number => {
    while (parent[node] !== node) {
      parent[node] = parent[parent[node]];
      node = parent[node];
    }
    return node;
  };

  const bridgedGaps: BridgedGap[] = [];
  if (snapToleranceM > 0) {
    const degree = new Uint32Array(nodes.length);
    for (const line of lines) {
      for (let i = 1; i < line.nodes.length; i++) {
        if (line.nodes[i] === line.nodes[i - 1]) continue;
        degree[line.nodes[i]]++;
        degree[line.nodes[i - 1]]++;
      }
    }

    const nodesNear = createNodeGrid(nodes, snapToleranceM);
    for (let node = 0; node < nodes.length; node++) {
      if (degree[node] !== 1) continue;
      const ownLine = linesAtNode[node][0];
      let nearest = -1;
      let nearestM = Infinity;
      for (const other of nodesNear(nodes[node])) {
        if (linesAtNode[other].includes(ownLine)) continue;
        const d = distanceM(nodes[node], nodes[other]);
        if (d <= snapToleranceM && d < nearestM) {
          nearest = other;
          nearestM = d;
        }
      }
      if (nearest === -1 || find(node) === find(nearest)) continue;
      parent[find(node)] = find(nearest);
      bridgedGaps.push({
        distanceM: nearestM,
        segmentIds: [lines[ownLine].segmentId, lines[linesAtNode[nearest][0]].segmentId],
        at: nodes[node],
      });
    }
  }

  const adjacency: Edge[][] = nodes.map(() => []);
  for (const line of lines) {
    line.nodes = line.nodes.map(find);
    for (let i = 1; i < line.nodes.length; i++) {
      const a = line.nodes[i - 1];
      const b = line.nodes[i];
      if (a === b) continue;
      const lengthM = distanceM(nodes[a], nodes[b]);
      adjacency[a].push({ to: b, lengthM, segmentId: line.segmentId });
      adjacency[b].push({ to: a, lengthM, segmentId: line.segmentId });
    }
  }

  const component = new Int32Array(nodes.length).fill(-1);
  let componentCount = 0;
  for (let first = 0; first < nodes.length; first++) {
    if (component[first] !== -1 || adjacency[first].length === 0) continue;
    component[first] = componentCount;
    const stack = [first];
    while (stack.length > 0) {
      for (const { to } of adjacency[stack.pop()!]) {
        if (component[to] !== -1) continue;
        component[to] = componentCount;
        stack.push(to);
      }
    }
    componentCount++;
  }

  return { snapToleranceM, segments, nodes, adjacency, lines, component, bridgedGaps, geometry };
}

/** Nearest point of the network to a position. */
export function snapToNetwork(network: Network, position: LngLat): NetworkPoint {
  const { properties, geometry } = nearestPointOnLine(network.geometry, position, { units: 'meters' });
  const line = network.lines[properties.lineStringIndex];
  return {
    lineIndex: properties.lineStringIndex,
    // `segmentIndex` goes one past the last edge when the nearest point is the line's last vertex.
    edgeIndex: Math.min(properties.segmentIndex, line.nodes.length - 2),
    position: [geometry.coordinates[0], geometry.coordinates[1]],
    distanceM: properties.pointDistance,
  };
}

/** Shortest route between two points of the network (A*), or null when they aren't connected. */
export function findRoute(network: Network, from: NetworkPoint, to: NetworkPoint): Route | null {
  const { nodes, adjacency, lines, component, segments } = network;

  // Two temporary nodes for the endpoints, linked to both ends of the edge each one lies on.
  const start = nodes.length;
  const end = start + 1;
  const position = (node: number): LngLat =>
    node === start ? from.position : node === end ? to.position : nodes[node];

  const extraEdges = new Map<number, Edge[]>();
  const link = (a: number, b: number, segmentId: number) => {
    const edge = { to: b, lengthM: distanceM(position(a), position(b)), segmentId };
    extraEdges.set(a, [...(extraEdges.get(a) ?? []), edge]);
  };
  const fromLine = lines[from.lineIndex];
  const toLine = lines[to.lineIndex];
  const fromEdge = fromLine.nodes.slice(from.edgeIndex, from.edgeIndex + 2);
  const toEdge = toLine.nodes.slice(to.edgeIndex, to.edgeIndex + 2);
  for (const node of fromEdge) link(start, node, fromLine.segmentId);
  for (const node of toEdge) link(node, end, toLine.segmentId);

  if (from.lineIndex === to.lineIndex && from.edgeIndex === to.edgeIndex) {
    link(start, end, fromLine.segmentId);
  } else if (component[fromEdge[0]] === -1 || component[fromEdge[0]] !== component[toEdge[0]]) {
    return null;
  }

  const count = nodes.length + 2;
  const distance = new Float64Array(count).fill(Infinity);
  const previous = new Int32Array(count).fill(-1);
  const via: (Edge | undefined)[] = new Array(count);
  const done = new Uint8Array(count);
  const queue = new MinHeap();

  distance[start] = 0;
  queue.push(start, 0);
  while (queue.size > 0) {
    const node = queue.pop();
    if (node === end) break;
    if (done[node]) continue;
    done[node] = 1;
    const relax = (edge: Edge) => {
      const d = distance[node] + edge.lengthM;
      if (d >= distance[edge.to]) return;
      distance[edge.to] = d;
      previous[edge.to] = node;
      via[edge.to] = edge;
      // Straight-line distance to the destination never overestimates: A* stays exact.
      queue.push(edge.to, d + distanceM(position(edge.to), to.position));
    };
    if (node < start) adjacency[node].forEach(relax);
    extraEdges.get(node)?.forEach(relax);
  }
  if (distance[end] === Infinity) return null;

  const coordinates: LngLat[] = [];
  const segmentIds: number[] = [];
  const kmByType = new Map<string | null, number>();
  for (let node = end; node !== -1; node = previous[node]) {
    coordinates.push(position(node));
    const edge = via[node];
    if (!edge) continue;
    if (segmentIds[segmentIds.length - 1] !== edge.segmentId) segmentIds.push(edge.segmentId);
    const type = segments[edge.segmentId].properties.type;
    kmByType.set(type, (kmByType.get(type) ?? 0) + edge.lengthM / 1000);
  }

  return {
    coordinates: coordinates.reverse(),
    lengthKm: distance[end] / 1000,
    segmentIds: segmentIds.reverse(),
    lengthKmByType: longestFirst(kmByType),
  };
}

/** Routes followed one after the other (each one starting where the previous one ends), as a single route. */
export function joinRoutes(routes: readonly Route[]): Route {
  const coordinates: LngLat[] = [];
  const segmentIds: number[] = [];
  const kmByType = new Map<string | null, number>();
  for (const route of routes) {
    coordinates.push(...(coordinates.length > 0 ? route.coordinates.slice(1) : route.coordinates));
    for (const id of route.segmentIds) {
      if (segmentIds[segmentIds.length - 1] !== id) segmentIds.push(id);
    }
    for (const { type, lengthKm } of route.lengthKmByType) kmByType.set(type, (kmByType.get(type) ?? 0) + lengthKm);
  }
  return {
    coordinates,
    lengthKm: routes.reduce((sum, route) => sum + route.lengthKm, 0),
    segmentIds,
    lengthKmByType: longestFirst(kmByType),
  };
}

function longestFirst(kmByType: Map<string | null, number>): Route['lengthKmByType'] {
  return [...kmByType].map(([type, lengthKm]) => ({ type, lengthKm })).sort((a, b) => b.lengthKm - a.lengthKm);
}

export function summarizeNetwork(network: Network): NetworkSummary {
  const { nodes, adjacency, component, lines } = network;
  const parts = new Map<number, { segmentIds: Set<number>; lengthM: number }>();
  const part = (index: number) => {
    let found = parts.get(index);
    if (!found) parts.set(index, (found = { segmentIds: new Set(), lengthM: 0 }));
    return found;
  };

  let nodeCount = 0;
  let edgeEnds = 0;
  const deadEnds: LngLat[] = [];
  adjacency.forEach((edges, node) => {
    if (component[node] === -1) return;
    nodeCount++;
    edgeEnds += edges.length;
    if (edges.length === 1) deadEnds.push(nodes[node]);
    // Each edge is listed at both of its ends.
    part(component[node]).lengthM += edges.reduce((sum, edge) => sum + edge.lengthM, 0) / 2;
  });
  for (const line of lines) {
    const index = component[line.nodes[0]];
    if (index !== -1) part(index).segmentIds.add(line.segmentId);
  }

  return {
    nodeCount,
    edgeCount: edgeEnds / 2,
    components: [...parts.values()]
      .map(({ segmentIds, lengthM }) => ({ segmentIds: [...segmentIds], lengthKm: lengthM / 1000 }))
      .sort((a, b) => b.lengthKm - a.lengthKm),
    deadEnds,
  };
}

function distanceM(a: LngLat, b: LngLat): number {
  return turfDistance(a, b, { units: 'meters' });
}

/** Buckets nodes into a grid of cells at least `radiusM` wide, to find the nodes near a position. */
function createNodeGrid(nodes: readonly LngLat[], radiusM: number): (position: LngLat) => number[] {
  // Degrees of longitude shrink away from the equator: size the cells for the highest latitude.
  const maxLat = nodes.reduce((max, [, lat]) => Math.max(max, Math.abs(lat)), 0);
  const cellLat = radiusM / 110_574;
  const cellLng = radiusM / (111_320 * Math.cos((maxLat * Math.PI) / 180));
  const cells = new Map<string, number[]>();
  const cellKey = (x: number, y: number) => `${x},${y}`;

  nodes.forEach(([lng, lat], node) => {
    const key = cellKey(Math.floor(lng / cellLng), Math.floor(lat / cellLat));
    const cell = cells.get(key);
    if (cell) cell.push(node);
    else cells.set(key, [node]);
  });

  return ([lng, lat]) => {
    const x = Math.floor(lng / cellLng);
    const y = Math.floor(lat / cellLat);
    const near: number[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) near.push(...(cells.get(cellKey(x + dx, y + dy)) ?? []));
    }
    return near;
  };
}

/** Binary min-heap of nodes by priority. A node may be pushed several times: the caller skips stale entries. */
class MinHeap {
  #nodes: number[] = [];
  #priorities: number[] = [];

  get size(): number {
    return this.#nodes.length;
  }

  push(node: number, priority: number): void {
    const nodes = this.#nodes;
    const priorities = this.#priorities;
    let i = nodes.length;
    nodes.push(node);
    priorities.push(priority);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (priorities[up] <= priority) break;
      nodes[i] = nodes[up];
      priorities[i] = priorities[up];
      i = up;
    }
    nodes[i] = node;
    priorities[i] = priority;
  }

  pop(): number {
    const nodes = this.#nodes;
    const priorities = this.#priorities;
    const top = nodes[0];
    const lastNode = nodes.pop()!;
    const lastPriority = priorities.pop()!;
    if (nodes.length > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= nodes.length) break;
        if (child + 1 < nodes.length && priorities[child + 1] < priorities[child]) child++;
        if (priorities[child] >= lastPriority) break;
        nodes[i] = nodes[child];
        priorities[i] = priorities[child];
        i = child;
      }
      nodes[i] = lastNode;
      priorities[i] = lastPriority;
    }
    return top;
  }
}
