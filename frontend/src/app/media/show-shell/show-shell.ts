import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { MediaApi } from '../media.api';
import { Metadata } from '../media.models';
import { BackLinkComponent } from '../back-link/back-link';
import { MediaHeroComponent } from '../media-hero/media-hero';
import { categoryPrefix, metadataCategory, navigationPreview } from '../media-route';

@Component({
  selector: 'app-show-shell',
  imports: [RouterOutlet, RouterLink, TranslatePipe, BackLinkComponent, MediaHeroComponent],
  templateUrl: './show-shell.html',
  styleUrls: ['../../shared/styles/debrid.scss', '../media-pages.scss'],
})
export class ShowShell {
  private readonly mediaApi = inject(MediaApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private operation = 0;
  private loadedId: string | null = null;
  readonly metadata = signal<Metadata | null>(null);
  readonly preview = signal<Metadata | null>(navigationPreview(inject(Router)));
  readonly error = signal('');
  readonly reloading = signal<'seasons' | number | null>(null);

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      // `/show/:id` → `/anime/:id` reuses this shell; only a different title needs loading.
      const id = params.get('id');
      if (id === this.loadedId) return;
      this.loadedId = id;
      this.metadata.set(null);
      void this.load(false);
    });
  }
  async reload(location: 'seasons' | number = 'seasons'): Promise<void> {
    if (this.reloading() !== null) return;
    this.reloading.set(location);
    await this.load(true);
  }
  private async load(forceRefresh: boolean): Promise<void> {
    const operation = ++this.operation;
    this.error.set('');
    try {
      // The backend finds the addon type itself: `/anime` titles are often `series` to the addon.
      const item = await this.mediaApi.metadata(
        'show',
        this.route.snapshot.paramMap.get('id') ?? '',
        forceRefresh,
      );
      if (operation !== this.operation) return;
      const category = metadataCategory(item);
      if (category !== 'SERIES' && category !== 'ANIME')
        throw { error: { error: 'KZ.UNSUPPORTED_TYPE' } };
      this.metadata.set(item);
      const prefix = categoryPrefix(category).slice(1);
      const tree = this.router.parseUrl(this.router.url);
      const segments = tree.root.children['primary']?.segments;
      if (segments?.length && segments[0].path !== prefix) {
        segments[0].path = prefix;
        await this.router.navigateByUrl(tree, { replaceUrl: true });
      }
    } catch (error) {
      if (operation === this.operation)
        this.error.set(
          (error as { error?: { error?: string } })?.error?.error ?? 'KZ.REQUEST_FAILED',
        );
    } finally {
      if (operation === this.operation) this.reloading.set(null);
    }
  }
}
