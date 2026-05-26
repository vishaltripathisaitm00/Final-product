#!/usr/bin/env bash
#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

# script to run all update scripts (except deps)
set -o errexit -o nounset -o pipefail

# cd to the repo root
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." &> /dev/null && pwd -P)"
cd "${REPO_ROOT}"

hack/make-rules/update/deps.sh
hack/make-rules/update/generated.sh
hack/make-rules/update/gofmt.sh
