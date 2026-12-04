/** The part of the proctoring engine a task's camera follows (ProctorEngine fits it). */
export type CameraEngine = {
  readonly cameraStream: MediaStream | null;
  subscribe(fn: () => void): () => void;
};

/** A stream with at least one track still running. */
export function isLiveStream(stream: MediaStream | null | undefined): stream is MediaStream {
  return !!stream && stream.getTracks().some((tr) => tr.readyState === "live");
}

export type TaskCamera = {
  /** The stream to record from now: the proctoring camera when it runs, else the task's own. */
  current(): MediaStream | null;
  /** The task is left: no more updates, and the task's own camera (if any) is turned off. */
  stop(): void;
};

/**
 * The camera a speaking task shows and records from. The proctoring camera when it runs, else one of the task's own,
 * asked for once. A task can be on screen before the proctoring camera runs (after a reload the resume dialog asks for
 * it again over the mounted task) and the camera can be started anew later (a lost camera given back), so this
 * follows the engine: every new proctoring stream is shown, and the task's own camera is turned off once it is there.
 */
export function followTaskCamera({
  engine,
  openOwn,
  onStream,
  onError,
}: {
  engine: CameraEngine | null;
  openOwn: () => Promise<MediaStream>;
  /** A new stream to show (the task's <video>). */
  onStream: (stream: MediaStream) => void;
  /** The task's own camera was refused. */
  onError: (err: unknown) => void;
}): TaskCamera {
  let own: MediaStream | null = null;
  let shown: MediaStream | null = null;
  let asked = false;
  let stopped = false;
  const proctor = () => {
    const s = engine?.cameraStream ?? null;
    return isLiveStream(s) ? s : null;
  };
  const stopAll = (s: MediaStream | null) => s?.getTracks().forEach((tr) => tr.stop());
  const show = (s: MediaStream) => {
    if (s === shown) return;
    shown = s;
    onStream(s);
  };
  const sync = () => {
    if (stopped) return;
    const running = proctor();
    if (running) {
      stopAll(own);
      own = null;
      show(running);
      return;
    }
    if (isLiveStream(own)) {
      show(own);
      return;
    }
    // The engine's snapshot changes many times a second (the microphone level): one request, not one per change.
    if (asked) return;
    asked = true;
    openOwn().then(
      (s) => {
        if (stopped || proctor()) {
          stopAll(s);
          return;
        }
        own = s;
        show(s);
      },
      (err: unknown) => {
        if (!stopped && !proctor()) onError(err);
      },
    );
  };
  const unsubscribe = engine?.subscribe(sync) ?? (() => undefined);
  sync();
  return {
    current: () => proctor() ?? (isLiveStream(own) ? own : null),
    stop: () => {
      stopped = true;
      unsubscribe();
      stopAll(own);
      own = null;
    },
  };
}

/** Puts a stream in the task's <video> (a muted picture, so the browser lets it play by itself). */
export function showStream(video: HTMLVideoElement | null, stream: MediaStream) {
  if (!video || video.srcObject === stream) return;
  video.srcObject = stream;
  void video.play().catch(() => undefined);
}
