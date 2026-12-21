import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody, parseId } from 'server/http/handler';
import { updateCategorySchema } from 'server/modules/categories/categories.service';

export const PATCH = authed(async ({ req, userId, params }) => {
  const input = await parseBody(req, updateCategorySchema);
  return getServices().categories.update(userId, parseId(params), input);
});

export const DELETE = authed(async ({ userId, params }) => {
  await getServices().categories.remove(userId, parseId(params));
});
