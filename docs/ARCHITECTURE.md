# Архітектура «Фін» v3: сервісно-орієнтована

Третій етап реінжинірингу: модульний моноліт v2 розділено на три процеси, що спілкуються через HTTP.

## Еволюція

| Версія | Архітектура | Що було не так / що змінилось |
|---|---|---|
| v1 (2025) | Монолітний Next.js: сторінки, API-маршрути й запити до БД перемішані | ключі API в браузері, немає перевірки доступу, логіка дублюється в маршрутах |
| v2 | Модульний моноліт: тонкі маршрути → доменні сервіси → БД, Composition Root | межі модулів чіткі, але все одно один процес і одна точка відмови |
| v3 | Фронтенд-шлюз + основний сервіс + сервіс інтеграцій (NestJS) | кожна частина має свою відповідальність, власні тести й окреме розгортання |

## Схема v3

```mermaid
flowchart LR
  B[Браузер] -->|"/api/* + cookie сесії"| W
  subgraph W[web — Next.js, порт 3000]
    UI[Сторінки React]
    GW[API-шлюз /api/...]
    AUTH[Auth.js: сесії, Google]
  end
  GW -->|"JWT svc=web, sub=userId"| C
  GW -->|"/rates/*"| I
  AUTH -->|"/internal/auth/*"| C
  subgraph C[core — NestJS, порт 4000]
    CTRL[Контролери + Zod]
    DOM[Домен: рахунки, операції, цілі, бюджети, аналітика, імпорт]
    SCH[Планувальник регулярних платежів]
  end
  C -->|"JWT svc=core"| I
  C --> DB[(PostgreSQL / Neon)]
  subgraph I[integrations — NestJS, порт 4100]
    R[Курси валют + кеш]
    S[Виписки Monobank / CSV]
    REP[Рендер звітів PDF/CSV]
    IMG[ImageKit]
  end
  I --> X1[exchangerate-api.com]
  I --> X2[api.monobank.ua]
  I --> X3[ImageKit]
```

## Відповідальність сервісів

| Сервіс | Каталог | Відповідає за | Дані |
|---|---|---|---|
| web (шлюз) | `src/` | інтерфейс, сесії й вхід (Auth.js, Google), маршрутизація `/api/*` до сервісів | немає власних, лише cookie сесії |
| core | `services/core` | користувачі й паролі, рахунки, скарбнички, операції, перекази, категорії, бюджети, цілі, регулярні платежі, аналітика, прогнози, категоризація імпорту, збирання звітів | **єдиний власник БД** |
| integrations | `services/integrations` | exchangerate-api, Monobank Open API, розбір CSV-виписок, рендер PDF/CSV, ImageKit | без БД; лише кеш курсів |
| спільні пакети | `packages/shared`, `packages/service-kit` | гроші, дати, валідація, формат помилок, контракти між сервісами, підпис токенів; запуск Nest, guard, Zod-пайпи, фільтр помилок | — |

## Як сервіси довіряють одне одному

Користувач входить лише у шлюз. На кожен запит шлюз підписує короткий JWT (HS256, 5 хвилин)
з полями `svc: "web"` і `sub: <id користувача>` і передає його основному сервісу. Основний сервіс
підписує власні токени (`svc: "core"`) для сервісу інтеграцій. Кожен сервіс перевіряє підпис,
термін дії й те, хто його викликає (`ServiceAuthGuard`), а id користувача бере лише з токена.

| Маршрут | Хто може викликати |
|---|---|
| `core /*` | шлюз, з користувачем у токені |
| `core /internal/auth/*` (реєстрація, перевірка пароля, Google) | лише шлюз, службовий токен; ззовні через `/api/internal/*` недоступно (404) |
| `integrations /rates/convert`, `/rates/currencies` | шлюз (конвертер) і core |
| `integrations /rates/table`, `/statements/*`, `/reports/*`, `/images` | core |
| `/health` | будь-хто (перевірка стану) |

## Приклад запиту: імпорт CSV-виписки

```mermaid
sequenceDiagram
  participant B as Браузер
  participant W as web (шлюз)
  participant C as core
  participant I as integrations
  B->>W: POST /api/import/csv/preview (cookie)
  W->>W: перевірка сесії Auth.js
  W->>C: POST /import/csv/preview (JWT sub=7)
  C->>C: рахунок належить користувачу 7?
  C->>I: POST /statements/csv (JWT svc=core)
  I-->>C: рядки у форматі StatementRow
  C->>C: категоризація (Chain of Responsibility), пошук дублікатів
  C-->>W: рядки попереднього перегляду
  W-->>B: 200 JSON
```

## Розгортання

| Частина | Де | Команда запуску |
|---|---|---|
| web | Vercel (як і раніше) | `next build` / `next start` |
| core | Render, Railway, Fly.io (див. `render.yaml`) | `npm run start -w @fin/core` |
| integrations | там само | `npm run start -w @fin/integrations` |

Локально все стартує однією командою `npm run dev` (concurrently), а `npm run db:migrate`
виконує міграції через основний сервіс.

## Тестування

| Рівень | Де | Що перевіряє |
|---|---|---|
| unit і доменні | `services/*/test`, `packages/shared/test` | бізнес-логіка на справжньому PostgreSQL (PGlite у пам'яті), парсери, рендер, токени |
| HTTP (e2e) | `services/core/test/api.e2e.test.ts`, `services/integrations/test/api.e2e.test.ts` | контролери Nest, guard, валідація, коди відповідей, файли |
| контрактний | `services/core/test/integrations-client.test.ts` | HTTP-клієнт core проти справжнього сервісу інтеграцій на випадковому порту |
| шлюз | `test/web/gateway.test.ts` | маршрутизація, підпис токенів, передача тіла й заголовків, 401/404/503 |
