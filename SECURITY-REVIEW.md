# UTAAS Demo Dependency Security Review

## Scope and outcome

This review covers production dependencies for the temporary Linux Docker Compose demo, with the backend behind Caddy and the frontend served as a static React application. It is not a production security certification.

The final frontend `npm audit --omit=dev` reported **0 vulnerabilities**. The backend audit reported **10 moderate findings** and no remaining critical or high findings. The residual alerts are documented below; source review found no evidence that their vulnerable paths are reachable in the current demo configuration.

## Resolved findings

| Dependency | Previous version | Updated version | Finding and disposition |
|---|---:|---:|---|
| `react-router`, `react-router-dom` | 7.18.4 | 7.18.7 | Cleared the two high findings in the production frontend audit. The deployment is a static SPA without SSR/RSC. |
| `cross-spawn` | 7.0.6 | 7.1.2 | Cleared the critical Windows command/argument injection advisory. The affected behavior was not applicable to the Linux demo. |
| `body-parser` (Nest/Express 4) | 1.20.4 | 1.20.9 | Cleared the reported high denial-of-service advisories. |
| `body-parser` (Express 5 peer) | 2.3.0 | 2.4.0 | Cleared the reported high denial-of-service advisories. |
| `multer` | 2.0.2 | 2.5.0 | Cleared the reported high upload denial-of-service advisories; the affected upload route is authenticated. |
| `js-yaml` | 4.1.0 | 4.3.3 | Cleared reported high advisories. The application does not parse attacker-supplied YAML. |
| `lodash` | 4.17.21 | 4.18.1 | Cleared reported high advisories. Review found no vulnerable operation fed by attacker-controlled request data. |
| `qs` | 6.14.2 / 6.16.1 | 6.17.2 | Updated to a version outside the audited vulnerable range. |
| `set-cookie-parser` | 2.7.2 | 2.7.3 | Transitive frontend lockfile update accompanying the React Router patch update. |

The backend overrides are scoped in [backend/package.json](./backend/package.json); the resolved dependency tree is recorded in [backend/package-lock.json](./backend/package-lock.json).

## Residual backend audit findings

| Severity | Dependency and advisory | Installed version | Assessment |
|---|---|---:|---|
| 🟡 MEDIUM | `@nestjs/core` — GHSA-36xv-jgw5-4q75 | 10.4.22 | Advisory concerns SSE event-field injection. No SSE route or `@Sse` use was found. The identified fix, Nest 11.1.18, is outside the current Nest 10 dependency range. |
| 🟡 MEDIUM | `file-type` — GHSA-5v7r-6r5c-r473, GHSA-j47w-4g3g-c36v | 20.4.1 | Parser denial-of-service advisories. The current upload flow does not use `FileTypeValidator`, `ParseFilePipe`, or the parser directly. The version is pinned by the current Nest 10 dependency. |
| 🟡 MEDIUM | TypeORM `glob` / `minimatch` — GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | 10.5.0 / 9.0.9 | Audit flags glob and pattern-matching issues. The application configures entity loading and a migration class rather than attacker-controlled patterns. The suggested TypeORM fix, 1.1.4, is a major upgrade from the current 0.3 line. |
| 🟡 MEDIUM | `uuid` — GHSA-w5hq-g745-h8pq | 9.0.1 | Advisory affects v3/v5/v6 calls with caller-provided output buffers. The Nest TypeORM integration uses v4 string generation. The suggested uuid 11.1.1 fix is outside its current dependency range. |

These are audit alerts, not confirmed exploitable paths in the demo. They should be reassessed when planning major NestJS, TypeORM, or Nest TypeORM upgrades, and before using this setup for production data.

## Validation

- Frontend tests: **38 files, 377 tests passed**.
- Frontend production build and type-check: **passed**.
- Backend tests: **39 suites, 317 tests passed**.
- Backend production build: **passed**.
- Frontend production-only audit: **0 vulnerabilities**.
- Backend production-only audit: **10 moderate findings**; command exits nonzero because findings remain.
- `git diff --check`: **passed**.
