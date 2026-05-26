/*
 * Copyright The OpenTelemetry Authors
 */

import { BatchSpanProcessorBase } from '../../../export/BatchSpanProcessorBase';
import type { BufferConfig } from '../../../types';

export class BatchSpanProcessor extends BatchSpanProcessorBase<BufferConfig> {
  protected onShutdown(): void {}
}
