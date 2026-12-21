import 'server-only';
import { currentUserId } from '../../lib/auth';
import { createAuthedHandler } from './handler';

/** Обгортка маршрутів, прив'язана до сесії Auth.js. */
export const authed = createAuthedHandler(currentUserId);
