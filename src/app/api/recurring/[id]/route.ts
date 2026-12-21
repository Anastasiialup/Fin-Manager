import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody, parseId } from 'server/http/handler';
import { updateRecurringSchema } from 'server/modules/recurring/recurring.service';

export const PATCH = authed(async ({ req, userId, params }) => {
  const input = await parseBody(req, updateRecurringSchema);
  return getServices().recurring.update(userId, parseId(params), input);
});

export const DELETE = authed(async ({ userId, params }) => {
  await getServices().recurring.remove(userId, parseId(params));
});
