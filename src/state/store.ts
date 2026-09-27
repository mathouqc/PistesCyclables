import type { TrailId } from '../data/trails';

export interface AppState {
  selectedTrailId: TrailId | null;
  hoveredTrailId: TrailId | null;
}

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
  return new Store<AppState>({ selectedTrailId: null, hoveredTrailId: null });
}
