import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { MediaApi } from '../media.api';
import { Metadata } from '../media.models';
import { BackLinkComponent } from '../back-link/back-link';
import { ExternalLinksComponent } from '../external-links/external-links';
import { MediaHeroComponent } from '../media-hero/media-hero';
import { mediaContent, navigationPreview } from '../media-route';
import { ReleasesPanelComponent } from '../releases-panel/releases-panel';

@Component({
  selector: 'app-movie',
  imports: [
    ExternalLinksComponent,
    BackLinkComponent,
    MediaHeroComponent,
    ReleasesPanelComponent,
    TranslatePipe,
    RouterLink,
  ],
  templateUrl: './movie.html',
  styleUrl: '../../shared/styles/debrid.scss',
})
export class MoviePage {
  private readonly mediaApi = inject(MediaApi);
  private readonly route = inject(ActivatedRoute);
  private operation = 0;
  readonly metadata = signal<Metadata | null>(null);
  /** The card's data, shown while the full metadata loads. */
  readonly preview = signal<Metadata | null>(navigationPreview(inject(Router)));
  readonly error = signal('');
  readonly content = computed(() => (this.metadata() ? mediaContent(this.metadata()!) : null));

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      void this.load(params.get('id') ?? '');
    });
  }
  private async load(id: string): Promise<void> {
    const operation = ++this.operation;
    this.metadata.set(null);
    this.error.set('');
    try {
      const item = await this.mediaApi.metadata('movie', id);
      if (operation !== this.operation) return;
      if (item.identity.resourceType !== 'movie') throw { error: { error: 'KZ.UNSUPPORTED_TYPE' } };
      this.metadata.set(item);
    } catch (error) {
      if (operation === this.operation)
        this.error.set(
          (error as { error?: { error?: string } })?.error?.error ?? 'KZ.REQUEST_FAILED',
        );
    }
  }
}
