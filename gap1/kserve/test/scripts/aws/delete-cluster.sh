#!/bin/bash

#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

# This shell script is used to delete a cluster.

set -o errexit
set -o nounset
set -o pipefail

EKS_CLUSTER_NAME="${CLUSTER_NAME}"

echo "Tearing down the cluster ${EKS_CLUSTER_NAME}"
eksctl delete cluster ${EKS_CLUSTER_NAME}
echo "Successfully tear down the cluster ${EKS_CLUSTER_NAME}"
