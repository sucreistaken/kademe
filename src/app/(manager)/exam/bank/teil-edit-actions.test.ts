import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";

/**
 * The set editor's actions: who may call them, what reaches the save, where they send the browser. The save and the
 * restore themselves are src/server/teil-edit.ts's (tested there); here they are stand-ins that record their calls.
 */
const session = vi.hoisted(() => ({ user: null as unknown as SessionUser }));
const server = vi.hoisted(() => ({
  saves: [] as unknown[][],
  restores: [] as unknown[][],
  save: { ok: true, setId: "", version: 3 } as unknown,
  restore: { ok: true, setId: "", version: 4 } as unknown,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/server/session", async () => {
  const { authorize } = await import("@/lib/authorize");
  return {
    requireUser: async (capability?: Parameters<typeof authorize>[1]) => {
      if (capability) authorize(session.user, capability);
      return session.user;
    },
  };
});
vi.mock("@/server/teil-edit", () => ({
  saveTeilSetEdit: async (...args: unknown[]) => {
    server.saves.push(args);
    return server.save;
  },
  restoreTeilSetVersion: async (...args: unknown[]) => {
    server.restores.push(args);
    return server.restore;
  },
}));

import { restoreTeilSetVersionAction, saveTeilSetEditAction } from "./teil-edit-actions";

const SET = "6f1d3b8e-8f43-4a8c-9f0e-0a9a7c1e2b3d";
const NEW = "7a2e4c9f-1b54-4b9d-8a1f-1b8b8d2f3c4e";
const STIM = "8b3f5d0a-2c65-4cae-9b20-2c9c9e304d5f";
const ITEM = "9c406e1b-3d76-4dbf-8c31-3dad0f415e60";
const PIC = `bank/images/${"ab".repeat(8)}.webp`;
const owner: SessionUser = { id: "u1", orgId: "o1", email: "o@x", name: "O", role: "OWNER" };
const manager: SessionUser = { ...owner, id: "u2", role: "MANAGER" };
const reviewer: SessionUser = { ...owner, id: "u3", role: "REVIEWER" };

const input = (over: Record<string, unknown> = {}) => ({
  setId: SET,
  draft: {
    instruction: "Lesen Sie.",
    stimuli: [{ id: STIM, title: "T", body: "Text.", images: [{ storageKey: PIC, w: 10, h: 10, alt: "x", card: "Text 1" }] }],
    items: [{ id: ITEM, prompt: "Frage?", content: { kind: "TFNG", statements: [{ id: "s1", text: "A" }] }, key: { kind: "TFNG", answers: { s1: "R" } } }],
  },
  pictures: {},
  ...over,
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.append(k, v);
  return data;
};
const restore = async (fields: Record<string, string>) => {
  try {
    await restoreTeilSetVersionAction(form(fields));
  } catch (e) {
    return (e as Error).message;
  }
  return "no redirect";
};

beforeEach(() => {
  session.user = owner;
  server.saves = [];
  server.restores = [];
  server.save = { ok: true, setId: NEW, version: 3 };
  server.restore = { ok: true, setId: NEW, version: 4 };
});

describe("saveTeilSetEditAction", () => {
  it("lets the owner and a manager save, never a reviewer", async () => {
    for (const user of [owner, manager]) {
      session.user = user;
      expect(await saveTeilSetEditAction(input())).toEqual({ ok: true, setId: NEW, version: 3 });
    }
    session.user = reviewer;
    await expect(saveTeilSetEditAction(input())).rejects.toThrow(/bank:approve/);
    expect(server.saves).toHaveLength(2);
  });

  it("hands the save the user, the set and the draft as sent", async () => {
    await saveTeilSetEditAction(input({ pictures: { [PIC]: "123.abc" } }));
    const [user, setId, draft, pictures] = server.saves[0];
    expect(user).toBe(owner);
    expect(setId).toBe(SET);
    expect(draft).toMatchObject({ instruction: "Lesen Sie.", stimuli: [{ id: STIM, images: [{ storageKey: PIC, card: "Text 1" }] }], items: [{ id: ITEM, key: { kind: "TFNG" } }] });
    expect(pictures).toEqual({ [PIC]: "123.abc" });
  });

  it("refuses a malformed request before the save: no set id, a picture outside the bank, a text past its limit", async () => {
    const bad = [
      input({ setId: "nope" }),
      input({ draft: { ...input().draft, stimuli: [{ id: STIM, title: "T", body: "x", images: [{ storageKey: "media/x.webp", w: 1, h: 1, alt: "" }] }] } }),
      input({ draft: { ...input().draft, instruction: "x".repeat(5000) } }),
      input({ draft: { ...input().draft, items: [{ id: ITEM, prompt: "F", content: "CHOICE", key: {} }] } }),
    ];
    for (const b of bad) expect(await saveTeilSetEditAction(b)).toEqual({ ok: false, code: "BAD_INPUT" });
    expect(server.saves).toHaveLength(0);
  });

  it("passes the save's refusal back to the page", async () => {
    server.save = { ok: false, code: "REFUSED", problems: [{ code: "TEXT_EMPTY", at: { stimulus: STIM } }] };
    expect(await saveTeilSetEditAction(input())).toEqual(server.save);
  });
});

describe("restoreTeilSetVersionAction", () => {
  it("writes the older version again and opens the new one", async () => {
    expect(await restore({ setId: SET })).toBe(`REDIRECT /exam/bank/teil/${NEW}?done=restoredVersion`);
    expect(server.restores[0]).toEqual([owner, SET]);
  });

  it("says why it could not: the newest version itself, or a newer one written meanwhile", async () => {
    server.restore = { ok: false, code: "NEWEST" };
    expect(await restore({ setId: SET })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=state`);
    server.restore = { ok: false, code: "SAME" };
    expect(await restore({ setId: SET })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=state`);
    server.restore = { ok: false, code: "STALE" };
    expect(await restore({ setId: SET })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=stale`);
    server.restore = { ok: false, code: "NOT_FOUND" };
    expect(await restore({ setId: SET })).toBe("REDIRECT /exam/bank/teil");
  });

  it("sends a request without a set id to the list, and refuses a reviewer", async () => {
    expect(await restore({ setId: "x" })).toBe("REDIRECT /exam/bank/teil");
    session.user = reviewer;
    expect(await restore({ setId: SET })).toMatch(/bank:approve/);
    expect(server.restores).toHaveLength(0);
  });
});
