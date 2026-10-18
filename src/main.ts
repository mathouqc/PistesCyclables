import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/main.css';
import './map/maplibreWorker';

import { config } from './config';
import { loadTrails } from './data/trails';
import { BASEMAPS, getBasemap } from './map/basemaps';
import { ReliefOverlay } from './map/ReliefOverlay';
import { RouteOverlay } from './map/RouteOverlay';
import { TRAILS_BOTTOM_LAYER, TrailMap } from './map/TrailMap';
import { buildNetwork, findRoute, snapToNetwork, summarizeNetwork, type Network } from './routing/network';
import { RoutePlanner } from './routing/planner';
import { createAppStore } from './state/store';
import { Sidebar } from './ui/Sidebar';

const BASEMAP_STORAGE_KEY = 'pistes-cyclables:basemap';
const RELIEF_STORAGE_KEY = 'pistes-cyclables:relief';
const COLOR_BY_STORAGE_KEY = 'pistes-cyclables:color-by';

async function main(): Promise<void> {
  const mapContainer = document.getElementById('map')!;
  const sidebarRoot = document.getElementById('sidebar')!;
  const status = document.getElementById('map-status')!;

  document.title = `${config.title} — ${config.subtitle}`;

  let dataset;
  try {
    dataset = await loadTrails(config.data.url);
  } catch (error) {
    console.error(error);
    status.textContent = `Erreur : ${error instanceof Error ? error.message : String(error)}`;
    status.classList.add('map-status--error');
    return;
  }
  status.hidden = true;

  const store = createAppStore();
  store.set({
    showRelief: readStorage(RELIEF_STORAGE_KEY) === 'true',
    // Without types in the data, the lines can only be colored by trail.
    colorBy: readStorage(COLOR_BY_STORAGE_KEY) === 'trail' || dataset.types.length === 0 ? 'trail' : 'type',
  });
  store.subscribe((state, previous) => {
    if (state.showRelief !== previous.showRelief) writeStorage(RELIEF_STORAGE_KEY, String(state.showRelief));
    if (state.colorBy !== previous.colorBy) writeStorage(COLOR_BY_STORAGE_KEY, state.colorBy);
  });
  const network = buildNetwork(dataset.segments.features, config.routing);
  logNetworkSummary(network);
  const planner = new RoutePlanner(store, network);

  const trailMap = new TrailMap(mapContainer, dataset, store, {
    basemap: getBasemap(readStorage(BASEMAP_STORAGE_KEY)) ?? getBasemap(config.defaultBasemap) ?? BASEMAPS[0],
    onBasemapChange: (basemap) => writeStorage(BASEMAP_STORAGE_KEY, basemap.id),
  });
  new RouteOverlay(trailMap.map, store, planner, TRAILS_BOTTOM_LAYER);
  new ReliefOverlay(trailMap.map, store, () => trailMap.basemap.theme, TRAILS_BOTTOM_LAYER);

  new Sidebar(sidebarRoot, dataset, store, {
    onTrailActivate: (id) => {
      store.set({ selectedTrailId: id });
      trailMap.fitTrail(id);
    },
    onTrailFocus: (id) => trailMap.fitTrail(id),
    onWaypointRemove: (index) => planner.removeWaypoint(index),
    onRouteEdit: (editing) => planner.setEditing(editing),
    onRouteClear: () => planner.clear(),
    onRouteClose: () => planner.close(),
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (store.state.editingRoute) planner.setEditing(false);
    else store.set({ selectedTrailId: null });
  });

  // Handy access from the browser console during development.
  if (import.meta.env.DEV) {
    Object.assign(window, { trailMap, store, dataset, network, planner, findRoute, snapToNetwork });
  }
}

/** Reports in the console how well the trails connect, to spot data problems (gaps, isolated segments). */
function logNetworkSummary(network: Network): void {
  const { nodeCount, edgeCount, components, deadEnds } = summarizeNetwork(network);
  // Source and id in that source (e.g. "VDQ 65"), else the index in the file.
  const sourceId = (segmentId: number) => {
    const { source, sourceId: id } = network.segments[segmentId].properties;
    if (id === null) return `#${segmentId}`;
    return source ? `${source} ${id}` : id;
  };
  const listIds = (segmentIds: number[]) => {
    const shown = segmentIds.slice(0, 8).map(sourceId).join(', ');
    return segmentIds.length > 8 ? `${shown}, …` : shown;
  };
  const position = ([lng, lat]: [number, number]) => `${lat.toFixed(6)}, ${lng.toFixed(6)}`;

  console.groupCollapsed(
    `Routing network: ${components.length} connected part(s), ${network.bridgedGaps.length} gap(s) bridged ` +
      `(snapToleranceM = ${network.snapToleranceM}), ${deadEnds.length} dead end(s), ${nodeCount} nodes, ${edgeCount} edges`,
  );
  console.table(
    components.map(({ segmentIds, lengthKm }) => ({
      segments: segmentIds.length,
      km: Number(lengthKm.toFixed(3)),
      ids: listIds(segmentIds),
    })),
  );
  if (network.bridgedGaps.length > 0) {
    console.log('Gaps bridged by snapping:');
    console.table(
      network.bridgedGaps.map(({ distanceM, segmentIds: [from, to], at }) => ({
        meters: Number(distanceM.toFixed(2)),
        from: sourceId(from),
        to: sourceId(to),
        'lat, lng': position(at),
      })),
    );
  }
  console.log('Dead ends (lat, lng):', deadEnds.map(position));
  console.groupEnd();

  if (components.length > 1) {
    console.warn(
      `The routing network is split into ${components.length} parts: no route can go from one to another ` +
        '(see the table above; segment ids are those of the source file).',
    );
  }
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (private browsing, etc.): the choice just won't be remembered.
  }
}

void main();
