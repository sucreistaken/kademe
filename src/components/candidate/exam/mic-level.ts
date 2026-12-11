/*
 * The dialogue's own microphone level, for a sitting without the proctoring meter (a test link, an unproctored exam):
 * the live answer's automatic end (live-silence.ts) and the voice meter need a level, and without it the turn stayed
 * open until its clock ran out (browser test 2026-12-11). Same scale as the proctoring meter: the peak, 0 to 1.
 */

/** The peak of one block of time-domain samples (bytes around 128), 0 to 1. */
export function peakOf(samples: ArrayLike<number>): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i] - 128) / 128;
    if (v > peak) peak = v;
  }
  return Math.min(1, peak);
}

/** Reads the stream's audio every `everyMs` and reports its peak; returns the stop function. */
export function startMicLevel(stream: MediaStream, onLevel: (level: number) => void, everyMs = 100): () => void {
  const track = stream.getAudioTracks().find((tr) => tr.readyState === "live");
  const Ctx = typeof window === "undefined" ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!track || !Ctx) return () => {};
  const ctx = new Ctx();
  const source = ctx.createMediaStreamSource(new MediaStream([track]));
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buf = new Uint8Array(analyser.fftSize);
  const timer = window.setInterval(() => {
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    analyser.getByteTimeDomainData(buf);
    onLevel(peakOf(buf));
  }, everyMs);
  return () => {
    window.clearInterval(timer);
    source.disconnect();
    void ctx.close().catch(() => {});
  };
}
