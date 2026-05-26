/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package main

import (
	"errors"
	"flag"
	"log"
	"time"

	"github.com/carverauto/serviceradar/go/pkg/agent"
)

var errVersionRequired = errors.New("version is required")

func main() {
	if err := run(); err != nil {
		log.Fatalf("Fatal error: %v", err)
	}
}

func run() error {
	var (
		runtimeRoot      = flag.String("runtime-root", "", "ServiceRadar runtime root")
		version          = flag.String("version", "", "Target staged release version")
		commandID        = flag.String("command-id", "", "Command ID for activation result reporting")
		commandType      = flag.String("command-type", "agent.update_release", "Command type for activation result reporting")
		rollbackDeadline = flag.Duration("rollback-deadline", 3*time.Minute, "Rollback deadline after activation")
	)
	flag.Parse()

	if *version == "" {
		return errVersionRequired
	}

	return agent.ActivateStagedRelease(agent.ReleaseActivationConfig{
		RuntimeRoot:      *runtimeRoot,
		Version:          *version,
		CommandID:        *commandID,
		CommandType:      *commandType,
		RollbackDeadline: *rollbackDeadline,
	})
}
