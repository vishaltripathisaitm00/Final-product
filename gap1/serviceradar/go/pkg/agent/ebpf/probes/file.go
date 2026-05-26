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
	FileOpenatProgramName    = "sr_file_openat"
	FileAccessProgramName    = "sr_file_access"
	FileFAccessatProgramName = "sr_file_faccessat"
	FileEventsMap            = "sr_file_events"

	FilePathSize = 256

	FileOperationOpen   uint32 = 1
	FileOperationAccess uint32 = 2
)

type FileEvent struct {
	TimestampNS uint64
	PID         uint32
	TID         uint32
	UID         uint32
	GID         uint32
	Operation   uint32
	Flags       uint32
	Result      int32
	Path        [FilePathSize]byte
}

func LoadFileSpec() (*ebpf.CollectionSpec, error) {
	return loadFile()
}
