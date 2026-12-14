-- ==============================================================================
-- OTIMIZAÇÃO, LIMPEZA E COMPACTAÇÃO DO BANCO - MONITORIA SESI (GESTÃO DE ATIVOS)
-- ==============================================================================
-- Execute este script no SQL Editor do Supabase (projeto: ajuyefslnhaheidczmpf).
-- Ele:
--   1. Remove registros expirados (schedules e teacher_requests antigos)
--   2. Remove itens de teste/duplicados em products (somando quantidades)
--   3. Padroniza categorias e códigos de products
--   4. Compacta JSONB requested_items removendo chaves zeradas
--   5. Ajusta tipos numéricos para INTEGER (4 bytes) e cria índices essenciais
--   6. Cria purchase_requests caso não exista (evitando 404 no Dashboard)
--   7. Cria rotina reutilizável cleanup_old_monitoria_data() para manutenção
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. LIMPEZA E DEDUPLICAÇÃO DE PRODUCTS (ESTOQUE)
-- ------------------------------------------------------------------------------

-- Remove itens claramente de teste
DELETE FROM public.products
WHERE LOWER(TRIM(name)) IN ('aaa', 'teste')
  AND LOWER(TRIM(category)) IN ('aa', 'teste');

-- Padroniza strings e categorias inconsistentes
UPDATE public.products
SET
  name = REGEXP_REPLACE(TRIM(name), '\s+', ' ', 'g'),
  code = UPPER(TRIM(code)),
  unit = COALESCE(NULLIF(LOWER(TRIM(unit)), ''), 'un'),
  category = CASE
    WHEN UPPER(TRIM(category)) IN ('LABORATORIO', 'LABORATÓRIO') THEN 'LABORATÓRIO'
    WHEN UPPER(TRIM(category)) IN ('ELETRONICO', 'ELETRONICOS', 'ELETRÔNICO', 'ELETRÔNICOS') THEN 'ELETRÔNICOS'
    WHEN UPPER(TRIM(category)) IN ('ROBOTICA', 'ROBÓTICA') THEN 'ROBÓTICA'
    WHEN UPPER(TRIM(category)) IN ('CULINARIA', 'CULINÁRIA') THEN 'CULINÁRIA'
    ELSE UPPER(TRIM(category))
  END;

-- Consolida produtos duplicados pelo nome normalizado, somando quantity no mais antigo
WITH ranked AS (
  SELECT
    id,
    LOWER(REGEXP_REPLACE(TRIM(name), '\s+', ' ', 'g')) AS norm_name,
    COALESCE(quantity, 0) AS qty,
    ROW_NUMBER() OVER (
      PARTITION BY LOWER(REGEXP_REPLACE(TRIM(name), '\s+', ' ', 'g'))
      ORDER BY created_at ASC NULLS LAST, id ASC
    ) AS rn,
    SUM(COALESCE(quantity, 0)) OVER (
      PARTITION BY LOWER(REGEXP_REPLACE(TRIM(name), '\s+', ' ', 'g'))
    ) AS total_qty
  FROM public.products
),
keeper_updates AS (
  UPDATE public.products p
  SET quantity = r.total_qty
  FROM ranked r
  WHERE p.id = r.id
    AND r.rn = 1
    AND p.quantity IS DISTINCT FROM r.total_qty
)
DELETE FROM public.products p
USING ranked r
WHERE p.id = r.id
  AND r.rn > 1;

-- Garante tipos inteiros compactos (4 bytes em vez de numeric variável)
ALTER TABLE public.products
  ALTER COLUMN quantity TYPE INTEGER USING COALESCE(quantity, 0)::INTEGER,
  ALTER COLUMN quantity SET DEFAULT 0,
  ALTER COLUMN quantity SET NOT NULL,
  ALTER COLUMN min_quantity TYPE INTEGER USING COALESCE(min_quantity, 0)::INTEGER,
  ALTER COLUMN min_quantity SET DEFAULT 0,
  ALTER COLUMN min_quantity SET NOT NULL;

-- Impede códigos duplicados no banco e acelera buscas/ordenação
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_code_unique
  ON public.products (UPPER(TRIM(code)));
CREATE INDEX IF NOT EXISTS idx_products_name_category
  ON public.products (category, name);

-- ------------------------------------------------------------------------------
-- 2. LIMPEZA DE AGENDAMENTOS E SOLICITAÇÕES EXPIRADAS
-- ------------------------------------------------------------------------------

-- Remove agendamentos passados (antes de hoje)
DELETE FROM public.schedules
WHERE scheduled_date < CURRENT_DATE;

-- Remove solicitações de professores antigas (mais de 7 dias atrás)
DELETE FROM public.teacher_requests
WHERE scheduled_date < (CURRENT_DATE - INTERVAL '7 days')::DATE;

-- Compacta JSONB requested_items removendo chaves com valor <= 0
UPDATE public.teacher_requests tr
SET requested_items = COALESCE(
  (
    SELECT jsonb_object_agg(kv.key, kv.value)
    FROM jsonb_each(tr.requested_items) AS kv(key, value)
    WHERE COALESCE(NULLIF(kv.value::TEXT, 'null')::NUMERIC, 0) > 0
  ),
  '{}'::jsonb
)
WHERE tr.requested_items IS NOT NULL
  AND jsonb_typeof(tr.requested_items) = 'object';

-- ------------------------------------------------------------------------------
-- 3. LIMPEZA DE HISTÓRICO DE EMPRÉSTIMOS E ÓRFÃOS
-- ------------------------------------------------------------------------------

-- Remove loan_items órfãos (sem empréstimo correspondente)
DELETE FROM public.loan_items li
WHERE NOT EXISTS (
  SELECT 1 FROM public.loans l WHERE l.id = li.loan_id
);

-- Remove empréstimos já devolvidos com mais de 30 dias (e seus itens)
WITH old_loans AS (
  SELECT id FROM public.loans
  WHERE status IN ('returned', 'completed', 'returned_partial')
    AND loan_date < (NOW() - INTERVAL '30 days')
),
del_items AS (
  DELETE FROM public.loan_items li
  USING old_loans ol
  WHERE li.loan_id = ol.id
)
DELETE FROM public.loans l
USING old_loans ol
WHERE l.id = ol.id;

-- Remove movimentações de estoque com mais de 90 dias
DELETE FROM public.stock_movements
WHERE date < (NOW() - INTERVAL '90 days');

-- ------------------------------------------------------------------------------
-- 4. ÍNDICES DE PERFORMANCE PARA REDUZIR CUSTO DE LEITURA
-- ------------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_teacher_requests_date_status
  ON public.teacher_requests (scheduled_date, status);

CREATE INDEX IF NOT EXISTS idx_schedules_date_status
  ON public.schedules (scheduled_date, status);

CREATE INDEX IF NOT EXISTS idx_loans_status_date
  ON public.loans (status, loan_date DESC);

CREATE INDEX IF NOT EXISTS idx_loan_items_loan_id
  ON public.loan_items (loan_id);

CREATE INDEX IF NOT EXISTS idx_notebooks_type_status
  ON public.notebooks (type, status);

CREATE INDEX IF NOT EXISTS idx_professors_type_name
  ON public.professors (type, name);

CREATE INDEX IF NOT EXISTS idx_stock_movements_date
  ON public.stock_movements (date DESC);

-- ------------------------------------------------------------------------------
-- 5. TABELA DE COMPRAS (ELIMINA ERRO 404 NO DASHBOARD)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.purchase_requests (
  id TEXT PRIMARY KEY,
  requester_name TEXT NOT NULL,
  requester_department TEXT,
  requester_contact TEXT,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit TEXT DEFAULT 'un',
  reference_link TEXT NOT NULL,
  justification TEXT NOT NULL,
  technical_specs TEXT,
  estimated_price NUMERIC,
  priority TEXT DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'pending',
  items JSONB DEFAULT '[]'::jsonb,
  rejection_reason TEXT,
  approval_notes TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.purchase_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir leitura de compras" ON public.purchase_requests;
CREATE POLICY "Permitir leitura de compras"
  ON public.purchase_requests FOR SELECT USING (true);

DROP POLICY IF EXISTS "Permitir criacao de compras" ON public.purchase_requests;
CREATE POLICY "Permitir criacao de compras"
  ON public.purchase_requests FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir atualizacao de compras" ON public.purchase_requests;
CREATE POLICY "Permitir atualizacao de compras"
  ON public.purchase_requests FOR UPDATE USING (true);

DROP POLICY IF EXISTS "Permitir exclusao de compras" ON public.purchase_requests;
CREATE POLICY "Permitir exclusao de compras"
  ON public.purchase_requests FOR DELETE USING (true);

-- ------------------------------------------------------------------------------
-- 6. FUNÇÃO DE MANUTENÇÃO AUTOMÁTICA (EVITA REACÚMULO DE DADOS MORTOS)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cleanup_old_monitoria_data(days_to_keep INTEGER DEFAULT 7)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_schedules INT := 0;
  v_requests INT := 0;
  v_loans INT := 0;
  v_movements INT := 0;
BEGIN
  DELETE FROM public.schedules
  WHERE scheduled_date < (CURRENT_DATE - make_interval(days => GREATEST(days_to_keep, 1)));
  GET DIAGNOSTICS v_schedules = ROW_COUNT;

  DELETE FROM public.teacher_requests
  WHERE scheduled_date < (CURRENT_DATE - make_interval(days => GREATEST(days_to_keep, 1)));
  GET DIAGNOSTICS v_requests = ROW_COUNT;

  WITH old_loans AS (
    SELECT id FROM public.loans
    WHERE status IN ('returned', 'completed', 'returned_partial')
      AND loan_date < (NOW() - INTERVAL '30 days')
  ),
  del_items AS (
    DELETE FROM public.loan_items li
    USING old_loans ol
    WHERE li.loan_id = ol.id
  )
  DELETE FROM public.loans l
  USING old_loans ol
  WHERE l.id = ol.id;
  GET DIAGNOSTICS v_loans = ROW_COUNT;

  DELETE FROM public.stock_movements
  WHERE date < (NOW() - INTERVAL '90 days');
  GET DIAGNOSTICS v_movements = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_schedules', v_schedules,
    'deleted_teacher_requests', v_requests,
    'deleted_loans', v_loans,
    'deleted_stock_movements', v_movements
  );
END;
$$;

COMMIT;

-- ==============================================================================
-- PASSO FINAL (EXECUTAR SEPARADAMENTE NO SQL EDITOR, FORA DE TRANSAÇÃO):
-- Recupera imediatamente o espaço em disco dos registros removidos acima:
-- ==============================================================================
-- VACUUM FULL ANALYZE public.products;
-- VACUUM FULL ANALYZE public.teacher_requests;
-- VACUUM FULL ANALYZE public.schedules;
-- VACUUM FULL ANALYZE public.loans;
-- VACUUM FULL ANALYZE public.loan_items;
-- VACUUM FULL ANALYZE public.notebooks;
-- VACUUM FULL ANALYZE public.stock_movements;
