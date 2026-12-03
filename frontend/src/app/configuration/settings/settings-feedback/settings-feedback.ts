import { Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-settings-feedback',
  imports: [TranslatePipe],
  styleUrl: '../../../shared/styles/debrid.scss',
  templateUrl: './settings-feedback.html',
})
export class SettingsFeedbackComponent {
  readonly error = input('');
  readonly message = input('');
}
