"use client";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { useNow } from "@/shared/hooks/useNow";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { formatRelative } from "@/shared/lib/formatRelative";
import { Button } from "@/shared/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Toggle } from "@/shared/ui/toggle";
import { ToggleGroup } from "@/shared/ui/toggle-group";
import { IntervalUnit, ScheduleMode, SimpleScheduleKind, type SchedulePayload } from "@shared/types/scheduler.types";
import { AlertTriangle, CalendarClock, Code, Pin, SlidersHorizontal } from "lucide-react";
import { useCronPreview } from "../api/scheduler.queries";
import { shortDateTime } from "../lib/look";
import { scheduleProblem, scheduleToCron, toLocalInput, WEEKDAYS, WEEK_ORDER } from "../lib/schedule";
import { Segmented } from "./controls";

const CRON_PRESETS = [
  ["every5", "*/5 * * * *"],
  ["hourly", "0 * * * *"],
  ["daily", "0 4 * * *"],
  ["every6h", "0 */6 * * *"],
  ["monday", "30 3 * * 1"],
  ["weekend", "0 12 * * 6,0"],
] as const;

const KINDS = [SimpleScheduleKind.INTERVAL, SimpleScheduleKind.DAILY, SimpleScheduleKind.WEEKLY];
const MODES = [ScheduleMode.SIMPLE, ScheduleMode.CRON, ScheduleMode.ONCE];
const MODE_ICONS = { [ScheduleMode.SIMPLE]: SlidersHorizontal, [ScheduleMode.CRON]: Code, [ScheduleMode.ONCE]: Pin };

/** Switching the mode keeps what makes sense and fills the rest */
function switchMode(schedule: SchedulePayload, mode: ScheduleMode): SchedulePayload {
  if (mode === schedule.mode) return schedule;
  if (mode === ScheduleMode.CRON) return { mode, expression: scheduleToCron(schedule) ?? "0 4 * * *" };
  // Tomorrow at this time is a sane first guess for a one-off run
  if (mode === ScheduleMode.ONCE) return { mode, isoDateTime: new Date(Date.now() + 86_400_000).toISOString() };
  return { mode, kind: SimpleScheduleKind.DAILY, time: "04:00", intervalValue: 30, intervalUnit: IntervalUnit.MINUTES, weekdays: [1, 3, 5] };
}

function SchedulePreview({ schedule, timezone }: { schedule: SchedulePayload; timezone: string }) {
  const { t } = useTranslation("modules.scheduler.form");
  const { t: tRoot } = useTranslation("modules.scheduler");
  const { t: tc } = useTranslation("modules.components");
  const expression = scheduleToCron(schedule) ?? "";
  const debounced = useDebouncedValue(expression, 300);
  const preview = useCronPreview(debounced, timezone, schedule.mode !== ScheduleMode.ONCE);
  // Ticks so the relative labels and the past check stay current while the page is open
  const now = useNow();
  const relative = (timestamp: number) => formatRelative(timestamp, tc("justNow"));

  const box = "grid gap-1 rounded-md border border-dashed border-border bg-subtle p-3 text-[12.5px]";
  const invalid = (text: string) => (
    <div className={box}>
      <span className="flex items-center gap-1.5 font-medium text-danger">
        <AlertTriangle className="size-3.5" />
        {text}
      </span>
    </div>
  );

  const problem = scheduleProblem(schedule, now);
  if (problem) return invalid(t(problem));

  if (schedule.mode === ScheduleMode.ONCE) {
    const at = Date.parse(schedule.isoDateTime);
    return (
      <div className={box}>
        <span className="mb-1 flex items-center gap-1.5 font-medium">
          <Pin className="size-3.5" />
          {t("onceRun")}
        </span>
        <span className="flex justify-between tabular-nums">
          {shortDateTime(at)}
          <span className="text-muted-foreground">{relative(at)}</span>
        </span>
      </div>
    );
  }

  if (preview.isError) return invalid(t("previewInvalid"));

  return (
    <div className={box} aria-live="polite">
      <span className="mb-1 flex items-center gap-1.5 font-medium">
        <CalendarClock className="size-3.5" />
        {t("preview")}
        <span className="ml-auto font-mono font-normal text-muted-foreground">{expression}</span>
      </span>
      {preview.data?.nextRuns.map((timestamp) => (
        <span key={timestamp} className="flex justify-between tabular-nums">
          {tRoot(`weekdays.${WEEKDAYS[new Date(timestamp).getDay()]}`)}, {shortDateTime(timestamp)}
          <span className="text-muted-foreground">{relative(timestamp)}</span>
        </span>
      ))}
    </div>
  );
}

export function ScheduleEditor({ schedule, timezone, onChange }: { schedule: SchedulePayload; timezone: string; onChange: (next: SchedulePayload) => void }) {
  const { t } = useTranslation("modules.scheduler.form");
  const { t: tRoot } = useTranslation("modules.scheduler");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <Segmented
        value={schedule.mode}
        options={MODES}
        label={(mode) => {
          const Icon = MODE_ICONS[mode];
          return (
            <>
              <Icon />
              {t(`modes.${mode}`)}
            </>
          );
        }}
        onChange={(mode) => onChange(switchMode(schedule, mode))}
      />

      {schedule.mode === ScheduleMode.CRON && (
        <>
          <Field>
            <FieldLabel htmlFor="trigger-cron">{t("cron")}</FieldLabel>
            <Input
              id="trigger-cron"
              className="font-mono"
              placeholder="*/5 * * * *"
              value={schedule.expression}
              onChange={(e) => onChange({ ...schedule, expression: e.target.value })}
            />
            <FieldDescription>{t("cronHint")}</FieldDescription>
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {CRON_PRESETS.map(([key, expression]) => (
              <Button key={key} type="button" variant="outline" size="xs" onClick={() => onChange({ ...schedule, expression })}>
                {t(`presets.${key}`)}
              </Button>
            ))}
          </div>
        </>
      )}

      {schedule.mode === ScheduleMode.ONCE && (
        <Field>
          <FieldLabel htmlFor="trigger-once">{t("onceAt")}</FieldLabel>
          <Input
            id="trigger-once"
            type="datetime-local"
            className="w-60"
            value={toLocalInput(new Date(schedule.isoDateTime))}
            onChange={(e) => {
              const at = new Date(e.target.value);
              if (!Number.isNaN(at.getTime())) onChange({ ...schedule, isoDateTime: at.toISOString() });
            }}
          />
        </Field>
      )}

      {schedule.mode === ScheduleMode.SIMPLE && (
        <>
          <Field>
            <span className="font-medium">{t("when")}</span>
            <Segmented value={schedule.kind} options={KINDS} label={(kind) => t(`kinds.${kind}`)} onChange={(kind) => onChange({ ...schedule, kind })} />
          </Field>

          {schedule.kind === SimpleScheduleKind.INTERVAL ? (
            <div className="grid max-w-md grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="trigger-interval">{t("every")}</FieldLabel>
                <Input
                  id="trigger-interval"
                  type="number"
                  min={1}
                  max={schedule.intervalUnit === IntervalUnit.HOURS ? 23 : 59}
                  value={schedule.intervalValue ?? 1}
                  onChange={(e) => onChange({ ...schedule, intervalValue: Math.max(1, Number(e.target.value) || 1) })}
                />
              </Field>
              <Field>
                <FieldLabel>&nbsp;</FieldLabel>
                <Select<IntervalUnit> value={schedule.intervalUnit ?? IntervalUnit.MINUTES} onValueChange={(value) => value && onChange({ ...schedule, intervalUnit: value })}>
                  <SelectTrigger className="w-full" aria-label={t("every")}>
                    <SelectValue>{(value: IntervalUnit) => t(`units.${value}`)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={IntervalUnit.MINUTES}>{t("units.minutes")}</SelectItem>
                    <SelectItem value={IntervalUnit.HOURS}>{t("units.hours")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
          ) : (
            <Field>
              <FieldLabel htmlFor="trigger-time">{t("time")}</FieldLabel>
              <Input id="trigger-time" type="time" className="w-36" value={schedule.time ?? "04:00"} onChange={(e) => onChange({ ...schedule, time: e.target.value })} />
            </Field>
          )}

          {schedule.kind === SimpleScheduleKind.WEEKLY && (
            <Field>
              <span className="font-medium">{t("days")}</span>
              <ToggleGroup multiple className="flex-wrap gap-1" value={(schedule.weekdays ?? []).map(String)} onValueChange={(next) => onChange({ ...schedule, weekdays: next.map(Number) })}>
                {WEEK_ORDER.map((day) => (
                  <Toggle
                    key={day}
                    value={String(day)}
                    variant="outline"
                    size="sm"
                    className="w-10 data-pressed:border-primary/45 data-pressed:bg-primary/14 data-pressed:text-primary"
                  >
                    {tRoot(`weekdays.${WEEKDAYS[day]}`)}
                  </Toggle>
                ))}
              </ToggleGroup>
            </Field>
          )}
        </>
      )}

      <SchedulePreview schedule={schedule} timezone={timezone} />
    </div>
  );
}
