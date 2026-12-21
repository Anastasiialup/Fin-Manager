import { toast } from 'react-toastify';
import { ApiError } from './api-client';

export const notify = {
  success: (text: string) => toast.success(text),
  error: (err: unknown, fallback = 'Щось пішло не так') => toast.error(
    err instanceof ApiError || err instanceof Error ? err.message : fallback,
  ),
};
