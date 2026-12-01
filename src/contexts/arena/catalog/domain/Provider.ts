import { AggregateRoot } from '../../shared/domain/AggregateRoot';
import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';
import { ProviderId } from './ProviderId';

export interface ProviderPrimitives {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  sendSessionHeader: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export class Provider extends AggregateRoot<ProviderId> {
  private constructor(
    id: ProviderId,
    readonly name: string,
    readonly baseUrl: string,
    readonly apiKeyEnv: string,
    readonly sendSessionHeader: boolean,
    readonly active: boolean,
    readonly createdAt: string,
    readonly updatedAt: string,
  ) {
    super(id);
  }

  static fromPrimitives(primitives: ProviderPrimitives): Provider {
    if (primitives.name.trim().length === 0) {
      throw new InvalidArgumentError('Provider name must not be empty');
    }
    if (primitives.baseUrl.trim().length === 0) {
      throw new InvalidArgumentError('Provider base URL must not be empty');
    }
    if (primitives.apiKeyEnv.trim().length === 0) {
      throw new InvalidArgumentError('Provider API key environment variable must not be empty');
    }
    return new Provider(
      ProviderId.fromValue(primitives.id),
      primitives.name.trim(),
      primitives.baseUrl.trim(),
      primitives.apiKeyEnv.trim(),
      primitives.sendSessionHeader,
      primitives.active,
      primitives.createdAt,
      primitives.updatedAt,
    );
  }

  toPrimitives(): ProviderPrimitives {
    return {
      id: this.id.value,
      name: this.name,
      baseUrl: this.baseUrl,
      apiKeyEnv: this.apiKeyEnv,
      sendSessionHeader: this.sendSessionHeader,
      active: this.active,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}
