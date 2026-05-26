/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package remoteaccess

const (
	desktopTestTargetID            = "rdp-target-1"
	desktopTestAgentID             = "agent-1"
	remoteAccessTestGatewayID      = "gateway-1"
	desktopTestHost                = "windows.internal"
	desktopTestPassword            = "secret"
	desktopTestActorID             = "user-1"
	desktopTestBrokeredSecret      = "secretref:rdp/admin"
	remoteAccessTestOtherSessionID = "other-session"
	desktopTestExpiresUnix         = 4_102_444_800
	desktopTestCABundlePEM         = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----"
)

func validDesktopTarget() DesktopTarget {
	return DesktopTarget{
		TargetID: desktopTestTargetID,
		Protocol: ProtocolRDP,
		Route: DesktopRoute{
			SelectedAgentID: desktopTestAgentID,
		},
		Upstream: DesktopUpstream{
			Host: desktopTestHost,
			Port: DesktopDefaultRDPPort,
		},
		TLS: DesktopTLSPolicy{
			Mode: DesktopTLSModeVerify,
		},
		Credential: DesktopCredentialPolicy{
			Mode: DesktopCredentialModeMemoryUser,
		},
	}
}

func validDesktopMemoryGrant(sessionID string) *DesktopCredentialGrant {
	return &DesktopCredentialGrant{
		Mode:      DesktopCredentialModeMemoryUser,
		Username:  "alice",
		Password:  desktopTestPassword,
		ActorID:   desktopTestActorID,
		SessionID: sessionID,
		TargetID:  desktopTestTargetID,
		RouteID:   desktopTestAgentID,
	}
}
