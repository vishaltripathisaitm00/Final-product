#!/bin/bash

#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

# Usage: update-clusterrolebinding.sh [CONFIG_DIR]

CONFIG_DIR=$1

set -o errexit
set -o nounset
set -o pipefail

TMPFILE="/tmp/tmp_$$"

if [ ! -d "${TMPFILE}" ] 
then
    mkdir ${TMPFILE}
fi

kubectl kustomize ${CONFIG_DIR} -o ${TMPFILE}
for i in ${TMPFILE}/rbac.authorization.k8s.io*clusterrolebinding*.yaml; do kubectl auth reconcile -f $i; done
rm -rf ${TMPFILE}
