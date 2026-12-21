import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody } from 'server/http/handler';
import { createGoalSchema } from 'server/modules/goals/goals.service';

export const GET = authed(async ({ userId }) => getServices().goals.list(userId));

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, createGoalSchema);
  return created(await getServices().goals.create(userId, input));
});
