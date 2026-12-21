'use client';

import { Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import type { CategoryDto } from '../types';
import { Button, IconButton } from 'components/ui/Button';
import { ConfirmDialog, Dialog } from 'components/ui/Dialog';
import { Field } from 'components/ui/Field';
import { CategoryTag } from 'components/ui/Money';
import { PageHeader, Panel, Skeleton } from 'components/ui/Panel';
import { api, ApiError, fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

const SWATCHES = ['#c2410c', '#db2777', '#7c3aed', '#2563eb', '#0891b2', '#2f7d5b', '#4d7c0f', '#ca8a04', '#78716c', '#1d4734'];

type Form = { name: string; type: 'income' | 'expense'; color: string; isSavings: boolean };

function CategoryDialog({
  open, category, defaultType, onClose, onSaved,
}: { open: boolean; category: CategoryDto | null; defaultType: 'income' | 'expense'; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>({ name: '', type: defaultType, color: SWATCHES[0], isSavings: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(category
      ? { name: category.name, type: category.type, color: category.color, isSavings: category.isSavings }
      : { name: '', type: defaultType, color: SWATCHES[Math.floor(Math.random() * SWATCHES.length)], isSavings: false });
  }, [open, category, defaultType]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    const body = { ...form, isSavings: form.type === 'expense' && form.isSavings };
    try {
      if (category) await api(`/api/categories/${category.id}`, { method: 'PATCH', body });
      else await api('/api/categories', { method: 'POST', body });
      notify.success(category ? 'Категорію оновлено' : 'Категорію створено');
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) setErrors(Object.keys(err.fieldErrors).length ? err.fieldErrors : { name: err.message });
      else notify.error(err);
    } finally {
      setSaving(false);
    }
  }

  const locked = Boolean(category && category.recordsCount > 0);

  return (
    <Dialog
      open={ open }
      onClose={ onClose }
      title={ category ? 'Редагувати категорію' : 'Нова категорія' }
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button type="submit" form="cat-form" loading={ saving }>Зберегти</Button>
          </>
        )
      }
    >
      <form id="cat-form" onSubmit={ submit } className="flex flex-col gap-4 pb-4">
        <Field label="Назва" error={ errors.name }>
          <input className="control" value={ form.name } onChange={ (e) => setForm({ ...form, name: e.target.value }) } maxLength={ 60 } required autoFocus />
        </Field>
        <Field label="Тип" hint={ locked ? 'Тип не можна змінити: у категорії вже є операції' : undefined }>
          <select className="control" value={ form.type } disabled={ locked } onChange={ (e) => setForm({ ...form, type: e.target.value as Form['type'] }) }>
            <option value="expense">Витрати</option>
            <option value="income">Доходи</option>
          </select>
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">Колір</legend>
          <div className="flex flex-wrap items-center gap-2">
            {
              SWATCHES.map((c) => (
                <button
                  key={ c }
                  type="button"
                  aria-label={ `Колір ${c}` }
                  aria-pressed={ form.color === c }
                  onClick={ () => setForm({ ...form, color: c }) }
                  className={ cn('h-7 w-7 rounded-full ring-offset-2 transition', form.color === c && 'ring-2 ring-ink') }
                  style={ { background: c } }
                />
              ))
            }
            <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border border-dashed border-faint" title="Свій колір">
              <span className="sr-only">Свій колір</span>
              <input type="color" value={ form.color } onChange={ (e) => setForm({ ...form, color: e.target.value }) } className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            </label>
          </div>
          { errors.color && <p className="mt-1 text-[13px] text-expense">{ errors.color }</p> }
        </fieldset>
        {
          form.type === 'expense' && (
            <label className="flex items-start gap-3 rounded-lg bg-sunken p-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest" checked={ form.isSavings } onChange={ (e) => setForm({ ...form, isSavings: e.target.checked }) } />
              <span>
                <span className="font-medium">Це заощадження</span>
                <span className="block text-[13px] text-muted">Гроші, відкладені сюди, рахуються в сумі «Відкладено» на огляді.</span>
              </span>
            </label>
          )
        }
      </form>
    </Dialog>
  );
}

function CategoryTable({
  title, items, onEdit, onDelete, onAdd,
}: { title: string; items: CategoryDto[]; onEdit: (c: CategoryDto) => void; onDelete: (c: CategoryDto) => void; onAdd: () => void }) {
  return (
    <Panel title={ title } description={ `${items.length} категорій` } actions={ <Button size="sm" variant="secondary" icon={ <Plus size={ 14 } /> } onClick={ onAdd }>Додати</Button> } flush>
      <table className="data-table text-[14px]">
        <thead>
          <tr>
            <th>Назва</th>
            <th className="text-right">Операцій</th>
            <th className="w-20"><span className="sr-only">Дії</span></th>
          </tr>
        </thead>
        <tbody>
          {
            items.map((c) => (
              <tr key={ c.id }>
                <td>
                  <span className="flex items-center gap-2">
                    <CategoryTag name={ c.name } color={ c.color } />
                    {
                      c.isSavings && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2 py-0.5 text-[12px] text-forest">
                          <PiggyBank size={ 12 } aria-hidden /> заощадження
                        </span>
                      )
                    }
                  </span>
                </td>
                <td className="num text-right text-muted">{ c.recordsCount }</td>
                <td>
                  <div className="row-actions flex justify-end gap-0.5">
                    <IconButton label={ `Редагувати ${c.name}` } onClick={ () => onEdit(c) }><Pencil size={ 15 } /></IconButton>
                    <IconButton label={ `Видалити ${c.name}` } className="hover:text-expense" onClick={ () => onDelete(c) }><Trash2 size={ 15 } /></IconButton>
                  </div>
                </td>
              </tr>
            ))
          }
        </tbody>
      </table>
      { items.length === 0 && <p className="px-5 py-6 text-sm text-muted">Категорій цього типу ще немає.</p> }
    </Panel>
  );
}

export function CategoriesView() {
  const { data, mutate, isLoading } = useSWR<CategoryDto[]>('/api/categories', fetcher);
  const [dialog, setDialog] = useState<{ open: boolean; category: CategoryDto | null; type: 'income' | 'expense' }>({ open: false, category: null, type: 'expense' });
  const [deleting, setDeleting] = useState<CategoryDto | null>(null);

  async function remove() {
    if (!deleting) return;
    try {
      await api(`/api/categories/${deleting.id}`, { method: 'DELETE' });
      notify.success('Категорію видалено');
      setDeleting(null);
      mutate();
    } catch (err) {
      notify.error(err);
    }
  }

  const edit = (category: CategoryDto) => setDialog({ open: true, category, type: category.type });

  return (
    <>
      <PageHeader title="Категорії" description="Як групуються ваші доходи й витрати в аналітиці та бюджетах." />
      { isLoading && <Skeleton className="h-64" /> }
      {
        data && (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <CategoryTable title="Витрати" items={ data.filter((c) => c.type === 'expense') } onEdit={ edit } onDelete={ setDeleting } onAdd={ () => setDialog({ open: true, category: null, type: 'expense' }) } />
            <CategoryTable title="Доходи" items={ data.filter((c) => c.type === 'income') } onEdit={ edit } onDelete={ setDeleting } onAdd={ () => setDialog({ open: true, category: null, type: 'income' }) } />
          </div>
        )
      }
      <CategoryDialog
        open={ dialog.open }
        category={ dialog.category }
        defaultType={ dialog.type }
        onClose={ () => setDialog({ ...dialog, open: false }) }
        onSaved={ () => mutate() }
      />
      <ConfirmDialog
        open={ Boolean(deleting) }
        title="Видалити категорію?"
        message={
          deleting && (deleting.recordsCount
            ? `${deleting.recordsCount} операцій залишаться, але без категорії. Бюджет для «${deleting.name}», якщо він є, буде видалено.`
            : `Категорію «${deleting.name}» буде видалено.`)
        }
        confirmLabel="Видалити"
        onConfirm={ remove }
        onClose={ () => setDeleting(null) }
      />
    </>
  );
}
