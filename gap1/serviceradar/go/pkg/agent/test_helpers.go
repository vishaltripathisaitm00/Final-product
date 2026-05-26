/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package agent

import (
	"github.com/carverauto/serviceradar/go/pkg/logger"
)

// createTestLogger creates a logger for testing
func createTestLogger() logger.Logger {
	return logger.NewTestLogger()
}
