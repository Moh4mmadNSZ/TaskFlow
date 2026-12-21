import type { ReactNode } from "react";
import {
  Check,
  Columns3,
  Database,
  List,
  Loader2,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
} from "lucide-react";

import { ThemeIcon } from "../components/theme-toggle";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { useToast } from "../components/ui/toast";
import { useHealth } from "../hooks/use-tasks";
import { errorMessage } from "../lib/api";
import {
  usePreferences,
  type DefaultTaskView,
  type ThemePreference,
} from "../providers/preferences";
import { cn } from "../lib/utils";

const THEME_OPTIONS: {
  value: ThemePreference;
  title: string;
  description: string;
  icon: ReactNode;
}[] = [
  {
    value: "light",
    title: "Light",
    description: "Bright and crisp for daytime focus.",
    icon: <ThemeIcon theme="light" />,
  },
  {
    value: "dark",
    title: "Dark",
    description: "Low-glare colours for late sessions.",
    icon: <ThemeIcon theme="dark" />,
  },
  {
    value: "system",
    title: "System",
    description: "Follows your device appearance.",
    icon: <ThemeIcon theme="system" />,
  },
];

const VIEW_OPTIONS: {
  value: DefaultTaskView;
  title: string;
  description: string;
  icon: ReactNode;
}[] = [
  {
    value: "list",
    title: "List",
    description: "A scannable, paginated list with search and filters.",
    icon: <List className="h-4 w-4" aria-hidden="true" />,
  },
  {
    value: "board",
    title: "Board",
    description: "Kanban columns for To do, In progress, and Done.",
    icon: <Columns3 className="h-4 w-4" aria-hidden="true" />,
  },
];

function OptionButton({
  active,
  onClick,
  icon,
  title,
  description,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl border p-3.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        active
          ? "border-primary bg-accent/60 ring-1 ring-primary"
          : "bg-card hover:bg-muted/50",
      )}
    >
      <span
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border [&_svg]:h-4 [&_svg]:w-4",
          active
            ? "border-primary/30 bg-primary text-primary-foreground"
            : "bg-muted text-muted-foreground",
        )}
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
          {title}
          {active && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
        </span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      </span>
    </button>
  );
}

export function SettingsPage() {
  const { theme, setTheme, defaultView, setDefaultView, resetPreferences } = usePreferences();
  const { toast } = useToast();
  const health = useHealth();

  const apiBase = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
  const healthLabel = health.isPending
    ? "Checking connection…"
    : health.isSuccess
      ? "Connected"
      : "Unavailable";

  function handleReset() {
    resetPreferences();
    toast({
      title: "Preferences reset",
      description: "Theme and default view are back to their original settings.",
      variant: "success",
    });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 sm:space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
          Personalise TaskFlow and check how this workspace is connected.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>
            Choose how TaskFlow looks on this device. Your choice is saved in this browser and
            restored on your next visit.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div role="group" aria-label="Theme" className="grid gap-3 sm:grid-cols-3">
            {THEME_OPTIONS.map((option) => (
              <OptionButton
                key={option.value}
                active={theme === option.value}
                onClick={() => setTheme(option.value)}
                icon={option.icon}
                title={option.title}
                description={option.description}
              />
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Default task view</CardTitle>
          <CardDescription>
            Pick how the Tasks page opens. You can still switch between List and Board at any
            time.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div role="group" aria-label="Default task view" className="grid gap-3 sm:grid-cols-2">
            {VIEW_OPTIONS.map((option) => (
              <OptionButton
                key={option.value}
                active={defaultView === option.value}
                onClick={() => setDefaultView(option.value)}
                icon={option.icon}
                title={option.title}
                description={option.description}
              />
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            API connection
          </CardTitle>
          <CardDescription>
            The web client talks to the Go API, which stores tasks in SQLite on the server.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-3.5">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "h-2.5 w-2.5 rounded-full",
                  health.isPending
                    ? "animate-pulse bg-muted-foreground/50"
                    : health.isSuccess
                      ? "bg-success"
                      : "bg-destructive",
                )}
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-foreground">{healthLabel}</p>
                <p className="text-xs text-muted-foreground" role="status">
                  {health.isSuccess
                    ? health.data
                    : health.isError
                      ? errorMessage(health.error)
                      : "Contacting the health endpoint…"}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void health.refetch()}
              disabled={health.isFetching}
            >
              {health.isFetching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Refresh
            </Button>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border p-3.5">
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                API base URL
              </dt>
              <dd className="mt-1.5 break-all font-mono text-xs text-foreground">
                {apiBase || "Same origin (proxied via /api)"}
              </dd>
            </div>
            <div className="rounded-xl border p-3.5">
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Health endpoint
              </dt>
              <dd className="mt-1.5 break-all font-mono text-xs text-foreground">
                {(apiBase || "") + "/health"}
              </dd>
            </div>
          </dl>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Set <code className="rounded bg-muted px-1 py-0.5 font-mono">VITE_API_BASE_URL</code>{" "}
            at build time to point the client at a different API host.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Workspace &amp; data</CardTitle>
          <CardDescription>
            How this TaskFlow deployment is put together and what it does—and does not—protect.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-3 text-sm">
            <li className="flex items-start gap-3">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                <span className="font-medium text-foreground">Storage.</span>{" "}
                <span className="text-muted-foreground">
                  Tasks are persisted in a SQLite database managed by the Go API server.
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>
                <span className="font-medium text-foreground">Authentication.</span>{" "}
                <span className="text-muted-foreground">
                  Not enabled in this version. Deploy TaskFlow on a local machine or trusted
                  network, or put an authenticating proxy in front of it.
                </span>
              </span>
            </li>
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              Reset theme and default view preferences stored in this browser.
            </p>
            <Button variant="outline" size="sm" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset preferences
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
