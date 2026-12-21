import { ZodPipe } from '@fin/service-kit/zod.pipe';
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '@fin/shared/contracts';
import { AppError, badRequest } from '@fin/shared/errors';
import { Body, Controller, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { STORAGE } from '../tokens';
import type { ImageKitStorage } from './imagekit.storage';

const uploadSchema = z.object({
  data: z.string().min(1),
  fileName: z.string().regex(/^[\w.-]{1,100}$/),
  folder: z.string().regex(/^\/users\/\d+\/[a-z]+$/),
  contentType: z.string().refine((t) => IMAGE_TYPES.includes(t), 'Непідтримуваний тип файлу'),
});

@Controller('images')
export class ImagesController {
  constructor(@Inject(STORAGE) private readonly storage: Pick<ImageKitStorage, 'upload'>) {}

  @Post()
  async upload(@Body(new ZodPipe(uploadSchema)) b: z.output<typeof uploadSchema>) {
    const body = Buffer.from(b.data, 'base64');
    if (body.length > MAX_IMAGE_BYTES) throw badRequest('Максимальний розмір файлу — 5 МБ');
    try {
      return { url: await this.storage.upload({ body, fileName: b.fileName, folder: b.folder }) };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(502, 'UPLOAD_FAILED', 'Не вдалося завантажити зображення');
    }
  }
}
