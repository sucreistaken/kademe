import { describe, expect, it, vi } from "vitest";
import { followTaskCamera, isLiveStream, type CameraEngine } from "./task-camera";

/*
 * A speaking task (the dialogue, the monologue) may be on screen before the proctoring camera runs: after a reload
 * the resume dialog asks for the camera again while the task is already mounted. The task must then pick up the
 * engine's new stream for its picture and its recordings, not keep what it had at mount.
 */

type FakeTrack = { kind: "audio" | "video"; readyState: "live" | "ended"; stop(): void };

function track(kind: "audio" | "video"): FakeTrack {
  const tr: FakeTrack = {
    kind,
    readyState: "live",
    stop() {
      tr.readyState = "ended";
    },
  };
  return tr;
}

function stream(name: string): MediaStream & { name: string } {
  const tracks = [track("video"), track("audio")];
  return {
    name,
    getTracks: () => tracks,
    getAudioTracks: () => tracks.filter((tr) => tr.kind === "audio"),
    getVideoTracks: () => tracks.filter((tr) => tr.kind === "video"),
  } as unknown as MediaStream & { name: string };
}

/** The engine's camera and its listeners, as ProctorEngine has them. */
function engine(initial: MediaStream | null = null) {
  const listeners = new Set<() => void>();
  const e = {
    cameraStream: initial,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    /** startCamera(): a new stream, then a snapshot change. */
    grant(s: MediaStream | null) {
      e.cameraStream = s;
      for (const fn of listeners) fn();
    },
    listeners,
  };
  return e satisfies CameraEngine;
}

const never = () => new Promise<MediaStream>(() => undefined);
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("a speaking task's camera", () => {
  it("picks up the camera the resume dialog starts after the task was mounted (own camera request never answered)", async () => {
    const eng = engine(null);
    const onStream = vi.fn();
    const camera = followTaskCamera({ engine: eng, openOwn: never, onStream, onError: vi.fn() });
    await flush();
    expect(camera.current()).toBeNull();

    const granted = stream("resume");
    eng.grant(granted);
    await flush();
    expect(camera.current()).toBe(granted);
    expect(onStream).toHaveBeenLastCalledWith(granted);
    camera.stop();
  });

  it("follows a replaced proctoring camera (the old one ended): the picture and the next recording use the new one", async () => {
    const first = stream("first");
    const eng = engine(first);
    const onStream = vi.fn();
    const openOwn = vi.fn(never);
    const camera = followTaskCamera({ engine: eng, openOwn, onStream, onError: vi.fn() });
    await flush();
    expect(camera.current()).toBe(first);

    first.getTracks().forEach((tr) => tr.stop());
    const second = stream("second");
    eng.grant(second);
    await flush();
    expect(camera.current()).toBe(second);
    expect(onStream).toHaveBeenLastCalledWith(second);
    expect(openOwn).not.toHaveBeenCalled();
    camera.stop();
  });

  it("drops its own camera once the proctoring camera runs, so one camera is in use", async () => {
    const own = stream("own");
    const eng = engine(null);
    const onStream = vi.fn();
    const camera = followTaskCamera({ engine: eng, openOwn: () => Promise.resolve(own), onStream, onError: vi.fn() });
    await flush();
    expect(camera.current()).toBe(own);
    expect(onStream).toHaveBeenLastCalledWith(own);

    const granted = stream("resume");
    eng.grant(granted);
    await flush();
    expect(camera.current()).toBe(granted);
    expect(onStream).toHaveBeenLastCalledWith(granted);
    expect(isLiveStream(own)).toBe(false);
    camera.stop();
  });

  it("uses a running proctoring camera at once and never opens its own", async () => {
    const proctor = stream("proctor");
    const openOwn = vi.fn(never);
    const onStream = vi.fn();
    const camera = followTaskCamera({ engine: engine(proctor), openOwn, onStream, onError: vi.fn() });
    await flush();
    expect(camera.current()).toBe(proctor);
    expect(onStream).toHaveBeenCalledTimes(1);
    expect(openOwn).not.toHaveBeenCalled();
    camera.stop();
  });

  it("asks for its own camera once, however often the engine's snapshot changes, and says a refusal once", async () => {
    const eng = engine(null);
    const openOwn = vi.fn(() => Promise.reject(new DOMException("denied", "NotAllowedError")));
    const onError = vi.fn();
    const camera = followTaskCamera({ engine: eng, openOwn, onStream: vi.fn(), onError });
    await flush();
    for (let i = 0; i < 5; i++) eng.grant(null);
    await flush();
    expect(openOwn).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(camera.current()).toBeNull();
    camera.stop();
  });

  it("works with no engine at all (an unproctored exam): its own camera", async () => {
    const own = stream("own");
    const onStream = vi.fn();
    const camera = followTaskCamera({ engine: null, openOwn: () => Promise.resolve(own), onStream, onError: vi.fn() });
    await flush();
    expect(camera.current()).toBe(own);
    expect(onStream).toHaveBeenCalledWith(own);
    camera.stop();
    expect(isLiveStream(own)).toBe(false);
  });

  it("once left: stops listening, and an own camera that arrives late is turned off", async () => {
    let resolve: (s: MediaStream) => void = () => undefined;
    const own = stream("late");
    const eng = engine(null);
    const onStream = vi.fn();
    const camera = followTaskCamera({ engine: eng, openOwn: () => new Promise((r) => (resolve = r)), onStream, onError: vi.fn() });
    camera.stop();
    expect(eng.listeners.size).toBe(0);
    resolve(own);
    await flush();
    expect(onStream).not.toHaveBeenCalled();
    expect(isLiveStream(own)).toBe(false);
  });
});
