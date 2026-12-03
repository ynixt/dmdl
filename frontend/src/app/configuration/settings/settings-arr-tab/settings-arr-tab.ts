import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { ArrSettingsFieldsComponent } from '../../fields/arr-settings-fields/arr-settings-fields';
import { SettingsDraftStore } from '../settings-draft.store';
import { SettingsFeedbackComponent } from '../settings-feedback/settings-feedback';

@Component({
  selector: 'app-settings-arr-tab',
  imports: [TranslatePipe, ButtonModule, ArrSettingsFieldsComponent, SettingsFeedbackComponent],
  styleUrl: '../../wizard.scss',
  templateUrl: './settings-arr-tab.html',
})
export class SettingsArrTabComponent {
  readonly store = inject(SettingsDraftStore);
  readonly slice = this.store.arr;
}
