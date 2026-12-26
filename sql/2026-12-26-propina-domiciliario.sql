-- Propina que el cliente le da al domiciliario al momento de la entrega.
-- Se guarda en el pedido (no afecta el total ni las ventas) para poder
-- sumarla en el reporte de domicilios por fecha/domiciliario.
alter table orders add column if not exists tip_amount integer;

-- El domiciliario entrega toda la plata que trae encima, incluidas las
-- propinas en efectivo — se guarda aparte de domiciliario_cash_sales (que
-- es solo lo cobrado por pedidos) para no mezclar ventas con propinas.
alter table cash_sessions add column if not exists domiciliario_tips integer;
