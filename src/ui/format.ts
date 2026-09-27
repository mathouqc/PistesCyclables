const kmFormat = new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatKm(km: number): string {
  return `${kmFormat.format(km)} km`;
}

/** Normalizes text for search: lowercase, accents stripped. */
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}
