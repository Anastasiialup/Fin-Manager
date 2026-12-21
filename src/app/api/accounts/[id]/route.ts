import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody, parseId } from 'server/http/handler';
import { updateAccountSchema } from 'server/modules/accounts/accounts.service';

export const GET = authed(async ({ userId, params }) => {
  const id = parseId(params);
  const { accounts } = getServices();
  const [account, transfers] = await Promise.all([
    accounts.getOwned(userId, id),
    accounts.listTransfers(userId, { accountId: id, limit: 50 }),
  ]);
  return { account, transfers };
});

export const PATCH = authed(async ({ req, userId, params }) => {
  const input = await parseBody(req, updateAccountSchema);
  return getServices().accounts.update(userId, parseId(params), input);
});

export const DELETE = authed(async ({ userId, params }) => {
  await getServices().accounts.remove(userId, parseId(params));
});
