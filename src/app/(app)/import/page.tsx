import type { Metadata } from 'next';
import { ImportView } from 'features/import/ImportView';

export const metadata: Metadata = { title: 'Імпорт виписок' };

export default function ImportPage() {
  return <ImportView />;
}
