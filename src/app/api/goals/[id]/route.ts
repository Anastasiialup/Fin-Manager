import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody, parseId } from 'server/http/handler';
import { updateGoalSchema } from 'server/modules/goals/goals.service';

export const GET = authed(async ({ userId, params }) => getServices().goals.getOwned(userId, parseId(params)));

// id береться з URL. У v1 PATCH шукав id у тілі запиту, тому кнопка «Завершити» ціль не працювала.
export const PATCH = authed(async ({ req, userId, params }) => {
  const input = await parseBody(req, updateGoalSchema);
  return getServices().goals.update(userId, parseId(params), input);
});

export const DELETE = authed(async ({ userId, params }) => {
  await getServices().goals.remove(userId, parseId(params));
});
