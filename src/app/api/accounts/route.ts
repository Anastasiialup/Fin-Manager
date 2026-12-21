import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody } from 'server/http/handler';
import { createAccountSchema } from 'server/modules/accounts/accounts.service';

export const GET = authed(async ({ req, userId }) => getServices().accounts.list(userId, {
  includeArchived: req.nextUrl.searchParams.get('archived') === '1',
}));

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, createAccountSchema);
  return created(await getServices().accounts.create(userId, input));
});
