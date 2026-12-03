import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ToggleSwitchModule } from '@openng/optimus-ui/toggleswitch';
import { FinalizationChecks } from '../../settings/settings.models';
import { InfoTipComponent } from '../../../shared/info-tip/info-tip';

/** The three integrity checks run while a completed download is placed in its destination. */
@Component({
  selector: 'app-finalization-fields',
  imports: [FormsModule, TranslatePipe, ToggleSwitchModule, InfoTipComponent],
  styleUrl: '../../../shared/styles/debrid.scss',
  templateUrl: './finalization-fields.html',
})
export class FinalizationFieldsComponent {
  readonly checks = input.required<FinalizationChecks>();
  readonly disabled = input(false);
  readonly changed = output<void>();
  readonly fields: { key: keyof FinalizationChecks; label: string }[] = [
    { key: 'hashDownloadedFile', label: 'KZ.FINALIZATION_HASH_DOWNLOAD' },
    { key: 'verifyCopy', label: 'KZ.FINALIZATION_VERIFY_COPY' },
    { key: 'verifyPlacedFile', label: 'KZ.FINALIZATION_VERIFY_PLACED' },
  ];
}
