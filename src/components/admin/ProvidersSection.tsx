import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { Button } from '../../ui/components/Button';
import { inputClassName } from '../../ui/components/FormFields';
import { Panel } from '../../ui/components/Panel';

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

const TABLE_HEAD_CLASS = 'micro-label border-b border-line px-3 py-2.5 text-left font-medium';
const TABLE_CELL_CLASS = 'border-b border-line px-3 py-2.5 align-top';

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
    <div className="space-y-1.5">
      <label htmlFor={`provider-${name}`} className="block text-sm font-medium">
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
    <Panel as="section" aria-labelledby="providers-heading" className="space-y-4 p-5">
      <h2 id="providers-heading" className="text-lg font-semibold tracking-tight">
        Providers
      </h2>

      {loadState === 'loading' && <p aria-live="polite" className="text-sm text-ink-muted">Loading providers…</p>}
      {loadState === 'error' && (
        <div role="alert" className="space-y-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
          <p>Could not load providers.</p>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}

      {loadState === 'ready' && (
        <>
          {providers.length === 0 ? (
            <p className="text-sm text-ink-muted">No providers yet. Create the first one with the form below.</p>
          ) : (
            <Panel className="overflow-x-auto">
              <table className="w-full min-w-[48rem] border-collapse text-sm">
                <caption className="sr-only">
                  Catalog providers, active and inactive. Deactivated providers keep their history
                  but leave new comparisons.
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className={TABLE_HEAD_CLASS}>Name</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>Base URL</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>Credential</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>Session header</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>State</th>
                    <th scope="col" className={TABLE_HEAD_CLASS}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map((provider) => (
                    <tr key={provider.id}>
                      <td className={TABLE_CELL_CLASS}>{provider.name}</td>
                      <td className={TABLE_CELL_CLASS}>
                        <code className="font-mono text-xs text-ink-muted">{provider.baseUrl}</code>
                      </td>
                      <td className={TABLE_CELL_CLASS}>
                        {provider.credentialConfigured
                          ? 'Configured'
                          : `Not configured (${provider.apiKeyEnv})`}
                      </td>
                      <td className={TABLE_CELL_CLASS}>{provider.sendSessionHeader ? 'Sent' : 'Not sent'}</td>
                      <td className={TABLE_CELL_CLASS}>{provider.active ? 'Active' : 'Inactive'}</td>
                      <td className={TABLE_CELL_CLASS}>
                        <div className="flex flex-wrap items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={() => startEdit(provider)}>
                            Edit
                          </Button>
                          {provider.active ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void deactivate(provider)}
                              disabled={submitting}
                            >
                              Deactivate
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void activate(provider)}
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
        <h3 className="text-sm font-semibold">{form.id === null ? 'Create provider' : `Edit provider`}</h3>
        {summaryError !== null && (
          <div role="alert" className="space-y-1 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
            <p className="font-medium text-danger">{summaryError}</p>
            <p className="text-ink-muted">Correct the errors above or retry the request.</p>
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
            className={inputClassName}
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
            className={inputClassName}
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
            className={inputClassName}
          />,
        )}
        <div className="flex items-center gap-2">
          <input
            id="provider-sendSessionHeader"
            type="checkbox"
            checked={form.sendSessionHeader}
            onChange={(event) => setForm({ ...form, sendSessionHeader: event.target.checked })}
            className="size-4 accent-accent"
          />
          <label htmlFor="provider-sendSessionHeader" className="text-sm font-medium">
            Send session-affinity header
          </label>
        </div>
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
