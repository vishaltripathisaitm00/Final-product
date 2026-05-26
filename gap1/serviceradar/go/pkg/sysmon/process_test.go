/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package sysmon

import "testing"

func TestLimitProcessInfos(t *testing.T) {
	infos := []processInfo{
		{pid: 1},
		{pid: 2},
		{pid: 3},
	}

	limited := limitProcessInfos(infos, 2)
	if len(limited) != 2 {
		t.Fatalf("expected 2 process infos, got %d", len(limited))
	}
	if limited[0].pid != 1 || limited[1].pid != 2 {
		t.Fatalf("unexpected limited process infos: %#v", limited)
	}
}

func TestLimitProcessInfosKeepsAllForNonPositiveLimit(t *testing.T) {
	infos := []processInfo{{pid: 1}, {pid: 2}}

	limited := limitProcessInfos(infos, 0)
	if len(limited) != len(infos) {
		t.Fatalf("expected all process infos, got %d", len(limited))
	}
}
