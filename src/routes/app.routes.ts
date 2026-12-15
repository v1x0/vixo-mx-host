import { inject } from '@angular/core';
import { CanMatchFn, Route, Routes } from '@angular/router';
import { DEFAULT_SHELL_CONFIG, ShellConfig } from '../configuration';
import { MfeRegistryEntry } from '../federation/registry';
import { RemoteRoutesService } from '../federation/services/remote_routes_service/remoteRoutesService.service';
import { authGuard } from '../guards/auth_guard/authGuard.guard';
import { roleGuard } from '../guards/role_guard/roleGuard.guard';
import { APP_NAME, MainLayoutComponent } from '../layouts/main_layout';

/** Top-level routes belong to the shell; each route-based feature owns everything below its path. */
export function buildRoutes(registry: readonly MfeRegistryEntry[], config: ShellConfig = DEFAULT_SHELL_CONFIG): Routes {
  const startPath = config.startPath === 'home' || registry.some((entry) => entry.path === config.startPath)
    ? config.startPath
    : 'home';
  const home: Route = {
    path: 'home',
    title: `Inicio · ${APP_NAME}`,
    loadComponent: () => import('../navigation/pages/home_page').then((m) => m.HomePageComponent),
  };

  // Without authentication there is no login nor forbidden page, and features have no guards
  const shellRoutes: Routes = config.authentication
    ? [
        {
          path: 'auth',
          title: `Iniciar sesión · ${APP_NAME}`,
          loadComponent: () =>
            import('../authentication/pages/authentication_page').then((m) => m.AuthenticationPageComponent),
        },
        { ...home, canMatch: [authGuard] },
        {
          path: 'forbidden',
          title: `Acceso denegado · ${APP_NAME}`,
          canMatch: [authGuard],
          loadComponent: () =>
            import('../authorization/pages/forbidden_page').then((m) => m.ForbiddenPageComponent),
        },
      ]
    : [home];
  const featureGuards = config.authentication ? [authGuard, roleGuard] : [];

  return [
    {
      path: '',
      component: MainLayoutComponent,
      children: [
        ...shellRoutes,
        ...registry.map((entry) => toFeatureRoute(entry, featureGuards)),
        { path: '', pathMatch: 'full', redirectTo: startPath },
      ],
    },
    { path: '**', redirectTo: '' },
  ];
}

function toFeatureRoute(entry: MfeRegistryEntry, guards: CanMatchFn[]): Route {
  return {
    path: entry.path,
    title: `${entry.title} · ${APP_NAME}`,
    ...(guards.length > 0 && { canMatch: guards }),
    data: { roles: entry.roles },
    loadChildren: () => inject(RemoteRoutesService).loadRoutes(entry),
  };
}
