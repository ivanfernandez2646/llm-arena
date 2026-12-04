import { useMemo } from 'react';
import { mockCatalog } from '../../data/mockCatalog';
import { buildHistory } from '../../data/mockHistory';
import { HistoryScreen } from './HistoryScreen';

interface HistoryAppProps {
  benchmarkId?: string | null;
}

export default function HistoryApp({ benchmarkId = null }: HistoryAppProps) {
  const benchmarks = useMemo(() => buildHistory(mockCatalog), []);

  return <HistoryScreen benchmarks={benchmarks} selectedId={benchmarkId} />;
}
