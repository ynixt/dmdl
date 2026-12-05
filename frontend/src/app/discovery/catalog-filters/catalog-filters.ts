import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { SelectModule } from '@openng/optimus-ui/select';
import { CatalogFilter } from '../catalog.models';

/** The option selects of a catalog (genre and similar), shared by the discovery rows and the catalog page. */
@Component({
  selector: 'app-catalog-filters',
  imports: [FormsModule, TranslatePipe, SelectModule],
  templateUrl: './catalog-filters.html',
  styleUrl: './catalog-filters.scss',
})
export class CatalogFiltersComponent {
  readonly filters = input<CatalogFilter[]>([]);
  /** Selected value per filter name; edited in place. */
  readonly values = input.required<Record<string, string>>();
  readonly disabled = input(false);
  readonly changed = output<void>();

  select(name: string, value: string | null): void {
    // Clearing an optional filter yields null, which means "all".
    this.values()[name] = value ?? '';
    this.changed.emit();
  }
}
