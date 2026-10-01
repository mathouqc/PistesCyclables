import {
  MapTouchEvent,
  Marker,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type MapMouseEvent,
  type Point,
} from 'maplibre-gl';
import type { FeatureCollection, LineString } from 'geojson';
import { config } from '../config';
import type { LngLat, NetworkPoint } from '../routing/network';
import type { RoutePlanner } from '../routing/planner';
import type { AppState, Store } from '../state/store';
import { ButtonControl } from './controls';
import { h } from '../ui/dom';
import { waypointLetter, waypointRole } from '../ui/format';
import { icons } from '../ui/icons';

const SOURCE = 'route';
const LAYER = 'route-line';

/** Distance (px) the pointer must move, pressed on the route, before it drags the route. */
const DRAG_THRESHOLD = 4;

/**
 * The route on the map: the button that toggles editing, the waypoint markers and the computed route.
 * While the route is edited, a click adds a waypoint at the end of the route, a marker can be dragged
 * to move its waypoint, and dragging the route adds a waypoint to the leg dragged. Otherwise the route is only shown.
 */
export class RouteOverlay {
  #button: ButtonControl;
  /** One marker per waypoint, in order: reused from one change of the waypoints to the next. */
  #markers: Marker[] = [];
  /** Follows the pointer while the route is dragged. */
  #dragMarker: Marker;
  /** Route pressed: it is dragged once the pointer has moved far enough. */
  #drag: { leg: number; start: Point; moved: boolean } | null = null;
  /** Set when a drag of the route ends, so that the click the map may see then doesn't also add a waypoint. */
  #ignoreClick = false;

  constructor(
    private readonly map: MapLibreMap,
    private readonly store: Store<AppState>,
    private readonly planner: RoutePlanner,
    /** The route is drawn as a wide band under this layer, so the trails' own style stays visible. */
    private readonly beforeLayerId: string,
  ) {
    this.#button = new ButtonControl({
      title: 'Itinéraire',
      icon: icons.route,
      pressed: store.state.editingRoute,
      onClick: () => planner.setEditing(!store.state.editingRoute),
    });
    map.addControl(this.#button, 'top-right');

    this.#dragMarker = new Marker({
      element: h('div', { class: 'route-marker route-marker--drag', style: `--route-color: ${config.routing.color}` }),
    });

    // Same as the trail layers: a basemap change wipes the route layer, so recreate it.
    map.on('style.load', () => this.#addRouteLayer());
    map.on('click', this.#onClick);
    map.on('mousedown', this.#onPress);
    map.on('touchstart', this.#onPress);
    map.on('mousemove', this.#onPointerMove);
    map.on('touchmove', this.#onPointerMove);
    map.on('mouseup', this.#onRelease);
    map.on('touchend', this.#onRelease);
    map.on('touchcancel', this.#endDrag);
    // The map doesn't see a release outside of it, which cancels the drag.
    document.addEventListener('mouseup', this.#endDrag);

    store.subscribe((state, previous) => {
      if (state.editingRoute !== previous.editingRoute) {
        this.#button.setPressed(state.editingRoute);
        for (const marker of this.#markers) setDraggable(marker, state.editingRoute);
      }
      if (state.waypoints !== previous.waypoints) this.#placeMarkers(state.waypoints);
      if (state.routeLegs !== previous.routeLegs) {
        this.map.getSource<GeoJSONSource>(SOURCE)?.setData(this.#routeData());
      }
    });
  }

  #placeMarkers(waypoints: readonly NetworkPoint[]): void {
    waypoints.forEach((waypoint, index) => {
      const marker = this.#markers[index] ?? this.#addMarker(waypoint.position);
      marker.setLngLat(waypoint.position);
      const element = marker.getElement();
      const role = waypointRole(index, waypoints.length);
      element.textContent = waypointLetter(index);
      element.title = role;
      element.setAttribute('aria-label', role);
    });
    for (const marker of this.#markers.splice(waypoints.length)) marker.remove();
  }

  #addMarker(position: LngLat): Marker {
    const element = h('div', { class: 'route-marker', style: `--route-color: ${config.routing.color}` });
    // A click on a marker must not also reach the map (which would add a waypoint).
    element.addEventListener('click', (event) => event.stopPropagation());
    const marker = new Marker({ element }).setLngLat(position).addTo(this.map);
    setDraggable(marker, this.store.state.editingRoute);
    marker.on('dragend', () => {
      this.planner.moveWaypoint(this.#markers.indexOf(marker), marker.getLngLat().toArray());
    });
    this.#markers.push(marker);
    return marker;
  }

  #addRouteLayer(): void {
    const map = this.map;
    map.addSource(SOURCE, { type: 'geojson', data: this.#routeData() });
    map.addLayer(
      {
        id: LAYER,
        type: 'line',
        source: SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': config.routing.color,
          'line-opacity': 0.45,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 12, 14, 20, 18, 36],
        },
      },
      map.getLayer(this.beforeLayerId) ? this.beforeLayerId : undefined,
    );
  }

  /** One line per leg that the network connects, with the leg's index. */
  #routeData(): FeatureCollection<LineString, { leg: number }> {
    return {
      type: 'FeatureCollection',
      features: this.store.state.routeLegs.flatMap((route, leg) =>
        route
          ? [{ type: 'Feature', properties: { leg }, geometry: { type: 'LineString', coordinates: route.coordinates } }]
          : [],
      ),
    };
  }

  /** Index of the leg drawn at a point of the map, if any. */
  #legAt(point: Point): number | null {
    if (!this.map.getLayer(LAYER)) return null;
    const [feature] = this.map.queryRenderedFeatures(point, { layers: [LAYER] });
    return feature ? Number(feature.properties.leg) : null;
  }

  #onClick = (event: MapMouseEvent) => {
    if (!this.store.state.editingRoute || this.#ignoreClick) return;
    this.planner.addWaypoint(event.lngLat.toArray());
  };

  #onPress = (event: MapMouseEvent | MapTouchEvent) => {
    this.#ignoreClick = false;
    if (!this.store.state.editingRoute || (event instanceof MapTouchEvent && event.points.length !== 1)) return;
    // A press on a marker (lying on the route) drags the marker, not the route.
    if (event.originalEvent.target !== this.map.getCanvas()) return;
    const leg = this.#legAt(event.point);
    if (leg === null) return;
    event.preventDefault(); // Keeps the map from panning: the pointer drags the route instead.
    this.#drag = { leg, start: event.point, moved: false };
  };

  #onPointerMove = (event: MapMouseEvent | MapTouchEvent) => {
    if (!this.store.state.editingRoute) return;
    const canvas = this.map.getCanvas();
    const drag = this.#drag;
    if (!drag) {
      if (event.type === 'mousemove') canvas.style.cursor = this.#legAt(event.point) === null ? 'crosshair' : 'grab';
      return;
    }
    if (!drag.moved && event.point.dist(drag.start) < DRAG_THRESHOLD) return;
    this.#dragMarker.setLngLat(event.lngLat);
    if (!drag.moved) this.#dragMarker.addTo(this.map);
    drag.moved = true;
    canvas.style.cursor = 'grabbing';
  };

  #onRelease = (event: MapMouseEvent | MapTouchEvent) => {
    const drag = this.#endDrag();
    if (!drag?.moved || !this.store.state.editingRoute) return;
    this.#ignoreClick = true;
    this.map.getCanvas().style.cursor = 'grab';
    this.planner.insertWaypoint(drag.leg + 1, event.lngLat.toArray());
  };

  #endDrag = () => {
    const drag = this.#drag;
    this.#drag = null;
    this.#dragMarker.remove();
    return drag;
  };
}

function setDraggable(marker: Marker, draggable: boolean): void {
  marker.setDraggable(draggable);
  marker.getElement().classList.toggle('route-marker--draggable', draggable);
}
