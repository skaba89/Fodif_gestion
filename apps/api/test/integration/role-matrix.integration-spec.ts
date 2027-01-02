/**
 * Every route of the real application, tried by each of the eight roles with a real token. The expected answer comes from
 * the roles and permissions stored by the migrations. Only refusals are sent: an allowed call could write.
 * The resulting matrix is docs/audits/MATRICE-ROLES-ROUTES.md; UPDATE_ROLE_MATRIX=1 writes it again.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer, Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { SessionTokenService } from '../../src/auth/session-token.service';
import { PERMISSIONS_KEY } from '../../src/common/decorators/permissions.decorator';
import { IS_PUBLIC_KEY } from '../../src/common/decorators/public.decorator';
import { ROLES_KEY } from '../../src/common/decorators/roles.decorator';
import { DatabaseService } from '../../src/database/database.service';
import { UsersRepository } from '../../src/users/users.repository';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedUserWithRoles } from './support/fixtures';

const ROLES = ['PME', 'AGENT_FODIP', 'ANALYSTE', 'COMITE_FINANCEMENT', 'DIRECTION_FODIP', 'AUDITEUR', 'PARTENAIRE_BANCAIRE', 'SUPER_ADMIN'];
const MATRIX = path.resolve(__dirname, '../../../../docs/audits/MATRICE-ROLES-ROUTES.md');

interface Route { method: string; path: string; isPublic: boolean; roles: string[]; permissions: string[] }

describe('Roles and routes (real application, real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let app: NestExpressApplication;
  let routes: Route[];
  const tokens: Record<string, string> = {};
  const permissions: Record<string, string[]> = {};
  const allowed = (route: Route, role: string) => (route.roles.length === 0 || route.roles.includes(role)) && route.permissions.every((code) => permissions[role].includes(code));
  // One address per call: the request budget per address is tested elsewhere.
  let calls = 0;
  const send = (route: Route, token?: string) => {
    calls += 1;
    const url = `/${route.path.replace(/:\w+/g, '00000000-0000-4000-8000-000000000000')}`;
    const call = request(app.getHttpServer())[route.method.toLowerCase() as 'get'](url).set('x-forwarded-for', `10.0.${calls >> 8}.${calls & 255}`);
    return token ? call.set('authorization', `Bearer ${token}`) : call;
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-ci-only-123456789';
    integrationDb = await startIntegrationDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(DatabaseService).useValue(integrationDb.db).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.set('trust proxy', true);
    await app.listen(0);

    const reflector = new Reflector();
    routes = [...moduleRef.get(ModulesContainer).values()].flatMap((module) => [...module.controllers.values()]).flatMap(({ metatype }) => {
      const controller = metatype as new () => unknown;
      const prototype = controller.prototype as Record<string, () => unknown>;
      return Object.getOwnPropertyNames(prototype).map((name) => prototype[name]).filter((handler) => typeof handler === 'function' && Reflect.hasMetadata(METHOD_METADATA, handler)).map((handler) => {
        const read = <T>(key: string) => reflector.getAllAndOverride<T>(key, [handler, controller]);
        return {
          method: RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number],
          path: [Reflect.getMetadata(PATH_METADATA, controller), Reflect.getMetadata(PATH_METADATA, handler)].join('/').replace(/\/+/g, '/').replace(/^\/|\/$/g, ''),
          isPublic: read<boolean>(IS_PUBLIC_KEY) ?? false, roles: read<string[]>(ROLES_KEY) ?? [], permissions: read<string[]>(PERMISSIONS_KEY) ?? [],
        };
      });
    }).sort((a, b) => `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`, 'en'));

    for (const role of ROLES) {
      const { id } = await seedUserWithRoles(integrationDb.pool, [role]);
      const user = await moduleRef.get(UsersRepository).findAuthenticatedById(id);
      permissions[role] = user!.permissions;
      tokens[role] = (await moduleRef.get(SessionTokenService).issue(user!)).accessToken;
    }
  }, 120_000);
  afterAll(async () => {
    // The pool belongs to integrationDb, which closes it itself.
    jest.spyOn(integrationDb.db, 'onModuleDestroy').mockResolvedValueOnce();
    await app?.close();
    await integrationDb?.stop();
  });

  it('refuses every route to a visitor, except the public ones', async () => {
    const wrong: string[] = [];
    for (const route of routes.filter(({ isPublic }) => !isPublic)) {
      const { status } = await send(route);
      if (status !== 401) wrong.push(`${route.method} ${route.path}: ${status}`);
    }
    expect(wrong).toEqual([]);
  });

  it.each(ROLES)('refuses to %s every route outside its rights', async (role) => {
    const forbidden = routes.filter((route) => !route.isPublic && !allowed(route, role));
    expect(forbidden.length).toBeGreaterThan(50);
    const wrong: string[] = [];
    for (const route of forbidden) {
      const { status } = await send(route, tokens[role]);
      if (status !== 403) wrong.push(`${route.method} ${route.path}: ${status}`);
    }
    expect(wrong).toEqual([]);
  });

  it('matches the published matrix', () => {
    const count = (role: string) => routes.filter((route) => !route.isPublic && allowed(route, role)).length;
    const text = [
      '# Matrice des rôles et des routes de l’API', '',
      'Fichier produit par `apps/api/test/integration/role-matrix.integration-spec.ts` : ne pas le modifier à la main.',
      '✓ : la route accepte ce rôle ; l’accès reste limité aux dossiers qui le concernent. Case vide : refus 403, réellement vérifié avec un compte du rôle.', '',
      `| Route | ${ROLES.join(' | ')} |`, `|---|${ROLES.map(() => ':-:|').join('')}`,
      ...routes.map((route) => `| \`${route.method} /${route.path}\` | ${ROLES.map((role) => (route.isPublic ? 'public' : allowed(route, role) ? '✓' : '')).join(' | ')} |`),
      `| **Routes non publiques acceptées** | ${ROLES.map(count).join(' | ')} |`, '',
    ].join('\n');
    if (process.env.UPDATE_ROLE_MATRIX) writeFileSync(MATRIX, text);
    expect(existsSync(MATRIX) && readFileSync(MATRIX, 'utf8')).toBe(text);
  });
});
