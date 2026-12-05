import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { By } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ApiClient } from '../../core/http/api-client';
import { Catalog, DiscoveryCatalog } from '../../discovery/catalog.models';
import { Metadata } from '../../media/media.models';
import { SearchPage } from './search';

describe('SearchPage', () => {
  const movie: Catalog = {
    id: 'search:movies',
    type: 'movie',
    name: 'Movies',
    searchable: true,
    browsable: false,
    pageable: false,
  };
  const series: Catalog = { ...movie, id: 'series', type: 'series', name: 'Series' };
  const item: Metadata = {
    identity: { sourceId: 'meta', sourceRevision: 1, resourceType: 'movie', contentId: 'tt1' },
    title: 'Dune',
    videos: [],
  };
  let global = false;
  const inventory = (): DiscoveryCatalog[] =>
    [movie, series].map(({ id, type, ...catalog }) => ({
      ...catalog,
      key: { addonId: 'meta', type, id },
      addonName: 'Meta',
      sourceRevision: 1,
      visible: true,
      listed: true,
      global,
    }));
  const api = {
    get: vi.fn(async (path: string): Promise<unknown> =>
      path === '/discovery/catalogs'
        ? inventory()
        : { metadata: [{ id: 'meta', enabled: true, manifest: { catalogs: [movie, series] } }], search: [] },
    ),
    post: vi.fn<(path: string, criteria?: unknown) => Promise<Metadata[]>>(async () => [item]),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    global = false;
    api.post.mockResolvedValue([item]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'search', component: SearchPage }]),
        provideLocationMocks(),
        provideTranslateService(),
        { provide: ApiClient, useValue: api },
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(url, SearchPage);

    await harness.fixture.whenStable();
    harness.detectChanges();

    return { harness, page };
  }

  it('shows card skeletons for a pending search and preserves the result count during reload', async () => {
    let finish!: (value: Metadata[]) => void;

    api.post.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/search?q=dune', SearchPage);

    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelectorAll('.cards app-media-card')).toHaveLength(12);
    expect(harness.routeNativeElement!.querySelectorAll('.cards p-skeleton')).toHaveLength(48);
    expect(harness.routeNativeElement!.textContent).not.toContain('KZ.LOADING');
    finish([item, item, item]);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('p-skeleton')).toBeNull();
    api.post.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = page.reload();

    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelectorAll('.cards app-media-card')).toHaveLength(3);
    expect(harness.routeNativeElement!.querySelectorAll('.cards p-skeleton')).toHaveLength(12);
    finish([item, item, item]);
    await pending;
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('p-skeleton')).toBeNull();
  });

  it('searches from the URL including catalog ids containing colons', async () => {
    const { harness, page } = await open('/search?q=%20dune%20&catalog=movie:search:movies');

    expect(page.catalog).toMatchObject({ ...movie, addonId: 'meta' });
    expect(page.query).toBe('dune');
    expect(api.post).toHaveBeenCalledWith('/discovery/search', {
      resourceType: 'movie',
      catalogId: movie.id,
      addonId: 'meta',
      query: 'dune',
    });
    expect(harness.routeNativeElement!.querySelector('.media-card')?.textContent).toContain('Dune');
    const link = harness.fixture.debugElement.query(By.directive(RouterLink)).injector.get(RouterLink);

    expect(harness.routeNativeElement!.querySelector('a.media-card')?.getAttribute('href')).toBe('/movie/tt1');
    expect(link.state).toEqual({ mediaPreview: item });
  });

  it('falls back to the first searchable catalog when the URL catalog is unknown', async () => {
    const { page } = await open('/search?q=dune&catalog=movie:missing');

    expect(page.catalog).toMatchObject({ ...movie, addonId: 'meta' });
    expect(api.post).toHaveBeenCalledWith('/discovery/search', {
      resourceType: 'movie',
      catalogId: movie.id,
      addonId: 'meta',
      query: 'dune',
    });
  });

  it.each(['/search', '/search?q=%20%20'])('prompts without requesting results for %s', async (url) => {
    const { harness } = await open(url);

    expect(api.post).not.toHaveBeenCalled();
    expect(harness.routeNativeElement!.textContent).toContain('KZ.SEARCH_PROMPT');
  });

  it('replaces the URL for subsequent searches and reloads the active query with forceRefresh', async () => {
    const { page, harness } = await open('/search?q=dune&catalog=movie:search:movies');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    await page.search({ catalog: page.catalogs[1], query: ' arrival ' });
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(navigate).toHaveBeenCalledWith(['/search'], {
      queryParams: { q: 'arrival', catalog: 'meta:series:series' },
      replaceUrl: true,
    });
    expect(api.post).toHaveBeenLastCalledWith('/discovery/search', {
      resourceType: 'series',
      catalogId: 'series',
      addonId: 'meta',
      query: 'arrival',
    });
    let finish!: (items: Metadata[]) => void;

    api.post.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = page.reload();

    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('.row p-button button')?.hasAttribute('disabled')).toBe(true);
    expect(api.post).toHaveBeenLastCalledWith('/discovery/search?forceRefresh=true', {
      resourceType: 'series',
      catalogId: 'series',
      addonId: 'meta',
      query: 'arrival',
    });
    await page.reload();
    finish([item]);
    await pending;
    expect(page.results()).toEqual([item]);
  });

  it('searches every global catalog by default and groups the results in collapsible panels', async () => {
    global = true;
    let finishSeries!: (items: Metadata[]) => void;

    api.post.mockImplementation(async (_path: string, criteria?: unknown) =>
      (criteria as { catalogId: string }).catalogId === 'series'
        ? new Promise<Metadata[]>((resolve) => {
            finishSeries = resolve;
          })
        : [item],
    );
    const { harness, page } = await open('/search?q=dune');

    expect(page.global).toBe(true);
    expect(page.catalog).toBeNull();
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(page.groups().map((group) => [group.catalog.id, group.busy, group.results.length])).toEqual([
      [movie.id, false, 1],
      ['series', true, 0],
    ]);
    const panels = harness.routeNativeElement!.querySelectorAll('p-panel');

    expect(panels).toHaveLength(2);
    expect(panels[0].textContent).toContain('Movies | KZ.MOVIE');
    expect(panels[0].querySelector('button')).not.toBeNull();
    finishSeries([]);
    await vi.waitFor(() => expect(page.busy()).toBe(false));
    harness.detectChanges();
    expect(panels[1].textContent).toContain('KZ.NO_SEARCH_RESULTS');
    api.post.mockResolvedValue([item]);
  });

  it('navigates to the global search when the search bar submits it', async () => {
    global = true;
    const { page } = await open('/search');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    await page.search({ catalog: null, query: 'dune' });
    expect(navigate).toHaveBeenCalledWith(['/search'], { queryParams: { q: 'dune', catalog: 'global' }, replaceUrl: true });
  });
});
