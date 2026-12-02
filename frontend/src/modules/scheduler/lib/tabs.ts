export const SCHEDULER_TABS = ["tasks", "runs"] as const;
export type SchedulerTab = (typeof SCHEDULER_TABS)[number];

/** Editor pages, prerendered next to the tabs */
export const EDITOR_ROUTES = ["new", "edit"] as const;
