'use client';

import { formatDate } from '@fin/shared/dates';
import { SUPPORTED_CURRENCIES } from '@fin/shared/money';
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
      <PageHeader title="Профіль" description="Особисті дані, вхід і безпека акаунта." />
      <div className="grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        { /* картка власника: ліва колонка, на широкому екрані «прилипає» під час прокрутки */ }
        <aside className="rise rounded-[var(--radius-panel)] border border-line bg-surface lg:sticky lg:top-8">
          <div className="relative overflow-hidden rounded-t-[var(--radius-panel)] bg-forest px-5 pt-6 pb-12">
            <div aria-hidden className="absolute -top-10 -right-10 h-36 w-36 rounded-full bg-white/6" />
            <div aria-hidden className="absolute top-10 -left-8 h-20 w-20 rounded-full bg-white/5" />
            <p className="relative text-[12px] text-white/60">З нами з { formatDate(profile.memberSince) }</p>
          </div>
          <div className="-mt-10 flex flex-col items-center px-5 pb-5 text-center">
            <label className="group relative cursor-pointer rounded-full ring-4 ring-surface" title="Змінити фото">
              <Avatar name={ profile.username } src={ profile.profileImage } size={ 84 } />
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-ink/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                <Camera size={ 20 } aria-hidden />
              </span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Змінити фото" onChange={ (e) => changeAvatar(e.target.files?.[0]) } />
            </label>
            <p className="mt-3 font-display text-[17px] font-medium break-all">{ profile.username }</p>
            <p className="text-[13px] break-all text-muted">{ profile.email }</p>
            <p className="mt-2 text-[12px] text-faint">{ uploading ? 'Завантаження фото…' : 'Натисніть на фото, щоб змінити його' }</p>

            <dl className="mt-5 grid w-full grid-cols-3 divide-x divide-line rounded-lg border border-line">
              {
                [
                  ['Операцій', profile.stats.records],
                  ['Рахунків', profile.stats.accounts],
                  ['Цілей', profile.stats.goals],
                ].map(([label, value]) => (
                  <div key={ label } className="px-2 py-2.5">
                    <dt className="text-[11px] text-muted">{ label }</dt>
                    <dd className="font-display text-[15px] font-medium tabular-nums">{ value }</dd>
                  </div>
                ))
              }
            </dl>

            <div className="mt-4 flex w-full items-center justify-between rounded-lg bg-sunken px-3 py-2 text-[12.5px]">
              <span className="text-muted">Вхід</span>
              <span className="font-medium">{ profile.hasPassword ? 'Email і пароль' : 'Через Google' }</span>
            </div>
          </div>
        </aside>

        <div className="grid min-w-0 gap-5">
          <Panel title="Особисті дані">
            <form onSubmit={ saveProfile } className="flex flex-col gap-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Імʼя користувача" error={ errors.username }>
                  <input className="control" value={ username } onChange={ (e) => setUsername(e.target.value) } />
                </Field>
                <Field label="Email" hint="Email змінити не можна">
                  <input className="control bg-sunken text-muted" value={ profile.email } readOnly />
                </Field>
                <Field
                  label="Базова валюта"
                  hint={
                    currencyChanged
                      ? 'Усі суми в аналітиці буде перераховано за сьогоднішнім курсом.'
                      : 'У ній рахуються підсумки, бюджети й аналітика.'
                  }
                  error={ errors.baseCurrency }
                >
                  <select className="control" value={ baseCurrency } onChange={ (e) => setBaseCurrency(e.target.value) }>
                    { SUPPORTED_CURRENCIES.map((c) => <option key={ c }>{ c }</option>) }
                  </select>
                </Field>
              </div>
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

          <Panel title="Видалення акаунта" description="Усі операції, рахунки, скарбнички, бюджети й цілі буде видалено без можливості відновлення.">
            <Button variant="secondary" className="text-expense" onClick={ () => setDeleteOpen(true) }>Видалити акаунт</Button>
          </Panel>
        </div>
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
