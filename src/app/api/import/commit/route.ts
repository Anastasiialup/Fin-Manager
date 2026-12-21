import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody } from 'server/http/handler';
import { commitSchema } from 'server/modules/import/import.service';

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, commitSchema);
  return created(await getServices().imports.commit(userId, input));
});
