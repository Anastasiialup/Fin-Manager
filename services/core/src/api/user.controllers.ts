import { Internal, UserId } from '@fin/service-kit/auth';
import { IdPipe, ZodPipe, ZodQueryPipe } from '@fin/service-kit/zod.pipe';
import { MAX_IMAGE_BYTES, UPLOAD_KINDS } from '@fin/shared/contracts';
import { unauthorized } from '@fin/shared/errors';
import {
  Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import type { Services } from '../domain/composition';
import { commitSchema, csvPreviewSchema, monobankAccountsSchema, monobankPreviewSchema, ruleSchema } from '../domain/import/import.service';
import { changePasswordSchema, registerSchema, updateProfileSchema } from '../domain/users/users.service';
import { DOMAIN } from '../tokens';

/* Профіль, імпорт виписок, правила категоризації, завантаження файлів і службовий вхід. */

type In<S extends z.ZodType> = z.output<S>;

@Controller('profile')
export class ProfileController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  get(@UserId() userId: number) {
    return this.s.users.getProfile(userId);
  }

  @Patch()
  update(@UserId() userId: number, @Body(new ZodPipe(updateProfileSchema)) body: In<typeof updateProfileSchema>) {
    return this.s.users.updateProfile(userId, body);
  }

  @Delete()
  @HttpCode(204)
  async remove(@UserId() userId: number, @Body(new ZodPipe(z.object({ confirm: z.literal('DELETE') }))) _body: unknown) {
    await this.s.users.deleteAccount(userId);
  }

  @Post('password')
  @HttpCode(204)
  async password(@UserId() userId: number, @Body(new ZodPipe(changePasswordSchema)) body: In<typeof changePasswordSchema>) {
    await this.s.users.changePassword(userId, body);
  }
}

@Controller('import')
export class ImportController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Post('monobank/accounts')
  @HttpCode(200)
  monobankAccounts(@Body(new ZodPipe(monobankAccountsSchema)) body: In<typeof monobankAccountsSchema>) {
    return this.s.imports.monobankAccounts(body.token);
  }

  @Post('monobank/preview')
  @HttpCode(200)
  monobankPreview(@UserId() userId: number, @Body(new ZodPipe(monobankPreviewSchema)) body: In<typeof monobankPreviewSchema>) {
    return this.s.imports.previewMonobank(userId, body);
  }

  @Post('csv/preview')
  @HttpCode(200)
  csvPreview(@UserId() userId: number, @Body(new ZodPipe(csvPreviewSchema)) body: In<typeof csvPreviewSchema>) {
    return this.s.imports.previewCsv(userId, body);
  }

  @Post('commit')
  commit(@UserId() userId: number, @Body(new ZodPipe(commitSchema)) body: In<typeof commitSchema>) {
    return this.s.imports.commit(userId, body);
  }
}

@Controller('rules')
export class RulesController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  list(@UserId() userId: number) {
    return this.s.imports.listRules(userId);
  }

  @Post()
  create(@UserId() userId: number, @Body(new ZodPipe(ruleSchema)) body: In<typeof ruleSchema>) {
    return this.s.imports.createRule(userId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    await this.s.imports.removeRule(userId, id);
  }
}

const uploadQuery = z.object({ kind: z.enum(UPLOAD_KINDS) });
type MultipartFile = { buffer: Buffer; mimetype: string; size: number };

@Controller('uploads')
export class UploadsController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Post()
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES + 1, files: 1 } }))
  upload(@UserId() userId: number, @Query(new ZodQueryPipe(uploadQuery)) q: In<typeof uploadQuery>, @UploadedFile() file?: MultipartFile) {
    return this.s.uploads.upload(userId, q.kind, file && { buffer: file.buffer, mimeType: file.mimetype, size: file.size });
  }
}

const verifySchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const oauthSchema = z.object({
  email: z.string().email(), name: z.string().nullish(), image: z.string().url().nullish(),
});

/**
 * Службові маршрути входу. Викликає лише шлюз (токен svc: 'web' без користувача):
 * сесії й Google-вхід веде Auth.js у шлюзі, а користувачі й паролі живуть тут.
 */
@Controller('internal/auth')
export class InternalAuthController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Internal()
  @Post('register')
  async register(@Body(new ZodPipe(registerSchema)) body: In<typeof registerSchema>) {
    return { id: await this.s.users.register(body) };
  }

  @Internal()
  @Post('verify')
  @HttpCode(200)
  async verify(@Body(new ZodPipe(verifySchema)) body: In<typeof verifySchema>) {
    const user = await this.s.users.verifyCredentials(body.email, body.password);
    if (!user) throw unauthorized();
    return user;
  }

  @Internal()
  @Post('oauth')
  @HttpCode(200)
  async oauth(@Body(new ZodPipe(oauthSchema)) body: In<typeof oauthSchema>) {
    const user = await this.s.users.ensureOAuthUser(body);
    return { id: user.id, email: user.email, username: user.username };
  }
}
