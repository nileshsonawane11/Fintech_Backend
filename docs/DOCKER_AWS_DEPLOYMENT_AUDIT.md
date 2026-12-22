# FinBank — Docker & AWS Deployment Audit

**Audit Date:** 2026-12-07  
**Repository:** `Fintech_Microservices` (`org.Fintech:Fintech_Microservices:1.0-SNAPSHOT`)  
**Tech Stack:** Java 21, Spring Boot 4.0.7, Spring Cloud 2025.1.2 (Gateway WebFlux, Netflix Eureka), Spring Security (OAuth2 Resource Server / RS256 JWT), Spring Data JPA, Flyway, PostgreSQL, Apache Kafka, React 19, Vite 8, Tailwind CSS 4.

---

## 1. Complete Service Inventory & Port Mapping

| # | Module Directory | Spring Application Name | Port | Role | Database | Kafka |
|---|---|---|---|---|---|---|
| 1 | `service-discovery` | `SERVICE-DISCOVERY` | `8761` | Netflix Eureka Registry | None | None |
| 2 | `api-gateway` | `API-GATEWAY` | `8080` | Spring Cloud Gateway (WebFlux), JWT Validation, CORS, Resilience4j | None | None |
| 3 | `identity-access-service` | `IDENTITY-SERVICE` | `8081` | Auth, RS256 JWT Issuance, MFA/OTP, Consents, Admin | `fintech_identity` | Producer |
| 4 | `account-service` | `ACCOUNT-SERVICE` | `8082` | Accounts, Products, Applications, Branches | `fintech_account` | Producer & Consumer |
| 5 | `ledger-transaction-service` | `LEDGER-TRANSACTION-SERVICE` | `8083` | Double-Entry Ledger, Balances, Holds, Transfers, Reconciliation | `fintech_ledger` | Producer & Consumer |
| 6 | `customer-service` | `CUSTOMER-SERVICE` | `8084` | Customer Profiles, KYC, Document Storage (Local/S3) | `fintech_customer` | Producer & Consumer |
| 7 | `payment-service` | `PAYMENT-SERVICE` | `8085` | Payments, Beneficiaries, Outbox, Razorpay Integration | `fintech_payment` | Producer & Consumer |
| 8 | `card-service` | `card-service` | `8086` | Cards, Card Products, Card Applications | `fintech_card` | Producer |
| 9 | `loan-service` | `LOAN-SERVICE` | `8087` | Loan Products, Applications, Offers, Disbursements | `fintech_loan` | Producer & Consumer |
| 10 | `investment-service` | `INVESTMENT-SERVICE` | `8088` | FD, RD, SIP, SSY Investments, Document Storage | `fintech_investment` | Producer & Consumer |
| 11 | `notification-service` | `NOTIFICATION-SERVICE` | `8089` | Notifications & Support | `fintech_notification` | Producer & Consumer |
| 12 | `frontend` | `finedge-app` (React SPA) | `80` (Nginx) / `5173` (Dev) | Customer & Ops Web UI | None | None |

---

## 2. Database Mapping & Flyway Migrations

All 9 domain services use PostgreSQL with `spring.jpa.hibernate.ddl-auto: validate` and Flyway (`classpath:db/migration`, `baseline-on-migrate: true`).

| Service | Default DB Name | Existing Env Var Prefix | Flyway Location |
|---|---|---|---|
| `identity-access-service` | `fintech_identity` | `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | `identity-access-service/src/main/resources/db/migration` |
| `account-service` | `fintech_account` | `ACCOUNT_DB_URL`, `ACCOUNT_DB_USERNAME`, `ACCOUNT_DB_PASSWORD` | `account-service/src/main/resources/db/migration` |
| `ledger-transaction-service` | `fintech_ledger` | `LEDGER_DB_URL`, `LEDGER_DB_USERNAME`, `LEDGER_DB_PASSWORD` | `ledger-transaction-service/src/main/resources/db/migration` |
| `customer-service` | `fintech_customer` | `CUSTOMER_DB_URL`, `CUSTOMER_DB_USERNAME`, `CUSTOMER_DB_PASSWORD` | `customer-service/src/main/resources/db/migration` |
| `payment-service` | `fintech_payment` | `PAYMENT_DB_URL`, `PAYMENT_DB_USERNAME`, `PAYMENT_DB_PASSWORD` | `payment-service/src/main/resources/db/migration` |
| `card-service` | `fintech_card` | `CARD_DB_URL`, `CARD_DB_USERNAME`, `CARD_DB_PASSWORD` | `card-service/src/main/resources/db/migration` |
| `loan-service` | `fintech_loan` | `LOAN_DB_URL`, `LOAN_DB_USERNAME`, `LOAN_DB_PASSWORD` | `loan-service/src/main/resources/db/migration` |
| `investment-service` | `fintech_investment` | `INVESTMENT_DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | `investment-service/src/main/resources/db/migration` |
| `notification-service` | `fintech_notification` | `NOTIFICATION_DB_URL`, `NOTIFICATION_DB_USERNAME`, `NOTIFICATION_DB_PASSWORD` | `notification-service/src/main/resources/db/migration` |

---

## 3. Kafka Dependencies, Topics & Consumer Groups

| Service | Consumer Group | Topics Referenced |
|---|---|---|
| `identity-access-service` | — | `notification.events.v1` |
| `account-service` | `account-service-group` | `account-events`, `notification.events.v1` |
| `ledger-transaction-service` | `ledger-service-group` | `ledger.transaction-events.v1`, `ledger.posting-events.v1`, `ledger.balance-events.v1`, `ledger.hold-events.v1`, `ledger.reconciliation-events.v1`, `notification.events.v1`, `account.lifecycle-events.v1`, `account.hold-events.v1` |
| `customer-service` | `customer-service-group` | `identity.customer-events.v1`, `notification.events.v1` (`app.kafka.enabled` defaults to `false`) |
| `payment-service` | `payment-service-group` | `payment.incoming-events.v1`, `payment.reconciliation-events.v1`, `ledger.transaction-events.v1`, `account.lifecycle-events.v1`, `notification.events.v1` |
| `card-service` | — | `card.events.v1`, `card.application-events.v1`, `notification.events.v1` |
| `loan-service` | `loan-service-group` | `loan.application.submitted.v1`, `loan.application.status-changed.v1`, `loan.application.approved.v1`, `loan.application.rejected.v1`, `loan.application.disbursed.v1`, `loan.offer.created.v1`, `loan.offer.updated.v1`, `loan.offer.activated.v1`, `loan.offer.deactivated.v1`, `loan.product.created.v1`, `loan.product.updated.v1`, `loan.notification.events.v1`, `customer.kyc-events.v1`, `account.lifecycle-events.v1` |
| `investment-service` | `investment-service-group` | `notification.events.v1` and investment outbox/event topics |
| `notification-service` | `notification-service-group` | `notification.events.v1`, `loan.notification.events.v1` |

---

## 4. Eureka & Inter-Service Communication

- **API Gateway Routes:** Uses `lb://<SERVICE-ID>` via Eureka for all 9 backend services plus `/<svc>/v3/api-docs` OpenAPI routes.
- **Inter-Service REST Clients (Eureka LoadBalanced):**
  - `account-service` -> `CUSTOMER-SERVICE`, `IDENTITY-SERVICE`, `LEDGER-TRANSACTION-SERVICE`
  - `ledger-transaction-service` -> `ACCOUNT-SERVICE`, `CUSTOMER-SERVICE`
  - `payment-service` -> `IDENTITY-SERVICE`, `CUSTOMER-SERVICE`, `ACCOUNT-SERVICE`, `LEDGER-TRANSACTION-SERVICE`
  - `card-service` -> `ACCOUNT-SERVICE`, `CUSTOMER-SERVICE`
  - `loan-service` -> `CUSTOMER-SERVICE`, `ACCOUNT-SERVICE`, `IDENTITY-SERVICE`, `NOTIFICATION-SERVICE`, `LEDGER-TRANSACTION-SERVICE`, `PAYMENT-SERVICE`
  - `investment-service` -> `CUSTOMER-SERVICE`, `ACCOUNT-SERVICE`, `LEDGER-TRANSACTION-SERVICE`, `PAYMENT-SERVICE`, `NOTIFICATION-SERVICE`
- **Internal Service Authentication:** `X-Internal-Token` header validated against `security.internal.secret-token` / `app.services.internal-secret-token`.

---

## 5. External Integrations

1. **Razorpay API (`payment-service`):** `https://api.razorpay.com/v1` using `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
2. **AWS S3 (optional in `customer-service`):** `CUSTOMER_DOCUMENT_BUCKET`, `AWS_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`. Local filesystem fallback: `./data/kyc-documents` and `./data/investment-documents`.

---

## 6. Security Issues & Deployment Blockers Identified

| Severity | Finding | Location | Remediation |
|---|---|---|---|
| **BLOCKER** | No Dockerfiles, `.dockerignore`, or `docker-compose*.yml` exist | Repo root & services | Create multi-stage Dockerfiles, `.dockerignore`, `docker-compose.yml`, `docker-compose.prod.yml` |
| **BLOCKER** | Eureka `ip-address` hardcoded to `${EUREKA_INSTANCE_IP:127.0.0.1}` and `api-gateway` `defaultZone` hardcoded to `http://localhost:8761/eureka/` | All `application.yml` | Use `EUREKA_SERVER_URL` everywhere; in Docker/prod use container hostname/DNS (`prefer-ip-address: false` or Docker network hostname) and never default to `127.0.0.1` |
| **BLOCKER** | Hardcoded `localhost:5432` and `localhost:9092` without `prod` profile enforcement | All `application.yml` | Split into `application.yml` (shared), `application-local.yml`, `application-prod.yml` (strict env vars, no `localhost` or fallback secrets) |
| **BLOCKER** | `JwtSecurityConfig.java` hardcodes CORS origins to `http://localhost:5173`, `http://localhost:5174` | `api-gateway/.../JwtSecurityConfig.java` | Parameterize via `CORS_ALLOWED_ORIGINS` env var |
| **BLOCKER** | Frontend `BASE_URL` uses `\|\|` instead of `??`, preventing empty-string same-origin `/api` proxying | `frontend/src/services/api.js`, `products.js`, `customerService.js` | Switch to `??` or relative path support for Nginx reverse proxy |
| **HIGH** | Default DB password `root` in all 9 services | All `application.yml` | Move defaults to `application-local.yml`; require env vars in `application-prod.yml` |
| **HIGH** | Hardcoded `security.data-encryption-key` in `customer-service` | `customer-service/src/main/resources/application.yml` | Parameterize via `${CUSTOMER_DATA_ENCRYPTION_KEY}` in `application.yml` / `application-prod.yml` |
| **HIGH** | Default `finbank-internal-secret-token` fallback in 4 services | `account`, `ledger`, `payment`, `investment` | Remove fallback in `application-prod.yml`; require `INTERNAL_SERVICE_TOKEN` |
| **HIGH** | Default Razorpay test keys in `payment-service` | `payment-service/src/main/resources/application.yml` | Move defaults to `application-local.yml`; require env vars in `application-prod.yml` |
| **HIGH** | `OTP_LOG_CODE` defaults to `true` in `identity-access-service` | `identity-access-service/src/main/resources/application.yml` | Set `development-log-code: false` in `application-prod.yml` |
| **HIGH** | `card-service` has mismatched `JWT_ISSUER` default (`fintech-identity-service` vs `identity-service`) and unparameterized `public-key-location` | `card-service/src/main/resources/application.yml` | Standardize `JWT_ISSUER` (`identity-service`) and `JWT_PUBLIC_KEY_PATH` |
| **MEDIUM** | RSA `private.pem` & `public.pem` stored inside `src/main/resources/keys/` | `*/src/main/resources/keys/` | Mount production keys externally via volume/secret (`/etc/finbank/keys/`); never bake prod keys into images |
| **MEDIUM** | Swagger UI & verbose Actuator endpoints (`mappings`, `prometheus`, `metrics`, `show-details: when-authorized`) enabled | `api-gateway` & services | Disable Swagger in `application-prod.yml`; restrict Actuator to `health,info` with `show-details: never` |
| **LOW** | No Maven wrapper (`mvnw`) in repository root | Repo root | Use `maven:3.9-eclipse-temurin-21` in Dockerfile builder stages |
