import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ApiClient } from '../../core/http/api-client';
import { Metadata } from '../../media/media.models';
import { DiscoveryCatalog } from '../catalog.models';
import { CatalogBrowsePage } from './catalog-browse';

describe('CatalogBrowsePage', () => {
  const page = (offset: number, length: number): Metadata[] =>
    Array.from({ length }, (_, index) => ({
      identity: { sourceId: 'meta', sourceRevision: 1, resourceType: 'movie', contentId: 'tt' + (offset + index) },
      title: 'Movie ' + (offset + index),
      videos: [],
    }));
  const popular: DiscoveryCatalog = {
    key: { addonId: 'meta', type: 'movie', id: 'popular' },
    name: 'Popular',
    addonName: 'Metadata',
    sourceRevision: 1,
    searchable: false,
    browsable: true,
    pageable: true,
    extra: [{ name: 'genre', isRequired: false, options: ['Drama', 'Action'] }],
    visible: true,
    listed: true,
    global: true,
  };
  let catalogRequests: string[];
  let responses: Metadata[][];
  const api = {
    get: vi.fn(async (path: string): Promise<unknown> => {
      if (path === '/addons') return { metadata: [{ id: 'meta', enabled: true, manifest: { catalogs: [] } }], search: [] };
      if (path === '/discovery/catalogs') return [popular];
      catalogRequests.push(path);

      return responses.shift() ?? [];
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    catalogRequests = [];
    responses = [page(0, 3), page(3, 2)];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'discovery/:addonId/:type/:id', component: CatalogBrowsePage }]),
        provideLocationMocks(),
        provideTranslateService(),
        { provide: ApiClient, useValue: api },
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create();
    const browse = await harness.navigateByUrl(url, CatalogBrowsePage);

    await vi.waitFor(() => expect(browse.catalog() === null ? browse.error() : !browse.busy()).toBeTruthy());
    await harness.fixture.whenStable();
    harness.detectChanges();

    return { harness, browse };
  }

  it('lists the catalog with its options from the URL and loads further pages until it is exhausted', async () => {
    const { harness, browse } = await open('/discovery/meta/movie/popular?genre=Drama');

    expect(harness.routeNativeElement!.querySelector('h1')?.textContent).toContain('Popular | KZ.MOVIE');
    expect(browse.selectedExtras).toEqual({ genre: 'Drama' });
    expect(catalogRequests).toEqual(['/discovery/catalogs/meta/movie/popular?skip=0&genre=Drama']);
    expect(harness.routeNativeElement!.querySelectorAll('.cards app-media-card')).toHaveLength(3);
    await browse.loadMore();
    harness.detectChanges();
    expect(catalogRequests[1]).toBe('/discovery/catalogs/meta/movie/popular?skip=3&genre=Drama');
    expect(browse.items()).toHaveLength(5);
    await browse.loadMore();
    expect(browse.exhausted).toBe(true);
    await browse.loadMore();
    expect(catalogRequests).toHaveLength(3);
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).not.toContain('KZ.LOAD_MORE');
  });

  it('reloads from the first page with forceRefresh and applies a filter change to the URL', async () => {
    const { browse } = await open('/discovery/meta/movie/popular');

    responses = [page(0, 1)];
    await browse.reload();
    expect(catalogRequests.at(-1)).toBe('/discovery/catalogs/meta/movie/popular?skip=0&genre=&forceRefresh=true');
    expect(browse.items()).toHaveLength(1);
    browse.selectedExtras['genre'] = 'Action';
    responses = [page(0, 2)];
    await browse.filterChanged();
    expect(TestBed.inject(Router).url).toBe('/discovery/meta/movie/popular?genre=Action');
    expect(catalogRequests.at(-1)).toBe('/discovery/catalogs/meta/movie/popular?skip=0&genre=Action');
    expect(browse.items()).toHaveLength(2);
  });

  it('saves loaded pages in history and restores them instead of fetching again', async () => {
    const { harness } = await open('/discovery/meta/movie/popular');
    const catalogBrowse = (TestBed.inject(Location).getState() as { catalogBrowse: unknown }).catalogBrowse;

    expect(catalogBrowse).toEqual({ items: page(0, 3), exhausted: false, extras: { genre: '' } });
    catalogRequests = [];
    await TestBed.inject(Router).navigateByUrl('/discovery/meta/movie/other');
    await TestBed.inject(Router).navigateByUrl('/discovery/meta/movie/popular', { state: { catalogBrowse } });
    await vi.waitFor(() => expect(harness.routeNativeElement!.querySelector('h1')).not.toBeNull());
    harness.detectChanges();
    expect(catalogRequests).toEqual([]);
    expect(harness.routeNativeElement!.querySelectorAll('.cards app-media-card')).toHaveLength(3);
  });

  it('reports a catalog that is not in the inventory', async () => {
    const { harness } = await open('/discovery/meta/movie/missing');

    expect(harness.routeNativeElement!.textContent).toContain('KZ.CATALOG_NOT_FOUND');
    expect(catalogRequests).toEqual([]);
  });
});
