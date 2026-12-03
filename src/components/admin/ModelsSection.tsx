import { useCallback, useEffect, useState, type SubmitEvent } from 'react';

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
    <div>
      <label htmlFor={`model-${name}`}>{label}</label>
      {input}
      {fieldErrors[name] !== undefined && (
        <p role="alert" className="field-error">
          {fieldErrors[name]}
        </p>
      )}
    </div>
  );

  return (
    <section aria-labelledby="models-heading">
      <h2 id="models-heading">Models</h2>

      {loadState === 'loading' && <p aria-live="polite">Loading models…</p>}
      {loadState === 'error' && (
        <div role="alert">
          <p>Could not load models.</p>
          <button type="button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      {loadState === 'ready' && (
        <>
          {models.length === 0 ? (
            <p>No models yet. Create the first one with the form below.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <caption>
                  Catalog models per provider, active and inactive. Deactivated models keep their
                  history but leave new comparisons.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Provider</th>
                    <th scope="col">Display name</th>
                    <th scope="col">External model ID</th>
                    <th scope="col">State</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((model) => (
                    <tr key={model.id}>
                      <td>{providerName(model.providerId)}</td>
                      <td>{model.displayName}</td>
                      <td>
                        <code>{model.externalModelId}</code>
                      </td>
                      <td>{model.active ? 'Active' : 'Inactive'}</td>
                      <td>
                        <button type="button" onClick={() => startEdit(model)}>
                          Edit
                        </button>{' '}
                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('arena:select-price-model', { detail: model.id }),
                            )
                          }
                        >
                          Add price
                        </button>{' '}
                        {model.active ? (
                          <button
                            type="button"
                            onClick={() => void deactivate(model)}
                            disabled={submitting}
                          >
                            Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void activate(model)}
                            disabled={submitting}
                          >
                            Activate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <form onSubmit={(event) => void submit(event)} noValidate>
        <h3>{form.id === null ? 'Create model' : 'Edit model'}</h3>
        {summaryError !== null && (
          <div role="alert">
            <p>{summaryError}</p>
            <p>Correct the errors above or retry the request.</p>
          </div>
        )}
        {field(
          'providerId',
          'Provider (only catalog providers can be selected)',
          <select
            id="model-providerId"
            value={form.providerId}
            onChange={(event) => setForm({ ...form, providerId: event.target.value })}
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
          <p role="status" className="field-error">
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
          />,
        )}
        <button type="submit" disabled={submitting}>
          {form.id === null ? 'Create' : 'Save changes'}
        </button>
        {form.id !== null && (
          <button type="button" onClick={cancelEdit} disabled={submitting}>
            Cancel
          </button>
        )}
      </form>
    </section>
  );
}
