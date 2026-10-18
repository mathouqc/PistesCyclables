import type { TrailId } from '../data/trails';
import type { NetworkPoint, Route } from '../routing/network';

export interface AppState {
  selectedTrailId: TrailId | null;
  hoveredTrailId: TrailId | null;
  /**
   * Route editing: map clicks add waypoints to the route instead of selecting trails, and the waypoints
   * can be moved or removed. The route stays when editing stops.
   */
  editingRoute: boolean;
  /** Points the route goes through, in order: the first one is the start, the last one the end. */
  waypoints: readonly NetworkPoint[];
  /** Route of each leg, from `waypoints[i]` to `waypoints[i + 1]`; null when the network doesn't connect them. */
  routeLegs: readonly (Route | null)[];
  /** Hillshade and contour lines drawn over the basemap. */
  showRelief: boolean;
  /** What the colors of the trail lines on the map tell apart. */
  colorBy: ColorBy;
}

/** Trail lines colored by segment type (`config.data.typeColors`) or by trail (`config.palette`). */
export type ColorBy = 'type' | 'trail';

type Listener<S> = (state: Readonly<S>, previous: Readonly<S>) => void;

/** Small observable store: the map and the sidebar both subscribe to it to stay in sync. */
export class Store<S extends object> {
  #state: S;
  #listeners = new Set<Listener<S>>();

  constructor(initial: S) {
    this.#state = initial;
  }

  get state(): Readonly<S> {
    return this.#state;
  }

  set(patch: Partial<S>): void {
    const previous = this.#state;
    const changed = (Object.keys(patch) as (keyof S)[]).some((k) => !Object.is(patch[k], previous[k]));
    if (!changed) return;
    this.#state = { ...previous, ...patch };
    for (const listener of this.#listeners) listener(this.#state, previous);
  }

  subscribe(listener: Listener<S>): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

export function createAppStore(): Store<AppState> {
  return new Store<AppState>({
    selectedTrailId: null,
    hoveredTrailId: null,
    editingRoute: false,
    waypoints: [],
    routeLegs: [],
    showRelief: false,
    colorBy: 'type',
  });
}
