/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package cli

import (
	"errors"
	"fmt"
)

var (
	errConfigReadFailed      = errors.New("failed to read config file")
	errConfigMarshalFailed   = errors.New("failed to serialize config")
	errConfigWriteFailed     = errors.New("failed to write config file")
	errInvalidAuthFormat     = errors.New("invalid auth configuration format")
	errCoreAPIError          = errors.New("core API error")
	errEmptyPassword         = fmt.Errorf("password cannot be empty")
	errInvalidCost           = fmt.Errorf("cost must be a number between %d and %d", minCost, maxCost)
	errHashFailed            = fmt.Errorf("failed to generate hash")
	errRequiresFileAndHash   = errors.New("update-config requires -file and -admin-hash")
	errUpdatingConfig        = errors.New("failed to update config file")
	errRequiresGatewayFile   = errors.New("update-gateway requires -file")
	errUpdatingGatewayConfig = errors.New("failed to update gateway config file")
	errAgentNotFound         = errors.New("specified agent not found in gateway configuration")
	errUnsupportedAction     = errors.New("unsupported action (supported: add, remove)")
	errNoDefaultDetails      = errors.New("no default details for service type %s")
	errServiceTypeRequired   = errors.New("service type is required (use -type)")
	errCheckerNotFound       = errors.New("checker %s no found for agent %s")
	// ErrInvalidIPFormat indicates an invalid IP address format was provided.
	ErrInvalidIPFormat          = errors.New("invalid IP address format")
	ErrRootCAExists             = errors.New("root CA already exists")
	ErrInvalidIPAddress         = errors.New("invalid IP address")
	ErrSettingOwnership         = errors.New("failed to set ownership")
	ErrInvalidUIDGID            = errors.New("failed to get UID/GID for user")
	ErrChownFailed              = errors.New("failed to set file ownership")
	ErrCertNotFound             = errors.New("no existing certificate found")
	ErrDecodeCertPEM            = errors.New("failed to decode certificate PEM")
	ErrDecodeRootCAKeyPEM       = errors.New("failed to decode root CA key PEM")
	errCantExtractPassword      = errors.New("failed to extract password")
	errCoreURLRequired          = errors.New("core URL is required")
	errDownstreamSelectors      = errors.New("downstream registration requires at least one --selector")
	errDownstreamSPIFFEID       = errors.New("downstream registration requires --downstream-spiffe-id")
	errEdgePackageID            = errors.New("edge package id is required")
	errDownloadToken            = errors.New("edge package download token is required")
	errEnrollTokenRequired      = errors.New("enrollment token is required")
	errEdgeCommandRequired      = errors.New("edge command requires a resource (e.g. package)")
	errEdgePackageAction        = errors.New("edge package command requires an action (create, list, show, download, revoke, token)")
	errEdgePackageLabel         = errors.New("edge package label is required")
	errEdgeUnknownResource      = errors.New("unknown edge resource")
	errEdgeUnknownAction        = errors.New("unknown edge package action")
	errDurationNotPositive      = errors.New("duration must be positive")
	errInvalidOutputFormat      = errors.New("output must be text or json")
	errInvalidPackageFormat     = errors.New("format must be tar or json")
	errMetadataJSONInvalid      = errors.New("metadata-json must be valid JSON")
	errNATSTokenRequired        = errors.New("NATS bootstrap token is required")
	errAdminNatsCommandRequired = errors.New("admin nats command requires an action (generate-bootstrap-token, status, accounts)")
	errAdminNatsUnknownAction   = errors.New("unknown admin nats action")
	errUnknownAdminResource     = errors.New("unknown admin resource")
	errAdminResourceRequired    = errors.New("admin command requires a resource (e.g., nats)")
	errBootstrapMissingResult   = errors.New("bootstrap operator locally: missing result")
	errPlatformNoOperatorSeed   = errors.New("platform account requested but operator seed not available")
	errSystemAccountSeedReq     = errors.New("system account seed is required")
	errNATSConfigNotFound       = errors.New("NATS config not found")
	errNATSVerifyFailed         = errors.New("NATS bootstrap verification failed")
)

// ErrUnknownAdminResource returns a wrapped error for unknown admin resources.
func ErrUnknownAdminResource(resource string) error {
	return fmt.Errorf("%w: %s", errUnknownAdminResource, resource)
}
