import type { Minor } from '../../../shared/money';

/** Скільки докласти до скарбнички, щоб витрата округлилась до кроку (10, 50, 100 ₴). */
export function roundUpDiff(amount: Minor, stepUnits: number): Minor {
  const step = stepUnits * 100;
  if (amount <= 0 || step <= 0) return 0;
  const remainder = amount % step;
  return remainder === 0 ? 0 : step - remainder;
}

/** Скарбничка заблокована, якщо замок увімкнено і дата розблокування ще не настала. */
export function isLockedNow(account: { isLocked: boolean; lockedUntil: string | null }, today: string): boolean {
  if (!account.isLocked) return false;
  return !account.lockedUntil || account.lockedUntil > today;
}
