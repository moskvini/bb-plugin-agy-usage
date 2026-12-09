import { useCallback, useEffect, useRef, useState } from "react";
import { definePluginApp, experimental_Icon as Icon, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";

type Bucket = {
  id: string;
  name: string;
  window: string;
  remaining_fraction: number;
  reset_time: string;
};

type Usage = {
  accounts: { name: string; groups: { name: string; buckets: Bucket[] }[] | null; updatedAt: string | null; error: string | null }[];
};

const TIME_ZONE = "America/Los_Angeles";
const GRID_CLASS = "grid grid-cols-[max-content_minmax(0,1fr)_max-content_max-content] gap-x-2.5";
const WINDOW_ORDER: Record<string, number> = { "5h": 0, weekly: 1 };

const dateTimeFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

const fullDateTimeFormatter = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: TIME_ZONE,
});

const timeFormatter = new Intl.DateTimeFormat("ru-RU", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

function parseTimestamp(value: string): number | null {
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

function formatDateTime(value: string): string | null {
  const ms = parseTimestamp(value);
  return ms === null ? null : dateTimeFormatter.format(ms);
}

function formatFullDateTime(value: string): string {
  const ms = parseTimestamp(value);
  return ms === null ? value : fullDateTimeFormatter.format(ms);
}

function formatTime(value: string): string {
  const ms = parseTimestamp(value);
  return ms === null ? value : timeFormatter.format(ms);
}

function formatCountdown(resetTime: string, now: number): string | null {
  const target = parseTimestamp(resetTime);
  if (target === null) return null;
  const diffMs = target - now;
  if (diffMs <= 0) return "сейчас";
  const mins = Math.ceil(diffMs / 60_000);
  if (mins < 60) return `${mins}м`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return mins % 60 === 0 ? `${hours}ч` : `${hours}ч ${mins % 60}м`;
  const days = Math.floor(hours / 24);
  return hours % 24 === 0 ? `${days}д` : `${days}д ${hours % 24}ч`;
}

function shortWindowLabel(bucket: Bucket): string {
  if (bucket.window === "5h") return "5ч";
  if (bucket.window === "weekly") return "7д";
  return bucket.name;
}

function fullWindowLabel(bucket: Bucket): string {
  if (bucket.window === "5h") return "5 часов";
  if (bucket.window === "weekly") return "Неделя";
  return bucket.name;
}

function sortBuckets(buckets: Bucket[]): Bucket[] {
  return [...buckets].sort((a, b) => (WINDOW_ORDER[a.window] ?? 99) - (WINDOW_ORDER[b.window] ?? 99));
}

function barTone(remainingPercent: number): string {
  if (remainingPercent <= 5) return "bg-destructive";
  if (remainingPercent <= 20) return "bg-warning";
  return "bg-primary";
}

function textTone(remainingPercent: number): string {
  if (remainingPercent <= 5) return "text-destructive";
  if (remainingPercent <= 20) return "text-warning";
  return "text-sidebar-foreground";
}

function LoadingSkeleton() {
  return (
    <div role="status" aria-label="Загружаем лимиты…" className="space-y-2.5">
      {[0, 1].map((groupIndex) => (
        <div
          key={groupIndex}
          className="space-y-1.5 border-t border-sidebar-border pt-2.5 first:border-t-0 first:pt-0"
        >
          <div className="h-3 w-28 animate-pulse rounded bg-sidebar-border" />
          {[0, 1].map((rowIndex) => (
            <div key={rowIndex} className="flex h-5 items-center gap-2.5">
              <div className="h-2 w-5 animate-pulse rounded bg-sidebar-border" />
              <div className="h-1 flex-1 animate-pulse rounded-full bg-sidebar-border" />
              <div className="h-2 w-7 animate-pulse rounded bg-sidebar-border" />
              <div className="h-2 w-9 animate-pulse rounded bg-sidebar-border" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function BucketRow({ bucket, now }: { bucket: Bucket; now: number }) {
  const [expanded, setExpanded] = useState(false);
  const percent = Math.max(0, Math.min(100, Math.round(bucket.remaining_fraction * 100)));
  const shortLabel = shortWindowLabel(bucket);
  const fullLabel = fullWindowLabel(bucket);
  const countdown = formatCountdown(bucket.reset_time, now);
  const resetAt = formatDateTime(bucket.reset_time);
  const resetDetail =
    resetAt !== null
      ? `сброс ${resetAt}`
      : percent === 100
        ? "лимит полный"
        : "время сброса неизвестно";
  const barWidth = percent === 0 ? "0%" : `${Math.max(2, percent)}%`;

  return (
    <button
      type="button"
      className="group col-span-full grid cursor-pointer grid-cols-subgrid rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      title={`${fullLabel}: осталось ${percent}% · ${resetDetail} (Лос-Анджелес)`}
      aria-label={`${fullLabel}: осталось ${percent}%. ${resetDetail}`}
      aria-expanded={expanded}
      onClick={() => setExpanded((open) => !open)}
    >
      <span className="col-span-full grid h-5 grid-cols-subgrid items-center text-2xs">
        <span className="max-w-20 truncate text-subtle-foreground transition-colors group-hover:text-sidebar-foreground">
          {shortLabel}
        </span>
        <span className="h-1 min-w-0 overflow-hidden rounded-full bg-sidebar-border">
          <span className={`block h-full rounded-full ${barTone(percent)}`} style={{ width: barWidth }} />
        </span>
        <span className={`text-right tabular-nums ${textTone(percent)}`}>{percent}%</span>
        <span aria-hidden="true" className="min-w-9 text-right tabular-nums text-subtle-foreground">
          {countdown ?? "–"}
        </span>
      </span>
      {expanded && (
        <span className="col-span-full pb-1 text-2xs text-subtle-foreground">
          {fullLabel}: осталось {percent}% · {resetDetail}
        </span>
      )}
    </button>
  );
}

function UsageDisclosure({ dismiss }: { dismiss: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const next = await rpc.call("usage");
      if (!mountedRef.current) return;
      setData(next);
      setError(null);
      setNow(Date.now());
    } catch (cause) {
      if (!mountedRef.current) return;
      setData(null);
      setError(cause instanceof Error ? cause.message : "Не удалось получить лимиты.");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [rpc]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
    };
  }, [refresh]);

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex h-9 min-w-0 shrink-0 items-center gap-1 border-b border-sidebar-border px-1.5">
        <Icon
          name="agy-usage/antigravity"
          aria-hidden="true"
          className="ml-1 size-3.5 shrink-0 text-sidebar-foreground"
        />
        <span className="min-w-0 flex-1 truncate px-1 text-2xs font-medium text-sidebar-foreground">
          Лимиты Antigravity
        </span>
        <button
          type="button"
          aria-label="Обновить лимиты"
          title="Обновить лимиты"
          disabled={loading}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring disabled:opacity-50"
          onClick={() => void refresh()}
        >
          <Icon
            name="RotateCcw"
            aria-hidden="true"
            className={`size-3.5 ${loading ? "animate-spin" : ""}`}
          />
        </button>
        <button
          type="button"
          aria-label="Свернуть лимиты"
          title="Свернуть"
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          onClick={dismiss}
        >
          <Icon name="ChevronDown" aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="min-h-0 overflow-y-auto p-2.5">
        {error !== null ? (
          <div role="alert" className="flex min-w-0 items-start gap-1.5 text-2xs text-subtle-foreground">
            <Icon name="AlertTriangle" aria-hidden="true" className="mt-px size-3 shrink-0 text-warning" />
            <span className="min-w-0 flex-1">{error}</span>
            <button
              type="button"
              disabled={loading}
              className="shrink-0 rounded-sm text-sidebar-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring disabled:opacity-50"
              onClick={() => void refresh()}
            >
              Повторить
            </button>
          </div>
        ) : data === null ? (
          <LoadingSkeleton />
        ) : (
          <div className="space-y-4">
            {data.accounts.map((account) => (
              <section key={account.name} aria-label={account.name} className="space-y-2">
                <h2 className="text-xs font-semibold text-sidebar-foreground">{account.name}</h2>
                {account.error ? (
                  <div role="alert" className="text-2xs text-warning">{account.error}</div>
                ) : (
                  <>
                    <div className={`${GRID_CLASS} gap-y-2.5`}>
                      {account.groups?.map((group) => (
                        <section key={group.name} aria-label={group.name} className="col-span-full grid grid-cols-subgrid border-t border-sidebar-border pt-2.5 first:border-t-0 first:pt-0">
                          <div className="col-span-full flex h-5 min-w-0 items-center">
                            <h3 title={group.name} className="min-w-0 flex-1 truncate text-2xs font-medium text-sidebar-foreground">{group.name}</h3>
                          </div>
                          {sortBuckets(group.buckets).map((bucket) => <BucketRow key={bucket.id} bucket={bucket} now={now} />)}
                        </section>
                      ))}
                    </div>
                    {account.updatedAt && <div className="border-t border-sidebar-border pt-2 text-right text-2xs text-subtle-foreground" title={`Данные получены: ${formatFullDateTime(account.updatedAt)} (Лос-Анджелес). Повторный запрос использует кеш до одной минуты.`}>Обновлено: {formatTime(account.updatedAt)} · Лос-Анджелес</div>}
                  </>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default definePluginApp((app) => {
  app.experimental_sidebarFooter.register({
    kind: "disclosure",
    id: "usage",
    label: "Лимиты Antigravity",
    icon: "agy-usage/antigravity",
    component: UsageDisclosure,
  });
});
