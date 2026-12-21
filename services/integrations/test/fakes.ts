import type { Report } from '@fin/shared/contracts';

/** Фейковий Monobank API: дві картки, банка і виписка з трьох операцій. */
export const fakeMonobankFetch = async (url: string, init?: RequestInit): Promise<Response> => {
  const token = (init?.headers as Record<string, string>)['X-Token'];
  if (token === 'bad-token-123') return new Response('{}', { status: 403 });
  if (url.endsWith('/personal/client-info')) {
    return Response.json({
      accounts: [
        { id: 'acc-uah', currencyCode: 980, balance: 1234500, type: 'black', maskedPan: ['537541******1234'] },
        { id: 'acc-usd', currencyCode: 840, balance: 10000, type: 'white', maskedPan: ['444111******9876'] },
      ],
      jars: [{ id: 'jar-1', title: 'На відпустку', currencyCode: 980, balance: 500000 }],
    });
  }
  if (url.includes('/personal/statement/acc-uah/')) {
    return Response.json([
      { id: 'm1', time: 1797336000, description: 'Сільпо', mcc: 5411, amount: -45050 },
      { id: 'm2', time: 1797346000, description: 'Uklon', mcc: 4121, amount: -18900 },
      { id: 'm3', time: 1797356000, description: 'Від: Олена П.', mcc: 4829, amount: 100000, comment: 'борг' },
    ]);
  }
  return new Response('[]', { status: 200 });
};

/** Звіт у тому вигляді, в якому його надсилає основний сервіс. */
export const SAMPLE_REPORT: Report = {
  title: 'Фінансовий звіт',
  owner: 'report',
  period: { from: '2026-11-01', to: '2026-12-31' },
  baseCurrency: 'UAH',
  generatedAt: '2026-12-15T10:00:00.000Z',
  summary: { income: 4000000, expense: 1585000, net: 2415000, savingsRate: 60.4, transactions: 4 },
  accounts: [{ name: 'Картка', type: 'card', currency: 'UAH', balance: '24150.00' }],
  expenseByCategory: [
    { categoryId: 1, name: 'Житло і комуналка', color: '#1d4734', total: 1200000 },
    { categoryId: 2, name: 'Продукти', color: '#b07a1e', total: 300000 },
    { categoryId: 3, name: 'Кафе і ресторани', color: '#a13a3f', total: 85000 },
  ],
  incomeByCategory: [{ categoryId: 4, name: 'Зарплата', color: '#22764b', total: 4000000 }],
  monthly: [
    { month: '2026-11', income: 4000000, expense: 1200000, net: 2800000 },
    { month: '2026-12', income: 0, expense: 385000, net: -385000 },
  ],
  topExpenses: [
    { occurredOn: '2026-11-10', description: 'Оренда', category: 'Житло і комуналка', amount: 1200000 },
    { occurredOn: '2026-12-04', description: 'Сільпо', category: 'Продукти', amount: 300000 },
    { occurredOn: '2026-12-03', description: 'Вечеря «Пузата хата»', category: 'Кафе і ресторани', amount: 85000 },
  ],
};
