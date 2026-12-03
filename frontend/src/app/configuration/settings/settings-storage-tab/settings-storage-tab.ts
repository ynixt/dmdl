import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { SelectModule } from '@openng/optimus-ui/select';
import { SettingsApi } from '../settings.api';
import { Category, Content } from '../../../media/media.models';
import { SettingsDraftStore } from '../settings-draft.store';
import { SettingsFeedbackComponent } from '../settings-feedback/settings-feedback';
import { StorageFieldsComponent } from '../../fields/storage-fields/storage-fields';
import { TransferFieldsComponent } from '../../fields/transfer-fields/transfer-fields';
import { Aria2RestartComponent } from '../../fields/aria2-restart/aria2-restart';
import { FinalizationFieldsComponent } from '../../fields/finalization-fields/finalization-fields';

@Component({
  selector: 'app-settings-storage-tab',
  imports: [
    FormsModule,
    TranslatePipe,
    ButtonModule,
    SelectModule,
    SettingsFeedbackComponent,
    StorageFieldsComponent,
    TransferFieldsComponent,
    Aria2RestartComponent,
    FinalizationFieldsComponent,
  ],
  styleUrls: ['../../../shared/styles/debrid.scss', '../../wizard.scss'],
  templateUrl: './settings-storage-tab.html',
})
export class SettingsStorageTabComponent {
  readonly store = inject(SettingsDraftStore);
  readonly slice = this.store.storage;
  private readonly settingsApi = inject(SettingsApi);
  readonly categories: Category[] = ['MOVIE', 'SERIES', 'ANIME'];
  previewCategory: Category = 'MOVIE';
  readonly previewPath = signal('');

  restore(): Promise<void> {
    return this.store.run(
      this.slice,
      async () => {
        this.slice.patch({
          organization: await this.settingsApi.organizationDefaults(),
        });
        this.previewPath.set('');
      },
      '',
    );
  }

  preview(): Promise<void> {
    const episodic = this.previewCategory !== 'MOVIE';
    const content: Content = {
      identity: {
        sourceId: '00000000-0000-0000-0000-000000000001',
        sourceRevision: 1,
        resourceType: episodic ? 'series' : 'movie',
        contentId: 'preview',
        ...(episodic ? { videoId: 'preview:0:1' } : {}),
      },
      title: 'Example',
      year: 2024,
      category: this.previewCategory,
      ...(episodic ? { season: 0, episode: 1, episodeTitle: 'Arrival' } : {}),
    };

    return this.store.run(
      this.slice,
      async () => {
        const response = await this.settingsApi.previewOrganization({
          organization: this.slice.draft().organization,
          content,
          originalFileName: 'Example.Release.1080p.WEB-DL.H264-GROUP.mkv',
        });

        this.previewPath.set(response.path);
      },
      '',
    );
  }
}
