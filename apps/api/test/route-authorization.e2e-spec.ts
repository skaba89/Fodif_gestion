/** Every route of the real application must say who may call it. A new route without a rule fails here. */
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PERMISSIONS_KEY } from '../src/common/decorators/permissions.decorator';
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';

interface Route { route: string; write: boolean; isPublic: boolean; roles: string[]; permissions: string[] }

describe('Route authorization', () => {
  let routes: Route[];

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-ci-only-123456789';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const reflector = new Reflector();
    routes = [...moduleRef.get(ModulesContainer).values()].flatMap((module) => [...module.controllers.values()]).flatMap(({ metatype }) => {
      const controller = metatype as new () => unknown;
      const handlers = Object.getOwnPropertyNames(controller.prototype).map((name) => (controller.prototype as Record<string, () => unknown>)[name]);
      return handlers.filter((handler) => typeof handler === 'function' && Reflect.hasMetadata(METHOD_METADATA, handler)).map((handler) => {
        const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
        const path = [Reflect.getMetadata(PATH_METADATA, controller), Reflect.getMetadata(PATH_METADATA, handler)].join('/').replace(/\/+/g, '/').replace(/\/$/, '');
        const read = <T>(key: string) => reflector.getAllAndOverride<T>(key, [handler, controller]);
        return {
          route: `${method} ${path}`, write: method !== 'GET', isPublic: read<boolean>(IS_PUBLIC_KEY) ?? false,
          roles: read<string[]>(ROLES_KEY) ?? [], permissions: read<string[]>(PERMISSIONS_KEY) ?? [],
        };
      });
    });
    await moduleRef.close();
    if (process.env.ROUTE_MATRIX_FILE) (await import('node:fs')).writeFileSync(process.env.ROUTE_MATRIX_FILE, JSON.stringify(routes, null, 1));
  });

  it('only opens the listed routes to everyone, or to any signed-in account', () => {
    expect(routes.length).toBeGreaterThan(100);
    const open = routes.filter(({ roles, permissions }) => roles.length + permissions.length === 0);
    expect(open.filter(({ isPublic }) => isPublic).map(({ route }) => route).sort()).toEqual(PUBLIC_ROUTES);
    expect(open.filter(({ isPublic }) => !isPublic).map(({ route }) => route).sort()).toEqual(ANY_ACCOUNT_ROUTES);
    expect(routes.filter(({ isPublic, roles, permissions }) => isPublic && roles.length + permissions.length > 0)).toEqual([]);
  });

  it('lets SUPER_ADMIN change accounts, never business data', () => {
    const writes = routes.filter(({ write, roles }) => write && roles.includes('SUPER_ADMIN')).map(({ route }) => route).sort();
    expect(writes).toEqual(SUPER_ADMIN_WRITES);
  });
});

// Sign-in, probes, and machine calls that carry their own secret or signature.
const PUBLIC_ROUTES = [
  'GET auth/oidc/callback',
  'GET auth/oidc/login',
  'GET auth/oidc/status',
  'GET communications/whatsapp/webhooks/meta',
  'GET health',
  'GET health/live',
  'GET health/ready',
  'GET metrics',
  'POST auth/login',
  'POST auth/mfa/confirm',
  'POST auth/mfa/verify',
  'POST auth/oidc/exchange',
  'POST communications/whatsapp/reminders/scheduled-run',
  'POST communications/whatsapp/webhooks/meta',
];
// Each of these answers only about the calling account.
const ANY_ACCOUNT_ROUTES = [
  'GET auth/me',
  'GET communications/whatsapp/preference',
  'GET data-rights/export',
  'PATCH communications/whatsapp/preference',
  'POST auth/logout',
  'POST communications/support/assistant',
];
const SUPER_ADMIN_WRITES = [
  'PATCH administration/users/:id',
  'POST administration/enterprises',
  'POST administration/partner-banks',
  'POST administration/users',
  'POST administration/users/:id/reset-mfa',
  'POST administration/users/:id/reset-password',
  'POST communications/whatsapp/reminders/run',
  'POST data-rights/users/:id/anonymize',
];
