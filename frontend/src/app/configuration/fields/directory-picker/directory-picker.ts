import { Component, Input, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { DialogModule } from '@openng/optimus-ui/dialog';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { SettingsApi } from '../../settings/settings.api';
import { StorageDirectories } from '../../settings/settings.models';

@Component({
  selector: 'app-directory-picker',
  imports: [FormsModule, TranslatePipe, ButtonModule, DialogModule, InputTextModule],
  templateUrl: './directory-picker.html',
  styleUrl: '../../../shared/styles/debrid.scss',
})
export class DirectoryPickerComponent {
  private readonly settingsApi = inject(SettingsApi);
  @Input() path = '';
  readonly selected = output<string>();
  readonly visible = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly listing = signal<StorageDirectories | null>(null);
  location = '';
  private requestId = 0;

  async open(): Promise<void> {
    this.visible.set(true);
    this.listing.set(null);
    await this.load(this.path);
  }

  async load(path: string): Promise<void> {
    const requestId = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.settingsApi.directories(path);
      if (requestId !== this.requestId) return;
      this.listing.set(result);
      this.location = result.currentPath ?? '';
    } catch (error) {
      if (requestId === this.requestId)
        this.error.set(
          (error as { error?: { error?: string } })?.error?.error ?? 'KZ.DIRECTORY_UNAVAILABLE',
        );
    } finally {
      if (requestId === this.requestId) this.loading.set(false);
    }
  }

  select(): void {
    const path = this.listing()?.currentPath;
    if (!path || this.loading() || this.error()) return;
    this.selected.emit(path);
    this.visible.set(false);
  }
}
