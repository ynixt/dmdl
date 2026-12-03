import { AbstractControl } from '@angular/forms';

export function passwordByteLimit(control: AbstractControl) {
  return new TextEncoder().encode(String(control.value ?? '')).length <= 72 ? null : { byteLimit: true };
}

export function matchingPasswords(control: AbstractControl) {
  return control.get('password')?.value === control.get('confirmation')?.value ? null : { passwordMismatch: true };
}
