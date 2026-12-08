# Integration Architecture

Every external system is reached through a **provider adapter**. Domain code depends on the adapter interface for a category; it never calls an SDK directly. See also [provider-adapters.md](../api/provider-adapters.md) and [ADR 0009](../decisions/architecture-decision-records/0009-answer-engine-adapters.md).

> Rule: before implementing any adapter, consult the provider's **current official documentation** for endpoints, auth, scopes, rate limits and terms. Do not guess request formats or SDK methods.

## 1. Generic adapter contract

```ts
interface ProviderAdapter<TCapabilities, TCredentials> {
  readonly provider: string;                 // "hubspot"
  readonly category: IntegrationCategory;    // "crm"
  authorize?(req: AuthorizeRequest): Promise<AuthorizeUrl>;      // OAuth start
  completeAuthorization?(cb: OAuthCallback): Promise<TCredentials>;
  refreshCredentials?(c: TCredentials): Promise<TCredentials>;
  validateScopes(c: TCredentials): Promise<ScopeReport>;         // granted vs required (read / write)
  testConnection(c: TCredentials): Promise<ConnectionTestResult>;
  getCapabilities(c: TCredentials): Promise<TCapabilities>;
  healthCheck(c: TCredentials): Promise<ProviderHealth>;
}
```

Category interfaces extend this. Examples: `CrmAdapter.syncLeads(cursor)`, `CmsAdapter.publish(draft)`, `AdsAdapter.getMetrics(range)`, `CdnLogAdapter.pullBatch(cursor)`.

| Concern | Implementation |
| --- | --- |
| Authentication | OAuth 2.0 (PKCE where supported), API keys, or signed webhooks, depending on the provider |
| Scope validation | `validateScopes` before enabling features. Read and write capabilities are tracked separately, and write features stay hidden and blocked without write scope |
| Connection test | Run at connect time and on demand; result stored on `integrations.last_test_*` |
| Capability discovery | Stored on `integrations.capabilities` (JSON); the UI only offers supported operations |
| Sync | Cursor-based incremental jobs (`sync.<provider>`). Cursors are stored per integration and resumable |
| Mapping | Pure functions raw → normalized with Zod validation; unit-tested with fixtures |
| Retry | Retryable: 429, 5xx, network. Permanent: 400, 401 after a refresh attempt, 403 scope |
| Rate limits | Token bucket per (provider, credential); honours `Retry-After` |
| Error classification | `auth_expired`, `insufficient_scope`, `rate_limited`, `provider_unavailable`, `invalid_request`, `unknown` |
| Health | `healthy / degraded / failing / disconnected`, shown in Integrations and alerted on |
| Credential refresh | Proactive before expiry plus reactive on 401; refresh is serialized per credential (advisory lock) |
| Logging | Request metadata only (provider, operation, status, latency). Never tokens or bodies containing PII |

## 2. Credential storage

- Table `integration_credentials` (tenant-scoped, RLS) holds an **encrypted blob**, the key id, scopes and expiry. The `integrations` table holds non-secret metadata.
- **Envelope encryption.** Each credential is encrypted with a random data key (AES-256-GCM). The data key is encrypted by an AWS KMS key (production) or a local master key from `CREDENTIALS_MASTER_KEY` (development only; never committed).
- Decryption happens only inside workers or server code at the point of use, never in client components. Plaintext is not logged or cached beyond the call.
- Rotation: re-encrypt data keys on KMS key rotation. Revoking an integration deletes its credentials immediately.

## 3. Raw vs normalized data

```mermaid
flowchart LR
  API[Provider response] --> RAW[(Object storage<br/>raw/{org}/{provider}/...)]
  API --> MAP[mapper + Zod]
  MAP --> NORM[(Normalized tables)]
  NORM --> REF[raw_ref column → object key]
```

- Raw payloads are kept for audit, re-processing and debugging, subject to [retention](../database/data-retention.md).
- We normalize only what is truly comparable across providers. Provider-specific fields remain in a typed `provider_data` JSON column or in raw storage.

## 4. Category notes

| Category | Providers (initial targets) | Notes |
| --- | --- | --- |
| Answer engines | OpenAI, Perplexity, Google Gemini, Anthropic, Microsoft Copilot, DeepSeek, xAI Grok, Google AI Overviews / AI Mode | Collection method is mandatory per snapshot. No CAPTCHA bypass or access-control circumvention. Consumer-UI capture only where terms allow |
| AI models (internal use) | Anthropic, OpenAI, others via `@acknowleg/ai` | Used for analysis and generation. Structured outputs and Zod parsing; token and cost metering per org |
| CMS | WordPress, Webflow, Shopify, Contentful | Draft-first publishing; record external id and revision; rollback where revisions exist |
| Analytics | GA4, Google Search Console | Read-only scopes; daily sync; sampling flags preserved |
| CRM | HubSpot, Salesforce, Pipedrive | Read leads, opportunities and revenue. Writes (if ever) are gated by approval |
| CDN / hosting | Cloudflare, Fastly, Akamai, Vercel, AWS (CloudFront/ALB logs), Google Cloud | Push (log drains) or pull (bucket sync); verify signatures |
| Advertising | Google Ads, Meta Ads, LinkedIn Ads, OpenAI Ads (only if available and permitted) | Read and write scopes are separate. Campaign changes need permission, approval and an audit record |
| Billing | Stripe | Subscriptions and usage-based entitlements |
| Collaboration | Slack, email (SES), Google Drive, GitHub | Notifications and agent actions; outbound messages are approval-capable |

## 5. Webhooks (inbound)

- Per-integration endpoint `/api/v1/webhooks/{provider}/{integrationId}` with signature verification per provider spec. Unsigned or replayed (timestamp window) requests are rejected.
- The payload is stored raw, then processed by a job. The endpoint returns quickly.

## 6. Adding a new integration — checklist

1. Read the official docs and record the source URLs and date in the adapter README.
2. Define capabilities and required scopes (read vs write).
3. Implement the adapter and mappers, with fixture-based tests from documented examples.
4. Register the sync jobs and their retry and rate limits.
5. Add a health check and a UI connection flow.
6. Update [feature-inventory](../product/feature-inventory.md) status. Do not mark it production-ready until it has been verified against a real account.
