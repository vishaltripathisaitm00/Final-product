/*!
 * Copyright The OpenTelemetry Authors
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

const baseConfig = require('./karma.base');

module.exports = {
  ...baseConfig,
  frameworks: ['mocha-webworker'],

  files: [{
    pattern: 'test/index-webpack.worker.ts',
    included: false,
  }],
};
