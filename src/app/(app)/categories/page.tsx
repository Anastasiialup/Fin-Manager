import type { Metadata } from 'next';
import { CategoriesView } from 'features/categories/CategoriesView';

export const metadata: Metadata = { title: 'Категорії' };

export default function CategoriesPage() {
  return <CategoriesView />;
}
