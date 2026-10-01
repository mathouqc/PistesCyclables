# Pistes cyclables

Interactive map of bike trails, built with [Vite](https://vite.dev), TypeScript and [MapLibre GL JS](https://maplibre.org).
The code is in English; the user interface is in French.

## Getting started

```bash
npm install
npm run dev       # development server: http://localhost:5173
npm run build     # type check + static build into dist/
npm run preview   # serves the dist/ build locally
```

The contents of `dist/` are a static site (relative paths): they can be dropped as-is on any host (GitHub Pages, Netlify, a web server, etc.).
The site must be served over HTTP; opening `index.html` straight from disk (`file://`) does not work.

## Data

The file `public/data/Pistes-cyclables-v2.geojson` is loaded at startup. Properties read (see `src/config.ts`):

| Property | Role                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------ |
| `ROUTE`  | Trail name, and grouping: features sharing the same value form a single trail (see below).             |

`LONGUEUR` is not read: lengths are computed from the geometry.

Supported geometries: `LineString` and `MultiLineString`, in WGS84.

### Source and licence

`Pistes-cyclables-v2.geojson` is adapted (filtered and corrected) from the
[Réseau cyclable](https://www.donneesquebec.ca/recherche/dataset/vque_24) dataset by Ville de Québec,
published on Données Québec under the [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) licence.
The modified file stays under CC BY 4.0. It is not an official Ville de Québec product and is not endorsed by the City.
The credit shown on the map is set in `config.data.attribution`.

## Structure

```
src/
  config.ts             Title, data URL, properties, color palette
  main.ts               Entry point: loads the data and wires everything together
  data/trails.ts        Parses the GeoJSON → Trail / segment model
  state/store.ts        Shared state (hovered trail, selected trail)
  map/TrailMap.ts       Map: layers, hover, click, popup, fitting bounds
  map/basemaps.ts       Available basemaps
  map/controls.ts       Custom controls (basemap picker, overview)
  map/maplibreWorker.ts Hooks up the MapLibre worker with Vite
  ui/Sidebar.ts         List, search, sort and trail details
  ui/icons.ts           Icon registry (imports the SVG files below)
  assets/icons/*.svg    UI icons
  styles/main.css
```

The map and the sidebar don't know about each other: they both read and update the same `store`,
which keeps them in sync (hovering a trail on the map highlights it in the list, and vice versa).

## Model: trails and segments

Each GeoJSON feature becomes a **segment** (with a numeric `id`, required by MapLibre's `feature-state`).
Segments are grouped into **trails** (`Trail`) by their `ROUTE` value (a feature without one forms its own trail).
Hover, click and selection act on the whole trail.

## Planned features

- **Segments by trail type**: add a property (e.g. `type`) to the features;
  the `trails-line` color in `TrailMap.ts` can then change from `['get', 'color']` to a `match` expression on the type.
- **Elevation profile**: add a `raster-dem` source (terrain can be queried with `map.queryTerrainElevation`),
  or store the elevation directly in the coordinates (`[lng, lat, alt]`), then sample along the trail.
- **Routing**: `@turf/nearest-point-on-line` can snap clicked points to the trails;
  map clicks are all handled in `TrailMap#onClick`.
