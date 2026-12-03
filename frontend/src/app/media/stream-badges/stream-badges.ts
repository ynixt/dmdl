import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { StreamBadge } from '../media.models';
import { FlagTextComponent } from '../flag-text/flag-text';

export function fusionColor(value: string, fallback: string): string {
  if (/^#[\da-f]{8}$/i.test(value)) return '#' + value.slice(3) + value.slice(1, 3);
  return /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

@Component({
  selector: 'app-stream-badges',
  imports: [FlagTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stream-badges.html',
  styleUrl: './stream-badges.scss',
})
export class StreamBadgesComponent {
  readonly badges = input<StreamBadge[]>([]);
  readonly failedImages = signal(new Set<string>());
  readonly color = fusionColor;
  background(badge: StreamBadge): string {
    if (
      badge.imageURL &&
      !this.failedImages().has(badge.imageURL) &&
      badge.tagStyle.toLowerCase() !== 'filled'
    )
      return 'transparent';
    return badge.tagStyle.toLowerCase().includes('filled')
      ? fusionColor(badge.tagColor, 'transparent')
      : 'transparent';
  }
  border(badge: StreamBadge): string {
    return badge.tagStyle.toLowerCase().includes('border')
      ? fusionColor(badge.borderColor, 'currentColor')
      : 'transparent';
  }
  imageFailed(url: string): void {
    this.failedImages.update((failed) => new Set([...failed, url]));
  }
}
