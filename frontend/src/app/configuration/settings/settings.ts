import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfirmDialogModule } from '@openng/optimus-ui/confirmdialog';
import { AppConfirmationService } from '../../core/ui/confirmation.service';
import { SettingsDraftStore, SettingsTab } from './settings-draft.store';
import { SettingsGeneralTabComponent } from './settings-general-tab/settings-general-tab';
import { SettingsSecurityTabComponent } from './settings-security-tab/settings-security-tab';
import { SettingsMetadataTabComponent } from './settings-metadata-tab/settings-metadata-tab';
import { SettingsSearchTabComponent } from './settings-search-tab/settings-search-tab';
import { SettingsStorageTabComponent } from './settings-storage-tab/settings-storage-tab';
import { SettingsWebhooksTabComponent } from './settings-webhooks-tab/settings-webhooks-tab';
import { SettingsArrTabComponent } from './settings-arr-tab/settings-arr-tab';

const SETTINGS_GROUPS: readonly {
  label?: string;
  sections: readonly { id: SettingsTab; icon: string }[];
}[] = [
  {
    sections: [
      { id: 'general', icon: 'pi pi-cog' },
      { id: 'metadata', icon: 'pi pi-info-circle' },
      { id: 'search', icon: 'pi pi-search' },
      { id: 'storage', icon: 'pi pi-folder' },
      { id: 'security', icon: 'pi pi-shield' },
    ],
  },
  {
    label: 'KZ.SETTINGS_INTEGRATIONS',
    sections: [
      { id: 'webhooks', icon: 'pi pi-send' },
      { id: 'arr', icon: 'pi pi-link' },
    ],
  },
];
const SETTINGS_SECTIONS = SETTINGS_GROUPS.flatMap((group) => group.sections);

@Component({
  selector: 'app-settings',
  imports: [
    ConfirmDialogModule,
    TranslatePipe,
    SettingsGeneralTabComponent,
    SettingsSecurityTabComponent,
    SettingsMetadataTabComponent,
    SettingsSearchTabComponent,
    SettingsStorageTabComponent,
    SettingsWebhooksTabComponent,
    SettingsArrTabComponent,
  ],
  providers: [SettingsDraftStore],
  templateUrl: './settings.html',
  styleUrls: ['../../shared/styles/debrid.scss', '../wizard.scss', './settings.scss'],
})
export class SettingsPage implements OnInit {
  readonly store = inject(SettingsDraftStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmations = inject(AppConfirmationService);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(Injector);
  private readonly navigation = viewChild.required<ElementRef<HTMLElement>>('sectionNavigation');
  private readonly backButton = viewChild.required<ElementRef<HTMLButtonElement>>('backButton');
  private readonly sectionHeading = viewChild.required<ElementRef<HTMLElement>>('sectionHeading');
  private readonly selectedSection = signal<SettingsTab | null>(null);
  readonly hasSelectedSection = computed(() => this.selectedSection() !== null);
  readonly activeTab = computed(() => this.selectedSection() ?? 'general');
  readonly groups = SETTINGS_GROUPS;

  async ngOnInit(): Promise<void> {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const value = params.get('tab');
      const section = SETTINGS_SECTIONS.find((item) => item.id === value)?.id;

      this.selectedSection.set(value === null ? null : (section ?? 'general'));

      if (value !== null && !section) void this.reflectTab('general');
    });
    await this.store.load();
  }

  async selectTab(tab: SettingsTab): Promise<void> {
    await this.reflectTab(tab);
    afterNextRender(
      () => {
        if (this.selectedSection() === tab && this.backButton().nativeElement.getClientRects().length) {
          this.sectionHeading().nativeElement.focus();
        }
      },
      { injector: this.injector },
    );
  }

  async showSections(): Promise<void> {
    const previousSection = this.activeTab();

    await this.reflectTab(null);
    afterNextRender(
      () => {
        if (!this.hasSelectedSection()) {
          this.navigation().nativeElement.querySelector<HTMLButtonElement>(`#settings-tab-${previousSection}`)?.focus();
        }
      },
      { injector: this.injector },
    );
  }

  canLeave(): Promise<boolean> | boolean {
    if (!this.store.anyDirty()) return true;

    return this.confirmations.confirm({
      header: this.translate.instant('KZ.UNSAVED_CHANGES'),
      message: this.translate.instant('KZ.LEAVE_SETTINGS_CONFIRM'),
      acceptLabel: this.translate.instant('KZ.DISCARD_CHANGES'),
      rejectLabel: this.translate.instant('KZ.KEEP_EDITING'),
      danger: true,
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (!this.store.anyDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  private reflectTab(tab: SettingsTab | null): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
