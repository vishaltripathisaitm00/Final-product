//go:build !linux

/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package ebpf

import (
	"context"
	"testing"
)

func TestRuntimeCheckReportsUnsupportedOSWhenEnabled(t *testing.T) {
	t.Parallel()

	report := NewRuntime(Config{Enabled: true}).Check(context.Background())

	if report.Available {
		t.Fatalf("report should be unavailable: %#v", report)
	}
	if !report.HasReason(ReasonUnsupportedOS) {
		t.Fatalf("report missing reason %q: %#v", ReasonUnsupportedOS, report)
	}
}
