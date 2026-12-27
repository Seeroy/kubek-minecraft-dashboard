import type { ViewStatus } from "@/modules/server/hooks/useServerMeta"
import { ServerStatus } from "@shared/types/server/server.types"
import { Moon } from "lucide-react"
import type * as React from "react"

import { cn } from "@/shared/lib/cn"

const statusColor: Record<ViewStatus, string> = {
  sleeping: "bg-card text-c-purple",
  [ServerStatus.RUNNING]: "bg-success",
  [ServerStatus.STOPPED]: "bg-muted-foreground/60",
  [ServerStatus.STARTING]: "bg-warn animate-blink",
  [ServerStatus.STOPPING]: "bg-c-orange animate-blink",
  [ServerStatus.CRASHED]: "bg-danger",
}

function StatusDot({
  status,
  className,
  ...props
}: React.ComponentProps<"span"> & { status: ViewStatus }) {
  return (
    <span
      data-slot="status-dot"
      data-status={status}
      className={cn("relative size-2 shrink-0 rounded-full", statusColor[status], className)}
      {...props}
    >
      {/* A dot can't tell sleeping from stopped, the moon can */}
      {status === "sleeping" && <Moon className="absolute -inset-0.5 size-[calc(100%+4px)] fill-current" />}
    </span>
  )
}

export { StatusDot }
