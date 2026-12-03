import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BackLinkComponent } from '../back-link/back-link';
import { MediaHeroComponent } from '../media-hero/media-hero';
import { mediaContent } from '../media-route';
import { ReleasesPanelComponent } from '../releases-panel/releases-panel';
import { ShowShell } from '../show-shell/show-shell';

@Component({
  selector: 'app-episode',
  imports: [
    BackLinkComponent,
    MediaHeroComponent,
    ReleasesPanelComponent,
    RouterLink,
    TranslatePipe,
    DatePipe,
  ],
  templateUrl: './episode.html',
  styleUrl: '../../shared/styles/debrid.scss',
})
export class EpisodePage {
  readonly shell = inject(ShowShell);
  private readonly route = inject(ActivatedRoute);
  readonly season = signal('');
  readonly episode = signal('');
  readonly video = computed(() =>
    this.shell
      .metadata()
      ?.videos.find(
        (video) =>
          String(video.season) === this.season() && String(video.episode) === this.episode(),
      ),
  );
  readonly content = computed(() =>
    this.video() ? mediaContent(this.shell.metadata()!, this.video()) : null,
  );
  readonly parent = computed(() => [
    this.shell.metadata()?.category === 'ANIME' ? '/anime' : '/show',
    this.route.parent?.snapshot.paramMap.get('id') ?? '',
  ]);
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      this.season.set(params.get('season') ?? '');
      this.episode.set(params.get('episode') ?? '');
    });
  }
}
