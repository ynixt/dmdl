import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../../core/http/api-client';
import { Content } from '../../media/media.models';
import { ArrSettings, ArrTitlePreview } from '../fields/arr-settings-fields/arr.models';
import { Organization, Settings, StorageDirectories } from './settings.models';

@Injectable({ providedIn: 'root' })
export class SettingsApi {
  private readonly http = inject(ApiClient);

  load(): Promise<Settings> {
    return this.http.get('/settings');
  }

  changePassword(currentPassword: string, newPassword: string): Promise<void> {
    return this.http.put('/auth/password', { currentPassword, newPassword });
  }

  save(
    changes: Partial<
      Pick<Settings, 'locale' | 'streamBadgeJson' | 'organization' | 'transfer' | 'finalization' | 'maxConcurrentDownloads'>
    >,
  ): Promise<Settings> {
    return this.http.put('/settings', changes);
  }

  badgeDefaults(): Promise<{ streamBadgeJson: string }> {
    return this.http.get('/settings/stream-badges/defaults');
  }

  organizationDefaults(): Promise<Organization> {
    return this.http.get('/settings/organization/defaults');
  }

  previewOrganization(body: { organization: Organization; content: Content; originalFileName: string }): Promise<{ path: string }> {
    return this.http.post('/settings/organization/preview', body);
  }

  directories(path: string): Promise<StorageDirectories> {
    return this.http.get('/storage/directories?path=' + encodeURIComponent(path));
  }

  loadArr(): Promise<ArrSettings> {
    return this.http.get('/settings/arr');
  }

  saveArr(settings: ArrSettings): Promise<ArrSettings> {
    return this.http.put('/settings/arr', settings);
  }

  previewArrTitle(body: { titleTemplate: string }): Promise<ArrTitlePreview> {
    return this.http.post('/settings/arr/title-preview', body);
  }
}
