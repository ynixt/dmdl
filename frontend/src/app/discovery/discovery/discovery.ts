import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChangeDetectorRef, Component, computed, DestroyRef, effect, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { DialogModule } from '@openng/optimus-ui/dialog';
import { TabsModule } from '@openng/optimus-ui/tabs';
import { ToggleSwitchModule } from '@openng/optimus-ui/toggleswitch';
import { Addon } from '../../configuration/addons/addon.models';
import { AddonsApi } from '../../configuration/addons/addons.api';
import { Catalog, DiscoveryCatalog, catalogId, catalogTypeLabel, searchCatalogs } from '../catalog.models';
import { CatalogRowComponent, CatalogRowSnapshot } from '../catalog-row/catalog-row';
import { DiscoveryApi } from '../discovery.api';
import { CatalogSearch, GLOBAL_SEARCH, SearchBarComponent } from '../../search/search-bar/search-bar';

type EditorTab = 'search' | 'discover';

interface DiscoveryRows {
  rows: Record<string, CatalogRowSnapshot>;
  hidden: string[];
}

@Component({
  selector: 'app-discovery',
  imports: [
    TranslatePipe,
    SearchBarComponent,
    CatalogRowComponent,
    DialogModule,
    ButtonModule,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    FormsModule,
    ToggleSwitchModule,
    TabsModule,
  ],
  templateUrl: './discovery.html',
  styleUrls: ['../../shared/styles/debrid.scss', './discovery.scss'],
})
export class DiscoveryPage implements OnInit {
  private readonly addonsApi = inject(AddonsApi);
  private readonly discoveryApi = inject(DiscoveryApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly error = signal('');
  readonly hidden = signal<string[]>([]);
  readonly editing = toSignal(this.route.queryParamMap);
  readonly inventory = signal<DiscoveryCatalog[] | null>(null);
  private readonly visibleRows = computed(() =>
    (this.inventory() ?? []).filter((catalog) => catalog.browsable && catalog.visible).map((catalog) => ({ ...catalog, ...catalog.key })),
  );
  readonly editor = signal<DiscoveryCatalog[]>([]);
  readonly searchEditor = signal<DiscoveryCatalog[]>([]);
  readonly allVisible = computed(() => this.editor().every((catalog) => catalog.visible));
  readonly allListed = computed(() => this.searchEditor().every((catalog) => catalog.listed));
  readonly allGlobal = computed(() => this.searchEditor().every((catalog) => catalog.global));
  readonly editorError = signal('');
  /** Each editor tab saves only its own catalogs. */
  readonly editorTab = signal<EditorTab>('search');
  readonly editorSaved = signal(false);
  private editorLoaded = false;
  readonly saving = signal(false);
  metadataManifests: Addon['manifest'][] = [];
  catalogs: Catalog[] = [];
  snapshots: Record<string, CatalogRowSnapshot> = {};
  restored: Record<string, CatalogRowSnapshot> = {};

  constructor() {
    // Loads both tabs once per opening, so saving one tab keeps the unsaved edits of the other.
    effect(() => {
      const available = this.inventory();
      const open = !!this.editing()?.has('editCatalogs');

      if (!open) {
        this.editorLoaded = false;

        return;
      }

      if (available && !this.editorLoaded) {
        this.editorLoaded = true;
        this.editor.set(available.filter((catalog) => catalog.browsable));
        this.searchEditor.set(available.filter((catalog) => catalog.searchable));
        this.editorTab.set('search');
        this.editorError.set('');
        this.editorSaved.set(false);
      }
    });
  }

  get rows(): Catalog[] {
    return this.visibleRows();
  }

  async ngOnInit(): Promise<void> {
    try {
      const [addons, inventory] = await Promise.all([this.addonsApi.list(), this.discoveryApi.catalogs()]);

      if (this.destroyRef.destroyed) return;
      this.catalogs = searchCatalogs(inventory);
      this.metadataManifests = addons.metadata.filter((addon) => addon.enabled).map((addon) => addon.manifest);
      this.inventory.set(inventory);
      const saved = (this.location.getState() as { discoveryRows?: DiscoveryRows } | null)?.discoveryRows;

      if (saved) {
        this.restored = saved.rows;
        this.snapshots = { ...saved.rows };
        this.hidden.set(
          saved.hidden.filter(
            (key) => !this.rows.some((catalog) => this.key(catalog) === key && catalog.extra?.some((extra) => extra.options?.length)),
          ),
        );
      }
    } catch (error) {
      this.error.set((error as { error?: { error?: string } })?.error?.error ?? 'KZ.REQUEST_FAILED');
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  key(catalog: Catalog): string {
    return `${catalogId(catalog)}:${catalog.sourceRevision}`;
  }

  readonly catalogId = catalogId;

  async search(value: CatalogSearch): Promise<void> {
    await this.router.navigate(['/search'], {
      queryParams: { q: value.query.trim(), catalog: value.catalog ? catalogId(value.catalog) : GLOBAL_SEARCH },
    });
  }

  update(catalog: Catalog, snapshot: CatalogRowSnapshot): void {
    this.snapshots[this.key(catalog)] = snapshot;
    this.save();
  }

  hide(catalog: Catalog): void {
    this.hidden.update((hidden) => [...hidden, this.key(catalog)]);
    this.save();
  }

  save(): void {
    const discoveryRows: DiscoveryRows = {
      rows: this.snapshots,
      hidden: this.hidden(),
    };

    this.location.replaceState(this.router.url, '', {
      ...(this.location.getState() as object),
      discoveryRows,
    });
  }

  moveCatalog(index: number, direction: number): void {
    const catalogs = [...this.editor()];
    const target = index + direction;

    if (target < 0 || target >= catalogs.length) return;
    [catalogs[index], catalogs[target]] = [catalogs[target], catalogs[index]];
    this.editor.set(catalogs);
  }

  dropCatalog(event: CdkDragDrop<DiscoveryCatalog[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    const catalogs = [...this.editor()];

    moveItemInArray(catalogs, event.previousIndex, event.currentIndex);
    this.editor.set(catalogs);
  }

  catalogTypeLabel(catalog: DiscoveryCatalog): string {
    return catalogTypeLabel(catalog.key.type);
  }

  setAllVisibility(visible: boolean): void {
    this.editor.update((catalogs) => catalogs.map((catalog) => ({ ...catalog, visible })));
  }

  setAllSearchPreference(field: 'listed' | 'global', value: boolean): void {
    this.searchEditor.update((catalogs) => catalogs.map((catalog) => ({ ...catalog, [field]: value })));
  }

  setSearchPreference(index: number, field: 'listed' | 'global', value: boolean): void {
    this.searchEditor.update((catalogs) =>
      catalogs.map((catalog, position) => (position === index ? { ...catalog, [field]: value } : catalog)),
    );
  }

  setVisibility(index: number, visible: boolean): void {
    this.editor.update((catalogs) => catalogs.map((catalog, position) => (position === index ? { ...catalog, visible } : catalog)));
  }

  selectEditorTab(tab: string | number | undefined): void {
    if (tab !== 'search' && tab !== 'discover') return;
    this.editorTab.set(tab);
    this.editorError.set('');
    this.editorSaved.set(false);
  }

  async setEditorOpen(open: boolean): Promise<void> {
    if (this.saving()) return;
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { editCatalogs: open ? true : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      state: this.location.getState() as object,
    });
  }

  async saveLayout(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.editorError.set('');
    this.editorSaved.set(false);
    const search = this.editorTab() === 'search';

    try {
      const previouslyVisible = new Set(this.rows.map((catalog) => this.key(catalog)));
      const updated = await this.discoveryApi.saveLayout({
        browse: search ? [] : this.editor().map(({ key, visible }) => ({ key, visible })),
        search: search ? this.searchEditor().map(({ key, listed, global }) => ({ key, listed, global })) : [],
      });

      if (this.destroyRef.destroyed) return;
      this.inventory.set(updated);
      this.catalogs = searchCatalogs(updated);
      this.hidden.update((hidden) => hidden.filter((key) => previouslyVisible.has(key)));
      this.editorSaved.set(true);
    } catch (error) {
      this.editorError.set((error as { error?: { error?: string } })?.error?.error ?? 'KZ.REQUEST_FAILED');
    } finally {
      this.saving.set(false);
    }
  }
}
