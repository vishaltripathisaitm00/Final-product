/*
 * Copyright The OpenTelemetry Authors
 */

import type { OTLPExporterConfigBase } from '@opentelemetry/otlp-exporter-base';
import type {
  AggregationTemporality,
  AggregationSelector,
} from '@opentelemetry/sdk-metrics';

export interface OTLPMetricExporterOptions extends OTLPExporterConfigBase {
  temporalityPreference?:
    | AggregationTemporalityPreference
    | AggregationTemporality;
  aggregationPreference?: AggregationSelector;
}

export enum AggregationTemporalityPreference {
  DELTA,
  CUMULATIVE,
  LOWMEMORY,
}
