import { AggregateRoot } from '../../shared/domain/AggregateRoot';
import { ProviderApiKeyEnv } from './ProviderApiKeyEnv';
import { ProviderBaseUrl } from './ProviderBaseUrl';
import { ProviderId } from './ProviderId';
import { ProviderName } from './ProviderName';

export const PROVIDER_PROTOCOL = 'openai_chat_completions' as const;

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

export interface CreateProviderRequest {
  id: ProviderId;
  name: ProviderName;
  baseUrl: ProviderBaseUrl;
  apiKeyEnv: ProviderApiKeyEnv;
  sendSessionHeader: boolean;
  createdAt: string;
}

export interface UpdateProviderChanges {
  name: ProviderName;
  baseUrl: ProviderBaseUrl;
  apiKeyEnv: ProviderApiKeyEnv;
  sendSessionHeader: boolean;
  active: boolean;
}

export class Provider extends AggregateRoot<ProviderId> {
  private constructor(
    id: ProviderId,
    private readonly nameVo: ProviderName,
    private readonly baseUrlVo: ProviderBaseUrl,
    private readonly apiKeyEnvVo: ProviderApiKeyEnv,
    readonly sendSessionHeader: boolean,
    readonly active: boolean,
    readonly createdAt: string,
    readonly updatedAt: string,
  ) {
    super(id);
  }

  static create(request: CreateProviderRequest): Provider {
    return new Provider(
      request.id,
      request.name,
      request.baseUrl,
      request.apiKeyEnv,
      request.sendSessionHeader,
      true,
      request.createdAt,
      request.createdAt,
    );
  }

  static fromPrimitives(primitives: ProviderPrimitives): Provider {
    return new Provider(
      ProviderId.fromValue(primitives.id),
      ProviderName.fromValue(primitives.name),
      ProviderBaseUrl.fromValue(primitives.baseUrl),
      ProviderApiKeyEnv.fromValue(primitives.apiKeyEnv),
      primitives.sendSessionHeader,
      primitives.active,
      primitives.createdAt,
      primitives.updatedAt,
    );
  }

  get name(): string {
    return this.nameVo.value;
  }

  get baseUrl(): string {
    return this.baseUrlVo.value;
  }

  get apiKeyEnv(): string {
    return this.apiKeyEnvVo.value;
  }

  update(changes: Partial<UpdateProviderChanges>, updatedAt: string): Provider {
    return new Provider(
      this.id,
      changes.name ?? this.nameVo,
      changes.baseUrl ?? this.baseUrlVo,
      changes.apiKeyEnv ?? this.apiKeyEnvVo,
      changes.sendSessionHeader ?? this.sendSessionHeader,
      changes.active ?? this.active,
      this.createdAt,
      updatedAt,
    );
  }

  deactivate(updatedAt: string): Provider {
    return this.update({ active: false }, updatedAt);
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
