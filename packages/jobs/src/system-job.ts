import type { Logger } from "@acknowleg/core";

/**
 * A recurring platform job that belongs to no single tenant (e.g. the monitoring dispatcher).
 * It must not touch tenant data directly: it discovers work and hands each tenant's share to
 * tenant-scoped code (withTenant) or to regular tenant jobs.
 */
export interface SystemJobDefinition {
  readonly name: string;
  /** Standard 5-field cron expression, evaluated in UTC. */
  readonly cron: string;
  readonly timeoutSeconds: number;
}

export type SystemJobHandler = (log: Logger) => Promise<void>;

export interface SystemJobRegistration {
  readonly definition: SystemJobDefinition;
  readonly handler: SystemJobHandler;
}

export function registerSystemJob(definition: SystemJobDefinition, handler: SystemJobHandler): SystemJobRegistration {
  return { definition, handler };
}
