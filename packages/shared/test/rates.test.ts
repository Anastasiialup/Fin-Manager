import { ExchangeRateApiProvider } from '../src/exchange-rate-api';
import { CachedRatesProvider, RatesService, type RatesProvider, type RatesTable } from '../src/rates';

class FakeRatesProvider implements RatesProvider {
  calls = 0;

  async fetchRates(base: string): Promise<RatesTable> {
    this.calls += 1;
    const rates: Record<string, Record<string, number>> = {
      USD: { USD: 1, UAH: 41.5, EUR: 0.92 },
      UAH: { UAH: 1, USD: 1 / 41.5 },
    };
    return { base, rates: rates[base], updatedAt: '2026-12-01T00:00:00.000Z' };
  }
}

describe('курси валют', () => {
  it('кешує відповіді провайдера', async () => {
    const provider = new FakeRatesProvider();
    let now = 0;
    const rates = new RatesService(new CachedRatesProvider(provider, 1000, () => now));
    expect(await rates.getRate('USD', 'UAH')).toBe(41.5);
    await rates.getRate('USD', 'EUR');
    expect(provider.calls).toBe(1);
    now = 2000;
    await rates.getRate('USD', 'UAH');
    expect(provider.calls).toBe(2);
    expect(await rates.getRate('UAH', 'uah')).toBe(1);
    await expect(rates.getRate('USD', 'XYZ')).rejects.toMatchObject({ status: 422 });
    expect(await rates.convert(1000, 'USD', 'UAH')).toEqual({ amount: 41500, rate: 41.5 });
  });

  it('звертається до exchangerate-api з ключем і обробляє помилки', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ result: 'success', conversion_rates: { UAH: 41 }, time_last_update_utc: 'Mon, 14 Dec 2026 00:00:01 +0000' }),
    });
    const table = await new ExchangeRateApiProvider('secret-key', fetchMock).fetchRates('USD');
    expect(fetchMock.mock.calls[0][0]).toBe('https://v6.exchangerate-api.com/v6/secret-key/latest/USD');
    expect(table.rates.UAH).toBe(41);

    const bad = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ result: 'error', 'error-type': 'invalid-key' }) });
    await expect(new ExchangeRateApiProvider('k', bad).fetchRates('USD')).rejects.toThrow(/invalid-key/);
    const down = jest.fn().mockRejectedValue(new Error('ECONNRESET'));
    await expect(new ExchangeRateApiProvider('k', down).fetchRates('USD')).rejects.toMatchObject({ status: 503 });
  });
});
