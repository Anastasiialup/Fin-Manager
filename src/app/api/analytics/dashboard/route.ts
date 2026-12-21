import { getServices } from 'server/container';
import { authed } from 'server/http/authed';
import { todayISO } from 'shared/dates';

export const GET = authed(async ({ userId }) => getServices().analytics.dashboard(userId, todayISO()));
