import type { StyleSpecification } from 'maplibre-gl';

export interface Basemap {
  id: string;
  label: string;
  style: string | StyleSpecification;
  theme: BasemapTheme;
}

/** Colors suited to a basemap. */
export interface BasemapTheme {
  /** Trail casing. */
  casing: string;
  labelText: string;
  labelHalo: string;
  /** Hillshade and contour lines (see `ReliefOverlay`). */
  relief: { shadow: string; highlight: string; contour: string };
}

/** Fonts served by the OpenFreeMap styles: bold for trail labels, regular for contour labels. */
export const LABEL_FONT = ['Noto Sans Bold'];
export const SMALL_LABEL_FONT = ['Noto Sans Regular'];

const LIGHT_THEME: BasemapTheme = {
  casing: '#ffffff',
  labelText: '#1f2937',
  labelHalo: '#ffffff',
  relief: { shadow: '#3d3427', highlight: '#ffffff', contour: '#8a6a45' },
};
const DARK_THEME: BasemapTheme = {
  casing: '#0b0f14',
  labelText: '#f3f4f6',
  labelHalo: '#0b0f14',
  relief: { shadow: '#000000', highlight: 'rgba(255, 255, 255, 0.6)', contour: '#c9ad85' },
};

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
];

export function getBasemap(id: string | null | undefined): Basemap | undefined {
  return BASEMAPS.find((b) => b.id === id);
}
