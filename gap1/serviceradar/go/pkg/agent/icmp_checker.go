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
	"encoding/json"
	"fmt"
	"time"

	"github.com/carverauto/serviceradar/go/pkg/logger"
	"github.com/carverauto/serviceradar/go/pkg/models"
	"github.com/carverauto/serviceradar/go/pkg/scan"
	"github.com/carverauto/serviceradar/proto"
)

const (
	defaultICMPSweeperTimeout   = 5 * time.Second
	defaultICMPSweeperRateLimit = 1000
)

func NewICMPChecker(host string, log logger.Logger) (*ICMPChecker, error) {
	scanner, err := scan.NewICMPSweeper(defaultICMPSweeperTimeout, defaultICMPSweeperRateLimit, log)
	if err != nil {
		return nil, fmt.Errorf("failed to create ICMP scanner: %w", err)
	}

	return &ICMPChecker{Host: host, scanner: scanner, logger: log}, nil
}

func NewICMPCheckerWithDeviceID(host, deviceID string, log logger.Logger) (*ICMPChecker, error) {
	scanner, err := scan.NewICMPSweeper(defaultICMPSweeperTimeout, defaultICMPSweeperRateLimit, log)
	if err != nil {
		return nil, fmt.Errorf("failed to create ICMP scanner: %w", err)
	}

	return &ICMPChecker{Host: host, DeviceID: deviceID, scanner: scanner, logger: log}, nil
}

func (p *ICMPChecker) Check(ctx context.Context, req *proto.StatusRequest) (isAccessible bool, statusMsg json.RawMessage) {
	target := models.Target{Host: p.Host, Mode: models.ModeICMP}

	resultChan, err := p.scanner.Scan(ctx, []models.Target{target})
	if err != nil {
		return false, jsonError(fmt.Sprintf("ICMP scan failed: %v", err))
	}

	var result models.Result

	for r := range resultChan {
		result = r
		break
	}

	resp := ICMPResponse{
		Host:         p.Host,
		ResponseTime: result.RespTime.Nanoseconds(),
		PacketLoss:   result.PacketLoss,
		Available:    result.Available,
		AgentID:      req.AgentId,
		GatewayID:     req.GatewayId,
		DeviceID:     p.DeviceID,
	}

	data, err := json.Marshal(resp)
	if err != nil {
		p.logger.Error().Err(err).Msg("failed to marshal ICMP response")
		return false, jsonError(fmt.Sprintf("Failed to marshal response: %v", err))
	}

	return result.Available, data
}

func (p *ICMPChecker) Close(_ context.Context) error {
	return p.scanner.Stop()
}
