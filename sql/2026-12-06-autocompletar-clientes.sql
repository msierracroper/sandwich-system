-- Autocompletar cliente de domicilio: al escribir el nombre, el tomador
-- busca coincidencias en pedidos anteriores para no reescribir telefono y
-- direccion cada vez. El tomador normalmente solo ve los pedidos abiertos
-- de hoy, asi que necesita poder leer el historial (solo domicilios) para
-- que la busqueda encuentre clientes de otros dias.
-- Correr en el SQL Editor de Supabase, en cada sede. Seguro de volver a correr.

drop policy if exists "autocompletar: tomador lee domicilios" on orders;
create policy "autocompletar: tomador lee domicilios" on orders
  for select
  using (get_my_role() = 'tomador' and type = 'domicilio');
