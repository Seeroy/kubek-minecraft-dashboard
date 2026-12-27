"use client";

import type { WorldMapStatus } from "@/api";
import { useNotifications } from "@/modules/notifications";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { useAccess } from "@/shared/lib/access";
import { getApiErrorMessage } from "@/shared/lib/get-api-error-message";
import { Button } from "@/shared/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/shared/ui/empty";
import { Spinner } from "@/shared/ui/spinner";
import { AccessArea } from "@shared/access/areas";
import { Download, FileDown, Map as MapIcon, MapPinOff, Power, type LucideIcon } from "lucide-react";
import { useAcceptDownloadMutation, useInstallWorldMapMutation } from "../api/world-map.queries";

type SetupState = Exclude<WorldMapStatus["state"], "ready">;

const ICONS: Record<SetupState, LucideIcon> = {
  unsupported: MapPinOff,
  not_installed: MapIcon,
  needs_start: Power,
  needs_consent: FileDown,
  rendering: MapIcon,
};

const MOJANG_EULA = "https://www.minecraft.net/eula";

/** What is left to do before the map can be shown */
export function MapSetup({ serverId, state, running }: { serverId: string; state: SetupState; running: boolean }) {
  const { t } = useTranslation("modules.worldMap");
  const { notify } = useNotifications();
  const install = useInstallWorldMapMutation(serverId);
  const accept = useAcceptDownloadMutation(serverId);
  const canInstall = useAccess([AccessArea.CONTENT, "write"], serverId);
  const canAccept = useAccess([AccessArea.SETTINGS, "write"], serverId);

  const onError = (error: unknown) => notify({ type: "error", title: t("failed"), message: getApiErrorMessage(error) });
  const Icon = ICONS[state];
  // The two states where the text depends on the server being up
  const variant = state === "needs_start" || state === "rendering" ? (running ? "Running" : "Stopped") : "";

  return (
    <Empty className="rounded-lg border border-solid border-border bg-card py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">{state === "rendering" && running ? <Spinner /> : <Icon />}</EmptyMedia>
        <EmptyTitle>{t(`${state}.title${variant}`)}</EmptyTitle>
        <EmptyDescription>{t(`${state}.description${variant}`)}</EmptyDescription>
      </EmptyHeader>

      {state === "not_installed" && canInstall && (
        <EmptyContent>
          <Button onClick={() => install.mutate(undefined, { onError })} disabled={install.isPending || install.isSuccess}>
            {install.isPending || install.isSuccess ? <Spinner /> : <Download />}
            {t("not_installed.action")}
          </Button>
        </EmptyContent>
      )}

      {state === "needs_consent" && (
        <EmptyContent>
          <Button onClick={() => accept.mutate(undefined, { onError })} disabled={!canAccept || accept.isPending}>
            {accept.isPending ? <Spinner /> : <FileDown />}
            {t("needs_consent.action")}
          </Button>
          <Button variant="link" size="sm" render={<a href={MOJANG_EULA} target="_blank" rel="noreferrer" />} nativeButton={false}>
            {t("needs_consent.eula")}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
}
