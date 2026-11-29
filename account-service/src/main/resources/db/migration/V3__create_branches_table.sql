-- ====================================================================
-- FINBANK ACCOUNT SERVICE SCHEMA MIGRATION V3: BRANCHES & IFSC CODES
-- ====================================================================

CREATE TABLE IF NOT EXISTS branches (
    id UUID PRIMARY KEY,
    branch_code VARCHAR(30) NOT NULL UNIQUE,
    branch_name VARCHAR(150) NOT NULL,
    ifsc_code VARCHAR(11) NOT NULL UNIQUE,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    address TEXT,
    pincode VARCHAR(10),
    phone VARCHAR(30),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_by VARCHAR(100) NOT NULL,
    updated_by VARCHAR(100) NOT NULL,
    version BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_branches_status ON branches (status);
CREATE INDEX IF NOT EXISTS idx_branches_ifsc ON branches (ifsc_code);

-- Seed initial FinEdge branches
INSERT INTO branches (
    id, branch_code, branch_name, ifsc_code, city, state, address, pincode, phone,
    status, created_at, updated_at, created_by, updated_by, version
) VALUES
    ('11111111-1111-1111-1111-111111111021', 'BR-1021', 'Andheri West Branch', 'FEDG0001021', 'Mumbai', 'Maharashtra',
     'Ground Floor, Crystal Arc, Veera Desai Road, Andheri West', '400053', '022 4890 2211',
     'ACTIVE', NOW(), NOW(), 'SYSTEM', 'SYSTEM', 0),
    ('11111111-1111-1111-1111-111111112043', 'BR-2043', 'Connaught Place Branch', 'FEDG0002043', 'New Delhi', 'Delhi',
     '2nd Floor, Mercantile House, Kasturba Gandhi Marg, Connaught Place', '110001', '011 4890 3345',
     'ACTIVE', NOW(), NOW(), 'SYSTEM', 'SYSTEM', 0),
    ('11111111-1111-1111-1111-111111113077', 'BR-3077', 'Koramangala Branch', 'FEDG0003077', 'Bengaluru', 'Karnataka',
     'No. 418, 80 Feet Road, 4th Block, Koramangala', '560034', '080 4890 5519',
     'ACTIVE', NOW(), NOW(), 'SYSTEM', 'SYSTEM', 0),
    ('11111111-1111-1111-1111-111111114092', 'BR-4092', 'Kothrud Branch', 'FEDG0004092', 'Pune', 'Maharashtra',
     'Shop 3-5, Greenfield Plaza, Paud Road, Kothrud', '411038', '020 4890 6612',
     'ACTIVE', NOW(), NOW(), 'SYSTEM', 'SYSTEM', 0),
    ('11111111-1111-1111-1111-111111115118', 'BR-5118', 'Banjara Hills Branch', 'FEDG0005118', 'Hyderabad', 'Telangana',
     '8-2-616, Road No. 11, Banjara Hills', '500034', '040 4890 7730',
     'ACTIVE', NOW(), NOW(), 'SYSTEM', 'SYSTEM', 0),
    ('11111111-1111-1111-1111-111111116135', 'BR-6135', 'Anna Nagar Branch', 'FEDG0006135', 'Chennai', 'Tamil Nadu',
     'Plot 112, 2nd Avenue, Anna Nagar', '600040', '044 4890 8841',
     'ACTIVE', NOW(), NOW(), 'SYSTEM', 'SYSTEM', 0),
    ('11111111-1111-1111-1111-111111117159', 'BR-7159', 'Salt Lake Branch', 'FEDG0007159', 'Kolkata', 'West Bengal',
     'DC 27, Sector I, Salt Lake City', '700064', '033 4890 9924',
     'ACTIVE', NOW(), NOW(), 'SYSTEM', 'SYSTEM', 0)
ON CONFLICT (ifsc_code) DO NOTHING;

-- Link account_applications and accounts to branches
ALTER TABLE account_applications
    ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);

ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);

CREATE INDEX IF NOT EXISTS idx_account_apps_branch ON account_applications (branch_id);
CREATE INDEX IF NOT EXISTS idx_accounts_branch ON accounts (branch_id);
