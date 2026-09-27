import { setWorkerUrl } from 'maplibre-gl';
// MapLibre 6 looks for its worker next to its own module, which the bundler doesn't follow
// ("Worker failed to load" error). So Vite bundles the worker and we hand its URL to MapLibre.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(workerUrl);
