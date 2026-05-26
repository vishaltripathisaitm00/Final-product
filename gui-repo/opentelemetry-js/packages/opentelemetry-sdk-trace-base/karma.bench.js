/*
 * Copyright The OpenTelemetry Authors
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

const karmaWebpackConfig = require('../../karma.webpack');
const karmaBaseConfig = require('../../karma.base');

module.exports = config => {
  config.set(
    Object.assign({}, karmaBaseConfig, {
      webpack: karmaWebpackConfig,
      files: ['test/browser/**/*.bench.ts'],
      preprocessors: {
        'test/browser/**/*.bench.ts': ['webpack'],
      },
      browserNoActivityTimeout: 120000,
    })
  );
};
