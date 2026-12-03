import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { catchError, map, of } from 'rxjs';
import { AuthService } from './auth.service';
import { ApiAvailabilityService } from '../availability/api-availability.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const availability = inject(ApiAvailabilityService);
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.initializeSession().pipe(
    map((isAuthenticated) =>
      isAuthenticated
        ? true
        : router.createUrlTree([authService.registrationRequired() ? '/register' : '/login']),
    ),
    catchError((error) =>
      of(
        availability.classify(error)
          ? availability.offlineUrl(state.url, error)
          : router.createUrlTree(['/login']),
      ),
    ),
  );
};
