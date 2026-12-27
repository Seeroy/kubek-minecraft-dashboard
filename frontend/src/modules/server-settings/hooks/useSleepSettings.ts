"use client";

import { api, type SleepSettings } from "@/api";
import { useNotifications } from "@/modules/notifications";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { useAccess } from "@/shared/lib/access";
import { getApiErrorMessage } from "@/shared/lib/get-api-error-message";
import { qk } from "@/shared/queries/query-keys";
import { AccessArea } from "@shared/access/areas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

const KEYS = ["enabled", "idleMinutes", "whitelistOnly", "note", "message"] as const;

/** Sleep mode form, saved apart from server.properties */
export function useSleepSettings(serverId: string) {
  const { t } = useTranslation("modules.serverSettings.sleep");
  const { notify } = useNotifications();
  const queryClient = useQueryClient();
  const canEdit = useAccess([AccessArea.SETTINGS, "write"], serverId);
  // Only what the user touched, the rest follows the server
  const [changes, setChanges] = useState<Partial<SleepSettings>>({});

  const query = useQuery({
    queryKey: qk.sleep.detail(serverId),
    queryFn: () => api.sleep.get(serverId),
    // The server falls asleep and wakes on its own
    refetchInterval: 10_000,
    meta: { silent: true },
  });
  const mutation = useMutation({
    mutationFn: (settings: SleepSettings) => api.sleep.update(serverId, settings),
    meta: { silent: true },
    onSuccess: (view) => {
      queryClient.setQueryData(qk.sleep.detail(serverId), view);
      setChanges({});
    },
    onError: (error) => notify({ type: "error", title: t("failed"), message: getApiErrorMessage(error) }),
  });

  const view = query.data;
  const saved: SleepSettings | undefined = view && {
    enabled: view.enabled,
    idleMinutes: view.idleMinutes,
    whitelistOnly: view.whitelistOnly,
    // Never saved texts start from the ones in the panel language
    note: view.note || t("defaultNote"),
    message: view.message || t("defaultMessage"),
  };
  const values = saved && { ...saved, ...changes };
  const changed = KEYS.filter((key) => key in changes && changes[key] !== saved?.[key]);
  const idle = values?.idleMinutes ?? 0;
  const valid = Number.isInteger(idle) && idle >= 1 && idle <= 1440;

  return {
    view,
    values,
    changed,
    valid,
    canEdit,
    failed: query.isError,
    retry: () => void query.refetch(),
    retrying: query.isRefetching,
    saving: mutation.isPending,
    set: <K extends keyof SleepSettings>(key: K, value: SleepSettings[K]) => setChanges((current) => ({ ...current, [key]: value })),
    save: () => values && valid && mutation.mutate(values),
    reset: () => setChanges({}),
  };
}
