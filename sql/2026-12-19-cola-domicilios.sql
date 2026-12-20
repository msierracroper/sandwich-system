-- Cola compartida de domicilios: varios domiciliarios pueden tomar pedidos
-- listos de una cola comun, armar su propia ruta y devolverlos a la cola si
-- otro les ayuda. El flujo de un pedido domicilio pasa a ser:
--   listo (en cola) -> en_reparto (tomado, delivered_by = ese domiciliario)
--   -> entregado -> cerrado
-- orders.status es texto libre (sin CHECK), asi que el nuevo valor
-- "en_reparto" no necesita migracion de esquema aparte.
-- Correr en el SQL Editor de Supabase, en cada sede. Seguro de volver a correr.

-- Orden manual dentro de "mi ruta" (solo aplica a domicilios en_reparto;
-- null para todo lo demas).
alter table orders add column if not exists route_position integer;

-- Caja por domiciliario: antes cash_sessions tenia una sola base y una sola
-- diferencia para "el domiciliario" (solo habia uno). Con varios al tiempo,
-- cada uno tiene su propia fila aqui. Las columnas domiciliario_* de
-- cash_sessions se dejan intactas para el historial de sesiones viejas.
create table if not exists cash_session_domiciliarios (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references cash_sessions(id) on delete cascade,
  domiciliario_id uuid not null references users(id),
  base integer not null default 0,
  note text,
  cash_sales integer,          -- snapshot al cerrar: cobrado en efectivo por este domiciliario
  should_return integer,       -- base + cash_sales
  returned integer,            -- lo que de verdad devolvio
  difference integer,          -- returned - should_return
  created_at timestamptz not null default now(),
  unique (session_id, domiciliario_id)
);

alter table cash_session_domiciliarios enable row level security;

drop policy if exists "caja domiciliarios: lectura tomador y admin" on cash_session_domiciliarios;
create policy "caja domiciliarios: lectura tomador y admin" on cash_session_domiciliarios
  for select using (get_my_role() in ('tomador', 'admin'));

drop policy if exists "caja domiciliarios: escritura tomador y admin" on cash_session_domiciliarios;
create policy "caja domiciliarios: escritura tomador y admin" on cash_session_domiciliarios
  for all
  using (get_my_role() in ('tomador', 'admin'))
  with check (get_my_role() in ('tomador', 'admin'));
