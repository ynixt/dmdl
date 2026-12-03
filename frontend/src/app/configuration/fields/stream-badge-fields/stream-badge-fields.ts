import { Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';

@Component({
  selector: 'app-stream-badge-fields',
  imports: [FormsModule, TranslatePipe, ButtonModule],
  templateUrl: './stream-badge-fields.html',
  styleUrl: './stream-badge-fields.scss',
})
export class StreamBadgeFieldsComponent {
  readonly value = model('');
  readonly defaultValue = input('');
  readonly disabled = input(false);
  readonly prefix = input('settings');
}
