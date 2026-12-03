import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, from, map, of } from 'rxjs';
import { OnboardingApi } from './onboarding.api';
import { AuthService } from '../../core/auth/auth.service';
import { ApiAvailabilityService } from '../../core/availability/api-availability.service';

export const onboardingGuard: CanActivateFn = (_route, state) => {
  const availability = inject(ApiAvailabilityService);
  const router = inject(Router);
  const completed = inject(AuthService).currentOnboardingCompleted();
  if (completed !== null) return completed ? true : router.createUrlTree(['/onboarding']);
  return from(inject(OnboardingApi).status()).pipe(
    map((setup) => (setup.completed ? true : router.createUrlTree(['/onboarding']))),
    catchError((error) =>
      of(
        availability.classify(error)
          ? availability.offlineUrl(state.url, error)
          : router.createUrlTree(['/onboarding']),
      ),
    ),
  );
};
