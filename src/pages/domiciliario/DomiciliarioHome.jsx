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

function DeliveryCard({ order, onUpdate }) {
  const { profile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  // El cliente a veces dice una cosa al tomar el pedido y paga otra al
  // momento de la entrega — este es el valor real con el que se cierra,
  // precargado con lo que se registro al crear el pedido pero editable.
  const [confirmedMethod, setConfirmedMethod] = useState(
    order.payment_method === "transferencia" ? "transferencia" : "efectivo",
  );
  const [mixedCash, setMixedCash] = useState("");
  const [receivedCash, setReceivedCash] = useState("");
  const [tip, setTip] = useState("");

  function mixedCashNum() {
    return parseInt(String(mixedCash).replace(/\D/g, ""), 10) || 0;
  }
  function mixedTransferNum() {
    return Math.max((order.total ?? 0) - mixedCashNum(), 0);
  }
  const mixtoInvalido =
    confirmedMethod === "mixto" && (mixedCash === "" || mixedCashNum() > order.total);

  function receivedCashNum() {
    return parseInt(String(receivedCash).replace(/\D/g, ""), 10) || 0;
  }
  function tipNum() {
    return parseInt(String(tip).replace(/\D/g, ""), 10) || 0;
  }
  // Lo que debe quedar en efectivo segun el metodo confirmado — base para
  // calcular la devuelta que debe dar el domiciliario.
  const owedCash =
    confirmedMethod === "efectivo"
      ? order.total
      : confirmedMethod === "mixto"
        ? mixedCashNum()
        : 0;
  const changeDue = receivedCashNum() - owedCash;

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
      ? { status: "entregado", delivered_by: profile.id, tip_amount: tipNum() }
      : {
          status: "entregado",
          delivered_by: profile.id,
          payment_method: confirmedMethod,
          cash_amount: confirmedMethod === "mixto" ? mixedCashNum() : null,
          transfer_amount: confirmedMethod === "mixto" ? mixedTransferNum() : null,
          tip_amount: tipNum(),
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

          {(confirmedMethod === "efectivo" || confirmedMethod === "mixto") && (
            <div style={s.changeBox}>
              <p style={s.changeLabel}>
                ¿Con cuánto billete pagó? (debe {formatPrice(owedCash)})
              </p>
              <input
                style={s.mixedInput}
                type="number"
                placeholder="Dinero recibido: $0"
                value={receivedCash}
                onChange={(e) => setReceivedCash(e.target.value)}
              />
              {receivedCash !== "" && (
                <p
                  style={{
                    ...s.changeResult,
                    color: changeDue < 0 ? c.danger : c.success,
                  }}
                >
                  {changeDue < 0
                    ? `Falta ${formatPrice(Math.abs(changeDue))}`
                    : `Devuelta: ${formatPrice(changeDue)}`}
                </p>
              )}
            </div>
          )}
        </>
      )}

      <div style={s.tipBox}>
        <p style={s.changeLabel}>Propina (opcional)</p>
        <input
          style={s.mixedInput}
          type="number"
          placeholder="Propina: $0"
          value={tip}
          onChange={(e) => setTip(e.target.value)}
        />
      </div>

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
  const { signOut } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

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
  }, []);

  async function loadOrders() {
    const { data } = await supabase
      .from("orders")
      .select(
        `
        id, address, customer_name, customer_phone, payment_method, prepaid, cash_amount, transfer_amount, note, total, created_at,
        order_items(id, quantity, products(name))
      `,
      )
      .eq("type", "domicilio")
      .eq("status", "listo")
      .order("created_at", { ascending: true });

    const mapped = (data ?? []).map((order) => ({
      ...order,
      items: (order.order_items ?? []).map((item) => ({
        id: item.id,
        quantity: item.quantity,
        productName: item.products?.name,
      })),
    }));

    setOrders(mapped);
    setLoading(false);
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
          <div style={s.statPill}>{orders.length} en cola</div>
          <button style={s.logoutBtn} onClick={signOut}>
            Salir
          </button>
        </div>
      </div>

      <div style={s.ticketList}>
        {orders.length === 0 && (
          <div style={s.emptySlot}>
            <p style={s.emptyTxt}>No hay pedidos listos para entregar</p>
          </div>
        )}
        {orders.map((order) => (
          <DeliveryCard key={order.id} order={order} onUpdate={loadOrders} />
        ))}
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
  changeBox: { marginBottom: 10 },
  changeLabel: {
    fontSize: 13,
    fontWeight: 600,
    color: c.inkSoft,
    margin: "0 0 7px",
  },
  changeResult: { fontSize: 15, fontWeight: 700, margin: 0 },
  tipBox: { marginBottom: 10 },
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
