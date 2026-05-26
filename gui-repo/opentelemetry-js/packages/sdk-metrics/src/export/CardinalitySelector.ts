/*
 * Copyright The OpenTelemetry Authors
 */

import type { InstrumentType } from './MetricData';

/**
 * Cardinality Limit selector based on metric instrument types.
 */
export type CardinalitySelector = (instrumentType: InstrumentType) => number;
