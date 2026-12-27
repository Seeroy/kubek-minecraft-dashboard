"use client";

import type { SleepSettings, SleepView } from "@/api";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { DataReveal } from "@/shared/ui/data-reveal";
import { Input } from "@/shared/ui/input";
import { LoadError } from "@/shared/ui/load-error";
import { SaveBar, SettingsField, SettingsGroup } from "@/shared/ui/settings";
import { Switch } from "@/shared/ui/switch";
import { Clock, ListChecks, MessageSquare, Moon, ScrollText, TriangleAlert } from "lucide-react";
import { useSleepSettings } from "../hooks/useSleepSettings";

interface SleepData {
  view: Pick<SleepView, "sleeping" | "lastStartSeconds" | "unsupported">;
  values: SleepSettings;
}

const SAMPLE: SleepData = {
  view: { sleeping: false, lastStartSeconds: 40, unsupported: null },
  values: { enabled: true, idleMinutes: 10, whitelistOnly: false, note: "Sleeping, join to wake it up", message: "Server is starting, join again soon" },
};

/** Server settings tab: stop an empty server and wake it on join */
export function SleepSettingsTab({ serverId }: { serverId: string }) {
  const { t } = useTranslation("modules.serverSettings.sleep");
  const sleep = useSleepSettings(serverId);
  const { view, values, changed, canEdit, set } = sleep;

  return (
    <>
      <DataReveal<SleepData>
        id="server-settings-sleep"
        data={view && values ? { view, values } : undefined}
        sample={SAMPLE}
        error={sleep.failed && <LoadError onRetry={sleep.retry} retrying={sleep.retrying} />}
      >
        {({ view, values }) => (
          <fieldset disabled={!canEdit || !!view.unsupported} className="min-w-0">
            {view.unsupported && (
              <Alert className="mb-6">
                <TriangleAlert />
                <AlertDescription>{t(`unsupported.${view.unsupported}`)}</AlertDescription>
              </Alert>
            )}

            <SettingsGroup
              tone="blue"
              icon={Moon}
              title={t("title")}
              description={view.sleeping ? t("asleep") : t("description")}
              note={t("limits")}
            >
              <SettingsField inline label={t("enable")} icon={Moon} hint={t("enableHint")} changed={changed.includes("enabled")}>
                <Switch checked={values.enabled} disabled={!canEdit || !!view.unsupported} onCheckedChange={(value) => set("enabled", value)} aria-label={t("enable")} />
              </SettingsField>
              <SettingsField inline label={t("whitelistOnly")} icon={ListChecks} hint={t("whitelistOnlyHint")} changed={changed.includes("whitelistOnly")}>
                <Switch checked={values.whitelistOnly} disabled={!canEdit || !!view.unsupported} onCheckedChange={(value) => set("whitelistOnly", value)} aria-label={t("whitelistOnly")} />
              </SettingsField>
              <SettingsField
                label={t("idleMinutes")}
                icon={Clock}
                hint={view.lastStartSeconds ? t("lastStart", view.lastStartSeconds) : t("noStartYet")}
                changed={changed.includes("idleMinutes")}
                htmlFor="sleep-idle"
              >
                <Input
                  id="sleep-idle"
                  type="number"
                  min={1}
                  max={1440}
                  className="font-mono"
                  aria-invalid={!sleep.valid}
                  value={Number.isNaN(values.idleMinutes) ? "" : values.idleMinutes}
                  onChange={(event) => set("idleMinutes", event.target.valueAsNumber)}
                />
              </SettingsField>
            </SettingsGroup>

            <SettingsGroup tone="green" icon={MessageSquare} title={t("textsTitle")} description={t("textsDescription")}>
              <SettingsField wide label={t("note")} icon={ScrollText} changed={changed.includes("note")} htmlFor="sleep-note">
                <Input id="sleep-note" maxLength={100} value={values.note} onChange={(event) => set("note", event.target.value)} />
              </SettingsField>
              <SettingsField wide label={t("message")} icon={MessageSquare} hint={t("messageHint")} changed={changed.includes("message")} htmlFor="sleep-message">
                <Input id="sleep-message" maxLength={200} value={values.message} onChange={(event) => set("message", event.target.value)} />
              </SettingsField>
            </SettingsGroup>
          </fieldset>
        )}
      </DataReveal>

      {canEdit && <SaveBar count={sleep.valid ? changed.length : 0} saving={sleep.saving} onSave={sleep.save} onReset={sleep.reset} />}
    </>
  );
}
