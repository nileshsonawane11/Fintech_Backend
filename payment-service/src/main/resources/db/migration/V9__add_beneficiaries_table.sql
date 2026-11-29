CREATE TABLE IF NOT EXISTS beneficiaries (
    id UUID PRIMARY KEY,
    beneficiary_id VARCHAR(50) NOT NULL UNIQUE,
    identity_subject VARCHAR(100) NOT NULL,
    customer_id VARCHAR(100),
    name VARCHAR(120) NOT NULL,
    nickname VARCHAR(80),
    account_number VARCHAR(40) NOT NULL,
    beneficiary_account_id VARCHAR(100),
    beneficiary_identity_subject VARCHAR(100),
    ifsc VARCHAR(20) NOT NULL,
    bank_name VARCHAR(120) NOT NULL,
    account_type VARCHAR(40),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    verified BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_beneficiaries_owner_acct_ifsc
    ON beneficiaries (identity_subject, account_number, ifsc);

CREATE INDEX IF NOT EXISTS idx_beneficiaries_identity_created
    ON beneficiaries (identity_subject, created_at DESC);
