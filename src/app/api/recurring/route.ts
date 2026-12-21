import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody } from 'server/http/handler';
import { createRecurringSchema } from 'server/modules/recurring/recurring.service';

export const GET = authed(async ({ userId }) => getServices().recurring.list(userId));

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, createRecurringSchema);
  return created(await getServices().recurring.create(userId, input));
});
