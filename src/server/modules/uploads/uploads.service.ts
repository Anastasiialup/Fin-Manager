import ImageKit from 'imagekit';
import { AppError, badRequest } from '../../http/errors';

/*
 * Завантаження зображень. Замінює три маршрути v1 (/api/upload, /api/uploadgoals,
 * /api/auth/imagekit), які працювали без авторизації, не перевіряли тип і розмір файлу
 * і створювали клієнт ImageKit під час імпорту (через це падав `next build` без .env).
 */

export const UPLOAD_KINDS = ['avatar', 'goal', 'attachment'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_BYTES = 5 * 1024 * 1024;

export type ImageStorage = {
  upload(file: Buffer, fileName: string, folder: string): Promise<string>;
};

export class ImageKitStorage implements ImageStorage {
  private client: ImageKit | null = null;

  constructor(private readonly config: () => { publicKey?: string; privateKey?: string; urlEndpoint?: string }) {}

  private get kit(): ImageKit {
    if (!this.client) {
      const { publicKey, privateKey, urlEndpoint } = this.config();
      if (!publicKey || !privateKey || !urlEndpoint) {
        throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Сховище зображень не налаштоване (ключі ImageKit у .env)');
      }
      this.client = new ImageKit({ publicKey, privateKey, urlEndpoint });
    }
    return this.client;
  }

  async upload(file: Buffer, fileName: string, folder: string): Promise<string> {
    const res = await this.kit.upload({ file, fileName, folder, useUniqueFileName: true });
    return res.url;
  }
}

export function createUploadsService(storage: ImageStorage) {
  return {
    async upload(userId: number, kind: UploadKind, file: File | null): Promise<{ url: string }> {
      if (!file || typeof file === 'string') throw badRequest('Файл не надано');
      if (!ALLOWED_TYPES.includes(file.type)) throw badRequest('Дозволені лише зображення PNG, JPEG, WebP або GIF');
      if (file.size > MAX_BYTES) throw badRequest('Максимальний розмір файлу — 5 МБ');

      const ext = file.type.split('/')[1];
      const safeName = `${kind}-${Date.now()}.${ext}`;
      const buffer = Buffer.from(await file.arrayBuffer());
      try {
        const url = await storage.upload(buffer, safeName, `/users/${userId}/${kind}`);
        return { url };
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new AppError(502, 'UPLOAD_FAILED', 'Не вдалося завантажити зображення');
      }
    },
  };
}
