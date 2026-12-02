"use client";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { Toggle } from "@/shared/ui/toggle";
import { ToggleGroup } from "@/shared/ui/toggle-group";
import {
  ConditionType,
  type CompareOp,
  type ConditionCheck,
  type ConditionGroup,
  type ConditionItem,
  type ConditionMatch,
  type ConditionSet,
  type MetricKind,
  type TextOp,
} from "@shared/types/scheduler.types";
import { Plus, Rows3, X } from "lucide-react";
import { CHECK_TYPES, COMPARE_OPS, METRICS, newCheck, OP_SIGN, SERVER_STATUSES, TEXT_OPS, type CheckType } from "../lib/catalog";
import { WEEKDAYS, WEEK_ORDER } from "../lib/schedule";
import { Choice, Segmented } from "./controls";

function MatchToggle({ value, onChange }: { value: ConditionMatch; onChange: (next: ConditionMatch) => void }) {
  const { t } = useTranslation("modules.scheduler.editor.conditions");
  return <Segmented<ConditionMatch> value={value} options={["all", "any"]} label={(m) => t(m === "all" ? "matchAll" : "matchAny")} onChange={onChange} />;
}

function AddCheck({ onAdd, onAddGroup }: { onAdd: (type: CheckType) => void; onAddGroup?: () => void }) {
  const { t } = useTranslation("modules.scheduler");
  return (
    <div className="flex flex-wrap gap-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" />}>
          <Plus />
          {t("editor.conditions.add")}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {CHECK_TYPES.map((type) => (
            <DropdownMenuItem key={type} onClick={() => onAdd(type)}>
              {t(`checks.${type}`)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {onAddGroup && (
        <Button type="button" variant="ghost" size="sm" onClick={onAddGroup}>
          <Rows3 />
          {t("editor.conditions.addGroup")}
        </Button>
      )}
    </div>
  );
}

function NotSwitch({ value, onChange, label }: { value?: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <label className="flex h-ctl shrink-0 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
      <Switch size="sm" checked={!!value} onCheckedChange={onChange} />
      {label}
    </label>
  );
}

function CheckFields({ check, onChange }: { check: ConditionCheck; onChange: (next: ConditionCheck) => void }) {
  const { t } = useTranslation("modules.scheduler");
  switch (check.type) {
    case ConditionType.METRIC:
      return (
        <div className="grid grid-cols-[minmax(0,1fr)_5rem_6rem] gap-2">
          <Choice<MetricKind> value={check.metric} options={METRICS} label={(m) => t(`metrics.${m}`)} onChange={(metric) => onChange({ ...check, metric })} />
          <Choice<CompareOp> value={check.op} options={COMPARE_OPS} label={(op) => OP_SIGN[op]} onChange={(op) => onChange({ ...check, op })} />
          <Input type="number" value={check.value} onChange={(e) => onChange({ ...check, value: Number(e.target.value) || 0 })} />
        </div>
      );
    case ConditionType.SERVER_STATUS:
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Choice<string>
            className="w-48"
            value={check.status}
            options={SERVER_STATUSES}
            label={(s) => t(`statuses.${s}`)}
            onChange={(status) => onChange({ ...check, status })}
          />
          <NotSwitch value={check.not} onChange={(not) => onChange({ ...check, not })} label={t("editor.conditions.not")} />
        </div>
      );
    case ConditionType.PLAYER_ONLINE:
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="w-48"
            value={check.player}
            placeholder={t("editor.conditions.playerPlaceholder")}
            onChange={(e) => onChange({ ...check, player: e.target.value })}
          />
          <NotSwitch value={check.not} onChange={(not) => onChange({ ...check, not })} label={t("editor.conditions.offline")} />
        </div>
      );
    case ConditionType.TIME_WINDOW:
      return (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input type="time" className="w-28" value={check.from} onChange={(e) => onChange({ ...check, from: e.target.value })} />
            <span className="text-muted-foreground">-</span>
            <Input type="time" className="w-28" value={check.to} onChange={(e) => onChange({ ...check, to: e.target.value })} />
            <NotSwitch value={check.not} onChange={(not) => onChange({ ...check, not })} label={t("editor.conditions.outside")} />
          </div>
          <ToggleGroup multiple className="flex-wrap gap-1" value={(check.weekdays ?? []).map(String)} onValueChange={(next) => onChange({ ...check, weekdays: next.map(Number) })}>
            {WEEK_ORDER.map((day) => (
              <Toggle
                key={day}
                value={String(day)}
                variant="outline"
                size="sm"
                className="w-10 data-pressed:border-primary/45 data-pressed:bg-primary/14 data-pressed:text-primary"
              >
                {t(`weekdays.${WEEKDAYS[day]}`)}
              </Toggle>
            ))}
          </ToggleGroup>
          <span className="text-xs text-muted-foreground">{t("editor.conditions.timeHint")}</span>
        </div>
      );
    case ConditionType.VARIABLE:
      return (
        <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,9rem)_minmax(0,1fr)] gap-2">
          <Input className="font-mono" value={check.variable} onChange={(e) => onChange({ ...check, variable: e.target.value.replace(/[^a-zA-Z0-9]/g, "") })} />
          <Choice<TextOp> value={check.op} options={TEXT_OPS} label={(op) => t(`textOps.${op}`)} onChange={(op) => onChange({ ...check, op })} />
          <Input value={check.value} onChange={(e) => onChange({ ...check, value: e.target.value })} />
        </div>
      );
    case ConditionType.COMPANION:
      return <NotSwitch value={check.not} onChange={(not) => onChange({ ...check, not })} label={t("editor.conditions.companionOffline")} />;
  }
}

function CheckRow({ check, onChange, onRemove }: { check: ConditionCheck; onChange: (next: ConditionCheck) => void; onRemove: () => void }) {
  const { t } = useTranslation("modules.scheduler");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-md border border-border bg-card p-2.5">
      <div className="grid gap-2">
        <span className="text-xs font-medium text-muted-foreground">{t(`checks.${check.type}`)}</span>
        <CheckFields check={check} onChange={onChange} />
      </div>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("editor.remove")} onClick={onRemove}>
        <X />
      </Button>
    </div>
  );
}

function Joiner({ match }: { match: ConditionMatch }) {
  const { t } = useTranslation("modules.scheduler.editor.conditions");
  return (
    <span className="justify-self-start rounded-sm bg-secondary px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
      {t(match === "all" ? "and" : "or")}
    </span>
  );
}

function GroupEditor({ group, onChange, onRemove }: { group: ConditionGroup; onChange: (next: ConditionGroup) => void; onRemove: () => void }) {
  const { t } = useTranslation("modules.scheduler");
  const setCheck = (index: number, next: ConditionCheck) => onChange({ ...group, checks: group.checks.map((c, i) => (i === index ? next : c)) });
  const removeCheck = (index: number) => {
    const checks = group.checks.filter((_, i) => i !== index);
    if (checks.length) onChange({ ...group, checks });
    else onRemove();
  };
  return (
    <div className="grid gap-2 rounded-md border border-dashed border-border bg-subtle p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-muted-foreground">{t("editor.conditions.group")}</span>
        <MatchToggle value={group.match} onChange={(match) => onChange({ ...group, match })} />
        <Button type="button" variant="ghost" size="icon-sm" className="ml-auto" aria-label={t("editor.remove")} onClick={onRemove}>
          <X />
        </Button>
      </div>
      {group.checks.map((check, index) => (
        <div key={index} className="grid gap-2">
          {index > 0 && <Joiner match={group.match} />}
          <CheckRow check={check} onChange={(next) => setCheck(index, next)} onRemove={() => removeCheck(index)} />
        </div>
      ))}
      <AddCheck onAdd={(type) => onChange({ ...group, checks: [...group.checks, newCheck(type)] })} />
    </div>
  );
}

/** Flat list of checks with one level of groups, "all" or "any" on each level */
export function ConditionsEditor({ value, onChange, emptyText }: { value: ConditionSet; onChange: (next: ConditionSet) => void; emptyText?: string }) {
  const { t } = useTranslation("modules.scheduler");
  const setItem = (index: number, next: ConditionItem) => onChange({ ...value, items: value.items.map((item, i) => (i === index ? next : item)) });
  const removeItem = (index: number) => onChange({ ...value, items: value.items.filter((_, i) => i !== index) });

  return (
    <div className="grid gap-2.5">
      {value.items.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {t("editor.conditions.runIf")}
          <MatchToggle value={value.match} onChange={(match) => onChange({ ...value, match })} />
        </div>
      )}
      {value.items.length === 0 && <p className={cn("text-[13px] text-muted-foreground")}>{emptyText ?? t("editor.conditions.empty")}</p>}
      {value.items.map((item, index) => (
        <div key={index} className="grid gap-2">
          {index > 0 && <Joiner match={value.match} />}
          {item.type === ConditionType.GROUP ? (
            <GroupEditor group={item} onChange={(next) => setItem(index, next)} onRemove={() => removeItem(index)} />
          ) : (
            <CheckRow check={item} onChange={(next) => setItem(index, next)} onRemove={() => removeItem(index)} />
          )}
        </div>
      ))}
      <AddCheck
        onAdd={(type) => onChange({ ...value, items: [...value.items, newCheck(type)] })}
        onAddGroup={() =>
          onChange({
            ...value,
            items: [...value.items, { type: ConditionType.GROUP, match: value.match === "all" ? "any" : "all", checks: [newCheck(ConditionType.METRIC)] }],
          })
        }
      />
    </div>
  );
}
