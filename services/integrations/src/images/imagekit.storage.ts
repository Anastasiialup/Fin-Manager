import { AppError } from '@fin/shared/errors';
import ImageKit from 'imagekit';

export type ImageUpload = { body: Buffer; fileName: string; folder: string };

/** Adapter до ImageKit. Клієнт створюється лише під час першого завантаження, тож сервіс стартує і без ключів. */
export class ImageKitStorage {
  private client: ImageKit | null = null;

  constructor(private readonly env: Record<string, string | undefined> = process.env) {}

  private get kit(): ImageKit {
    if (!this.client) {
      const publicKey = this.env.IMAGEKIT_PUBLIC_KEY;
      const privateKey = this.env.IMAGEKIT_PRIVATE_KEY;
      const urlEndpoint = this.env.IMAGEKIT_URL_ENDPOINT || this.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT;
      if (!publicKey || !privateKey || !urlEndpoint) {
        throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Сховище зображень не налаштоване (ключі ImageKit у .env)');
      }
      this.client = new ImageKit({ publicKey, privateKey, urlEndpoint });
    }
    return this.client;
  }

  async upload({ body, fileName, folder }: ImageUpload): Promise<string> {
    const res = await this.kit.upload({
      file: body, fileName, folder, useUniqueFileName: true,
    });
    return res.url;
  }
}
