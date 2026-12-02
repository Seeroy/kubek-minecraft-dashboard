"use client";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { cn } from "@/shared/lib/cn";
import { Plate } from "@/shared/ui/plate";
import { ScheduledRunStatus, type IRunStepLog, type IScheduledTask, type IScheduledTaskRun } from "@shared/types/scheduler.types";
import { Check, CircleSlash, CornerDownRight, Loader2, X } from "lucide-react";
import { STEP_LOOK } from "../lib/catalog";
import { describeStep } from "../lib/describe";
import { clockTime } from "../lib/look";
import { formatRunDuration } from "../lib/schedule";
import { findStep } from "../lib/tree";

const STATUS_ICON = {
  success: { icon: Check, className: "bg-success/14 text-success" },
  failed: { icon: X, className: "bg-danger/14 text-danger" },
  skipped: { icon: CircleSlash, className: "bg-secondary text-muted-foreground" },
} as const;

function StepEntry({ entry, task, last }: { entry: IRunStepLog; task?: IScheduledTask; last: boolean }) {
  const { t } = useTranslation("modules.scheduler");
  const look = STEP_LOOK[entry.type];
  const step = task ? findStep(task.steps, entry.stepId) : null;
  const status = STATUS_ICON[entry.status];
  return (
    <li className="relative grid grid-cols-[auto_minmax(0,1fr)] gap-3" style={{ paddingLeft: entry.depth * 22 }}>
      {/* Rail between status dots */}
      {!last && <span aria-hidden className="absolute top-7 bottom-0 w-px bg-border" style={{ left: entry.depth * 22 + 11 }} />}
      <span className={cn("relative z-1 grid size-[22px] place-items-center rounded-full", status.className)} title={t(`runInfo.stepStatus.${entry.status}`)}>
        <status.icon className="size-3" />
      </span>
      <div className="min-w-0 pb-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {entry.depth > 0 && <CornerDownRight className="size-3 text-muted-foreground" />}
          <Plate tone={look.tone} size="sm">
            <look.icon />
          </Plate>
          <b className="text-[13px] font-semibold">{t(`stepTypes.${entry.type}`)}</b>
          {entry.branch && (
            <span className={cn("rounded-sm px-1.5 py-px text-[10.5px] font-semibold uppercase", entry.branch === "then" ? "bg-success/14 text-success" : "bg-secondary text-muted-foreground")}>
              {t(entry.branch === "then" ? "runInfo.branchYes" : "runInfo.branchNo")}
            </span>
          )}
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {clockTime(entry.startedAt)} · {formatRunDuration(entry.durationMs, t)}
          </span>
        </div>
        {step && <div className="mt-0.5 truncate text-xs text-muted-foreground">{describeStep(step, t)}</div>}
        {entry.output && <pre className="mt-1.5 overflow-x-auto rounded-sm bg-code px-2 py-1.5 font-mono text-[11.5px] whitespace-pre-wrap text-code-foreground">{entry.output}</pre>}
        {entry.error && <pre className="mt-1.5 overflow-x-auto rounded-sm bg-danger/8 px-2 py-1.5 font-mono text-[11.5px] whitespace-pre-wrap text-danger">{entry.error}</pre>}
      </div>
    </li>
  );
}

/** Why the run started and what each step did */
export function RunTimeline({ run, task }: { run: IScheduledTaskRun; task?: IScheduledTask }) {
  const { t } = useTranslation("modules.scheduler");
  const log = run.log;
  const vars = Object.entries(log?.vars ?? {}).filter(([, value]) => value !== "");
  const running = run.status === ScheduledRunStatus.RUNNING;

  return (
    <div className="grid gap-4">
      {log?.reason && (
        <section className="grid gap-1.5">
          <div className="label-caps">{t("runInfo.reason")}</div>
          <div className="rounded-md border border-border bg-subtle px-3 py-2 font-mono text-[12px] break-words">{log.reason}</div>
        </section>
      )}

      {vars.length > 0 && (
        <section className="grid gap-1.5">
          <div className="label-caps">{t("runInfo.vars")}</div>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md border border-border bg-subtle px-3 py-2 text-[12px]">
            {vars.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="font-mono text-muted-foreground">{`{${key}}`}</dt>
                <dd className="truncate font-mono" title={value}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {log?.unmet && log.unmet.length > 0 && (
        <section className="grid gap-1.5">
          <div className="label-caps">{t("runInfo.unmet")}</div>
          <ul className="grid gap-1 rounded-md border border-border bg-subtle px-3 py-2 text-[12.5px]">
            {log.unmet.map((line) => (
              <li key={line} className="flex items-center gap-2">
                <X className="size-3 shrink-0 text-danger" />
                <span className="font-mono">{line}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {log && log.steps.length > 0 && (
        <section className="grid gap-2">
          <div className="label-caps">{t("runInfo.steps")}</div>
          <ol className="grid">
            {log.steps.map((entry, index) => (
              <StepEntry key={`${entry.stepId}-${index}`} entry={entry} task={task} last={index === log.steps.length - 1 && !running} />
            ))}
            {running && (
              <li className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="grid size-[22px] place-items-center rounded-full bg-primary/14 text-primary">
                  <Loader2 className="size-3 animate-spin" />
                </span>
                {t("runInfo.inProgress")}
              </li>
            )}
          </ol>
        </section>
      )}

      {!log?.steps.length && run.output && (
        <section className="grid gap-1.5">
          <div className="label-caps">{t("runInfo.output")}</div>
          <pre className="max-h-64 scrollbar-thin overflow-auto rounded-md bg-code p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-code-foreground">{run.output}</pre>
        </section>
      )}
      {/* A failed step already shows its error above */}
      {run.error && !log?.steps.some((entry) => entry.error === run.error) && (
        <section className="grid gap-1.5">
          <div className="label-caps text-danger">{t("runInfo.error")}</div>
          <pre className="max-h-64 scrollbar-thin overflow-auto rounded-md bg-danger/8 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-danger">{run.error}</pre>
        </section>
      )}
    </div>
  );
}
