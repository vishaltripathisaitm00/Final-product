#!/usr/bin/env bash
#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

# hack script for running a kind e2e
# must be run with a kubernetes checkout in $PWD (IE from the checkout)
# Usage: SKIP="ginkgo skip regex" FOCUS="ginkgo focus regex" kind-e2e.sh

set -o errexit -o nounset -o pipefail -o xtrace

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"

# our exit handler (trap)
cleanup() {
  # remove our tempdir, this needs to be last, or it will prevent kind delete
  [[ -n "${TMP_DIR:-}" ]] && rm -rf "${TMP_DIR:?}"
}

# install kind to a tempdir GOPATH from this script's kind checkout
install_kind() {
  mkdir -p "${TMP_DIR}/bin"
  make -C "${REPO_ROOT}" install INSTALL_PATH="${TMP_DIR}/bin"
  export PATH="${TMP_DIR}/bin:${PATH}"
}

main() {
  # create temp dir and setup cleanup
  TMP_DIR=$(mktemp -d)
  trap cleanup INT TERM EXIT

  # install kind
  install_kind

  # build kubernetes / e2e test
  "${REPO_ROOT}/hack/ci/e2e-k8s.sh"
}

main
