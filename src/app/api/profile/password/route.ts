import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody } from 'server/http/handler';
import { changePasswordSchema } from 'server/modules/users/users.service';

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, changePasswordSchema);
  await getServices().users.changePassword(userId, input);
});
