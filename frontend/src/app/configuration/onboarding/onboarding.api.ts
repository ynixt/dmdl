import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../../core/http/api-client';
import { OnboardingDraft, Setup, SetupValidation } from './onboarding.models';

@Injectable({ providedIn: 'root' })
export class OnboardingApi {
  private readonly http = inject(ApiClient);

  status(): Promise<Setup> {
    return this.http.get('/setup');
  }

  validate(body: { step: string; draft: OnboardingDraft }): Promise<SetupValidation> {
    return this.http.post('/setup/validate', body);
  }

  complete(body: {
    draft: OnboardingDraft;
    expectedRevision: number;
    submissionId: string;
  }): Promise<unknown> {
    return this.http.post('/setup/complete', body);
  }
}
