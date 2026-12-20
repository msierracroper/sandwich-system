// ARCHIVO: src/pages/domiciliario/DomiciliarioHome.jsx

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../context/useAuth";
import { theme } from "../../theme";

const c = theme.color;

function timeAgo(dateStr) {
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000);
  if (diff < 60) return `hace ${diff}s`;
  if (diff < 3600) return `hace ${Math.floor(diff / 60)}min`;
  return `hace ${Math.floor(diff / 3600)}h`;
}

function formatPrice(n) {
  return "$" + (n ?? 0).toLocaleString("es-CO");
}

function mapOrders(data) {
  return (data ?? []).map((order) => ({
    ...order,
    items: (order.order_items ?? []).map((item) => ({
      id: item.id,
      quantity: item.quantity,
      productName: item.products?.name,
    })),
  }));
}

function CopyIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
    </svg>
  );
}

function CashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

// Tarjeta de la cola compartida — cualquier domiciliario libre puede tomar
// estos pedidos. Sin selector de pago todavia: eso se decide al entregar,
// no al tomarlo.
function QueueCard({ order, onTake, taking }) {
  return (
    <div style={s.ticket}>
      <div style={s.ticketTop}>
        <span style={s.ticketId}>
          Pedido #{order.id.slice(-4).toUpperCase()}
        </span>
        <span style={s.ticketTime}>{timeAgo(order.created_at)}</span>
      </div>

      {order.address && (
        <div style={s.addressBox}>
          <span style={s.addressTxt}>{order.address}</span>
        </div>
      )}

      {(order.customer_name || order.customer_phone) && (
        <div style={s.customerRow}>
          {order.customer_name && (
            <span style={s.customerName}>{order.customer_name}</span>
          )}
          {order.customer_phone && (
            <a style={s.phoneLink} href={`tel:${order.customer_phone}`}>
              <PhoneIcon /> {order.customer_phone}
            </a>
          )}
        </div>
      )}

      <div style={s.ticketItems}>
        {order.items.map((item) => (
          <div key={item.id} style={s.ticketItem}>
            <div style={s.qtyBadge}>{item.quantity}x</div>
            <p style={s.itemName}>{item.productName}</p>
          </div>
        ))}
      </div>

      {order.note && (
        <div style={s.noteBox}>
          <span style={s.noteLabel}>Nota: </span>
          {order.note}
        </div>
      )}

      <div style={s.totalRow}>
        <span>Total</span>
        <span>{formatPrice(order.total)}</span>
      </div>

      <button
        style={{ ...s.ticketBtn, opacity: taking ? 0.6 : 1 }}
        disabled={taking}
        onClick={() => onTake(order)}
      >
        {taking ? "Tomando..." : "📦 Tomar pedido"}
      </button>
    </div>
  );
}

// Tarjeta de "mi ruta" — lo que ya tome. Aqui se confirma el pago y la
// entrega, se puede reordenar con flechas, y se puede devolver a la cola
// si otro domiciliario se lo va a llevar.
function DeliveryCard({
  order,
  position,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onReturnToQueue,
  onUpdate,
}) {
  const { profile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [returning, setReturning] = useState(false);
  const [copied, setCopied] = useState(false);
  // El cliente a veces dice una cosa al tomar el pedido y paga otra al
  // momento de la entrega — este es el valor real con el que se cierra,
  // precargado con lo que se registro al crear el pedido pero editable.
  const [confirmedMethod, setConfirmedMethod] = useState(
    order.payment_method === "transferencia" ? "transferencia" : "efectivo",
  );
  const [mixedCash, setMixedCash] = useState("");

  function mixedCashNum() {
    return parseInt(String(mixedCash).replace(/\D/g, ""), 10) || 0;
  }
  function mixedTransferNum() {
    return Math.max((order.total ?? 0) - mixedCashNum(), 0);
  }
  const mixtoInvalido =
    confirmedMethod === "mixto" && (mixedCash === "" || mixedCashNum() > order.total);

  async function copyAddress() {
    await navigator.clipboard.writeText(order.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function marcarEntregado() {
    setSaving(true);
    // Si el cliente ya habia pagado antes de salir a reparto, el metodo y
    // los montos ya quedaron bien guardados desde que el tomador lo marco
    // como pagado — no se vuelven a pedir ni se sobreescriben aqui.
    const payload = order.prepaid
      ? { status: "entregado", delivered_by: profile.id }
      : {
          status: "entregado",
          delivered_by: profile.id,
          payment_method: confirmedMethod,
          cash_amount: confirmedMethod === "mixto" ? mixedCashNum() : null,
          transfer_amount: confirmedMethod === "mixto" ? mixedTransferNum() : null,
        };
    const { error } = await supabase
      .from("orders")
      .update(payload)
      .eq("id", order.id);
    if (error) {
      alert("Error al marcar como entregado");
      setSaving(false);
      return;
    }
    setSaving(false);
    onUpdate();
  }

  async function devolver() {
    setReturning(true);
    await onReturnToQueue(order);
    setReturning(false);
  }

  return (
    <div style={s.ticket}>
      <div style={s.routeControls}>
        <span style={s.routeBadge}>#{position} en tu ruta</span>
        <div style={s.routeBtns}>
          <button
            style={s.routeArrowBtn}
            disabled={!canMoveUp}
            onClick={() => onMoveUp(order)}
            aria-label="Subir"
          >
            ↑
          </button>
          <button
            style={s.routeArrowBtn}
            disabled={!canMoveDown}
            onClick={() => onMoveDown(order)}
            aria-label="Bajar"
          >
            ↓
          </button>
          <button
            style={{ ...s.returnBtn, opacity: returning ? 0.6 : 1 }}
            disabled={returning}
            onClick={devolver}
          >
            ↩ Devolver
          </button>
        </div>
      </div>

      <div style={s.ticketTop}>
        <span style={s.ticketId}>
          Pedido #{order.id.slice(-4).toUpperCase()}
        </span>
        <span style={s.ticketTime}>{timeAgo(order.created_at)}</span>
      </div>

      {order.address && (
        <div style={s.addressBox}>
          <span style={s.addressTxt}>{order.address}</span>
          <button style={s.copyBtn} onClick={copyAddress}>
            {copied ? "Copiado ✓" : <><CopyIcon /> Copiar</>}
          </button>
        </div>
      )}

      {(order.customer_name || order.customer_phone) && (
        <div style={s.customerRow}>
          {order.customer_name && (
            <span style={s.customerName}>{order.customer_name}</span>
          )}
          {order.customer_phone && (
            <a style={s.phoneLink} href={`tel:${order.customer_phone}`}>
              <PhoneIcon /> {order.customer_phone}
            </a>
          )}
        </div>
      )}

      {order.prepaid ? (
        <div style={s.paidBanner}>
          <span style={s.paidBannerIcon}>✓</span>
          <div>
            <p style={s.paidBannerTitle}>YA ESTÁ PAGADO</p>
            <p style={s.paidBannerSub}>
              {order.payment_method === "mixto"
                ? `Mixto — efectivo ${formatPrice(order.cash_amount)} / transferencia ${formatPrice(order.transfer_amount)}`
                : order.payment_method === "transferencia"
                  ? "Pagado por transferencia"
                  : "Pagado en efectivo"}
            </p>
          </div>
        </div>
      ) : (
        <>
          <p style={s.paymentLabel}>
            ¿Cómo pagó el cliente?
            {order.payment_method && (
              <span style={s.paymentHint}>
                {" "}
                (se registró como{" "}
                {order.payment_method === "efectivo" ? "efectivo" : "transferencia"})
              </span>
            )}
          </p>
          <div style={s.paymentRow}>
            <button
              style={{
                ...s.paymentBtn,
                backgroundColor: confirmedMethod === "efectivo" ? c.warnSoft : c.surface,
                borderColor: confirmedMethod === "efectivo" ? c.warn : c.border,
                color: confirmedMethod === "efectivo" ? c.warn : c.inkSoft,
              }}
              onClick={() => setConfirmedMethod("efectivo")}
            >
              <CashIcon /> Efectivo
            </button>
            <button
              style={{
                ...s.paymentBtn,
                backgroundColor:
                  confirmedMethod === "transferencia" ? c.successSoft : c.surface,
                borderColor: confirmedMethod === "transferencia" ? c.success : c.border,
                color: confirmedMethod === "transferencia" ? c.success : c.inkSoft,
              }}
              onClick={() => setConfirmedMethod("transferencia")}
            >
              ⇄ Transferencia
            </button>
            <button
              style={{
                ...s.paymentBtn,
                backgroundColor: confirmedMethod === "mixto" ? c.indigoSoft : c.surface,
                borderColor: confirmedMethod === "mixto" ? c.indigo : c.border,
                color: confirmedMethod === "mixto" ? c.indigo : c.inkSoft,
              }}
              onClick={() => setConfirmedMethod("mixto")}
            >
              ⇄ Mixto
            </button>
          </div>

          {confirmedMethod === "mixto" && (
            <div style={s.mixedBox}>
              <input
                style={s.mixedInput}
                type="number"
                placeholder="Monto en efectivo: $0"
                value={mixedCash}
                onChange={(e) => setMixedCash(e.target.value)}
              />
              {mixedCashNum() > order.total ? (
                <p style={s.mixedWarn}>El efectivo no puede ser mayor al total</p>
              ) : (
                <p style={s.mixedHint}>
                  Transferencia: {formatPrice(mixedTransferNum())}
                </p>
              )}
            </div>
          )}
        </>
      )}

      <div style={s.ticketItems}>
        {order.items.map((item) => (
          <div key={item.id} style={s.ticketItem}>
            <div style={s.qtyBadge}>{item.quantity}x</div>
            <p style={s.itemName}>{item.productName}</p>
          </div>
        ))}
      </div>

      {order.note && (
        <div style={s.noteBox}>
          <span style={s.noteLabel}>Nota: </span>
          {order.note}
        </div>
      )}

      <div style={s.totalRow}>
        <span>Total</span>
        <span>{formatPrice(order.total)}</span>
      </div>

      <button
        style={{
          ...s.ticketBtn,
          opacity: saving || mixtoInvalido ? 0.6 : 1,
        }}
        disabled={saving || mixtoInvalido}
        onClick={marcarEntregado}
      >
        {saving ? "..." : "Confirmar entrega"}
      </button>
    </div>
  );
}

export default function DomiciliarioHome() {
  const { signOut, profile } = useAuth();
  const [queue, setQueue] = useState([]);
  const [myRoute, setMyRoute] = useState([]);
  const [loading, setLoading] = useState(true);
  const [takingId, setTakingId] = useState(null);

  useEffect(() => {
    loadOrders();

    const channel = supabase
      .channel("domiciliario-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => loadOrders(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "order_items" },
        () => loadOrders(),
      )
      .subscribe((status) => {
        console.log("[realtime domiciliario-realtime]", status);
      });

    // Red de seguridad: si el canal falla en silencio, esto refresca igual
    // cada 15s para que un pedido que paso a "listo" no se quede esperando
    // a que alguien recargue la pagina a mano.
    const poll = setInterval(loadOrders, 15000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
    };
    // eslint-disable-next-line
  }, []);

  async function loadOrders() {
    const fields = `
      id, address, customer_name, customer_phone, payment_method, prepaid, cash_amount, transfer_amount, note, total, created_at, route_position,
      order_items(id, quantity, products(name))
    `;
    const [{ data: queueData }, { data: routeData }] = await Promise.all([
      supabase
        .from("orders")
        .select(fields)
        .eq("type", "domicilio")
        .eq("status", "listo")
        .order("created_at", { ascending: true }),
      supabase
        .from("orders")
        .select(fields)
        .eq("type", "domicilio")
        .eq("status", "en_reparto")
        .eq("delivered_by", profile.id)
        .order("route_position", { ascending: true }),
    ]);

    setQueue(mapOrders(queueData));
    setMyRoute(mapOrders(routeData));
    setLoading(false);
  }

  // Update condicional: solo gana el primero que toque "Tomar pedido" — si
  // otro domiciliario ya lo tomo, el .eq("status","listo") no matchea nada
  // y data vuelve vacio.
  async function tomarPedido(order) {
    setTakingId(order.id);
    const nextPos =
      myRoute.length > 0
        ? Math.max(...myRoute.map((o) => o.route_position ?? 0)) + 1
        : 1;
    const { data, error } = await supabase
      .from("orders")
      .update({
        status: "en_reparto",
        delivered_by: profile.id,
        route_position: nextPos,
      })
      .eq("id", order.id)
      .eq("status", "listo")
      .select("id");
    setTakingId(null);
    if (error) {
      alert("Error al tomar el pedido");
      return;
    }
    if (!data || data.length === 0) {
      alert("Ya lo tomó otro domiciliario");
    }
    await loadOrders();
  }

  async function devolverACola(order) {
    const { error } = await supabase
      .from("orders")
      .update({ status: "listo", delivered_by: null, route_position: null })
      .eq("id", order.id);
    if (error) {
      alert("Error al devolver el pedido a la cola");
      return;
    }
    await loadOrders();
  }

  async function moverEnRuta(order, direction) {
    const idx = myRoute.findIndex((o) => o.id === order.id);
    const neighborIdx = direction === "up" ? idx - 1 : idx + 1;
    if (idx === -1 || neighborIdx < 0 || neighborIdx >= myRoute.length) return;
    const neighbor = myRoute[neighborIdx];
    const myPos = order.route_position;
    const neighborPos = neighbor.route_position;
    await Promise.all([
      supabase.from("orders").update({ route_position: neighborPos }).eq("id", order.id),
      supabase.from("orders").update({ route_position: myPos }).eq("id", neighbor.id),
    ]);
    await loadOrders();
  }

  const today = new Date().toLocaleString("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  if (loading)
    return (
      <div style={s.loadWrap}>
        <p style={s.loadTxt}>Cargando pedidos...</p>
      </div>
    );

  return (
    <div style={s.page}>
      <div style={s.topbar}>
        <div>
          <p style={s.title}>Pedidos para entregar</p>
          <p style={s.sub}>{today}</p>
        </div>
        <div style={s.topRight}>
          <div style={s.statPill}>{myRoute.length} en mi ruta</div>
          <button style={s.logoutBtn} onClick={signOut}>
            Salir
          </button>
        </div>
      </div>

      <div style={s.ticketList}>
        <p style={s.sectionHeader}>Cola de domicilios ({queue.length})</p>
        {queue.length === 0 ? (
          <div style={s.emptySlot}>
            <p style={s.emptyTxt}>No hay domicilios esperando en la cola</p>
          </div>
        ) : (
          queue.map((order) => (
            <QueueCard
              key={order.id}
              order={order}
              onTake={tomarPedido}
              taking={takingId === order.id}
            />
          ))
        )}

        <p style={{ ...s.sectionHeader, marginTop: 8 }}>
          Mi ruta ({myRoute.length})
        </p>
        {myRoute.length === 0 ? (
          <div style={s.emptySlot}>
            <p style={s.emptyTxt}>Todavía no has tomado ningún pedido</p>
          </div>
        ) : (
          myRoute.map((order, i) => (
            <DeliveryCard
              key={order.id}
              order={order}
              position={i + 1}
              canMoveUp={i > 0}
              canMoveDown={i < myRoute.length - 1}
              onMoveUp={(o) => moverEnRuta(o, "up")}
              onMoveDown={(o) => moverEnRuta(o, "down")}
              onReturnToQueue={devolverACola}
              onUpdate={loadOrders}
            />
          ))
        )}
      </div>
    </div>
  );
}

const s = {
  page: {
    minHeight: "100vh",
    backgroundColor: c.bg,
    fontFamily: theme.font,
  },
  loadWrap: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100vh",
  },
  loadTxt: { fontSize: 15, color: c.inkSoft },
  topbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "14px 18px",
    backgroundColor: c.surface,
    borderBottom: `1px solid ${c.border}`,
  },
  title: { fontSize: 18, fontWeight: 700, color: c.ink, margin: "0 0 2px" },
  sub: {
    fontSize: 13,
    color: c.inkSoft,
    margin: 0,
    textTransform: "capitalize",
  },
  topRight: { display: "flex", alignItems: "center", gap: 10 },
  statPill: {
    fontSize: 13,
    fontWeight: 700,
    padding: "6px 13px",
    borderRadius: 20,
    backgroundColor: c.successSoft,
    color: c.success,
  },
  logoutBtn: {
    fontSize: 13,
    color: c.inkSoft,
    background: "none",
    border: `1px solid ${c.border}`,
    borderRadius: 8,
    padding: "7px 13px",
    cursor: "pointer",
    fontFamily: theme.font,
  },
  ticketList: {
    padding: 14,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: 700,
    color: c.inkSoft,
    textTransform: "uppercase",
    letterSpacing: "0.03em",
    margin: "4px 0 0",
  },
  routeControls: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  routeBadge: {
    fontSize: 13,
    fontWeight: 700,
    color: c.indigo,
    backgroundColor: c.indigoSoft,
    borderRadius: 20,
    padding: "4px 10px",
  },
  routeBtns: { display: "flex", alignItems: "center", gap: 6 },
  routeArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    border: `1px solid ${c.border}`,
    background: c.surface,
    color: c.ink,
    fontSize: 15,
    fontWeight: 700,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  returnBtn: {
    fontSize: 12,
    fontWeight: 700,
    color: c.danger,
    backgroundColor: c.dangerSoft,
    border: `1px solid ${c.dangerBorder}`,
    borderRadius: 20,
    padding: "7px 10px",
    cursor: "pointer",
    fontFamily: theme.font,
    whiteSpace: "nowrap",
  },
  ticket: {
    backgroundColor: c.surface,
    borderRadius: 14,
    border: `1px solid ${c.border}`,
    padding: "14px 16px",
    boxShadow: theme.shadow,
  },
  ticketTop: { display: "flex", alignItems: "center", gap: 8, marginBottom: 10 },
  ticketId: { fontSize: 15, fontWeight: 700, color: c.ink },
  ticketTime: { fontSize: 13, color: c.inkFaint, marginLeft: "auto" },
  addressBox: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: c.infoSoft,
    borderRadius: 9,
    padding: "10px 12px",
    marginBottom: 10,
  },
  addressTxt: { fontSize: 15, fontWeight: 600, color: c.info },
  copyBtn: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    fontSize: 13,
    fontWeight: 700,
    color: c.info,
    backgroundColor: c.surface,
    border: `1px solid ${c.infoBorder}`,
    borderRadius: 20,
    padding: "7px 13px",
    cursor: "pointer",
    whiteSpace: "nowrap",
    flexShrink: 0,
    fontFamily: theme.font,
  },
  customerRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  customerName: { fontSize: 15, fontWeight: 600, color: c.ink },
  phoneLink: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 15,
    fontWeight: 600,
    color: c.accent,
    textDecoration: "none",
  },
  paidBanner: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    backgroundColor: c.success,
    borderRadius: 10,
    padding: "12px 14px",
    marginBottom: 10,
  },
  paidBannerIcon: {
    fontSize: 24,
    fontWeight: 700,
    color: "#FFFFFF",
    backgroundColor: "rgba(255,255,255,0.25)",
    borderRadius: "50%",
    width: 34,
    height: 34,
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  paidBannerTitle: {
    fontSize: 17,
    fontWeight: 800,
    color: "#FFFFFF",
    margin: "0 0 2px",
    letterSpacing: 0.3,
  },
  paidBannerSub: { fontSize: 13, fontWeight: 600, color: "#FFFFFF", margin: 0 },
  paymentLabel: {
    fontSize: 13,
    fontWeight: 600,
    color: c.inkSoft,
    margin: "0 0 7px",
  },
  paymentHint: { fontWeight: 400, fontStyle: "italic", color: c.inkFaint },
  paymentRow: { display: "flex", gap: 8, marginBottom: 10 },
  paymentBtn: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    fontSize: 14,
    fontWeight: 700,
    padding: "11px 8px",
    borderRadius: 10,
    border: "1.5px solid",
    cursor: "pointer",
    fontFamily: theme.font,
    minHeight: 44,
  },
  mixedBox: { marginBottom: 10 },
  mixedInput: {
    width: "100%",
    border: `1px solid ${c.indigoSoft}`,
    borderRadius: 10,
    padding: "11px 13px",
    fontSize: 15,
    color: c.ink,
    fontFamily: theme.font,
    outline: "none",
    backgroundColor: c.surface,
    boxSizing: "border-box",
    marginBottom: 6,
  },
  mixedHint: { fontSize: 13, color: c.inkSoft, margin: 0 },
  mixedWarn: { fontSize: 13, color: c.danger, margin: 0, fontWeight: 600 },
  ticketItems: {
    display: "flex",
    flexDirection: "column",
    gap: 7,
    marginBottom: 10,
  },
  ticketItem: { display: "flex", alignItems: "center", gap: 9 },
  qtyBadge: {
    backgroundColor: c.bgMuted,
    border: `1px solid ${c.border}`,
    borderRadius: 5,
    padding: "2px 7px",
    fontSize: 14,
    fontWeight: 700,
    color: c.ink,
    flexShrink: 0,
  },
  itemName: { fontSize: 15, fontWeight: 600, color: c.ink, margin: 0 },
  noteBox: {
    fontSize: 14,
    color: c.inkSoft,
    backgroundColor: c.bgMuted,
    borderRadius: 8,
    padding: "8px 12px",
    marginBottom: 10,
    fontStyle: "italic",
  },
  noteLabel: { fontWeight: 600, fontStyle: "normal" },
  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 17,
    fontWeight: 700,
    color: c.ink,
    padding: "4px 0 10px",
  },
  ticketBtn: {
    width: "100%",
    padding: "13px",
    border: "none",
    borderRadius: 10,
    fontSize: 15,
    fontWeight: 700,
    fontFamily: theme.font,
    backgroundColor: c.accent,
    color: "#FFFFFF",
    cursor: "pointer",
    minHeight: 48,
  },
  emptySlot: {
    border: `1.5px dashed ${c.border}`,
    borderRadius: 12,
    padding: 28,
    textAlign: "center",
  },
  emptyTxt: { fontSize: 15, color: c.inkFaint, margin: 0 },
};
