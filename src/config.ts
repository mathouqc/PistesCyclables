/** General application settings. */
export const config = {
  title: 'Pistes cyclables',
  subtitle: 'Région de Québec',

  data: {
    /** GeoJSON file served from `public/`. */
    url: `${import.meta.env.BASE_URL}data/Piste-cyclables.geojson`,
    /** Property holding a trail's name. */
    nameProperty: 'Name',
    /**
     * Optional property used to group several features (segments) into a single trail.
     * A feature without it forms its own trail.
     */
    groupProperty: 'groupId',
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
