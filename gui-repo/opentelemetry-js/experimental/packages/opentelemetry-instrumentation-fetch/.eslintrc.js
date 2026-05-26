/*
 * Copyright The OpenTelemetry Authors
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

module.exports = {
  env: {
    mocha: true,
    commonjs: true,
    browser: true,
  },
  ...require('../../../eslint.base.js'),
};
