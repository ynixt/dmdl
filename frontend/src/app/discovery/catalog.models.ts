export interface CatalogExtra {
  name: string;
  isRequired: boolean;
  options?: string[] | null;
  default?: string | null;
}

export interface Catalog {
  id: string;
  type: string;
  name: string;
  searchable: boolean;
  browsable: boolean;
  pageable: boolean;
  extra?: CatalogExtra[] | null;
}
