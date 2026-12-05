import { ChangeDetectorRef, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { Addons } from '../../configuration/addons/addon.models';
import { AddonsApi } from '../../configuration/addons/addons.api';
import { PanelModule } from '@openng/optimus-ui/panel';
import { Catalog, catalogId, catalogTypeLabel, searchCatalogs } from '../../discovery/catalog.models';
import { DiscoveryApi } from '../../discovery/discovery.api';
import { Metadata } from '../../media/media.models';
import { SearchApi } from '../search.api';
import { MediaCardComponent } from '../../media/media-card/media-card';
import { mediaRoute } from '../../media/media-route';
import { CatalogSearch, GLOBAL_SEARCH, SearchBarComponent } from '../search-bar/search-bar';

/** Results of one catalog in a global search. */
export interface SearchGroup {
  catalog: Catalog;
  busy: boolean;
  error: string;
  results: Metadata[];
}

@Component({
  selector: 'app-search',
  imports: [TranslatePipe, ButtonModule, PanelModule, SearchBarComponent, MediaCardComponent],
  templateUrl: './search.html',
  styleUrls: ['../../shared/styles/debrid.scss', './search.scss'],
})
export class SearchPage implements OnInit {
  private readonly addonsApi = inject(AddonsApi);
  private readonly searchApi = inject(SearchApi);
  private readonly discoveryApi = inject(DiscoveryApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private requestRevision = 0;
  private addons: Addons = { metadata: [], search: [] };
  readonly busy = signal(false);
  readonly error = signal('');
  readonly results = signal<Metadata[]>([]);
  readonly groups = signal<SearchGroup[]>([]);
  catalogs: Catalog[] = [];
  /** Selected catalog; `null` with [global] set searches every global catalog. */
  catalog: Catalog | null = null;
  global = false;
  query = '';
  skeletons = Array.from({ length: 12 }, (_, index) => index);
  readonly groupSkeletons = Array.from({ length: 6 }, (_, index) => index);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.requestRevision++;
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [addons, inventory] = await Promise.all([this.addonsApi.list(), this.discoveryApi.catalogs()]);

      if (this.destroyRef.destroyed) return;
      this.addons = addons;
      this.catalogs = searchCatalogs(inventory);
      this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
        void this.restoreFromUrl(params);
      });
    } catch (error) {
      this.showError(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  private async restoreFromUrl(params: ParamMap): Promise<void> {
    this.query = (params.get('q') ?? '').trim();
    const requested = params.get('catalog');
    const listed = this.catalogs.filter((item) => item.listed !== false);
    const selected =
      requested === GLOBAL_SEARCH
        ? undefined
        : (listed.find((item) => catalogId(item) === requested) ?? listed.find((item) => `${item.type}:${item.id}` === requested));

    this.global = !selected && this.globalCatalogs().length > 0;
    this.catalog = selected ?? (this.global ? null : (listed[0] ?? null));
    await this.loadResults();
  }

  async search(value: CatalogSearch): Promise<void> {
    if (this.busy()) return;
    const navigated = await this.router.navigate(['/search'], {
      queryParams: { q: value.query.trim(), catalog: value.catalog ? catalogId(value.catalog) : GLOBAL_SEARCH },
      replaceUrl: true,
    });

    if (!navigated) await this.loadResults();
  }

  async reload(): Promise<void> {
    if (!this.busy()) await this.loadResults(true);
  }

  private async loadResults(forceRefresh = false): Promise<void> {
    const revision = ++this.requestRevision;

    this.error.set('');

    if (!this.query || (!this.catalog && !this.global)) {
      this.results.set([]);
      this.groups.set([]);
      this.busy.set(false);

      return;
    }

    if (!this.catalog) {
      this.results.set([]);
      await this.loadGroups(revision, forceRefresh);

      return;
    }

    this.groups.set([]);

    if (this.results().length) this.skeletons = this.results().map((_, index) => index);
    this.busy.set(true);

    if (!forceRefresh) this.results.set([]);

    try {
      const results = await this.searchIn(this.catalog, forceRefresh);

      if (revision === this.requestRevision) this.results.set(results);
    } catch (error) {
      if (revision === this.requestRevision) this.showError(error);
    } finally {
      if (revision === this.requestRevision) {
        this.busy.set(false);
        this.changeDetector.markForCheck();
      }
    }
  }

  /** Searches every global catalog in parallel; each group fills in as its own answer arrives. */
  private async loadGroups(revision: number, forceRefresh: boolean): Promise<void> {
    const catalogs = this.globalCatalogs();
    const previous = new Map(this.groups().map((group) => [catalogId(group.catalog), group.results]));

    this.groups.set(
      catalogs.map((catalog) => ({
        catalog,
        busy: true,
        error: '',
        results: forceRefresh ? (previous.get(catalogId(catalog)) ?? []) : [],
      })),
    );
    this.busy.set(true);
    await Promise.all(
      catalogs.map(async (catalog, index) => {
        let update: Partial<SearchGroup>;

        try {
          update = { results: await this.searchIn(catalog, forceRefresh) };
        } catch (error) {
          update = { error: this.errorKey(error) };
        }

        if (revision !== this.requestRevision) return;
        this.groups.update((groups) =>
          groups.map((group, position) => (position === index ? { ...group, ...update, busy: false } : group)),
        );
        this.changeDetector.markForCheck();
      }),
    );

    if (revision === this.requestRevision) {
      this.busy.set(false);
      this.changeDetector.markForCheck();
    }
  }

  private searchIn(catalog: Catalog, forceRefresh: boolean): Promise<Metadata[]> {
    return this.searchApi.search(
      {
        resourceType: catalog.type,
        catalogId: catalog.id,
        addonId: catalog.addonId,
        query: this.query,
      },
      forceRefresh,
    );
  }

  private globalCatalogs(): Catalog[] {
    return this.catalogs.filter((item) => item.global !== false);
  }

  typeLabel(catalog: Catalog): string {
    return catalogTypeLabel(catalog.type);
  }

  mediaCommands(item: Metadata): string[] | null {
    return mediaRoute(
      item,
      this.addons.metadata.filter((addon) => addon.enabled).map((addon) => addon.manifest),
    );
  }

  private showError(error: unknown): void {
    this.error.set(this.errorKey(error));
  }

  private errorKey(error: unknown): string {
    return (error as { error?: { error?: string } })?.error?.error ?? 'KZ.REQUEST_FAILED';
  }
}
