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
	"time"

	"github.com/carverauto/serviceradar/go/pkg/models"
)

//go:generate mockgen -destination=mock_sweeper.go -package=sweeper github.com/carverauto/serviceradar/go/pkg/sweeper Sweeper,ResultProcessor,Store,Reporter,SweepService,KVStore,ObjectStore,DeviceRegistryService

// ResultProcessor defines how to process and aggregate sweep results.
type ResultProcessor interface {
	// Process takes a Result and updates internal state.
	Process(result *models.Result) error

	// GetSummary returns the current summary of all processed results.
	GetSummary(ctx context.Context) (*models.SweepSummary, error)
}

// Sweeper defines the main interface for network sweeping.
type Sweeper interface {
	// Start begins periodic sweeping based on configuration
	Start(context.Context) error

	// Stop gracefully stops sweeping
	Stop() error

	// GetResults retrieves sweep results based on filter
	GetResults(context.Context, *models.ResultFilter) ([]models.Result, error)

	// GetConfig returns current sweeper configuration
	GetConfig() models.Config

	// UpdateConfig updates sweeper configuration
	UpdateConfig(*models.Config) error
}

// Store defines storage operations for sweep results.
type Store interface {
	// SaveResult persists a single scan result
	SaveResult(context.Context, *models.Result) error

	// GetResults retrieves results matching the filter
	GetResults(context.Context, *models.ResultFilter) ([]models.Result, error)

	// GetSweepSummary gets the latest sweep summary
	GetSweepSummary(context.Context) (*models.SweepSummary, error)

	// PruneResults removes results older than given duration
	PruneResults(context.Context, time.Duration) error
}

// Reporter defines how to report sweep results.
type Reporter interface {
	// Report sends a summary somewhere (e.g., to a core service)
	Report(context.Context, *models.SweepSummary) error
}

// SweepService combines scanning, storage, and reporting.
type SweepService interface {
	// Start begins periodic sweeping
	Start(context.Context) error
	// Stop gracefully stops sweeping
	Stop() error
	// GetStatus returns current sweep status
	GetStatus(context.Context) (*models.SweepSummary, error)
	// UpdateConfig updates service configuration
	UpdateConfig(*models.Config) error
	// GetScannerStats returns aggregated scanner statistics (optional, may return nil)
	GetScannerStats() *models.ScannerStats
}

type KVStore interface {
	Get(ctx context.Context, key string) (value []byte, found bool, err error)
	Watch(ctx context.Context, key string) (<-chan []byte, error)
}

type ObjectStore interface {
	DownloadObject(ctx context.Context, key string) ([]byte, error)
}
