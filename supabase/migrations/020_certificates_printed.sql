-- Conferência de impressão: quando o certificado foi marcado como impresso
-- (NULL = ainda não impresso)
ALTER TABLE certificates ADD COLUMN IF NOT EXISTS printed_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS certificates_printed_idx ON certificates(campaign_id, printed_at);
