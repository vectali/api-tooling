# Vectali API reference

Generated from the public oRPC contract. [Hosted documentation](https://vectali.com/docs/) · [API keys](https://app.vectali.com/api)

Convert supplied PNG/JPG/GIF/BMP/WebP artwork into SVG with PDF, EPS and DXF downloads. Ten API plans range from USD 19/month for 500 credits to USD 1199/month for 100000. See https://vectali.com/pricing/#api for all tiers and https://vectali.com/contact/#volume for larger volumes. One credit per successful conversion, shared with MCP. No rollover. No automatic overages. Failed conversions do not consume allowance. Version 1 uses /api/v1 paths. Breaking changes require a new major version; supported versions receive at least 90 days notice before removal using Deprecation and Sunset response headers. See https://vectali.com/docs/api-lifecycle/.

## health

`GET /health`

Public service availability probe. Does not expose account information or run a conversion.

Responses: 200, 403.

## convertImage

`POST /api/v1/vectorize`

Use for user-requested vectorization. Maximum 10 MiB and 4000000 pixels (4096 per side). Requires remaining monthly API allowance or granted API credits. One successful request consumes one conversion. Reuse the same Idempotency-Key and image when retrying. Processing can take up to 240 seconds. Plan-based limits are shared across API keys, browser sessions, legacy routes and MCP. Starter permits 60 requests/minute, 6 conversion/export attempts/minute and one concurrent engine job; larger plans permit 120–300 requests/minute, 12–60 engine attempts/minute and two concurrent engine jobs. See x-vectali-plan-limits and https://vectali.com/docs/api-lifecycle/#rate-limits. PDF/EPS/DXF exports share the engine budget; saved SVG downloads do not. Attempts, including invalid requests and completed retries, count toward the minute budget. RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset and RateLimit-Scope identify the applicable window; Retry-After accompanies 429. Concurrency limits return concurrency_limited and X-Concurrency-Limit. Photos and tiny details may need manual cleanup.

Responses: 200, 400, 401, 402, 403, 409, 413, 415, 422, 429, 500, 502, 503.

## getAllowance

`GET /api/v1/billing`

Read monthly API allowance (apiStarter.remaining), granted API credits (apiCredits.available), and subscription state. Total available conversions is their sum; granted credits work without a subscription. No purchases or changes. Account request limits depend on the active API plan and are shared with legacy routes and MCP; see x-vectali-plan-limits.

Responses: 200, 401, 403, 429, 500, 503.

## getVector

`GET /api/v1/files/{conversion_id}/{format}`

Export the saved SVG after validating account ownership. Native PDF/EPS/DXF generation also shares the account engine-attempt and concurrency limits; saved SVG downloads need no engine slot. PDF preserves vector paint; EPS uses a white matte and simplifies mesh paint. DXF exports outlines in millimeters at 96 px/inch. Does not consume another conversion. Account request limits depend on the active API plan and are shared with legacy routes and MCP; see x-vectali-plan-limits.

Responses: 200, 400, 401, 403, 404, 429, 500, 502, 503.

