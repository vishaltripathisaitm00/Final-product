/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package agent

import (
	"context"

	"github.com/carverauto/serviceradar/go/pkg/config/kv"
	"github.com/carverauto/serviceradar/go/pkg/models"
	"github.com/carverauto/serviceradar/proto"
)

//go:generate mockgen -destination=mock_agent.go -package=agent github.com/carverauto/serviceradar/go/pkg/agent Service,SweepStatusProvider,KVStore,ObjectStore

// Service defines the interface for agent services that can be started, stopped, and configured.
type Service interface {
	Start(context.Context) error
	Stop(ctx context.Context) error
	Name() string
	UpdateConfig(config *models.Config) error // Added for dynamic config updates
}

// SweepStatusProvider is an interface for services that can provide sweep status.
type SweepStatusProvider interface {
	GetStatus(context.Context) (*proto.StatusResponse, error)
}

// SweepResultsProvider provides sweep results with sequence tracking.
type SweepResultsProvider interface {
	GetSweepResults(context.Context, string) (*proto.ResultsResponse, error)
	GetConfigHash() string
}

// SweepGroupConfigUpdater applies multi-group sweep configurations.
type SweepGroupConfigUpdater interface {
	UpdateSweepGroups(*SweepGroupsConfig) error
}

// KVStore defines the interface for key-value store operations.
// It embeds the shared configuration KV interface so agent stores remain compatible
// with the config loader while allowing optional extensions (e.g. PutIfAbsent).
type KVStore interface {
	kv.KVStore
}

// ObjectStore defines read access to the JetStream-backed object store.
type ObjectStore interface {
	DownloadObject(ctx context.Context, key string) ([]byte, error)
}
