import sharp from 'sharp';
import {
  multipartFile,
  signUp,
  startTestApp,
  type TestContext,
  testJpeg,
  type TestUser,
} from './helpers.js';

let ctx: TestContext;
let seller: TestUser;

beforeAll(async () => {
  ctx = await startTestApp();
  seller = await signUp(ctx, { verified: true });
  await ctx.http.inject({
    method: 'POST',
    url: '/api/v1/me/seller',
    headers: { cookie: seller.cookie },
    payload: { acceptTerms: true },
  });
});

afterAll(async () => {
  await ctx?.app.close();
});

const upload = (user: TestUser | null, bytes: Buffer, filename?: string, type?: string) => {
  const { payload, headers } = multipartFile(bytes, filename, type);
  return ctx.http.inject({
    method: 'POST',
    url: '/api/v1/pictures',
    headers: { ...headers, ...(user ? { cookie: user.cookie } : {}) },
    payload,
  });
};

describe('POST /v1/pictures', () => {
  it(
    'stores a WebP of at most 1200 px that the site serves',
    {
      meta: {
        validates: 'Las fotos grandes se reducen a máximo 1200 px y quedan visibles en el sitio.',
      },
    },
    async () => {
      const big = await sharp({
        create: { width: 2400, height: 1800, channels: 3, background: '#e11d48' },
      })
        .png()
        .toBuffer();
      const res = await upload(seller, big, 'grande.png', 'image/png');
      expect(res.statusCode).toBe(201);
      const picture = res.json();
      expect(picture).toMatchObject({ width: 1200, height: 900 });
      expect(picture.url).toBe(`/api/files/listings/${seller.id}/${picture.id}.webp`);

      const file = await ctx.http.inject({ method: 'GET', url: picture.url });
      expect(file.statusCode).toBe(200);
      expect(file.headers['content-type']).toBe('image/webp');
      expect((await sharp(file.rawPayload).metadata()).format).toBe('webp');
    },
  );

  it(
    'applies the EXIF orientation and drops the metadata',
    {
      meta: {
        validates:
          'Las fotos del celular se guardan derechas y sin los datos ocultos que trae el archivo.',
      },
    },
    async () => {
      const rotated = await sharp({
        create: { width: 800, height: 600, channels: 3, background: '#16a34a' },
      })
        .jpeg()
        .withMetadata({ orientation: 6 })
        .toBuffer();
      const res = await upload(seller, rotated);
      expect(res.json()).toMatchObject({ width: 600, height: 800 });
      const file = await ctx.http.inject({ method: 'GET', url: res.json().url });
      const metadata = await sharp(file.rawPayload).metadata();
      expect(metadata.exif).toBeUndefined();
      expect(metadata.orientation).toBeUndefined();
    },
  );

  it(
    'checks the real format and size, not the file name',
    {
      meta: {
        validates:
          'Se rechazan archivos que no son fotos aunque lo aparenten, fotos muy pequeñas y las que pesan demasiado.',
      },
    },
    async () => {
      const cases: [Buffer, string, string, number, string][] = [
        [Buffer.from('not a picture'), 'foto.jpg', 'image/jpeg', 422, 'picture_invalid'],
        [
          Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>'),
          'logo.svg',
          'image/svg+xml',
          422,
          'picture_invalid',
        ],
        [await testJpeg(400, 300), 'chica.jpg', 'image/jpeg', 422, 'picture_too_small'],
        [Buffer.alloc(11 * 1024 * 1024, 1), 'enorme.jpg', 'image/jpeg', 413, 'picture_too_large'],
      ];
      for (const [bytes, name, type, status, code] of cases) {
        const res = await upload(seller, bytes, name, type);
        expect([res.statusCode, res.json().code]).toEqual([status, code]);
      }
    },
  );

  it(
    'needs a file, a session and seller mode',
    {
      meta: {
        validates:
          'Solo un vendedor con sesión iniciada puede subir fotos, y debe adjuntar un archivo.',
      },
    },
    async () => {
      const json = await ctx.http.inject({
        method: 'POST',
        url: '/api/v1/pictures',
        headers: { cookie: seller.cookie },
        payload: { file: 'x' },
      });
      expect([json.statusCode, json.json().code]).toEqual([422, 'picture_required']);

      expect((await upload(null, await testJpeg())).statusCode).toBe(401);
      const buyer = await signUp(ctx, { verified: true });
      expect((await upload(buyer, await testJpeg())).json().code).toBe('seller_mode_required');
    },
  );
});
