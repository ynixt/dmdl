import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../../core/http/api-client';
import { Addons, SearchAddonInput } from './addon.models';

@Injectable({ providedIn: 'root' })
export class AddonsApi {
  private readonly http = inject(ApiClient);

  list(): Promise<Addons> {
    return this.http.get('/addons');
  }

  saveMetadata(addons: SearchAddonInput[]): Promise<Pick<Addons, 'metadata'>> {
    return this.http.put('/addons/metadata', addons);
  }

  saveSearch(addons: SearchAddonInput[]): Promise<Addons> {
    return this.http.put('/addons/search', addons);
  }
}
