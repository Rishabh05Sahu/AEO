import { createInterface } from "node:readline";
import { Readable, Transform } from "node:stream";
import { createGunzip } from "node:zlib";
import { parseLogLine, type LogEntry } from "./log-line";

/** Decompressed size limit: protects the worker from gzip bombs (a 10 MB .gz of ~10x text fits easily). */
export const MAX_DECOMPRESSED_BYTES = 300 * 1024 * 1024;

export class LogTooLargeError extends Error {
  override readonly name = "LogTooLargeError";
}

/**
 * Streams requests from an uploaded log (plain or gzip, detected by magic bytes) line by line,
 * aborting past MAX_DECOMPRESSED_BYTES. `counts.lines` holds the non-empty lines read so far.
 */
export async function* readLogEntries(
  bytes: Uint8Array,
  counts: { lines: number },
  maxBytes = MAX_DECOMPRESSED_BYTES,
): AsyncGenerator<LogEntry> {
  const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  let seen = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      seen += chunk.length;
      done(
        seen > maxBytes ? new LogTooLargeError("The log is larger than 300 MB when decompressed; split it") : null,
        chunk,
      );
    },
  });
  const source = Readable.from([Buffer.from(bytes)]);
  const gunzip = gzip ? createGunzip() : null;
  const stream = (gunzip ? source.pipe(gunzip) : source).pipe(limit);
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  // readline does not surface errors from piped streams (corrupt gzip, size limit): capture them.
  // A holder object: TypeScript does not track assignments made inside the error callbacks.
  const state: { failure: Error | null } = { failure: null };
  const fail = (error: Error) => {
    state.failure ??= error;
    lines.close();
  };
  gunzip?.on("error", fail);
  limit.on("error", fail);
  for await (const line of lines) {
    if (state.failure) break;
    if (line.trim() === "") continue;
    counts.lines += 1;
    const entry = parseLogLine(line);
    if (entry) yield entry;
  }
  if (state.failure) throw state.failure;
}
