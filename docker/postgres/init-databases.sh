#!/bin/bash
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    CREATE DATABASE fintech_identity;
    CREATE DATABASE fintech_account;
    CREATE DATABASE fintech_ledger;
    CREATE DATABASE fintech_customer;
    CREATE DATABASE fintech_payment;
    CREATE DATABASE fintech_card;
    CREATE DATABASE fintech_loan;
    CREATE DATABASE fintech_investment;
    CREATE DATABASE fintech_notification;
EOSQL
