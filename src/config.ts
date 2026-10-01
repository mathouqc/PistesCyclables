/** General application settings. */
export const config = {
  title: 'Pistes cyclables',
  subtitle: 'Région de Québec',

  data: {
    /** GeoJSON file served from `public/`. */
    url: `${import.meta.env.BASE_URL}data/Pistes-cyclables-v2.geojson`,
    /** Credit shown in the map's attribution, required by the data's CC BY 4.0 licence. */
    attribution:
      'Réseau cyclable : <a href="https://www.donneesquebec.ca/recherche/dataset/vque_24" target="_blank">Ville de Québec</a>, ' +
      '<a href="https://creativecommons.org/licenses/by/4.0/deed.fr" target="_blank">CC BY 4.0</a> (données filtrées et corrigées)',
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
    /** Types drawn with a solid line. Any other type is dashed; a segment without a type is solid. */
    solidTypes: ['Piste cyclable'],
  },

  routing: {
    /**
     * Distance (meters) under which a dead end is connected to another trail line.
     * 0 = strict: only identical coordinates connect, which exposes every gap in the data
     * (see the network summary in the browser console).
     */
    snapToleranceM: 1,
    /** Color of the computed route. */
    color: '#2563eb',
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
