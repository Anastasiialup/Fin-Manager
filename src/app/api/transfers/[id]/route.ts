import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseId } from 'server/http/handler';

export const DELETE = authed(async ({ userId, params }) => {
  await getServices().accounts.removeTransfer(userId, parseId(params));
});
