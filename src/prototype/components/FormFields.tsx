import type { ReactNode } from 'react';

export const inputClassName =
  'w-full min-w-0 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 aria-invalid:border-danger focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50';

export interface FieldIssue {
  fieldId: string;
  message: string;
}

interface FieldProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: (control: { describedBy: string | undefined; invalid: boolean }) => ReactNode;
}

/** Label, hint and error wrapper. The control receives aria-describedby and invalid state. */
export function Field({ id, label, error, hint, children }: FieldProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children({ describedBy, invalid: Boolean(error) })}
      {hint && (
        <p id={hintId} className="text-xs text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

interface ErrorSummaryProps {
  title: string;
  issues: FieldIssue[];
}

export function ErrorSummary({ title, issues }: ErrorSummaryProps) {
  if (issues.length === 0) return null;

  return (
    <div role="alert" className="space-y-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
      <p className="font-medium text-danger">{title}</p>
      <ul className="list-inside list-disc space-y-1">
        {issues.map(issue => (
          <li key={issue.fieldId}>
            <button
              type="button"
              onClick={() => document.getElementById(issue.fieldId)?.focus()}
              className="text-left underline underline-offset-2 hover:text-danger"
            >
              {issue.message}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface CheckboxFieldProps {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function CheckboxField({ id, label, hint, checked, onChange }: CheckboxFieldProps) {
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5 size-4 accent-accent"
      />
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="text-xs text-ink-muted">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}
