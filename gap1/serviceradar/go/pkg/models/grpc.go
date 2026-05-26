/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package models

type ServiceRole string

const (
	RoleGateway      ServiceRole = "gateway"  // Client and Server
	RoleAgent       ServiceRole = "agent"   // Server only
	RoleCore        ServiceRole = "core"    // Server only
	RoleKVStore     ServiceRole = "kv"      // Server only
	RoleDataService ServiceRole = "datasvc" // Client and Server (NATS + gRPC)
	RoleChecker     ServiceRole = "checker" // Server only (for SNMP checkers)
	RoleSync        ServiceRole = "sync"    // Client and Server (gateway)
)

type TLSConfig struct {
	CertFile     string `json:"cert_file"`
	KeyFile      string `json:"key_file"`
	CAFile       string `json:"ca_file"`
	ClientCAFile string `json:"client_ca_file"`
}

// SecurityConfig holds common security configuration.
type SecurityConfig struct {
	Mode           SecurityMode `json:"mode"`
	CertDir        string       `json:"cert_dir"`
	ServerName     string       `json:"server_name,omitempty"`
	Role           ServiceRole  `json:"role"`
	TLS            TLSConfig    `json:"tls"`
	TrustDomain    string       `json:"trust_domain,omitempty"`     // For SPIFFE
	ServerSPIFFEID string       `json:"server_spiffe_id,omitempty"` // Expected SPIFFE ID when acting as client
	WorkloadSocket string       `json:"workload_socket,omitempty"`  // For SPIFFE
}

// SecurityMode defines the type of security to use.
type SecurityMode string

const (
	SecurityModeMTLS   SecurityMode = "mtls"
	SecurityModeSPIFFE SecurityMode = "spiffe"
	SecurityModeNone   SecurityMode = "none"
)
