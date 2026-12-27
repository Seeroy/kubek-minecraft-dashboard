"use client";

import { useNotifications } from "@/modules/notifications";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { getApiErrorMessage } from "@/shared/lib/get-api-error-message";
import { confirmDialog } from "@/shared/modals";
import { Button } from "@/shared/ui/button";
import { CopyButton } from "@/shared/ui/CopyButton";
import { Private } from "@/shared/ui/private";
import { SettingsField } from "@/shared/ui/settings";
import { Spinner } from "@/shared/ui/spinner";
import { KeyRound, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useIssueSshKeyMutation, useOwnSshKeyQuery, useRemoveSshKeyMutation } from "../../api/accounts.queries";

const FILE_NAME = "kubek_sftp_key";

function download(content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = FILE_NAME;
  link.click();
  URL.revokeObjectURL(url);
}

interface SshKeyFieldProps {
  enabled: boolean;
  host: string;
  port: number;
  username: string;
}

/** Switches your SFTP login between the password and a key pair */
export function SshKeyField({ enabled, host, port, username }: SshKeyFieldProps) {
  const { t } = useTranslation("modules.settings.general.sftp.key");
  const { notify } = useNotifications();
  const setAt = useOwnSshKeyQuery().data?.setAt ?? null;
  const issue = useIssueSshKeyMutation();
  const remove = useRemoveSshKeyMutation();
  // Shown only right after the download, the key can't be fetched again
  const [downloaded, setDownloaded] = useState(false);

  const onError = (error: unknown) => notify({ type: "error", title: t("failed"), message: getApiErrorMessage(error) });
  const confirm = (kind: "confirmReissue" | "confirmRemove", confirmText: string) =>
    confirmDialog({ title: t(`${kind}.title`), description: t(`${kind}.description`), confirmText, cancelText: t("cancel"), variant: "destructive", icon: KeyRound });

  const create = async () => {
    if (setAt && !(await confirm("confirmReissue", t("reissue")))) return;
    issue.mutate(undefined, {
      onSuccess: ({ privateKey }) => {
        download(privateKey);
        setDownloaded(true);
      },
      onError,
    });
  };

  const drop = async () => {
    if (!(await confirm("confirmRemove", t("remove")))) return;
    remove.mutate(undefined, { onSuccess: () => setDownloaded(false), onError });
  };

  const commands = `chmod 600 ${FILE_NAME}\nsftp -i ${FILE_NAME} -P ${port} ${username}@${host}`;

  return (
    <SettingsField wide label={t("label")} icon={KeyRound} hint={setAt ? t("activeHint", new Date(setAt).toLocaleDateString()) : t("passwordHint")}>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void create()} disabled={!enabled || issue.isPending}>
          {issue.isPending ? <Spinner /> : setAt ? <RotateCcw /> : <KeyRound />}
          {setAt ? t("reissue") : t("create")}
        </Button>
        {setAt && (
          <Button variant="ghost" onClick={() => void drop()} disabled={remove.isPending}>
            {remove.isPending ? <Spinner /> : <Trash2 />}
            {t("remove")}
          </Button>
        )}
      </div>
      {downloaded && setAt && (
        <div className="rounded-md border border-warn/25 bg-warn/9 px-3 py-2.5 text-[12.5px]">
          <p className="font-medium">{t("downloaded")}</p>
          <p className="mt-1 text-muted-foreground">{t("usage")}</p>
          <div className="mt-2 flex items-start justify-between gap-2">
            <pre className="min-w-0 overflow-x-auto font-mono text-[12px]">
              chmod 600 {FILE_NAME}
              {"\n"}sftp -i {FILE_NAME} -P {port} {username}@<Private>{host}</Private>
            </pre>
            <CopyButton value={commands} title={t("copy")} />
          </div>
        </div>
      )}
    </SettingsField>
  );
}
