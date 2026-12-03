import Decimal from 'decimal.js-light';
import type { ProviderCostUnit } from '../../../domain/ProviderReportedCost';

Decimal.set({ precision: 64 });

export interface SseUsagePair {
  inputTokens: number;
  outputTokens: number;
}

export interface SseProviderCostCapture {
  amount: string;
  unit: ProviderCostUnit;
}

export interface SseStreamParserOptions {
  onTextDelta(delta: string): void;
  defaultCostUnit: ProviderCostUnit | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

const NUMBER_LIKE = /^\d+(\.\d+)?([eE][+-]?\d+)?$/;

function canonicalAmount(raw: unknown): string | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return null;
    }
    return canonicalize(new Decimal(raw));
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!NUMBER_LIKE.test(trimmed)) {
      return null;
    }
    return canonicalize(new Decimal(trimmed));
  }
  return null;
}

function canonicalize(value: Decimal): string {
  let canonical = value.toFixed();
  if (canonical.includes('.')) {
    canonical = canonical.replace(/0+$/, '').replace(/\.$/, '');
  }
  return canonical === '' || canonical === '-0' ? '0' : canonical;
}

export class SseStreamParser {
  private readonly decoder = new TextDecoder();
  private buffer = '';
  private readonly dataLines: string[] = [];
  private usagePair: SseUsagePair | null = null;
  private cost: SseProviderCostCapture | null = null;
  private done = false;

  constructor(private readonly options: SseStreamParserOptions) {}

  push(chunk: Uint8Array): void {
    this.buffer += this.decoder.decode(chunk, { stream: true });
    this.consumeLines(false);
  }

  finish(): void {
    this.buffer += this.decoder.decode();
    this.consumeLines(true);
    if (this.buffer.length > 0) {
      this.handleLine(this.buffer);
      this.buffer = '';
    }
    this.dispatchEvent();
  }

  get usage(): SseUsagePair | null {
    return this.usagePair;
  }

  get providerCost(): SseProviderCostCapture | null {
    return this.cost;
  }

  get sawDoneMarker(): boolean {
    return this.done;
  }

  private consumeLines(final: boolean): void {
    for (;;) {
      const newlineIndex = this.buffer.indexOf('\n');
      const carriageIndex = this.buffer.indexOf('\r');
      let index = -1;
      let terminatorLength = 1;
      if (carriageIndex !== -1 && (newlineIndex === -1 || carriageIndex < newlineIndex)) {
        // A trailing "\r" may be the first half of a "\r\n" split across chunks.
        if (carriageIndex === this.buffer.length - 1 && !final) {
          return;
        }
        index = carriageIndex;
        if (this.buffer[carriageIndex + 1] === '\n') {
          terminatorLength = 2;
        }
      } else if (newlineIndex !== -1) {
        index = newlineIndex;
      } else {
        return;
      }
      const line = this.buffer.slice(0, index);
      this.buffer = this.buffer.slice(index + terminatorLength);
      this.handleLine(line);
    }
  }

  private handleLine(line: string): void {
    if (line.startsWith(':')) {
      return;
    }
    if (line.length === 0) {
      this.dispatchEvent();
      return;
    }
    const colonIndex = line.indexOf(':');
    if (colonIndex === -1) {
      return;
    }
    const field = line.slice(0, colonIndex);
    let value = line.slice(colonIndex + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }
    if (field === 'data') {
      this.dataLines.push(value);
    }
  }

  private dispatchEvent(): void {
    if (this.dataLines.length === 0) {
      return;
    }
    const data = this.dataLines.join('\n');
    this.dataLines.length = 0;
    if (data === '[DONE]') {
      this.done = true;
      return;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (!isRecord(payload)) {
      return;
    }
    const choices = payload['choices'];
    if (Array.isArray(choices)) {
      for (const choice of choices) {
        if (!isRecord(choice) || !isRecord(choice['delta'])) {
          continue;
        }
        const content = (choice['delta'] as Record<string, unknown>)['content'];
        if (typeof content === 'string' && content.length > 0) {
          this.options.onTextDelta(content);
        }
      }
    }
    const usage = payload['usage'];
    if (isRecord(usage)) {
      this.readUsage(usage);
      this.readCost(usage);
    }
  }

  private readUsage(usage: Record<string, unknown>): void {
    const inputTokens = usage['prompt_tokens'];
    const outputTokens = usage['completion_tokens'];
    if (!isValidTokenCount(inputTokens) || !isValidTokenCount(outputTokens)) {
      return;
    }
    this.usagePair = { inputTokens, outputTokens };
  }

  private readCost(usage: Record<string, unknown>): void {
    const rawCost = usage['cost'];
    let amount: string | null = null;
    let unit = this.options.defaultCostUnit;
    if (typeof rawCost === 'number' || typeof rawCost === 'string') {
      amount = canonicalAmount(rawCost);
    } else if (isRecord(rawCost)) {
      amount = canonicalAmount(rawCost['amount']);
      const rawUnit = rawCost['unit'];
      if (rawUnit === 'usd' || rawUnit === 'credits') {
        unit = rawUnit;
      } else if (rawUnit !== undefined) {
        return;
      }
    } else {
      return;
    }
    if (amount === null || unit === null) {
      return;
    }
    this.cost = { amount, unit };
  }
}
