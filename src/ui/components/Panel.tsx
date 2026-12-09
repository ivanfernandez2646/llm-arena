import type { ReactNode } from 'react';
import { classNames } from './classNames';

interface PanelProps {
  as?: 'div' | 'article' | 'section';
  interactive?: boolean;
  className?: string;
  children: ReactNode;
  role?: string;
  'aria-labelledby'?: string;
}

/** Glassy, hairline-bordered surface. The glow only appears on interactive cards. */
export function Panel({ as: Tag = 'div', interactive = false, className, children, ...rest }: PanelProps) {
  return (
    <Tag
      className={classNames(
        'relative isolate overflow-hidden rounded-xl border border-line bg-surface/80 shadow-sm shadow-black/10 backdrop-blur-sm',
        interactive && 'arena-card-glow transition-colors duration-200 hover:border-accent/50',
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
