/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package mtr

import "testing"

func TestProtocol_String(t *testing.T) {
	t.Parallel()

	tests := []struct {
		proto Protocol
		want  string
	}{
		{ProtocolICMP, "icmp"},
		{ProtocolUDP, "udp"},
		{ProtocolTCP, "tcp"},
		{Protocol(99), "unknown"},
	}

	for _, tt := range tests {
		if got := tt.proto.String(); got != tt.want {
			t.Errorf("Protocol(%d).String() = %q, want %q", tt.proto, got, tt.want)
		}
	}
}

func TestParseProtocol(t *testing.T) {
	t.Parallel()

	tests := []struct {
		input string
		want  Protocol
	}{
		{"icmp", ProtocolICMP},
		{"udp", ProtocolUDP},
		{"tcp", ProtocolTCP},
		{"", ProtocolICMP},
		{"garbage", ProtocolICMP},
	}

	for _, tt := range tests {
		if got := ParseProtocol(tt.input); got != tt.want {
			t.Errorf("ParseProtocol(%q) = %d, want %d", tt.input, got, tt.want)
		}
	}
}

func TestDefaultOptions(t *testing.T) {
	t.Parallel()

	opts := DefaultOptions("example.com")

	if opts.Target != "example.com" {
		t.Errorf("Target = %q, want example.com", opts.Target)
	}

	if opts.MaxHops != DefaultMaxHops {
		t.Errorf("MaxHops = %d, want %d", opts.MaxHops, DefaultMaxHops)
	}

	if opts.ProbesPerHop != DefaultProbesPerHop {
		t.Errorf("ProbesPerHop = %d, want %d", opts.ProbesPerHop, DefaultProbesPerHop)
	}

	if opts.Protocol != ProtocolICMP {
		t.Errorf("Protocol = %d, want ProtocolICMP", opts.Protocol)
	}

	if !opts.DNSResolve {
		t.Error("DNSResolve should default to true")
	}
}
