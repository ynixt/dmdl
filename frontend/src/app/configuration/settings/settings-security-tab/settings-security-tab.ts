import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { matchingPasswords, passwordByteLimit } from '../../../shared/password-validation';
import { SecretInputComponent } from '../../../shared/secret-input/secret-input';
import { SettingsApi } from '../settings.api';

@Component({
  selector: 'app-settings-security-tab',
  imports: [ReactiveFormsModule, TranslatePipe, ButtonModule, SecretInputComponent],
  templateUrl: './settings-security-tab.html',
  styleUrls: ['../../../shared/styles/debrid.scss', '../../wizard.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSecurityTabComponent {
  private readonly api = inject(SettingsApi);
  private readonly builder = inject(FormBuilder);

  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly currentPasswordError = 'KZ.SECURITY_CURRENT_PASSWORD_INCORRECT';
  protected readonly form = this.builder.nonNullable.group(
    {
      currentPassword: ['', Validators.required],
      password: ['', [Validators.required, Validators.minLength(6), passwordByteLimit]],
      confirmation: ['', Validators.required],
    },
    { validators: matchingPasswords },
  );

  protected clearFeedback(): void {
    this.error.set(null);
    this.saved.set(false);
  }

  protected async submit(): Promise<void> {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();

      return;
    }

    this.clearFeedback();
    this.saving.set(true);
    const { currentPassword, password } = this.form.getRawValue();

    try {
      await this.api.changePassword(currentPassword, password);
      this.form.reset();
      this.saved.set(true);
    } catch (error) {
      const code = error instanceof HttpErrorResponse ? error.error?.error : null;

      this.error.set(
        code === this.currentPasswordError || code === 'PAGES.REGISTER.PASSWORD_HELP' ? code : 'KZ.SECURITY_PASSWORD_CHANGE_FAILED',
      );
    } finally {
      this.saving.set(false);
    }
  }
}
