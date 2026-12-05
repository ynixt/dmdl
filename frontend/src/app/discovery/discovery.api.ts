import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../core/http/api-client';
import { Metadata } from '../media/media.models';
import { Catalog, CatalogLayout, DiscoveryCatalog } from './catalog.models';

@Injectable({ providedIn: 'root' })
export class DiscoveryApi {
  private readonly http = inject(ApiClient);

  catalogs(): Promise<DiscoveryCatalog[]> {
    return this.http.get('/discovery/catalogs');
  }

  saveLayout(layout: CatalogLayout): Promise<DiscoveryCatalog[]> {
    return this.http.put('/discovery/catalogs/layout', layout);
  }

  catalog(catalog: Catalog, query: URLSearchParams): Promise<Metadata[]> {
    const path = [catalog.addonId, catalog.type, catalog.id].filter((segment): segment is string => !!segment).map(encodeURIComponent);

    return this.http.get(`/discovery/catalogs/${path.join('/')}?${query}`);
  }
}
