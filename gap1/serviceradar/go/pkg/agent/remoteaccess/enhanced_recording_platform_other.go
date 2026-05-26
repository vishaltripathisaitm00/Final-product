//go:build !linux

/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package remoteaccess

// PlatformEnhancedRecordingAvailable reports whether host-event BPF tracing is
// available on this platform.
func PlatformEnhancedRecordingAvailable() bool {
	return false
}

// NewPlatformEnhancedRecorder returns nil on platforms without BPF support.
func NewPlatformEnhancedRecorder() EnhancedRecorder {
	return nil
}
