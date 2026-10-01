const kmFormat = new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatKm(km: number): string {
  return `${kmFormat.format(km)} km`;
}

/** Normalizes text for search: lowercase, accents stripped. */
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Letter of a route waypoint, as shown on its marker: A, B, C… then numbers past Z. */
export function waypointLetter(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

/** Role of a route waypoint among `count` waypoints. */
export function waypointRole(index: number, count: number): string {
  if (index === 0) return 'Départ';
  return index === count - 1 ? 'Arrivée' : 'Étape';
}
