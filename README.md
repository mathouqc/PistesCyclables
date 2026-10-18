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

The file `public/data/Pistes-cyclables.geojson` is loaded at startup. Properties read (see `src/config.ts`):

| Property | Role                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------ |
| `ROUTE`  | Trail name, and grouping: features sharing the same value form a single trail (see below).             |
| `TYPE`   | *Optional.* Type of bike path, which sets the segment's color on the map.                              |
| `ID`     | *Optional.* Segment id, used to point at segments in the routing diagnostics (browser console).       |
| `SOURCE` | *Optional.* Dataset the segment is taken from: a key of `config.data.sources` (see below).             |

The color of each type is set in `config.data.typeColors`; any other type, and a segment without one,
gets `config.data.otherTypeColor`. The types of `config.data.dashedTypes` (a ferry) are also drawn with long dashes.

Supported geometries: `LineString` and `MultiLineString`, in WGS84.

### Source and licence

`Pistes-cyclables.geojson` is adapted (filtered and corrected) from datasets published on Données Québec
under the [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) licence, named by the `SOURCE` property:

| `SOURCE` | Dataset                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `VDQ`    | [Réseau cyclable](https://www.donneesquebec.ca/recherche/dataset/vque_24), Ville de Québec                                       |
| `LEVIS`  | [Piste cyclable](https://www.donneesquebec.ca/recherche/dataset/piste-cyclable-levis), Ville de Lévis                            |
| `RQTT`   | [Référentiel québécois du transport terrestre](https://www.donneesquebec.ca/recherche/dataset/referentiel-quebecois-du-transport-terrestre), Gouvernement du Québec (ministère des Ressources naturelles et des Forêts) |

The modified file stays under CC BY 4.0. It is not an official product of these organizations and is not endorsed by them.

The sources are listed in `config.data.sources`. From that list, the map's attribution credits every source found in the data
(a source with no segment in the file is not credited), and a trail's details link to the datasets its segments come from.
A `SOURCE` value missing from the list is reported in the browser console. Each source must be under the licence in
`config.data.licence`: data under another licence, such as OpenStreetMap's ODbL, needs its own credit and terms.

## Structure

```
src/
  config.ts             Title, data URL and sources, properties, color palette, routing settings
  main.ts               Entry point: loads the data and wires everything together
  data/trails.ts        Parses the GeoJSON → Trail / segment model, label lines
  routing/network.ts    Routing graph, snapping a point to it, shortest route (A*), diagnostics
  routing/planner.ts    Route actions (add, insert, move, remove waypoints): keeps the route in the store up to date
  state/store.ts        Shared state (hovered trail, selected trail, route editing, waypoints and route)
  map/TrailMap.ts       Map: layers, hover, click, popup, fitting bounds
  map/RouteOverlay.ts   Route mode on the map: toggle button, waypoint markers, route line
  map/ReliefOverlay.ts  Relief over the basemap: hillshade and contour lines, from terrain tiles
  map/basemaps.ts       Available basemaps
  map/controls.ts       Custom controls (basemap picker, overview, toggle buttons)
  map/maplibreWorker.ts Hooks up the MapLibre worker with Vite
  ui/Sidebar.ts         Color mode, legend, list, search, sort, trail details and route panel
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

On the map, each trail's segments of the same type are joined end to end into one feature (`lines` in
`data/trails.ts`), which holds two colors: its type's (`config.data.typeColors`) and its trail's (`config.palette`).
The **Couleurs** buttons of the sidebar pick which one the map draws (`AppState.colorBy`, remembered in the browser):
by **Type**, the sidebar shows the type legend; by **Parcours**, the list shows each trail's color instead. Either way,
a trail's own color marks it in its details and in the popups, and dashed types stay dashed.

**Labels** use a separate source: each trail's segments are joined end to end into long lines
(`joinLines` in `data/trails.ts`, going straight on through junctions), because a line label is placed
on each line separately and most segments are too short to hold the name.

## Relief

**Relief et courbes de niveau**, at the bottom of the basemap menu, draws a hillshade and contour lines over any basemap
(the choice is remembered in the browser). Both come from the same terrain tiles: [Mapterhorn](https://mapterhorn.com)'s
public tiles (Terrarium-encoded WebP, 512 px), which around Québec are made from Natural Resources Canada's lidar terrain
model ([HRDEM](https://open.canada.ca/data/en/dataset/0fe65119-e96e-4a57-8bfe-9d9245fba06b), 2 m, up to zoom 15) and elsewhere
from Copernicus GLO-30 (30 m). The contour lines are computed in the browser, in a web worker, by
[maplibre-contour](https://github.com/onthegomap/maplibre-contour); their spacing per zoom is set in
`config.relief.contourThresholds`. The relief is drawn over the ground and under the roads; contour labels go under the trails.

The data is open (Open Government Licence – Canada, Copernicus licence): it can be used on the site, with the credit set in
`config.relief.attribution`, which the map shows while the relief is on. To stop depending on Mapterhorn's servers,
an extract of the area can be downloaded as a PMTiles file (see [Data Access](https://mapterhorn.com/data-access/)) and served with the site.

## Routing

The **Itinéraire** button (map controls) toggles route editing. While editing, each click on the map adds a waypoint
at the end of the route (the first one is the start); a marker can be dragged to move its waypoint, and dragging the route
adds a waypoint to the leg dragged. The sidebar lists the waypoints, each with the distance from the previous one and a button
to remove it, and shows the total distance, split by segment type. Each leg is routed separately.

Pressing the button again (or **Terminer** in the sidebar, or Escape) stops editing but keeps the route: it stays on the map,
locked, and clicks select trails again. **Modifier** resumes editing; the panel's close button removes the route.

The routing graph (`routing/network.ts`) is built in memory from every segment of every trail:
each distinct vertex is a node (so lines meeting on any shared vertex connect, not only at their ends)
and each pair of consecutive vertices is an edge. Clicked points are snapped to the nearest point of a line,
and the shortest route is found with A*.

Small gaps in the data are bridged by **snapping**: a dead end closer than `config.routing.snapToleranceM`
(1 m by default) to another line's vertex is connected to it. Set it to `0` to connect identical coordinates only,
which exposes every gap. At startup, a summary is logged in the browser console: connected parts of the network
(no route can go from one to another), bridged gaps and dead ends, with the segments' `ID`s.

## Planned features

- **Elevation profile**: sample the terrain tiles along the route (`DemSource.getDemTile` in `ReliefOverlay` returns
  decoded elevations), or store the elevation directly in the coordinates (`[lng, lat, alt]`). The terrain model has no bridges:
  where a route crosses one, the profile would dip to the ground under it.
