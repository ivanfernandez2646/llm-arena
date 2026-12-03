import { useCallback, useEffect, useState } from 'react';
import {
  formatCost,
  formatProviderCost,
  formatThroughput,
  formatTokens,
  formatTotalTime,
  formatTtft,
  totalTimeLabel,
} from './formatMetrics';
import { formatErrorCategory, formatErrorMessage } from './formatError';
import { isTerminalStatus, statusLabel, statusSymbol } from './resultView';
import { BENCHMARK_STARTED_EVENT } from './BenchmarkComposer';

interface BenchmarkResultResource {
  id: string;
  modelId: string | null;
  providerName: string;
  modelDisplayName: string;
  externalModelId: string;
  status: string;
  responseText: string | null;
  error: {
    category: string | null;
    message: string | null;
    httpStatus: number | null;
    requestId: string | null;
  } | null;
  ttftMs: number | null;
  totalMs: number | null;
  generationTps: string | null;
  usage: { inputTokens: number | null; outputTokens: number | null; source: string };
  estimatedCost: { amount: string | null; state: 'calculated' | 'unavailable'; reason: string | null };
  providerReportedCost: { amount: string; unit: 'usd' | 'credits' } | null;
  startedAt: string | null;
  finishedAt: string | null;
  revision: number;
}

interface BenchmarkResource {
  id: string;
  prompt: string;
  status: string;
  results: BenchmarkResultResource[];
}

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

export default function BenchmarkResultsPanel() {
  const [benchmarkId, setBenchmarkId] = useState<string | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkResource | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('idle');

  const fetchBenchmark = useCallback(async (id: string) => {
    setLoadState('loading');
    try {
      const response = await fetch(`/api/benchmarks/${id}`);
      if (!response.ok) {
        throw new Error('Request failed');
      }
      setBenchmark((await response.json()) as BenchmarkResource);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    const onStarted = (event: Event) => {
      const detail = (event as CustomEvent<{ benchmarkId?: string }>).detail;
      if (typeof detail?.benchmarkId === 'string' && detail.benchmarkId.length > 0) {
        setBenchmarkId(detail.benchmarkId);
        void fetchBenchmark(detail.benchmarkId);
      }
    };
    window.addEventListener(BENCHMARK_STARTED_EVENT, onStarted);
    return () => window.removeEventListener(BENCHMARK_STARTED_EVENT, onStarted);
  }, [fetchBenchmark]);

  if (benchmarkId === null || loadState === 'idle') {
    return (
      <section aria-labelledby="results-heading">
        <h2 id="results-heading">Results</h2>
        <p>Start a benchmark above to see its result here.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="results-heading">
      <h2 id="results-heading">Results</h2>
      {loadState === 'loading' && <p aria-live="polite">Loading results…</p>}
      {loadState === 'error' && (
        <div role="alert">
          <p>Could not load the benchmark result.</p>
          <button type="button" onClick={() => void fetchBenchmark(benchmarkId)}>
            Retry
          </button>
        </div>
      )}
      {loadState === 'ready' && benchmark !== null && (
        <>
          <div className="panel-header">
            <p>
              Benchmark <code>{benchmark.id}</code>
            </p>
            <button type="button" onClick={() => void fetchBenchmark(benchmark.id)}>
              Refresh
            </button>
          </div>
          <p className="panel-prompt">“{benchmark.prompt}”</p>
          {benchmark.results.map((result) => (
            <ResultCard key={result.id} result={result} />
          ))}
        </>
      )}
    </section>
  );
}

function ResultCard({ result }: { result: BenchmarkResultResource }) {
  const terminal = isTerminalStatus(result.status);
  const partialText = !terminal || result.status !== 'succeeded';
  return (
    <article className="result-card">
      <header>
        <h3>
          {result.providerName} · {result.modelDisplayName}{' '}
          <span className="picker-external">({result.externalModelId})</span>
        </h3>
        <p role="status" aria-live="polite">
          {statusSymbol(result.status)} {statusLabel(result.status)}
        </p>
      </header>

      {result.responseText !== null && (
        <div>
          <h4>{partialText ? 'Partial response' : 'Response'}</h4>
          <p className="response-text">{result.responseText}</p>
        </div>
      )}

      <dl className="metrics-grid">
        <div>
          <dt>Time to first token</dt>
          <dd>{formatTtft(result.ttftMs)}</dd>
        </div>
        <div>
          <dt>{totalTimeLabel(result.status === 'succeeded')}</dt>
          <dd>{formatTotalTime(result.totalMs, result.status === 'succeeded')}</dd>
        </div>
        <div>
          <dt>Generation tokens/s</dt>
          <dd>{formatThroughput(result.generationTps)}</dd>
        </div>
        <div>
          <dt>Input tokens</dt>
          <dd>{formatTokens(result.usage.inputTokens)}</dd>
        </div>
        <div>
          <dt>Output tokens</dt>
          <dd>{formatTokens(result.usage.outputTokens)}</dd>
        </div>
        <div>
          <dt>Estimated cost</dt>
          <dd>
            {formatCost(result.estimatedCost.amount, result.estimatedCost.state, result.estimatedCost.reason)}
          </dd>
        </div>
        <div>
          <dt>Provider-reported cost</dt>
          <dd>{formatProviderCost(result.providerReportedCost?.amount ?? null, result.providerReportedCost?.unit ?? null)}</dd>
        </div>
      </dl>

      {result.usage.source === 'none' && isTerminalStatus(result.status) && (
        <p className="usage-note">The provider did not report token usage.</p>
      )}

      {result.error !== null && (
        <div role="alert" className="result-error">
          <h4>{formatErrorCategory(result.error.category)} error</h4>
          <p>{formatErrorMessage(result.error.category, result.error.message)}</p>
          {result.error.httpStatus !== null && <p>Provider HTTP status: {result.error.httpStatus}</p>}
        </div>
      )}

      <footer className="result-meta">
        Result revision {result.revision} ·{' '}
        {result.finishedAt === null ? 'not finished yet' : `finished ${result.finishedAt}`}
      </footer>
    </article>
  );
}
