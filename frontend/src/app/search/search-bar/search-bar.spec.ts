import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Catalog } from '../../discovery/catalog.models';
import { GLOBAL_SEARCH, SearchBarComponent } from './search-bar';

describe('SearchBarComponent', () => {
  const catalog: Catalog = {
    id: 'search',
    type: 'movie',
    name: 'Movies',
    searchable: true,
    browsable: false,
    pageable: false,
  };

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService()] }));

  it('displays the four advertised search names verbatim in the selector', async () => {
    const names = ['Movies Search', 'Series Search', 'Anime Series Search', 'Anime Movies Search'];
    const fixture = TestBed.createComponent(SearchBarComponent);

    fixture.componentRef.setInput(
      'catalogs',
      names.map((name, index) => ({ ...catalog, id: String(index), name })),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.searchableCatalogs.map((item) => item.name)).toEqual(names);

    for (const catalog of fixture.componentInstance.searchableCatalogs) {
      fixture.componentRef.setInput('initialCatalog', catalog);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('p-select').textContent.trim()).toBe(catalog.name);
    }
  });

  it('lists searchable catalogs, restores initial values and emits trimmed searches', async () => {
    const fixture = TestBed.createComponent(SearchBarComponent);

    fixture.componentRef.setInput('catalogs', [{ ...catalog, id: 'browse', searchable: false }, catalog]);
    fixture.componentRef.setInput('initialCatalog', catalog);
    fixture.componentRef.setInput('initialQuery', ' dune ');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.searchableCatalogs).toEqual([catalog]);
    expect(fixture.nativeElement.querySelector('#query').value).toBe(' dune ');
    const emitted = vi.fn();

    fixture.componentInstance.submitted.subscribe(emitted);
    fixture.componentInstance.submit();
    expect(emitted).toHaveBeenCalledWith({ catalog, query: 'dune' });
  });

  it('disables submission for blank titles, missing catalogs and an active search', async () => {
    const fixture = TestBed.createComponent(SearchBarComponent);

    fixture.componentRef.setInput('catalogs', [catalog]);
    fixture.componentRef.setInput('initialQuery', '   ');
    fixture.detectChanges();
    await fixture.whenStable();
    const emitted = vi.fn();

    fixture.componentInstance.submitted.subscribe(emitted);
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(true);
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    expect(emitted).not.toHaveBeenCalled();
    fixture.componentInstance.query = 'dune';
    fixture.componentInstance.selected = null;
    fixture.componentInstance.submit();
    fixture.componentInstance.selected = GLOBAL_SEARCH;
    fixture.componentRef.setInput('busy', true);
    fixture.componentInstance.submit();
    expect(emitted).not.toHaveBeenCalled();
  });

  it('defaults to the global search, hides unlisted catalogs and emits a null catalog for global searches', async () => {
    const fixture = TestBed.createComponent(SearchBarComponent);
    const unlisted = { ...catalog, id: 'unlisted', listed: false };

    fixture.componentRef.setInput('catalogs', [catalog, unlisted]);
    fixture.componentRef.setInput('initialQuery', 'dune');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.options.map((option) => option.value)).toEqual([GLOBAL_SEARCH, 'movie:search']);
    expect(fixture.componentInstance.selected).toBe(GLOBAL_SEARCH);
    const emitted = vi.fn();

    fixture.componentInstance.submitted.subscribe(emitted);
    fixture.componentInstance.submit();
    expect(emitted).toHaveBeenCalledWith({ catalog: null, query: 'dune' });
  });

  it('omits the global search when no catalog takes part in it', async () => {
    const fixture = TestBed.createComponent(SearchBarComponent);

    fixture.componentRef.setInput('catalogs', [{ ...catalog, global: false }]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.options.map((option) => option.catalog)).toEqual([{ ...catalog, global: false }]);
    expect(fixture.componentInstance.selected).toBe('movie:search');
  });
});
