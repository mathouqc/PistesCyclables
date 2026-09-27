import type { BBox, Feature, FeatureCollection, LineString, MultiLineString } from 'geojson';
import turfBbox from '@turf/bbox';
import turfLength from '@turf/length';
import { config } from '../config';

export type TrailId = number;
export type BBox2D = [west: number, south: number, east: number, north: number];

type LineGeometry = LineString | MultiLineString;

/** Properties of a segment as rendered on the map. */
export interface SegmentProperties {
  /** Trail the segment belongs to: used to group segments on click. */
  trailId: TrailId;
  name: string;
  color: string;
  lengthKm: number;
}

/** A segment is a feature of the source GeoJSON, with a numeric id (required by `feature-state`). */
export type SegmentFeature = Feature<LineGeometry, SegmentProperties> & { id: number };

/** A trail groups one or more segments. */
export interface Trail {
  id: TrailId;
  name: string;
  color: string;
  lengthKm: number;
  /** Number of continuous lines (a MultiLineString counts as several). */
  partCount: number;
  bbox: BBox2D;
  segmentIds: number[];
}

export interface TrailDataset {
  trails: Trail[];
  byId: Map<TrailId, Trail>;
  segments: FeatureCollection<LineGeometry, SegmentProperties>;
  bbox: BBox2D;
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

    let trail = trailByKey.get(key);
    if (!trail) {
      const id = trails.length;
      trail = {
        id,
        name,
        color: config.palette[id % config.palette.length],
        lengthKm: 0,
        partCount: 0,
        bbox: [Infinity, Infinity, -Infinity, -Infinity],
        segmentIds: [],
      };
      trails.push(trail);
      trailByKey.set(key, trail);
    }

    const lengthKm = turfLength(feature, { units: 'kilometers' });
    const segment: SegmentFeature = {
      type: 'Feature',
      id: segments.length,
      geometry,
      properties: { trailId: trail.id, name: trail.name, color: trail.color, lengthKm },
    };

    segments.push(segment);
    trail.segmentIds.push(segment.id);
    trail.lengthKm += lengthKm;
    trail.partCount += geometry.type === 'MultiLineString' ? geometry.coordinates.length : 1;
    trail.bbox = unionBbox(trail.bbox, turfBbox(segment));
  });

  if (trails.length === 0) {
    throw new Error('Le fichier ne contient aucun tracé (LineString ou MultiLineString).');
  }

  return {
    trails,
    byId: new Map(trails.map((t) => [t.id, t])),
    segments: { type: 'FeatureCollection', features: segments },
    bbox: trails.map((t) => t.bbox).reduce(unionBbox),
  };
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
