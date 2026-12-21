-- =====================================================================
-- Міграція 0003: завершення переходу на схему v2.
-- Запускається після 0002 (перерахунок сум у базову валюту), коли
-- кожен запис уже має occurredOn і amountBase.
-- =====================================================================

ALTER TABLE "FinancialRecord" ALTER COLUMN "occurredOn" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "FinancialRecord" ALTER COLUMN "amountBase" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "FinancialRecord" DROP COLUMN IF EXISTS "month";
--> statement-breakpoint
ALTER TABLE "FinancialRecord" DROP COLUMN IF EXISTS "year";
