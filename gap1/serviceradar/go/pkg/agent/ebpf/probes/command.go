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
	CommandProgramName = "sr_command_execve"
	CommandEventsMap   = "sr_command_events"

	CommandPathSize = 256
	CommandArgSize  = 128
	CommandMaxArgs  = 8
)

type CommandEvent struct {
	TimestampNS uint64
	PID         uint32
	TID         uint32
	UID         uint32
	GID         uint32
	Argc        uint32
	Result      int32
	Path        [CommandPathSize]byte
	Argv        [CommandMaxArgs][CommandArgSize]byte
}

func LoadCommandSpec() (*ebpf.CollectionSpec, error) {
	return loadCommand()
}
