#!/bin/bash

#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

# The script is used to deploy knative and kserve, and run e2e tests.

set -o errexit
set -o nounset
set -o pipefail

echo "Starting E2E queue proxy extension tests ..."
source python/kserve/.venv/bin/activate
pushd test/e2e >/dev/null
  pytest --log-level=INFO qpext
popd
