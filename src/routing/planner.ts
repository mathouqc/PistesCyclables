import type { AppState, Store } from '../state/store';
import { findRoute, snapToNetwork, type LngLat, type Network, type NetworkPoint } from './network';

/**
 * Route-finding actions. Every change to the waypoints goes through here,
 * so the route in the store is always the one through the current waypoints.
 */
export class RoutePlanner {
  constructor(
    private readonly store: Store<AppState>,
    readonly network: Network,
  ) {}

  /** Starting to edit the route clears the trail selection; stopping keeps the route. */
  setEditing(editingRoute: boolean): void {
    if (editingRoute) this.store.set({ editingRoute, selectedTrailId: null, hoveredTrailId: null });
    else this.store.set({ editingRoute });
  }

  /** Stops editing and removes the route. */
  close(): void {
    this.store.set({ editingRoute: false, ...this.#route([]) });
  }

  /** Adds a waypoint at the end of the route: the first one placed is the start. */
  addWaypoint(position: LngLat): void {
    this.insertWaypoint(this.store.state.waypoints.length, position);
  }

  /** Adds a waypoint at `index`, i.e. between `waypoints[index - 1]` and the waypoint now at `index`. */
  insertWaypoint(index: number, position: LngLat): void {
    const { waypoints } = this.store.state;
    this.store.set(this.#route([...waypoints.slice(0, index), this.#snap(position), ...waypoints.slice(index)]));
  }

  /** Moves a waypoint to the nearest point of the network. */
  moveWaypoint(index: number, position: LngLat): void {
    const { waypoints } = this.store.state;
    this.store.set(this.#route(waypoints.map((waypoint, i) => (i === index ? this.#snap(position) : waypoint))));
  }

  removeWaypoint(index: number): void {
    this.store.set(this.#route(this.store.state.waypoints.filter((_, i) => i !== index)));
  }

  clear(): void {
    this.store.set(this.#route([]));
  }

  #snap(position: LngLat): NetworkPoint {
    return snapToNetwork(this.network, position);
  }

  #route(waypoints: readonly NetworkPoint[]): Pick<AppState, 'waypoints' | 'routeLegs'> {
    // A leg whose ends haven't changed keeps its route: moving a waypoint only recomputes the legs on either side.
    const { waypoints: previous, routeLegs: previousLegs } = this.store.state;
    const routeLegs = waypoints.slice(1).map((to, i) => {
      const from = waypoints[i];
      const leg = previous.indexOf(from);
      return leg !== -1 && previous[leg + 1] === to ? previousLegs[leg] : findRoute(this.network, from, to);
    });
    return { waypoints, routeLegs };
  }
}
