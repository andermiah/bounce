import { EmailMessage } from "cloudflare:email";
import { DurableObject } from "cloudflare:workers";
import { formatDue } from "./time";
import { bounceBack, type BounceBack } from "./mail";
import { nextTry } from "./retry";

export type ReminderInfo = BounceBack & { dueAt: number };

type Failures = { firstFailureAt: number; count: number };

// A SQLite row holds at most 2 MB.
const CHUNK_BYTES = 1024 * 1024;

export class Reminder extends DurableObject<Env> {
  async schedule(info: ReminderInfo, body: Uint8Array): Promise<void> {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE chunk (start INTEGER PRIMARY KEY, data BLOB NOT NULL)");
    for (let start = 0; start < body.length; start += CHUNK_BYTES) {
      sql.exec("INSERT INTO chunk (start, data) VALUES (?, ?)", start, body.slice(start, start + CHUNK_BYTES).buffer);
    }
    await this.ctx.storage.put("info", info);
    await this.ctx.storage.setAlarm(info.dueAt);
  }

  // Failures are caught here because the built-in alarm retries stop long before 24 hours.
  async alarm(): Promise<void> {
    const info = await this.ctx.storage.get<ReminderInfo>("info");
    if (!info) throw new Error("Bounce: an alarm ran with no stored reminder.");
    try {
      await this.env.SEND_EMAIL.send(new EmailMessage(info.from, info.to, this.bounceBackStream(info)));
    } catch (error) {
      await this.failed(info, error);
      return;
    }
    await this.forget();
  }

  private bounceBackStream(info: ReminderInfo): ReadableStream {
    const { head, tail } = bounceBack(info, formatDue(new Date(info.dueAt), this.env.TIME_ZONE));
    const chunks = this.ctx.storage.sql.exec<{ data: ArrayBuffer }>("SELECT data FROM chunk ORDER BY start").toArray();
    return new Blob([head, ...chunks.map((chunk) => chunk.data), tail]).stream();
  }

  private async failed(info: ReminderInfo, error: unknown): Promise<void> {
    const failures = (await this.ctx.storage.get<Failures>("failures")) ?? { firstFailureAt: Date.now(), count: 0 };
    failures.count += 1;
    const due = new Date(info.dueAt).toISOString();
    console.error(`Bounce: try ${failures.count} to send the reminder due ${due} from ${info.from} failed.`, error);
    const next = nextTry(failures.firstFailureAt, failures.count);
    if (next === "give-up") {
      await this.forget();
      console.error(`Bounce: gave up on the reminder due ${due} from ${info.from} after 24 hours of failed tries. The stored email is deleted.`);
      return;
    }
    await this.ctx.storage.put("failures", failures);
    await this.ctx.storage.setAlarm(next);
  }

  private async forget(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
