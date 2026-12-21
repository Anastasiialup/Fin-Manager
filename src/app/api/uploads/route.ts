import { z } from 'zod';
import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { badRequest } from 'server/http/errors';
import { parseQuery } from 'server/http/handler';
import { UPLOAD_KINDS } from 'server/modules/uploads/uploads.service';

const query = z.object({ kind: z.enum(UPLOAD_KINDS) });

export const POST = authed(async ({ req, userId }) => {
  const { kind } = parseQuery(req, query);
  const form = await req.formData().catch(() => { throw badRequest('Очікується multipart/form-data'); });
  return getServices().uploads.upload(userId, kind, form.get('file') as File | null);
});
