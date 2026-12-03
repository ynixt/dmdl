import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AccordionModule } from '@openng/optimus-ui/accordion';
import { ButtonModule } from '@openng/optimus-ui/button';
import { BackLinkComponent } from '../back-link/back-link';
import { ExternalLinksComponent } from '../external-links/external-links';
import { MediaHeroComponent } from '../media-hero/media-hero';
import { metadataCategory } from '../media-route';
import { ShowShell } from '../show-shell/show-shell';

@Component({
  selector: 'app-show',
  imports: [
    ExternalLinksComponent,
    AccordionModule,
    ButtonModule,
    BackLinkComponent,
    MediaHeroComponent,
    TranslatePipe,
    RouterLink,
  ],
  templateUrl: './show.html',
  styleUrls: ['../../shared/styles/debrid.scss', '../media-pages.scss'],
})
export class ShowPage {
  readonly category = metadataCategory;
  readonly shell = inject(ShowShell);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly expanded = signal<number | undefined>(undefined);
  readonly seasons = computed(() =>
    [...new Set(this.shell.metadata()?.videos.map((video) => video.season) ?? [])].sort(
      (a, b) => a - b,
    ),
  );
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      const season = params.get('season');
      this.expanded.set(season !== null && /^\d+$/.test(season) ? Number(season) : undefined);
    });
  }
  seasonPoster(season: number): string | null {
    return this.shell.metadata()?.seasonPosters?.[String(season)] ?? null;
  }
  episodes(season: number) {
    return (this.shell.metadata()?.videos ?? [])
      .filter((video) => video.season === season)
      .sort((a, b) => a.episode - b.episode);
  }
  expand(value: string | number | string[] | number[] | undefined | null): void {
    const season = typeof value === 'number' ? value : null;
    void this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParamsHandling: 'merge',
      queryParams: { season },
    });
  }
}
