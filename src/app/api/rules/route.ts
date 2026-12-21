import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody } from 'server/http/handler';
import { ruleSchema } from 'server/modules/import/import.service';

export const GET = authed(async ({ userId }) => getServices().imports.listRules(userId));

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, ruleSchema);
  return created(await getServices().imports.createRule(userId, input));
});
