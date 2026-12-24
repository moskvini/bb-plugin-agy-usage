import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const bucket = z.object({
  id: z.string().max(100),
  name: z.string().max(200),
  window: z.string().max(30),
  remaining_fraction: z.number().min(0).max(1),
  reset_time: z.string().max(100).nullish().transform((value) => value ?? ""),
});
const groups = z.array(z.object({ name: z.string().max(200), buckets: z.array(bucket).max(20) })).min(1).max(20);
const account = z.object({ name: z.string(), groups: groups.nullable(), updatedAt: z.string().nullable(), error: z.string().nullable() });
const result = z.object({ accounts: z.array(account).length(3) });
export const rpcContract = defineRpcContract({ usage: { input: z.null(), output: result } });
const execFileAsync = promisify(execFile);

export function parseUsage(raw: string) {
  const envelope = z.object({ status: z.literal("SUCCESS"), command: z.object({ data: z.object({ groups }) }) }).parse(JSON.parse(raw));
  return { groups: envelope.command.data.groups, updatedAt: new Date().toISOString() };
}

export default function plugin(bb: BbPluginApi) {
  const cache = new Map<string, { value: z.infer<typeof account>; time: number }>();
  let pending: Promise<z.infer<typeof result>> | undefined;
  async function usage() {
    if (pending) return pending;
    pending = (async () => {
      const home = homedir();
      const profiles = [
        { name: "Antigravity — основной", executable: join(home, ".local", "bin", "agy"), args: ["usage", "--json"] },
        { name: "Antigravity — второй", executable: join(home, "Agents", "agyw-runtime", "node_modules", ".bin", "agyw"), args: ["exec", "second", "usage", "--json"] },
        { name: "Antigravity — третий", executable: join(home, "Agents", "agyw-runtime", "node_modules", ".bin", "agyw"), args: ["exec", "third", "usage", "--json"] },
      ];
      const accounts = await Promise.all(profiles.map(async ({ name, executable, args }) => {
        const cached = cache.get(name);
        if (cached && Date.now() - cached.time < 60_000) return cached.value;
        try {
          const { stdout } = await execFileAsync(executable, args, { timeout: 30_000, maxBuffer: 1024 * 1024, env: { ...process.env, PATH: `${join(home, ".local", "bin")}:${process.env.PATH ?? "/usr/bin:/bin"}` } });
          const value = { name, ...parseUsage(stdout), error: null };
          cache.set(name, { value, time: Date.now() });
          return value;
        } catch (cause) {
          bb.log.warn(`usage failed for ${name}: ${cause instanceof Error ? cause.message.split("\n")[0] : String(cause)}`);
          return { name, groups: null, updatedAt: null, error: "Не удалось получить лимиты. Проверьте вход в аккаунт и повторите попытку." };
        }
      }));
      return { accounts };
    })();
    try { return await pending; } finally { pending = undefined; }
  }
  bb.rpc.register(rpcContract, { usage });
}
