import { IMAGE_TYPES, MAX_IMAGE_BYTES, UPLOAD_KINDS, type UploadKind } from '@fin/shared/contracts';
import { AppError, badRequest } from '@fin/shared/errors';
import type { ImageStorage } from '../ports';

/*
 * Завантаження зображень. Замінює три маршрути v1 (/api/upload, /api/uploadgoals,
 * /api/auth/imagekit), які працювали без авторизації і не перевіряли тип і розмір файлу.
 * Основний сервіс перевіряє файл і вирішує, куди його покласти; саме збереження в ImageKit
 * виконує сервіс інтеграцій (порт ImageStorage).
 */

export { UPLOAD_KINDS, type UploadKind };

export type IncomingFile = { buffer: Buffer; mimeType: string; size: number };

export function createUploadsService(storage: ImageStorage) {
  return {
    async upload(userId: number, kind: UploadKind, file: IncomingFile | null | undefined): Promise<{ url: string }> {
      if (!file || !file.size) throw badRequest('Файл не надано');
      if (!IMAGE_TYPES.includes(file.mimeType)) throw badRequest('Дозволені лише зображення PNG, JPEG, WebP або GIF');
      if (file.size > MAX_IMAGE_BYTES) throw badRequest('Максимальний розмір файлу — 5 МБ');

      const ext = file.mimeType.split('/')[1];
      try {
        const url = await storage.upload({
          body: file.buffer,
          fileName: `${kind}-${Date.now()}.${ext}`,
          folder: `/users/${userId}/${kind}`,
          contentType: file.mimeType,
        });
        return { url };
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new AppError(502, 'UPLOAD_FAILED', 'Не вдалося завантажити зображення');
      }
    },
  };
}
