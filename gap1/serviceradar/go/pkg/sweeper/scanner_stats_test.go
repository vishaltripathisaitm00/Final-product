/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package sweeper

import (
	"context"
	"testing"

	"github.com/carverauto/serviceradar/go/pkg/models"
	"github.com/carverauto/serviceradar/go/pkg/scan"
)

type statsCapabilityScanner struct {
	caps scan.ScannerCapabilities
}

func (s statsCapabilityScanner) Scan(context.Context, []models.Target) (<-chan models.Result, error) {
	results := make(chan models.Result)
	close(results)

	return results, nil
}

func (s statsCapabilityScanner) Stop() error {
	return nil
}

func (s statsCapabilityScanner) GetStats() scan.ScannerStats {
	return scan.ScannerStats{PacketsSent: 5}
}

func (s statsCapabilityScanner) Capabilities() scan.ScannerCapabilities {
	return s.caps
}

func TestGetScannerStatsLabelsRawSYNIPv4(t *testing.T) {
	t.Parallel()

	sweeper := &NetworkSweeper{
		tcpScanner: statsCapabilityScanner{
			caps: scan.ScannerCapabilities{RawSYNIPv4: true},
		},
	}

	stats := sweeper.GetScannerStats()
	if stats == nil {
		t.Fatal("expected scanner stats")
	}
	if stats.Protocol != scannerProtocolTCP {
		t.Fatalf("protocol = %q, want %s", stats.Protocol, scannerProtocolTCP)
	}
	if stats.AddressFamily != addressFamilyIPv4 {
		t.Fatalf("address family = %q, want %s", stats.AddressFamily, addressFamilyIPv4)
	}
	if stats.ScannerPath != scannerPathRawSYN {
		t.Fatalf("scanner path = %q, want %s", stats.ScannerPath, scannerPathRawSYN)
	}
	if stats.PacketsSent != 5 {
		t.Fatalf("packets sent = %d, want 5", stats.PacketsSent)
	}
}

func TestScannerStatsLabelsRawSYNDualStack(t *testing.T) {
	t.Parallel()

	addressFamily := scannerStatsAddressFamily(statsCapabilityScanner{
		caps: scan.ScannerCapabilities{RawSYNIPv4: true, RawSYNIPv6: true},
	})

	if addressFamily != addressFamilyDualStack {
		t.Fatalf("address family = %q, want %s", addressFamily, addressFamilyDualStack)
	}
}
