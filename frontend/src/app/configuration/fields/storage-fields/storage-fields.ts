import { Component, Input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { SelectModule } from '@openng/optimus-ui/select';
import { Organization, StorageDestination } from '../../settings/settings.models';
import { Category } from '../../../media/media.models';
import { DirectoryPickerComponent } from '../directory-picker/directory-picker';

@Component({
  selector: 'app-storage-fields',
  imports: [
    FormsModule,
    TranslatePipe,
    ButtonModule,
    InputTextModule,
    SelectModule,
    DirectoryPickerComponent,
  ],
  templateUrl: './storage-fields.html',
  styleUrl: '../../../shared/styles/debrid.scss',
})
export class StorageFieldsComponent {
  @Input() disabled = false;
  @Input({ required: true }) organization!: Organization;
  @Input() prefix = 'storage';
  readonly changed = output<void>();
  readonly categories: Category[] = ['MOVIE', 'SERIES', 'ANIME'];

  add(category: Category): void {
    const config = this.organization.categories[category];
    const destination = { id: crypto.randomUUID(), name: '', path: '' };
    config.destinations.push(destination);
    config.defaultDestinationId ??= destination.id;
    this.changed.emit();
  }

  remove(category: Category, destination: StorageDestination): void {
    const config = this.organization.categories[category];
    config.destinations = config.destinations.filter((entry) => entry.id !== destination.id);
    if (config.defaultDestinationId === destination.id)
      config.defaultDestinationId = config.destinations[0]?.id ?? null;
    this.changed.emit();
  }

  selectPath(destination: StorageDestination, path: string): void {
    destination.path = path;
    if (!destination.name.trim())
      destination.name = path.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? path;
    this.changed.emit();
  }
}
