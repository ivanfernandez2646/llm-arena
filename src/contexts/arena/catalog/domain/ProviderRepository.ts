import type { Provider, ProviderPrimitives } from './Provider';

export interface ProviderRepository {
  findActive(): Promise<Provider[]>;
  search(includeInactive: boolean): Promise<Provider[]>;
  find(id: string): Promise<Provider | null>;
  save(provider: Provider): Promise<void>;
  existsByName(name: string, exceptId?: string): Promise<boolean>;
}

export type { Provider, ProviderPrimitives };
