import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseBody } from 'server/http/handler';
import { monobankPreviewSchema } from 'server/modules/import/import.service';

export const POST = authed(async ({ req, userId }) => {
  const input = await parseBody(req, monobankPreviewSchema);
  return getServices().imports.previewMonobank(userId, input);
});
