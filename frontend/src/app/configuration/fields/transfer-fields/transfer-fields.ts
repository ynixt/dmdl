import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { CheckboxModule } from '@openng/optimus-ui/checkbox';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { SelectModule } from '@openng/optimus-ui/select';
import { ToggleSwitchModule } from '@openng/optimus-ui/toggleswitch';
import { Settings } from '../../settings/settings.models';
import { InfoTipComponent } from '../../../shared/info-tip/info-tip';

@Component({
  selector: 'app-transfer-fields',
  imports: [
    FormsModule,
    TranslatePipe,
    CheckboxModule,
    InputTextModule,
    SelectModule,
    ToggleSwitchModule,
    InfoTipComponent,
  ],
  styleUrl: '../../../shared/styles/debrid.scss',
  templateUrl: './transfer-fields.html',
})
export class TransferFieldsComponent {
  readonly disabled = input(false);
  readonly changed = output<void>();
  readonly settings = input.required<Pick<Settings, 'maxConcurrentDownloads' | 'transfer'>>();
  readonly prefix = input('transfer');
  readonly allocations = ['NONE', 'PREALLOC', 'TRUNC', 'FALLOC'];

  changeConnections(connections: number): void {
    this.settings().transfer.maxConnectionPerServer = connections;
    this.settings().transfer.split = connections;
    this.changed.emit();
  }

  changeConcurrency(concurrency: number): void {
    this.settings().maxConcurrentDownloads = concurrency;
    this.settings().transfer.maxConcurrentPerDebrid = Math.min(
      this.settings().transfer.maxConcurrentPerDebrid ?? 1,
      concurrency,
    );
    this.changed.emit();
  }
}
