import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { editEntry, validateEntries, type Entry, type Title } from "./diary";

interface DiaryDB extends DBSchema {
  profiles: { key: string; value: Entry[] };
}

const legacyKey = "moviathorium:rating:the-martian-2015";

function legacyEntries(martian: Title): Entry[] {
  try {
    const value = localStorage.getItem(legacyKey);
    if (value === "unseen") return editEntry([], martian, {});
    if (value && /^[1-5]$/.test(value)) return editEntry([], martian, { rating: Number(value) });
  } catch {
    /* The browser may disable Web Storage independently of IndexedDB. */
  }
  return [];
}

export class DiaryStore extends EventTarget {
  entries: Entry[] = [];
  private db?: IDBPDatabase<DiaryDB>;
  private channel?: BroadcastChannel;
  private queue = Promise.resolve();

  get onDevice() {
    return Boolean(this.db);
  }
  get settled() {
    return this.queue;
  }

  async open(martian: Title) {
    const legacy = legacyEntries(martian);
    this.entries = legacy;
    try {
      this.db = await openDB<DiaryDB>("moviathorium", 1, {
        upgrade(db) {
          db.createObjectStore("profiles");
        },
        blocking: () => this.useSession(),
        terminated: () => this.useSession(),
      });
      const tx = this.db.transaction("profiles", "readwrite");
      const stored = await tx.store.get("diary");
      if (stored === undefined && legacy.length) await tx.store.put(legacy, "diary");
      await tx.done;
      this.entries = stored === undefined ? legacy : validateEntries(stored);
    } catch {
      this.useSession();
      return;
    }
    if (legacy.length) {
      try {
        localStorage.removeItem(legacyKey);
      } catch {
        /* The migration already committed. */
      }
    }
    if (typeof BroadcastChannel === "function") {
      try {
        this.channel = new BroadcastChannel("moviathorium:diary");
        this.channel.onmessage = () => this.refresh();
      } catch {
        /* Focus and page-show events also refresh the diary. */
      }
    }
    window.addEventListener("focus", () => this.refresh());
    window.addEventListener("pageshow", () => this.refresh());
  }

  private useSession() {
    this.db?.close();
    this.db = undefined;
    this.dispatchEvent(new Event("change"));
  }

  private refresh() {
    this.queue = this.queue.then(async () => {
      if (!this.db) return;
      try {
        this.entries = (await this.db.get("profiles", "diary")) ?? [];
        this.dispatchEvent(new Event("change"));
      } catch {
        this.useSession();
      }
    });
  }

  change(apply: (entries: Entry[]) => Entry[]): Promise<void> {
    this.queue = this.queue.then(async () => {
      let next = this.entries;
      if (this.db) {
        const db = this.db;
        try {
          // Read and edit within one write transaction so other tabs keep their changes.
          const tx = db.transaction("profiles", "readwrite");
          const read = tx.store.get("diary").then(async (stored) => {
            const previous = stored ?? [];
            next = apply(previous);
            if (next !== previous) await tx.store.put(next, "diary");
          });
          await Promise.all([read, tx.done]);
        } catch {
          this.useSession();
          if (next === this.entries) next = apply(this.entries);
        }
      } else {
        next = apply(this.entries);
      }
      this.entries = next;
      this.dispatchEvent(new Event("change"));
      if (this.db) this.channel?.postMessage("changed");
    });
    return this.queue;
  }
}
