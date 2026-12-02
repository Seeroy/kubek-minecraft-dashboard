"use client";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { cn } from "@/shared/lib/cn";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Toggle } from "@/shared/ui/toggle";
import { ToggleGroup } from "@/shared/ui/toggle-group";
import { Braces } from "lucide-react";
import { createContext, useCallback, useContext, useRef, type ReactNode } from "react";

/** Segmented single choice */
export function Segmented<T extends string>({
  value,
  options,
  label,
  onChange,
  className,
}: {
  value: T;
  options: readonly T[];
  label: (option: T) => ReactNode;
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <ToggleGroup
      variant="segmented"
      className={cn("scrollbar-hide max-w-full overflow-x-auto", className)}
      value={[value]}
      onValueChange={(next) => next[0] && onChange(next[0] as T)}
    >
      {options.map((option) => (
        <Toggle key={option} variant="segmented" className="shrink-0" value={option}>
          {label(option)}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

/** Plain select over string options */
export function Choice<T extends string>({
  value,
  options,
  label,
  onChange,
  className,
  ariaLabel,
}: {
  value: T;
  options: readonly T[];
  label: (option: T) => ReactNode;
  onChange: (next: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <Select<T> value={value} onValueChange={(next) => next != null && onChange(next)}>
      <SelectTrigger className={cn("w-full", className)} aria-label={ariaLabel}>
        <SelectValue>{(current: T) => label(current)}</SelectValue>
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {label(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const UNITS = [
  ["sec", 1],
  ["min", 60],
  ["hour", 3600],
] as const;

type Unit = (typeof UNITS)[number][0];

/** Seconds as a number and a unit */
export function DurationInput({ seconds, onChange, id, min = 1 }: { seconds: number; onChange: (seconds: number) => void; id?: string; min?: number }) {
  const { t } = useTranslation("modules.scheduler.editor.duration");
  const [unit, size] = [...UNITS].reverse().find(([, s]) => seconds >= s && seconds % s === 0) ?? UNITS[0];
  const setUnit = (next: Unit) => {
    const nextSize = UNITS.find(([u]) => u === next)![1];
    onChange(Math.max(min, Math.round(seconds / size) * nextSize));
  };
  return (
    <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,9rem)] gap-2">
      <Input
        id={id}
        type="number"
        min={1}
        value={Math.round(seconds / size)}
        onChange={(e) => onChange(Math.max(min, (Number(e.target.value) || 0) * size))}
      />
      <Choice<Unit> value={unit} options={UNITS.map(([u]) => u)} label={(u) => t(u)} onChange={setUnit} ariaLabel={t("unit")} />
    </div>
  );
}

///
/// Variables: the last focused text field gets {name} at the cursor
///

type Target = { el: HTMLInputElement | HTMLTextAreaElement; set: (value: string) => void };

const InsertContext = createContext<{ register: (target: Target) => void } | null>(null);

export function useInsertTarget(set: (value: string) => void) {
  const ctx = useContext(InsertContext);
  return {
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => ctx?.register({ el: e.currentTarget, set }),
  };
}

export function VarsScope({ vars, children }: { vars: string[]; children: ReactNode }) {
  const { t } = useTranslation("modules.scheduler.editor");
  const target = useRef<Target | null>(null);
  const register = useCallback((next: Target) => (target.current = next), []);

  const insert = (name: string) => {
    const current = target.current;
    if (!current || !current.el.isConnected) return;
    const { el, set } = current;
    const token = `{${name}}`;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    set(el.value.slice(0, start) + token + el.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  return (
    <InsertContext.Provider value={{ register }}>
      {children}
      <div className="grid gap-2 rounded-md border border-dashed border-border bg-subtle p-3">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Braces className="size-3.5" />
          {t("vars.title")}
        </span>
        <div className="flex flex-wrap gap-1">
          {vars.map((name) => (
            <button
              key={name}
              type="button"
              // Keeps focus in the field so the cursor position survives
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(name)}
              title={t(`vars.hints.${name}`)}
              className="rounded-sm border border-border bg-card px-1.5 py-0.5 font-mono text-[11.5px] text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
            >
              {`{${name}}`}
            </button>
          ))}
        </div>
      </div>
    </InsertContext.Provider>
  );
}
