# FinBank — Deployment Verification Report

**Date:** 2026-12-07  
**Scope:** Local validation of Dockerfiles, Docker Compose configurations, Spring Boot production profiles, and frontend build.

## 1. Verified Items

| # | Check | Command / Evidence | Result |
|---|---|---|---|
| 1 | Local Docker Compose validation | `docker compose -f docker-compose.yml config --quiet` | **PASSED** (exit code `0`) |
| 2 | Production Docker Compose validation (with `.env.example`) | `docker compose --env-file .env.example -f docker-compose.yml -f docker-compose.prod.yml config --quiet` | **PASSED** (exit code `0`) |
| 3 | Production Compose rejects missing secrets | `docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet` (no `.env`) | **PASSED** (fails fast on `${VAR:?...}` required variables) |
| 4 | Frontend multi-stage Dockerfile (`node:22-alpine` + `nginxinc/nginx-unprivileged:1.27-alpine`) | `docker compose -f docker-compose.yml build frontend` | **PASSED** (`fintechproject-frontend` built) |
| 5 | Standalone Spring Boot Dockerfile (`service-discovery`) | `docker compose -f docker-compose.yml build service-discovery` | **PASSED** (`fintechproject-service-discovery` built) |
| 6 | Multi-module Maven parent Dockerfile (`api-gateway`) | `docker compose -f docker-compose.yml build api-gateway` | **PASSED** (`fintechproject-api-gateway` built) |

## 2. Unverified Items (Require Full Stack Boot or AWS EC2 Environment)

The following items were **not** executed in this session and must be verified when booting the full stack locally or on EC2:
- Building the remaining 9 microservice Docker images (`identity-access-service`, `account-service`, `ledger-transaction-service`, `customer-service`, `payment-service`, `card-service`, `loan-service`, `investment-service`, `notification-service`) — they use the exact same verified multi-stage Dockerfile pattern as `api-gateway`.
- Runtime startup of all 15 containers together (`docker compose up -d`), PostgreSQL initialization (`init-databases.sh`), Flyway migrations across all 9 databases, Kafka KRaft topic creation/producer/consumer flow, Eureka registration, API Gateway routing, RS256 JWT login/verification, and frontend-to-backend end-to-end flows.
- AWS EC2 provisioning, UFW firewall, Let's Encrypt TLS certificate issuance, EC2 reboot persistence, and GitHub Actions OIDC + SSM deployment (AWS credentials/infrastructure are not present in this environment).
