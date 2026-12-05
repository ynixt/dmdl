import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { guestGuard } from './core/auth/guest.guard';
import { onboardingGuard } from './configuration/onboarding/onboarding.guard';
import { registrationGuard } from './core/auth/registration.guard';
import { mediaShowRoutes } from './media/media.routes';
import { settingsLeaveGuard } from './configuration/settings/settings-leave.guard';

export const routes: Routes = [
  {
    path: 'offline',
    title: 'PAGES.OFFLINE.TITLE',
    loadComponent: () => import('./offline/offline').then((module) => module.OfflinePageComponent),
  },
  { path: '', pathMatch: 'full', redirectTo: 'discovery' },
  { path: 'dashboard', pathMatch: 'full', redirectTo: 'discovery' },
  {
    path: 'register',
    title: 'PAGES.REGISTER.TITLE',
    canActivate: [registrationGuard],
    loadComponent: () => import('./auth/register/register').then((module) => module.RegisterPageComponent),
  },
  {
    path: 'login',
    title: 'PAGES.LOGIN.TITLE',
    canActivate: [guestGuard],
    loadComponent: () => import('./auth/login/login').then((module) => module.LoginPageComponent),
  },
  {
    path: 'movie/:id',
    title: 'KZ.DISCOVERY',
    canActivate: [authGuard, onboardingGuard],
    loadComponent: () => import('./media/movie/movie').then((m) => m.MoviePage),
  },
  ...mediaShowRoutes().map((route) =>
    route.redirectTo !== undefined
      ? route
      : {
          ...route,
          title: 'KZ.DISCOVERY',
          canActivate: [authGuard, onboardingGuard],
        },
  ),

  {
    path: 'search',
    title: 'KZ.SEARCH',
    canActivate: [authGuard, onboardingGuard],
    loadComponent: () => import('./search/search/search').then((module) => module.SearchPage),
  },
  {
    path: 'discovery/:addonId/:type/:id',
    title: 'KZ.DISCOVERY',
    canActivate: [authGuard, onboardingGuard],
    loadComponent: () => import('./discovery/catalog-browse/catalog-browse').then((module) => module.CatalogBrowsePage),
  },
  {
    path: 'discovery',
    title: 'KZ.DISCOVERY',
    canActivate: [authGuard, onboardingGuard],
    loadComponent: () => import('./discovery/discovery/discovery').then((module) => module.DiscoveryPage),
  },
  {
    path: 'downloads',
    title: 'KZ.DOWNLOADS',
    canActivate: [authGuard, onboardingGuard],
    loadComponent: () => import('./downloads/downloads/downloads').then((module) => module.DownloadsPage),
  },
  {
    path: 'logs',
    title: 'LOGS.TITLE',
    canActivate: [authGuard],
    loadComponent: () => import('./logs/logs').then((module) => module.LogsPage),
  },
  {
    path: 'settings',
    title: 'KZ.SETTINGS',
    canActivate: [authGuard],
    canDeactivate: [settingsLeaveGuard],
    loadComponent: () => import('./configuration/settings/settings').then((module) => module.SettingsPage),
  },
  {
    path: 'onboarding',
    title: 'KZ.SETUP',
    canActivate: [authGuard],
    loadComponent: () => import('./configuration/onboarding/onboarding').then((module) => module.OnboardingPage),
  },
  { path: '**', redirectTo: 'discovery' },
];
