"use client";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { cn } from "@/shared/lib/cn";
import { formatRelative } from "@/shared/lib/formatRelative";
import { Badge } from "@/shared/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/shared/ui/empty";
import { Panel } from "@/shared/ui/panel";
import { Spinner } from "@/shared/ui/spinner";
import { ScheduledRunStatus, type IScheduledTask, type IScheduledTaskRun } from "@shared/types/scheduler.types";
import { ChevronRight, History } from "lucide-react";
import { useState } from "react";
import { useTaskRunsByServer } from "../api/scheduler.queries";
import { runBadge, shortDateTime } from "../lib/look";
import { formatRunDuration } from "../lib/schedule";
import { RunTimeline } from "../ui/RunTimeline";

function RunRow({ run, task, open, onToggle }: { run: IScheduledTaskRun; task: IScheduledTask; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation("modules.scheduler");
  const { t: tc } = useTranslation("modules.components");
  const running = run.status === ScheduledRunStatus.RUNNING;
  const steps = run.log?.steps ?? [];
  const failed = steps.filter((s) => s.status === "failed").length;
  return (
    <li className="border-b border-border last:border-b-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-hover">
        <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <Badge variant={runBadge[run.status]} className="shrink-0">
          {running && <Spinner className="size-3" />}
          {t(`status.${run.status}`)}
        </Badge>
        <div className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{run.log?.reason ?? t(`trigger.${run.triggeredBy}`)}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {run.error ?? (steps.length ? t("history.stepsDone", steps.length, failed) : (run.output ?? ""))}
          </span>
        </div>
        <div className="hidden shrink-0 text-right sm:block">
          <span className="block text-[13px] tabular-nums">{shortDateTime(run.startedAt)}</span>
          <span className="block text-xs text-muted-foreground">
            {formatRelative(run.startedAt, tc("justNow"))} · {running ? "..." : formatRunDuration(run.durationMs, t)}
          </span>
        </div>
      </button>
      {open && (
        <div className="border-t border-border bg-subtle/50 px-4 py-4 sm:px-6">
          <RunTimeline run={run} task={task} />
        </div>
      )}
    </li>
  );
}

/** Runs of one task, each one opens into its step log */
export function TaskHistory({ serverId, task }: { serverId: string; task: IScheduledTask }) {
  const { t } = useTranslation("modules.scheduler");
  const runs = useTaskRunsByServer(serverId, { taskId: task.id });
  const items = runs.data?.items ?? [];
  // The newest run starts open
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  const current = openId === undefined ? items[0]?.id : openId;

  if (runs.isLoading) {
    return (
      <Panel className="grid place-items-center py-14">
        <Spinner />
      </Panel>
    );
  }

  if (!items.length) {
    return (
      <Empty className="rounded-lg border border-border bg-card py-14">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <History />
          </EmptyMedia>
          <EmptyTitle>{t("runs.empty.title")}</EmptyTitle>
          <EmptyDescription>{t("history.emptyHint")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <Panel>
      <ul>
        {items.map((run) => (
          <RunRow key={run.id} run={run} task={task} open={current === run.id} onToggle={() => setOpenId(current === run.id ? null : run.id)} />
        ))}
      </ul>
    </Panel>
  );
}
