import { NextResponse, type NextRequest } from 'next/server';
import { currentUserId } from 'lib/auth';
import { callService, serviceFor, ServiceError } from 'lib/services';

/*
 * API-шлюз (API Gateway / Backend for Frontend).
 *
 * Браузер, як і раніше, звертається до /api/... на тому самому домені — фронтенд не знає,
 * скільки сервісів за ним стоїть. Шлюз:
 *  1) перевіряє сесію Auth.js (без неї — 401 ще до звернення до сервісів);
 *  2) обирає сервіс за першим сегментом шляху (курси валют — сервіс інтеграцій, решта — основний сервіс);
 *  3) підписує короткий токен з id користувача і передає запит далі разом з тілом;
 *  4) повертає відповідь сервісу без змін (статус, JSON або файл).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FORWARD_REQUEST_HEADERS = ['content-type', 'accept'];
const FORWARD_RESPONSE_HEADERS = ['content-type', 'content-disposition', 'cache-control'];

type Context = { params: Promise<{ path: string[] }> };

const errorResponse = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

async function proxy(req: NextRequest, { params }: Context) {
  const userId = await currentUserId();
  if (!userId) return errorResponse(401, 'UNAUTHORIZED', 'Потрібна авторизація');

  const { path } = await params;
  // службові маршрути сервісів (вхід, реєстрація) ззовні недоступні
  if (path[0] === 'internal') return errorResponse(404, 'NOT_FOUND', 'Маршрут не знайдено');

  const service = serviceFor(path);
  const target = `/${path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`;

  const headers: Record<string, string> = {};
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }
  const hasBody = !['GET', 'HEAD'].includes(req.method);

  try {
    const res = await callService(service, target, {
      userId,
      method: req.method,
      headers,
      body: hasBody ? await req.arrayBuffer() : undefined,
    });
    const out = new Headers();
    for (const name of FORWARD_RESPONSE_HEADERS) {
      const value = res.headers.get(name);
      if (value) out.set(name, value);
    }
    if (res.status === 204) return new NextResponse(null, { status: 204, headers: out });
    return new NextResponse(res.body, { status: res.status, headers: out });
  } catch (err) {
    if (err instanceof ServiceError) return errorResponse(err.status, err.code, err.message);
    throw err;
  }
}

export {
  proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT, proxy as DELETE,
};
