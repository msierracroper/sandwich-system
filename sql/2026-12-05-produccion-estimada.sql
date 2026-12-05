-- "Produccion estimada": pronostico de cuanto prealistar segun el promedio
-- de ventas del mismo dia de la semana en los ultimos 2 meses. Los panes
-- vienen en barras de 30cm — un sandwich de 15cm usa media barra, asi que
-- cada producto tipo sandwich necesita declarar cuanta barra de 30cm
-- equivale una unidad vendida (1 = sandwich completo de 30cm, 0.5 = medio
-- de 15cm), para poder sumar todo en "panes de 30cm equivalentes".
-- Correr en el SQL Editor de Supabase, en cada sede. Seguro de volver a correr.

alter table products add column if not exists bread_units numeric;

-- Productos tipo sandwich que no tengan el dato puesto arrancan en 1 (un
-- pan de 30cm completo) — es el caso mas comun, y evita que el modulo
-- se quede sin numero por un producto viejo sin configurar.
update products set bread_units = 1 where category = 'sandwich' and bread_units is null;

-- El preparador necesita leer el historial de pedidos cerrados (no solo los
-- de hoy, que es lo unico que su pantalla normal consulta) para calcular el
-- promedio. Agregar, no reemplaza ninguna policy existente — RLS permisivo
-- se combina con OR, asi que esto solo amplia lo que ya podia ver.
drop policy if exists "estimado: preparador lee pedidos" on orders;
create policy "estimado: preparador lee pedidos" on orders
  for select
  using (get_my_role() = 'preparador');

drop policy if exists "estimado: preparador lee items" on order_items;
create policy "estimado: preparador lee items" on order_items
  for select
  using (get_my_role() = 'preparador');
