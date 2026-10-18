import {
  AttributionControl,
  FullscreenControl,
  GeolocateControl,
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  ScaleControl,
  type ExpressionSpecification,
  type MapGeoJSONFeature,
  type MapMouseEvent,
  type PointLike,
} from 'maplibre-gl';
import { config } from '../config';
import type { Trail, TrailDataset, TrailId } from '../data/trails';
import type { AppState, ColorBy, Store } from '../state/store';
import { BASEMAPS, LABEL_FONT, type Basemap } from './basemaps';
import { BasemapControl, ButtonControl } from './controls';
import { h } from '../ui/dom';
import { formatKm } from '../ui/format';
import { icons } from '../ui/icons';

const SOURCE = 'trails';
const LABEL_SOURCE = 'trails-labels';
const LAYER = {
  casing: 'trails-casing',
  line: 'trails-line',
  selectedCasing: 'trails-selected-casing',
  selectedLine: 'trails-selected-line',
  label: 'trails-label',
} as const;

/** Lowest trail layer: overlays meant to be drawn under the trails go before it. */
export const TRAILS_BOTTOM_LAYER = LAYER.casing;

/** Radius (px) around the pointer within which a trail counts as hit. */
const HOVER_TOLERANCE = 5;
const CLICK_TOLERANCE = 10;
const DIMMED_OPACITY = 0.3;
const FIT_PADDING = 48;

const isHovered: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];
const isDashed: ExpressionSpecification = ['boolean', ['get', 'dashed'], false];

/** Widths (px) of the trail lines and of their casing at the zooms of `WIDTH_ZOOMS`, interpolated in between. */
const WIDTH_ZOOMS = [9, 14, 18];
const WIDTHS = {
  line: [2, 4, 9],
  lineHovered: [3.5, 6, 12],
  casing: [3.5, 7, 14],
  casingHovered: [6, 10, 18],
  selectedLine: [4, 7, 14],
  selectedCasing: [7, 12, 20],
};

/**
 * Dashes of the dashed types (see `isDashedType`), from each zoom on (MapLibre switches patterns at whole zooms).
 * Lengths are in line widths, and the round caps add half a width to each end of a dash: [4, 4] draws 5-width dashes
 * and 3-width gaps. A line halves in length at each zoom out while its width barely changes: shorter dashes at low
 * zooms keep a few of them along a short line, like the ferry's crossing.
 */
const DASHES: readonly { zoom: number; pattern: number[] }[] = [
  { zoom: 0, pattern: [1, 3] },
  { zoom: 11, pattern: [2, 4] },
  { zoom: 13, pattern: [4, 4] },
];
/**
 * The casing of a dashed line is dashed too, with the same pattern in pixels: each dash is outlined, and the basemap
 * shows through the gaps, 2 line widths shorter than the pattern's. Dash lengths being in line widths, the casing's
 * dashes only line up with the line's while its width stays proportional to the line's: this ratio, instead of the
 * casing widths of `WIDTHS`. The casing's patterns are those of `DASHES` divided by it, whose total lengths must be
 * whole numbers: MapLibre stores the length of a data-driven dash pattern as an integer, which would shorten the
 * casing's and make its dashes drift.
 */
const DASHED_CASING_RATIO = 2;
const SOLID: ExpressionSpecification = ['literal', [1, 0]];

/** Dash pattern of the lines by zoom: that of `DASHES` for the dashed types, each length divided by `ratio`. */
function dashArray(ratio: number): ExpressionSpecification {
  const dashes = (pattern: number[]): ExpressionSpecification =>
    ['case', isDashed, ['literal', pattern.map((length) => length / ratio)], SOLID];
  const [first, ...next] = DASHES;
  return ['step', ['zoom'], dashes(first.pattern), ...next.flatMap(({ zoom, pattern }) => [zoom, dashes(pattern)])];
}

const lineDashArray = dashArray(1);
const casingDashArray = dashArray(DASHED_CASING_RATIO);

/** Width interpolated over the zoom, from the width at each zoom of `WIDTH_ZOOMS`. */
function widthByZoom(width: (index: number) => number | ExpressionSpecification): ExpressionSpecification {
  return ['interpolate', ['linear'], ['zoom'], ...WIDTH_ZOOMS.flatMap((zoom, index) => [zoom, width(index)])];
}

/** Width of the casing around a line: proportional to the line's when dashed (see `DASHED_CASING_RATIO`). */
function casingWidth(line: number, casing: number): ExpressionSpecification {
  return ['case', isDashed, line * DASHED_CASING_RATIO, casing];
}

/** Color of the trail lines: that of their segment type, or of their trail. */
function lineColor(colorBy: ColorBy): ExpressionSpecification {
  return ['get', colorBy === 'type' ? 'typeColor' : 'trailColor'];
}

const NO_SELECTION = -1;

export interface TrailMapOptions {
  basemap: Basemap;
  onBasemapChange?: (basemap: Basemap) => void;
}

export class TrailMap {
  readonly map: MapLibreMap;
  #basemap: Basemap;
  #popup: Popup | null = null;
  #popupTrailId: TrailId | null = null;

  constructor(
    container: HTMLElement,
    private readonly dataset: TrailDataset,
    private readonly store: Store<AppState>,
    private readonly options: TrailMapOptions,
  ) {
    this.#basemap = options.basemap;

    this.map = new MapLibreMap({
      container,
      style: this.#basemap.style,
      bounds: dataset.bbox,
      fitBoundsOptions: { padding: FIT_PADDING },
      // Map position in the URL (#map=zoom/lat/lng), to share a view.
      hash: 'map',
      attributionControl: false,
    });

    this.#addControls();

    // `style.load` fires on initial load and after every basemap change,
    // which wipes the added sources and layers: recreate them every time.
    this.map.on('style.load', () => {
      this.#addTrailLayers();
      this.#applyHover(null, this.store.state.hoveredTrailId);
      this.#applySelection(this.store.state.selectedTrailId);
    });

    this.map.on('mousemove', this.#onMouseMove);
    this.map.on('mouseout', () => this.store.set({ hoveredTrailId: null }));
    this.map.on('click', this.#onClick);

    store.subscribe((state, previous) => {
      if (state.hoveredTrailId !== previous.hoveredTrailId) {
        this.#applyHover(previous.hoveredTrailId, state.hoveredTrailId);
      }
      if (state.selectedTrailId !== previous.selectedTrailId) {
        this.#applySelection(state.selectedTrailId);
        if (state.selectedTrailId !== this.#popupTrailId) this.#closePopup();
      }
      if (state.colorBy !== previous.colorBy) this.#applyColorBy(state.colorBy);
      if (state.editingRoute !== previous.editingRoute) {
        this.#updateCursor();
        // A double click adds two waypoints: don't also zoom.
        if (state.editingRoute) this.map.doubleClickZoom.disable();
        else this.map.doubleClickZoom.enable();
      }
    });

    // The map must be resized whenever its container changes size (e.g. the sidebar).
    new ResizeObserver(() => this.map.resize()).observe(container);
  }

  get basemap(): Basemap {
    return this.#basemap;
  }

  setBasemap(basemap: Basemap): void {
    if (basemap.id === this.#basemap.id) return;
    this.#basemap = basemap;
    this.map.setStyle(basemap.style, { diff: false });
    this.options.onBasemapChange?.(basemap);
  }

  fitTrail(id: TrailId): void {
    const trail = this.dataset.byId.get(id);
    if (trail) this.map.fitBounds(trail.bbox, { padding: FIT_PADDING, maxZoom: 16 });
  }

  fitAll(): void {
    this.map.fitBounds(this.dataset.bbox, { padding: FIT_PADDING });
  }

  /** Returns the distinct trails under a screen point, from topmost to bottommost. */
  trailsAt(point: { x: number; y: number }, tolerance: number): Trail[] {
    if (!this.map.getLayer(LAYER.line)) return [];
    const box: [PointLike, PointLike] = [
      [point.x - tolerance, point.y - tolerance],
      [point.x + tolerance, point.y + tolerance],
    ];
    const features: MapGeoJSONFeature[] = this.map.queryRenderedFeatures(box, {
      layers: [LAYER.selectedLine, LAYER.line],
    });
    const ids = new Set<TrailId>(features.map((f) => f.properties.trailId as TrailId));
    return [...ids].map((id) => this.dataset.byId.get(id)!).filter(Boolean);
  }

  #addControls(): void {
    const map = this.map;
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(
      new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }),
      'top-right',
    );
    map.addControl(
      new FullscreenControl({ container: document.getElementById('app') ?? undefined }),
      'top-right',
    );
    map.addControl(
      new ButtonControl({ title: 'Voir toutes les pistes', icon: icons.home, onClick: () => this.fitAll() }),
      'top-right',
    );
    map.addControl(
      new BasemapControl(
        BASEMAPS,
        this.#basemap.id,
        (id) => {
          const basemap = BASEMAPS.find((b) => b.id === id);
          if (basemap) this.setBasemap(basemap);
        },
        [
          {
            label: 'Relief et courbes de niveau',
            checked: this.store.state.showRelief,
            onChange: (checked) => this.store.set({ showRelief: checked }),
          },
        ],
      ),
      'top-right',
    );
    map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
    // Set on the control rather than on the trail source, so the credit stays even when no trail is drawn.
    map.addControl(
      new AttributionControl({ compact: true, customAttribution: sourcesAttribution(this.dataset.sources) }),
      'bottom-right',
    );
  }

  #addTrailLayers(): void {
    const map = this.map;
    const { casing, labelText, labelHalo } = this.#basemap.theme;

    // Feature state (hover) is per trail: shared by its lines of every type.
    // Lines are colored by segment type or by trail (`AppState.colorBy`): each line holds both colors.
    map.addSource(SOURCE, { type: 'geojson', data: this.dataset.lines, promoteId: 'trailId' });
    map.addSource(LABEL_SOURCE, { type: 'geojson', data: this.dataset.labels });

    // Trails are drawn above roads, but below the basemap's final block of labels.
    // (Some styles have labels interleaved further down, under the roads: those are ignored.)
    const styleLayers = map.getStyle().layers;
    let insertIndex = styleLayers.length;
    while (insertIndex > 0 && styleLayers[insertIndex - 1].type === 'symbol') insertIndex--;
    const beforeId = styleLayers[insertIndex]?.id;

    map.addLayer(
      {
        id: LAYER.casing,
        type: 'line',
        source: SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casing,
          'line-width': widthByZoom((i) => [
            'case', isHovered,
            casingWidth(WIDTHS.lineHovered[i], WIDTHS.casingHovered[i]),
            casingWidth(WIDTHS.line[i], WIDTHS.casing[i]),
          ]),
          'line-opacity': 1,
          'line-dasharray': casingDashArray,
        },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: LAYER.line,
        type: 'line',
        source: SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': lineColor(this.store.state.colorBy),
          'line-width': widthByZoom((i) => ['case', isHovered, WIDTHS.lineHovered[i], WIDTHS.line[i]]),
          'line-opacity': 1,
          'line-dasharray': lineDashArray,
        },
      },
      beforeId,
    );

    // Selected trail: drawn on top of the others, thicker.
    map.addLayer(
      {
        id: LAYER.selectedCasing,
        type: 'line',
        source: SOURCE,
        filter: ['==', ['get', 'trailId'], NO_SELECTION],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casing,
          'line-width': widthByZoom((i) => casingWidth(WIDTHS.selectedLine[i], WIDTHS.selectedCasing[i])),
          'line-dasharray': casingDashArray,
        },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: LAYER.selectedLine,
        type: 'line',
        source: SOURCE,
        filter: ['==', ['get', 'trailId'], NO_SELECTION],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': lineColor(this.store.state.colorBy),
          'line-width': widthByZoom((i) => WIDTHS.selectedLine[i]),
          'line-dasharray': lineDashArray,
        },
      },
      beforeId,
    );

    map.addLayer({
      id: LAYER.label,
      type: 'symbol',
      source: LABEL_SOURCE,
      minzoom: 12,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 400,
        'text-field': ['get', 'name'],
        'text-font': LABEL_FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 16, 14],
        'text-offset': [0, -1],
        'text-max-angle': 30,
      },
      paint: {
        'text-color': labelText,
        'text-halo-color': labelHalo,
        'text-halo-width': 1.5,
      },
    });
  }

  #applyHover(previous: TrailId | null, current: TrailId | null): void {
    if (!this.map.getSource(SOURCE)) return;
    this.#setTrailState(previous, { hover: false });
    this.#setTrailState(current, { hover: true });
    this.#updateCursor();
  }

  #updateCursor(): void {
    const { editingRoute, hoveredTrailId } = this.store.state;
    this.map.getCanvas().style.cursor = editingRoute ? 'crosshair' : hoveredTrailId === null ? '' : 'pointer';
  }

  #applyColorBy(colorBy: ColorBy): void {
    if (!this.map.getLayer(LAYER.line)) return;
    this.map.setPaintProperty(LAYER.line, 'line-color', lineColor(colorBy));
    this.map.setPaintProperty(LAYER.selectedLine, 'line-color', lineColor(colorBy));
  }

  #applySelection(selected: TrailId | null): void {
    const map = this.map;
    if (!map.getLayer(LAYER.line)) return;

    const filter: ExpressionSpecification = ['==', ['get', 'trailId'], selected ?? NO_SELECTION];
    map.setFilter(LAYER.selectedCasing, filter);
    map.setFilter(LAYER.selectedLine, filter);

    // The selected trail is drawn by its own layers only: dimmed underneath, its dashes would show through their gaps.
    const opacity: number | ExpressionSpecification = selected === null ? 1 : ['case', filter, 0, DIMMED_OPACITY];
    map.setPaintProperty(LAYER.line, 'line-opacity', opacity);
    map.setPaintProperty(LAYER.casing, 'line-opacity', opacity);
    map.setPaintProperty(
      LAYER.label,
      'text-opacity',
      selected === null ? 1 : ['case', ['==', ['get', 'trailId'], selected], 1, DIMMED_OPACITY],
    );
  }

  #setTrailState(id: TrailId | null, state: Record<string, unknown>): void {
    if (id !== null) this.map.setFeatureState({ source: SOURCE, id }, state);
  }

  // While the route is edited, the map pointer belongs to `RouteOverlay`.
  #onMouseMove = (event: MapMouseEvent) => {
    if (this.store.state.editingRoute) return;
    const [trail] = this.trailsAt(event.point, HOVER_TOLERANCE);
    this.store.set({ hoveredTrailId: trail?.id ?? null });
  };

  #onClick = (event: MapMouseEvent) => {
    if (this.store.state.editingRoute) return;
    const trails = this.trailsAt(event.point, CLICK_TOLERANCE);
    if (trails.length === 0) {
      this.store.set({ selectedTrailId: null });
      return;
    }
    // Prefer the trail highlighted under the pointer; the others are listed in the popup.
    const trail = trails.find((t) => t.id === this.store.state.hoveredTrailId) ?? trails[0];
    this.#openPopup(trail, trails, event.lngLat);
    this.store.set({ selectedTrailId: trail.id });
  };

  #openPopup(trail: Trail, trailsHere: Trail[], lngLat: MapMouseEvent['lngLat']): void {
    const others = trailsHere.filter((t) => t.id !== trail.id);

    const content = h(
      'div',
      { class: 'trail-popup__content' },
      h(
        'div',
        { class: 'trail-popup__title' },
        h('span', { class: 'swatch', style: `--swatch: ${trail.color}` }),
        h('strong', {}, trail.name),
      ),
      h('div', { class: 'trail-popup__meta' }, formatKm(trail.lengthKm)),
      others.length > 0 &&
        h(
          'div',
          { class: 'trail-popup__others' },
          h('span', {}, 'Aussi à cet endroit :'),
          ...others.map((other) => {
            const button = h(
              'button',
              { type: 'button', class: 'link-button' },
              h('span', { class: 'swatch', style: `--swatch: ${other.color}` }),
              other.name,
            );
            button.addEventListener('click', () => {
              this.#openPopup(other, trailsHere, lngLat);
              this.store.set({ selectedTrailId: other.id });
            });
            return button;
          }),
        ),
    );

    this.#popupTrailId = trail.id;
    if (!this.#popup) {
      // closeOnClick disabled: clicking an empty spot closes the popup through deselection instead.
      this.#popup = new Popup({ className: 'trail-popup', maxWidth: '280px', closeOnClick: false, focusAfterOpen: false });
      this.#popup.on('close', () => {
        this.#popup = null;
        this.#popupTrailId = null;
      });
      this.#popup.setLngLat(lngLat).setDOMContent(content).addTo(this.map);
    } else {
      this.#popup.setLngLat(lngLat).setDOMContent(content);
    }
  }

  #closePopup(): void {
    this.#popup?.remove();
  }
}

/** Credit for the map's attribution: the producer of each source, as their licence requires. */
function sourcesAttribution(sources: string[]): string | undefined {
  const link = (url: string, text: string) => `<a href="${url}" target="_blank">${text}</a>`;
  const producers = sources.flatMap((code) => {
    const source = config.data.sources[code];
    return source ? [link(source.url, source.name)] : [];
  });
  if (producers.length === 0) return undefined;
  const { licence } = config.data;
  return (
    `Réseau cyclable : ${new Intl.ListFormat('fr').format(producers)}, ` +
    `${link(licence.url, licence.name)} (données filtrées et corrigées)`
  );
}
