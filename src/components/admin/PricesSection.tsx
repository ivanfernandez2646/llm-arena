import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { formatInstant, formatUsdRate } from './formatPrice';
import { modelsWithoutApplicablePrice } from './priceCoverage';

interface ModelResource {
  id: string;
  displayName: string;
  active: boolean;
}

interface PriceVersionResource {
  id: string;
  modelId: string;
  inputUsdPerMillion: string;
  outputUsdPerMillion: string;
  effectiveFrom: string;
  sourceUrl: string | null;
  note: string | null;
  createdAt: string;
}

interface FormState {
  modelId: string;
  inputUsdPerMillion: string;
  outputUsdPerMillion: string;
  effectiveFrom: string;
  sourceUrl: string;
  note: string;
}

function utcMinuteNow(): string {
  return new Date().toISOString().slice(0, 16);
}

const emptyForm: FormState = {
  modelId: '',
  inputUsdPerMillion: '',
  outputUsdPerMillion: '',
  effectiveFrom: utcMinuteNow(),
  sourceUrl: '',
  note: '',
};

type LoadState = 'loading' | 'ready' | 'error';

export default function PricesSection() {
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [models, setModels] = useState<ModelResource[]>([]);
  const [versionsByModel, setVersionsByModel] = useState<Map<string, PriceVersionResource[]>>(
    () => new Map(),
  );
  const [modelFilter, setModelFilter] = useState<string>('all');
  const [form, setForm] = useState<FormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadState('loading');
    try {
      const [modelsResponse, providersResponse] = await Promise.all([
        fetch('/api/admin/models?includeInactive=true'),
        fetch('/api/admin/providers?includeInactive=true'),
      ]);
      if (!modelsResponse.ok || !providersResponse.ok) {
        throw new Error('Request failed');
      }
      const modelsBody: { items?: ModelResource[] } = await modelsResponse.json();
      const models = modelsBody.items ?? [];
      setModels(models);

      const priceResponses = await Promise.all(
        models.map((model) => fetch(`/api/admin/prices?modelId=${model.id}`)),
      );
      if (priceResponses.some((response) => !response.ok)) {
        throw new Error('Request failed');
      }
      const priceBodies: { items?: PriceVersionResource[] }[] = await Promise.all(
        priceResponses.map((response) => response.json()),
      );
      const nextVersions = new Map<string, PriceVersionResource[]>();
      models.forEach((model, index) => {
        nextVersions.set(model.id, priceBodies[index]?.items ?? []);
      });
      setVersionsByModel(nextVersions);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const selectModel = (event: Event) => {
      const modelId = (event as CustomEvent<string>).detail;
      if (typeof modelId === 'string' && modelId.length > 0) {
        setFieldErrors({});
        setSummaryError(null);
        setForm((current) => ({ ...current, modelId }));
      }
    };
    window.addEventListener('arena:select-price-model', selectModel);
    return () => window.removeEventListener('arena:select-price-model', selectModel);
  }, []);

  const modelName = (modelId: string): string =>
    models.find((model) => model.id === modelId)?.displayName ?? modelId;

  const visibleVersions = (): PriceVersionResource[] => {
    const scoped =
      modelFilter === 'all' ? [...versionsByModel.values()].flat() : versionsByModel.get(modelFilter) ?? [];
    return [...scoped].sort((a, b) =>
      a.effectiveFrom === b.effectiveFrom
        ? a.createdAt < b.createdAt
          ? 1
          : -1
        : a.effectiveFrom < b.effectiveFrom
          ? 1
          : -1,
    );
  };

  const unpricedModelIds = modelsWithoutApplicablePrice(
    models.map((model) => model.id),
    versionsByModel,
    new Date().toISOString(),
  );

  const showErrorResponse = async (response: Response) => {
    const body: {
      error?: { message?: string; fields?: Record<string, string> };
    } = await response.json().catch(() => ({}));
    const fields = body.error?.fields ?? {};
    setFieldErrors({
      ...fields,
      ...(fields.rate !== undefined ? { inputUsdPerMillion: fields.rate } : {}),
    });
    setSummaryError(body.error?.message ?? `Request failed with status ${response.status}`);
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setSummaryError(null);

    const seconds = form.effectiveFrom.length === 16 ? ':00' : '';
    const payload = {
      modelId: form.modelId,
      inputUsdPerMillion: form.inputUsdPerMillion,
      outputUsdPerMillion: form.outputUsdPerMillion,
      effectiveFrom: `${form.effectiveFrom}${seconds}.000Z`,
      ...(form.sourceUrl.trim().length > 0 ? { sourceUrl: form.sourceUrl } : {}),
      ...(form.note.trim().length > 0 ? { note: form.note } : {}),
    };
    try {
      const response = await fetch('/api/admin/prices', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        setForm(emptyForm);
        await load();
      } else {
        await showErrorResponse(response);
      }
    } catch {
      setSummaryError('Could not reach the server. Check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const field = (
    name: keyof FormState | 'inputUsdPerMillion',
    label: string,
    input: React.ReactNode,
  ) => (
    <div>
      <label htmlFor={`price-${name}`}>{label}</label>
      {input}
      {fieldErrors[name] !== undefined && (
        <p role="alert" className="field-error">
          {fieldErrors[name]}
        </p>
      )}
    </div>
  );

  const selectedModel = models.find((model) => model.id === form.modelId);

  return (
    <section aria-labelledby="prices-heading">
      <h2 id="prices-heading">Prices</h2>

      {loadState === 'loading' && <p aria-live="polite">Loading prices…</p>}
      {loadState === 'error' && (
        <div role="alert">
          <p>Could not load prices.</p>
          <button type="button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      {loadState === 'ready' && (
        <>
          <p>
            Price versions are immutable. A correction creates a new version so historical
            calculations stay reproducible; there is no edit or delete action.
          </p>

          {models.length === 0 ? (
            <p>No models yet. Create a model first, then attach prices to it.</p>
          ) : (
            <>
              <label htmlFor="price-modelFilter">Filter by model</label>
              <select
                id="price-modelFilter"
                value={modelFilter}
                onChange={(event) => setModelFilter(event.target.value)}
              >
                <option value="all">All models</option>
                {models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.displayName}
                    {model.active ? '' : ' (inactive)'}
                  </option>
                ))}
              </select>

              {visibleVersions().length === 0 ? (
                <p>No price versions yet. Add the first one with the form below.</p>
              ) : (
                <div className="table-scroll">
                  <table>
                    <caption>
                      Price versions in USD per one million tokens, newest effective version
                      first.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Model</th>
                        <th scope="col">Input USD/1M tokens</th>
                        <th scope="col">Output USD/1M tokens</th>
                        <th scope="col">Effective from</th>
                        <th scope="col">Created</th>
                        <th scope="col">Source / note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleVersions().map((version) => (
                        <tr key={version.id}>
                          <td>{modelName(version.modelId)}</td>
                          <td>{formatUsdRate(version.inputUsdPerMillion)}</td>
                          <td>{formatUsdRate(version.outputUsdPerMillion)}</td>
                          <td>{formatInstant(version.effectiveFrom)}</td>
                          <td>{formatInstant(version.createdAt)}</td>
                          <td>
                            {version.sourceUrl !== null && (
                              <a href={version.sourceUrl}>{version.sourceUrl}</a>
                            )}
                            {version.sourceUrl !== null && version.note !== null && ' — '}
                            {version.note !== null && version.note}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="table-scroll">
                <table>
                  <caption>
                    Models without an applicable price at the current instant; benchmarks for
                    them will report cost as unavailable until you add one.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Model without applicable price</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unpricedModelIds.map((modelId) => (
                      <tr key={modelId}>
                        <td>{modelName(modelId)}</td>
                        <td>
                          <button
                            type="button"
                            onClick={() => {
                              setModelFilter(modelId);
                              setForm((current) => ({ ...current, modelId }));
                            }}
                          >
                            Add price
                          </button>
                        </td>
                      </tr>
                    ))}
                    {unpricedModelIds.length === 0 && (
                      <tr>
                        <td colSpan={2}>Every model has an applicable price.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <form onSubmit={(event) => void submit(event)} noValidate>
            <h3>Create price version</h3>
            {summaryError !== null && (
              <div role="alert">
                <p>{summaryError}</p>
                <p>Correct the errors above or retry the request.</p>
              </div>
            )}
            {field(
              'modelId',
              'Model',
              <select
                id="price-modelId"
                value={form.modelId}
                onChange={(event) => setForm({ ...form, modelId: event.target.value })}
              >
                <option value="">Select a model…</option>
                {models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.displayName}
                    {model.active ? '' : ' (inactive)'}
                  </option>
                ))}
              </select>,
            )}
            {field(
              'inputUsdPerMillion',
              `Input rate — USD per one million tokens${
                selectedModel !== undefined ? `, for ${selectedModel.displayName}` : ''
              }`,
              <input
                id="price-inputUsdPerMillion"
                type="text"
                inputMode="decimal"
                value={form.inputUsdPerMillion}
                onChange={(event) =>
                  setForm({ ...form, inputUsdPerMillion: event.target.value })
                }
              />,
            )}
            {field(
              'outputUsdPerMillion',
              `Output rate — USD per one million tokens${
                selectedModel !== undefined ? `, for ${selectedModel.displayName}` : ''
              }`,
              <input
                id="price-outputUsdPerMillion"
                type="text"
                inputMode="decimal"
                value={form.outputUsdPerMillion}
                onChange={(event) =>
                  setForm({ ...form, outputUsdPerMillion: event.target.value })
                }
              />,
            )}
            {field(
              'effectiveFrom',
              'Effective from (UTC)',
              <input
                id="price-effectiveFrom"
                type="datetime-local"
                step="1"
                value={form.effectiveFrom}
                onChange={(event) => setForm({ ...form, effectiveFrom: event.target.value })}
              />,
            )}
            {field(
              'sourceUrl',
              'Source URL (optional, absolute http(s) URL)',
              <input
                id="price-sourceUrl"
                type="url"
                value={form.sourceUrl}
                onChange={(event) => setForm({ ...form, sourceUrl: event.target.value })}
              />,
            )}
            {field(
              'note',
              'Note (optional, up to 500 characters)',
              <input
                id="price-note"
                type="text"
                maxLength={500}
                value={form.note}
                onChange={(event) => setForm({ ...form, note: event.target.value })}
              />,
            )}
            <button type="submit" disabled={submitting}>
              Create
            </button>
          </form>
        </>
      )}
    </section>
  );
}
