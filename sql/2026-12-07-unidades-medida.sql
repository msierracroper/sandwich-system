-- Hasta ahora la cantidad comprada (ej: "1,2 kg") se escribia como texto
-- libre dentro de la nota adicional de cada gasto, y cada quien la
-- redactaba distinto ("1,2 kg" vs "1,2 kilos") — eso hacia que el mismo
-- insumo quedara repartido en lineas separadas en vez de sumarse en los
-- reportes acumulados de Admin > Reportes. Esto agrega cantidad + unidad
-- de medida como campos propios, con la unidad seleccionable de una lista
-- que el admin puede ampliar desde el mismo formulario de gastos.
-- Correr en el SQL Editor de Supabase, en cada sede. Seguro de volver a correr.

create table if not exists measurement_units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into measurement_units (name) values
  ('kg'), ('g'), ('libra'), ('litro'), ('ml'), ('unidad'), ('paquete'), ('caja')
on conflict (name) do nothing;

alter table expenses add column if not exists quantity numeric;
alter table expenses add column if not exists unit_id uuid references measurement_units(id);

alter table measurement_units enable row level security;

drop policy if exists "unidades: admin todo" on measurement_units;
create policy "unidades: admin todo" on measurement_units
  for all
  using (get_my_role() = 'admin')
  with check (get_my_role() = 'admin');
