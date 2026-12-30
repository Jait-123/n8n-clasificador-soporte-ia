-- Esquema del clasificador de soporte. PostgreSQL 13 o superior.

CREATE TABLE IF NOT EXISTS support_tickets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Clave de idempotencia: el mismo ticket enviado dos veces ocupa una sola fila.
  external_id    text NOT NULL UNIQUE,
  channel        text NOT NULL,
  customer_name  text,
  customer_email text NOT NULL,
  subject        text NOT NULL,
  body           text NOT NULL,

  status         text NOT NULL DEFAULT 'received'
                 CHECK (status IN ('received', 'classified', 'pending_review', 'reviewed')),

  -- Lo que propuso el modelo. No se sobrescribe al revisar: permite medir sus aciertos.
  ai_category    text,
  ai_urgency     text,
  ai_confidence  numeric(4,3) CHECK (ai_confidence BETWEEN 0 AND 1),
  ai_summary     text,
  ai_model       text,
  review_reason  text,

  -- El valor que usa el equipo: el del modelo o, si hubo revisión, el de la persona.
  category       text CHECK (category IN ('billing', 'technical', 'account', 'shipping', 'general', 'other')),
  urgency        text CHECK (urgency IN ('low', 'medium', 'high', 'critical')),

  reviewed_by    text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  classified_at  timestamptz,
  reviewed_at    timestamptz
);

CREATE INDEX IF NOT EXISTS support_tickets_open_idx
  ON support_tickets (status, created_at)
  WHERE status IN ('received', 'pending_review');

CREATE TABLE IF NOT EXISTS workflow_errors (
  id             bigserial PRIMARY KEY,
  workflow_name  text,
  execution_id   text,
  node_name      text,
  error_message  text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Coincidencia entre modelo y persona, SOLO en tickets revisados.
-- No es la exactitud global: a revisión llegan justamente los casos dudosos.
CREATE OR REPLACE VIEW review_agreement AS
SELECT ai_category,
       count(*)                                                        AS reviewed,
       round(avg((ai_category = category)::int), 3)                    AS category_agreement,
       round(avg((ai_urgency = urgency)::int), 3)                      AS urgency_agreement
FROM support_tickets
WHERE status = 'reviewed' AND ai_category IS NOT NULL
GROUP BY ai_category;
