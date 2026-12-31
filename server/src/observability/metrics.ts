import { monitorEventLoopDelay } from "node:perf_hooks";

// Métricas no formato de texto do Prometheus, sem dependências: contador, medidor (gauge) e histograma, com teto de séries
// por métrica (um rótulo com valor solto, como um id, nunca pode encher a memória).

type Labels = Record<string, string>;
const MAX_SERIES = 300;

function escapeLabel(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, '\\"');
}

function labelText(labels: Labels): string {
  const names = Object.keys(labels);
  if (names.length === 0) return "";
  return "{" + names.map((n) => `${n}="${escapeLabel(labels[n])}"`).join(",") + "}";
}

function seriesKey(names: readonly string[], labels: Labels): string {
  return names.map((n) => labels[n] ?? "").join("\u0001");
}

function pick(names: readonly string[], labels: Labels): Labels {
  const out: Labels = {};
  for (const n of names) out[n] = labels[n] ?? "";
  return out;
}

function num(value: number): string {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "+Inf" : "-Inf";
  return String(value);
}

export class Counter {
  private readonly series = new Map<string, { labels: Labels; value: number }>();
  constructor(readonly name: string, readonly help: string, private readonly labelNames: readonly string[] = []) {}

  inc(labels: Labels = {}, by = 1): void {
    const key = seriesKey(this.labelNames, labels);
    let s = this.series.get(key);
    if (!s) {
      if (this.series.size >= MAX_SERIES) return;
      s = { labels: pick(this.labelNames, labels), value: 0 };
      this.series.set(key, s);
    }
    s.value += by;
  }

  value(labels: Labels = {}): number {
    return this.series.get(seriesKey(this.labelNames, labels))?.value ?? 0;
  }

  render(): string[] {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} counter`];
    for (const s of this.series.values()) lines.push(`${this.name}${labelText(s.labels)} ${num(s.value)}`);
    return lines;
  }
}

export class Gauge {
  private value = 0;
  constructor(readonly name: string, readonly help: string, private readonly collect?: () => number) {}

  inc(by = 1): void {
    this.value += by;
  }

  dec(by = 1): void {
    this.value -= by;
  }

  set(v: number): void {
    this.value = v;
  }

  current(): number {
    return this.collect ? this.collect() : this.value;
  }

  render(): string[] {
    return [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} gauge`, `${this.name} ${num(this.current())}`];
  }
}

export class Histogram {
  private readonly series = new Map<string, { labels: Labels; counts: number[]; sum: number; count: number }>();
  constructor(readonly name: string, readonly help: string, private readonly labelNames: readonly string[], private readonly buckets: readonly number[]) {}

  observe(labels: Labels, value: number): void {
    const key = seriesKey(this.labelNames, labels);
    let s = this.series.get(key);
    if (!s) {
      if (this.series.size >= MAX_SERIES) return;
      s = { labels: pick(this.labelNames, labels), counts: this.buckets.map(() => 0), sum: 0, count: 0 };
      this.series.set(key, s);
    }
    this.buckets.forEach((le, i) => {
      if (value <= le) s!.counts[i] += 1;
    });
    s.sum += value;
    s.count += 1;
  }

  render(): string[] {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} histogram`];
    for (const s of this.series.values()) {
      this.buckets.forEach((le, i) => lines.push(`${this.name}_bucket${labelText({ ...s.labels, le: num(le) })} ${s.counts[i]}`));
      lines.push(`${this.name}_bucket${labelText({ ...s.labels, le: "+Inf" })} ${s.count}`);
      lines.push(`${this.name}_sum${labelText(s.labels)} ${num(s.sum)}`);
      lines.push(`${this.name}_count${labelText(s.labels)} ${s.count}`);
    }
    return lines;
  }
}

type Metric = Counter | Gauge | Histogram;

export class Registry {
  private readonly metrics: Metric[] = [];

  add<T extends Metric>(metric: T): T {
    this.metrics.push(metric);
    return metric;
  }

  render(): string {
    return this.metrics.flatMap((m) => m.render()).join("\n") + "\n";
  }
}

export const registry = new Registry();

/** Tempos de resposta de HTTP, em segundos. */
export const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

export const httpRequests = registry.add(new Counter("sirius_http_requests_total", "Pedidos HTTP terminados.", ["method", "route", "status"]));
export const httpDuration = registry.add(new Histogram("sirius_http_request_duration_seconds", "Tempo de resposta dos pedidos HTTP (sem as conexões de tempo real).", ["method", "route"], DURATION_BUCKETS));
export const httpInFlight = registry.add(new Gauge("sirius_http_requests_in_flight", "Pedidos HTTP em andamento agora."));
export const appErrors = registry.add(new Counter("sirius_errors_total", "Erros registrados pelo servidor.", ["kind"]));

const loop = monitorEventLoopDelay({ resolution: 20 });
loop.enable();
const startedAt = Date.now();

registry.add(new Gauge("sirius_process_uptime_seconds", "Segundos desde que o servidor iniciou.", () => (Date.now() - startedAt) / 1000));
registry.add(new Gauge("sirius_process_resident_memory_bytes", "Memória residente do processo.", () => process.memoryUsage().rss));
registry.add(new Gauge("sirius_process_heap_used_bytes", "Heap do Node em uso.", () => process.memoryUsage().heapUsed));
registry.add(new Gauge("sirius_process_cpu_seconds_total", "Tempo de CPU do processo (usuário + sistema).", () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e6;
}));
registry.add(new Gauge("sirius_eventloop_lag_p99_seconds", "Atraso do laço de eventos (percentil 99 desde o último 'scrape').", () => {
  const v = loop.percentile(99) / 1e9;
  loop.reset();
  return v;
}));

/** Liga um medidor que lê o valor na hora da coleta (ex.: conexões de tempo real abertas). */
export function addGauge(name: string, help: string, collect: () => number): void {
  registry.add(new Gauge(name, help, collect));
}
