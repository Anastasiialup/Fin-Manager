-- =====================================================================
-- Міграція 0000: базова схема v1 (стан до реінжинірингу).
-- Для наявної БД нічого не робить. Для порожньої БД створює схему v1,
-- щоб далі пройти той самий шлях оновлення, що й робоча база.
-- Згенеровано з legacy database/schema.ts (drizzle-kit generate).
-- =====================================================================
DO $$
BEGIN
  IF to_regclass('public."User"') IS NULL THEN
    CREATE TYPE "GoalStatus" AS ENUM ('not_completed', 'achieved');
    CREATE TYPE "RecordType" AS ENUM ('income', 'expense');

    CREATE TABLE "User" (
      "id" serial PRIMARY KEY NOT NULL,
      "username" varchar(255) NOT NULL,
      "email" varchar(255) NOT NULL,
      "password" varchar(255),
      "profileImage" varchar(500),
      "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT "User_username_unique" UNIQUE ("username"),
      CONSTRAINT "User_email_unique" UNIQUE ("email")
    );

    CREATE TABLE "Category" (
      "id" serial PRIMARY KEY NOT NULL,
      "name" varchar(255) NOT NULL,
      "type" "RecordType" NOT NULL,
      "color" varchar(50) NOT NULL,
      "userId" integer NOT NULL REFERENCES "User"("id"),
      "createdAt" timestamp with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE "FinancialRecord" (
      "id" serial PRIMARY KEY NOT NULL,
      "userId" integer NOT NULL REFERENCES "User"("id"),
      "amount" numeric(10, 2) NOT NULL,
      "currency" varchar(10) NOT NULL,
      "description" text,
      "type" "RecordType" NOT NULL,
      "categoryId" integer REFERENCES "Category"("id"),
      "attachment" varchar(500),
      "month" varchar(20) NOT NULL,
      "year" integer NOT NULL
    );

    CREATE TABLE "Goal" (
      "id" serial PRIMARY KEY NOT NULL,
      "name" varchar(255) NOT NULL,
      "description" text,
      "price" numeric(10, 2) NOT NULL,
      "currency" varchar(10) NOT NULL,
      "status" "GoalStatus" NOT NULL,
      "photo" varchar(500),
      "userId" integer NOT NULL REFERENCES "User"("id")
    );
  END IF;
END $$;
