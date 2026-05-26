// Mongoose-free in-memory model shims.
//
// The BFF's real persistence is the SurrealDB-backed store in `store.ts`
// (see `db.ts`). These legacy model handles remain only so `seed.ts` and
// `aiEngine.ts` keep compiling — they no longer pull in `mongoose`, so a
// fresh `npm install` carries no MongoDB driver. Treat them as ephemeral.

interface TypedQuery<U> {
  exec(): Promise<U | null>;
}

interface LeanQuery {
  lean<U = unknown>(): TypedQuery<U>;
  exec(): Promise<unknown>;
}

function matches(row: Record<string, unknown>, filter?: Record<string, unknown>): boolean {
  if (!filter) return true;
  return Object.entries(filter).every(([key, value]) => row[key] === value);
}

/** A minimal, in-memory stand-in for a Mongoose model. */
class ModelShim {
  private rows: Record<string, unknown>[] = [];

  async deleteMany(_filter?: unknown): Promise<{ deletedCount: number }> {
    const deletedCount = this.rows.length;
    this.rows = [];
    return { deletedCount };
  }

  async insertMany(docs: readonly unknown[]): Promise<unknown[]> {
    const records = docs.map((doc) => ({ ...(doc as Record<string, unknown>) }));
    this.rows.push(...records);
    return records;
  }

  findOne(filter?: Record<string, unknown>): LeanQuery {
    const row = this.rows.find((r) => matches(r, filter)) ?? null;
    return {
      lean: <U>(): TypedQuery<U> => ({ exec: async () => row as U | null }),
      exec: async () => row,
    };
  }

  findOneAndUpdate(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    opts?: { upsert?: boolean; new?: boolean; setDefaultsOnInsert?: boolean },
  ): { exec(): Promise<unknown> } {
    const exec = async (): Promise<unknown> => {
      const existing = this.rows.find((r) => matches(r, filter));
      if (existing) {
        Object.assign(existing, update);
        return existing;
      }
      if (opts?.upsert) {
        const row = { ...filter, ...update };
        this.rows.push(row);
        return row;
      }
      return null;
    };
    return { exec };
  }
}

export const Platform = new ModelShim();
export const EventModel = new ModelShim();
export const Healing = new ModelShim();
export const SessionM = new ModelShim();
export const ApiKey = new ModelShim();
export const OracleQuery = new ModelShim();
export const AiEngineConfig = new ModelShim();
