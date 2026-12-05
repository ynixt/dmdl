import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { SearchAddonInput } from '../../addons/addon.models';
import { SecretInputComponent } from '../../../shared/secret-input/secret-input';
import { SettingsDraftStore } from '../settings-draft.store';
import { SettingsFeedbackComponent } from '../settings-feedback/settings-feedback';

@Component({
  selector: 'app-settings-metadata-tab',
  imports: [FormsModule, TranslatePipe, ButtonModule, InputTextModule, SecretInputComponent, SettingsFeedbackComponent],
  styleUrls: ['../../../shared/styles/debrid.scss', '../../wizard.scss'],
  templateUrl: './settings-metadata-tab.html',
})
export class SettingsMetadataTabComponent {
  readonly store = inject(SettingsDraftStore);
  readonly slice = this.store.metadata;

  edit(index: number, value: Partial<SearchAddonInput>): void {
    this.slice.patch({
      addons: this.slice.draft().addons.map((row, position) => (position === index ? { ...row, ...value } : row)),
    });
  }

  add(): void {
    this.slice.patch({ addons: [...this.slice.draft().addons, { name: '', manifestUrl: '', enabled: true }] });
    this.slice.errors.set({});
  }

  remove(index: number): void {
    this.slice.patch({ addons: this.slice.draft().addons.filter((_, position) => position !== index) });
    this.slice.errors.set({});
  }

  move(index: number, direction: number): void {
    const addons = [...this.slice.draft().addons];
    const other = index + direction;

    if (other < 0 || other >= addons.length) return;
    [addons[index], addons[other]] = [addons[other], addons[index]];
    this.slice.patch({ addons });
    this.slice.errors.set({});
  }
}
