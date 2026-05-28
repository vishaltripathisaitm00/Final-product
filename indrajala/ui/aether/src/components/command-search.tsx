"use client";

/* INDRAJALA Command Palette — AI-native, backend-aware.
   Cmd+K to open. Searches across cards, agents, routes, and ships
   "actions" that the swarm can act on (create card, summon agent, etc). */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Command as CommandPrimitive } from "cmdk";
import { motion } from "framer-motion";
import {
  Search,
  LayoutDashboard,
  Layers,
  Bot,
  ShieldCheck,
  Beaker,
  Cpu,
  BookOpen,
  Brain,
  Bell,
  Settings,
  Activity,
  Plus,
  Sparkles,
  Command as CommandIcon,
  type LucideIcon,
} from "lucide-react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCards, useAgents } from "@/lib/api";
import { Badge } from "@/components/ui/badge";

/* ── cmdk primitives styled to INDRAJALA ─────────────────────── */

const Command = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive>
>(({ className, ...props }, ref) => (
  <CommandPrimitive
    ref={ref}
    className={cn(
      "flex h-full w-full flex-col overflow-hidden rounded-2xl bg-transparent",
      className
    )}
    {...props}
  />
));
Command.displayName = CommandPrimitive.displayName;

const CommandInput = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Input>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Input>
>(({ className, ...props }, ref) => (
  <div className="flex items-center gap-3 border-b px-4 py-3" cmdk-input-wrapper="">
    <Search className="size-4 text-muted-foreground shrink-0" />
    <CommandPrimitive.Input
      ref={ref}
      className={cn(
        "flex h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
    <kbd className="hidden sm:inline-flex items-center gap-1 rounded border bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
      esc
    </kbd>
  </div>
));
CommandInput.displayName = CommandPrimitive.Input.displayName;

const CommandList = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.List>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.List
    ref={ref}
    className={cn("max-h-[420px] overflow-y-auto overflow-x-hidden p-1.5", className)}
    {...props}
  />
));
CommandList.displayName = CommandPrimitive.List.displayName;

const CommandEmpty = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Empty>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Empty>
>((props, ref) => (
  <CommandPrimitive.Empty
    ref={ref}
    className="py-10 text-center text-sm text-muted-foreground"
    {...props}
  />
));
CommandEmpty.displayName = CommandPrimitive.Empty.displayName;

const CommandGroup = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Group>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Group>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Group
    ref={ref}
    className={cn(
      "overflow-hidden p-1 text-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.18em] [&_[cmdk-group-heading]]:text-muted-foreground",
      className
    )}
    {...props}
  />
));
CommandGroup.displayName = CommandPrimitive.Group.displayName;

const CommandItem = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Item>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Item
    ref={ref}
    className={cn(
      "relative flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none transition-colors",
      "data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground",
      "data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
      className
    )}
    {...props}
  />
));
CommandItem.displayName = CommandPrimitive.Item.displayName;

/* ── Static command registry ────────────────────────────────── */

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  kbd?: string;
}

const NAV: NavItem[] = [
  { label: "Dashboard",     href: "/dashboard",     icon: LayoutDashboard, kbd: "G D" },
  { label: "Cards",         href: "/cards",         icon: Layers,          kbd: "G C" },
  { label: "Agents",        href: "/agents",        icon: Bot,             kbd: "G A" },
  { label: "Approvals",     href: "/approvals",     icon: ShieldCheck,     kbd: "G H" },
  { label: "Sandbox",       href: "/sandbox",       icon: Beaker,          kbd: "G S" },
  { label: "Models",        href: "/models",        icon: Cpu,             kbd: "G M" },
  { label: "Knowledge",     href: "/knowledge",     icon: BookOpen,        kbd: "G K" },
  { label: "Learning",      href: "/learning",      icon: Brain,           kbd: "G L" },
  { label: "Activity",      href: "/activity",      icon: Activity         },
  { label: "Notifications", href: "/notifications", icon: Bell             },
  { label: "Settings",      href: "/settings",      icon: Settings,        kbd: "G ," },
];

interface ActionItem {
  label: string;
  shortcut?: string;
  icon: LucideIcon;
  run: (router: ReturnType<typeof useRouter>) => void;
}

const ACTIONS: ActionItem[] = [
  {
    label: "New incident card",
    shortcut: "N C",
    icon: Plus,
    run: (router) => router.push("/cards?new=1"),
  },
  {
    label: "Ask the swarm",
    shortcut: "?",
    icon: Sparkles,
    run: () => {
      // Placeholder: in production this opens an inline AI chat panel
      console.log("ask-the-swarm");
    },
  },
];

/* ── Main components ────────────────────────────────────────── */

export function CommandSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const cards = useCards();
  const agents = useAgents();

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-2xl p-0 overflow-hidden border-0 z-4 shadow-2xl"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <motion.div
          initial={{ opacity: 0, y: -6, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          <Command shouldFilter>
            <CommandInput placeholder="Search cards, agents, or ask the swarm…" autoFocus />
            <CommandList>
              <CommandEmpty>No results. Try a different query.</CommandEmpty>

              {/* Quick actions */}
              <CommandGroup heading="Actions">
                {ACTIONS.map((a) => {
                  const Icon = a.icon;
                  return (
                    <CommandItem
                      key={a.label}
                      onSelect={() => {
                        a.run(router);
                        onOpenChange(false);
                      }}
                    >
                      <Icon className="size-3.5 text-primary" />
                      <span className="flex-1">{a.label}</span>
                      {a.shortcut && (
                        <kbd className="font-mono text-[10px] text-muted-foreground border rounded px-1.5 py-0.5">
                          {a.shortcut}
                        </kbd>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>

              {/* Navigate */}
              <CommandGroup heading="Navigate">
                {NAV.map((n) => {
                  const Icon = n.icon;
                  return (
                    <CommandItem key={n.href} onSelect={() => go(n.href)}>
                      <Icon className="size-3.5 text-muted-foreground" />
                      <span className="flex-1">{n.label}</span>
                      {n.kbd && (
                        <kbd className="font-mono text-[10px] text-muted-foreground border rounded px-1.5 py-0.5">
                          {n.kbd}
                        </kbd>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>

              {/* Cards (live from backend) */}
              {(cards.data?.cards?.length ?? 0) > 0 && (
                <CommandGroup heading={`Cards (${cards.data?.cards?.length ?? 0})`}>
                  {(cards.data?.cards ?? []).slice(0, 8).map((c) => (
                    <CommandItem
                      key={c.id}
                      onSelect={() => go(`/cards/${c.id}`)}
                      value={`card ${c.title} ${c.affected_service ?? ""}`}
                    >
                      <Layers className="size-3.5 text-muted-foreground" />
                      <span className="flex-1 truncate">{c.title}</span>
                      <Badge
                        variant="outline"
                        className="text-[9px] font-mono uppercase h-4 px-1.5"
                        style={{
                          borderColor:
                            c.severity === "critical" ? "var(--destructive)" :
                            c.severity === "high"     ? "var(--warning)" :
                                                        "var(--border)",
                        }}
                      >
                        {c.severity}
                      </Badge>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {/* Agents */}
              {(agents.data?.agents?.length ?? 0) > 0 && (
                <CommandGroup heading="Agents">
                  {(agents.data?.agents ?? []).map((a) => (
                    <CommandItem
                      key={a.role}
                      onSelect={() => go("/agents")}
                      value={`agent ${a.role}`}
                    >
                      <Bot className="size-3.5 text-muted-foreground" />
                      <span className="flex-1">{a.role}</span>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
                        {a.status}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>

            {/* Footer hint */}
            <div className="border-t px-3 py-2 flex items-center justify-between text-[10px] text-muted-foreground bg-muted/30">
              <span className="flex items-center gap-1.5">
                <CommandIcon className="size-3" />
                <span>INDRAJĀLA command palette</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <kbd className="font-mono border rounded px-1">↑↓</kbd> navigate
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="font-mono border rounded px-1">↵</kbd> open
                </span>
              </span>
            </div>
          </Command>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}

/* ── Search trigger (pill in site header) ───────────────────── */

export function SearchTrigger({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg border bg-card/40 hover:bg-card/70 px-3 py-1.5 text-sm text-muted-foreground transition-colors group"
    >
      <Search className="size-3.5 group-hover:text-foreground transition-colors" />
      <span className="hidden sm:inline">Search or ask the swarm…</span>
      <span className="sm:hidden">Search…</span>
      <kbd className="ml-auto hidden md:inline-flex items-center gap-0.5 rounded border bg-muted px-1.5 py-0.5 text-[10px] font-mono">
        <span className="text-[11px]">⌘</span>K
      </kbd>
    </button>
  );
}
