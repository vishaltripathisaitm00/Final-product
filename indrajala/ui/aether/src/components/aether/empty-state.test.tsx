import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmptyState } from "./empty-state";

vi.mock("framer-motion", () => ({
  motion: new Proxy({}, {
    get: (_target, prop) => {
      const Tag = ["p", "span"].includes(String(prop)) ? "p" : "div";
      // eslint-disable-next-line react/display-name
      return ({ children, ...rest }: Record<string, unknown>) => {
        const { initial, animate, exit, transition, whileHover, whileTap, ...domProps } = rest;
        void initial; void animate; void exit; void transition; void whileHover; void whileTap;
        return <Tag {...(domProps as React.HTMLAttributes<HTMLElement>)}>{children as React.ReactNode}</Tag>;
      };
    },
  }),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/lib/apple-motion", () => ({
  springs: { gentle: {}, medium: {}, swift: {} },
}));

describe("EmptyState component", () => {
  it("renders title and description", () => {
    render(<EmptyState title="No items found" description="Try adding something." />);
    expect(screen.getByText("No items found")).toBeInTheDocument();
    expect(screen.getByText("Try adding something.")).toBeInTheDocument();
  });

  it("renders primary action button and fires onClick", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <EmptyState
        title="Empty"
        primaryAction={{ label: "Add item", onClick }}
      />
    );
    const btn = screen.getByRole("button", { name: "Add item" });
    await user.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("does not render secondary button if not provided", () => {
    render(<EmptyState title="Empty" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders both action buttons when both provided", () => {
    render(
      <EmptyState
        title="Empty"
        primaryAction={{ label: "Primary", onClick: vi.fn() }}
        secondaryAction={{ label: "Secondary", onClick: vi.fn() }}
      />
    );
    expect(screen.getByRole("button", { name: "Primary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Secondary" })).toBeInTheDocument();
  });
});
