import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody, parseId } from 'server/http/handler';
import { lockSchema } from 'server/modules/accounts/accounts.service';

/** Заблокувати / розблокувати скарбничку («недоторкані кошти»). */
export const POST = authed(async ({ req, userId, params }) => {
  const input = await parseBody(req, lockSchema);
  return getServices().accounts.setLock(userId, parseId(params), input);
});
