/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package remoteaccess

import (
	"context"
	"errors"
	"testing"
)

func TestAdapterRegistryDispatchesByProtocol(t *testing.T) {
	t.Parallel()

	pty := newFakePTY()
	registry := NewAdapterRegistry()
	registry.Register(ProtocolKubernetes, func(_ context.Context, frame Frame) (PTY, error) {
		if frame.SessionID != desktopMediaTestSessionID {
			t.Fatalf("frame = %#v", frame)
		}
		return pty, nil
	})

	got, err := registry.Open(context.Background(), Frame{
		SessionID: desktopMediaTestSessionID,
		Protocol:  ProtocolKubernetes,
	})
	if err != nil {
		t.Fatalf("Open returned error: %v", err)
	}
	if got != pty {
		t.Fatalf("Open returned %#v, want %#v", got, pty)
	}
}

func TestAdapterRegistryDefaultsToSSHAndRejectsUnsupportedProtocols(t *testing.T) {
	t.Parallel()

	pty := newFakePTY()
	registry := NewAdapterRegistry()
	registry.Register(ProtocolSSH, func(context.Context, Frame) (PTY, error) {
		return pty, nil
	})

	got, err := registry.Open(context.Background(), Frame{SessionID: desktopMediaTestSessionID})
	if err != nil {
		t.Fatalf("Open returned error: %v", err)
	}
	if got != pty {
		t.Fatalf("default opener = %#v, want %#v", got, pty)
	}

	_, err = registry.Open(context.Background(), Frame{
		SessionID: desktopMediaTestSessionID,
		Protocol:  ProtocolDatabase,
	})
	if !errors.Is(err, ErrUnsupportedProtocolAdapter) {
		t.Fatalf("unsupported protocol error = %v, want %v", err, ErrUnsupportedProtocolAdapter)
	}
}

func TestAdapterRegistryOpenerIsManagerCompatible(t *testing.T) {
	t.Parallel()

	pty := newFakePTY()
	registry := NewAdapterRegistry()
	registry.Register(ProtocolApp, func(context.Context, Frame) (PTY, error) {
		return pty, nil
	})

	manager := NewManager(registry.Opener())
	sender := newFakeSender()

	manager.HandleFrame(context.Background(), Frame{
		SessionID: desktopMediaTestSessionID,
		Protocol:  ProtocolApp,
		FrameType: FrameTypeOpen,
	}, sender)

	ready := sender.nextFrame(t, FrameTypeReady)
	if ready.Protocol != ProtocolApp {
		t.Fatalf("ready protocol = %q, want %q", ready.Protocol, ProtocolApp)
	}
}
