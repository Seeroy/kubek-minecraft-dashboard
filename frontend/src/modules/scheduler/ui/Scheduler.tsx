"use client";
import { useServerStore, type Server } from "@/modules/server";
import { useRouteTab } from "@/shared/hooks/useRouteTab";
import { useTranslation } from "@/shared/hooks/useTranslation";
import { useAccess } from "@/shared/lib/access";
import { Button } from "@/shared/ui/button";
import { DataReveal } from "@/shared/ui/data-reveal";
import { NoServerEmpty } from "@/shared/ui/NoServerEmpty";
import { PageHeader } from "@/shared/ui/page-header";
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { AccessArea } from "@shared/access/areas";
import type { IScheduledTask } from "@shared/types/scheduler.types";
import { CalendarClock, Plus, ScrollText } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useScheduledTasksByServer, useTaskRunsByServer } from "../api/scheduler.queries";
import { SAMPLE_TASKS } from "../data/samples";
import { SCHEDULER_TABS, type SchedulerTab } from "../lib/tabs";
import { TaskEditor } from "../editor/TaskEditor";
import { RunsPanel } from "./RunsPanel";
import { TasksPanel } from "./TasksPanel";


function ServerScheduler({ server }: { server: Server }) {
  const { t } = useTranslation("modules.scheduler");
  const router = useRouter();
  const [tab, changeTab] = useRouteTab("/scheduler", SCHEDULER_TABS, "tasks");
  const tasks = useScheduledTasksByServer(server.id);
  // Unfiltered runs only feed the counter, the panel keeps its own filtered query
  const runs = useTaskRunsByServer(server.id);
  const canCreate = useAccess([AccessArea.SCHEDULER, "write"], server.id);

  const openForm = (task?: IScheduledTask) => router.push(task ? `/scheduler/edit?task=${task.id}` : "/scheduler/new");

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          canCreate && (
            <Button onClick={() => openForm()}>
              <Plus />
              {t("create")}
            </Button>
          )
        }
      />
      <Tabs value={tab} onValueChange={(value) => changeTab(value as SchedulerTab)} className="gap-4">
        <TabsList>
          <TabsTrigger value="tasks">
            <CalendarClock />
            {t("tabs.tasks")}
            {tasks.data && <TabsCount>{tasks.data.length}</TabsCount>}
          </TabsTrigger>
          <TabsTrigger value="runs">
            <ScrollText />
            {t("tabs.runs")}
            {runs.data && <TabsCount>{runs.data.total}</TabsCount>}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="tasks">
          <DataReveal id="scheduler-tasks" data={tasks.data ?? []} loading={tasks.isLoading} sample={SAMPLE_TASKS}>
            {(list) => <TasksPanel serverId={server.id} tasks={list} onEdit={openForm} onCreate={() => openForm()} />}
          </DataReveal>
        </TabsContent>
        <TabsContent value="runs">
          <RunsPanel serverId={server.id} tasks={tasks.data ?? []} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function EditorRoute({ server, isNew }: { server: Server; isNew: boolean }) {
  const taskId = useSearchParams().get("task");
  // Keyed so switching tasks starts from a clean draft
  return <TaskEditor key={isNew ? "new" : taskId} server={server} taskId={isNew ? null : taskId} />;
}

export default function Scheduler() {
  const { t } = useTranslation("modules.scheduler");
  const { selectedServer } = useServerStore();
  const segment = usePathname().split("/")[2];
  const editor = segment === "new" || segment === "edit";

  if (selectedServer && editor) {
    return (
      <Suspense fallback={null}>
        <EditorRoute key={selectedServer.id} server={selectedServer} isNew={segment === "new"} />
      </Suspense>
    );
  }

  return (
    <div className="stagger-enter">
      {selectedServer ? (
        // Keyed so filters reset on a server switch
        <ServerScheduler key={selectedServer.id} server={selectedServer} />
      ) : (
        <>
          <PageHeader title={t("title")} description={t("description")} />
          <NoServerEmpty title={t("noServer.title")} description={t("noServer.description")} />
        </>
      )}
    </div>
  );
}
