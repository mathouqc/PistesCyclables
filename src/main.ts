import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/main.css';
import './map/maplibreWorker';

import { config } from './config';
import { loadTrails } from './data/trails';
import { BASEMAPS, getBasemap } from './map/basemaps';
import { TrailMap } from './map/TrailMap';
import { createAppStore } from './state/store';
import { Sidebar } from './ui/Sidebar';

const BASEMAP_STORAGE_KEY = 'pistes-cyclables:basemap';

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

  const trailMap = new TrailMap(mapContainer, dataset, store, {
    basemap: getBasemap(readStorage(BASEMAP_STORAGE_KEY)) ?? getBasemap(config.defaultBasemap) ?? BASEMAPS[0],
    onBasemapChange: (basemap) => writeStorage(BASEMAP_STORAGE_KEY, basemap.id),
  });

  new Sidebar(sidebarRoot, dataset, store, {
    onTrailActivate: (id) => {
      store.set({ selectedTrailId: id });
      trailMap.fitTrail(id);
    },
    onTrailFocus: (id) => trailMap.fitTrail(id),
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) store.set({ selectedTrailId: null });
  });

  // Handy access from the browser console during development.
  if (import.meta.env.DEV) Object.assign(window, { trailMap, store, dataset });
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
