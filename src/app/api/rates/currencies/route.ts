import { authed } from 'server/http/authed';
import { SUPPORTED_CURRENCIES } from 'shared/money';

export const GET = authed(async () => SUPPORTED_CURRENCIES);
