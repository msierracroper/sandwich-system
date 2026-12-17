-- Solo diagnostico (no cambia nada). Trae un rango amplio (4, 5 y 6 de
-- diciembre en UTC crudo) con el created_at tal cual esta guardado y su
-- conversion explicita a hora Bogota, para ver en que dia real (Bogota)
-- caen los pedidos que la app esta mostrando al seleccionar "5 de dic".
-- Compara "id_corto" con los ultimos 4 caracteres del numero de pedido
-- que se ve en pantalla (ej: #S777 -> id_corto S777).
select
  upper(right(id::text, 4)) as id_corto,
  type, status, total,
  created_at,
  (created_at at time zone 'America/Bogota') as created_bogota,
  (created_at at time zone 'America/Bogota')::date as dia_bogota
from orders
where created_at between '2026-12-04 00:00:00+00' and '2026-12-06 23:59:59+00'
order by created_at;
