import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const bucket = z.object({ id: z.string().max(100), name: z.string().max(200), window: z.string().max(30), remaining_fraction: z.number().min(0).max(1), reset_time: z.string().max(100) });
const result = z.object({ groups: z.array(z.object({ name: z.string().max(200), buckets: z.array(bucket).max(20) })).min(1).max(20), updatedAt: z.string() });
export const rpcContract = defineRpcContract({ usage: { input: z.null(), output: result } });
const execFileAsync = promisify(execFile);

export function parseUsage(raw: string) {
  const envelope = z.object({ status: z.literal("SUCCESS"), command: z.object({ data: z.object({ groups: result.shape.groups }) }) }).parse(JSON.parse(raw));
  return { groups: envelope.command.data.groups, updatedAt: new Date().toISOString() };
}

export default function plugin(bb: BbPluginApi) {
  let cache: z.infer<typeof result> | undefined;
  let lastFetch = 0;
  let pending: Promise<z.infer<typeof result>> | undefined;
  async function usage() {
    if (cache && Date.now() - lastFetch < 60_000) return cache;
    if (pending) return pending;
    pending = (async () => {
      try {
        const executable = join(homedir(), ".local", "bin", "agy");
        const { stdout } = await execFileAsync(executable, ["usage", "--json"], { timeout: 20_000, maxBuffer: 1024 * 1024 });
        const value = parseUsage(stdout);
        cache = value;
        lastFetch = Date.now();
        return value;
      } catch {
        throw new Error("Не удалось получить лимиты. Проверьте, что agy установлен и выполнен вход, затем повторите попытку.");
      }
    })();
    try { return await pending; } finally { pending = undefined; }
  }
  bb.rpc.register(rpcContract, { usage });
}
