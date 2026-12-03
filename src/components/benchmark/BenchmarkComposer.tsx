import { useState } from 'react';
import ModelPicker from './ModelPicker';
import { canSubmit, validateComposer, type ComposerFieldErrors } from './composerLogic';

interface BenchmarkResource {
  id: string;
  status: string;
}

export const BENCHMARK_STARTED_EVENT = 'arena:benchmark-started';

export default function BenchmarkComposer() {
  const [prompt, setPrompt] = useState('');
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ComposerFieldErrors>({});
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [started, setStarted] = useState<BenchmarkResource | null>(null);

  const modelId = selectedModelId ?? '';

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors = validateComposer(prompt, modelId);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    setSubmitting(true);
    setSummaryError(null);
    try {
      const response = await fetch('/api/benchmarks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt, modelIds: [modelId] }),
      });
      if (response.status === 202) {
        const benchmark = (await response.json()) as BenchmarkResource;
        setStarted(benchmark);
        window.dispatchEvent(
          new CustomEvent(BENCHMARK_STARTED_EVENT, {
            detail: { benchmarkId: benchmark.id, prompt },
          }),
        );
      } else {
        const body: { error?: { message?: string; fields?: Record<string, string> } } = await response
          .json()
          .catch(() => ({}));
        setFieldErrors(body.error?.fields ?? {});
        setSummaryError(body.error?.message ?? `Request failed with status ${response.status}`);
      }
    } catch {
      setSummaryError('Could not reach the server. Check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitDisabled = !canSubmit({ prompt, modelId, submitting });

  return (
    <section aria-labelledby="composer-heading">
      <h2 id="composer-heading">New benchmark</h2>
      <form onSubmit={(event) => void submit(event)} noValidate>
        {summaryError !== null && (
          <div role="alert">
            <p>{summaryError}</p>
            <button type="submit">Retry submission</button>
          </div>
        )}
        <div>
          <label htmlFor="composer-prompt">Prompt</label>
          <textarea
            id="composer-prompt"
            rows={5}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            aria-describedby={fieldErrors.prompt !== undefined ? 'composer-prompt-error' : undefined}
          />
          {fieldErrors.prompt !== undefined && (
            <p id="composer-prompt-error" role="alert" className="field-error">
              {fieldErrors.prompt}
            </p>
          )}
        </div>
        <div>
          {fieldErrors.modelId !== undefined && (
            <p role="alert" className="field-error">
              {fieldErrors.modelId}
            </p>
          )}
          <ModelPicker selectedModelId={selectedModelId} onSelect={setSelectedModelId} />
        </div>
        <button type="submit" disabled={submitDisabled}>
          {submitting ? 'Starting…' : 'Start benchmark'}
        </button>
      </form>
      {started !== null && (
        <div role="status" aria-live="polite">
          <p>
            Benchmark started: <code>{started.id}</code>. Its result appears below; use Refresh to
            update it.
          </p>
        </div>
      )}
    </section>
  );
}
