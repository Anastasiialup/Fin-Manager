import { z } from 'zod';
import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseQuery } from 'server/http/handler';

const query = z.object({ year: z.coerce.number().int().min(1990).max(2100)
  .default(new Date().getFullYear()) });

export const GET = authed(async ({ req, userId }) => {
  const { year } = parseQuery(req, query);
  return getServices().analytics.yearReport(userId, year);
});
