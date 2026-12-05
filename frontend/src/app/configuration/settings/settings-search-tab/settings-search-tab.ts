import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { AppConfirmationService } from '../../../core/ui/confirmation.service';
import { SearchAddonInput } from '../../addons/addon.models';
import { SecretInputComponent } from '../../../shared/secret-input/secret-input';
import { SettingsDraftStore } from '../settings-draft.store';
import { SettingsFeedbackComponent } from '../settings-feedback/settings-feedback';
import { StreamBadgeFieldsComponent } from '../../fields/stream-badge-fields/stream-badge-fields';

@Component({
  selector: 'app-settings-search-tab',
  imports: [
    FormsModule,
    TranslatePipe,
    ButtonModule,
    InputTextModule,
    SecretInputComponent,
    SettingsFeedbackComponent,
    StreamBadgeFieldsComponent,
  ],
  styleUrls: ['../../../shared/styles/debrid.scss', '../../wizard.scss'],
  templateUrl: './settings-search-tab.html',
})
export class SettingsSearchTabComponent {
  private readonly confirmations = inject(AppConfirmationService);
  private readonly translate = inject(TranslateService);
  readonly store = inject(SettingsDraftStore);
  readonly slice = this.store.search;

  edit(index: number, value: Partial<SearchAddonInput>): void {
    this.slice.patch({
      addons: this.slice.draft().addons.map((row, i) => (i === index ? { ...row, ...value } : row)),
    });
  }

  add(): void {
    this.slice.patch({
      addons: [...this.slice.draft().addons, { name: '', manifestUrl: '', enabled: true }],
    });
    this.slice.errors.set({});
  }

  async remove(index: number): Promise<void> {
    const row = this.slice.draft().addons[index];

    if (!row) return;
    if (
      row.id &&
      !(await this.confirmations.confirm({
        header: this.translate.instant('KZ.REMOVE_ADDON'),
        message: this.translate.instant('KZ.REMOVE_SEARCH_ADDON_CONFIRM'),
        acceptLabel: this.translate.instant('KZ.REMOVE_ADDON'),
        rejectLabel: this.translate.instant('KZ.CANCEL'),
        danger: true,
      }))
    ) {
      return;
    }

    this.slice.patch({ addons: this.slice.draft().addons.filter((addon) => (row.id ? addon.id !== row.id : addon !== row)) });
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
