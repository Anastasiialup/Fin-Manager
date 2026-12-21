import { z } from 'zod';
import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody } from 'server/http/handler';
import { updateProfileSchema } from 'server/modules/users/users.service';

/* Профіль завжди «свій»: id береться із сесії. У v1 GET /api/profile/[id] віддавав
   будь-кому чужий профіль разом із хешем пароля, а PUT змінював пароль за id з тіла запиту. */

export const GET = authed(async ({ userId }) => getServices().users.getProfile(userId));

export const PATCH = authed(async ({ req, userId }) => {
  const input = await parseBody(req, updateProfileSchema);
  return getServices().users.updateProfile(userId, input);
});

export const DELETE = authed(async ({ req, userId }) => {
  await parseBody(req, z.object({ confirm: z.literal('DELETE') }));
  await getServices().users.deleteAccount(userId);
});
