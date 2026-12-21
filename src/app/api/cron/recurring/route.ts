import { NextResponse } from 'next/server';
import { getServices } from 'server/container';

/*
 * Щоденне створення регулярних платежів для всіх користувачів.
 * Викликається планувальником Vercel Cron (vercel.json) із заголовком
 * Authorization: Bearer <CRON_SECRET>. Додатково платежі створюються при відкритті застосунку.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: { code: 'UNAUTHORIZED', message: 'Невірний ключ' } }, { status: 401 });
  }
  const created = await getServices().recurring.materializeDue();
  return NextResponse.json({ created });
}
