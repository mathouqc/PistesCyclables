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
| `TYPE`   | *Optional.* Type of bike path: `Piste cyclable` is drawn solid, any other type dashed, no type solid.  |

`LONGUEUR` is not read: lengths are computed from the geometry. The solid types are listed in `config.data.solidTypes`.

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
  data/trails.ts        Parses the GeoJSON → Trail / segment model, label lines
  state/store.ts        Shared state (hovered trail, selected trail)
  map/TrailMap.ts       Map: layers, hover, click, popup, fitting bounds
  map/basemaps.ts       Available basemaps
  map/controls.ts       Custom controls (basemap picker, overview)
  map/maplibreWorker.ts Hooks up the MapLibre worker with Vite
  ui/Sidebar.ts         Legend, list, search, sort and trail details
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

Segments stay separate on the map, so that each one can be solid or dashed according to its own type
(data-driven `line-dasharray`; the casing underneath stays solid and shows through the gaps).

**Labels** use a separate source: each trail's segments are joined end to end into long lines
(`joinLines` in `data/trails.ts`, going straight on through junctions), because a line label is placed
on each line separately and most segments are too short to hold the name.

## Planned features

- **Elevation profile**: add a `raster-dem` source (terrain can be queried with `map.queryTerrainElevation`),
  or store the elevation directly in the coordinates (`[lng, lat, alt]`), then sample along the trail.
- **Routing**: `@turf/nearest-point-on-line` can snap clicked points to the trails;
  map clicks are all handled in `TrailMap#onClick`.
