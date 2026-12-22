# FinBank — AWS Deployment Guide (From Zero to Production)

This guide walks you through deploying the complete containerized **FinBank** platform on Amazon Web Services (AWS) at the lowest possible cost using a single **Amazon EC2** instance and **Docker Compose**.

---

## Resource & Memory Estimation (Read Before Launching EC2)

FinBank consists of **11 Java 21 Spring Boot microservices**, **1 React/Nginx frontend**, **1 Nginx reverse proxy**, **PostgreSQL 16 (9 databases)**, and **Apache Kafka (KRaft mode)**.

| Component | Container Name | Memory Limit (`prod`) | Notes |
|---|---|---|---|
| Reverse Proxy | `finbank-reverse-proxy` | 128 MB | Public entry point (ports 80/443) |
| React Frontend | `finbank-frontend` | 128 MB | Static SPA served via Nginx |
| Service Discovery | `finbank-service-discovery` | 384 MB | Eureka Server |
| API Gateway | `finbank-api-gateway` | 512 MB | Spring Cloud Gateway WebFlux |
| Identity Service | `finbank-identity-service` | 512 MB | RS256 JWT + Auth + MFA |
| Account Service | `finbank-account-service` | 512 MB | Accounts, Products, Branches |
| Ledger Service | `finbank-ledger-service` | 512 MB | Double-entry Ledger & Holds |
| Customer Service | `finbank-customer-service` | 512 MB | Customer Profiles & KYC |
| Payment Service | `finbank-payment-service` | 512 MB | Payments & Razorpay |
| Card Service | `finbank-card-service` | 448 MB | Cards & Card Products |
| Loan Service | `finbank-loan-service` | 512 MB | Loans & Disbursements |
| Investment Service | `finbank-investment-service` | 512 MB | FD, RD, SIP, SSY |
| Notification Service | `finbank-notification-service` | 384 MB | Kafka Consumers & Support |
| PostgreSQL 16 | `finbank-postgres` | 512 MB | Hosts 9 isolated databases |
| Apache Kafka (KRaft) | `finbank-kafka` | 768 MB | Single-broker KRaft (no ZooKeeper) |
| **OS + Docker Engine** | Host | ~600 MB | Ubuntu 24.04 + Docker daemon |
| **Total Peak / Recommended** | **15 Containers + Host** | **~6.9 GiB** | **Minimum 8 GiB RAM recommended** |

### Why `t3.micro` (1 GiB) Cannot Run the Full Stack
A `t3.micro` (1 GiB RAM) or `t3.small` (2 GiB RAM) instance **does not have enough RAM** to run 11 Spring Boot JVMs + PostgreSQL + Kafka simultaneously. Doing so will cause Linux OOM-killer crashes.

### Deployment Options

- **OPTION A — Full FinBank Application (Recommended):**
  - **Instance:** `t3.large` (2 vCPU, **8 GiB RAM**) in `ap-south-1` (Mumbai) with **30 GB gp3 EBS** storage.
  - **Cost:** ~\$0.0888/hour (~\$64.80/month if running 24/7) + ~\$2.70/month for 30 GB gp3 EBS. Covered by **AWS Free Plan promotional credits** (\$100–\$200 for new accounts over 6 months). **Tip:** Stop the EC2 instance when not actively testing/demoing to stretch your credits for months (you only pay ~\$2.70/month for EBS while stopped).
- **OPTION B — Reduced Demonstration Subset (`t3.medium`, 4 GiB RAM):**
  - Run only `postgres`, `kafka`, `service-discovery`, `api-gateway`, `identity-access-service`, `account-service`, `ledger-transaction-service`, `frontend`, and `reverse-proxy`:
    ```bash
    docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d \
      postgres kafka service-discovery api-gateway identity-access-service \
      account-service ledger-transaction-service frontend reverse-proxy
    ```
  - **Unavailable features in Option B:** Customer/KYC, Payments/Razorpay, Cards, Loans, Investments, and Notifications.

---

## STEP 1: AWS Account, Free Plan & Security

1. **Create an AWS Account:** Go to [aws.amazon.com](https://aws.amazon.com) and sign up.
2. **Free Plan vs. Paid Plan:**
   - **New AWS Accounts (Free Account Plan):** AWS provides up to **\$200 in promotional credits** (e.g., \$100 on sign-up + \$100 from onboarding tasks) valid for **6 months**. Under the Free Plan, AWS blocks paid-only services and prevents charges once credits expire unless you upgrade to a **Paid Plan**.
   - **Legacy Accounts (12-Month Free Tier):** Receive 750 hours/month of `t3.micro` in `ap-south-1` (since `t2.micro` is generally not offered in Mumbai), 30 GB EBS, and 100 GB outbound data transfer for 12 months. Larger instances (`t3.large`, `t3.medium`) are **not free** under the 12-month micro allowance and will be billed unless covered by credits.
   - **Never assume permanent free hosting:** Once credits expire or 12 months end, standard on-demand rates apply.
3. **Set Up Billing Alerts & Budgets (Do This Immediately):**
   - Open **AWS Billing and Cost Management** -> **Budgets** -> **Create a budget**.
   - Choose **Zero spend budget** (or **Monthly cost budget** of **\$5.00**) and add your email for alerts at 50%, 80%, and 100%.
4. **Secure Root User & Create an IAM Admin User:**
   - Enable **MFA** (Authenticator app) on your **Root** account.
   - Never use root credentials for daily work. Go to **IAM** -> **Users** -> **Create user** (e.g., `finbank-admin`), attach `AdministratorAccess`, enable MFA, and sign in with that IAM user.

---

## STEP 2: Region & EC2 Instance Setup

1. **Select Region:** In the top-right AWS Console bar, select **Asia Pacific (Mumbai) `ap-south-1`**.
2. **Launch EC2 Instance:**
   - Go to **EC2** -> **Instances** -> **Launch instances**.
   - **Name:** `finbank-prod-ec2`
   - **AMI:** **Ubuntu Server 24.04 LTS (HVM), SSD Volume Type (64-bit x86)**
   - **Instance type:** `t3.large` (Option A) or `t3.medium` (Option B).
   - **Key pair:** Click **Create new key pair** -> name `finbank-ec2-key`, type `ED25519`, format `.pem`. Save it to `C:\Users\<YourUser>\.ssh\finbank-ec2-key.pem`.
   - **Network settings (Security Group):** Allow **ONLY**:
     - `SSH (22)` from **My IP** (never `0.0.0.0/0`!).
     - `HTTP (80)` from `Anywhere (0.0.0.0/0)`.
     - `HTTPS (443)` from `Anywhere (0.0.0.0/0)`.
     - **Do NOT open** ports `5432`, `9092`, `8761`, or `8080`–`8089`.
   - **Configure storage:** `30 GiB` **gp3** (30 GB fits within the 30 GB Free Tier EBS allowance and provides room for Docker images, Maven cache, Postgres, and Kafka).
   - Click **Launch instance**.
3. **Connect from Windows 11 PowerShell:**
   ```powershell
   # Restrict key permissions (one-time)
   icacls "$env:USERPROFILE\.ssh\finbank-ec2-key.pem" /inheritance:r /grant:r "$($env:USERNAME):(R)"

   # Connect (replace <EC2_PUBLIC_IP> with your instance IPv4 address)
   ssh -i "$env:USERPROFILE\.ssh\finbank-ec2-key.pem" ubuntu@<EC2_PUBLIC_IP>
   ```

---

## STEP 3: Server Setup (Ubuntu 24.04 LTS)

Run these commands on your EC2 instance:

```bash
# 1. Update packages & enable unattended security upgrades
sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y ca-certificates curl gnupg git ufw unattended-upgrades openssl

# 2. Configure UFW host firewall
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

# 3. Install Docker Engine & Docker Compose plugin
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# 4. Allow ubuntu user to run docker without sudo (re-login after this)
sudo usermod -aG docker ubuntu
sudo systemctl enable docker
```

Log out (`exit`) and SSH back in so your `docker` group membership takes effect.

---

## STEP 4: Application Deployment

1. **Clone the Repository:**
   ```bash
   git clone https://github.com/<your-org>/<your-finbank-repo>.git finbank
   cd finbank
   ```
2. **Generate Production RSA-2048 JWT Keys (Never Use Dev Keys):**
   ```bash
   chmod +x docker/scripts/*.sh
   ./docker/scripts/generate-prod-keys.sh ./docker/keys
   ```
3. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   chmod 600 .env
   ```
   Edit `.env` (`nano .env`) and replace every `CHANGE_ME_*` value with strong, randomly generated secrets:
   - Generate strong secrets with: `openssl rand -base64 32`
   - Set `CORS_ALLOWED_ORIGINS=https://your-domain.com` (or `http://<EC2_PUBLIC_IP>` for initial HTTP-only testing).
   - Set your Razorpay keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`).
4. **Build and Start the Stack:**
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml build
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
   ```
   *(First build compiles all 11 Maven services and Vite frontend — expect 8–15 minutes on `t3.large`.)*
5. **Verify Health & Connectivity:**
   ```bash
   # Check all containers are running & healthy
   docker compose -f docker-compose.yml -f docker-compose.prod.yml ps

   # Check logs of any service
   docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f api-gateway

   # Verify Gateway health through Nginx reverse proxy
   curl -fsS http://localhost/actuator/health

   # Verify Eureka registrations (inside internal network)
   docker exec finbank-api-gateway wget -qO- http://service-discovery:8761/eureka/apps | grep -i "<app>"

   # Verify PostgreSQL databases & Flyway migrations
   docker exec finbank-postgres psql -U "$POSTGRES_USER" -l
   ```

---

## STEP 5: Domain and HTTPS (TLS)

### With a Domain Name (Recommended)
1. Point an **A record** (`app.yourdomain.com`) in your DNS provider (Cloudflare, Route 53, Namecheap) to `<EC2_PUBLIC_IP>`.
2. Install **Certbot** on the EC2 host (or run Caddy):
   ```bash
   sudo apt-get install -y certbot
   # Temporarily stop reverse-proxy so Certbot can bind port 80
   docker compose -f docker-compose.yml -f docker-compose.prod.yml stop reverse-proxy
   sudo certbot certonly --standalone -d app.yourdomain.com --agree-tos -m you@yourdomain.com --non-interactive
   ```
3. Mount `/etc/letsencrypt` into `reverse-proxy` (read-only) and add a `listen 443 ssl;` server block in `docker/nginx/nginx.conf` with HTTP->HTTPS `301` redirect, then restart `reverse-proxy`:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d reverse-proxy
   ```
4. **Auto-Renewal:** Certbot installs a systemd timer (`systemctl status certbot.timer`). Add a deploy hook to reload Nginx after renewal.

### Temporary Testing Without a Domain
You can access `http://<EC2_PUBLIC_IP>` directly over HTTP for short-term testing.
- **Limitations:** Traffic (including JWTs and passwords) is unencrypted in transit, browsers may warn on non-HTTPS origins, and Razorpay live webhooks require HTTPS. Never process real customer data over plain HTTP.

---

## STEP 6: Database Backup & Restoration

1. **Run Manual Backup:**
   ```bash
   source .env
   ./docker/scripts/backup-postgres.sh
   ```
   Backups are written as gzipped SQL dumps to `./backups/postgres/` with 14-day retention.
2. **Schedule Daily Automated Backups (`cron` at 02:00 UTC):**
   ```bash
   crontab -e
   # Add:
   0 2 * * * cd /home/ubuntu/finbank && set -a && . ./.env && set +a && ./docker/scripts/backup-postgres.sh >> /home/ubuntu/finbank/backups/backup.log 2>&1
   ```
3. **Off-Instance Backups:** Copy `./backups/postgres/` to an S3 bucket (note: S3 Standard Free Tier is 5 GB for 12 months; beyond that, ~$0.025/GB/month) or download securely via `scp` to your local machine.
4. **Restore a Database:**
   ```bash
   source .env
   ./docker/scripts/restore-postgres.sh fintech_account ./backups/postgres/fintech_account_YYYYMMDD_HHMMSS.sql.gz
   ```
5. **Test Recovery:** Periodically test restoring a dump into a temporary database (`createdb test_restore` -> `restore-postgres.sh test_restore ...` -> `dropdb test_restore`).

---

## STEP 7: Monitoring & Troubleshooting

### Built-in Free Host & Container Monitoring
```bash
# Container CPU, RAM, and Network I/O
docker stats --no-stream

# Container health & restart counts
docker ps --format "table {{.Names}}\t{{.Status}}"

# Host RAM & Disk usage
free -h
df -h

# Spring Boot Actuator health (via internal network)
docker exec finbank-api-gateway wget -qO- http://localhost:8080/actuator/health
```

### AWS CloudWatch Cost Warning
- **Basic EC2 metrics** (5-minute CPU, Disk, Network) are **free**.
- **Detailed monitoring (1-minute)**, **CloudWatch Logs ingestion/storage**, and **custom metrics** can incur charges once Free Tier allowances (5 GB log ingestion, 10 custom metrics) are exceeded. Use Docker's built-in `json-file` log rotation (`max-size: 10m`, `max-file: 3`) instead of shipping all logs to CloudWatch to keep costs minimal.

---

## STEP 8: Update & Rollback

### Deploy Updated Code
```bash
cd /home/ubuntu/finbank
git pull origin main
docker compose -f docker-compose.yml -f docker-compose.prod.yml build <changed-service>
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --no-deps <changed-service>
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```
*(Volumes for `postgres_data`, `kafka_data`, `customer_kyc_data`, and `investment_docs_data` are preserved across container rebuilds.)*

### Rollback to Previous Commit
```bash
git log --oneline -n 5
git checkout <previous-good-sha>
docker compose -f docker-compose.yml -f docker-compose.prod.yml build <service>
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --no-deps <service>
```

---

## STEP 9: Cleanup (Prevent Unwanted Charges)

To stop all billing when you are done:
1. **EC2 Instance:** In AWS Console -> **EC2** -> **Instances** -> Select `finbank-prod-ec2` -> **Instance state** -> **Terminate instance** (stopping keeps EBS charges; terminating deletes the instance).
2. **EBS Volumes:** Go to **EC2** -> **Volumes** and delete any remaining unattached volumes.
3. **Elastic IPs:** Go to **EC2** -> **Elastic IPs** -> Release any allocated Elastic IPs (unattached Elastic IPs are billed hourly!).
4. **Snapshots & AMIs:** Go to **EC2** -> **Snapshots** and delete any old EBS snapshots.
5. **S3 Buckets / ECR / CloudWatch:** Empty and delete any S3 backup buckets, ECR repositories, or CloudWatch log groups you created.
