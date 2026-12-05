-- La migracion anterior (2026-12-05-produccion-estimada.sql) puso
-- bread_units = 1 por defecto en TODOS los sandwiches existentes, incluidos
-- los de 15cm — nadie habia pasado todavia por Productos ajustando el
-- tamaño de cada uno a mano. Este script corrige eso de una vez, buscando
-- por el nombre: todo lo que diga "15cm"/"15 cm" pasa a medio pan (0.5), y
-- de paso deja explicito en 1 lo que diga "30cm"/"30 cm", por si alguno
-- quedo en null.
-- Correr en el SQL Editor de Supabase, en cada sede. Seguro de volver a correr.

update products
set bread_units = 0.5
where category = 'sandwich'
  and (name ilike '%15cm%' or name ilike '%15 cm%')
  and bread_units is distinct from 0.5;

update products
set bread_units = 1
where category = 'sandwich'
  and (name ilike '%30cm%' or name ilike '%30 cm%')
  and bread_units is distinct from 1;
