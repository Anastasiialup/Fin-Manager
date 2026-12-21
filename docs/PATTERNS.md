# Патерни проєктування у «Фін» v2

Кожен патерн нижче розв'язує конкретну проблему проєкту. Для кожного вказано, що було у v1, де він живе у v2 і як його перевіряють тести.

## Огляд

| Патерн | Тип (GoF / архітектурний) | Де | Яку проблему розв'язує |
|---|---|---|---|
| Composition Root + Dependency Injection | архітектурний | `src/server/services.ts`, `src/server/container.ts` | сервіси не створюють залежності самі, тож у тестах їх підміняють без моків модулів |
| Factory (фабричні функції) | породжувальний | `create*Service(deps)` у `src/server/modules/*` | один спосіб створити сервіс із залежностями |
| Observer (шина подій) | поведінковий | `src/server/events/event-bus.ts` | операції не знають про скарбнички, а заокруглення все одно спрацьовує |
| Strategy | поведінковий | `recurring/recurrence.ts`, `reports/exporters.ts` | різні правила повторення і формати звітів без `if/switch` у сервісах |
| Adapter | структурний | `import/sources/monobank.ts`, `import/sources/csv.ts`, `rates/rates.service.ts` | зовнішні формати (API Monobank, CSV ПриватБанку, exchangerate-api) приводяться до одного внутрішнього |
| Chain of Responsibility | поведінковий | `import/categorizer.ts` | автокатегоризація з пріоритетами: правила користувача → MCC → категорія банку → ключові слова |
| Proxy (кешувальний) | структурний | `CachedRatesProvider` у `rates/rates.service.ts` | менше платних запитів до API курсів; сервіс не знає про кеш |
| Builder | породжувальний | `reports/report.builder.ts` | звіт збирається з вибраних розділів за період, з перевіркою параметрів |
| Template шару HTTP (декоратор маршрутів) | структурний | `src/server/http/authed.ts` | авторизація, валідація і перетворення помилок в одному місці для всіх маршрутів |
| Idempotent Receiver | інтеграційний | `externalId` + `onConflictDoNothing` у `transactions.service.ts` | повторний імпорт виписки або повторний cron не дублює операцій |

## Деталі

### Composition Root і Dependency Injection
**У v1:** кожен маршрут сам імпортував `db` і робив запити.
**У v2:** `buildServices(db, infra)` один раз створює граф сервісів. `container.ts` підставляє справжню інфраструктуру (Neon, API курсів, Monobank, ImageKit), а тести через `test/helpers/db.ts` підставляють PGlite, фіксований годинник і фальшивий Monobank. Код сервісів однаковий в обох випадках.

### Observer: шина подій
`TransactionsService.create` після запису публікує подію `transaction.created`. На неї підписаний обробник заокруглення (`accounts.handleRoundUp`): якщо до картки прив'язана скарбничка з кроком 10/50/100, різниця переказується в банку, як у Monobank. Помилка підписника записується в лог і не скасовує основну операцію. Новий підписник (наприклад, сповіщення про перевищення бюджету) додається без змін у сервісі операцій.
Тест: `accounts-jars.test.ts` («заокруглення переказує решту в скарбничку»).

### Strategy
- **Повторення платежів:** `WeeklyRecurrence`, `MonthlyRecurrence` (31 число в лютому стає 28/29), `YearlyRecurrence` реалізують спільний інтерфейс `RecurrenceStrategy.next(from, interval, anchorDay)`. Функції `occurrences()` і `nextAfter()` вибирають стратегію за полем `frequency`, тож сервіс регулярних платежів про конкретні правила не знає.
- **Експорт звітів:** `CsvReportExporter` і `PdfReportExporter` реалізують `ReportExporter`; `exporterFor(format)` повертає потрібний.

Тести: `recurring.test.ts`, `reports.test.ts`.

### Adapter
`MonobankClient` перетворює відповідь API Monobank (копійки, Unix-час, MCC, коди валют ISO 4217) на `ImportedRow`. `parseStatementCsv` робить те саме для CSV ПриватБанку та інших банків: розпізнає роздільник, назви колонок і формат дат. Далі імпорт працює з одним типом. Так само `ExchangeRateApiProvider` приховує формат exchangerate-api за інтерфейсом `RatesProvider`.

### Chain of Responsibility: автокатегоризація
Кожна ланка або повертає категорію, або передає рядок далі:
1. правила користувача («uklon → Транспорт»);
2. MCC-код (5411 → Продукти, 4121 → Транспорт…);
3. категорія, яку дав банк у CSV;
4. ключові слова в описі (АТБ, Сільпо, Netflix…).

Порядок задає пріоритет: власне правило завжди сильніше за вбудоване. Нову ланку додають одним рядком.
Тест: `import.test.ts`.

### Proxy: кеш курсів
`CachedRatesProvider` має той самий інтерфейс, що й справжній провайдер, і зберігає курси 6 годин. `RatesService` не знає, чи працює через кеш.

### Builder: звіти
```ts
getServices().reports()              // новий ReportBuilder(db, { analytics, accounts })
  .forPeriod('2026-01-01', '2026-12-31')
  .titled('Звіт за 2026 рік')
  .with('summary', 'accounts', 'categories', 'monthly', 'top')
  .build(userId);
```
Builder перевіряє період, а запити до БД виконує лише в `build()` і лише для вибраних розділів. Готовий об'єкт `Report` передається в Strategy експорту (`exporterFor(format).export(report)`).

### Idempotent Receiver
Кожна імпортована операція має `externalId` (id транзакції Monobank або sha1 рядка CSV), а операція з регулярного платежу має `rec:<id правила>:<дата>`. Унікальний індекс `(userId, externalId)` і `ON CONFLICT DO NOTHING` гарантують, що повторний імпорт або повторний запуск cron не створить дублікатів.
