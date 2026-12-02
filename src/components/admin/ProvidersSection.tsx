import { useCallback, useEffect, useState, type SubmitEvent } from 'react';

interface ProviderResource {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  protocol: string;
  sendSessionHeader: boolean;
  active: boolean;
  credentialConfigured: boolean;
  createdAt: string;
  updatedAt: string;
}

interface FormState {
  id: string | null;
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  sendSessionHeader: boolean;
}

const emptyForm: FormState = {
  id: null,
  name: '',
  baseUrl: '',
  apiKeyEnv: '',
  sendSessionHeader: false,
};

type LoadState = 'loading' | 'ready' | 'error';

export default function ProvidersSection() {
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [providers, setProviders] = useState<ProviderResource[]>([]);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadState('loading');
    try {
      const response = await fetch('/api/admin/providers?includeInactive=true');
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }
      const body: { items?: ProviderResource[] } = await response.json();
      setProviders(body.items ?? []);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = (provider: ProviderResource) => {
    setFieldErrors({});
    setSummaryError(null);
    setForm({
      id: provider.id,
      name: provider.name,
      baseUrl: provider.baseUrl,
      apiKeyEnv: provider.apiKeyEnv,
      sendSessionHeader: provider.sendSessionHeader,
    });
  };

  const cancelEdit = () => {
    setForm(emptyForm);
    setFieldErrors({});
    setSummaryError(null);
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setSummaryError(null);

    const payload = {
      name: form.name,
      baseUrl: form.baseUrl,
      apiKeyEnv: form.apiKeyEnv,
      sendSessionHeader: form.sendSessionHeader,
    };
    const isEdit = form.id !== null;
    try {
      const response = await fetch(
        isEdit ? `/api/admin/providers/${form.id}` : '/api/admin/providers',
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

  const showErrorResponse = async (response: Response) => {
    const body: {
      error?: { message?: string; fields?: Record<string, string> };
    } = await response.json().catch(() => ({}));
    setFieldErrors(body.error?.fields ?? {});
    setSummaryError(body.error?.message ?? `Request failed with status ${response.status}`);
  };

  const deactivate = async (provider: ProviderResource) => {
    const confirmed = window.confirm(
      `Deactivate "${provider.name}"? Its models will disappear from new comparisons, while history is preserved.`,
    );
    if (!confirmed) {
      return;
    }
    setSubmitting(true);
    setSummaryError(null);
    try {
      const response = await fetch(`/api/admin/providers/${provider.id}`, {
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

  const activate = async (provider: ProviderResource) => {
    setSubmitting(true);
    setSummaryError(null);
    try {
      const response = await fetch(`/api/admin/providers/${provider.id}`, {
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

  const field = (name: keyof FormState, label: string, input: React.ReactNode) => (
    <div>
      <label htmlFor={`provider-${name}`}>{label}</label>
      {input}
      {fieldErrors[name] !== undefined && (
        <p role="alert" className="field-error">
          {fieldErrors[name]}
        </p>
      )}
    </div>
  );

  return (
    <section aria-labelledby="providers-heading">
      <h2 id="providers-heading">Providers</h2>

      {loadState === 'loading' && <p aria-live="polite">Loading providers…</p>}
      {loadState === 'error' && (
        <div role="alert">
          <p>Could not load providers.</p>
          <button type="button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      {loadState === 'ready' && (
        <>
          {providers.length === 0 ? (
            <p>No providers yet. Create the first one with the form below.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <caption>
                  Catalog providers, active and inactive. Deactivated providers keep their history
                  but leave new comparisons.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Base URL</th>
                    <th scope="col">Credential</th>
                    <th scope="col">Session header</th>
                    <th scope="col">State</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map((provider) => (
                    <tr key={provider.id}>
                      <td>{provider.name}</td>
                      <td>
                        <code>{provider.baseUrl}</code>
                      </td>
                      <td>
                        {provider.credentialConfigured
                          ? 'Configured'
                          : `Not configured (${provider.apiKeyEnv})`}
                      </td>
                      <td>{provider.sendSessionHeader ? 'Sent' : 'Not sent'}</td>
                      <td>{provider.active ? 'Active' : 'Inactive'}</td>
                      <td>
                        <button type="button" onClick={() => startEdit(provider)}>
                          Edit
                        </button>{' '}
                        {provider.active ? (
                          <button
                            type="button"
                            onClick={() => void deactivate(provider)}
                            disabled={submitting}
                          >
                            Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void activate(provider)}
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
        <h3>{form.id === null ? 'Create provider' : `Edit provider`}</h3>
        {summaryError !== null && (
          <div role="alert">
            <p>{summaryError}</p>
            <p>Correct the errors above or retry the request.</p>
          </div>
        )}
        {field(
          'name',
          'Name',
          <input
            id="provider-name"
            type="text"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />,
        )}
        {field(
          'baseUrl',
          'Base URL',
          <input
            id="provider-baseUrl"
            type="url"
            value={form.baseUrl}
            onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
          />,
        )}
        {field(
          'apiKeyEnv',
          'API-key environment-variable name (the value itself is never requested here)',
          <input
            id="provider-apiKeyEnv"
            type="text"
            value={form.apiKeyEnv}
            onChange={(event) => setForm({ ...form, apiKeyEnv: event.target.value })}
          />,
        )}
        <div>
          <input
            id="provider-sendSessionHeader"
            type="checkbox"
            checked={form.sendSessionHeader}
            onChange={(event) => setForm({ ...form, sendSessionHeader: event.target.checked })}
          />
          <label htmlFor="provider-sendSessionHeader">Send session-affinity header</label>
        </div>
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
