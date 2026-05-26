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
	"time"

	"github.com/carverauto/serviceradar/go/pkg/models"
)

// mockSweeper implements sweeper.SweepService for tests.
type mockSweeper struct {
	summary     *models.SweepSummary
	updateCount int
}

func (*mockSweeper) Start(_ context.Context) error {
	return nil
}

func (*mockSweeper) Stop() error {
	return nil
}

func (*mockSweeper) UpdateConfig(_ *models.Config) error {
	return nil
}

func (m *mockSweeper) GetStatus(_ context.Context) (*models.SweepSummary, error) {
	return m.summary, nil
}

func (*mockSweeper) GetScannerStats() *models.ScannerStats {
	return nil
}

func (m *mockSweeper) updateSummary(newSummary *models.SweepSummary) {
	if newSummary.LastSweep == m.summary.LastSweep {
		newSummary.LastSweep = time.Now().Unix()
	}

	m.summary = newSummary
	m.updateCount++
}
