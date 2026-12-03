import { classNames } from './classNames';
import { Icon } from './Icon';
import type { StatusVisual } from './statusVisuals';

export function StatusBadge({ visual }: { visual: StatusVisual }) {
  return (
    <span
      className={classNames(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        visual.toneClassName,
      )}
    >
      <Icon
        name={visual.icon}
        className={classNames(
          'size-3.5',
          visual.icon === 'spinner' && 'motion-safe:animate-spin',
          visual.icon === 'radio' && 'motion-safe:animate-pulse',
        )}
      />
      {visual.label}
    </span>
  );
}
