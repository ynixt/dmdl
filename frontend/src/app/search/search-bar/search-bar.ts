import { Component, effect, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { SelectModule } from '@openng/optimus-ui/select';
import { Catalog, catalogId } from '../../discovery/catalog.models';

/** Picker value of the global search, which queries every catalog marked for it. */
export const GLOBAL_SEARCH = 'global';

export interface CatalogSearch {
  /** `null` searches every global catalog at once. */
  catalog: Catalog | null;
  query: string;
}

interface CatalogOption {
  value: string;
  catalog: Catalog | null;
}

@Component({
  selector: 'app-search-bar',
  imports: [FormsModule, TranslatePipe, ButtonModule, InputTextModule, SelectModule],
  templateUrl: './search-bar.html',
  styleUrl: '../../shared/styles/debrid.scss',
})
export class SearchBarComponent {
  readonly catalogs = input<Catalog[]>([]);
  /** Catalog to preselect; `null` selects the global search when it is available. */
  readonly initialCatalog = input<Catalog | null>(null);
  readonly initialQuery = input('');
  readonly busy = input(false);
  readonly submitted = output<CatalogSearch>();
  searchableCatalogs: Catalog[] = [];
  options: CatalogOption[] = [];
  selected: string | null = null;
  query = '';

  constructor() {
    effect(() => {
      const searchable = this.catalogs().filter((item) => item.searchable);

      this.searchableCatalogs = searchable.filter((item) => item.listed !== false);
      this.options = [
        ...(searchable.some((item) => item.global !== false) ? [{ value: GLOBAL_SEARCH, catalog: null }] : []),
        ...this.searchableCatalogs.map((catalog) => ({ value: catalogId(catalog), catalog })),
      ];
      const initial = this.initialCatalog();
      const requested = initial && catalogId(initial);

      this.selected = this.options.find((option) => option.value === requested)?.value ?? this.options[0]?.value ?? null;
    });
    effect(() => {
      this.query = this.initialQuery();
    });
  }

  submit(): void {
    const query = this.query.trim();
    const option = this.options.find((item) => item.value === this.selected);

    if (this.busy() || !option || !query) return;
    this.submitted.emit({ catalog: option.catalog, query });
  }
}
