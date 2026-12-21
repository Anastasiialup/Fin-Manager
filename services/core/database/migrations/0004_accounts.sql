-- =====================================================================
-- Міграція 0004: рахунки, скарбнички, перекази, регулярні платежі,
-- правила автокатегоризації та імпорт виписок.
-- Кожен наявний запис прив'язується до рахунку за замовчуванням у своїй валюті.
-- =====================================================================

CREATE TYPE "AccountType" AS ENUM ('card', 'cash', 'deposit', 'jar');
--> statement-breakpoint
CREATE TYPE "RecurringFrequency" AS ENUM ('weekly', 'monthly', 'yearly');
--> statement-breakpoint
CREATE TYPE "TransferKind" AS ENUM ('manual', 'roundup', 'goal');
--> statement-breakpoint

CREATE TABLE "Account" (
  "id" serial PRIMARY KEY,
  "userId" integer NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "name" varchar(80) NOT NULL,
  "type" "AccountType" NOT NULL,
  "currency" varchar(3) NOT NULL,
  "color" varchar(20) NOT NULL DEFAULT '#1d4734',
  "openingBalance" numeric(14, 2) NOT NULL DEFAULT 0,
  "archived" boolean NOT NULL DEFAULT false,
  -- поля скарбнички (type = 'jar')
  "targetAmount" numeric(14, 2),
  "isLocked" boolean NOT NULL DEFAULT false,
  "lockedUntil" date,
  "roundUpStep" integer,
  "roundUpSourceId" integer REFERENCES "Account"("id") ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "Account_roundup_step" CHECK ("roundUpStep" IS NULL OR "roundUpStep" IN (10, 50, 100)),
  CONSTRAINT "Account_target_positive" CHECK ("targetAmount" IS NULL OR "targetAmount" > 0)
);
--> statement-breakpoint
CREATE INDEX "Account_userId_idx" ON "Account" ("userId");
--> statement-breakpoint

-- рахунок за замовчуванням для кожної валюти, у якій користувач уже має операції
INSERT INTO "Account" ("userId", "name", "type", "currency")
SELECT DISTINCT r."userId",
       CASE WHEN r."currency" = u."baseCurrency" THEN 'Основний рахунок' ELSE 'Основний рахунок ' || r."currency" END,
       'card'::"AccountType", r."currency"
FROM "FinancialRecord" r JOIN "User" u ON u."id" = r."userId";
--> statement-breakpoint
-- і для користувачів без операцій
INSERT INTO "Account" ("userId", "name", "type", "currency")
SELECT u."id", 'Основний рахунок', 'card'::"AccountType", u."baseCurrency"
FROM "User" u
WHERE NOT EXISTS (SELECT 1 FROM "Account" a WHERE a."userId" = u."id");
--> statement-breakpoint

ALTER TABLE "FinancialRecord" ADD COLUMN "accountId" integer REFERENCES "Account"("id") ON DELETE RESTRICT;
--> statement-breakpoint
UPDATE "FinancialRecord" r SET "accountId" = a."id"
FROM "Account" a
WHERE a."userId" = r."userId" AND a."currency" = r."currency" AND r."accountId" IS NULL;
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ALTER COLUMN "accountId" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ADD COLUMN "source" varchar(20) NOT NULL DEFAULT 'manual';
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ADD COLUMN "externalId" varchar(120);
--> statement-breakpoint
CREATE UNIQUE INDEX "FinancialRecord_user_external_uq" ON "FinancialRecord" ("userId", "externalId");
--> statement-breakpoint
CREATE INDEX "FinancialRecord_accountId_idx" ON "FinancialRecord" ("accountId");
--> statement-breakpoint

CREATE TABLE "Transfer" (
  "id" serial PRIMARY KEY,
  "userId" integer NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "fromAccountId" integer NOT NULL REFERENCES "Account"("id") ON DELETE RESTRICT,
  "toAccountId" integer NOT NULL REFERENCES "Account"("id") ON DELETE RESTRICT,
  "amount" numeric(14, 2) NOT NULL,
  "amountTo" numeric(14, 2) NOT NULL,
  "rate" numeric(18, 8) NOT NULL DEFAULT 1,
  "kind" "TransferKind" NOT NULL DEFAULT 'manual',
  "note" varchar(255),
  "occurredOn" date NOT NULL,
  "sourceRecordId" integer REFERENCES "FinancialRecord"("id") ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "Transfer_amount_positive" CHECK ("amount" > 0 AND "amountTo" > 0),
  CONSTRAINT "Transfer_distinct_accounts" CHECK ("fromAccountId" <> "toAccountId")
);
--> statement-breakpoint
CREATE INDEX "Transfer_user_date_idx" ON "Transfer" ("userId", "occurredOn");
--> statement-breakpoint

CREATE TABLE "RecurringRule" (
  "id" serial PRIMARY KEY,
  "userId" integer NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "accountId" integer NOT NULL REFERENCES "Account"("id") ON DELETE CASCADE,
  "categoryId" integer REFERENCES "Category"("id") ON DELETE SET NULL,
  "type" "RecordType" NOT NULL,
  "amount" numeric(14, 2) NOT NULL,
  "description" varchar(255) NOT NULL,
  "frequency" "RecurringFrequency" NOT NULL,
  "interval" integer NOT NULL DEFAULT 1,
  "startOn" date NOT NULL,
  "nextRunOn" date NOT NULL,
  "endsOn" date,
  "active" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "RecurringRule_amount_positive" CHECK ("amount" > 0),
  CONSTRAINT "RecurringRule_interval" CHECK ("interval" BETWEEN 1 AND 12)
);
--> statement-breakpoint
CREATE INDEX "RecurringRule_due_idx" ON "RecurringRule" ("active", "nextRunOn");
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ADD COLUMN "recurringRuleId" integer REFERENCES "RecurringRule"("id") ON DELETE SET NULL;
--> statement-breakpoint

CREATE TABLE "CategoryRule" (
  "id" serial PRIMARY KEY,
  "userId" integer NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "pattern" varchar(100) NOT NULL,
  "categoryId" integer NOT NULL REFERENCES "Category"("id") ON DELETE CASCADE,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "CategoryRule_userId_idx" ON "CategoryRule" ("userId");
--> statement-breakpoint

-- ціль можна прив'язати до скарбнички: тоді прогрес = баланс скарбнички
ALTER TABLE "Goal" ADD COLUMN "jarAccountId" integer REFERENCES "Account"("id") ON DELETE SET NULL;
