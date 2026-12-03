import { Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { Category } from '../media.models';
import { externalLinks } from './external-link-list';

/** Buttons opening the title on each database it has a mapped id for. */
@Component({
  selector: 'app-external-links',
  imports: [ButtonModule, TranslatePipe],
  templateUrl: './external-links.html',
  styleUrl: './external-links.scss',
})
export class ExternalLinksComponent {
  readonly mappedIds = input<Record<string, string> | undefined>();
  readonly category = input<Category | null>(null);
  readonly links = computed(() => externalLinks(this.mappedIds(), this.category()));
}
