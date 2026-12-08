/** Object storage for large or raw payloads (provider responses, robots.txt, documents). */
export interface StorageDriver {
  put(key: string, body: Uint8Array | string, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
}

const KEY_SEGMENT = /^[A-Za-z0-9._-]+$/;

/**
 * Keys are always namespaced by organization, so tenant data can be exported or deleted
 * by prefix, and a key from one tenant can never address another's object.
 */
export function tenantKey(organizationId: string, ...segments: string[]): string {
  for (const segment of [organizationId, ...segments]) {
    if (!KEY_SEGMENT.test(segment) || segment === "." || segment === "..") {
      throw new Error(`Invalid storage key segment: ${segment}`);
    }
  }
  return ["orgs", organizationId, ...segments].join("/");
}
