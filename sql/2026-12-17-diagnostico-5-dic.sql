-- Solo diagnostico (no cambia nada). Trae todos los pedidos cuyo
-- created_at o closed_at, en hora Bogota, caen en el 5 de diciembre —
-- para ver exactamente que hay guardado ese dia y por que Reportes no
-- los esta contando.
select
  id, type, status, total, payment_method, created_at, closed_at,
  (created_at at time zone 'America/Bogota')::date as dia_creado,
  (closed_at  at time zone 'America/Bogota')::date as dia_cerrado
from orders
where (created_at at time zone 'America/Bogota')::date = '2026-12-05'
   or (closed_at  at time zone 'America/Bogota')::date = '2026-12-05'
order by created_at;

-- Y lo que Supabase realmente entiende por "2026-12-05T00:00:00" /
-- "T23:59:59" sin zona horaria (asi arma la consulta Reportes.jsx hoy) —
-- para confirmar si hay un corrimiento de zona horaria.
show timezone;
