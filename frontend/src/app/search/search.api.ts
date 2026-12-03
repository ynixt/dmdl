import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../core/http/api-client';
import { Metadata } from '../media/media.models';

@Injectable({ providedIn: 'root' })
export class SearchApi {
  private readonly http = inject(ApiClient);

  search(
    criteria: { resourceType: string; catalogId: string; query: string },
    forceRefresh: boolean,
  ): Promise<Metadata[]> {
    return this.http.post(
      '/discovery/search' + (forceRefresh ? '?forceRefresh=true' : ''),
      criteria,
    );
  }
}
