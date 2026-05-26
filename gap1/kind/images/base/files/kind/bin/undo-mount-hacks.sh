#!/bin/bash

#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

set -o errexit
set -o nounset
set -o pipefail

# don't run on cgroups v2
if [[ -f "/sys/fs/cgroup/cgroup.controllers" ]]; then
    exit 0
fi

# on cgroups v1 we want to undo bind mounting over this to hide misc
# see entrypoint
umount /proc/cgroups || true
