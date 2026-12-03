import { classNames } from './classNames';
import { Icon } from './Icon';

/** Boolean credential status only. The key itself is never rendered. */
export function CredentialChip({ configured }: { configured: boolean }) {
  return (
    <span
      className={classNames(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium normal-case tracking-normal',
        configured ? 'border-success/40 bg-success/10 text-success' : 'border-warning/40 bg-warning/10 text-warning',
      )}
    >
      <Icon name={configured ? 'check' : 'alert'} className="size-3" />
      {configured ? 'Key configured' : 'Key not configured'}
    </span>
  );
}
