import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  AuthenticationService,
  SessionUser,
} from '../authentication/services/authentication_service/authenticationService.service';
import { SHELL_CONFIG } from '../configuration';
import { MFE_REGISTRY, MfeRegistryEntry } from '../federation/registry';
import { REMOTE_MODULE_LOADER } from '../federation/loader';
import { RemoteRoutesService } from '../federation/services/remote_routes_service/remoteRoutesService.service';
import { authGuard } from '../guards/auth_guard/authGuard.guard';
import { roleGuard } from '../guards/role_guard/roleGuard.guard';
import { buildRoutes } from './app.routes';

const ENTRY: MfeRegistryEntry = {
  remoteName: 'customers-mfe',
  exposedModule: './Routes',
  path: 'customers',
  title: 'Clientes',
  icon: 'groups',
  roles: ['Administrator'],
};

describe('buildRoutes', () => {
  const children = (registry: MfeRegistryEntry[]) => buildRoutes(registry)[0].children ?? [];

  it('should include the shell routes', () => {
    expect(children([]).map((route) => route.path)).toEqual(['auth', 'home', 'forbidden', '']);
  });

  it('should protect home and forbidden with the session guard', () => {
    const routes = children([]);

    expect(routes.find((route) => route.path === 'home')?.canMatch).toEqual([authGuard]);
    expect(routes.find((route) => route.path === 'forbidden')?.canMatch).toEqual([authGuard]);
  });

  it('should mount each registered MFE with session and role guards', () => {
    const mfeRoute = children([ENTRY]).find((route) => route.path === 'customers');

    expect(mfeRoute?.canMatch).toEqual([authGuard, roleGuard]);
    expect(mfeRoute?.data).toEqual({ roles: ['Administrator'] });
    expect(mfeRoute?.loadChildren).toBeTypeOf('function');
  });

  describe('with the router', () => {
    const user = signal<SessionUser | null>(null);
    const loadRoutes = vi.fn().mockResolvedValue([{ path: '', component: FakeCustomerListComponent }]);

    const navigate = async (url: string) => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(url);
      return TestBed.inject(Router).url;
    };

    beforeEach(() => {
      user.set(null);
      loadRoutes.mockClear();
      TestBed.configureTestingModule({
        providers: [
          provideRouter(buildRoutes([ENTRY])),
          { provide: AuthenticationService, useValue: { user, logout: vi.fn() } },
          { provide: MFE_REGISTRY, useValue: [ENTRY] },
          { provide: RemoteRoutesService, useValue: { loadRoutes } },
          // La página de login carga su componente remoto; aquí basta con que quede pendiente
          { provide: REMOTE_MODULE_LOADER, useValue: () => new Promise(() => undefined) },
        ],
      });
    });

    it('should send anonymous users to the login without downloading the MFE', async () => {
      expect(await navigate('/customers')).toBe('/auth?returnUrl=%2Fcustomers');
      expect(loadRoutes).not.toHaveBeenCalled();
    });

    it('should deny users without the role without downloading the MFE', async () => {
      user.set({ username: 'dreyes', roles: ['Viewer'] });

      expect(await navigate('/customers')).toBe('/forbidden');
      expect(loadRoutes).not.toHaveBeenCalled();
    });

    it('should load the MFE routes for authorized users', async () => {
      user.set({ username: 'admin', roles: ['Administrator'] });

      expect(await navigate('/customers')).toBe('/customers');
      expect(loadRoutes).toHaveBeenCalledWith(ENTRY);
    });
  });

  describe('without authentication', () => {
    const OPEN = { authentication: false, startPath: 'customers' };

    it('should drop the login and forbidden pages and the feature guards', () => {
      const routes = buildRoutes([ENTRY], OPEN)[0].children ?? [];

      expect(routes.map((route) => route.path)).toEqual(['home', 'customers', '']);
      expect(routes.every((route) => route.canMatch === undefined)).toBe(true);
    });

    it('should start at the configured feature, or at home when it is not registered', () => {
      const start = (registry: MfeRegistryEntry[], startPath: string) =>
        (buildRoutes(registry, { ...OPEN, startPath })[0].children ?? []).at(-1)?.redirectTo;

      expect(start([ENTRY], 'customers')).toBe('customers');
      expect(start([], 'customers')).toBe('home');
    });

    it('should open the start feature without a session', async () => {
      const loadRoutes = vi.fn().mockResolvedValue([{ path: '', component: FakeCustomerListComponent }]);
      TestBed.configureTestingModule({
        providers: [
          provideRouter(buildRoutes([ENTRY], OPEN)),
          { provide: AuthenticationService, useValue: { user: signal(null), logout: vi.fn() } },
          { provide: SHELL_CONFIG, useValue: OPEN },
          { provide: MFE_REGISTRY, useValue: [ENTRY] },
          { provide: RemoteRoutesService, useValue: { loadRoutes } },
        ],
      });

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/');

      expect(TestBed.inject(Router).url).toBe('/customers');
      expect(loadRoutes).toHaveBeenCalledWith(ENTRY);
    });
  });
});

@Component({ template: 'clientes' })
class FakeCustomerListComponent {}
