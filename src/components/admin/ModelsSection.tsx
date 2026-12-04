import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { Button } from '../../ui/components/Button';
import { inputClassName } from '../../ui/components/FormFields';
import { Panel } from '../../ui/components/Panel';

interface ProviderOption {
  id: string;
  name: string;
  active: boolean;
}

interface ModelResource {
  id: string;
  providerId: string;
  displayName: string;
  externalModelId: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface FormState {
  id: string | null;
  providerId: string;
  displayName: string;
  externalModelId: string;
}

const emptyForm: FormState = {
  id: null,
  providerId: '',
  displayName: '',
  externalModelId: '',
};

type LoadState = 'loading' | 'ready' | 'error';

const TABLE_HEAD_CLASS = 'micro-label border-b border-line px-3 py-2.5 text-left font-medium';
const TABLE_CELL_CLASS = 'border-b border-line px-3 py-2.5 align-top';

export default function ModelsSection() {
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [models, setModels] = useState<ModelResource[]>([]);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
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
      const providersBody: { items?: ProviderOption[] } = await providersResponse.json();
      setModels(modelsBody.items ?? []);
      setProviders(providersBody.items ?? []);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = (model: ModelResource) => {
    setFieldErrors({});
    setSummaryError(null);
    setForm({
      id: model.id,
      providerId: model.providerId,
      displayName: model.displayName,
      externalModelId: model.externalModelId,
    });
  };

  const cancelEdit = () => {
    setForm(emptyForm);
    setFieldErrors({});
    setSummaryError(null);
  };

  const showErrorResponse = async (response: Response) => {
    const body: {
      error?: { message?: string; fields?: Record<string, string> };
    } = await response.json().catch(() => ({}));
    setFieldErrors(body.error?.fields ?? {});
    setSummaryError(body.error?.message ?? `Request failed with status ${response.status}`);
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setSummaryError(null);

    const payload = {
      providerId: form.providerId,
      displayName: form.displayName,
      externalModelId: form.externalModelId,
    };
    const isEdit = form.id !== null;
    try {
      const response = await fetch(
        isEdit ? `/api/admin/models/${form.id}` : '/api/admin/models',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      if (response.ok) {
        cancelEdit();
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

  const deactivate = async (model: ModelResource) => {
    const confirmed = window.confirm(
      `Deactivate "${model.displayName}"? It will disappear from new comparisons, while history is preserved.`,
    );
    if (!confirmed) {
      return;
    }
    setSubmitting(true);
    setSummaryError(null);
    try {
      const response = await fetch(`/api/admin/models/${model.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active: false }),
      });
      if (response.ok) {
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

  const activate = async (model: ModelResource) => {
    setSubmitting(true);
    setSummaryError(null);
    try {
      const response = await fetch(`/api/admin/models/${model.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active: true }),
      });
      if (response.ok) {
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

  const providerName = (providerId: string): string =>
    providers.find((provider) => provider.id === providerId)?.name ?? providerId;

  const selectedProvider = providers.find((provider) => provider.id === form.providerId);
  const selectedProviderInactive =
    selectedProvider !== undefined && !selectedProvider.active;

  const field = (name: keyof FormState, label: string, input: React.ReactNode) => (
    <div className="space-y-1.5">
      <label htmlFor={`model-${name}`} className="block text-sm font-medium">
        {label}
      </label>
      {input}
      {fieldErrors[name] !== undefined && (
        <p role="alert" className="text-xs text-danger">
          {fieldErrors[name]}
        </p>
      )}
    </div>
  );

  return (
    <Panel as="section" aria-labelledby="models-heading" className="space-y-4 p-5">
      <h2 id="models-heading" className="text-lg font-semibold tracking-tight">
        Models
      </h2>

      {loadState === 'loading' && <p aria-live="polite" className="text-sm text-ink-muted">Loading models…</p>}
      {loadState === 'error' && (
        <div role="alert" className="space-y-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
          <p>Could not load models.</p>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}

      {loadState === 'ready' && (
        <>
          {models.length === 0 ? (
            <p className="text-sm text-ink-muted">No models yet. Create the first one with the form below.</p>
          ) : (
            <Panel className="overflow-x-auto">
              <table className="w-full min-w-[48rem] border-collapse text-sm">
                <caption className="sr-only">
                  Catalog models per provider, active and inactive. Deactivated models keep their
                  history but leave new comparisons.
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className={TABLE_HEAD_CLASS}>Provider</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>Display name</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>External model ID</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>State</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((model) => (
                    <tr key={model.id}>
                      <td className={TABLE_CELL_CLASS}>{providerName(model.providerId)}</td>
                      <td className={TABLE_CELL_CLASS}>{model.displayName}</td>
                      <td className={TABLE_CELL_CLASS}>
                        <code className="font-mono text-xs text-ink-muted">{model.externalModelId}</code>
                      </td>
                      <td className={TABLE_CELL_CLASS}>{model.active ? 'Active' : 'Inactive'}</td>
                      <td className={TABLE_CELL_CLASS}>
                        <div className="flex flex-wrap items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={() => startEdit(model)}>
                            Edit
                          </Button>{' '}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent('arena:select-price-model', { detail: model.id }),
                              )
                            }
                          >
                            Add price
                          </Button>{' '}
                          {model.active ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void deactivate(model)}
                              disabled={submitting}
                            >
                              Deactivate
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void activate(model)}
                              disabled={submitting}
                            >
                              Activate
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
        </>
      )}

      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
        <h3 className="text-sm font-semibold">{form.id === null ? 'Create model' : 'Edit model'}</h3>
        {summaryError !== null && (
          <div role="alert" className="space-y-1 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
            <p className="font-medium text-danger">{summaryError}</p>
            <p className="text-ink-muted">Correct the errors above or retry the request.</p>
          </div>
        )}
        {field(
          'providerId',
          'Provider (only catalog providers can be selected)',
          <select
            id="model-providerId"
            value={form.providerId}
            onChange={(event) => setForm({ ...form, providerId: event.target.value })}
            className={inputClassName}
          >
            <option value="">Select a provider…</option>
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name}
                {provider.active ? '' : ' (inactive)'}
              </option>
            ))}
          </select>,
        )}
        {selectedProviderInactive && (
          <p role="status" className="text-xs text-warning">
            The selected provider is inactive; its models are excluded from new comparisons until
            the provider is activated again.
          </p>
        )}
        {field(
          'displayName',
          'Display name',
          <input
            id="model-displayName"
            type="text"
            value={form.displayName}
            onChange={(event) => setForm({ ...form, displayName: event.target.value })}
            className={inputClassName}
          />,
        )}
        {field(
          'externalModelId',
          'External model ID (as the provider API expects it)',
          <input
            id="model-externalModelId"
            type="text"
            value={form.externalModelId}
            onChange={(event) => setForm({ ...form, externalModelId: event.target.value })}
            className={inputClassName}
          />,
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" size="sm" disabled={submitting}>
            {form.id === null ? 'Create' : 'Save changes'}
          </Button>
          {form.id !== null && (
            <Button variant="ghost" size="sm" onClick={cancelEdit} disabled={submitting}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
}
