import type { StorageDriver } from "./driver";
import { LocalStorageDriver } from "./local-driver";
import { resolveStorageRoot } from "./storage-root";

export { tenantKey, type StorageDriver } from "./driver";
export { LocalStorageDriver } from "./local-driver";
export { findWorkspaceRoot, resolveStorageRoot } from "./storage-root";

let driver: StorageDriver | undefined;

/** Storage driver selected by STORAGE_DRIVER. Only "local" exists until the AWS deployment (S3). */
export function getStorage(): StorageDriver {
  if (driver) return driver;
  const kind = process.env.STORAGE_DRIVER ?? "local";
  if (kind !== "local") throw new Error(`Unsupported STORAGE_DRIVER "${kind}"`);
  driver = new LocalStorageDriver(resolveStorageRoot(process.env.STORAGE_LOCAL_DIR ?? ".storage"));
  return driver;
}
