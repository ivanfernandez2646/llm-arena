import { RequiredStringValueObject } from '../../shared/domain/RequiredStringValueObject';
import { InvalidProviderUrl } from './InvalidProviderUrl';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

// Absolute URL; HTTPS outside the explicit local-development exception
// (docs/domain-model.md §2.1, docs/persistence.md §3.1).
export class ProviderBaseUrl extends RequiredStringValueObject {
  protected constructor(value: string) {
    super(value);

    let url: URL;
    try {
      url = new URL(this.value);
    } catch {
      throw new InvalidProviderUrl(`${new.target.name} must be an absolute URL`);
    }

    if (url.protocol !== 'https:' && !isLocalHttp(url)) {
      throw new InvalidProviderUrl(`${new.target.name} must use HTTPS outside local development`);
    }
  }

  static fromValue(value: string): ProviderBaseUrl {
    return new ProviderBaseUrl(value);
  }
}

function isLocalHttp(url: URL): boolean {
  return url.protocol === 'http:' && LOCAL_HOSTNAMES.has(url.hostname);
}
