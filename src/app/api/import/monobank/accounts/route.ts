import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody } from 'server/http/handler';
import { monobankAccountsSchema } from 'server/modules/import/import.service';

/** Токен передається в тілі POST (не в URL) і ніде не зберігається. */
export const POST = authed(async ({ req }) => {
  const { token } = await parseBody(req, monobankAccountsSchema);
  return getServices().imports.monobankAccounts(token);
});
