import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody } from 'server/http/handler';
import { transferSchema } from 'server/modules/accounts/accounts.service';

export const GET = authed(async ({ req, userId }) => {
  const accountId = Number(req.nextUrl.searchParams.get('accountId')) || undefined;
  return getServices().accounts.listTransfers(userId, { accountId, limit: 100 });
});

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, transferSchema);
  return created(await getServices().accounts.transfer(userId, input));
});
