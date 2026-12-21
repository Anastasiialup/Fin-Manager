import { z } from 'zod';
import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { parseQuery } from 'server/http/handler';
import { fromMinor } from 'shared/money';
import { currencySchema, positiveMoneySchema } from 'shared/validation';

const query = z.object({ amount: positiveMoneySchema, from: currencySchema, to: currencySchema });

/** Конвертер валют. Ключ API залишається на сервері (EXCHANGE_RATE_API_KEY у .env). */
export const GET = authed(async ({ req }) => {
  const { amount, from, to } = parseQuery(req, query);
  const { rates } = getServices();
  const converted = await rates.convert(amount, from, to);
  const table = from === to ? null : await rates.getRates(from);
  return {
    from,
    to,
    amount: fromMinor(amount),
    result: fromMinor(converted.amount),
    rate: converted.rate,
    updatedAt: table?.updatedAt ?? new Date().toISOString(),
  };
});
