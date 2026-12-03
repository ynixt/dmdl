import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

export function flagParts(text: string): { text: string; country?: string }[] {
  const parts: { text: string; country?: string }[] = [];
  let offset = 0;
  for (const match of text.matchAll(/[\u{1F1E6}-\u{1F1FF}]{2}|💃(?:[\u{1F3FB}-\u{1F3FF}])?/gu)) {
    if (match.index > offset) parts.push({ text: text.slice(offset, match.index) });
    const country = match[0].startsWith('💃')
      ? 'latam'
      : [...match[0]]
          .map((character) => String.fromCharCode(character.codePointAt(0)! - 0x1f1e6 + 97))
          .join('');
    parts.push({ text: country.toUpperCase(), country });
    offset = match.index + match[0].length;
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) });
  return parts;
}

@Component({
  selector: 'app-flag-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './flag-text.html',
  styleUrl: './flag-text.scss',
})
export class FlagTextComponent {
  readonly text = input('');
  readonly parts = computed(() => flagParts(this.text()));
  readonly failed = signal(new Set<string>());
  imageFailed(country: string): void {
    this.failed.update((failed) => new Set([...failed, country]));
  }
}
