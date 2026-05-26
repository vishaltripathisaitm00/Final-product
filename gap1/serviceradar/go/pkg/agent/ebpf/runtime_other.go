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
	"fmt"
	"runtime"
)

func (r *Runtime) Check(context.Context) CapabilityReport {
	report := baseReport(runtime.GOOS + "/" + runtime.GOARCH)
	if r == nil {
		r = DefaultRuntime()
	}
	if !r.config.Enabled {
		report.AddReason(ReasonConfigDisabled)
		return report
	}
	report.AddReason(ReasonUnsupportedOS)
	return report
}

func (r *Runtime) LoadCollection(ctx context.Context, spec CollectionSpec) (Collection, error) {
	if err := spec.validate(); err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if r == nil {
		r = DefaultRuntime()
	}
	if !r.config.Enabled {
		return nil, ErrRuntimeDisabled
	}
	report := r.Check(ctx)
	return nil, fmt.Errorf("%w: %s", ErrRuntimeUnavailable, report.Reasons[0])
}
