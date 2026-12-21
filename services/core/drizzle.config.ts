import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// Використовується для `npm run db:studio` (перегляд даних). Міграції запускає `npm run db:migrate`.
config({ path: ['.env', '../../.env.local', '../../.env'] });

export default defineConfig({
  schema: './database/schema.ts',
  out: './database/drizzle-kit',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL! },
});
