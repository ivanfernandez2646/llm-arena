import { useCallback, useEffect, useState } from 'react';
import { groupCatalogByProvider, type CatalogItem } from './catalogGroups';

type LoadState = 'loading' | 'ready' | 'error';

interface ModelPickerProps {
  selectedModelId: string | null;
  onSelect(modelId: string): void;
}

export default function ModelPicker({ selectedModelId, onSelect }: ModelPickerProps) {
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [items, setItems] = useState<CatalogItem[]>([]);

  const load = useCallback(async () => {
    setLoadState('loading');
    try {
      const response = await fetch('/api/catalog');
      if (!response.ok) {
        throw new Error('Request failed');
      }
      const body: { items?: CatalogItem[] } = await response.json();
      setItems(body.items ?? []);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = groupCatalogByProvider(items);

  if (loadState === 'loading') {
    return <p aria-live="polite">Loading models…</p>;
  }

  if (loadState === 'error') {
    return (
      <div role="alert">
        <p>Could not load the model catalog.</p>
        <button type="button" onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <p>
        No active models yet. Add a provider and model in <a href="/admin">Admin</a> first.
      </p>
    );
  }

  return (
    <fieldset>
      <legend>Model</legend>
      <p className="picker-help">Only active models of active providers are selectable.</p>
      {groups.map((group) => (
        <div key={group.providerName} className="picker-group">
          <p className="picker-provider">{group.providerName}</p>
          {group.models.map((model) => {
            const id = `model-option-${model.id}`;
            return (
              <div key={model.id} className="picker-option">
                <input
                  type="radio"
                  id={id}
                  name="benchmark-model"
                  value={model.id}
                  checked={selectedModelId === model.id}
                  onChange={() => onSelect(model.id)}
                />
                <label htmlFor={id}>
                  {model.displayName} <span className="picker-external">({model.externalModelId})</span>
                  {!model.hasApplicablePrice && (
                    <span className="picker-price-warning"> · no applicable price</span>
                  )}
                </label>
              </div>
            );
          })}
        </div>
      ))}
    </fieldset>
  );
}
