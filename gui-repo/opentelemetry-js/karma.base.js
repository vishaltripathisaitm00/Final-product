/*!
 * Copyright The OpenTelemetry Authors
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

module.exports = {
  listenAddress: 'localhost',
  hostname: 'localhost',
  browsers: ['ChromeHeadless'],
  frameworks: ['mocha'],
  coverageReporter: {
    type : 'json',
    subdir: '.',
    dir : 'coverage/'
  },
  reporters: ['spec', 'coverage'],
  files: ['test/index-webpack.ts'],
  preprocessors: {
    'test/index-webpack*.ts': ['webpack']
  },
  webpackMiddleware: { noInfo: true }
};
