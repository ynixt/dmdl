import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { SelectModule } from '@openng/optimus-ui/select';
import { injectLanguageOptions } from '../../../core/i18n/i18n.service';
import { SettingsDraftStore } from '../settings-draft.store';
import { SettingsFeedbackComponent } from '../settings-feedback/settings-feedback';

@Component({
  selector: 'app-settings-general-tab',
  imports: [FormsModule, TranslatePipe, ButtonModule, SelectModule, SettingsFeedbackComponent],
  styleUrls: ['../../../shared/styles/debrid.scss', '../../wizard.scss'],
  templateUrl: './settings-general-tab.html',
})
export class SettingsGeneralTabComponent {
  readonly store = inject(SettingsDraftStore);
  readonly slice = this.store.general;
  readonly languages = injectLanguageOptions();
}
