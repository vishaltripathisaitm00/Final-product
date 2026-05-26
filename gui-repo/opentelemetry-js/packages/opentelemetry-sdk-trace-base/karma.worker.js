/*
 * Copyright The OpenTelemetry Authors
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

const karmaWebpackConfig = require('../../karma.webpack');
const karmaBaseConfig = require('../../karma.worker');

module.exports = config => {
  config.set(
    Object.assign({}, karmaBaseConfig, {
      webpack: karmaWebpackConfig,
      files: [
        {
          pattern: 'test/browser/index-webpack.worker.ts',
          included: false,
        },
      ],
      preprocessors: { 'test/browser/index-webpack.worker.ts': ['webpack'] },
    })
  );
};
