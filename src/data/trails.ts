import type { BBox, Feature, FeatureCollection, LineString, MultiLineString, Position } from 'geojson';
import turfBbox from '@turf/bbox';
import turfLength from '@turf/length';
import { config } from '../config';

export type TrailId = number;
export type BBox2D = [west: number, south: number, east: number, north: number];

export type LineGeometry = LineString | MultiLineString;

/** Properties of a segment as rendered on the map. */
export interface SegmentProperties {
  /** Trail the segment belongs to: used to group segments on click. */
  trailId: TrailId;
  name: string;
  color: string;
  lengthKm: number;
  /** Id of the feature in the source file, if any (see `config.data.idProperty`). */
  sourceId: string | number | null;
  /** Source the segment is taken from, null when the data doesn't say (see `config.data.sourceProperty`). */
  source: string | null;
  /** Type of bike path, null when the data doesn't say (see `config.data.typeProperty`). */
  type: string | null;
}

/** A segment is a feature of the source GeoJSON, with a numeric id (required by `feature-state`). */
export type SegmentFeature = Feature<LineGeometry, SegmentProperties> & { id: number };

/** Segments, in file order: a segment's `id` is its index. */
export interface SegmentCollection extends FeatureCollection<LineGeometry, SegmentProperties> {
  features: SegmentFeature[];
}

export interface LineProperties {
  trailId: TrailId;
  type: string | null;
  /** Color of the type (see `typeColor`) and of the trail: the map draws one or the other (see `AppState.colorBy`). */
  typeColor: string;
  trailColor: string;
  /** Drawn with long dashes (see `isDashedType`). */
  dashed: boolean;
}

export interface LabelProperties {
  trailId: TrailId;
  name: string;
}

/** Length per segment type, longest first (`type` is null for segments without a type). */
export type LengthByType = { type: string | null; lengthKm: number }[];

/** A trail groups one or more segments. */
export interface Trail {
  id: TrailId;
  name: string;
  color: string;
  lengthKm: number;
  lengthKmByType: LengthByType;
  bbox: BBox2D;
  segmentIds: number[];
  /** Sources of the trail's segments, by decreasing length (see `config.data.sources`). */
  sources: string[];
}

export interface TrailDataset {
  trails: Trail[];
  byId: Map<TrailId, Trail>;
  segments: SegmentCollection;
  /**
   * Lines drawn on the map: one feature per trail and segment type, whose segments are joined end to end.
   * Drawn segment by segment, the round caps would overlap at every segment end, which shows while the line is dimmed,
   * and a dash pattern, which restarts at the start of every feature, would be lost on short segments.
   */
  lines: FeatureCollection<MultiLineString, LineProperties>;
  /**
   * One feature per trail, whose segments are joined end to end into lines
   * long enough to hold the trail's name (a label is placed on each line separately).
   */
  labels: FeatureCollection<MultiLineString, LabelProperties>;
  /** Distinct segment types found in the data, those of `config.data.typeColors` first, in its order. */
  types: string[];
  /** Distinct sources found in the data and listed in `config.data.sources`, in the order of that list. */
  sources: string[];
  bbox: BBox2D;
}

const COLORED_TYPES = Object.keys(config.data.typeColors);

/** Color of the segments of a type on the map (see `config.data.typeColors`). */
export function typeColor(type: string | null): string {
  return (type !== null && config.data.typeColors[type]) || config.data.otherTypeColor;
}

const DASHED_TYPES: readonly string[] = config.data.dashedTypes;

/** A segment is drawn with long dashes when its type is one of `config.data.dashedTypes`. */
export function isDashedType(type: string | null): boolean {
  return type !== null && DASHED_TYPES.includes(type);
}

/** Position of a type in the legend: those of `config.data.typeColors` in its order, then the others. */
function typeRank(type: string): number {
  const index = COLORED_TYPES.indexOf(type);
  return index === -1 ? COLORED_TYPES.length : index;
}

export async function loadTrails(url: string): Promise<TrailDataset> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Impossible de charger ${url} (HTTP ${response.status})`);
  }
  return buildDataset(await response.json());
}

export function buildDataset(source: FeatureCollection): TrailDataset {
  const trails: Trail[] = [];
  const trailByKey = new Map<string, Trail>();
  const segments: SegmentFeature[] = [];
  /** Lines of each trail, indexed by trail id. */
  const trailLines: Position[][][] = [];
  /** Length of each trail taken from each source, indexed by trail id. */
  const trailSourceKm: Map<string, number>[] = [];
  /** Length of each trail of each segment type, indexed by trail id. */
  const trailTypeKm: Map<string | null, number>[] = [];
  const types = new Set<string>();

  source.features.forEach((feature, index) => {
    const geometry = feature.geometry;
    if (!geometry || (geometry.type !== 'LineString' && geometry.type !== 'MultiLineString')) {
      console.warn(`Skipping feature #${index}: geometry is ${geometry?.type ?? 'missing'}`);
      return;
    }

    const props = feature.properties ?? {};
    const name = String(props[config.data.nameProperty] ?? '').trim() || `Piste ${index + 1}`;
    const groupValue = props[config.data.groupProperty];
    const key = groupValue != null ? `group:${groupValue}` : `feature:${index}`;
    const type = String(props[config.data.typeProperty] ?? '').trim() || null;
    const rawId = props[config.data.idProperty];
    const sourceId = typeof rawId === 'string' || typeof rawId === 'number' ? rawId : null;
    const source = String(props[config.data.sourceProperty] ?? '').trim() || null;
    if (type) types.add(type);

    let trail = trailByKey.get(key);
    if (!trail) {
      const id = trails.length;
      trail = {
        id,
        name,
        color: config.palette[id % config.palette.length],
        lengthKm: 0,
        lengthKmByType: [],
        bbox: [Infinity, Infinity, -Infinity, -Infinity],
        segmentIds: [],
        sources: [],
      };
      trails.push(trail);
      trailByKey.set(key, trail);
      trailLines.push([]);
      trailSourceKm.push(new Map());
      trailTypeKm.push(new Map());
    }

    const lengthKm = turfLength(feature, { units: 'kilometers' });
    const segment: SegmentFeature = {
      type: 'Feature',
      id: segments.length,
      geometry,
      properties: {
        trailId: trail.id,
        name: trail.name,
        color: trail.color,
        lengthKm,
        sourceId,
        source,
        type,
      },
    };

    const lines = lineParts(geometry);
    segments.push(segment);
    trailLines[trail.id].push(...lines);
    trail.segmentIds.push(segment.id);
    trail.lengthKm += lengthKm;
    const typeKm = trailTypeKm[trail.id];
    typeKm.set(type, (typeKm.get(type) ?? 0) + lengthKm);
    trail.bbox = unionBbox(trail.bbox, turfBbox(segment));
    if (source) {
      const sourceKm = trailSourceKm[trail.id];
      sourceKm.set(source, (sourceKm.get(source) ?? 0) + lengthKm);
    }
  });

  if (trails.length === 0) {
    throw new Error('Le fichier ne contient aucun tracé (LineString ou MultiLineString).');
  }

  const sources = new Set<string>();
  for (const trail of trails) {
    trail.lengthKmByType = longestFirst(trailTypeKm[trail.id]);
    trail.sources = [...trailSourceKm[trail.id]].sort((a, b) => b[1] - a[1]).map(([source]) => source);
    trail.sources.forEach((source) => sources.add(source));
  }
  for (const source of sources) {
    if (!config.data.sources[source]) {
      console.warn(`Source "${source}" is missing from config.data.sources: it is neither credited nor linked`);
    }
  }

  return {
    trails,
    byId: new Map(trails.map((t) => [t.id, t])),
    segments: { type: 'FeatureCollection', features: segments },
    lines: {
      type: 'FeatureCollection',
      features: trails.flatMap((trail) => typedLines(trail, segments)),
    },
    labels: {
      type: 'FeatureCollection',
      features: trails.map((trail) => ({
        type: 'Feature',
        geometry: { type: 'MultiLineString', coordinates: joinLines(trailLines[trail.id]) },
        properties: { trailId: trail.id, name: trail.name },
      })),
    },
    types: [...types].sort((a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b, 'fr')),
    sources: Object.keys(config.data.sources).filter((source) => sources.has(source)),
    bbox: trails.map((t) => t.bbox).reduce(unionBbox),
  };
}

export function longestFirst(kmByType: Map<string | null, number>): LengthByType {
  return [...kmByType].map(([type, lengthKm]) => ({ type, lengthKm })).sort((a, b) => b.lengthKm - a.lengthKm);
}

/** The continuous lines of a geometry. */
export function lineParts(geometry: LineGeometry): Position[][] {
  return geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
}

/** A trail's segments joined end to end, one feature per segment type found in the trail. */
function typedLines(trail: Trail, segments: SegmentFeature[]): Feature<MultiLineString, LineProperties>[] {
  const linesByType = new Map<string | null, Position[][]>();
  for (const id of trail.segmentIds) {
    const { geometry, properties } = segments[id];
    linesByType.set(properties.type, [...(linesByType.get(properties.type) ?? []), ...lineParts(geometry)]);
  }
  return [...linesByType].map(([type, lines]) => ({
    type: 'Feature',
    geometry: { type: 'MultiLineString', coordinates: joinLines(lines) },
    properties: {
      trailId: trail.id,
      type,
      typeColor: typeColor(type),
      trailColor: trail.color,
      dashed: isDashedType(type),
    },
  }));
}

/** Sharpest turn (degrees) with which a joined line goes on through a junction. */
const MAX_JUNCTION_TURN = 60;

/**
 * Joins lines end to end: through every point where exactly two of them meet, and through
 * junctions along the straightest branch (the other branches become lines of their own).
 */
function joinLines(lines: Position[][]): Position[][] {
  const key = (position: Position) => `${position[0]},${position[1]}`;
  const linesAt = new Map<string, number[]>();
  lines.forEach((line, index) => {
    for (const end of [line[0], line[line.length - 1]]) {
      const k = key(end);
      linesAt.set(k, [...(linesAt.get(k) ?? []), index]);
    }
  });

  const used = new Set<number>();
  // Appends lines to the end of `chain` until it reaches a dead end, or a junction with no branch straight enough.
  const extend = (chain: Position[]) => {
    for (;;) {
      const last = chain[chain.length - 1];
      const here = linesAt.get(key(last)) ?? [];
      let next = -1;
      let nextTurn = here.length > 2 ? MAX_JUNCTION_TURN : Infinity;
      for (const index of here) {
        if (used.has(index)) continue;
        const line = lines[index];
        const towards = key(line[0]) === key(last) ? line[1] : line[line.length - 2];
        const turn = turnAngle(chain[chain.length - 2], last, towards);
        if (turn < nextTurn) {
          next = index;
          nextTurn = turn;
        }
      }
      if (next === -1) return;
      used.add(next);
      const line = lines[next];
      chain.push(...(key(line[0]) === key(last) ? line.slice(1) : line.slice(0, -1).reverse()));
    }
  };

  const chains: Position[][] = [];
  lines.forEach((line, index) => {
    if (used.has(index) || line.length < 2) return;
    used.add(index);
    const chain = [...line];
    extend(chain);
    chain.reverse();
    extend(chain);
    chains.push(chain);
  });
  return chains;
}

/** Angle (degrees) between the directions a→b and b→c: 0 when going straight on. */
function turnAngle(a: Position, b: Position, c: Position): number {
  const scale = Math.cos((b[1] * Math.PI) / 180); // Degrees of longitude are shorter than degrees of latitude.
  const [x1, y1] = [(b[0] - a[0]) * scale, b[1] - a[1]];
  const [x2, y2] = [(c[0] - b[0]) * scale, c[1] - b[1]];
  return (Math.abs(Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2)) * 180) / Math.PI;
}

function unionBbox(a: BBox | BBox2D, b: BBox | BBox2D): BBox2D {
  // turf returns [w, s, (min alt), e, n, (max alt)] for 3D geometries.
  const [aw, as, ae, an] = to2D(a);
  const [bw, bs, be, bn] = to2D(b);
  return [Math.min(aw, bw), Math.min(as, bs), Math.max(ae, be), Math.max(an, bn)];
}

function to2D(b: BBox | BBox2D): BBox2D {
  return b.length === 6 ? [b[0], b[1], b[3], b[4]] : [b[0], b[1], b[2], b[3]];
}
