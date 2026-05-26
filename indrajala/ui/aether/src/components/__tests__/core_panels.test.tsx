import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ErrorBoundary from "../ErrorBoundary";
import { PermissionModeSelector } from "../PermissionModeSelector";
import { CommandBar } from "../CommandBar";

// Mock framer-motion to avoid animation delays or issues in test environments
vi.mock("framer-motion", async () => {
  const actual = await vi.importActual("framer-motion");
  return {
    ...actual,
    motion: {
      button: ({ children, whileHover, whileTap, ...props }: any) => (
        <button {...props}>{children}</button>
      ),
      span: ({ children, animate, ...props }: any) => (
        <span {...props}>{children}</span>
      ),
      div: ({ children, initial, animate, exit, ...props }: any) => (
        <div {...props}>{children}</div>
      ),
    },
    AnimatePresence: ({ children }: any) => <>{children}</>,
  };
});

// Mock icons
vi.mock("@/lib/icons", () => {
  return {
    I: {
      bolt: () => <span data-testid="bolt-icon">⚡</span>,
      oracle: () => <span data-testid="oracle-icon">🔮</span>,
      arrowRight: () => <span data-testid="arrow-icon">➔</span>,
    },
  };
});

// Mock react-router-dom
vi.mock("react-router-dom", () => {
  return {
    useNavigate: () => vi.fn(),
  };
});

// Mock store hooks
vi.mock("@/lib/store", () => {
  return {
    useToasts: vi.fn((fn) => fn({ push: vi.fn() })),
    useSelection: vi.fn((fn) => fn({ setCtx: vi.fn() })),
    useUI: vi.fn((fn) => fn({ setDrawer: vi.fn() })),
  };
});

// Mock api
vi.mock("@/lib/api", () => {
  return {
    api: {
      ask: vi.fn().mockResolvedValue({
        answer: "Simulated Narada Answer",
        provider: "openai",
        confidence: 0.95,
        wisdom: "Wisdom",
        command: "kubectl get pods",
      }),
    },
  };
});

describe("ErrorBoundary", () => {
  const ThrowsError = () => {
    throw new Error("Simulated Render Outage");
  };

  it("renders children without crashes normally", () => {
    render(
      <ErrorBoundary>
        <div data-testid="happy-child">Healthy Component</div>
      </ErrorBoundary>
    );

    expect(screen.getByTestId("happy-child")).toHaveTextContent("Healthy Component");
  });

  it("catches render errors and displays fallback UI", () => {
    // Suppress console.error during expected panic test
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <ThrowsError />
      </ErrorBoundary>
    );

    expect(screen.getByText("This view crashed")).toBeInTheDocument();
    expect(screen.getByText("Error: Simulated Render Outage")).toBeInTheDocument();

    spy.mockRestore();
  });

  it("resets boundary state when resetKey changes", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { rerender } = render(
      <ErrorBoundary resetKey="key-1">
        <ThrowsError />
      </ErrorBoundary>
    );

    expect(screen.getByText("This view crashed")).toBeInTheDocument();

    // Rerender with a new key and healthy child
    rerender(
      <ErrorBoundary resetKey="key-2">
        <div data-testid="recovered">Recovered View</div>
      </ErrorBoundary>
    );

    // Now it should show the healthy recovered view
    expect(screen.getByTestId("recovered")).toHaveTextContent("Recovered View");

    spy.mockRestore();
  });
});

describe("PermissionModeSelector", () => {
  it("renders current permission mode indicator", () => {
    render(<PermissionModeSelector value="plan" onChange={() => {}} />);
    expect(screen.getByText("Plan")).toBeInTheDocument();
  });

  it("opens drop-down popover menu on click", () => {
    render(<PermissionModeSelector value="auto" onChange={() => {}} />);
    const button = screen.getByRole("button");
    
    // Popover is closed initially
    expect(screen.queryByText("Agent autonomy")).not.toBeInTheDocument();

    // Click to open
    fireEvent.click(button);

    // Popover is open
    expect(screen.getByText("Agent autonomy")).toBeInTheDocument();
    expect(screen.getByText("Plan mode")).toBeInTheDocument();
    expect(screen.getAllByText("Auto").length).toBeGreaterThan(0);
    expect(screen.getByText("Full access")).toBeInTheDocument();
  });

  it("calls onChange when selecting a new permission mode", () => {
    const handleChange = vi.fn();
    render(<PermissionModeSelector value="auto" onChange={handleChange} />);
    
    const button = screen.getByRole("button");
    fireEvent.click(button);

    // Select Full Access
    const fullAccessButton = screen.getByText("Full access").closest("button");
    expect(fullAccessButton).toBeInTheDocument();
    
    fireEvent.click(fullAccessButton!);
    expect(handleChange).toHaveBeenCalledWith("full_access");
  });
});

describe("CommandBar", () => {
  const mockMetrics = {
    p95Ms: 120,
    totals: {
      platforms: 3,
      sessions: 42,
      events24h: 1500,
    },
  };

  it("renders offline status correctly", () => {
    render(<CommandBar metrics={undefined} online={false} />);
    expect(screen.getByText("API · OFFLINE")).toBeInTheDocument();
  });

  it("renders online status and metrics correctly", () => {
    render(<CommandBar metrics={mockMetrics as any} online={true} />);
    expect(screen.getByText("API · OK")).toBeInTheDocument();
    expect(screen.getByText("↯ 120ms p95")).toBeInTheDocument();
    expect(screen.getByText("Platforms 3")).toBeInTheDocument();
    expect(screen.getByText("Sessions 42")).toBeInTheDocument();
    expect(screen.getByText("Events 1500")).toBeInTheDocument();
  });

  it("allows typing in the prompt quick ask input field", () => {
    render(<CommandBar metrics={mockMetrics as any} online={true} />);
    const input = screen.getByPlaceholderText("Quick ask Nārada… (Enter)") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "How do I restart deployment?" } });
    expect(input.value).toBe("How do I restart deployment?");
  });

  it("toggles live web search mode state when globe is clicked", () => {
    render(<CommandBar metrics={mockMetrics as any} online={true} />);
    const globeButton = screen.getByTitle("Web Search Egress Mode");
    expect(globeButton).not.toHaveClass("text-emerald-500");

    // Click it to toggle search mode
    fireEvent.click(globeButton);
    expect(globeButton).toHaveClass("text-emerald-500");
  });
});
