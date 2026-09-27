import type { StyleSpecification } from 'maplibre-gl';

export interface Basemap {
  id: string;
  label: string;
  style: string | StyleSpecification;
  /** Colors of the trail casing and of the labels, suited to the basemap. */
  theme: { casing: string; labelText: string; labelHalo: string };
}

/** Fonts served by OpenFreeMap, also used for labels on raster basemaps. */
export const GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const LABEL_FONT = ['Noto Sans Bold'];

const LIGHT_THEME = { casing: '#ffffff', labelText: '#1f2937', labelHalo: '#ffffff' };
const DARK_THEME = { casing: '#0b0f14', labelText: '#f3f4f6', labelHalo: '#0b0f14' };

function rasterStyle(tiles: string[], attribution: string, maxzoom = 19): StyleSpecification {
  return {
    version: 8,
    glyphs: GLYPHS_URL,
    sources: {
      basemap: { type: 'raster', tiles, tileSize: 256, maxzoom, attribution },
    },
    layers: [{ id: 'basemap', type: 'raster', source: 'basemap' }],
  };
}

export const BASEMAPS: Basemap[] = [
  {
    id: 'positron',
    label: 'Clair',
    style: 'https://tiles.openfreemap.org/styles/positron',
    theme: LIGHT_THEME,
  },
  {
    id: 'liberty',
    label: 'Plan détaillé',
    style: 'https://tiles.openfreemap.org/styles/liberty',
    theme: LIGHT_THEME,
  },
  {
    id: 'dark',
    label: 'Sombre',
    style: 'https://tiles.openfreemap.org/styles/dark',
    theme: DARK_THEME,
  },
  {
    id: 'cyclosm',
    label: 'Vélo (CyclOSM)',
    style: rasterStyle(
      ['a', 'b', 'c'].map((s) => `https://${s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png`),
      '<a href="https://www.cyclosm.org" target="_blank">CyclOSM</a> | © <a href="https://www.openstreetmap.org/copyright" target="_blank">contributeurs OpenStreetMap</a>',
      20,
    ),
    theme: LIGHT_THEME,
  },
  {
    id: 'satellite',
    label: 'Satellite',
    style: rasterStyle(
      ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      'Imagerie © Esri, Maxar, Earthstar Geographics',
    ),
    theme: LIGHT_THEME,
  },
];

export function getBasemap(id: string | null | undefined): Basemap | undefined {
  return BASEMAPS.find((b) => b.id === id);
}
