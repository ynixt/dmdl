import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TooltipModule } from '@openng/optimus-ui/tooltip';

let nextId = 0;

/**
 * An "i" button that explains a setting. The tooltip opens on hover and on focus (a tap focuses the button on touch
 * screens), and the text is also linked with aria-describedby so assistive technology reads it without the tooltip.
 */
@Component({
  selector: 'app-info-tip',
  imports: [TranslatePipe, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './info-tip.html',
  styleUrl: './info-tip.scss',
})
export class InfoTipComponent {
  /** Translation key of the explanation. */
  readonly text = input.required<string>();
  /** Translation key of the field name, used in the button's accessible name. */
  readonly field = input.required<string>();
  readonly descriptionId = `info-tip-${nextId++}`;
}
