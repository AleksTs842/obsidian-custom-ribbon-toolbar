import { prepareFuzzySearch } from 'obsidian';
import type { SearchResult } from 'obsidian';
import type { PaletteItem } from './items';

export type FuzzySearchFactory =
  (query: string) => (text: string) => SearchResult | null;

/** Filter and rank palette items for a query. Empty query keeps source order. */
export function filterPaletteItems(
  items: PaletteItem[],
  query: string,
  searchFactory: FuzzySearchFactory = prepareFuzzySearch,
): PaletteItem[] {
  const trimmed = query.trim();
  if (!trimmed) return items;

  const search = searchFactory(trimmed);
  const scored: Array<{ item: PaletteItem; score: number }> = [];
  for (const item of items) {
    const match = search(item.searchText);
    if (!match) continue;
    scored.push({ item, score: match.score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.order - b.item.order);
  return scored.map(entry => entry.item);
}
