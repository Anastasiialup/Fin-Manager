import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { created, parseBody } from 'server/http/handler';
import { createCategorySchema } from 'server/modules/categories/categories.service';

export const GET = authed(async ({ userId }) => getServices().categories.list(userId));

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, createCategorySchema);
  return created(await getServices().categories.create(userId, input));
});
