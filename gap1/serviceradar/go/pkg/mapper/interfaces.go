/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

//go:generate mockgen -destination=mock_mapper.go -package=mapper github.com/carverauto/serviceradar/go/pkg/mapper Mapper,Publisher

// Package mapper pkg/discovery/interfaces.go
package mapper

import "context"

// Mapper is the main interface for network discovery operations
type Mapper interface {
	// Start initializes and starts the discovery engine
	Start(ctx context.Context) error

	// Stop gracefully shuts down the discovery engine
	Stop(ctx context.Context) error

	// StartDiscovery initiates a discovery operation with the given parameters
	StartDiscovery(ctx context.Context, params *DiscoveryParams) (string, error)

	// GetDiscoveryStatus retrieves the status of a discovery operation
	GetDiscoveryStatus(ctx context.Context, discoveryID string) (*DiscoveryStatus, error)

	// GetDiscoveryResults retrieves the results of a completed discovery operation
	GetDiscoveryResults(ctx context.Context, discoveryID string, includeRawData bool) (*DiscoveryResults, error)

	// CancelDiscovery cancels an in-progress discovery operation
	CancelDiscovery(ctx context.Context, discoveryID string) error
}

// Publisher defines the interface for publishing discovered data to streams
type Publisher interface {
	// PublishDevice publishes a discovered device to the appropriate stream
	PublishDevice(ctx context.Context, device *DiscoveredDevice) error

	// PublishInterface publishes a discovered interface to the appropriate stream
	PublishInterface(ctx context.Context, iface *DiscoveredInterface) error

	// PublishTopologyLink publishes a discovered topology link to the appropriate stream
	PublishTopologyLink(ctx context.Context, link *TopologyLink) error
}
