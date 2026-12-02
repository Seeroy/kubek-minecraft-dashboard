"use client";
import { useNotifications } from "@/modules/notifications";
import { useStreamerMask } from "@/shared/hooks/useStreamerMode";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { useAccess } from "@/shared/lib/access";
import { cn } from "@/shared/lib/cn";
import { formatRelative } from "@/shared/lib/formatRelative";
import { confirmDialog } from "@/shared/modals";
import { Button } from "@/shared/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/shared/ui/empty";
import { Panel } from "@/shared/ui/panel";
import { Plate } from "@/shared/ui/plate";
import { Switch } from "@/shared/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { AccessArea } from "@shared/access/areas";
import { ScheduledRunStatus, StepType, TriggerType, type IScheduledTask } from "@shared/types/scheduler.types";
import { CalendarClock, Pencil, Play, Plus, Trash2 } from "lucide-react";
import {
  useDeleteScheduledTaskMutation,
  useRunNowMutation,
  useToggleScheduledTaskMutation,
} from "../api/scheduler.queries";
import { STEP_LOOK, TRIGGER_LOOK } from "../lib/catalog";
import { describeStep, describeTriggers } from "../lib/describe";
import { shortDateTime } from "../lib/look";
import { countSteps } from "../lib/tree";

interface TasksPanelProps {
  serverId: string;
  tasks: IScheduledTask[] | undefined;
  onEdit: (task: IScheduledTask) => void;
  onCreate: () => void;
}

const LAST_RUN_DOT: Record<ScheduledRunStatus, string> = {
  [ScheduledRunStatus.SUCCESS]: "bg-success",
  [ScheduledRunStatus.FAILED]: "bg-danger",
  [ScheduledRunStatus.RUNNING]: "bg-primary",
  [ScheduledRunStatus.SKIPPED]: "bg-muted-foreground",
};

export function TasksPanel({ serverId, tasks = [], onEdit, onCreate }: TasksPanelProps) {
  const { t } = useTranslation("modules.scheduler");
  const { t: tc } = useTranslation("modules.components");
  const { notify } = useNotifications();
  const mask = useStreamerMask();
  const removeMutation = useDeleteScheduledTaskMutation(serverId);
  const toggleMutation = useToggleScheduledTaskMutation(serverId);
  const runMutation = useRunNowMutation(serverId);
  const canWrite = useAccess([AccessArea.SCHEDULER, "write"], serverId);
  const canDelete = useAccess([AccessArea.SCHEDULER, "manage"], serverId);

  const relative = (timestamp: number) => formatRelative(timestamp, tc("justNow"));

  const runNow = (task: IScheduledTask) => {
    notify({ type: "info", title: t("toasts.started", task.name) });
    runMutation.mutate(task.id);
  };

  const toggle = async (task: IScheduledTask) => {
    await toggleMutation.mutateAsync(task.id);
    notify({ type: "info", title: t(task.enabled ? "toasts.disabled" : "toasts.enabled", task.name) });
  };

  const remove = async (task: IScheduledTask) => {
    const ok = await confirmDialog({
      title: t("confirmDelete.title", task.name),
      description: t("confirmDelete.description"),
      confirmText: t("confirmDelete.confirm"),
      cancelText: t("confirmDelete.cancel"),
      variant: "destructive",
      icon: Trash2,
    });
    if (!ok) return;
    await removeMutation.mutateAsync(task.id);
    notify({ type: "success", title: t("toasts.deleted") });
  };

  if (tasks.length === 0) {
    return (
      <Empty className="rounded-lg border border-border bg-card py-14">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarClock />
          </EmptyMedia>
          <EmptyTitle>{t("tasks.empty.title")}</EmptyTitle>
          <EmptyDescription>{t("tasks.empty.description")}</EmptyDescription>
        </EmptyHeader>
        {canWrite && (
          <EmptyContent>
            <Button onClick={onCreate}>
              <Plus />
              {t("create")}
            </Button>
          </EmptyContent>
        )}
      </Empty>
    );
  }

  return (
    <Panel>
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>{t("headers.name")}</TableHead>
            <TableHead className="hidden w-64 @3xl/table:table-cell">{t("headers.triggers")}</TableHead>
            <TableHead className="hidden w-36 @3xl/table:table-cell">{t("headers.nextRun")}</TableHead>
            <TableHead className="hidden w-36 @4xl/table:table-cell">{t("headers.lastRun")}</TableHead>
            <TableHead className="w-16">{t("headers.enabled")}</TableHead>
            <TableHead className="w-28" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.map((task) => {
            const first = task.steps[0];
            const look = first ? STEP_LOOK[first.type] : STEP_LOOK[StepType.WAIT];
            const total = countSteps(task.steps);
            const summary = first ? describeStep(first, t) : "";
            const rest = total - 1;
            const events = task.triggers.filter((trigger) => trigger.type !== TriggerType.SCHEDULE);
            return (
              <TableRow
                key={task.id}
                className={cn("h-[60px] cursor-pointer transition-opacity", !task.enabled && "opacity-55 hover:opacity-85")}
                onClick={() => onEdit(task)}
              >
                <TableCell>
                  <div className="flex min-w-0 items-center gap-3">
                    <Plate tone={look.tone} title={first ? t(`stepTypes.${first.type}`) : undefined}>
                      <look.icon />
                    </Plate>
                    <div className="min-w-0">
                      <b className="block truncate font-semibold">{task.name}</b>
                      <span className="block truncate text-xs text-muted-foreground">
                        {first && `${t(`stepTypes.${first.type}`)}: ${mask.text(summary)}`}
                        {rest > 0 && <span className="ml-1.5 text-muted-foreground/80">{t("tasks.moreSteps", rest)}</span>}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden @3xl/table:table-cell">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {events.slice(0, 3).map((trigger) => {
                      const TriggerIcon = TRIGGER_LOOK[trigger.type].icon;
                      return <TriggerIcon key={trigger.id} className="size-3.5 shrink-0 text-muted-foreground" />;
                    })}
                    <span className="truncate font-medium">{describeTriggers(task, t)}</span>
                  </span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">
                    {task.conditions.items.length ? t("tasks.withConditions", task.conditions.items.length) : (task.timezone ?? t("tasks.serverTime"))}
                  </span>
                </TableCell>
                <TableCell className="hidden @3xl/table:table-cell">
                  {task.enabled && task.nextRunAt ? (
                    <>
                      <span className="block font-medium tabular-nums">{shortDateTime(task.nextRunAt)}</span>
                      <span className="block text-xs text-muted-foreground">{relative(task.nextRunAt)}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">{task.enabled && events.length ? t("tasks.onEvent") : "—"}</span>
                  )}
                </TableCell>
                <TableCell className="hidden @4xl/table:table-cell">
                  {task.lastRunAt && task.lastRunStatus ? (
                    <>
                      <span className="flex items-center gap-1.5" title={task.lastRunError ?? undefined}>
                        <i className={cn("size-2 rounded-full", LAST_RUN_DOT[task.lastRunStatus])} />
                        {t(`status.${task.lastRunStatus}`)}
                      </span>
                      <span className="block text-xs text-muted-foreground">{relative(task.lastRunAt)}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">{t("tasks.neverRan")}</span>
                  )}
                </TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Switch
                    checked={task.enabled}
                    disabled={!canWrite || toggleMutation.isPending}
                    onCheckedChange={() => void toggle(task)}
                    aria-label={t("tasks.toggle")}
                  />
                </TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end gap-0.5">
                    {canWrite && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-success hover:text-success"
                          title={t("tasks.runNow")}
                          aria-label={t("tasks.runNow")}
                          onClick={() => runNow(task)}
                        >
                          <Play />
                        </Button>
                        <Button variant="ghost" size="icon-sm" title={t("tasks.edit")} aria-label={t("tasks.edit")} onClick={() => onEdit(task)}>
                          <Pencil />
                        </Button>
                      </>
                    )}
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="hover:bg-danger/10 hover:text-danger"
                        title={t("tasks.delete")}
                        aria-label={t("tasks.delete")}
                        onClick={() => void remove(task)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Panel>
  );
}
