/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package agent

import (
	"errors"
)

var (
	errInvalidDuration        = errors.New("invalid duration")
	errSweepConfigNil         = errors.New("sweep config is nil")
	errSweepRunnerUnavailable = errors.New("sweep runner unavailable")
	errSweepGroupIDRequired   = errors.New("sweep_group_id is required")
	errSweepGroupNotFound     = errors.New("sweep group not found")

	// KV.
	errDataServiceUnavailable = errors.New("data service unavailable")
)
