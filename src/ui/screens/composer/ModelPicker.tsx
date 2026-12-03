import { Button } from '../../components/Button';
import { classNames } from '../../components/classNames';
import { CredentialChip } from '../../components/CredentialChip';
import { Icon } from '../../components/Icon';
import type { CatalogModel, Provider } from '../../domain/types';

interface ModelPickerProps {
  providers: Provider[];
  models: CatalogModel[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  errorMessage: string | null;
}

export function ModelPicker({ providers, models, selectedIds, onChange, errorMessage }: ModelPickerProps) {
  const groups = providers
    .map(provider => ({ provider, models: models.filter(model => model.providerId === provider.id) }))
    .filter(group => group.models.length > 0);

  function toggleModel(modelId: string) {
    onChange(
      selectedIds.includes(modelId) ? selectedIds.filter(id => id !== modelId) : [...selectedIds, modelId],
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">
          Models <span className="font-normal text-ink-muted">· {selectedIds.length} selected</span>
        </p>
        {selectedIds.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onChange([])}>
            Clear
          </Button>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="text-sm text-ink-muted">No active models. Enable a provider and model in Admin.</p>
      ) : (
        groups.map(({ provider, models: providerModels }) => (
          <fieldset key={provider.id} className="min-w-0 space-y-2">
            <legend className="micro-label mb-2 flex flex-wrap items-center gap-2">
              {provider.name}
              {!provider.credentialConfigured && <CredentialChip configured={false} />}
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {providerModels.map(model => {
                const isSelected = selectedIds.includes(model.id);
                return (
                  <label
                    key={model.id}
                    className={classNames(
                      'flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                      isSelected ? 'border-accent bg-accent/10' : 'border-line bg-canvas/60 hover:border-accent/40',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={isSelected}
                      onChange={() => toggleModel(model.id)}
                    />
                    <span
                      aria-hidden="true"
                      className={classNames(
                        'mt-0.5 grid size-4 shrink-0 place-items-center rounded border',
                        isSelected ? 'border-accent bg-accent text-accent-ink' : 'border-line',
                      )}
                    >
                      {isSelected && <Icon name="check" className="size-3" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{model.displayName}</span>
                      <span className="block truncate font-mono text-xs text-ink-muted">{model.nativeId}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))
      )}

      {errorMessage && <p className="text-xs text-danger">{errorMessage}</p>}
    </div>
  );
}
