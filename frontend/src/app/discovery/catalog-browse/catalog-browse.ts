import { Location } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { Addon } from '../../configuration/addons/addon.models';
import { AddonsApi } from '../../configuration/addons/addons.api';
import { BackLinkComponent } from '../../media/back-link/back-link';
import { MediaCardComponent } from '../../media/media-card/media-card';
import { Metadata } from '../../media/media.models';
import { mediaRoute } from '../../media/media-route';
import { Catalog, CatalogFilter, catalogFilters, catalogTypeLabel, initialFilterValue } from '../catalog.models';
import { CatalogFiltersComponent } from '../catalog-filters/catalog-filters';
import { DiscoveryApi } from '../discovery.api';

/** What the page keeps in its history entry, so Back from a title restores every loaded page. */
interface CatalogBrowseState {
  items: Metadata[];
  exhausted: boolean;
  extras: Record<string, string>;
}

/** Lists every title of one browsable catalog, loading further pages as the list end comes into view. */
@Component({
  selector: 'app-catalog-browse',
  imports: [TranslatePipe, ButtonModule, BackLinkComponent, CatalogFiltersComponent, MediaCardComponent],
  templateUrl: './catalog-browse.html',
  styleUrls: ['../../shared/styles/debrid.scss', './catalog-browse.scss'],
})
export class CatalogBrowsePage implements OnInit {
  private readonly addonsApi = inject(AddonsApi);
  private readonly discoveryApi = inject(DiscoveryApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly injector = inject(Injector);
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');
  private observer: IntersectionObserver | null = null;
  private revision = 0;
  readonly catalog = signal<Catalog | null>(null);
  readonly items = signal<Metadata[]>([]);
  readonly busy = signal(false);
  readonly failed = signal(false);
  readonly error = signal('');
  readonly skeletons = Array.from({ length: 12 }, (_, index) => index);
  filters: CatalogFilter[] = [];
  selectedExtras: Record<string, string> = {};
  exhausted = false;
  private fresh = false;
  private metadataManifests: Addon['manifest'][] = [];

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.revision++;
      this.observer?.disconnect();
    });
  }

  async ngOnInit(): Promise<void> {
    const params = this.route.snapshot.paramMap;
    const queryParams = this.route.snapshot.queryParamMap;

    try {
      const [addons, inventory] = await Promise.all([this.addonsApi.list(), this.discoveryApi.catalogs()]);

      if (this.destroyRef.destroyed) return;
      this.metadataManifests = addons.metadata.filter((addon) => addon.enabled).map((addon) => addon.manifest);
      const found = inventory.find(
        (catalog) =>
          catalog.browsable &&
          catalog.key.addonId === params.get('addonId') &&
          catalog.key.type === params.get('type') &&
          catalog.key.id === params.get('id'),
      );

      if (!found) {
        this.error.set('KZ.CATALOG_NOT_FOUND');

        return;
      }

      const catalog: Catalog = { ...found, ...found.key };

      this.filters = catalogFilters(catalog);
      this.selectedExtras = Object.fromEntries(
        this.filters.map((filter) => [filter.name, initialFilterValue(filter, queryParams.get(filter.name))]),
      );
      this.catalog.set(catalog);
      const saved = (this.location.getState() as { catalogBrowse?: CatalogBrowseState } | null)?.catalogBrowse;

      if (saved && this.filters.every((filter) => saved.extras[filter.name] === this.selectedExtras[filter.name])) {
        this.items.set(saved.items);
        this.exhausted = saved.exhausted;
        this.observeEnd();
      } else {
        await this.load();
      }
    } catch (error) {
      if (!this.destroyRef.destroyed) this.error.set((error as { error?: { error?: string } })?.error?.error ?? 'KZ.REQUEST_FAILED');
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  title(catalog: Catalog): string {
    return catalogTypeLabel(catalog.type);
  }

  commands(item: Metadata): string[] | null {
    return mediaRoute(item, this.metadataManifests);
  }

  async reload(forceRefresh = true): Promise<void> {
    if (!this.catalog()) return;
    this.revision++;
    this.busy.set(false);
    this.items.set([]);
    this.exhausted = false;
    this.fresh = forceRefresh;
    await this.load();
  }

  async filterChanged(): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: Object.fromEntries(Object.entries(this.selectedExtras).map(([name, value]) => [name, value || null])),
      replaceUrl: true,
    });
    await this.reload(false);
  }

  async loadMore(): Promise<void> {
    if (!this.busy() && !this.exhausted && !this.failed()) await this.load();
  }

  private async load(): Promise<void> {
    const catalog = this.catalog();

    if (!catalog || this.busy()) return;
    const revision = ++this.revision;
    const query = new URLSearchParams({ skip: String(this.items().length) });

    for (const filter of this.filters) query.set(filter.name, this.selectedExtras[filter.name] ?? '');

    if (this.fresh) query.set('forceRefresh', 'true');
    this.busy.set(true);
    this.failed.set(false);

    try {
      const items = await this.discoveryApi.catalog(catalog, query);

      if (revision !== this.revision) return;
      this.items.update((loaded) => [...loaded, ...items]);
      this.exhausted = !items.length || !catalog.pageable;
      this.saveState();
    } catch {
      if (revision === this.revision) this.failed.set(true);
    } finally {
      if (revision === this.revision) {
        this.busy.set(false);
        this.changeDetector.markForCheck();
        this.observeEnd();
      }
    }
  }

  private saveState(): void {
    const catalogBrowse: CatalogBrowseState = { items: this.items(), exhausted: this.exhausted, extras: { ...this.selectedExtras } };

    this.location.replaceState(this.location.path(), '', { ...(this.location.getState() as object), catalogBrowse });
  }

  /** Loads the next page whenever the end of the list is visible; the "Load more" button covers browsers without observers. */
  private observeEnd(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    afterNextRender(
      () => {
        const sentinel = this.sentinel()?.nativeElement;

        this.observer?.disconnect();

        if (!sentinel || this.exhausted) return;
        this.observer = new IntersectionObserver((entries) => {
          if (entries.some((entry) => entry.isIntersecting)) void this.loadMore();
        });
        this.observer.observe(sentinel);
      },
      { injector: this.injector },
    );
  }
}
