'use client';

import { Camera } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import type { ProfileDto } from '../types';
import { Avatar } from 'components/layout/Sidebar';
import { Button } from 'components/ui/Button';
import { Dialog } from 'components/ui/Dialog';
import { Field } from 'components/ui/Field';
import { PageHeader, Panel, Skeleton } from 'components/ui/Panel';
import { api, ApiError, fetcher, uploadImage } from 'lib/api-client';
import { notify } from 'lib/toast';
import { formatDate } from 'shared/dates';
import { SUPPORTED_CURRENCIES } from 'shared/money';

export function ProfileView() {
  const router = useRouter();
  const { data: profile, mutate } = useSWR<ProfileDto>('/api/profile', fetcher);
  const [username, setUsername] = useState('');
  const [baseCurrency, setBaseCurrency] = useState('UAH');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '' });
  const [pwdErrors, setPwdErrors] = useState<Record<string, string>>({});
  const [pwdSaving, setPwdSaving] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setBaseCurrency(profile.baseCurrency);
    }
  }, [profile]);

  if (!profile) return <><PageHeader title="Профіль" /><Skeleton className="h-80" /></>;

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      await mutate(await api<ProfileDto>('/api/profile', { method: 'PATCH', body: { username, baseCurrency } }), false);
      notify.success('Профіль збережено');
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setErrors(Object.keys(err.fieldErrors).length ? err.fieldErrors : { username: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function changeAvatar(file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImage(file, 'avatar');
      await mutate(await api<ProfileDto>('/api/profile', { method: 'PATCH', body: { profileImage: url } }), false);
      notify.success('Фото оновлено');
      router.refresh();
    } catch (err) {
      notify.error(err);
    } finally {
      setUploading(false);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPwdSaving(true);
    setPwdErrors({});
    try {
      await api('/api/profile/password', { method: 'POST', body: pwd });
      setPwd({ currentPassword: '', newPassword: '' });
      notify.success('Пароль змінено');
      mutate();
    } catch (err) {
      if (err instanceof ApiError) {
        setPwdErrors(Object.keys(err.fieldErrors).length ? err.fieldErrors : { currentPassword: err.message });
      }
    } finally {
      setPwdSaving(false);
    }
  }

  async function deleteAccount() {
    try {
      await api('/api/profile', { method: 'DELETE', body: { confirm: 'DELETE' } });
      await signOut({ redirectTo: '/' });
    } catch (err) {
      notify.error(err);
    }
  }

  const currencyChanged = baseCurrency !== profile.baseCurrency;

  return (
    <>
      <PageHeader title="Профіль" description={ `З нами з ${formatDate(profile.createdAt.slice(0, 10))}` } />
      <div className="grid max-w-3xl gap-5">
        <Panel title="Особисті дані">
          <form onSubmit={ saveProfile } className="flex flex-col gap-5">
            <div className="flex items-center gap-4">
              <Avatar name={ profile.username } src={ profile.profileImage } size={ 64 } />
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-line px-3 text-[13px] font-medium hover:bg-sunken">
                <Camera size={ 15 } aria-hidden />
                { uploading ? 'Завантаження…' : 'Змінити фото' }
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={ (e) => changeAvatar(e.target.files?.[0]) } />
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Імʼя користувача" error={ errors.username }>
                <input className="control" value={ username } onChange={ (e) => setUsername(e.target.value) } />
              </Field>
              <Field label="Email" hint="Email змінити не можна">
                <input className="control bg-sunken text-muted" value={ profile.email } readOnly />
              </Field>
            </div>
            <Field
              label="Базова валюта"
              hint={
                currencyChanged
                  ? 'Усі суми в аналітиці буде перераховано за сьогоднішнім курсом.'
                  : 'У ній рахуються підсумки, бюджети й аналітика.'
              }
              error={ errors.baseCurrency }
            >
              <select className="control sm:w-48" value={ baseCurrency } onChange={ (e) => setBaseCurrency(e.target.value) }>
                { SUPPORTED_CURRENCIES.map((c) => <option key={ c }>{ c }</option>) }
              </select>
            </Field>
            <div><Button type="submit" loading={ saving }>Зберегти зміни</Button></div>
          </form>
        </Panel>

        <Panel title={ profile.hasPassword ? 'Змінити пароль' : 'Встановити пароль' } description={ profile.hasPassword ? undefined : 'Ви входите через Google або GitHub. Пароль дозволить входити ще й за email.' }>
          <form onSubmit={ changePassword } className="grid gap-4 sm:grid-cols-2">
            {
              profile.hasPassword && (
                <Field label="Поточний пароль" error={ pwdErrors.currentPassword }>
                  <input type="password" autoComplete="current-password" className="control" value={ pwd.currentPassword } onChange={ (e) => setPwd({ ...pwd, currentPassword: e.target.value }) } />
                </Field>
              )
            }
            <Field label="Новий пароль" hint="Щонайменше 8 символів, літера й цифра" error={ pwdErrors.newPassword }>
              <input type="password" autoComplete="new-password" className="control" value={ pwd.newPassword } onChange={ (e) => setPwd({ ...pwd, newPassword: e.target.value }) } />
            </Field>
            <div className="sm:col-span-2"><Button type="submit" variant="secondary" loading={ pwdSaving }>Оновити пароль</Button></div>
          </form>
        </Panel>

        <Panel title="Видалення акаунта" description="Усі операції, категорії, бюджети й цілі буде видалено без можливості відновлення.">
          <Button variant="secondary" className="text-expense" onClick={ () => setDeleteOpen(true) }>Видалити акаунт</Button>
        </Panel>
      </div>

      <Dialog
        open={ deleteOpen }
        onClose={ () => { setDeleteOpen(false); setConfirmText(''); } }
        title="Видалити акаунт назавжди?"
        footer={
          (
            <>
              <Button variant="secondary" onClick={ () => setDeleteOpen(false) }>Скасувати</Button>
              <Button variant="danger" disabled={ confirmText !== profile.username } onClick={ deleteAccount }>Видалити акаунт</Button>
            </>
          )
        }
      >
        <div className="flex flex-col gap-3 pb-4 text-sm">
          <p className="text-muted">Щоб підтвердити, введіть своє імʼя користувача: <strong className="text-ink">{ profile.username }</strong></p>
          <input className="control" value={ confirmText } onChange={ (e) => setConfirmText(e.target.value) } aria-label="Імʼя користувача для підтвердження" />
        </div>
      </Dialog>
    </>
  );
}
