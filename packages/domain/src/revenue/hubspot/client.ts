import type { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";

export class HubSpotError extends Error {
  override readonly name = "HubSpotError";
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export const HUBSPOT_API = "https://api.hubapi.com";

/** HubSpot CRM API calls with one access token (reads, and contact writes for lead push). */
export class HubSpotClient {
  constructor(
    private readonly token: string,
    private readonly http: CmsHttp,
  ) {}

  /**
   * A JSON write. Returns the status and parsed body for 2xx, 404 and 409 (the caller decides);
   * other statuses throw, retryable for 429/5xx and network errors.
   */
  async write(method: "POST" | "PATCH", path: string, body: unknown): Promise<{ status: number; json: unknown }> {
    let response;
    try {
      response = await this.http({
        url: `${HUBSPOT_API}${path}`,
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          accept: "application/json",
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (error) {
      throw new HubSpotError(`Could not reach HubSpot: ${(error as Error).message}`, true);
    }
    if (response.status === 403)
      throw new HubSpotError(
        "HubSpot did not allow writing contacts; reconnect HubSpot and approve contact access",
        false,
      );
    if (response.status === 401)
      throw new HubSpotError("HubSpot refused the access token; connect HubSpot again from the Revenue page", false);
    if (response.status === 429 || response.status >= 500)
      throw new HubSpotError(`HubSpot returned HTTP ${response.status}`, true);
    const ok = response.status >= 200 && response.status < 300;
    if (!ok && response.status !== 404 && response.status !== 409)
      throw new HubSpotError(`HubSpot returned HTTP ${response.status}: ${response.body.slice(0, 200)}`, false);
    let json: unknown = null;
    try {
      json = JSON.parse(response.body);
    } catch {
      // Empty or non-JSON bodies are passed on as null.
    }
    return { status: response.status, json };
  }

  async get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    let response;
    try {
      response = await this.http({
        url: `${HUBSPOT_API}${path}`,
        method: "GET",
        headers: { authorization: `Bearer ${this.token}`, accept: "application/json" },
      });
    } catch (error) {
      throw new HubSpotError(`Could not reach HubSpot: ${(error as Error).message}`, true);
    }
    if (response.status === 401 || response.status === 403) {
      throw new HubSpotError(
        `HubSpot refused the request (HTTP ${response.status}: ${response.body.slice(0, 200)})`,
        false,
      );
    }
    if (response.status === 429 || response.status >= 500)
      throw new HubSpotError(`HubSpot returned HTTP ${response.status}`, true);
    if (response.status !== 200)
      throw new HubSpotError(`HubSpot returned HTTP ${response.status}: ${response.body.slice(0, 200)}`, false);
    let json: unknown = null;
    try {
      json = JSON.parse(response.body);
    } catch {
      // Reported below.
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new HubSpotError(`Unexpected response from HubSpot for ${path.split("?")[0]}`, false);
    return parsed.data;
  }
}
