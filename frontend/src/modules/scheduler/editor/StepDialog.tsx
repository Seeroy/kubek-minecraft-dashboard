"use client";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Plate } from "@/shared/ui/plate";
import { Switch } from "@/shared/ui/switch";
import { StepType, type IScheduledTask, type SchedulerStep } from "@shared/types/scheduler.types";
import { useState } from "react";
import { newStep, STEP_GROUPS, STEP_LOOK, TEXT_STEPS } from "../lib/catalog";
import { VarsScope } from "./controls";
import { StepFields, stepIncomplete } from "./StepFields";

const NO_ERROR_POLICY = new Set<StepType>([StepType.CONDITION, StepType.EXIT]);

export function StepPicker({ onPick }: { onPick: (type: StepType) => void }) {
  const { t } = useTranslation("modules.scheduler");
  const types = Object.keys(STEP_LOOK) as StepType[];
  return (
    <div className="grid gap-5">
      {STEP_GROUPS.map((group) => (
        <section key={group} className="grid gap-2">
          <h3 className="label-caps">{t(`stepGroups.${group}`)}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {types
              .filter((type) => STEP_LOOK[type].group === group)
              .map((type) => {
                const look = STEP_LOOK[type];
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => onPick(type)}
                    className="flex items-start gap-3 rounded-md border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-hover focus-visible:outline-2 focus-visible:outline-primary/70"
                  >
                    <Plate tone={look.tone}>
                      <look.icon />
                    </Plate>
                    <span className="min-w-0">
                      <b className="block text-[13.5px] font-semibold">{t(`stepTypes.${type}`)}</b>
                      <span className="block text-xs text-muted-foreground">{t(`stepHints.${type}`)}</span>
                    </span>
                  </button>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}

export interface StepDialogState {
  /** Edited copy, null while the type is being picked */
  step: SchedulerStep | null;
  isNew: boolean;
}

export function StepDialog({
  state,
  vars,
  tasks,
  onSave,
  onClose,
}: {
  state: StepDialogState | null;
  vars: string[];
  tasks: IScheduledTask[];
  onSave: (step: SchedulerStep) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("modules.scheduler");
  const [draft, setDraft] = useState<SchedulerStep | null>(state?.step ?? null);
  const [opened, setOpened] = useState(state);
  // Fresh draft on every open
  if (opened !== state) {
    setOpened(state);
    setDraft(state?.step ?? null);
  }

  const pick = (type: StepType) => {
    const step = newStep(type);
    if (step.type === StepType.COUNTDOWN) step.message = t("editor.fields.countdownDefault");
    setDraft(step);
  };

  const look = draft ? STEP_LOOK[draft.type] : null;
  const incomplete = !draft || stepIncomplete(draft);

  return (
    <Dialog open={!!state} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader className="flex-row items-center gap-3">
          {look && draft ? (
            <Plate tone={look.tone}>
              <look.icon />
            </Plate>
          ) : null}
          <div className="min-w-0">
            <DialogTitle>{draft ? t(`stepTypes.${draft.type}`) : t("editor.pickTitle")}</DialogTitle>
            <DialogDescription>{draft ? t(`stepHints.${draft.type}`) : t("editor.pickDescription")}</DialogDescription>
          </div>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft && !incomplete) onSave(draft);
          }}
        >
          <DialogBody className="grid gap-4">
            {!draft ? (
              <StepPicker onPick={pick} />
            ) : TEXT_STEPS.has(draft.type) ? (
              <VarsScope vars={vars}>
                <StepFields step={draft} onChange={setDraft} tasks={tasks} />
              </VarsScope>
            ) : (
              <StepFields step={draft} onChange={setDraft} tasks={tasks} />
            )}
            {draft && !NO_ERROR_POLICY.has(draft.type) && (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-border p-3">
                <span>
                  <b className="block text-[13px] font-medium">{t("editor.continueOnError")}</b>
                  <span className="block text-xs text-muted-foreground">{t("editor.continueOnErrorHint")}</span>
                </span>
                <Switch checked={!!draft.continueOnError} onCheckedChange={(on) => setDraft({ ...draft, continueOnError: on || undefined })} />
              </label>
            )}
          </DialogBody>
          {draft && (
            <DialogFooter>
              {state?.isNew && !state.step ? (
                <Button type="button" variant="ghost" className="mr-auto" onClick={() => setDraft(null)}>
                  {t("editor.back")}
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={onClose}>
                {t("editor.cancel")}
              </Button>
              <Button type="submit" disabled={incomplete}>
                {state?.isNew ? t("editor.addStep") : t("editor.apply")}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
