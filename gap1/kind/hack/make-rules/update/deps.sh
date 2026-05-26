#!/usr/bin/env bash
#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

# Runs go mod tidy, go mod vendor, and then prunes vendor
#
# Usage:
#   deps.sh
set -o errexit -o nounset -o pipefail

# cd to the repo root and setup go
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." &> /dev/null && pwd -P)"
cd "${REPO_ROOT}"
source hack/build/setup-go.sh

# tidy all modules
go mod tidy

cd "${REPO_ROOT}/hack/tools"
go mod tidy

# NOTE: kindnetd is only built for linux and uses linux APIs
cd "${REPO_ROOT}/images/kindnetd"
GOOS=linux go mod tidy
