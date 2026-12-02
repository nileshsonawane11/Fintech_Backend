CREATE TABLE IF NOT EXISTS support_ticket_replies (
    id          VARCHAR(36)  NOT NULL PRIMARY KEY,
    ticket_id   VARCHAR(20)  NOT NULL,
    sender_role VARCHAR(30)  NOT NULL,
    actor_name  VARCHAR(120) NOT NULL,
    body        TEXT         NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_ticket_replies_ticket_id
    ON support_ticket_replies (ticket_id, created_at);
