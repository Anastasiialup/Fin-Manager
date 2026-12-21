import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody, parseQuery } from 'server/http/handler';
import { createTransactionSchema, listQuerySchema } from 'server/modules/transactions/transactions.service';

/** Пагінація, сортування й фільтри виконуються в БД, а не в браузері, як у v1. */
export const GET = authed(async ({ req, userId }) => (
  getServices().transactions.list(userId, parseQuery(req, listQuerySchema))
));

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, createTransactionSchema);
  return created(await getServices().transactions.create(userId, input));
});
