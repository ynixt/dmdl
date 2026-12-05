import { Catalog } from '../../discovery/catalog.models';

export interface Addon {
  id: string;
  name: string;
  manifestUrl: string;
  revision: number;
  manifest: {
    name: string;
    catalogs: Catalog[];
    resources?: { name: string; types?: string[]; idPrefixes?: string[] }[];
  };
  enabled: boolean;
  position: number;
}

export interface Addons {
  metadata: Addon[];
  search: Addon[];
}

export function searchableCatalogs(addons: Addons): Catalog[] {
  return [...addons.metadata, ...addons.search]
    .filter((addon) => addon.enabled)
    .flatMap((addon) =>
      addon.manifest.catalogs
        .filter(
          (catalog) =>
            catalog.searchable &&
            (!addon.manifest.resources ||
              addon.manifest.resources.some(
                (resource) => resource.name === 'catalog' && (!resource.types?.length || resource.types.includes(catalog.type)),
              )),
        )
        .map((catalog) => ({ ...catalog, addonId: addon.id, name: addon.name ? `${catalog.name} · ${addon.name}` : catalog.name })),
    );
}

export interface SetupSearch {
  manifestUrl: string;
  name?: string;
  enabled: boolean;
}

export interface SearchAddonInput extends SetupSearch {
  id?: string;
}
