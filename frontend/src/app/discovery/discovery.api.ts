import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../core/http/api-client';
import { Metadata } from '../media/media.models';
import { Catalog } from './catalog.models';

@Injectable({ providedIn: 'root' })
export class DiscoveryApi {
  private readonly http = inject(ApiClient);

  catalog(catalog: Catalog, query: URLSearchParams): Promise<Metadata[]> {
    return this.http.get(
      `/discovery/catalogs/${encodeURIComponent(catalog.type)}/${encodeURIComponent(catalog.id)}?${query}`,
    );
  }
}
