/*
 * Copyright The OpenTelemetry Authors
 */

import type { BufferConfig } from '../../../types';
import { BatchLogRecordProcessorBase } from '../../../export/BatchLogRecordProcessorBase';

export class BatchLogRecordProcessor extends BatchLogRecordProcessorBase<BufferConfig> {
  protected onShutdown(): void {}
}
