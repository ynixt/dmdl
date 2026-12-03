import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../core/http/api-client';
import { Content, Metadata, ReleasePage } from './media.models';

@Injectable({ providedIn: 'root' })
export class MediaApi {
  private readonly http = inject(ApiClient);

  metadata(kind: 'movie' | 'show', contentId: string, forceRefresh = false): Promise<Metadata> {
    const query = new URLSearchParams({ kind, contentId });
    if (forceRefresh) query.set('forceRefresh', 'true');
    return this.http.get('/discovery/meta?' + query);
  }

  releases(
    content: Content,
    addonId: string,
    page: number,
    forceRefresh: boolean,
  ): Promise<ReleasePage> {
    const query = new URLSearchParams({ addonId, page: String(page) });
    if (forceRefresh) query.set('forceRefresh', 'true');
    return this.http.post('/discovery/releases/page?' + query, content);
  }
}
