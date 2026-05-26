#!/usr/bin/env bash
#

# Note: This script is sourced.

export TERM=linux
export PATH=/run/state/bin:${PATH}
export KUBECONFIG=/etc/kubernetes/admin.conf
alias k=kubectl
