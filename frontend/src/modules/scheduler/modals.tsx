"use client";
import { useThisModal } from "@/shared/hooks/useThisModal";
import { lazy } from "react";

export const RUN_INFO_MODAL_ID = "scheduler/run-info";

const RunInfoModal = lazy(() => import("./modals/RunInfoModal"));

export function SchedulerModalsRegistration() {
  useThisModal({ id: RUN_INFO_MODAL_ID, component: RunInfoModal, module: "scheduler" });
  return null;
}
