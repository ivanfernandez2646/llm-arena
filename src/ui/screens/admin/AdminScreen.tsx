import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { Button } from '../../components/Button';
import { CredentialChip } from '../../components/CredentialChip';
import { CheckboxField, ErrorSummary, Field, inputClassName, type FieldIssue } from '../../components/FormFields';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { REFERENCE_DAY } from '../../data/mockCatalog';
import { findPriceVersionOn, formatPriceLabel } from '../../domain/priceVersions';
import type { Catalog, PriceVersion, Provider } from '../../domain/types';
import { PRICE_FIELD_IDS, validatePriceVersion } from './priceVersionValidation';

interface AdminScreenProps {
  catalog: Catalog;
  setCatalog: Dispatch<SetStateAction<Catalog>>;
}

export function AdminScreen({ catalog, setCatalog }: AdminScreenProps) {
  function setProviderActive(providerId: string, active: boolean) {
    setCatalog(current => ({
      ...current,
      providers: current.providers.map(provider => (provider.id === providerId ? { ...provider, active } : provider)),
    }));
  }

  function setModelActive(modelId: string, active: boolean) {
    setCatalog(current => ({
      ...current,
      models: current.models.map(model => (model.id === modelId ? { ...model, active } : model)),
    }));
  }

  function addPriceVersion(price: PriceVersion) {
    setCatalog(current => ({ ...current, prices: [...current.prices, price] }));
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Admin"
        description="Enable providers and models, and record new price versions. Changes apply to future comparisons only; saved history keeps its original snapshots."
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <ProviderPanel providers={catalog.providers} onToggle={setProviderActive} />
        <ModelPanel catalog={catalog} onToggle={setModelActive} />
      </div>

      <PriceVersionPanel catalog={catalog} onAdd={addPriceVersion} />
    </div>
  );
}

function ProviderPanel({
  providers,
  onToggle,
}: {
  providers: Provider[];
  onToggle: (providerId: string, active: boolean) => void;
}) {
  return (
    <Panel as="section" aria-labelledby="providers-heading" className="space-y-4 p-5">
      <h2 id="providers-heading" className="text-sm font-semibold">
        Providers
      </h2>
      <ul className="space-y-3">
        {providers.map(provider => (
          <li key={provider.id} className="space-y-3 rounded-lg border border-line bg-canvas/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{provider.name}</p>
              <CredentialChip configured={provider.credentialConfigured} />
            </div>
            <p className="truncate font-mono text-xs text-ink-muted">{provider.baseUrl}</p>
            <CheckboxField
              id={`provider-active-${provider.id}`}
              label="Active"
              hint={`Reads ${provider.credentialEnvVar}. Key values are never displayed.`}
              checked={provider.active}
              onChange={active => onToggle(provider.id, active)}
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ModelPanel({
  catalog,
  onToggle,
}: {
  catalog: Catalog;
  onToggle: (modelId: string, active: boolean) => void;
}) {
  return (
    <Panel as="section" aria-labelledby="models-heading" className="space-y-4 p-5">
      <h2 id="models-heading" className="text-sm font-semibold">
        Models
      </h2>
      <ul className="space-y-3">
        {catalog.models.map(model => {
          const providerName = catalog.providers.find(provider => provider.id === model.providerId)?.name;
          const price = findPriceVersionOn(catalog.prices, model.id, REFERENCE_DAY);
          return (
            <li key={model.id} className="rounded-lg border border-line bg-canvas/60 p-4">
              <CheckboxField
                id={`model-active-${model.id}`}
                label={model.displayName}
                hint={`${providerName ?? 'Unknown provider'} · ${model.nativeId} · ${
                  price ? formatPriceLabel(price) : 'No price on this day'
                }`}
                checked={model.active}
                onChange={active => onToggle(model.id, active)}
              />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function PriceVersionPanel({ catalog, onAdd }: { catalog: Catalog; onAdd: (price: PriceVersion) => void }) {
  const [modelId, setModelId] = useState(catalog.models[0]?.id ?? '');
  const [inputPrice, setInputPrice] = useState('');
  const [outputPrice, setOutputPrice] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(REFERENCE_DAY);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const errorFor = (fieldId: string) => issues.find(issue => issue.fieldId === fieldId)?.message;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextIssues = validatePriceVersion({ modelId, inputPrice, outputPrice, effectiveFrom }, catalog.prices);
    setIssues(nextIssues);
    setSavedMessage(null);
    if (nextIssues.length > 0) return;

    const modelName = catalog.models.find(model => model.id === modelId)?.displayName ?? modelId;
    onAdd({
      id: `pv-${modelId}-${effectiveFrom}`,
      modelId,
      inputUsdPerMillion: Number(inputPrice),
      outputUsdPerMillion: Number(outputPrice),
      effectiveFrom,
    });
    setInputPrice('');
    setOutputPrice('');
    setSavedMessage(
      `Added a price version for ${modelName} starting ${effectiveFrom}. New comparisons use it; saved history keeps its original prices.`,
    );
  }

  return (
    <Panel as="section" aria-labelledby="price-form-heading" className="p-5">
      <form noValidate onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-1">
          <h2 id="price-form-heading" className="text-sm font-semibold">
            Add price version
          </h2>
          <p className="text-xs text-ink-muted">Prices are USD per one million tokens.</p>
        </div>

        <ErrorSummary title="Fix the highlighted fields before saving." issues={issues} />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field id={PRICE_FIELD_IDS.model} label="Model" error={errorFor(PRICE_FIELD_IDS.model)}>
            {({ describedBy, invalid }) => (
              <select
                id={PRICE_FIELD_IDS.model}
                value={modelId}
                onChange={event => setModelId(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={inputClassName}
              >
                {catalog.models.map(model => (
                  <option key={model.id} value={model.id}>
                    {model.displayName}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field id={PRICE_FIELD_IDS.input} label="Input price" error={errorFor(PRICE_FIELD_IDS.input)}>
            {({ describedBy, invalid }) => (
              <input
                id={PRICE_FIELD_IDS.input}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={inputPrice}
                onChange={event => setInputPrice(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={inputClassName}
              />
            )}
          </Field>

          <Field id={PRICE_FIELD_IDS.output} label="Output price" error={errorFor(PRICE_FIELD_IDS.output)}>
            {({ describedBy, invalid }) => (
              <input
                id={PRICE_FIELD_IDS.output}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={outputPrice}
                onChange={event => setOutputPrice(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={inputClassName}
              />
            )}
          </Field>

          <Field
            id={PRICE_FIELD_IDS.effectiveFrom}
            label="Effective from"
            error={errorFor(PRICE_FIELD_IDS.effectiveFrom)}
          >
            {({ describedBy, invalid }) => (
              <input
                id={PRICE_FIELD_IDS.effectiveFrom}
                type="date"
                value={effectiveFrom}
                onChange={event => setEffectiveFrom(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={inputClassName}
              />
            )}
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" variant="primary">
            Add price version
          </Button>
          {savedMessage && (
            <p role="status" className="text-sm text-success">
              {savedMessage}
            </p>
          )}
        </div>
      </form>
    </Panel>
  );
}
