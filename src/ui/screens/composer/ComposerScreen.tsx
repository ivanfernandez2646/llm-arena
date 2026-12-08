import { useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { ConnectionLostNotice } from '../../components/ConnectionLostNotice';
import { EmptyState } from '../../components/EmptyState';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { benchmarkStatusVisuals } from '../../components/statusVisuals';
import { formatUtcDateTime } from '../../domain/dates';
import type { Benchmark, Catalog, RunRequest } from '../../domain/types';
import { ComparisonSummary } from './ComparisonSummary';
import { MAX_PROMPT_LENGTH, validateComposer } from './composerValidation';
import { ModelPicker } from './ModelPicker';
import { ResultCard } from './ResultCard';

interface ComposerScreenProps {
  catalog: Catalog;
  benchmark: Benchmark | null;
  connection?: 'live' | 'lost' | null;
  isRunning: boolean;
  runError: string | null;
  onStart: (request: RunRequest) => void | Promise<void>;
  onReconnect?: () => void;
}

export function ComposerScreen({
  catalog,
  benchmark,
  connection,
  isRunning,
  runError,
  onStart,
  onReconnect,
}: ComposerScreenProps) {
  const [prompt, setPrompt] = useState('');
  const [selectedModelIds, setSelectedModelIds] = useState<string[]>([]);
  const [simulateFailures, setSimulateFailures] = useState(false);
  const [isPromptTouched, setIsPromptTouched] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const pickableModels = catalog.models.filter(
    model => model.active && catalog.providers.some(provider => provider.id === model.providerId && provider.active),
  );
  const modelIds = selectedModelIds.filter(id => pickableModels.some(model => model.id === id));
  const validation = validateComposer(prompt, modelIds.length);
  const isValid = validation.promptError === null && validation.modelError === null;
  const canSubmit = isValid && !isSubmitting && !isRunning;
  const visiblePromptError = hasSubmitted || isPromptTouched ? validation.promptError : null;
  const visibleModelError = hasSubmitted ? validation.modelError : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHasSubmitted(true);
    if (!canSubmit) return;

    const request: RunRequest = { prompt: prompt.trim(), modelIds, simulateFailures };
    setIsSubmitting(true);
    void Promise.resolve(onStart(request)).finally(() => setIsSubmitting(false));
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Benchmark composer"
        description="Send one prompt to every selected model at once, then compare cost, speed, token usage and reliability."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start">
        <form
          noValidate
          onSubmit={handleSubmit}
          className="space-y-6 rounded-xl border border-line bg-surface/80 p-5 shadow-sm shadow-black/10 backdrop-blur-sm lg:sticky lg:top-20"
        >
          <div className="space-y-2">
            <label htmlFor="composer-prompt" className="block text-sm font-medium">
              Prompt
            </label>
            <textarea
              id="composer-prompt"
              rows={6}
              value={prompt}
              onChange={event => setPrompt(event.target.value)}
              onBlur={() => setIsPromptTouched(true)}
              aria-invalid={visiblePromptError ? true : undefined}
              aria-describedby="composer-prompt-hint"
              placeholder="Ask something every model should answer…"
              className="w-full resize-y rounded-lg border border-line bg-canvas px-3 py-2 text-sm leading-relaxed text-ink placeholder:text-ink-muted/70 aria-invalid:border-danger focus-visible:outline-2 focus-visible:outline-accent"
            />
            <div className="flex justify-between gap-2 text-xs">
              <p id="composer-prompt-hint" className={visiblePromptError ? 'text-danger' : 'text-ink-muted'}>
                {visiblePromptError ?? 'Required. Sent unchanged to each selected model.'}
              </p>
              <span className="shrink-0 font-mono text-ink-muted tabular-nums">
                {prompt.length}/{MAX_PROMPT_LENGTH}
              </span>
            </div>
          </div>

          <ModelPicker
            providers={catalog.providers}
            models={pickableModels}
            selectedIds={modelIds}
            onChange={setSelectedModelIds}
            errorMessage={visibleModelError}
          />

          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={simulateFailures}
              onChange={event => setSimulateFailures(event.target.checked)}
              className="mt-0.5 size-4 accent-accent"
            />
            <span>
              <span className="font-medium">Demo: simulate failures</span>
              <span className="block text-xs text-ink-muted">
                One rate-limit error, one timeout and a dropped live stream.
              </span>
            </span>
          </label>

          {isRunning && (
            <p role="status" className="text-sm text-warning">
              A comparison is still running. Start another once it finishes.
            </p>
          )}

          <Button type="submit" variant="primary" disabled={!canSubmit} className="w-full">
            {isSubmitting ? 'Starting comparison…' : 'Run comparison'}
          </Button>
        </form>

        <section aria-labelledby="live-results-heading" className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h2 id="live-results-heading" className="text-lg font-semibold tracking-tight">
                Live comparison
              </h2>
              {benchmark && (
                <p className="truncate font-mono text-xs text-ink-muted">
                  <a
                    href={`/history/${benchmark.id}`}
                    className="hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {benchmark.id}
                  </a>{' '}
                  · {formatUtcDateTime(benchmark.createdAt)}
                </p>
              )}
            </div>
            {benchmark && <StatusBadge visual={benchmarkStatusVisuals[benchmark.status]} />}
          </div>

          {runError && (
            <p role="alert" className="text-sm text-danger">
              {runError}
            </p>
          )}

          {connection === 'lost' && onReconnect && <ConnectionLostNotice onReconnect={onReconnect} />}

          {benchmark ? (
            <>
              {benchmark.status !== 'running' && <ComparisonSummary benchmark={benchmark} />}
              <div className="grid gap-3 md:grid-cols-2">
                {benchmark.results.map(result => (
                  <ResultCard key={result.id} result={result} />
                ))}
              </div>
            </>
          ) : (
            <EmptyState
              icon="queued"
              title="No comparison yet"
              description="Write a prompt, select at least one model and run the comparison. Each model reports its own progress here."
            />
          )}
        </section>
      </div>
    </div>
  );
}
