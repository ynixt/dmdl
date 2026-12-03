import { CanDeactivateFn } from '@angular/router';
import { SettingsPage } from './settings';

export const settingsLeaveGuard: CanDeactivateFn<SettingsPage> = (component) =>
  component.canLeave();
