export type TemplateVars = Record<string, string>;

// {{name}} from old backup templates or {name}, never a mix of the two
const VAR = /\{\{\s*([a-zA-Z][a-zA-Z0-9]*)\s*\}\}|\{([a-zA-Z][a-zA-Z0-9]*)\}/g;

/** Replaces {name} (and the old {{name}}), unknown names stay as they are */
export function render(template: string, vars: TemplateVars): string {
  return template.replace(VAR, (whole, doubled?: string, single?: string) => {
    const name = (doubled ?? single)!;
    return Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : whole;
  });
}

// No line breaks from variables, chat text must not become a second command
export function renderCommand(template: string, vars: TemplateVars): string {
  const flat: TemplateVars = {};
  for (const [key, value] of Object.entries(vars)) {
    flat[key] = value.replace(/[\r\n]+/g, " ");
  }
  return render(template, flat);
}

/** Time variables in the task timezone */
export function timeVars(now: number, timezone: string | null): TemplateVars {
  const opts = timezone ? { timeZone: timezone } : {};
  const parts = new Intl.DateTimeFormat("en-CA", {
    ...opts,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  const time = `${get("hour")}:${get("minute")}`;
  return {
    date,
    time,
    datetime: `${date} ${time}`,
    // Safe in file names, the old backup template used it
    stamp: `${date}_${get("hour")}-${get("minute")}-${get("second")}`,
  };
}

/** "5 min", "1 min 30 s", "45 s" for countdown messages */
export function humanSeconds(total: number): string {
  const min = Math.floor(total / 60);
  const sec = total % 60;
  if (min && sec) return `${min} min ${sec} s`;
  if (min) return `${min} min`;
  return `${sec} s`;
}
