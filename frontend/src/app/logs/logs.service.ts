import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import type { LogFilters, LogPage } from '../core/live-events/live-log.models';

@Injectable({ providedIn: 'root' })
export class LogsService {
  private readonly http = inject(HttpClient);

  history(filters: LogFilters, before?: string) {
    let params = this.params(filters);

    if (before) params = params.set('before', before);

    return this.http.get<LogPage>(`${environment.apiBaseUrl}/logs`, { params });
  }

  private params(filters: LogFilters) {
    let params = new HttpParams().set('source', filters.source).set('text', filters.text);

    for (const level of filters.levels) params = params.append('levels', level);

    return params;
  }
}
