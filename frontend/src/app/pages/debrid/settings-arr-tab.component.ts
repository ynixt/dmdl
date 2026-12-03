import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { ArrSettingsFieldsComponent } from './arr-settings-fields.component';
import { SettingsDraftStore } from './settings-draft.store';
import { SettingsFeedbackComponent } from './settings-feedback.component';

@Component({
  selector: 'app-settings-arr-tab',
  imports: [TranslatePipe, ButtonModule, ArrSettingsFieldsComponent, SettingsFeedbackComponent],
  styleUrl: './wizard.scss',
  template: `
    <app-settings-feedback [error]="slice.error()" [message]="slice.message()" />
    <fieldset class="wizard-fields" [disabled]="slice.saving()" [attr.aria-busy]="slice.saving()">
      <app-arr-settings-fields
        prefix="settings-arr"
        [value]="slice.draft()"
        (valueChange)="slice.patch($event)"
        [errors]="slice.errors()"
        [disabled]="slice.saving()"
      />
    </fieldset>
    <footer class="wizard-footer">
      <p-button
        [label]="'KZ.SAVE_SETTINGS' | translate"
        icon="pi pi-save"
        [disabled]="!slice.dirty() || slice.saving()"
        [loading]="slice.saving()"
        (onClick)="store.saveArr()"
      />
    </footer>
  `,
})
export class SettingsArrTabComponent {
  readonly store = inject(SettingsDraftStore);
  readonly slice = this.store.arr;
}
