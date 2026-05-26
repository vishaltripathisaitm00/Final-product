#!/bin/bash

#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

set -o errexit
set -o nounset
set -o pipefail
if [[ ! -f "/sys/fs/cgroup/cgroup.controllers" ]]; then
	echo 'ERROR: this script should not be called on cgroup v1 hosts' >&2
	exit 1
fi

# NOTE: we can't use `test -s` because cgroup.procs is not a regular file.
if grep -qv '^0$' /sys/fs/cgroup/cgroup.procs ; then
	echo 'ERROR: this script needs /sys/fs/cgroup/cgroup.procs to be empty (for writing the top-level cgroup.subtree_control)' >&2
	# So, this script needs to be called after launching systemd.
	# This script cannot be called from /usr/local/bin/entrypoint.
	exit 1
fi

ensure_subtree_control() {
	local group=$1
	# When cgroup.controllers is like "cpu cpuset memory io pids",
	# cgroup.subtree_control is written with "+cpu +cpuset +memory +io +pids" .
	sed -e 's/ / +/g' -e 's/^/+/' <"/sys/fs/cgroup/$group/cgroup.controllers" >"/sys/fs/cgroup/$group/cgroup.subtree_control"
}

# kubelet requires all the controllers (including hugetlb) in /sys/fs/cgroup/cgroup.controllers to be available in
# /sys/fs/cgroup/kubelet/cgroup.subtree_control.
#
# We need to update the top-level cgroup.subtree_controllers as well, because hugetlb is not present in the file by default.
ensure_subtree_control /
mkdir -p /sys/fs/cgroup/kubelet
ensure_subtree_control /kubelet
# again for kubelet.slice for systemd cgroup driver
mkdir -p /sys/fs/cgroup/kubelet.slice
ensure_subtree_control /kubelet.slice
