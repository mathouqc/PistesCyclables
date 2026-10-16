/** A dataset the trails are taken from. */
export interface DataSource {
  /** Producer of the dataset, as credited. */
  name: string;
  /** Title of the dataset. */
  dataset: string;
  /** Page of the dataset. */
  url: string;
}

/**
 * Sources of the data, by value of `config.data.sourceProperty`. A source is credited in the map's attribution
 * (required by its CC BY 4.0 licence) while the data holds one of its segments, and linked from the trail details.
 */
const sources: Partial<Record<string, DataSource>> = {
  VDQ: {
    name: 'Ville de Québec',
    dataset: 'Réseau cyclable',
    url: 'https://www.donneesquebec.ca/recherche/dataset/vque_24',
  },
  LEVIS: {
    name: 'Ville de Lévis',
    dataset: 'Piste cyclable',
    url: 'https://www.donneesquebec.ca/recherche/dataset/piste-cyclable-levis',
  },
  RQTT: {
    name: 'Gouvernement du Québec',
    dataset: 'Référentiel québécois du transport terrestre',
    url: 'https://www.donneesquebec.ca/recherche/dataset/referentiel-quebecois-du-transport-terrestre',
  },
};

/** General application settings. */
export const config = {
  title: 'Pistes cyclables',
  subtitle: 'Région de Québec',

  data: {
    /** GeoJSON file served from `public/`. */
    url: `${import.meta.env.BASE_URL}data/Pistes-cyclables.geojson`,
    sources,
    /** Licence of every source, linked in the map's attribution. */
    licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/deed.fr' },
    /** Property holding a trail's name. */
    nameProperty: 'ROUTE',
    /**
     * Optional property used to group several features (segments) into a single trail.
     * A feature without it forms its own trail.
     */
    groupProperty: 'ROUTE',
    /** Optional property identifying a segment in the source file (used in the console diagnostics). */
    idProperty: 'ID',
    /** Optional property holding a segment's type of bike path. */
    typeProperty: 'TYPE',
    /** Optional property naming the source a segment is taken from: a key of `config.data.sources`. */
    sourceProperty: 'SOURCE',
    /** Types drawn with a solid line. Any other type is dashed; a segment without a type is solid. */
    solidTypes: ['Piste cyclable'],
  },

  routing: {
    /**
     * Distance (meters) under which a dead end is connected to another trail line.
     * 0 = strict: only identical coordinates connect, which exposes every gap in the data
     * (see the network summary in the browser console).
     */
    snapToleranceM: 0,
    /** Color of the computed route. */
    color: '#2563eb',
  },

  relief: {
    /**
     * Terrain tiles: elevation encoded in the pixels' colors (Terrarium), from Mapterhorn. Around Québec they come
     * from Natural Resources Canada's lidar terrain model (HRDEM, 2 m); elsewhere from Copernicus GLO-30 (30 m).
     */
    demUrl: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',
    demTileSize: 512,
    /** Highest zoom fetched (with 2 m data, Mapterhorn stops at 15: 1.6 m per pixel); above it, tiles are scaled up. */
    demMaxZoom: 15,
    /** Shown in the map's attribution while the relief is on. */
    attribution:
      'Relief : <a href="https://mapterhorn.com/attribution/" target="_blank">© Mapterhorn</a>, ' +
      'contient des informations visées par la <a href="https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada" target="_blank">Licence du gouvernement ouvert – Canada</a>',
    /**
     * Contour line spacing, in meters, from each zoom on: [minor, major]. Major lines are thicker and labeled.
     * Below the lowest zoom listed, no contour line is drawn.
     */
    contourThresholds: {
      11: [25, 100],
      13: [10, 50],
      15: [5, 25],
    },
  },

  /** Colors assigned to trails, in file order. */
  palette: [
    '#e41a1c',
    '#377eb8',
    '#4daf4a',
    '#984ea3',
    '#ff7f00',
    '#a65628',
    '#f781bf',
    '#17becf',
    '#b8a200',
    '#3949ab',
  ],

  defaultBasemap: 'positron',
} as const;
