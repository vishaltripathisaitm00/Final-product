/*
 * Copyright The OpenTelemetry Authors
 */
import { runTestsWithSemconvStabilityLevels } from './helper';
import { GrpcInstrumentation } from '../src';

const instrumentation = new GrpcInstrumentation();
instrumentation.enable();
instrumentation.disable();

import '@grpc/grpc-js';

describe('#grpc-js', () => {
  runTestsWithSemconvStabilityLevels(instrumentation, 'grpc', 12346);
});
