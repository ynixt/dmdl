import { Component, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SkeletonModule } from '@openng/optimus-ui/skeleton';

@Component({
  selector: 'app-media-card',
  imports: [TranslatePipe, SkeletonModule, RouterLink, NgTemplateOutlet],
  templateUrl: './media-card.html',
  styleUrl: './media-card.scss',
})
export class MediaCardComponent {
  readonly loading = input(false);
  readonly poster = input<string | null>();
  readonly title = input.required<string>();
  readonly year = input<number | null>();
  readonly commands = input<string[] | null>(null);
  readonly state = input<Record<string, unknown>>();
  readonly beforeNavigate = output<void>();

  onClick(event: MouseEvent): void {
    if (
      event.button === 0 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      !event.altKey
    ) {
      this.beforeNavigate.emit();
    }
  }
}
