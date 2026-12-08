import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isBlockedAddress } from "./address-policy";
import { BlockedDestinationError, safeFetch } from "./safe-fetch";

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "not-an-ip",
  ])("blocks %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("allows %s", (address) => {
    expect(isBlockedAddress(address)).toBe(false);
  });
});

describe("safeFetch", () => {
  let server: Server;
  let port: number;

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk: Buffer) => (body += chunk.toString()));
      req.on("end", () => {
        if (req.url === "/hop") {
          res.writeHead(302, { location: "http://127.0.0.2:1/" }).end();
          return;
        }
        res.end(JSON.stringify({ method: req.method, auth: req.headers.authorization ?? null, body }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it.each([
    "http://127.0.0.1/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://localhost/",
    "file:///etc/passwd",
    "http://user:pass@example.com/",
    "http://example.com:8080/",
  ])("refuses %s", async (url) => {
    await expect(safeFetch(url)).rejects.toBeInstanceOf(BlockedDestinationError);
  });

  it("refuses a hostname that resolves to loopback, even on a listening server", async () => {
    // localhost resolves via DNS/hosts to a loopback address, which the guarded lookup rejects.
    await expect(safeFetch(`http://localhost:${port}/`)).rejects.toThrow();
  });

  it("posts with headers to an explicitly exempt origin, and only that origin", async () => {
    const origin = `http://127.0.0.1:${port}`;
    const result = await safeFetch(`${origin}/x`, {
      method: "POST",
      headers: { authorization: "Basic abc" },
      body: "{}",
      allowPrivateOrigins: [origin],
    });
    expect(JSON.parse(Buffer.from(result.body).toString())).toEqual({ method: "POST", auth: "Basic abc", body: "{}" });
    await expect(safeFetch(`${origin}/x`, { allowPrivateOrigins: ["http://127.0.0.1:1"] })).rejects.toBeInstanceOf(
      BlockedDestinationError,
    );
  });

  it("does not follow a redirect from an exempt origin to a private address", async () => {
    const origin = `http://127.0.0.1:${port}`;
    await expect(safeFetch(`${origin}/hop`, { allowPrivateOrigins: [origin] })).rejects.toBeInstanceOf(
      BlockedDestinationError,
    );
  });
});
