import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { SelectModule } from '@openng/optimus-ui/select';
import { SecretInputComponent } from '../../../shared/secret-input/secret-input';
import { SettingsDraftStore } from '../settings-draft.store';
import { SettingsFeedbackComponent } from '../settings-feedback/settings-feedback';

@Component({
  selector: 'app-settings-metadata-tab',
  imports: [
    FormsModule,
    TranslatePipe,
    ButtonModule,
    InputTextModule,
    SelectModule,
    SecretInputComponent,
    SettingsFeedbackComponent,
  ],
  styleUrls: ['../../../shared/styles/debrid.scss', '../../wizard.scss'],
  templateUrl: './settings-metadata-tab.html',
})
export class SettingsMetadataTabComponent {
  readonly store = inject(SettingsDraftStore);
  readonly slice = this.store.metadata;
  readonly languages = ['pt-BR', 'en-US'];
  changeAddon(field: 'name' | 'manifestUrl', value: string | null): void {
    this.slice.patch({ addon: { ...this.slice.draft().addon, [field]: value ?? '' } });
  }
}
