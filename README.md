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

The file `public/data/Piste-cyclables.geojson` is loaded at startup. Properties read (see `src/config.ts`):

| Property  | Role                                                                                         |
| --------- | -------------------------------------------------------------------------------------------- |
| `Name`    | Trail name.                                                                                  |
| `groupId` | *Optional.* Features sharing the same value form a single trail (see below).                 |

Supported geometries: `LineString` and `MultiLineString`, in WGS84.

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
Segments are grouped into **trails** (`Trail`): today one feature = one trail,
but if features share a `groupId`, they form a single trail. Hover, click and selection
then act on the whole group.

## Planned features

- **Segments by trail type**: add a property (e.g. `type`) to the features and a shared `groupId`;
  the `trails-line` color in `TrailMap.ts` can then change from `['get', 'color']` to a `match` expression on the type.
- **Elevation profile**: add a `raster-dem` source (terrain can be queried with `map.queryTerrainElevation`),
  or store the elevation directly in the coordinates (`[lng, lat, alt]`), then sample along the trail.
- **Routing**: `@turf/nearest-point-on-line` can snap clicked points to the trails;
  map clicks are all handled in `TrailMap#onClick`.
