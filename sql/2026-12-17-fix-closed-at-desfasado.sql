-- Antes de este arreglo, al usar la opcion del admin para forzar el estado
-- de un pedido antiguo a "cerrado" (ej: un domicilio que quedo atascado en
-- "entregado" varios dias), closed_at se guardaba con el momento en que se
-- hacia la correccion, no con el dia real en que se tomo el pedido. Eso hizo
-- que esa venta "se corriera" a otro dia y desapareciera del dia real en
-- Reportes (incluido el aviso de "dias sin cerrar", que ya no la detecta
-- porque el pedido si quedo en estado cerrado, solo que con la fecha mal).
-- Este script corrige closed_at para que vuelva a caer en el mismo dia
-- (hora Bogota) en que se creo el pedido, solo donde hay un desfase real.
-- Corre primero el select para revisar cuales pedidos se van a tocar antes
-- de correr el update. Seguro de volver a correr. Correr en cada sede.

-- 1) Diagnostico
select
  id, type, status, total, created_at, closed_at,
  (created_at at time zone 'America/Bogota')::date as dia_creado,
  (closed_at  at time zone 'America/Bogota')::date as dia_cerrado
from orders
where status = 'cerrado'
  and (created_at at time zone 'America/Bogota')::date
    <> (closed_at  at time zone 'America/Bogota')::date
order by created_at;

-- 2) Correccion — solo ejecutar despues de revisar el select de arriba.
-- Lleva closed_at al mediodia (hora Bogota) del mismo dia en que se creo
-- el pedido, para que caiga bien tanto agrupando por dia Bogota como en
-- comparaciones literales de rango de fecha.
update orders
set closed_at = (
  (created_at at time zone 'America/Bogota')::date::text || ' 12:00:00-05:00'
)::timestamptz
where status = 'cerrado'
  and (created_at at time zone 'America/Bogota')::date
    <> (closed_at  at time zone 'America/Bogota')::date;
