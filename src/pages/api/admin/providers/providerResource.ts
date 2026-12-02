import type { Provider } from '../../../../contexts/arena/catalog/domain/Provider';
import { PROVIDER_PROTOCOL } from '../../../../contexts/arena/catalog/domain/Provider';

export interface ProviderResource {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  protocol: typeof PROVIDER_PROTOCOL;
  sendSessionHeader: boolean;
  active: boolean;
  credentialConfigured: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toProviderResource(
  provider: Provider,
  credentialConfigured: (apiKeyEnv: string) => boolean,
): ProviderResource {
  const primitives = provider.toPrimitives();
  return {
    id: primitives.id,
    name: primitives.name,
    baseUrl: primitives.baseUrl,
    apiKeyEnv: primitives.apiKeyEnv,
    protocol: PROVIDER_PROTOCOL,
    sendSessionHeader: primitives.sendSessionHeader,
    active: primitives.active,
    credentialConfigured: credentialConfigured(primitives.apiKeyEnv),
    createdAt: primitives.createdAt,
    updatedAt: primitives.updatedAt,
  };
}
