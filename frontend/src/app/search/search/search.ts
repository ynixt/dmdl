import { ChangeDetectorRef, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { Addons } from '../../configuration/addons/addon.models';
import { AddonsApi } from '../../configuration/addons/addons.api';
import { Catalog } from '../../discovery/catalog.models';
import { Metadata } from '../../media/media.models';
import { SearchApi } from '../search.api';
import { MediaCardComponent } from '../../media/media-card/media-card';
import { mediaRoute } from '../../media/media-route';
import { CatalogSearch, SearchBarComponent } from '../search-bar/search-bar';

@Component({
  selector: 'app-search',
  imports: [TranslatePipe, ButtonModule, SearchBarComponent, MediaCardComponent],
  templateUrl: './search.html',
  styleUrls: ['../../shared/styles/debrid.scss'],
})
export class SearchPage implements OnInit {
  private readonly addonsApi = inject(AddonsApi);
  private readonly searchApi = inject(SearchApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private requestRevision = 0;
  private addons: Addons = { search: [] };
  readonly busy = signal(false);
  readonly error = signal('');
  readonly results = signal<Metadata[]>([]);
  catalogs: Catalog[] = [];
  catalog: Catalog | null = null;
  query = '';
  skeletons = Array.from({ length: 12 }, (_, index) => index);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.requestRevision++;
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      this.addons = await this.addonsApi.list();
      if (this.destroyRef.destroyed) return;
      this.catalogs =
        this.addons.metadata?.manifest.catalogs.filter((item) => item.searchable) ?? [];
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
    this.catalog =
      this.catalogs.find((item) => `${item.type}:${item.id}` === params.get('catalog')) ??
      this.catalogs[0] ??
      null;
    await this.loadResults();
  }

  async search(value: CatalogSearch): Promise<void> {
    if (this.busy()) return;
    const navigated = await this.router.navigate(['/search'], {
      queryParams: { q: value.query.trim(), catalog: `${value.catalog.type}:${value.catalog.id}` },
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
    if (!this.query || !this.catalog) {
      this.results.set([]);
      this.busy.set(false);
      return;
    }
    if (this.results().length) this.skeletons = this.results().map((_, index) => index);
    this.busy.set(true);
    if (!forceRefresh) this.results.set([]);
    try {
      const results = await this.searchApi.search(
        {
          resourceType: this.catalog.type,
          catalogId: this.catalog.id,
          query: this.query,
        },
        forceRefresh,
      );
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

  mediaCommands(item: Metadata): string[] | null {
    return mediaRoute(item, this.addons.metadata?.manifest);
  }

  private showError(error: unknown): void {
    this.error.set((error as { error?: { error?: string } })?.error?.error ?? 'KZ.REQUEST_FAILED');
  }
}
