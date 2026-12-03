import type { ErrorCategoryValue } from './ErrorCategory';
import type { ProviderCostUnit } from './ProviderReportedCost';

export interface ChatCompletionsRequest {
  baseUrl: string;
  apiKeyEnv: string;
  model: string;
  prompt: string;
  sendSessionHeader: boolean;
  benchmarkId: string;
  timeoutMs: number;
  providerCostUnit: ProviderCostUnit | null;
  onProgress?: (text: string) => void;
}

export interface GatewayUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface GatewayProviderCost {
  amount: string;
  unit: ProviderCostUnit;
}

export interface GatewayStreamSuccess {
  ok: true;
  text: string | null;
  ttftMs: number | null;
  totalMs: number;
  firstTextAtMs: number | null;
  endedAtMs: number;
  usage: GatewayUsage | null;
  providerCost: GatewayProviderCost | null;
}

export interface GatewayStreamFailure {
  ok: false;
  category: ErrorCategoryValue;
  message: string | null;
  httpStatus: number | null;
  requestId: string | null;
  text: string | null;
  ttftMs: number | null;
  totalMs: number | null;
  usage: GatewayUsage | null;
  providerCost: GatewayProviderCost | null;
}

export type StreamResult = GatewayStreamSuccess | GatewayStreamFailure;

export interface ChatCompletionsGateway {
  execute(request: ChatCompletionsRequest): Promise<StreamResult>;
}
