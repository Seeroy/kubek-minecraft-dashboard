import os from "os";

const GiB = 1024 ** 3;

interface CpuTimes {
  idle: number;
  total: number;
}

function cpuTimes(): CpuTimes {
  let idle = 0;
  let total = 0;
  for (const { times } of os.cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

export const gigabytes = (bytes: number) => (bytes / GiB).toFixed(1);

/** Host and panel load, CPU averaged since the previous reading */
export class HostLoadMeter {
  private previous = cpuTimes();

  read(): string {
    const now = cpuTimes();
    const total = now.total - this.previous.total;
    const busy = total - (now.idle - this.previous.idle);
    this.previous = now;

    const cpu = total > 0 ? Math.round((busy / total) * 100) : 0;
    const used = os.totalmem() - os.freemem();
    const panel = Math.round(process.memoryUsage.rss() / 1024 ** 2);
    return `CPU ${cpu}%, RAM ${gigabytes(used)}/${gigabytes(os.totalmem())} GB, panel ${panel} MB`;
  }
}
