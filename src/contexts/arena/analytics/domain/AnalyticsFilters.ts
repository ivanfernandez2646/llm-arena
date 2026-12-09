import { InvalidAnalyticsDateRange } from './InvalidAnalyticsDateRange';

export interface AnalyticsFiltersPrimitives {
  from: string | null;
  to: string | null;
  providerId: string | null;
  modelId: string | null;
}

export class AnalyticsFilters {
  private constructor(private readonly primitives: AnalyticsFiltersPrimitives) {}

  static create(primitives: AnalyticsFiltersPrimitives): AnalyticsFilters {
    if (primitives.from !== null && primitives.to !== null && primitives.from >= primitives.to) {
      throw new InvalidAnalyticsDateRange(
        `The analytics range requires from < to, received from ${primitives.from} and to ${primitives.to}`,
      );
    }
    return new AnalyticsFilters({ ...primitives });
  }

  get from(): string | null {
    return this.primitives.from;
  }

  get to(): string | null {
    return this.primitives.to;
  }

  get providerId(): string | null {
    return this.primitives.providerId;
  }

  get modelId(): string | null {
    return this.primitives.modelId;
  }

  toPrimitives(): AnalyticsFiltersPrimitives {
    return { ...this.primitives };
  }
}
