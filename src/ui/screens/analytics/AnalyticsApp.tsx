import { useMemo } from 'react';
import { mockCatalog } from '../../data/mockCatalog';
import { buildHistory } from '../../data/mockHistory';
import { AnalyticsScreen } from './AnalyticsScreen';

export default function AnalyticsApp() {
  const benchmarks = useMemo(() => buildHistory(mockCatalog), []);

  return <AnalyticsScreen catalog={mockCatalog} benchmarks={benchmarks} />;
}
