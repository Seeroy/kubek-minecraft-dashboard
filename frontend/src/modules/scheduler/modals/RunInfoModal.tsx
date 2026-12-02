"use client";
import { useTranslation } from "@/shared/hooks/useTranslation";
import type { ModalProps } from "@/shared/types/modal.types";
import { Badge } from "@/shared/ui/badge";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Plate } from "@/shared/ui/plate";
import { ScheduledRunStatus, type IScheduledTask, type IScheduledTaskRun } from "@shared/types/scheduler.types";
import { AlertTriangle, Check, CircleSlash, Clock, Loader2 } from "lucide-react";
import { shortDateTime } from "../lib/look";
import { formatRunDuration } from "../lib/schedule";
import { RunTimeline } from "../ui/RunTimeline";

export interface RunInfoProps {
  run: IScheduledTaskRun;
  task?: IScheduledTask;
}

declare module "@/shared/types/modal-registry" {
  interface ModalRegistry {
    "scheduler/run-info": { props: RunInfoProps; result: void };
  }
}

export const runStatusLook = {
  [ScheduledRunStatus.SUCCESS]: { icon: Check, tone: "green" },
  [ScheduledRunStatus.FAILED]: { icon: AlertTriangle, tone: "red" },
  [ScheduledRunStatus.RUNNING]: { icon: Loader2, tone: "blue" },
  [ScheduledRunStatus.SKIPPED]: { icon: CircleSlash, tone: "gray" },
} as const;

export default function RunInfoModal({ isOpen, onClose, run, task }: ModalProps<void> & RunInfoProps) {
  const { t } = useTranslation("modules.scheduler");
  const status = runStatusLook[run.status];

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[680px]">
        <DialogHeader className="flex-row items-center gap-3">
          <Plate tone={status.tone}>
            <status.icon className={run.status === ScheduledRunStatus.RUNNING ? "animate-spin" : undefined} />
          </Plate>
          <div className="min-w-0">
            <DialogTitle className="truncate">{task?.name ?? t("runs.deletedTask")}</DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-2">
              {t(`status.${run.status}`)}
              <Badge variant="secondary">{t(`trigger.${run.triggeredBy}`)}</Badge>
              <span className="flex items-center gap-1 tabular-nums">
                <Clock className="size-3" />
                {shortDateTime(run.startedAt)} · {formatRunDuration(run.durationMs, t)}
              </span>
            </DialogDescription>
          </div>
        </DialogHeader>
        <DialogBody className="max-h-[70vh] overflow-y-auto scrollbar-thin">
          <RunTimeline run={run} task={task} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
