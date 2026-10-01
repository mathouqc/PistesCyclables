import type { StyleSpecification } from 'maplibre-gl';

export interface Basemap {
  id: string;
  label: string;
  style: string | StyleSpecification;
  /** Colors of the trail casing and of the labels, suited to the basemap. */
  theme: { casing: string; labelText: string; labelHalo: string };
}

/** Font served by the OpenFreeMap styles, used for trail labels. */
export const LABEL_FONT = ['Noto Sans Bold'];

const LIGHT_THEME = { casing: '#ffffff', labelText: '#1f2937', labelHalo: '#ffffff' };
const DARK_THEME = { casing: '#0b0f14', labelText: '#f3f4f6', labelHalo: '#0b0f14' };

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
