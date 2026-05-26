/*
 * Copyright The OpenTelemetry Authors
 */
const testsContext = require.context('../browser', true, /test$/);
testsContext.keys().forEach(testsContext);

const srcContext = require.context('.', true, /src$/);
srcContext.keys().forEach(srcContext);
