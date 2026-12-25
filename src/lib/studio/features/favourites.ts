/** Turn a client's favourite photos into the album selection. Keeps the order the client picked, drops duplicates, and caps at the album's photo count. */
export function selectionFromFavourites(favourites: string[], albumLimit: number): { picks: string[]; overflow: string[] } {
  const seen = new Set<string>(), uniq: string[] = [];
  for (const f of favourites) if (f && !seen.has(f)) { seen.add(f); uniq.push(f); }
  const limit = Math.max(0, Math.floor(albumLimit));
  return { picks: uniq.slice(0, limit), overflow: uniq.slice(limit) };
}

/** Add or remove a favourite. */
export const toggleFavourite = (favs: string[], id: string) => (favs.includes(id) ? favs.filter((f) => f !== id) : [...favs, id]);
