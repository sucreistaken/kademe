"use client";

import { candidateApiBase } from "@/lib/client/api";
import { editOps, GazeRunBuilder, type EditOp, type GazeCategory, type WritingChunk } from "@/lib/writing-process/log";

/**
 * Silent capture of the writing process (src/lib/writing-process/log.ts) for
 * the teacher. Nothing here renders and nothing reaches the student's screen:
 * the exam's rules already tell them the exam is recorded.
 *
 * One recorder per exam tab. The runner opens a session when a writing item is
 * shown, reports every change of its text, and closes the session when the
 * item leaves the screen. While a session is open the proctor engine feeds the
 * head direction (2 frames per second, camera on only). Chunks are cut every
 * ~10 seconds, kept in sessionStorage until the server has them, and sent
 * with a beacon when the page goes away.
 */

type Outgoing = { sectionPosition: number; sequence: number; chunk: WritingChunk };

type Session = {
  sectionPosition: number;
  sequence: number;
  id: string;
  startedAt: number;
  seq: number;
  initial: string | null;
  edits: EditOp[];
  gaze: GazeRunBuilder;
  gazeSeen: boolean;
};

const STORE = (token: string) => `kademe-writing-outbox-${token.slice(0, 16)}`;
const FLUSH_MS = 10_000;
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export class WritingRecorder {
  private session: Session | null = null;
  private outbox: Outgoing[] = [];
  private timer: number | null = null;
  private sending: Promise<void> | null = null;
  private onHide = () => {
    this.cut();
    this.send(true);
  };

  constructor(
    readonly token: string,
    /** The server clock (the proctor engine's), so edits line up with the proctor events. */
    private clock: () => number = () => Date.now(),
  ) {
    try {
      const saved = sessionStorage.getItem(STORE(token));
      if (saved) this.outbox = JSON.parse(saved) as Outgoing[];
    } catch {
      this.outbox = [];
    }
    // Chunks a reload left behind go out without waiting for the next writing item.
    if (this.outbox.length > 0) window.setTimeout(() => void this.send(), 2_000);
  }

  setClock(clock: () => number) {
    this.clock = clock;
  }

  /** A writing item is on screen. A second open of the same item continues the open session. */
  open(sectionPosition: number, sequence: number, text: string) {
    const s = this.session;
    if (s && s.sectionPosition === sectionPosition && s.sequence === sequence) return;
    if (s) this.close();
    this.session = {
      sectionPosition,
      sequence,
      id: rid(),
      startedAt: this.clock(),
      seq: 0,
      initial: text,
      edits: [],
      gaze: new GazeRunBuilder(),
      gazeSeen: false,
    };
    if (this.timer === null) this.timer = window.setInterval(() => void this.flush(), FLUSH_MS);
    window.addEventListener("pagehide", this.onHide);
  }

  /** The text of a writing item changed from `prev` to `next`. */
  change(sectionPosition: number, sequence: number, prev: string, next: string) {
    const s = this.session;
    if (!s || s.sectionPosition !== sectionPosition || s.sequence !== sequence) return;
    s.edits.push(...editOps(prev, next, this.clock() - s.startedAt));
  }

  /** One head-direction sample from the proctor engine. */
  gaze(cat: GazeCategory) {
    const s = this.session;
    if (!s) return;
    s.gazeSeen = true;
    s.gaze.push(cat, this.clock() - s.startedAt);
  }

  /** The item left the screen: its last chunk goes out. */
  close() {
    if (!this.session) return;
    this.cut();
    this.session = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    window.removeEventListener("pagehide", this.onHide);
    void this.send();
  }

  /** Cuts the open session's buffer and sends everything waiting; resolves within `timeoutMs`. */
  flush(timeoutMs = 3_000): Promise<void> {
    this.cut();
    const sent = this.send();
    return Promise.race([sent, new Promise<void>((r) => window.setTimeout(r, timeoutMs))]);
  }

  private cut() {
    const s = this.session;
    if (!s) return;
    const gaze = s.gazeSeen ? s.gaze.take() : [];
    if (s.edits.length === 0 && gaze.length === 0 && s.initial === null) return;
    this.outbox.push({
      sectionPosition: s.sectionPosition,
      sequence: s.sequence,
      chunk: {
        id: rid(),
        session: s.id,
        seq: s.seq++,
        startedAt: s.startedAt,
        ...(s.initial !== null ? { initial: s.initial } : {}),
        edits: s.edits,
        gaze,
      },
    });
    s.initial = null;
    s.edits = [];
    this.persist();
  }

  private persist() {
    try {
      sessionStorage.setItem(STORE(this.token), JSON.stringify(this.outbox.slice(-300)));
    } catch {
      /* storage full or blocked: the chunks still go out from memory */
    }
  }

  private send(useBeacon = false): Promise<void> {
    if (this.outbox.length === 0) return Promise.resolve();
    const first = this.outbox[0];
    const batch = this.outbox.filter((o) => o.sectionPosition === first.sectionPosition && o.sequence === first.sequence).slice(0, 20);
    const body = JSON.stringify({ sectionPosition: first.sectionPosition, sequence: first.sequence, chunks: batch.map((o) => o.chunk) });
    const url = `${candidateApiBase(this.token)}/exam/writing-process`;
    const drop = () => {
      const ids = new Set(batch.map((o) => o.chunk.id));
      this.outbox = this.outbox.filter((o) => !ids.has(o.chunk.id));
      this.persist();
    };
    if (useBeacon) {
      if (navigator.sendBeacon(url, new Blob([body], { type: "text/plain" }))) drop();
      return Promise.resolve();
    }
    if (this.sending) return this.sending;
    this.sending = (async () => {
      try {
        const res = await fetch(url, { method: "POST", body, headers: { "content-type": "text/plain" }, keepalive: body.length < 60_000 });
        // A refused batch (the section closed, not a writing item) would be refused forever: it is dropped too.
        if (res.ok) drop();
      } catch {
        /* kept for the next flush */
      } finally {
        this.sending = null;
      }
      if (this.outbox.length > 0 && this.outbox[0].chunk.id !== batch[0].chunk.id) await this.send();
    })();
    return this.sending;
  }
}

/** One recorder per exam tab. */
export function writingRecorderFor(token: string): WritingRecorder {
  const w = window as unknown as { __kademeWriting?: WritingRecorder };
  if (!w.__kademeWriting || w.__kademeWriting.token !== token) w.__kademeWriting = new WritingRecorder(token);
  return w.__kademeWriting;
}
