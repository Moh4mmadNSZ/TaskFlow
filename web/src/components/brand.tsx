import { CheckSquare } from "lucide-react";
import { Link } from "react-router-dom";

import { cn } from "../lib/utils";

export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link
      to="/"
      aria-label="TaskFlow home"
      className={cn(
        "inline-flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <CheckSquare className="h-5 w-5" aria-hidden="true" />
      </span>
      {!compact && (
        <span className="text-[17px] font-semibold tracking-tight text-foreground">
          TaskFlow
        </span>
      )}
    </Link>
  );
}
