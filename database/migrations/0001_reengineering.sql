-- =====================================================================
-- Міграція 0001: перехід схеми v1 -> v2 (структура + перенесення даних)
-- Виконується в одній транзакції: або вся, або ніяк. Раннер (database/migrator.ts)
-- записує її в таблицю _migrations і вдруге не запускає.
-- Стовпці month/year НЕ видаляються тут — це робить 0003 після
-- перерахунку сум у базову валюту (крок 0002).
-- =====================================================================

-- ---------- User ----------
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "baseCurrency" varchar(3) NOT NULL DEFAULT 'UAH';
--> statement-breakpoint
-- OAuth-користувачі в v1 мали порожній рядок замість пароля
UPDATE "User" SET "password" = NULL WHERE "password" = '';
--> statement-breakpoint

-- ---------- Category ----------
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "isSavings" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
-- v1 визначала заощадження порівнянням назви категорії з рядком 'заощадження'
UPDATE "Category" SET "isSavings" = true
WHERE lower(trim("name")) IN ('заощадження', 'накопичення', 'збереження', 'savings');
--> statement-breakpoint

-- ---------- FinancialRecord: нові стовпці ----------
ALTER TABLE "FinancialRecord" ADD COLUMN IF NOT EXISTS "occurredOn" date;
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ADD COLUMN IF NOT EXISTS "amountBase" numeric(14, 2);
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ADD COLUMN IF NOT EXISTS "rate" numeric(18, 8) NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ADD COLUMN IF NOT EXISTS "createdAt" timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ALTER COLUMN "amount" TYPE numeric(14, 2);
--> statement-breakpoint

-- ---------- FinancialRecord: дата з вільного тексту month + year ----------
-- У v1 місяць вводився руками («Січень», «січня», «01», «January»…).
UPDATE "FinancialRecord" SET "occurredOn" = make_date(
  CASE WHEN "year" BETWEEN 1900 AND 2100 THEN "year" ELSE EXTRACT(YEAR FROM now())::int END,
  CASE
    WHEN trim("month") ~ '^[0-9]{1,2}$' AND trim("month")::int BETWEEN 1 AND 12 THEN trim("month")::int
    WHEN lower(trim("month")) IN ('січень', 'січня', 'january', 'jan') THEN 1
    WHEN lower(trim("month")) IN ('лютий', 'лютого', 'february', 'feb') THEN 2
    WHEN lower(trim("month")) IN ('березень', 'березня', 'march', 'mar') THEN 3
    WHEN lower(trim("month")) IN ('квітень', 'квітня', 'april', 'apr') THEN 4
    WHEN lower(trim("month")) IN ('травень', 'травня', 'may') THEN 5
    WHEN lower(trim("month")) IN ('червень', 'червня', 'june', 'jun') THEN 6
    WHEN lower(trim("month")) IN ('липень', 'липня', 'july', 'jul') THEN 7
    WHEN lower(trim("month")) IN ('серпень', 'серпня', 'august', 'aug') THEN 8
    WHEN lower(trim("month")) IN ('вересень', 'вересня', 'september', 'sep') THEN 9
    WHEN lower(trim("month")) IN ('жовтень', 'жовтня', 'october', 'oct') THEN 10
    WHEN lower(trim("month")) IN ('листопад', 'листопада', 'november', 'nov') THEN 11
    WHEN lower(trim("month")) IN ('грудень', 'грудня', 'december', 'dec') THEN 12
    ELSE 1
  END,
  1)
WHERE "occurredOn" IS NULL;
--> statement-breakpoint

-- ---------- Валюти: вільний текст -> ISO 4217 ----------
UPDATE "FinancialRecord" SET "currency" = CASE
    WHEN upper(trim("currency")) IN ('₴', 'ГРН', 'ГРН.', 'UAH') THEN 'UAH'
    WHEN upper(trim("currency")) IN ('$', 'USD', 'ДОЛ', 'ДОЛАР') THEN 'USD'
    WHEN upper(trim("currency")) IN ('€', 'EUR', 'ЄВРО') THEN 'EUR'
    WHEN upper(trim("currency")) ~ '^[A-Z]{3}$' THEN upper(trim("currency"))
    ELSE "currency" END;
--> statement-breakpoint
-- Нерозпізнану валюту не вгадуємо: зберігаємо оригінал в описі й вважаємо суму в UAH
UPDATE "FinancialRecord"
SET "description" = concat_ws(' ', "description", '[міграція: валюта "' || "currency" || '"]'),
    "currency" = 'UAH'
WHERE "currency" !~ '^[A-Z]{3}$';
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ALTER COLUMN "currency" TYPE varchar(3);
--> statement-breakpoint

-- Сума в базовій валюті: для записів у валюті користувача курс = 1,
-- решту перерахує крок 0002 за актуальним курсом.
UPDATE "FinancialRecord" r SET "amountBase" = r."amount", "rate" = 1
FROM "User" u
WHERE u."id" = r."userId" AND r."currency" = u."baseCurrency" AND r."amountBase" IS NULL;
--> statement-breakpoint

-- ---------- Goal ----------
ALTER TABLE "Goal" ADD COLUMN IF NOT EXISTS "targetDate" date;
--> statement-breakpoint
ALTER TABLE "Goal" ADD COLUMN IF NOT EXISTS "achievedAt" timestamptz;
--> statement-breakpoint
ALTER TABLE "Goal" ADD COLUMN IF NOT EXISTS "createdAt" timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint
ALTER TABLE "Goal" ALTER COLUMN "price" TYPE numeric(14, 2);
--> statement-breakpoint
ALTER TABLE "Goal" ALTER COLUMN "status" SET DEFAULT 'not_completed';
--> statement-breakpoint
UPDATE "Goal" SET "currency" = CASE
    WHEN upper(trim("currency")) IN ('₴', 'ГРН', 'UAH') THEN 'UAH'
    WHEN upper(trim("currency")) IN ('$', 'USD') THEN 'USD'
    WHEN upper(trim("currency")) IN ('€', 'EUR') THEN 'EUR'
    WHEN upper(trim("currency")) ~ '^[A-Z]{3}$' THEN upper(trim("currency"))
    ELSE 'UAH' END;
--> statement-breakpoint
ALTER TABLE "Goal" ALTER COLUMN "currency" TYPE varchar(3);
--> statement-breakpoint
UPDATE "Goal" SET "achievedAt" = now() WHERE "status" = 'achieved' AND "achievedAt" IS NULL;
--> statement-breakpoint

-- ---------- Нові таблиці ----------
CREATE TABLE IF NOT EXISTS "GoalContribution" (
  "id" serial PRIMARY KEY,
  "goalId" integer NOT NULL REFERENCES "Goal"("id") ON DELETE CASCADE,
  "amount" numeric(14, 2) NOT NULL,
  "note" varchar(255),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "GoalContribution_amount_nonzero" CHECK ("amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "Budget" (
  "id" serial PRIMARY KEY,
  "userId" integer NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "categoryId" integer NOT NULL REFERENCES "Category"("id") ON DELETE CASCADE,
  "monthlyLimit" numeric(14, 2) NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "Budget_limit_positive" CHECK ("monthlyLimit" > 0)
);
--> statement-breakpoint

-- ---------- Зовнішні ключі з правилами ON DELETE ----------
-- У v1 FK не мали правил, тому видалення користувача чи категорії з даними падало.
-- Імена старих обмежень могли відрізнятися, тож шукаємо їх у каталозі.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname, t.relname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE c.contype = 'f'
      AND t.relname IN ('Category', 'FinancialRecord', 'Goal')
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', r.relname, r.conname);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE "Category" ADD CONSTRAINT "Category_userId_User_id_fk"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ADD CONSTRAINT "FinancialRecord_userId_User_id_fk"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
--> statement-breakpoint
-- категорії інших користувачів у записах v1 (наслідок userId: 1 у формі) відв'язуємо
UPDATE "FinancialRecord" r SET "categoryId" = NULL
FROM "Category" c
WHERE c."id" = r."categoryId" AND c."userId" <> r."userId";
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ADD CONSTRAINT "FinancialRecord_categoryId_Category_id_fk"
  FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_userId_User_id_fk"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- ---------- CHECK-обмеження ----------
-- NOT VALID: правило діє для нових і змінених рядків, історичні дані не блокують міграцію
ALTER TABLE "FinancialRecord" ADD CONSTRAINT "FinancialRecord_amount_positive" CHECK ("amount" > 0) NOT VALID;
--> statement-breakpoint
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_price_positive" CHECK ("price" > 0) NOT VALID;
--> statement-breakpoint

-- ---------- Індекси під типові запити ----------
CREATE INDEX IF NOT EXISTS "Category_userId_idx" ON "Category" ("userId");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "FinancialRecord_user_date_idx" ON "FinancialRecord" ("userId", "occurredOn");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "FinancialRecord_categoryId_idx" ON "FinancialRecord" ("categoryId");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "Goal_userId_idx" ON "Goal" ("userId");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "GoalContribution_goalId_idx" ON "GoalContribution" ("goalId");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "Budget_user_category_uq" ON "Budget" ("userId", "categoryId");
