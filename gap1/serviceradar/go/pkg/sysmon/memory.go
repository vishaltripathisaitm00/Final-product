/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package sysmon

import (
	"context"
	"fmt"

	"github.com/shirou/gopsutil/v3/mem"
)

// CollectMemory gathers system memory metrics.
func CollectMemory(ctx context.Context) (*MemoryMetric, error) {
	vmStats, err := mem.VirtualMemoryWithContext(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to get virtual memory stats: %w", err)
	}

	metric := &MemoryMetric{
		UsedBytes:  vmStats.Used,
		TotalBytes: vmStats.Total,
	}

	// Get swap statistics
	swapStats, err := mem.SwapMemoryWithContext(ctx)
	if err == nil {
		metric.SwapUsedBytes = swapStats.Used
		metric.SwapTotalBytes = swapStats.Total
	}
	// Swap errors are non-fatal; some systems don't have swap

	return metric, nil
}
