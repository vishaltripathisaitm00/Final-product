/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package probes

import "testing"

func TestLoadSelftestSpec(t *testing.T) {
	t.Parallel()

	spec, err := LoadSelftestSpec()
	if err != nil {
		t.Fatalf("LoadSelftestSpec() error = %v", err)
	}
	if spec.Programs[SelftestProgramName] == nil {
		t.Fatalf("self-test program %q missing from spec", SelftestProgramName)
	}
}

func TestLoadCommandSpec(t *testing.T) {
	t.Parallel()

	spec, err := LoadCommandSpec()
	if err != nil {
		t.Fatalf("LoadCommandSpec() error = %v", err)
	}
	if spec.Programs[CommandProgramName] == nil {
		t.Fatalf("command program %q missing from spec", CommandProgramName)
	}
	if spec.Maps[CommandEventsMap] == nil {
		t.Fatalf("command events map %q missing from spec", CommandEventsMap)
	}
	if spec.Maps[CommandLossesMap] == nil {
		t.Fatalf("command losses map %q missing from spec", CommandLossesMap)
	}
}

func TestLoadFileSpec(t *testing.T) {
	t.Parallel()

	spec, err := LoadFileSpec()
	if err != nil {
		t.Fatalf("LoadFileSpec() error = %v", err)
	}
	for _, programName := range []string{FileOpenatProgramName, FileAccessProgramName, FileFAccessatProgramName} {
		if spec.Programs[programName] == nil {
			t.Fatalf("file program %q missing from spec", programName)
		}
	}
	if spec.Maps[FileEventsMap] == nil {
		t.Fatalf("file events map %q missing from spec", FileEventsMap)
	}
	if spec.Maps[FileLossesMap] == nil {
		t.Fatalf("file losses map %q missing from spec", FileLossesMap)
	}
}

func TestLoadNetworkSpec(t *testing.T) {
	t.Parallel()

	spec, err := LoadNetworkSpec()
	if err != nil {
		t.Fatalf("LoadNetworkSpec() error = %v", err)
	}
	if spec.Programs[NetworkConnectProgramName] == nil {
		t.Fatalf("network program %q missing from spec", NetworkConnectProgramName)
	}
	if spec.Maps[NetworkEventsMap] == nil {
		t.Fatalf("network events map %q missing from spec", NetworkEventsMap)
	}
	if spec.Maps[NetworkLossesMap] == nil {
		t.Fatalf("network losses map %q missing from spec", NetworkLossesMap)
	}
}

func TestLossCounterHelpersRejectNilMap(t *testing.T) {
	t.Parallel()

	if _, err := ReadLossCounters(nil); err == nil {
		t.Fatal("ReadLossCounters(nil) error = nil")
	}
	if err := ResetLossCounters(nil); err == nil {
		t.Fatal("ResetLossCounters(nil) error = nil")
	}
}
