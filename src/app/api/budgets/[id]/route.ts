import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody, parseId } from 'server/http/handler';
import { updateBudgetSchema } from 'server/modules/budgets/budgets.service';

export const PATCH = authed(async ({ req, userId, params }) => {
  const input = await parseBody(req, updateBudgetSchema);
  return getServices().budgets.update(userId, parseId(params), input);
});

export const DELETE = authed(async ({ userId, params }) => {
  await getServices().budgets.remove(userId, parseId(params));
});
