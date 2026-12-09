CREATE TABLE IF NOT EXISTS incoming_emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id TEXT,
  from_address TEXT NOT NULL,
  from_name TEXT,
  to_address TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '(Sans objet)',
  body_text TEXT,
  body_html TEXT,
  auto_replied INTEGER NOT NULL DEFAULT 0,
  forwarded_to_icloud INTEGER NOT NULL DEFAULT 0,
  is_read INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  admin_reply_text TEXT,
  admin_replied_at TEXT,
  received_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_incoming_emails_to ON incoming_emails(to_address);
CREATE INDEX IF NOT EXISTS idx_incoming_emails_received ON incoming_emails(received_at);
CREATE INDEX IF NOT EXISTS idx_incoming_emails_read ON incoming_emails(is_read, is_archived);