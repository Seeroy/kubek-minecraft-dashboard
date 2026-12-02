"use client";
import { useNotifications } from "@/modules/notifications";
import type { Server } from "@/modules/server";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { useAccess } from "@/shared/lib/access";
import { cn } from "@/shared/lib/cn";
import { formatRelative } from "@/shared/lib/formatRelative";
import { confirmDialog } from "@/shared/modals";
import { Button } from "@/shared/ui/button";
import { Field, FieldDescription } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Panel, PanelBody, PanelHead, PanelTitle } from "@/shared/ui/panel";
import { Plate } from "@/shared/ui/plate";
import { Spinner } from "@/shared/ui/spinner";
import { Switch } from "@/shared/ui/switch";
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { AccessArea } from "@shared/access/areas";
import { type IScheduledTask, type SchedulerStep, type SchedulerTrigger } from "@shared/types/scheduler.types";
import { ArrowLeft, Clock, History, ListChecks, Pencil, Play, Plus, Save, Settings2, Sparkles, Trash2, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useCreateScheduledTaskMutation, useRunNowMutation, useScheduledTasksByServer, useUpdateScheduledTaskMutation } from "../api/scheduler.queries";
import { TRIGGER_LOOK } from "../lib/catalog";
import { describeTrigger } from "../lib/describe";
import { browserTimeZone } from "../lib/look";
import { TEMPLATES, type TaskDraft } from "../lib/templates";
import { countSteps, duplicateStep, removeStep, replaceStep, updateList, type ListRef } from "../lib/tree";
import { availableVars } from "../lib/vars";
import { ConditionsEditor } from "./ConditionsEditor";
import { DurationInput } from "./controls";
import { StepDialog, type StepDialogState } from "./StepDialog";
import { StepList, type StepListActions } from "./StepList";
import { TaskHistory } from "./TaskHistory";
import { TimezoneSelect } from "./TimezoneSelect";
import { TriggerDialog, type TriggerDialogState } from "./TriggerDialog";

type EditorTab = "steps" | "triggers" | "settings" | "history";

const emptyDraft = (): TaskDraft => ({
  name: "",
  enabled: true,
  timezone: browserTimeZone(),
  triggers: [],
  conditions: { match: "all", items: [] },
  steps: [],
  options: {},
});

const draftOf = (task: IScheduledTask): TaskDraft => ({
  name: task.name,
  enabled: task.enabled,
  timezone: task.timezone ?? "",
  triggers: task.triggers,
  conditions: task.conditions,
  steps: task.steps,
  options: task.options,
});

function Templates({ onPick }: { onPick: (key: string) => void }) {
  const { t } = useTranslation("modules.scheduler");
  return (
    <Panel>
      <PanelHead>
        <Sparkles className="size-4 text-primary" />
        <PanelTitle>{t("templates.title")}</PanelTitle>
        <span className="text-xs text-muted-foreground">{t("templates.hint")}</span>
      </PanelHead>
      <PanelBody className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {TEMPLATES.map((template) => (
          <button
            key={template.key}
            type="button"
            onClick={() => onPick(template.key)}
            className="flex items-start gap-3 rounded-md border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-hover focus-visible:outline-2 focus-visible:outline-primary/70"
          >
            <Plate tone={template.tone}>
              <template.icon />
            </Plate>
            <span className="min-w-0">
              <b className="block text-[13.5px] font-semibold">{t(`templates.${template.key}.title`)}</b>
              <span className="block text-xs text-muted-foreground">{t(`templates.${template.key}.description`)}</span>
            </span>
          </button>
        ))}
      </PanelBody>
    </Panel>
  );
}

function TriggerRow({ trigger, readOnly, onEdit, onRemove }: { trigger: SchedulerTrigger; readOnly: boolean; onEdit: () => void; onRemove: () => void }) {
  const { t } = useTranslation("modules.scheduler");
  const look = TRIGGER_LOOK[trigger.type];
  return (
    <li className="flex min-h-14 items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
      <Plate tone={look.tone}>
        <look.icon />
      </Plate>
      <div className="min-w-0 flex-1">
        <b className="block truncate font-semibold">{t(`triggerTypes.${trigger.type}`)}</b>
        <span className="block truncate text-xs text-muted-foreground">{describeTrigger(trigger, t)}</span>
      </div>
      {!readOnly && (
        <div className="flex shrink-0 gap-0.5">
          <Button type="button" variant="ghost" size="icon-sm" title={t("editor.edit")} aria-label={t("editor.edit")} onClick={onEdit}>
            <Pencil />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="hover:bg-danger/10 hover:text-danger"
            title={t("editor.remove")}
            aria-label={t("editor.remove")}
            onClick={onRemove}
          >
            <Trash2 />
          </Button>
        </div>
      )}
    </li>
  );
}

export function TaskEditor({ server, taskId }: { server: Server; taskId: string | null }) {
  const { t } = useTranslation("modules.scheduler");
  const { t: tc } = useTranslation("modules.components");
  const router = useRouter();
  const { notify } = useNotifications();
  const tasks = useScheduledTasksByServer(server.id);
  const task = taskId ? tasks.data?.find((item) => item.id === taskId) : undefined;
  const canWrite = useAccess([AccessArea.SCHEDULER, "write"], server.id);
  const readOnly = !canWrite;

  const [draft, setDraft] = useState<TaskDraft | null>(() => (taskId ? null : emptyDraft()));
  const [saved, setSaved] = useState<string>(() => (taskId ? "" : JSON.stringify(emptyDraft())));
  const [tab, setTab] = useState<EditorTab>("steps");
  const [stepDialog, setStepDialog] = useState<StepDialogState | null>(null);
  const [addTarget, setAddTarget] = useState<ListRef | null>(null);
  const [triggerDialog, setTriggerDialog] = useState<TriggerDialogState | null>(null);
  const [nameError, setNameError] = useState(false);

  const create = useCreateScheduledTaskMutation(server.id);
  const update = useUpdateScheduledTaskMutation(server.id);
  const runNow = useRunNowMutation(server.id);
  const pending = create.isPending || update.isPending;

  // On a direct link the task loads after the first render
  if (task && !draft) {
    const loaded = draftOf(task);
    setDraft(loaded);
    setSaved(JSON.stringify(loaded));
  }

  const dirty = !!draft && JSON.stringify(draft) !== saved;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const otherTasks = useMemo(() => (tasks.data ?? []).filter((item) => item.id !== taskId), [tasks.data, taskId]);
  const vars = useMemo(() => availableVars(draft?.triggers ?? []), [draft?.triggers]);

  if (taskId && !draft) {
    if (tasks.isLoading) {
      return (
        <div className="grid place-items-center py-24">
          <Spinner />
        </div>
      );
    }
    return (
      <Panel className="grid place-items-center gap-3 py-16 text-center">
        <p className="text-muted-foreground">{t("editor.notFound")}</p>
        <Button variant="outline" onClick={() => router.push("/scheduler")}>
          <ArrowLeft />
          {t("editor.backToList")}
        </Button>
      </Panel>
    );
  }
  if (!draft) return null;

  const patch = (next: Partial<TaskDraft>) => setDraft({ ...draft, ...next });
  const setSteps = (fn: (steps: SchedulerStep[]) => SchedulerStep[]) => setDraft((current) => current && { ...current, steps: fn(current.steps) });

  const actions: StepListActions = {
    edit: (step) => {
      setAddTarget(null);
      setStepDialog({ step, isNew: false });
    },
    duplicate: (id) => setSteps((steps) => duplicateStep(steps, id)),
    remove: (id) => setSteps((steps) => removeStep(steps, id)),
    add: (ref) => {
      setAddTarget(ref);
      setStepDialog({ step: null, isNew: true });
    },
    reorder: (ref, next) => setSteps((steps) => updateList(steps, ref, () => next)),
    taskName: (id) => otherTasks.find((item) => item.id === id)?.name,
    readOnly,
  };

  const saveStep = (step: SchedulerStep) => {
    if (stepDialog?.isNew) {
      const ref = addTarget ?? { parentId: null };
      setSteps((steps) => updateList(steps, ref, (list) => [...list, step]));
    } else {
      setSteps((steps) => replaceStep(steps, step));
    }
    setStepDialog(null);
  };

  const saveTrigger = (trigger: SchedulerTrigger) => {
    const exists = draft.triggers.some((item) => item.id === trigger.id);
    patch({ triggers: exists ? draft.triggers.map((item) => (item.id === trigger.id ? trigger : item)) : [...draft.triggers, trigger] });
    setTriggerDialog(null);
  };

  const applyTemplate = (key: string) => {
    const template = TEMPLATES.find((item) => item.key === key);
    if (!template) return;
    const built = template.build(t);
    setDraft({ ...draft, ...built });
  };

  const leave = async () => {
    if (dirty) {
      const ok = await confirmDialog({
        title: t("editor.leaveTitle"),
        description: t("editor.leaveDescription"),
        confirmText: t("editor.leaveConfirm"),
        cancelText: t("editor.cancel"),
        variant: "destructive",
      });
      if (!ok) return;
    }
    router.push("/scheduler");
  };

  const save = async () => {
    if (!draft.name.trim()) {
      setNameError(true);
      return;
    }
    if (!draft.steps.length) {
      notify({ type: "error", title: t("editor.noSteps") });
      setTab("steps");
      return;
    }
    const payload = { ...draft, name: draft.name.trim(), timezone: draft.timezone || null };
    if (task) {
      const updated = await update.mutateAsync({ id: task.id, data: payload });
      const next = draftOf(updated);
      setDraft(next);
      setSaved(JSON.stringify(next));
      notify({ type: "success", title: t("toasts.updated") });
    } else {
      const created = await create.mutateAsync(payload);
      setSaved(JSON.stringify(draft));
      notify({ type: "success", title: t("toasts.created") });
      router.replace(`/scheduler/edit?task=${created.id}`);
    }
  };

  const run = async () => {
    if (!task) return;
    await runNow.mutateAsync(task.id);
    notify({ type: "info", title: t("toasts.started", task.name) });
    setTab("history");
  };

  const stepCount = countSteps(draft.steps);
  const conditionCount = draft.conditions.items.length;

  return (
    <div className="stagger-enter grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" aria-label={t("editor.backToList")} title={t("editor.backToList")} onClick={() => void leave()}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <Input
            value={draft.name}
            readOnly={readOnly}
            maxLength={120}
            placeholder={t("editor.namePlaceholder")}
            aria-label={t("editor.name")}
            aria-invalid={nameError}
            onChange={(e) => {
              setNameError(false);
              patch({ name: e.target.value });
            }}
            className="h-10 max-w-xl border-transparent bg-transparent px-2 text-[20px] font-semibold tracking-[-0.01em] shadow-none hover:border-border focus-visible:border-border"
          />
          <p className="px-2 text-xs text-muted-foreground">
            {task ? t("editor.editing", server.name) : t("editor.creating", server.name)}
            {dirty && <span className="ml-2 text-warn">{t("editor.unsaved")}</span>}
          </p>
        </div>
        <label className="flex h-ctl cursor-pointer items-center gap-2 font-medium">
          {t("editor.enabled")}
          <Switch checked={draft.enabled} disabled={readOnly} onCheckedChange={(enabled) => patch({ enabled })} />
        </label>
        {task && canWrite && (
          <Button variant="outline" disabled={dirty || runNow.isPending} title={dirty ? t("editor.saveBeforeRun") : undefined} onClick={() => void run()}>
            {runNow.isPending ? <Spinner /> : <Play />}
            {t("tasks.runNow")}
          </Button>
        )}
        {canWrite && (
          <Button disabled={pending || (!dirty && !!task)} onClick={() => void save()}>
            {pending ? <Spinner /> : <Save />}
            {task ? t("editor.save") : t("editor.create")}
          </Button>
        )}
      </div>

      {!task && !draft.steps.length && !readOnly && <Templates onPick={applyTemplate} />}

      <Tabs value={tab} onValueChange={(value) => setTab(value as EditorTab)} className="gap-4">
        <TabsList className="max-w-full overflow-x-auto scrollbar-hide">
          <TabsTrigger value="steps">
            <ListChecks />
            {t("editor.tabs.steps")}
            <TabsCount>{stepCount}</TabsCount>
          </TabsTrigger>
          <TabsTrigger value="triggers">
            <Zap />
            {t("editor.tabs.triggers")}
            <TabsCount>{draft.triggers.length + conditionCount}</TabsCount>
          </TabsTrigger>
          <TabsTrigger value="settings">
            <Settings2 />
            {t("editor.tabs.settings")}
          </TabsTrigger>
          {task && (
            <TabsTrigger value="history">
              <History />
              {t("editor.tabs.history")}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="steps">
          <Panel>
            <PanelBody className="grid gap-3">
              <div>
                <div className="label-caps">{t("editor.stepsTitle")}</div>
                <p className="mt-1 text-[13px] text-muted-foreground">{t("editor.stepsHint")}</p>
              </div>
              {draft.steps.length ? (
                <StepList steps={draft.steps} listRef={{ parentId: null }} actions={actions} />
              ) : (
                <div className="rounded-lg border border-dashed border-border py-10 text-center text-[13px] text-muted-foreground">{t("editor.stepsEmpty")}</div>
              )}
              {!readOnly && (
                <Button type="button" variant="outline" className="justify-self-start" onClick={() => actions.add({ parentId: null })}>
                  <Plus />
                  {t("editor.addStep")}
                </Button>
              )}
            </PanelBody>
          </Panel>
        </TabsContent>

        <TabsContent value="triggers" className="grid gap-4">
          <Panel>
            <PanelBody className="grid gap-3">
              <div>
                <div className="label-caps">{t("editor.triggers.title")}</div>
                <p className="mt-1 text-[13px] text-muted-foreground">{t("editor.triggers.hint")}</p>
              </div>
              {draft.triggers.length ? (
                <ul className="grid gap-2">
                  {draft.triggers.map((trigger) => (
                    <TriggerRow
                      key={trigger.id}
                      trigger={trigger}
                      readOnly={readOnly}
                      onEdit={() => setTriggerDialog({ trigger, isNew: false })}
                      onRemove={() => patch({ triggers: draft.triggers.filter((item) => item.id !== trigger.id) })}
                    />
                  ))}
                </ul>
              ) : (
                <div className="rounded-lg border border-dashed border-border py-8 text-center text-[13px] text-muted-foreground">{t("editor.triggers.empty")}</div>
              )}
              {!readOnly && (
                <Button type="button" variant="outline" className="justify-self-start" onClick={() => setTriggerDialog({ trigger: null, isNew: true })}>
                  <Plus />
                  {t("editor.triggers.add")}
                </Button>
              )}
              <TimezoneSelect value={draft.timezone} onChange={(timezone) => patch({ timezone })} />
            </PanelBody>
          </Panel>

          <Panel>
            <PanelBody className="grid gap-3">
              <div>
                <div className="label-caps">{t("editor.conditions.title")}</div>
                <p className="mt-1 text-[13px] text-muted-foreground">{t("editor.conditions.hint")}</p>
              </div>
              <div className={cn(readOnly && "pointer-events-none opacity-70")}>
                <ConditionsEditor value={draft.conditions} onChange={(conditions) => patch({ conditions })} />
              </div>
            </PanelBody>
          </Panel>
        </TabsContent>

        <TabsContent value="settings">
          <Panel>
            <PanelBody className={cn("grid gap-4", readOnly && "pointer-events-none opacity-70")}>
              <Field>
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span>
                    <b className="block text-[13px] font-medium">{t("editor.settings.cooldown")}</b>
                    <span className="block text-xs text-muted-foreground">{t("editor.settings.cooldownHint")}</span>
                  </span>
                  <Switch
                    checked={!!draft.options.cooldownSec}
                    onCheckedChange={(on) => patch({ options: { ...draft.options, cooldownSec: on ? 600 : undefined } })}
                  />
                </label>
                {!!draft.options.cooldownSec && (
                  <DurationInput seconds={draft.options.cooldownSec} onChange={(cooldownSec) => patch({ options: { ...draft.options, cooldownSec } })} />
                )}
              </Field>
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span>
                  <b className="block text-[13px] font-medium">{t("editor.settings.notifyOnFailure")}</b>
                  <span className="block text-xs text-muted-foreground">{t("editor.settings.notifyOnFailureHint")}</span>
                </span>
                <Switch
                  checked={!!draft.options.notifyOnFailure}
                  onCheckedChange={(on) => patch({ options: { ...draft.options, notifyOnFailure: on || undefined } })}
                />
              </label>
              {task && (
                <FieldDescription className="flex items-center gap-1.5">
                  <Clock className="size-3.5" />
                  {t("editor.settings.meta", formatRelative(task.createdAt, tc("justNow")), formatRelative(task.updatedAt, tc("justNow")))}
                </FieldDescription>
              )}
            </PanelBody>
          </Panel>
        </TabsContent>

        {task && (
          <TabsContent value="history">
            <TaskHistory serverId={server.id} task={task} />
          </TabsContent>
        )}
      </Tabs>

      <StepDialog state={stepDialog} vars={vars} tasks={otherTasks} onSave={saveStep} onClose={() => setStepDialog(null)} />
      <TriggerDialog state={triggerDialog} timezone={draft.timezone} onSave={saveTrigger} onClose={() => setTriggerDialog(null)} />
    </div>
  );
}
