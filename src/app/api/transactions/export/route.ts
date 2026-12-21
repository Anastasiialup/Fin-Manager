import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseQuery } from 'server/http/handler';
import { listQuerySchema } from 'server/modules/transactions/transactions.service';

export const GET = authed(async ({ req, userId }) => {
  const query = parseQuery(req, listQuerySchema);
  const filters = {
    type: query.type, categoryId: query.categoryId, from: query.from, to: query.to, q: query.q,
  };
  const csv = await getServices().transactions.exportCsv(userId, filters);
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="operations-${stamp}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});
