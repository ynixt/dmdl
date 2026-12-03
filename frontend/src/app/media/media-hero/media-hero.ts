import { Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RatingSource } from '../media.models';

/** Database names are brands, not translated. */
const SOURCE_LABELS: Record<RatingSource, string> = { IMDB: 'IMDb', KITSU: 'Kitsu' };

@Component({
  selector: 'app-media-hero',
  imports: [TranslatePipe],
  templateUrl: './media-hero.html',
  styleUrl: './media-hero.scss',
})
export class MediaHeroComponent {
  readonly image = input<string | null>();
  readonly title = input.required<string>();
  readonly subtitle = input<string | number | null>();
  readonly description = input<string | null>();
  /** Score as the addon sent it; no rating block without one. */
  readonly rating = input<string | null>();
  /** `null`/absent shows "No source": a rating's source is only named when the addon states it. */
  readonly ratingSource = input<RatingSource | null>();

  sourceLabel(): string | null {
    const source = this.ratingSource();

    return source ? SOURCE_LABELS[source] : null;
  }
}
