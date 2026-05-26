#!/bin/bash

#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

# INIT
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
source "${SCRIPT_DIR}/../common.sh"
# INIT END

install() {
    local os=$(detect_os)
    local arch=$(detect_arch)
    local binary_name="kind-${os}-${arch}"
    local download_url="https://github.com/kubernetes-sigs/kind/releases/download/${KIND_VERSION}/${binary_name}"

    log_info "Installing Kind ${KIND_VERSION} for ${os}/${arch}..."

    if [[ -x "${BIN_DIR}/kind" ]]; then
        local current_version=$("${BIN_DIR}/kind" version 2>/dev/null | awk 'match($0, /v[0-9.]+/) {print substr($0, RSTART, RLENGTH)}')
        if [[ -n "$current_version" ]] && version_gte "$current_version" "$KIND_VERSION"; then
            log_info "Kind ${current_version} is already installed in ${BIN_DIR} (>= ${KIND_VERSION})"
            return 0
        fi
        [[ -n "$current_version" ]] && log_info "Upgrading Kind from ${current_version} to ${KIND_VERSION}..."
    fi

    local temp_dir=$(mktemp -d)
    local temp_file="${temp_dir}/kind"

    if command -v wget &>/dev/null; then
        wget -q "${download_url}" -O "${temp_file}"
    elif command -v curl &>/dev/null; then
        curl -sL "${download_url}" -o "${temp_file}"
    else
        log_error "Neither wget nor curl is available" >&2
        rm -rf "${temp_dir}"
        exit 1
    fi

    if [[ ! -f "${temp_file}" ]]; then
        log_error "kind binary not downloaded" >&2
        rm -rf "${temp_dir}"
        exit 1
    fi

    chmod +x "${temp_file}"

    if [[ -w "${BIN_DIR}" ]]; then
        mv "${temp_file}" "${BIN_DIR}/kind"
    else
        sudo mv "${temp_file}" "${BIN_DIR}/kind"
    fi

    rm -rf "${temp_dir}"

    log_success "Successfully installed Kind ${KIND_VERSION} to ${BIN_DIR}/kind"
    "${BIN_DIR}/kind" version
}

install
