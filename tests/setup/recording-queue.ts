import type { JobEnvelope, JobQueue } from "@acknowleg/jobs";

export type RecordingQueue = JobQueue & { sent: JobEnvelope[] };

/** Queue fake that records published envelopes instead of delivering them. */
export function recordingQueue(): RecordingQueue {
  const sent: JobEnvelope[] = [];
  return {
    sent,
    start: async () => {},
    stop: async () => {},
    ensureQueue: async () => {},
    work: async () => {},
    runSystemJob: async () => {},
    send: async (_definition, envelope) => {
      sent.push(envelope);
    },
  };
}
