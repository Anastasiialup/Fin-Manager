import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody, parseId } from 'server/http/handler';
import { contributionSchema } from 'server/modules/goals/goals.service';

export const GET = authed(async ({ userId, params }) => (
  getServices().goals.listContributions(userId, parseId(params))
));

export const POST = authed(async ({ req, userId, params }) => {
  const input = await parseBody(req, contributionSchema);
  return created(await getServices().goals.contribute(userId, parseId(params), input));
});
