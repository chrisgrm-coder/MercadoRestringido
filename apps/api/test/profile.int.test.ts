import { signUp, startTestApp, TEST_ADDRESS, type TestContext, type TestUser } from './helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await startTestApp();
});

afterAll(async () => {
  await ctx?.app.close();
});

const call = (
  user: TestUser | null,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
) =>
  ctx.http.inject({
    method,
    url,
    headers: user ? { cookie: user.cookie } : {},
    ...(payload ? { payload } : {}),
  });

describe('profile', () => {
  it(
    'needs a session',
    { meta: { validates: 'Sin iniciar sesión no se puede ver el perfil.' } },
    async () => {
      expect((await call(null, 'GET', '/api/v1/me/profile')).statusCode).toBe(401);
    },
  );

  it(
    'returns and updates my own profile',
    { meta: { validates: 'Cada persona puede ver y cambiar su nombre, apodo y teléfono.' } },
    async () => {
      const user = await signUp(ctx, { name: 'Profile Owner' });
      const before = (await call(user, 'GET', '/api/v1/me/profile')).json();
      expect(before).toMatchObject({ name: 'Profile Owner', isSeller: false, sellerSince: null });

      const nickname = `NEW_${user.id
        .slice(0, 8)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')}`;
      const res = await call(user, 'PATCH', '/api/v1/me/profile', {
        name: 'Profile Renamed',
        nickname: nickname.toLowerCase(),
        phone: '+57 310 555 0000',
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        name: 'Profile Renamed',
        nickname,
        phone: '+57 310 555 0000',
      });

      expect((await call(user, 'GET', '/api/v1/me')).json().nickname).toBe(nickname);
    },
  );

  it(
    'rejects a nickname someone else has',
    { meta: { validates: 'Dos personas no pueden tener el mismo apodo.' } },
    async () => {
      const first = await signUp(ctx);
      const second = await signUp(ctx);
      const taken = (await call(first, 'GET', '/api/v1/me/profile')).json().nickname as string;
      const res = await call(second, 'PATCH', '/api/v1/me/profile', { nickname: taken });
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('nickname_taken');
    },
  );

  it(
    'validates the nickname and needs at least one field',
    {
      meta: { validates: 'No se acepta un apodo con formato inválido ni una actualización vacía.' },
    },
    async () => {
      const user = await signUp(ctx);
      expect(
        (await call(user, 'PATCH', '/api/v1/me/profile', { nickname: 'a b' })).statusCode,
      ).toBe(422);
      expect((await call(user, 'PATCH', '/api/v1/me/profile', {})).statusCode).toBe(422);
    },
  );
});

describe('seller mode', () => {
  it(
    'needs a verified email and the terms',
    { meta: { validates: 'Para vender hay que confirmar el e-mail y aceptar los términos.' } },
    async () => {
      const unverified = await signUp(ctx);
      const res = await call(unverified, 'POST', '/api/v1/me/seller', { acceptTerms: true });
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('email_not_verified');

      const verified = await signUp(ctx, { verified: true });
      expect((await call(verified, 'POST', '/api/v1/me/seller', {})).statusCode).toBe(422);
    },
  );

  it(
    'turns any buyer into a seller once, with an event',
    {
      meta: {
        validates:
          'Un comprador puede activar el modo vendedor; repetirlo no cambia la fecha ni lo registra dos veces.',
      },
    },
    async () => {
      const user = await signUp(ctx, { verified: true });
      const res = await call(user, 'POST', '/api/v1/me/seller', { acceptTerms: true });
      expect(res.statusCode).toBe(200);
      expect(res.json().isSeller).toBe(true);
      expect(res.json().sellerSince).toEqual(expect.any(String));
      expect((await call(user, 'GET', '/api/v1/me')).json().roles).toEqual(['buyer', 'seller']);

      const again = await call(user, 'POST', '/api/v1/me/seller', { acceptTerms: true });
      expect(again.json().sellerSince).toBe(res.json().sellerSince);
      const events = await ctx.prisma.outboxEvent.count({
        where: { type: 'identity.seller_enabled', aggregate: `user:${user.id}` },
      });
      expect(events).toBe(1);
    },
  );
});

describe('address book', () => {
  const add = (user: TestUser, overrides: object = {}) =>
    call(user, 'POST', '/api/v1/me/addresses', { ...TEST_ADDRESS, ...overrides });

  it(
    'edits, changes the default and deletes, only my own addresses',
    {
      meta: {
        validates:
          'Cada persona administra solo sus direcciones, y siempre queda una como principal.',
      },
    },
    async () => {
      const owner = await signUp(ctx);
      const stranger = await signUp(ctx);
      const first = (await add(owner, { label: 'Casa' })).json();
      const second = (
        await add(owner, { label: 'Oficina', city: 'Medellín', state: 'Antioquia' })
      ).json();
      expect(first.isDefaultShipping).toBe(true);
      expect(second.isDefaultShipping).toBe(false);

      const edited = await call(owner, 'PUT', `/api/v1/me/addresses/${second.id}`, {
        ...TEST_ADDRESS,
        label: 'Trabajo',
      });
      expect(edited.statusCode).toBe(200);
      expect(edited.json()).toMatchObject({ label: 'Trabajo', city: 'Bogotá' });

      const made = await call(owner, 'POST', `/api/v1/me/addresses/${second.id}/default`);
      expect(made.json().isDefaultShipping).toBe(true);
      let list = (await call(owner, 'GET', '/api/v1/me/addresses')).json().items;
      expect(list.map((a: { id: string }) => a.id)).toEqual([second.id, first.id]);
      expect(list.filter((a: { isDefaultShipping: boolean }) => a.isDefaultShipping)).toHaveLength(
        1,
      );

      for (const [method, url] of [
        ['PUT', `/api/v1/me/addresses/${first.id}`],
        ['POST', `/api/v1/me/addresses/${first.id}/default`],
        ['DELETE', `/api/v1/me/addresses/${first.id}`],
      ] as const) {
        const res = await call(stranger, method, url, method === 'PUT' ? TEST_ADDRESS : undefined);
        expect(res.statusCode).toBe(404);
        expect(res.json().code).toBe('address_not_found');
      }
      expect((await call(owner, 'DELETE', '/api/v1/me/addresses/not-a-uuid')).statusCode).toBe(404);

      expect((await call(owner, 'DELETE', `/api/v1/me/addresses/${second.id}`)).statusCode).toBe(
        204,
      );
      list = (await call(owner, 'GET', '/api/v1/me/addresses')).json().items;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: first.id, isDefaultShipping: true });
    },
  );
});
