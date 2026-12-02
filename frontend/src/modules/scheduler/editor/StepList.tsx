"use client";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { Plate } from "@/shared/ui/plate";
import { StepType, type ConditionStep, type SchedulerStep } from "@shared/types/scheduler.types";
import { Reorder, useDragControls } from "framer-motion";
import { Copy, GripVertical, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { STEP_LOOK } from "../lib/catalog";
import { describeStep } from "../lib/describe";
import type { Branch, ListRef } from "../lib/tree";

export interface StepListActions {
  edit: (step: SchedulerStep) => void;
  duplicate: (id: string) => void;
  remove: (id: string) => void;
  add: (ref: ListRef) => void;
  reorder: (ref: ListRef, next: SchedulerStep[]) => void;
  taskName: (id: string) => string | undefined;
  readOnly: boolean;
}

function BranchBox({ step, branch, actions }: { step: ConditionStep; branch: Branch; actions: StepListActions }) {
  const { t } = useTranslation("modules.scheduler.editor");
  const list = step[branch];
  const ref = { parentId: step.id, branch };
  const yes = branch === "then";
  return (
    <div className={cn("grid min-w-0 content-start gap-2 rounded-md border-l-2 bg-subtle p-3", yes ? "border-l-success" : "border-l-border")}>
      <div>
        <div className={cn("text-[11px] font-semibold tracking-wide uppercase", yes ? "text-success" : "text-muted-foreground")}>{t(yes ? "branchYes" : "branchNo")}</div>
        <div className="text-xs text-muted-foreground">{t(yes ? "branchYesHint" : "branchNoHint")}</div>
      </div>
      {list.length ? <StepList steps={list} listRef={ref} actions={actions} nested /> : <p className="text-xs text-muted-foreground/80">{t("branchEmpty")}</p>}
      {!actions.readOnly && (
        <Button type="button" variant="ghost" size="sm" className="justify-self-start text-muted-foreground" onClick={() => actions.add(ref)}>
          <Plus />
          {t(yes ? "addToYes" : "addToNo")}
        </Button>
      )}
    </div>
  );
}

function StepRow({ step, index, actions, nested }: { step: SchedulerStep; index: number; actions: StepListActions; nested?: boolean }) {
  const { t } = useTranslation("modules.scheduler");
  const controls = useDragControls();
  const look = STEP_LOOK[step.type];
  const isCondition = step.type === StepType.CONDITION;

  return (
    <Reorder.Item
      value={step}
      dragListener={false}
      dragControls={controls}
      as="li"
      className={cn("list-none rounded-lg border border-border bg-card", nested ? "shadow-none" : "shadow-card")}
    >
      <div className="flex min-h-14 items-center gap-2.5 px-2.5 py-2 sm:gap-3 sm:px-3">
        {!actions.readOnly && (
          <button
            type="button"
            aria-label={t("editor.drag")}
            title={t("editor.drag")}
            className="grid h-8 w-5 shrink-0 cursor-grab touch-none place-items-center rounded-sm text-muted-foreground/70 hover:text-foreground active:cursor-grabbing"
            onPointerDown={(e) => controls.start(e)}
          >
            <GripVertical className="size-4" />
          </button>
        )}
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-muted-foreground tabular-nums">{index + 1}</span>
        <Plate tone={look.tone}>
          <look.icon />
        </Plate>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <b className="truncate font-semibold">{t(`stepTypes.${step.type}`)}</b>
            {step.continueOnError && (
              <span title={t("editor.continueOnError")} className="text-muted-foreground">
                <ShieldAlert className="size-3.5" />
              </span>
            )}
          </div>
          <span className={cn("block truncate text-xs text-muted-foreground", (step.type === StepType.COMMAND || step.type === StepType.WEBHOOK) && "font-mono text-[11.5px]")}>
            {describeStep(step, t, actions.taskName)}
          </span>
        </div>
        {!actions.readOnly && (
          <div className="flex shrink-0 gap-0.5">
            <Button type="button" variant="ghost" size="icon-sm" title={t("editor.duplicate")} aria-label={t("editor.duplicate")} onClick={() => actions.duplicate(step.id)}>
              <Copy />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" title={t("editor.edit")} aria-label={t("editor.edit")} onClick={() => actions.edit(step)}>
              <Pencil />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="hover:bg-danger/10 hover:text-danger"
              title={t("editor.remove")}
              aria-label={t("editor.remove")}
              onClick={() => actions.remove(step.id)}
            >
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      {isCondition && (
        <div className="grid gap-2 px-2.5 pb-3 sm:px-3">
          <p className="text-[12.5px] text-muted-foreground">{t("editor.conditionExplain")}</p>
          <div className="grid gap-2 md:grid-cols-2">
            <BranchBox step={step} branch="then" actions={actions} />
            <BranchBox step={step} branch="else" actions={actions} />
          </div>
        </div>
      )}
    </Reorder.Item>
  );
}

/** Steps of one list, dragging reorders inside this list only */
export function StepList({ steps, listRef, actions, nested }: { steps: SchedulerStep[]; listRef: ListRef; actions: StepListActions; nested?: boolean }) {
  return (
    <Reorder.Group as="ol" axis="y" values={steps} onReorder={(next) => actions.reorder(listRef, next)} className="grid gap-2">
      {steps.map((step, index) => (
        <StepRow key={step.id} step={step} index={index} actions={actions} nested={nested} />
      ))}
    </Reorder.Group>
  );
}
