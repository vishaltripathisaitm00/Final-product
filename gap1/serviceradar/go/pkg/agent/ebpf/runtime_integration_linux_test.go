//go:build linux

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
	"os"
	"testing"
	"time"

	"github.com/carverauto/serviceradar/go/pkg/agent/ebpf/probes"
)

const envAgentEBPFIntegration = "SERVICERADAR_AGENT_EBPF_INTEGRATION"

func TestRuntimeLoadsSelftestCollectionIntegration(t *testing.T) {
	if os.Getenv(envAgentEBPFIntegration) != "1" {
		t.Skipf("set %s=1 on a compatible Linux host to load the eBPF self-test collection", envAgentEBPFIntegration)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	runtime := NewRuntime(Config{
		Enabled:            true,
		BPFFSPath:          envOrDefault("SERVICERADAR_AGENT_EBPF_BPFFS_PATH", DefaultBPFFSPath),
		BTFPath:            envOrDefault("SERVICERADAR_AGENT_EBPF_BTF_PATH", DefaultBTFPath),
		CgroupPath:         envOrDefault("SERVICERADAR_AGENT_EBPF_CGROUP_PATH", DefaultCgroupPath),
		AllowMissingBTF:    os.Getenv("SERVICERADAR_AGENT_EBPF_ALLOW_MISSING_BTF") == "1",
		AllowMissingCgroup: os.Getenv("SERVICERADAR_AGENT_EBPF_ALLOW_MISSING_CGROUP") == "1",
	})

	report := runtime.Check(ctx)
	if !report.Available {
		t.Fatalf("eBPF runtime unavailable: reasons=%v details=%v", report.Reasons, report.Details)
	}

	collection, err := runtime.LoadCollection(
		ctx,
		StaticCollectionSpec("remoteaccess-selftest", probes.LoadSelftestSpec),
	)
	if err != nil {
		t.Fatalf("load self-test collection: %v", err)
	}
	defer func() {
		if err := collection.Close(context.Background()); err != nil {
			t.Fatalf("close self-test collection: %v", err)
		}
	}()
}

func envOrDefault(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
