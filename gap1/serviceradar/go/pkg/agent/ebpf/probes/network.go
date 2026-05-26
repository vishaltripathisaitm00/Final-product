/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package probes

import "github.com/cilium/ebpf"

const (
	NetworkConnectProgramName = "sr_network_connect"
	NetworkEventsMap          = "sr_network_events"

	NetworkAddressSize = 16

	AddressFamilyIPv4 uint32 = 2
	AddressFamilyIPv6 uint32 = 10
)

type NetworkEvent struct {
	TimestampNS uint64
	PID         uint32
	TID         uint32
	UID         uint32
	GID         uint32
	Family      uint32
	AddrLen     uint32
	Result      int32
	DestPort    [2]byte
	Pad         [2]byte
	DestAddr    [NetworkAddressSize]byte
}

func LoadNetworkSpec() (*ebpf.CollectionSpec, error) {
	return loadNetwork()
}
