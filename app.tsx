import { useCallback, useEffect, useState } from "react";
import { definePluginApp, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";

type Usage = { groups: { name: string; buckets: { id: string; name: string; window: string; remaining_fraction: number; reset_time: string }[] }[]; updatedAt: string };
const when = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" }).format(date);
};
function UsagePopover({ dismiss }: { dismiss: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setData(await rpc.call("usage")); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось получить лимиты."); }
    finally { setLoading(false); }
  }, [rpc]);
  useEffect(() => { void refresh(); }, [refresh]);
  return <div role="dialog" aria-label="Лимиты Antigravity" onKeyDown={(event) => { if (event.key === "Escape") dismiss(); }} className="max-h-[min(70vh,600px)] w-[min(360px,calc(100vw-32px))] overflow-y-auto rounded-lg border border-border bg-background p-4 text-foreground shadow-lg"><main>
    <div className="flex items-center justify-between gap-3"><h1 className="text-base font-semibold">Лимиты Antigravity</h1><div className="flex items-center gap-2"><button type="button" className="rounded-md border border-border px-2 py-1 text-sm disabled:opacity-50" disabled={loading} onClick={() => void refresh()}>Обновить</button><button type="button" aria-label="Закрыть" className="rounded-md px-2 py-1 text-lg leading-none hover:bg-muted" onClick={dismiss}>×</button></div></div>
    <p className="mt-2 text-sm text-muted-foreground">Остаток общих лимитов моделей. Время указано для Лос-Анджелеса.</p>
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    {!data && !error && <p role="status" className="mt-6 text-sm text-muted-foreground">Загружаем лимиты…</p>}
    {data?.groups.map(group => <section key={group.name} className="mt-6 rounded-lg border border-border bg-card p-4"><h2 className="font-medium">{group.name}</h2><div className="mt-3 space-y-4">{group.buckets.map(bucket => {
      const percent = Math.round(bucket.remaining_fraction * 100);
      const label = bucket.window === "weekly" ? "Неделя" : bucket.window === "5h" ? "5 часов" : bucket.name;
      return <div key={bucket.id}><div className="flex justify-between gap-2 text-sm"><span>{label}</span><strong>{percent}% осталось</strong></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${label}: осталось`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} /></div><p className="mt-1 text-xs text-muted-foreground">Обновление лимита: {new Date(bucket.reset_time).getTime() <= 0 ? "нет данных" : when(bucket.reset_time)}</p></div>;
    })}</div></section>)}
    {data && <p className="mt-4 text-xs text-muted-foreground">Данные получены: {when(data.updatedAt)}. Повторный запрос использует кеш до одной минуты.</p>}
  </main></div>;
}
export default definePluginApp(app => { app.experimental_sidebarFooter.register({ kind: "disclosure", id: "usage", label: "Лимиты Antigravity", icon: "agy-usage/antigravity", component: UsagePopover }); });
