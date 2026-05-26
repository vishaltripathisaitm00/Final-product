#!/usr/bin/env bash
set -euo pipefail

have_cmd() {
  command -v "$1" >/dev/null 2>&1
}

if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  if have_cmd sudo; then
    SUDO="sudo"
  else
    echo "This script needs root privileges (sudo not found)." >&2
    exit 1
  fi
else
  SUDO=""
fi

if [ -f /etc/os-release ]; then
  . /etc/os-release
else
  echo "Unsupported OS: /etc/os-release not found." >&2
  exit 1
fi

needs_install=0
for cmd in cmake pkg-config cc c++; do
  if ! have_cmd "$cmd"; then
    needs_install=1
    break
  fi
done

if [ "$needs_install" -eq 0 ]; then
  echo "System build prerequisites already installed."
  exit 0
fi

install_apt() {
  $SUDO apt-get update
  $SUDO DEBIAN_FRONTEND=noninteractive apt-get install -y \
    build-essential \
    cmake \
    pkg-config \
    libssl-dev \
    zlib1g-dev \
    libsasl2-dev \
    libzstd-dev \
    liblz4-dev
}

install_dnf() {
  $SUDO dnf install -y \
    gcc \
    gcc-c++ \
    make \
    cmake \
    pkgconf-pkg-config \
    openssl-devel \
    zlib-devel \
    cyrus-sasl-devel \
    libzstd-devel \
    lz4-devel
}

install_pacman() {
  $SUDO pacman -Sy --noconfirm \
    base-devel \
    cmake \
    pkgconf \
    openssl \
    zlib \
    cyrus-sasl \
    zstd \
    lz4
}

case "${ID:-}" in
  ubuntu|debian)
    install_apt
    ;;
  fedora)
    install_dnf
    ;;
  rhel|centos|rocky|almalinux)
    install_dnf
    ;;
  arch)
    install_pacman
    ;;
  *)
    case "${ID_LIKE:-}" in
      *debian*)
        install_apt
        ;;
      *fedora*|*rhel*)
        install_dnf
        ;;
      *arch*)
        install_pacman
        ;;
      *)
        echo "Unsupported distro (${ID:-unknown}). Install manually: cmake pkg-config librdkafka dev headers." >&2
        exit 1
        ;;
    esac
    ;;
esac

echo "System dependencies installed successfully."
