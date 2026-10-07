import mlcontour from 'maplibre-contour';
import { addProtocol, type ExpressionSpecification, type Map as MapLibreMap } from 'maplibre-gl';
import { config } from '../config';
import type { AppState, Store } from '../state/store';
import { SMALL_LABEL_FONT, type BasemapTheme } from './basemaps';

const DEM_SOURCE = 'relief-dem';
const CONTOUR_SOURCE = 'relief-contours';
const LAYER = {
  hillshade: 'relief-hillshade',
  contourLine: 'relief-contour-line',
  contourLabel: 'relief-contour-label',
} as const;

/** Basemap layers that stay above the relief: roads, buildings, airports (and every label). */
const ABOVE_RELIEF_SOURCE_LAYERS = new Set(['transportation', 'building', 'aeroway']);

/** Contour lines get `level` 1 on multiples of the major spacing, 0 otherwise. */
const isMajor: ExpressionSpecification = ['>', ['get', 'level'], 0];

/**
 * Relief over the basemap, shown while `showRelief` is set in the store: hillshade, and contour lines
 * computed in the browser (maplibre-contour) from the same terrain tiles.
 */
export class ReliefOverlay {
  /** Fetches and caches the terrain tiles for both sources, and turns them into contour lines in a web worker. */
  #dem = new mlcontour.DemSource({
    url: config.relief.demUrl,
    encoding: 'terrarium',
    maxzoom: config.relief.demMaxZoom,
    worker: true,
  });

  constructor(
    private readonly map: MapLibreMap,
    private readonly store: Store<AppState>,
    /** Theme of the current basemap. */
    private readonly theme: () => BasemapTheme,
    /** Contour labels are drawn under this layer, above the basemap's roads. */
    private readonly labelsBeforeLayerId: string,
  ) {
    addProtocol(this.#dem.sharedDemProtocolId, this.#dem.sharedDemProtocolV4);
    addProtocol(this.#dem.contourProtocolId, this.#dem.contourProtocolV4);

    // Same as the trail layers: a basemap change wipes these layers, so recreate them.
    // While hidden, the layers don't load any tile.
    map.on('style.load', () => this.#addLayers());

    store.subscribe((state, previous) => {
      if (state.showRelief === previous.showRelief || !map.getLayer(LAYER.hillshade)) return;
      for (const id of Object.values(LAYER)) map.setLayoutProperty(id, 'visibility', visibility(state.showRelief));
    });
  }

  #addLayers(): void {
    const map = this.map;
    const { relief, labelHalo } = this.theme();
    const layout = { visibility: visibility(this.store.state.showRelief) };

    map.addSource(DEM_SOURCE, {
      type: 'raster-dem',
      tiles: [this.#dem.sharedDemProtocolUrl],
      encoding: 'terrarium',
      tileSize: config.relief.demTileSize,
      maxzoom: config.relief.demMaxZoom,
      attribution: config.relief.attribution,
    });
    map.addSource(CONTOUR_SOURCE, {
      type: 'vector',
      tiles: [
        this.#dem.contourProtocolUrl({
          thresholds: Object.fromEntries(
            Object.entries(config.relief.contourThresholds).map(([zoom, spacing]) => [zoom, [...spacing]]),
          ),
          // Each contour tile is computed from a quarter of the terrain tile one zoom below: fewer, smoother tiles.
          overzoom: 1,
        }),
      ],
      maxzoom: config.relief.demMaxZoom,
    });

    // Over the ground (land use, water), under the roads.
    const groundTopId = map
      .getStyle()
      .layers.find(
        (layer) =>
          layer.type === 'symbol' ||
          ('source-layer' in layer && ABOVE_RELIEF_SOURCE_LAYERS.has(layer['source-layer'] ?? '')),
      )?.id;

    map.addLayer(
      {
        id: LAYER.hillshade,
        type: 'hillshade',
        source: DEM_SOURCE,
        layout,
        paint: {
          'hillshade-exaggeration': 0.5,
          'hillshade-shadow-color': relief.shadow,
          'hillshade-highlight-color': relief.highlight,
          'hillshade-accent-color': relief.shadow,
        },
      },
      groundTopId,
    );
    map.addLayer(
      {
        id: LAYER.contourLine,
        type: 'line',
        source: CONTOUR_SOURCE,
        'source-layer': 'contours',
        layout: { ...layout, 'line-join': 'round' },
        paint: {
          'line-color': relief.contour,
          'line-width': ['case', isMajor, 1.2, 0.7],
          'line-opacity': ['case', isMajor, 0.9, 0.6],
        },
      },
      groundTopId,
    );
    map.addLayer(
      {
        id: LAYER.contourLabel,
        type: 'symbol',
        source: CONTOUR_SOURCE,
        'source-layer': 'contours',
        filter: isMajor,
        layout: {
          ...layout,
          'symbol-placement': 'line',
          'text-field': ['concat', ['number-format', ['get', 'ele'], {}], ' m'],
          'text-font': SMALL_LABEL_FONT,
          'text-size': 11,
          // Lidar contours wind a lot: a tighter angle leaves most of them unlabeled.
          'text-max-angle': 50,
        },
        paint: {
          'text-color': relief.contour,
          'text-halo-color': labelHalo,
          'text-halo-width': 1.5,
        },
      },
      map.getLayer(this.labelsBeforeLayerId) ? this.labelsBeforeLayerId : undefined,
    );
  }
}

function visibility(visible: boolean): 'visible' | 'none' {
  return visible ? 'visible' : 'none';
}
