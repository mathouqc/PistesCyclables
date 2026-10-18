import { isDashedType, typeColor, type Trail, type TrailDataset, type TrailId } from '../data/trails';
import { joinRoutes } from '../routing/network';
import type { AppState, ColorBy, Store } from '../state/store';
import { config } from '../config';
import { h, icon } from './dom';
import { formatKm, normalizeText, waypointLetter, waypointRole } from './format';
import { icons } from './icons';

type SortKey = 'name' | 'length';

const COLOR_BY_OPTIONS: [ColorBy, string][] = [
  ['type', 'Type'],
  ['trail', 'Parcours'],
];

export interface SidebarCallbacks {
  /** The user picked a trail in the list. */
  onTrailActivate: (id: TrailId) => void;
  /** The user asked to center the map on a trail. */
  onTrailFocus: (id: TrailId) => void;
  /** The user asked to remove a waypoint of the route. */
  onWaypointRemove: (index: number) => void;
  /** The user started or stopped editing the route. */
  onRouteEdit: (editing: boolean) => void;
  /** The user asked to remove every waypoint of the route. */
  onRouteClear: () => void;
  /** The user closed the route panel, which stops editing and removes the route. */
  onRouteClose: () => void;
}

export class Sidebar {
  #items = new Map<TrailId, { li: HTMLLIElement; button: HTMLButtonElement; searchText: string }>();
  #list: HTMLUListElement;
  #empty: HTMLParagraphElement;
  #details: HTMLElement;
  #route: HTMLElement;
  #search: HTMLInputElement;
  #sort: SortKey = 'name';
  /** Legend of the segment types, shown while the map colors the lines by type; null when the data has no types. */
  #legend: HTMLUListElement | null = null;
  #colorByButtons = new Map<ColorBy, HTMLButtonElement>();

  constructor(
    private readonly root: HTMLElement,
    private readonly dataset: TrailDataset,
    private readonly store: Store<AppState>,
    private readonly callbacks: SidebarCallbacks,
  ) {
    this.#search = h('input', {
      type: 'search',
      class: 'search__input',
      placeholder: 'Rechercher…',
      'aria-label': 'Rechercher une piste',
      autocomplete: 'off',
    });
    this.#list = h('ul', { class: 'trail-list', 'aria-label': 'Liste des pistes' });
    this.#empty = h('p', { class: 'trail-list__empty', hidden: true }, 'Aucune piste ne correspond à la recherche.');
    this.#details = h('section', { class: 'details', 'aria-live': 'polite', hidden: true });
    this.#route = h('section', { class: 'details', 'aria-live': 'polite', hidden: true });
    this.#route.style.setProperty('--trail-color', config.routing.color);

    this.#render();
    this.#renderList();
    this.#syncColorBy(store.state.colorBy);
    this.#bindEvents();
  }

  #render(): void {
    const totalKm = this.dataset.trails.reduce((sum, t) => sum + t.lengthKm, 0);
    const count = this.dataset.trails.length;

    const toggle = h('button', {
      type: 'button',
      class: 'sidebar__toggle icon-button',
      'aria-expanded': 'true',
      'aria-controls': 'sidebar-body',
      title: 'Afficher / masquer la liste',
    });
    toggle.append(icon(icons.chevron));
    toggle.addEventListener('click', () => {
      const collapsed = this.root.dataset.collapsed !== 'true';
      this.root.dataset.collapsed = String(collapsed);
      toggle.setAttribute('aria-expanded', String(!collapsed));
    });

    const sortSelect = h(
      'select',
      { class: 'sort__select', 'aria-label': 'Trier les pistes' },
      h('option', { value: 'name' }, 'Nom'),
      h('option', { value: 'length' }, 'Longueur'),
    );
    sortSelect.addEventListener('change', () => {
      this.#sort = sortSelect.value as SortKey;
      this.#renderList();
    });

    // Without types, the lines can only be colored by trail.
    const hasTypes = this.dataset.types.length > 0;
    if (hasTypes) {
      this.#legend = h(
        'ul',
        { class: 'legend', 'aria-label': 'Légende' },
        ...this.dataset.types.map((type) => h('li', { class: 'legend__item' }, lineSample(type), type)),
      );
    }
    const colorBy = h(
      'div',
      { class: 'color-by', role: 'group', 'aria-labelledby': 'color-by-label' },
      h('span', { class: 'color-by__label', id: 'color-by-label' }, 'Couleurs'),
      ...COLOR_BY_OPTIONS.map(([value, label]) => {
        const button = h('button', { type: 'button', class: 'color-by__option', 'aria-pressed': 'false' }, label);
        button.addEventListener('click', () => this.store.set({ colorBy: value }));
        this.#colorByButtons.set(value, button);
        return button;
      }),
    );

    this.root.replaceChildren(
      h(
        'header',
        { class: 'sidebar__header' },
        h('div', { class: 'brand' }, icon(icons.bike)),
        h(
          'div',
          { class: 'sidebar__titles' },
          h('h1', {}, config.title),
          h('p', { class: 'sidebar__subtitle' }, config.subtitle),
        ),
        toggle,
      ),
      h(
        'div',
        { class: 'sidebar__body', id: 'sidebar-body' },
        h(
          'div',
          { class: 'stats' },
          h('div', { class: 'stat' }, h('span', { class: 'stat__value' }, String(count)), h('span', { class: 'stat__label' }, count > 1 ? 'pistes' : 'piste')),
          h('div', { class: 'stat' }, h('span', { class: 'stat__value' }, formatKm(totalKm)), h('span', { class: 'stat__label' }, 'au total')),
        ),
        hasTypes && colorBy,
        this.#legend,
        this.#route,
        this.#details,
        h(
          'div',
          { class: 'list-tools' },
          h('label', { class: 'search' }, icon(icons.search), this.#search),
          h('label', { class: 'sort' }, h('span', {}, 'Trier'), sortSelect),
        ),
        this.#list,
        this.#empty,
      ),
    );
  }

  #renderList(): void {
    const trails = [...this.dataset.trails].sort(
      this.#sort === 'length'
        ? (a, b) => b.lengthKm - a.lengthKm
        : (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }),
    );

    if (this.#items.size === 0) {
      for (const trail of trails) this.#items.set(trail.id, this.#createItem(trail));
    }
    this.#list.replaceChildren(...trails.map((t) => this.#items.get(t.id)!.li));
    this.#applyFilter();
    this.#syncState(this.store.state);
  }

  #createItem(trail: Trail) {
    const button = h(
      'button',
      { type: 'button', class: 'trail-item', 'data-trail-id': trail.id, 'aria-pressed': 'false' },
      // Shown while the map colors the lines by trail: the list is then the legend.
      h('span', { class: 'swatch trail-item__swatch', style: `--swatch: ${trail.color}` }),
      h('span', { class: 'trail-item__name' }, trail.name),
      h('span', { class: 'trail-item__length' }, formatKm(trail.lengthKm)),
    );
    button.addEventListener('click', () => this.callbacks.onTrailActivate(trail.id));
    button.addEventListener('mouseenter', () => this.store.set({ hoveredTrailId: trail.id }));
    button.addEventListener('mouseleave', () => this.store.set({ hoveredTrailId: null }));
    return { li: h('li', {}, button), button, searchText: normalizeText(trail.name) };
  }

  #bindEvents(): void {
    this.#search.addEventListener('input', () => this.#applyFilter());
    this.store.subscribe((state, previous) => {
      this.#syncState(state);
      if (state.colorBy !== previous.colorBy) this.#syncColorBy(state.colorBy);
      if (state.selectedTrailId !== previous.selectedTrailId) {
        this.#renderDetails(state.selectedTrailId);
        if (state.selectedTrailId !== null) {
          this.#items.get(state.selectedTrailId)?.button.scrollIntoView({ block: 'nearest' });
        }
      }
      if (
        state.editingRoute !== previous.editingRoute ||
        state.waypoints !== previous.waypoints ||
        state.routeLegs !== previous.routeLegs
      ) {
        this.#renderRoute(state);
      }
    });
  }

  #applyFilter(): void {
    const query = normalizeText(this.#search.value);
    let visible = 0;
    for (const item of this.#items.values()) {
      const match = item.searchText.includes(query);
      item.li.hidden = !match;
      if (match) visible++;
    }
    this.#empty.hidden = visible > 0;
  }

  #syncState(state: Readonly<AppState>): void {
    for (const [id, { button }] of this.#items) {
      button.classList.toggle('is-hovered', id === state.hoveredTrailId);
      button.setAttribute('aria-pressed', String(id === state.selectedTrailId));
    }
  }

  /** The legend of the map's colors: the type legend, or the swatches of the list (see `.trail-item__swatch`). */
  #syncColorBy(colorBy: ColorBy): void {
    this.root.dataset.colorBy = colorBy;
    if (this.#legend) this.#legend.hidden = colorBy !== 'type';
    for (const [value, button] of this.#colorByButtons) button.setAttribute('aria-pressed', String(value === colorBy));
  }

  #renderDetails(id: TrailId | null): void {
    const trail = id === null ? undefined : this.dataset.byId.get(id);
    this.#details.hidden = !trail;
    if (!trail) {
      this.#details.replaceChildren();
      return;
    }

    const close = h('button', { type: 'button', class: 'icon-button', title: 'Fermer', 'aria-label': 'Fermer la fiche' });
    close.append(icon(icons.close));
    close.addEventListener('click', () => this.store.set({ selectedTrailId: null }));

    const focus = h('button', { type: 'button', class: 'button' }, icon(icons.focus), 'Centrer sur la carte');
    focus.addEventListener('click', () => this.callbacks.onTrailFocus(trail.id));

    this.#details.style.setProperty('--trail-color', trail.color);
    this.#details.replaceChildren(
      h(
        'div',
        { class: 'details__header' },
        h('h2', { class: 'details__title' }, trail.name),
        close,
      ),
      h(
        'dl',
        { class: 'details__facts' },
        h('div', {}, h('dt', {}, 'Longueur'), h('dd', {}, formatKm(trail.lengthKm))),
        h('div', {}, h('dt', {}, 'Tronçons'), h('dd', {}, String(trail.partCount))),
        trail.sources.length > 0 &&
          h(
            'div',
            { class: 'details__fact--wide' },
            h('dt', {}, trail.sources.length > 1 ? 'Sources des données' : 'Source des données'),
            h('dd', { class: 'sources' }, ...trail.sources.map(sourceLink)),
          ),
      ),
      focus,
    );
  }

  #renderRoute({ editingRoute, waypoints, routeLegs }: Readonly<AppState>): void {
    // The panel stays as long as there is a route, edited or not.
    const shown = editingRoute || waypoints.length > 0;
    this.#route.hidden = !shown;
    if (!shown) {
      this.#route.replaceChildren();
      return;
    }

    const close = h('button', { type: 'button', class: 'icon-button', title: 'Fermer', 'aria-label': 'Fermer l’itinéraire' });
    close.append(icon(icons.close));
    close.addEventListener('click', () => this.callbacks.onRouteClose());

    const hint = (text: string) => h('p', { class: 'route-hint' }, text);
    let body: Node[];
    if (waypoints.length < 2) {
      body = editingRoute ? [hint(`Cliquez sur la carte pour placer ${waypoints.length === 0 ? 'le départ' : 'l’arrivée'}.`)] : [];
    } else if (routeLegs.every((leg) => leg !== null)) {
      const route = joinRoutes(routeLegs);
      body = [
        h(
          'dl',
          { class: 'details__facts' },
          h('div', {}, h('dt', {}, 'Distance'), h('dd', {}, formatKm(route.lengthKm))),
          ...route.lengthKmByType.map(({ type, lengthKm }) =>
            h('div', {}, h('dt', {}, lineSample(type), type ?? 'Type inconnu'), h('dd', {}, formatKm(lengthKm))),
          ),
        ),
        ...(editingRoute
          ? [hint('Cliquez sur la carte pour prolonger le trajet. Glissez un repère pour le déplacer, ou le tracé pour ajouter une étape.')]
          : []),
      ];
    } else {
      const leg = routeLegs.indexOf(null);
      body = [
        h(
          'p',
          { class: 'route-error' },
          `Aucun itinéraire entre ${waypointLetter(leg)} et ${waypointLetter(leg + 1)} : ces points ne sont pas reliés par le réseau.`,
        ),
      ];
    }
    if (waypoints.length > 0) {
      const edit = h('button', { type: 'button', class: 'button' }, editingRoute ? 'Terminer' : 'Modifier');
      edit.addEventListener('click', () => this.callbacks.onRouteEdit(!editingRoute));
      const clear = h('button', { type: 'button', class: 'button' }, 'Effacer le trajet');
      clear.addEventListener('click', () => this.callbacks.onRouteClear());
      body = [
        this.#waypointList(waypoints.length, routeLegs, editingRoute),
        ...body,
        h('div', { class: 'route-actions' }, edit, clear),
      ];
    }

    this.#route.replaceChildren(
      h('div', { class: 'details__header' }, h('h2', { class: 'details__title' }, 'Itinéraire'), close),
      ...body,
    );
  }

  /** The route's waypoints, each one with the distance from the previous one (and a remove button while editing). */
  #waypointList(count: number, routeLegs: AppState['routeLegs'], editing: boolean): HTMLOListElement {
    const items = Array.from({ length: count }, (_, index) => {
      const letter = waypointLetter(index);
      const role = waypointRole(index, count);
      const leg = index > 0 ? routeLegs[index - 1] : undefined;

      let remove: HTMLButtonElement | undefined;
      if (editing) {
        remove = h('button', { type: 'button', class: 'icon-button', title: 'Retirer', 'aria-label': `Retirer le point ${letter} (${role})` });
        remove.append(icon(icons.close));
        remove.addEventListener('click', () => this.callbacks.onWaypointRemove(index));
      }

      return h(
        'li',
        { class: 'waypoint' },
        h('span', { class: 'waypoint__letter', 'aria-hidden': 'true' }, letter),
        h('span', { class: 'waypoint__role' }, role),
        leg !== undefined &&
          (leg
            ? h('span', { class: 'waypoint__leg', title: `Depuis ${waypointLetter(index - 1)}` }, formatKm(leg.lengthKm))
            : h('span', { class: 'waypoint__leg route-error' }, 'Non relié')),
        remove,
      );
    });
    return h('ol', { class: 'waypoints', 'aria-label': 'Points de passage' }, ...items);
  }
}

/** Link to the page of a source's dataset, opened in a new tab; the bare code when it's missing from `config.data.sources`. */
function sourceLink(code: string): HTMLElement {
  const source = config.data.sources[code];
  if (!source) return h('span', {}, code);
  return h(
    'a',
    { class: 'source-link', href: source.url, target: '_blank', rel: 'noopener', title: `Jeu de données « ${source.dataset} »` },
    source.name,
    icon(icons.external),
    h('span', { class: 'visually-hidden' }, ' (nouvel onglet)'),
  );
}

/** Line sample in the color of the segments of this type on the map, solid or dashed like them. */
function lineSample(type: string | null): HTMLSpanElement {
  return h('span', {
    class: `line-sample${isDashedType(type) ? ' line-sample--dashed' : ''}`,
    style: `--sample: ${typeColor(type)}`,
    'aria-hidden': 'true',
  });
}
