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
  metadata?: Addon;
  search: Addon[];
}

export interface SetupSearch {
  manifestUrl: string;
  name?: string;
  enabled: boolean;
}

export interface SearchAddonInput extends SetupSearch {
  id?: string;
}
