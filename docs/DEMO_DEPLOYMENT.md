# UTAAS temporary AWS demo deployment

This deployment runs the existing frontend and NestJS API with PostgreSQL on one Linux server in `ap-southeast-1`. Caddy is the only service published on the host; it routes the site and API and obtains HTTPS certificates for `utaas.work`.

## AWS and GHCR prerequisites

- Create an Ubuntu instance in AWS Lightsail in `ap-southeast-1` and install Docker Engine with the Compose plugin.
- Attach a static IP to the Lightsail instance and point the `utaas.work` DNS A record at it. Allow inbound TCP 80 and 443 in the Lightsail instance firewall; restrict SSH access to administrator IPs.
- When the Docker publish workflow runs for `main` (on matching backend, frontend, or workflow changes, or by manual dispatch), it publishes both images with the `main`, `main-<commit-sha>`, and `latest` tags to GHCR. This Compose file uses the `main` tags.
- The workflow uses the built-in `GITHUB_TOKEN` with `packages: write`; ensure GitHub Actions is enabled and repository/organization policy permits that token to publish packages. No custom publishing secret is required.
- If the GHCR packages are private, authenticate Docker on the server with a GitHub token that has `read:packages`. Supply it interactively with `docker login ghcr.io --username <github-user> --password-stdin`; do not put the token in this guide or shell history. Public packages need no login.

## Configure and start

Clone the repository on the server on the `main` branch, and create a local `.env` beside `docker-compose.demo.yml`. Do not commit or share this file; restrict its permissions (for example, `chmod 600 .env`).

```sh
git clone --branch main --single-branch https://github.com/jayasahan/UTAAS.git
cd UTAAS
```

Required deployment values:

| Variable | Purpose |
| --- | --- |
| `ACME_EMAIL` | Contact email for Let's Encrypt certificate notices |
| `DB_PASSWORD` | Unique password for the demo PostgreSQL user |
| `JWT_SECRET` | Random secret of at least 32 characters; do not use either development fallback |
| `DB_USERNAME` | Optional; defaults to `utaas_user` |
| `DB_DATABASE` | Optional; defaults to `utaas_demo` |
| `ALLOW_DEMO_SEED` | Optional; defaults to `false` |
| `DEMO_SEED_PASSWORD` | Required only when explicitly enabling demo account seeding |

Generate unique values on the server, for example with `openssl rand -hex 32`. Do not reuse the development credentials or commit generated values. Leave `ALLOW_DEMO_SEED=false` until ready to create demo accounts.

Pull and start the deployment:

```sh
docker compose -f docker-compose.demo.yml pull
docker compose -f docker-compose.demo.yml up -d --wait
```

The backend waits for PostgreSQL, applies pending TypeORM migrations before opening its HTTP listener, and then runs its idempotent reference-data seed. This Compose project has its own project name and named volumes, separate from the local development Compose database. PostgreSQL and API ports are not published to the host. Uploaded documents and PostgreSQL data are held in named Docker volumes.

To run any newly added migrations against an existing deployment, recreate the backend with `docker compose -f docker-compose.demo.yml up -d --force-recreate backend`. The same migration runner executes before the API accepts traffic; never enable TypeORM schema synchronization in the demo environment.

## Verify and inspect

```sh
curl -fsS https://utaas.work/
curl -fsS https://utaas.work/api/v1/health
curl -fsS https://utaas.work/api/docs
docker compose -f docker-compose.demo.yml exec postgres sh -lc \
  'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker compose -f docker-compose.demo.yml exec postgres sh -lc \
  'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT name, timestamp FROM migrations ORDER BY timestamp"'
docker compose -f docker-compose.demo.yml ps
docker compose -f docker-compose.demo.yml logs --tail=100 backend caddy
```

The backend health check is `/api/v1/health`; Swagger remains available at `/api/docs`. The Compose backend health check will not pass until database initialization, migration execution, and application startup complete.

## Demo administrator and account seeding

Production mode does not create test personas unless `ALLOW_DEMO_SEED=true`. To intentionally create synthetic evaluator accounts on a fresh demo database:

1. Set `ALLOW_DEMO_SEED=true` and set `DEMO_SEED_PASSWORD` to a unique, temporary password in the server's untracked `.env`.
2. Recreate the backend once: `docker compose -f docker-compose.demo.yml up -d --force-recreate backend`.
3. Check backend logs for successful seed completion. The generated administrator is `admin@eng.ruh.ac.lk`; the same supplied demo-only password is used for the demo personas.
4. Set `ALLOW_DEMO_SEED=false`, remove `DEMO_SEED_PASSWORD`, and recreate the backend again.

Existing production user records are not updated by this seed operation. Disabling seeding does not delete the created accounts. Do not enable this on databases containing non-demo users.

## Update, restart, and stop

After a newer `main` workflow run publishes images:

```sh
docker compose -f docker-compose.demo.yml pull backend frontend
docker compose -f docker-compose.demo.yml up -d --wait
```

Normal container restart applies any pending migrations; it does not drop tables or overwrite existing demo data. Restart or inspect status with:

```sh
docker compose -f docker-compose.demo.yml restart
docker compose -f docker-compose.demo.yml ps
docker compose -f docker-compose.demo.yml logs --tail=100
```

Stop containers without deleting data:

```sh
docker compose -f docker-compose.demo.yml down
```

Do not use `down -v` unless you deliberately intend to delete the demo database, uploaded files, and Caddy certificate state.

## Temporary-demo limitations

This setup is not production-hardened: it has no configured automated database backups, high availability, centralized monitoring/alerting, or web application firewall. Use synthetic data only, restrict server administration access, and destroy the demo volumes when the evaluation period ends.
