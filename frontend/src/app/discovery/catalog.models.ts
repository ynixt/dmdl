export interface CatalogExtra {
  name: string;
  isRequired: boolean;
  options?: string[] | null;
  default?: string | null;
}

export interface Catalog {
  addonId?: string;
  addonName?: string;
  sourceRevision?: number;
  id: string;
  type: string;
  name: string;
  searchable: boolean;
  browsable: boolean;
  pageable: boolean;
  extra?: CatalogExtra[] | null;
  /** Offered in the search catalog picker; absent means true. */
  listed?: boolean;
  /** Queried by the global search; absent means true. */
  global?: boolean;
}

export interface CatalogKey {
  addonId: string;
  type: string;
  id: string;
}

export interface CatalogPreference {
  key: CatalogKey;
  visible: boolean;
}

export interface SearchCatalogPreference {
  key: CatalogKey;
  listed: boolean;
  global: boolean;
}

export interface CatalogLayout {
  browse: CatalogPreference[];
  search: SearchCatalogPreference[];
}

export interface DiscoveryCatalog extends Omit<Catalog, 'id' | 'type' | 'addonId'>, CatalogPreference {
  addonName: string;
  sourceRevision: number;
  listed: boolean;
  global: boolean;
}

/** Searchable catalogs of the discovery inventory, in the shape the search bar and search page use. */
export function searchCatalogs(inventory: DiscoveryCatalog[]): Catalog[] {
  return inventory
    .filter((catalog) => catalog.searchable)
    .map(({ key, addonName, sourceRevision, name, searchable, browsable, pageable, extra, listed, global }) => ({
      ...key,
      addonName,
      sourceRevision,
      name,
      searchable,
      browsable,
      pageable,
      extra,
      listed,
      global,
    }));
}

export function catalogId(catalog: Catalog | CatalogKey): string {
  const localId = `${catalog.type}:${catalog.id}`;

  return catalog.addonId ? `${catalog.addonId}:${localId}` : localId;
}

export function catalogTypeLabel(type: string): string {
  return ({ movie: 'KZ.MOVIE', series: 'KZ.SERIES', anime: 'KZ.ANIME' } as Record<string, string>)[type] ?? type;
}

/** A selectable catalog extra (such as genre) with the choices its select offers; `''` means "all". */
export interface CatalogFilter extends CatalogExtra {
  choices: { value: string }[];
}

export function catalogFilters(catalog: Catalog): CatalogFilter[] {
  return (
    catalog.extra
      ?.filter((extra) => extra.options?.length && !['search', 'skip'].includes(extra.name))
      .map((extra) => ({
        ...extra,
        choices: (extra.isRequired ? (extra.options ?? []) : [...new Set(['', ...(extra.options ?? [])])]).map((value) => ({ value })),
      })) ?? []
  );
}

/** The value a filter starts with: [saved] when it is one of its choices, otherwise its default. */
export function initialFilterValue(filter: CatalogFilter, saved?: string | null): string {
  if (saved != null && filter.choices.some((choice) => choice.value === saved)) return saved;
  const options = filter.options ?? [];

  if (!filter.isRequired) return '';

  return filter.default != null && options.includes(filter.default) ? filter.default : (options[0] ?? '');
}

/** Route of the full-page listing of a catalog; `null` when the catalog has no addon to address it. */
export function catalogBrowseRoute(catalog: Catalog): string[] | null {
  return catalog.addonId ? ['/discovery', catalog.addonId, catalog.type, catalog.id] : null;
}
