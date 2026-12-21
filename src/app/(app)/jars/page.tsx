import type { Metadata } from 'next';
import { JarsView } from 'features/jars/JarsView';

export const metadata: Metadata = { title: 'Скарбнички' };

export default function JarsPage() {
  return <JarsView />;
}
