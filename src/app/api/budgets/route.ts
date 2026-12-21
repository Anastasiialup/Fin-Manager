import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody } from 'server/http/handler';
import { createBudgetSchema } from 'server/modules/budgets/budgets.service';
import { todayISO } from 'shared/dates';

export const GET = authed(async ({ userId }) => getServices().budgets.overview(userId, todayISO()));

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, createBudgetSchema);
  return created(await getServices().budgets.create(userId, input));
});
