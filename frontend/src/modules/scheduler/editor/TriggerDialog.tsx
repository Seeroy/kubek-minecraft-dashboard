"use client";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Plate } from "@/shared/ui/plate";
import {
  PlayerEventKind,
  TriggerType,
  type CompareOp,
  type MetricKind,
  type PlayerEventTrigger,
  type SchedulerTrigger,
  type ServerEventKind,
} from "@shared/types/scheduler.types";
import { Info } from "lucide-react";
import { useState } from "react";
import { COMPARE_OPS, METRICS, newTrigger, OP_SIGN, PLAYER_EVENTS, SERVER_EVENTS, TRIGGER_LOOK } from "../lib/catalog";
import { scheduleProblem } from "../lib/schedule";
import { Choice, DurationInput } from "./controls";
import { ScheduleEditor } from "./ScheduleEditor";

const PATTERN_EVENTS = new Set<PlayerEventKind>([PlayerEventKind.CHAT, PlayerEventKind.DEATH, PlayerEventKind.KICK]);

const regexError = (pattern: string) => {
  try {
    new RegExp(pattern, "i");
    return false;
  } catch {
    return true;
  }
};

function PlayerFields({ trigger, onChange }: { trigger: PlayerEventTrigger; onChange: (next: PlayerEventTrigger) => void }) {
  const { t } = useTranslation("modules.scheduler");
  const [players, setPlayers] = useState((trigger.players ?? []).join(", "));
  const badPattern = !!trigger.pattern && regexError(trigger.pattern);
  return (
    <>
      <Field>
        <FieldLabel>{t("editor.triggers.event")}</FieldLabel>
        <Choice<PlayerEventKind> value={trigger.event} options={PLAYER_EVENTS} label={(e) => t(`playerEvents.${e}`)} onChange={(event) => onChange({ ...trigger, event })} />
      </Field>
      <Field>
        <FieldLabel htmlFor="trigger-players">{t("editor.triggers.players")}</FieldLabel>
        <Input
          id="trigger-players"
          value={players}
          placeholder="Steve, Alex"
          onChange={(e) => {
            setPlayers(e.target.value);
            const list = e.target.value.split(/[,\s]+/).filter(Boolean);
            onChange({ ...trigger, players: list.length ? list : undefined });
          }}
        />
        <FieldDescription>{t("editor.triggers.playersHint")}</FieldDescription>
      </Field>
      {PATTERN_EVENTS.has(trigger.event) && (
        <Field>
          <FieldLabel htmlFor="trigger-pattern">{t("editor.triggers.pattern")}</FieldLabel>
          <Input
            id="trigger-pattern"
            className="font-mono"
            value={trigger.pattern ?? ""}
            placeholder="^!discord$"
            aria-invalid={badPattern}
            onChange={(e) => onChange({ ...trigger, pattern: e.target.value || undefined })}
          />
          {badPattern ? <FieldError>{t("editor.triggers.badRegex")}</FieldError> : <FieldDescription>{t("editor.triggers.patternHint")}</FieldDescription>}
        </Field>
      )}
      <p className="flex gap-2 text-[12.5px] text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        {t("editor.triggers.companionNeeded")}
      </p>
    </>
  );
}

function TriggerFields({ trigger, timezone, onChange }: { trigger: SchedulerTrigger; timezone: string; onChange: (next: SchedulerTrigger) => void }) {
  const { t } = useTranslation("modules.scheduler");
  switch (trigger.type) {
    case TriggerType.SCHEDULE:
      return <ScheduleEditor schedule={trigger.schedule} timezone={timezone} onChange={(schedule) => onChange({ ...trigger, schedule })} />;
    case TriggerType.SERVER_EVENT:
      return (
        <Field>
          <FieldLabel>{t("editor.triggers.event")}</FieldLabel>
          <Choice<ServerEventKind> value={trigger.event} options={SERVER_EVENTS} label={(e) => t(`serverEvents.${e}`)} onChange={(event) => onChange({ ...trigger, event })} />
          <FieldDescription>{t(`editor.triggers.serverEventHints.${trigger.event}`)}</FieldDescription>
        </Field>
      );
    case TriggerType.PLAYER_EVENT:
      return <PlayerFields trigger={trigger} onChange={onChange} />;
    case TriggerType.CONSOLE: {
      const bad = !!trigger.pattern && regexError(trigger.pattern);
      return (
        <Field>
          <FieldLabel htmlFor="trigger-console">{t("editor.triggers.consolePattern")}</FieldLabel>
          <Input
            id="trigger-console"
            className="font-mono"
            value={trigger.pattern}
            placeholder="Can't keep up! .* Running (\d+)ms"
            aria-invalid={bad}
            onChange={(e) => onChange({ ...trigger, pattern: e.target.value })}
          />
          {bad ? <FieldError>{t("editor.triggers.badRegex")}</FieldError> : <FieldDescription>{t("editor.triggers.consoleHint")}</FieldDescription>}
        </Field>
      );
    }
    case TriggerType.THRESHOLD:
      return (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_5rem_6rem] gap-2">
            <Field>
              <FieldLabel>{t("editor.triggers.metric")}</FieldLabel>
              <Choice<MetricKind> value={trigger.metric} options={METRICS} label={(m) => t(`metrics.${m}`)} onChange={(metric) => onChange({ ...trigger, metric })} />
            </Field>
            <Field>
              <FieldLabel>&nbsp;</FieldLabel>
              <Choice<CompareOp> value={trigger.op} options={COMPARE_OPS} label={(op) => OP_SIGN[op]} onChange={(op) => onChange({ ...trigger, op })} />
            </Field>
            <Field>
              <FieldLabel htmlFor="trigger-value">{t("editor.triggers.value")}</FieldLabel>
              <Input id="trigger-value" type="number" value={trigger.value} onChange={(e) => onChange({ ...trigger, value: Number(e.target.value) || 0 })} />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="trigger-for">{t("editor.triggers.holdFor")}</FieldLabel>
            <DurationInput id="trigger-for" min={0} seconds={trigger.forSec} onChange={(forSec) => onChange({ ...trigger, forSec })} />
            <FieldDescription>{t("editor.triggers.holdHint")}</FieldDescription>
          </Field>
        </>
      );
  }
}

export function triggerIncomplete(trigger: SchedulerTrigger): boolean {
  switch (trigger.type) {
    case TriggerType.SCHEDULE:
      return !!scheduleProblem(trigger.schedule, Date.now());
    case TriggerType.CONSOLE:
      return !trigger.pattern || regexError(trigger.pattern);
    case TriggerType.PLAYER_EVENT:
      return !!trigger.pattern && regexError(trigger.pattern);
    default:
      return false;
  }
}

export interface TriggerDialogState {
  trigger: SchedulerTrigger | null;
  isNew: boolean;
}

export function TriggerDialog({
  state,
  timezone,
  onSave,
  onClose,
}: {
  state: TriggerDialogState | null;
  timezone: string;
  onSave: (trigger: SchedulerTrigger) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("modules.scheduler");
  const [draft, setDraft] = useState<SchedulerTrigger | null>(state?.trigger ?? null);
  const [opened, setOpened] = useState(state);
  if (opened !== state) {
    setOpened(state);
    setDraft(state?.trigger ?? null);
  }

  const types = Object.keys(TRIGGER_LOOK) as TriggerType[];
  const look = draft ? TRIGGER_LOOK[draft.type] : null;

  return (
    <Dialog open={!!state} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader className="flex-row items-center gap-3">
          {look && (
            <Plate tone={look.tone}>
              <look.icon />
            </Plate>
          )}
          <div className="min-w-0">
            <DialogTitle>{draft ? t(`triggerTypes.${draft.type}`) : t("editor.triggers.pickTitle")}</DialogTitle>
            <DialogDescription>{draft ? t(`triggerHints.${draft.type}`) : t("editor.triggers.pickDescription")}</DialogDescription>
          </div>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft && !triggerIncomplete(draft)) onSave(draft);
          }}
        >
          <DialogBody className="grid gap-4">
            {!draft ? (
              <div className="grid gap-2">
                {types.map((type) => {
                  const item = TRIGGER_LOOK[type];
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setDraft(newTrigger(type))}
                      className="flex items-start gap-3 rounded-md border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-hover focus-visible:outline-2 focus-visible:outline-primary/70"
                    >
                      <Plate tone={item.tone}>
                        <item.icon />
                      </Plate>
                      <span className="min-w-0">
                        <b className="block text-[13.5px] font-semibold">{t(`triggerTypes.${type}`)}</b>
                        <span className="block text-xs text-muted-foreground">{t(`triggerHints.${type}`)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <TriggerFields trigger={draft} timezone={timezone} onChange={setDraft} />
            )}
          </DialogBody>
          {draft && (
            <DialogFooter>
              {state?.isNew && (
                <Button type="button" variant="ghost" className="mr-auto" onClick={() => setDraft(null)}>
                  {t("editor.back")}
                </Button>
              )}
              <Button type="button" variant="outline" onClick={onClose}>
                {t("editor.cancel")}
              </Button>
              <Button type="submit" disabled={triggerIncomplete(draft)}>
                {state?.isNew ? t("editor.triggers.add") : t("editor.apply")}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
