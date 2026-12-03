import { screenHref } from '../domain/route';
import { buttonClassName } from './Button';
import { EmptyState } from './EmptyState';

interface NotFoundStateProps {
  title: string;
  description: string;
}

export function NotFoundState({ title, description }: NotFoundStateProps) {
  return (
    <EmptyState icon="alert" title={title} description={description}>
      <a href={screenHref('benchmark')} className={buttonClassName('secondary', 'sm')}>
        Back to the composer
      </a>
    </EmptyState>
  );
}
