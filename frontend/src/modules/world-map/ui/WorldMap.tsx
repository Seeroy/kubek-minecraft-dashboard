"use client";

import { useServerStore } from "@/modules/server/contexts/server-context";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { API_URL } from "@/shared/lib/http/api-url";
import { Button } from "@/shared/ui/button";
import { LoadError } from "@/shared/ui/load-error";
import { NoServerEmpty } from "@/shared/ui/NoServerEmpty";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import { ExternalLink, RotateCw } from "lucide-react";
import { useState } from "react";
import { useWorldMapStatus, useWorldMapTicket } from "../api/world-map.queries";
import { MapSetup } from "./MapSetup";

const FRAME = "h-[calc(100dvh-11rem)] min-h-[420px] w-full rounded-lg border border-border";

function ServerMap({ serverId }: { serverId: string }) {
  const { t } = useTranslation("modules.worldMap");
  const status = useWorldMapStatus(serverId);
  const ready = status.data?.state === "ready";
  const ticket = useWorldMapTicket(serverId, ready);
  // Bumped to load the page again
  const [reload, setReload] = useState(0);
  const src = ticket.data && `${API_URL}/${ticket.data.path}`;

  const refresh = () => {
    void ticket.refetch();
    setReload((value) => value + 1);
  };

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          src && (
            <>
              <Button variant="outline" onClick={refresh}>
                <RotateCw />
                {t("reload")}
              </Button>
              <Button variant="outline" render={<a href={src} target="_blank" rel="noreferrer" />} nativeButton={false}>
                <ExternalLink />
                {t("openInTab")}
              </Button>
            </>
          )
        }
      />

      {status.isError || ticket.isError ? (
        <LoadError onRetry={() => void (status.isError ? status.refetch() : ticket.refetch())} retrying={status.isRefetching || ticket.isRefetching} />
      ) : status.data && status.data.state !== "ready" ? (
        <MapSetup serverId={serverId} state={status.data.state} running={status.data.running} />
      ) : src ? (
        // No allow-same-origin: the files come from the server folder
        <iframe key={`${src}:${reload}`} src={src} title={t("title")} sandbox="allow-scripts" allow="fullscreen" className={FRAME} />
      ) : (
        <Skeleton className={FRAME} />
      )}
    </>
  );
}

export function WorldMap() {
  const { t } = useTranslation("modules.worldMap");
  const { selectedServer } = useServerStore();

  return (
    <div className="stagger-enter">
      {selectedServer ? <ServerMap key={selectedServer.id} serverId={selectedServer.id} /> : <NoServerEmpty title={t("noServer")} />}
    </div>
  );
}
