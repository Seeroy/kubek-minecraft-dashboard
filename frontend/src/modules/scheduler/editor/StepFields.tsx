"use client";
import { useAccounts } from "@/modules/settings/api/accounts.queries";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { useAccess } from "@/shared/lib/access";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { AccessArea } from "@shared/access/areas";
import {
  PowerAction,
  StepType,
  type IScheduledTask,
  type NotifyChannel,
  type NotifyRecipients,
  type PlayerAction,
  type SchedulerStep,
  type WebhookStep,
} from "@shared/types/scheduler.types";
import { Info } from "lucide-react";
import { useState, type ReactNode } from "react";
import { HTTP_METHODS, PLAYER_ACTIONS, POWER_ACTIONS, SERVER_STATUSES } from "../lib/catalog";
import { ConditionsEditor } from "./ConditionsEditor";
import { Choice, DurationInput, Segmented, useInsertTarget } from "./controls";

type Props<T extends SchedulerStep> = { step: T; onChange: (next: T) => void };

function Hint({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "warn" }) {
  return (
    <p className={tone === "warn" ? "flex gap-2 rounded-md bg-warn/10 p-2.5 text-[12.5px] text-warn" : "flex gap-2 text-[12.5px] text-muted-foreground"}>
      <Info className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Text input that takes variables from the helper below */
function VarInput({ id, value, onChange, placeholder, mono }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean }) {
  const target = useInsertTarget(onChange);
  return <Input id={id} className={mono ? "font-mono" : undefined} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} {...target} />;
}

function VarArea({ id, value, onChange, placeholder, rows = 4, mono }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; mono?: boolean }) {
  const target = useInsertTarget(onChange);
  return (
    <Textarea
      id={id}
      rows={rows}
      className={mono ? "font-mono text-[12.5px]" : undefined}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      {...target}
    />
  );
}

function TextField({ id, label, value, onChange, placeholder, hint, area, mono }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: ReactNode; area?: boolean; mono?: boolean }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {area ? <VarArea id={id} value={value} onChange={onChange} placeholder={placeholder} mono={mono} /> : <VarInput id={id} value={value} onChange={onChange} placeholder={placeholder} mono={mono} />}
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  );
}

function PowerFields({ step, onChange }: Props<Extract<SchedulerStep, { type: StepType.POWER }>>) {
  const { t } = useTranslation("modules.scheduler");
  return (
    <>
      <Segmented value={step.action} options={POWER_ACTIONS} label={(a) => t(`power.${a}`)} onChange={(action) => onChange({ ...step, action })} />
      {step.action === PowerAction.KILL && <Hint tone="warn">{t("editor.fields.killHint")}</Hint>}
      {(step.action === PowerAction.STOP || step.action === PowerAction.RESTART) && <Hint>{t("editor.fields.shutdownHint")}</Hint>}
    </>
  );
}

function WebhookFields({ step, onChange }: Props<WebhookStep>) {
  const { t } = useTranslation("modules.scheduler.editor.fields");
  const [headers, setHeaders] = useState(() => (step.headers ? JSON.stringify(step.headers, null, 2) : ""));
  const [headersError, setHeadersError] = useState(false);
  const applyHeaders = (raw: string) => {
    setHeaders(raw);
    if (!raw.trim()) {
      setHeadersError(false);
      onChange({ ...step, headers: undefined });
      return;
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      setHeadersError(false);
      onChange({ ...step, headers: Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, String(v)])) });
    } catch {
      setHeadersError(true);
    }
  };
  return (
    <>
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
        <Field>
          <FieldLabel>{t("method")}</FieldLabel>
          <Choice value={step.method} options={HTTP_METHODS} label={(m) => m} onChange={(method) => onChange({ ...step, method })} ariaLabel={t("method")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="step-url">{t("url")}</FieldLabel>
          <Input id="step-url" className="font-mono" value={step.url} placeholder="https://example.com/hook" onChange={(e) => onChange({ ...step, url: e.target.value })} />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="step-headers">{t("headers")}</FieldLabel>
        <Textarea id="step-headers" rows={3} className="font-mono text-[12.5px]" value={headers} placeholder='{ "Authorization": "Bearer ..." }' onChange={(e) => applyHeaders(e.target.value)} aria-invalid={headersError} />
        {headersError && <FieldError>{t("headersInvalid")}</FieldError>}
      </Field>
      {step.method !== "GET" && <TextField id="step-body" label={t("body")} value={step.body ?? ""} onChange={(body) => onChange({ ...step, body })} area mono />}
    </>
  );
}

function NotifyFields({ step, onChange }: Props<Extract<SchedulerStep, { type: StepType.NOTIFY }>>) {
  const { t } = useTranslation("modules.scheduler.editor.fields");
  const canListUsers = useAccess([AccessArea.ACCOUNTS, "read"]);
  const accounts = useAccounts();
  const recipients: NotifyRecipients[] = canListUsers ? ["owner", "server", "users"] : ["owner", "server"];
  const toggleChannel = (channel: NotifyChannel, on: boolean) => {
    const channels = on ? [...new Set([...step.channels, channel])] : step.channels.filter((c) => c !== channel);
    if (channels.length) onChange({ ...step, channels });
  };
  const toggleUser = (id: string, on: boolean) => {
    const ids = step.userIds ?? [];
    onChange({ ...step, userIds: on ? [...ids, id] : ids.filter((u) => u !== id) });
  };
  return (
    <>
      <TextField id="step-text" label={t("text")} value={step.text} onChange={(text) => onChange({ ...step, text })} area placeholder={t("notifyPlaceholder")} />
      <Field>
        <span className="font-medium">{t("recipients")}</span>
        <Segmented value={step.recipients} options={recipients} label={(r) => t(`recipientOptions.${r}`)} onChange={(r) => onChange({ ...step, recipients: r })} />
        <FieldDescription>{t(`recipientHints.${step.recipients}`)}</FieldDescription>
      </Field>
      {step.recipients === "users" && (
        <div className="grid max-h-48 gap-1 overflow-y-auto rounded-md border border-border p-2 scrollbar-thin">
          {(accounts.data ?? []).map((user) => (
            <label key={user.id} className="flex cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-hover">
              <Checkbox checked={step.userIds?.includes(user.id) ?? false} onCheckedChange={(on) => toggleUser(user.id, !!on)} />
              {user.username}
            </label>
          ))}
        </div>
      )}
      <Field>
        <span className="font-medium">{t("channels")}</span>
        <div className="flex flex-wrap gap-4">
          {(["inbox", "telegram"] as const).map((channel) => (
            <label key={channel} className="flex cursor-pointer items-center gap-2">
              <Checkbox checked={step.channels.includes(channel)} onCheckedChange={(on) => toggleChannel(channel, !!on)} />
              {t(`channelOptions.${channel}`)}
            </label>
          ))}
        </div>
        <FieldDescription>{t("channelsHint")}</FieldDescription>
      </Field>
    </>
  );
}

export function StepFields({ step, onChange, tasks }: { step: SchedulerStep; onChange: (next: SchedulerStep) => void; tasks: IScheduledTask[] }) {
  const { t } = useTranslation("modules.scheduler");
  const f = (key: string, ...args: unknown[]) => t(`editor.fields.${key}`, ...args);

  switch (step.type) {
    case StepType.POWER:
      return <PowerFields step={step} onChange={onChange} />;
    case StepType.COMMAND:
      return <TextField id="step-command" label={f("command")} value={step.command} onChange={(command) => onChange({ ...step, command })} placeholder="say Hello, {player}!" hint={f("commandHint")} area mono />;
    case StepType.MESSAGE:
      return (
        <>
          <Segmented value={step.display} options={["chat", "title"] as const} label={(d) => f(`display.${d}`)} onChange={(display) => onChange({ ...step, display })} />
          <TextField id="step-text" label={f("text")} value={step.text} onChange={(text) => onChange({ ...step, text })} placeholder="&aWelcome, {player}!" hint={f("colorsHint")} />
          <Hint>{f(step.display === "title" ? "titleHint" : "chatHint")}</Hint>
        </>
      );
    case StepType.COUNTDOWN:
      return (
        <>
          <Field>
            <FieldLabel htmlFor="step-seconds">{f("countdownFor")}</FieldLabel>
            <DurationInput id="step-seconds" seconds={step.seconds} onChange={(seconds) => onChange({ ...step, seconds: Math.min(seconds, 3600) })} />
            <div className="flex flex-wrap gap-1.5">
              {[30, 60, 300, 600].map((s) => (
                <Button key={s} type="button" variant="outline" size="xs" onClick={() => onChange({ ...step, seconds: s })}>
                  {f(`countdownPresets.${s}`)}
                </Button>
              ))}
            </div>
          </Field>
          <TextField id="step-message" label={f("message")} value={step.message} onChange={(message) => onChange({ ...step, message })} hint={f("countdownMessageHint")} />
          <Hint>{f("countdownHint")}</Hint>
        </>
      );
    case StepType.PLAYER:
      return (
        <>
          <Field>
            <FieldLabel>{f("playerAction")}</FieldLabel>
            <Choice<PlayerAction> value={step.action} options={PLAYER_ACTIONS} label={(a) => t(`playerActions.${a}`)} onChange={(action) => onChange({ ...step, action })} ariaLabel={f("playerAction")} />
          </Field>
          <TextField id="step-player" label={f("player")} value={step.player} onChange={(player) => onChange({ ...step, player })} placeholder="{player}" hint={f("playerHint")} />
          {(step.action === "kick" || step.action === "ban") && (
            <TextField id="step-reason" label={f("reason")} value={step.reason ?? ""} onChange={(reason) => onChange({ ...step, reason })} />
          )}
        </>
      );
    case StepType.WAIT:
      return (
        <Field>
          <FieldLabel htmlFor="step-wait">{f("waitFor")}</FieldLabel>
          <DurationInput id="step-wait" seconds={step.seconds} onChange={(seconds) => onChange({ ...step, seconds })} />
        </Field>
      );
    case StepType.WAIT_STATUS:
      return (
        <>
          <Field>
            <FieldLabel>{f("waitStatus")}</FieldLabel>
            <Choice<string> value={step.status} options={SERVER_STATUSES} label={(s) => t(`statuses.${s}`)} onChange={(status) => onChange({ ...step, status })} ariaLabel={f("waitStatus")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="step-timeout">{f("timeout")}</FieldLabel>
            <DurationInput id="step-timeout" min={5} seconds={step.timeoutSec} onChange={(timeoutSec) => onChange({ ...step, timeoutSec })} />
            <FieldDescription>{f("timeoutHint")}</FieldDescription>
          </Field>
        </>
      );
    case StepType.BACKUP:
      return (
        <>
          <TextField id="step-backup" label={f("backupName")} value={step.nameTemplate} onChange={(nameTemplate) => onChange({ ...step, nameTemplate })} hint={f("backupNameHint")} mono />
          <Field>
            <FieldLabel htmlFor="step-backup-desc">{f("backupDescription")}</FieldLabel>
            <Input id="step-backup-desc" value={step.description ?? ""} onChange={(e) => onChange({ ...step, description: e.target.value || undefined })} />
          </Field>
        </>
      );
    case StepType.CONDITION:
      return (
        <>
          <ConditionsEditor value={step.conditions} onChange={(conditions) => onChange({ ...step, conditions })} emptyText={f("conditionEmpty")} />
          <Hint>{f("conditionHint")}</Hint>
        </>
      );
    case StepType.RUN_TASK: {
      const ids = tasks.map((task) => task.id);
      const name = (id: string) => tasks.find((task) => task.id === id)?.name ?? f("pickTask");
      return (
        <>
          <Field>
            <FieldLabel>{f("task")}</FieldLabel>
            {ids.length ? (
              <Choice<string> value={step.taskId} options={ids} label={name} onChange={(taskId) => onChange({ ...step, taskId })} ariaLabel={f("task")} />
            ) : (
              <FieldDescription>{f("noOtherTasks")}</FieldDescription>
            )}
          </Field>
          <Hint>{f("runTaskHint")}</Hint>
        </>
      );
    }
    case StepType.EXIT:
      return <Hint>{f("exitHint")}</Hint>;
    case StepType.NOTIFY:
      return <NotifyFields step={step} onChange={onChange} />;
    case StepType.TELEGRAM:
      return (
        <>
          <Field>
            <FieldLabel htmlFor="step-chat">{f("chatId")}</FieldLabel>
            <Input id="step-chat" className="font-mono" value={step.chatId} placeholder="-1001234567890" onChange={(e) => onChange({ ...step, chatId: e.target.value.trim() })} />
            <FieldDescription>{f("telegramChatHint")}</FieldDescription>
          </Field>
          <TextField id="step-text" label={f("text")} value={step.text} onChange={(text) => onChange({ ...step, text })} area />
          <Field>
            <FieldLabel htmlFor="step-token">{f("botTokenOptional")}</FieldLabel>
            <Input id="step-token" type="password" autoComplete="off" className="font-mono" value={step.botToken ?? ""} onChange={(e) => onChange({ ...step, botToken: e.target.value.trim() || undefined })} />
            <FieldDescription>{f("telegramTokenHint")}</FieldDescription>
          </Field>
        </>
      );
    case StepType.DISCORD:
      return (
        <>
          <Field>
            <FieldLabel htmlFor="step-hook">{f("discordWebhook")}</FieldLabel>
            <Input id="step-hook" type="password" autoComplete="off" className="font-mono" value={step.webhookUrl} placeholder="https://discord.com/api/webhooks/..." onChange={(e) => onChange({ ...step, webhookUrl: e.target.value.trim() })} />
            <FieldDescription>{f("discordHint")}</FieldDescription>
          </Field>
          <TextField id="step-text" label={f("text")} value={step.text} onChange={(text) => onChange({ ...step, text })} area />
          <Field>
            <FieldLabel htmlFor="step-username">{f("discordName")}</FieldLabel>
            <Input id="step-username" value={step.username ?? ""} placeholder="Kubek" onChange={(e) => onChange({ ...step, username: e.target.value || undefined })} />
          </Field>
        </>
      );
    case StepType.WEBHOOK:
      return <WebhookFields step={step} onChange={onChange} />;
  }
}

/** Save stays disabled until these are filled */
export function stepIncomplete(step: SchedulerStep): boolean {
  switch (step.type) {
    case StepType.COMMAND:
      return !step.command.trim();
    case StepType.MESSAGE:
    case StepType.NOTIFY:
      return !step.text.trim() || (step.type === StepType.NOTIFY && step.recipients === "users" && !step.userIds?.length);
    case StepType.PLAYER:
      return !step.player.trim();
    case StepType.BACKUP:
      return !step.nameTemplate.trim();
    case StepType.RUN_TASK:
      return !step.taskId;
    case StepType.TELEGRAM:
      return !step.chatId || !step.text.trim();
    case StepType.DISCORD:
      return !step.webhookUrl || !step.text.trim();
    case StepType.WEBHOOK:
      return !/^https?:\/\/.+/.test(step.url);
    default:
      return false;
  }
}
