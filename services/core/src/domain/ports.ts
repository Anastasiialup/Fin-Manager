import type { ExportedFile, MonobankAccount, Report, ReportFormat, StatementRow } from '@fin/shared/contracts';
import { AppError } from '@fin/shared/errors';
import type { RatesProvider } from '@fin/shared/rates';

/*
 * Порти (Ports & Adapters): що доменові потрібно від зовнішнього світу.
 *
 * Домен основного сервісу не знає ні про Monobank, ні про ImageKit, ні про PDF —
 * лише про ці інтерфейси. У робочому режимі їх реалізує HTTP-клієнт сервісу інтеграцій
 * (src/integrations/integrations.client.ts), у тестах — ті самі модулі інтеграцій, викликані напряму.
 */

export type StatementSource = {
  monobankAccounts(token: string): Promise<MonobankAccount[]>;
  monobankStatement(input: {
    token: string; accountId: string; from: string; to: string; currency: string;
  }): Promise<StatementRow[]>;
  parseCsv(content: string, fallbackCurrency: string): Promise<StatementRow[]>;
};

export type ImageStorage = {
  upload(file: { body: Buffer; fileName: string; folder: string; contentType: string }): Promise<string>;
};

export type ReportRenderer = {
  render(format: ReportFormat, report: Report): Promise<ExportedFile>;
};

export type IntegrationPorts = {
  rates: RatesProvider;
  statements: StatementSource;
  storage: ImageStorage;
  reports: ReportRenderer;
};

const unavailable = () => new AppError(503, 'INTEGRATIONS_UNAVAILABLE', 'Сервіс інтеграцій недоступний у цьому режимі');

/** Порти для скриптів (seed, міграції), яким потрібні лише курси. */
export function offlinePorts(rates: RatesProvider): IntegrationPorts {
  return {
    rates,
    statements: {
      monobankAccounts: async () => { throw unavailable(); },
      monobankStatement: async () => { throw unavailable(); },
      parseCsv: async () => { throw unavailable(); },
    },
    storage: { upload: async () => { throw unavailable(); } },
    reports: { render: async () => { throw unavailable(); } },
  };
}
