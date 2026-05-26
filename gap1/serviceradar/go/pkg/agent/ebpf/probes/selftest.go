/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package probes

import "github.com/cilium/ebpf"

const SelftestProgramName = "sr_selftest_exec"

func LoadSelftestSpec() (*ebpf.CollectionSpec, error) {
	return loadSelftest()
}
