import { z } from 'zod';
import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseQuery } from 'server/http/handler';
import { exporterFor } from 'server/modules/reports/exporters';
import type { ReportSection } from 'server/modules/reports/report';
import { isoDateSchema } from 'shared/validation';

export const runtime = 'nodejs';

const SECTIONS = ['summary', 'monthly', 'categories', 'accounts', 'top'] as const;

const query = z.object({
  format: z.enum(['pdf', 'csv']),
  from: isoDateSchema,
  to: isoDateSchema,
  sections: z.string().optional(),
});

export const GET = authed(async ({ req, userId }) => {
  const q = parseQuery(req, query);
  const sections = (q.sections ? q.sections.split(',') : [...SECTIONS])
    .filter((s): s is ReportSection => (SECTIONS as readonly string[]).includes(s));
  const report = await getServices().reports()
    .forPeriod(q.from, q.to)
    .with(...sections)
    .build(userId);
  const file = await exporterFor(q.format).export(report);
  return new Response(new Uint8Array(file.body), {
    headers: {
      'Content-Type': file.contentType,
      'Content-Disposition': `attachment; filename="${file.fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
});
