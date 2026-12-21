import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody, parseId } from 'server/http/handler';
import { updateTransactionSchema } from 'server/modules/transactions/transactions.service';

export const GET = authed(async ({ userId, params }) => getServices().transactions.getOwned(userId, parseId(params)));

export const PATCH = authed(async ({ req, userId, params }) => {
  const input = await parseBody(req, updateTransactionSchema);
  return getServices().transactions.update(userId, parseId(params), input);
});

export const DELETE = authed(async ({ userId, params }) => {
  await getServices().transactions.remove(userId, parseId(params));
});
