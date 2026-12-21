import { createUploadsService } from '../src/domain/uploads/uploads.service';
import { FakeStorage } from './helpers/db';

describe('завантаження файлів', () => {
  const file = (mimeType: string, size: number) => ({ buffer: Buffer.alloc(size), mimeType, size });

  it('приймає лише зображення до 5 МБ і кладе їх у папку користувача', async () => {
    const storage = new FakeStorage();
    const uploads = createUploadsService(storage);
    await expect(uploads.upload(1, 'avatar', null)).rejects.toMatchObject({ status: 400 });
    await expect(uploads.upload(1, 'avatar', file('application/pdf', 10))).rejects.toMatchObject({ status: 400 });
    await expect(uploads.upload(1, 'avatar', file('image/png', 6 * 1024 * 1024))).rejects.toMatchObject({ status: 400 });
    const { url } = await uploads.upload(3, 'goal', file('image/webp', 100));
    expect(url).toContain('/users/3/goal/');
    expect(storage.uploads[0]).toMatchObject({ folder: '/users/3/goal', contentType: 'image/webp' });
    expect(storage.uploads[0].fileName).toMatch(/^goal-\d+\.webp$/);
  });

  it('не розкриває внутрішні помилки сховища', async () => {
    const uploads = createUploadsService({ upload: async () => { throw new Error('ImageKit private key invalid'); } });
    await expect(uploads.upload(1, 'avatar', file('image/png', 10))).rejects.toMatchObject({ status: 502, code: 'UPLOAD_FAILED' });
  });
});
