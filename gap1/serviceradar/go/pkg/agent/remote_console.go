/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package agent

import "github.com/carverauto/serviceradar/go/pkg/logger"

// remoteConsole* names are the provider-neutral control-stream runtime surface.
// The implementation still delegates to the Proxmox console manager while the
// plugin ABI and protocol remain backward-compatible.
type remoteConsolePTY = proxmoxConsolePTY
type remoteConsoleManager = proxmoxConsoleManager

var errRemoteConsoleBridgeUnavailable = errProxmoxConsoleBridgeUnavailable

func newRemoteConsoleManagerWithRoute(agentID string, gatewayID string, log logger.Logger) *remoteConsoleManager {
	return newProxmoxConsoleManagerWithRoute(agentID, gatewayID, log)
}
