import type { ExportedFile, MonobankAccount, Report, ReportFormat, StatementRow } from '@fin/shared/contracts';
import { AppError } from '@fin/shared/errors';
import type { RatesTable } from '@fin/shared/rates';
import { signServiceToken } from '@fin/shared/service-auth';
import type { IntegrationPorts } from '../domain/ports';

/*
 * HTTP-адаптер до сервісу інтеграцій. Реалізує порти домену (IntegrationPorts),
 * тож домен не знає, що курси, виписки, звіти й зображення приходять з іншого процесу.
 *
 * Кожен запит підписується службовим токеном (svc: 'core'). Помилки сервісу інтеграцій
 * (наприклад, «Monobank дозволяє один запит на хвилину») передаються користувачу без змін,
 * а недоступність самого сервісу перетворюється на зрозуміле 503.
 */

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class IntegrationsClient implements IntegrationPorts {
  constructor(
    private readonly baseUrl: string,
    private readonly secret: Uint8Array,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly timeoutMs = 30_000,
  ) {}

  private async call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Response> {
    const token = await signServiceToken({ svc: 'core' }, this.secret);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new AppError(503, 'INTEGRATIONS_UNAVAILABLE', 'Сервіс інтеграцій недоступний. Спробуйте за хвилину.');
    }
    if (!res.ok) {
      const payload = await res.json().catch(() => null) as { error?: { code?: string; message?: string; details?: unknown } } | null;
      throw new AppError(
        res.status,
        payload?.error?.code ?? 'INTEGRATIONS_ERROR',
        payload?.error?.message ?? `Сервіс інтеграцій повернув помилку (HTTP ${res.status})`,
        payload?.error?.details,
      );
    }
    return res;
  }

  private async json<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    return (await this.call(method, path, body)).json() as Promise<T>;
  }

  rates = {
    fetchRates: (base: string) => this.json<RatesTable>('GET', `/rates/table/${encodeURIComponent(base)}`),
  };

  statements = {
    monobankAccounts: (token: string) => this.json<MonobankAccount[]>('POST', '/statements/monobank/accounts', { token }),
    monobankStatement: (input: { token: string; accountId: string; from: string; to: string; currency: string }) => (
      this.json<StatementRow[]>('POST', '/statements/monobank', input)
    ),
    parseCsv: (content: string, currency: string) => this.json<StatementRow[]>('POST', '/statements/csv', { content, currency }),
  };

  storage = {
    upload: async (file: { body: Buffer; fileName: string; folder: string; contentType: string }) => {
      const { url } = await this.json<{ url: string }>('POST', '/images', {
        data: file.body.toString('base64'), fileName: file.fileName, folder: file.folder, contentType: file.contentType,
      });
      return url;
    },
  };

  reports = {
    render: async (format: ReportFormat, report: Report): Promise<ExportedFile> => {
      const res = await this.call('POST', `/reports/render/${format}`, report);
      const disposition = res.headers.get('content-disposition') ?? '';
      const fileName = decodeURIComponent(/filename="([^"]+)"/.exec(disposition)?.[1] ?? `report.${format}`);
      return {
        body: Buffer.from(await res.arrayBuffer()),
        contentType: res.headers.get('content-type') ?? 'application/octet-stream',
        fileName,
      };
    },
  };
}
