// ARCHIVO: src/pages/tomador/Caja.jsx
//
// Apertura y cierre de caja — fase de prueba, no es obligatorio. Un tomador
// puede operar normalmente sin abrir caja; esta pantalla solo existe para
// quien quiera llevar el control de con cuanto se empieza el dia, cuanto se
// le da de base a cada domiciliario, y cuanto cierra en ventas y efectivo.
//
// Desde que puede haber varios domiciliarios al tiempo, cada uno tiene su
// propia base y su propia diferencia (tabla cash_session_domiciliarios),
// en vez de una sola base/diferencia global como antes. Las columnas viejas
// domiciliario_* de cash_sessions se dejan de usar para sesiones nuevas,
// pero no se borran — las sesiones cerradas antes de este cambio siguen
// mostrando su bloque unico de antes (ver mas abajo).

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../context/useAuth";
import { theme } from "../../theme";

const c = theme.color;

function BackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function todayBogota() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

function formatPrice(n) {
  return "$" + (n ?? 0).toLocaleString("es-CO");
}

function formatTime(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleTimeString("es-CO", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Caja() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const todayStr = todayBogota();

  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [domiciliarios, setDomiciliarios] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // apertura — una entrada por domiciliario: { included, base, note }
  const [openingCash, setOpeningCash] = useState("");
  const [openingNote, setOpeningNote] = useState("");
  const [aperturaEntries, setAperturaEntries] = useState({});

  // agregar domiciliario a una sesion ya abierta (ej: alguien que entra a
  // mitad de turno a ayudar)
  const [showAddDom, setShowAddDom] = useState(false);
  const [addDomId, setAddDomId] = useState("");
  const [addDomBase, setAddDomBase] = useState("");
  const [addDomNote, setAddDomNote] = useState("");
  const [addingDom, setAddingDom] = useState(false);

  // cierre
  const [showClosing, setShowClosing] = useState(false);
  const [loadingSales, setLoadingSales] = useState(false);
  const [sales, setSales] = useState(null);
  const [domReturned, setDomReturned] = useState({}); // { [domiciliario_id]: string }
  const [countedCash, setCountedCash] = useState("");
  const [closingNote, setClosingNote] = useState("");

  // gastos rapidos de caja chica
  const [gastosCaja, setGastosCaja] = useState([]);
  const [showGastoForm, setShowGastoForm] = useState(false);
  const [gastoAmount, setGastoAmount] = useState("");
  const [gastoDescription, setGastoDescription] = useState("");
  const [gastoSaving, setGastoSaving] = useState(false);
  const [gastoError, setGastoError] = useState("");
  const gastosCajaTotal = gastosCaja.reduce((a, g) => a + (g.amount ?? 0), 0);

  function num(v) {
    return parseInt(String(v).replace(/\D/g, ""), 10) || 0;
  }

  function entryFor(domId) {
    return aperturaEntries[domId] ?? { included: false, base: "", note: "" };
  }
  function updateEntry(domId, patch) {
    setAperturaEntries((prev) => ({ ...prev, [domId]: { ...entryFor(domId), ...patch } }));
  }

  async function loadDomiciliarios() {
    const { data } = await supabase
      .from("users")
      .select("id, name")
      .eq("role", "domiciliario")
      .order("name");
    setDomiciliarios(data ?? []);
  }

  async function loadSession() {
    setLoading(true);
    const { data } = await supabase
      .from("cash_sessions")
      .select(
        "*, opened_by_user:users!cash_sessions_opened_by_fkey(name), closed_by_user:users!cash_sessions_closed_by_fkey(name), cash_session_domiciliarios(*, users(name))",
      )
      .eq("date", todayStr)
      .maybeSingle();
    setSession(data ?? null);
    setLoading(false);
    if (data?.status === "abierta") loadGastosCaja();
  }

  // Gastos rapidos / compras de emergencia pagadas desde la caja. Se guardan
  // en la misma tabla "expenses" que usa Admin > Gastos (bajo la categoria
  // dedicada "Caja chica"), para que tambien aparezcan alla — esta pantalla
  // solo lee los de hoy.
  async function loadGastosCaja() {
    const { data } = await supabase
      .from("expenses")
      .select("id, amount, description, created_at")
      .eq("date", todayStr)
      .eq("category", "Caja chica")
      .order("created_at", { ascending: false });
    setGastosCaja(data ?? []);
  }

  async function registrarGasto() {
    setGastoError("");
    const amount = num(gastoAmount);
    if (amount <= 0) {
      setGastoError("El monto debe ser mayor a 0");
      return;
    }
    if (!gastoDescription.trim()) {
      setGastoError("Di en qué se gastó");
      return;
    }
    setGastoSaving(true);
    const { data: cat } = await supabase
      .from("expense_categories")
      .select("id")
      .eq("name", "Caja chica")
      .maybeSingle();
    const { data: item } = cat
      ? await supabase
          .from("expense_items")
          .select("id")
          .eq("category_id", cat.id)
          .eq("name", "Compra de emergencia")
          .maybeSingle()
      : { data: null };
    const { error: err } = await supabase.from("expenses").insert({
      date: todayStr,
      category: "Caja chica",
      description: gastoDescription.trim(),
      amount,
      expense_item_id: item?.id ?? null,
      created_by: profile.id,
    });
    setGastoSaving(false);
    if (err) {
      setGastoError("Error al guardar el gasto");
      return;
    }
    setGastoAmount("");
    setGastoDescription("");
    setShowGastoForm(false);
    await loadGastosCaja();
  }

  useEffect(() => {
    // eslint-disable-next-line
    loadSession();
    loadDomiciliarios();
  }, []);

  async function abrirCaja() {
    setError("");
    setSaving(true);
    const { data: inserted, error: err } = await supabase
      .from("cash_sessions")
      .insert({
        date: todayStr,
        status: "abierta",
        opened_by: profile.id,
        opening_cash: num(openingCash),
        opening_note: openingNote || null,
      })
      .select()
      .single();
    if (err) {
      setSaving(false);
      setError(
        err.code === "23505"
          ? "Ya se abrió caja hoy — recarga la página."
          : "Error al abrir caja",
      );
      return;
    }
    const included = Object.entries(aperturaEntries).filter(([, e]) => e.included);
    if (included.length > 0) {
      const rows = included.map(([domId, e]) => ({
        session_id: inserted.id,
        domiciliario_id: domId,
        base: num(e.base),
        note: e.note || null,
      }));
      await supabase.from("cash_session_domiciliarios").insert(rows);
    }
    setSaving(false);
    await loadSession();
  }

  function availableDomiciliariosToAdd() {
    const already = new Set(
      (session?.cash_session_domiciliarios ?? []).map((r) => r.domiciliario_id),
    );
    return domiciliarios.filter((d) => !already.has(d.id));
  }

  async function agregarDomiciliario() {
    if (!addDomId) return;
    setAddingDom(true);
    const { error: err } = await supabase.from("cash_session_domiciliarios").insert({
      session_id: session.id,
      domiciliario_id: addDomId,
      base: num(addDomBase),
      note: addDomNote || null,
    });
    setAddingDom(false);
    if (err) {
      alert("Error al agregar domiciliario");
      return;
    }
    setShowAddDom(false);
    setAddDomId("");
    setAddDomBase("");
    setAddDomNote("");
    await loadSession();
  }

  // Calcula las ventas cerradas de hoy (mismo criterio que Admin > Reportes):
  // efectivo + porcion en efectivo de pagos mixtos + lo mismo para pedidos
  // con cuenta dividida, que guardan su desglose en order_payments. Ademas
  // separa cuanto de ese efectivo vino especificamente de domicilios (en
  // total y por domiciliario), porque esa plata no pasa por la caja: cada
  // domiciliario la devuelve directamente.
  async function loadVentasHoy() {
    setLoadingSales(true);
    const { data: ordersData } = await supabase
      .from("orders")
      .select("id, total, payment_method, cash_amount, transfer_amount, type, delivered_by")
      .eq("status", "cerrado")
      .gte("closed_at", todayStr + "T00:00:00")
      .lte("closed_at", todayStr + "T23:59:59");

    const orders = ordersData ?? [];
    const splitIds = orders
      .filter((o) => o.payment_method === "dividido")
      .map((o) => o.id);
    let splitPayments = [];
    if (splitIds.length > 0) {
      const { data } = await supabase
        .from("order_payments")
        .select("*")
        .in("order_id", splitIds);
      splitPayments = data ?? [];
    }

    function cashOf(orderList, paymentList) {
      return (
        orderList.reduce((a, o) => {
          if (o.payment_method === "efectivo") return a + (o.total ?? 0);
          if (o.payment_method === "mixto") return a + (o.cash_amount ?? 0);
          return a;
        }, 0) +
        paymentList.reduce((a, p) => {
          if (p.payment_method === "efectivo") return a + p.amount;
          if (p.payment_method === "mixto") return a + (p.cash_amount ?? 0);
          return a;
        }, 0)
      );
    }

    const cash = cashOf(orders, splitPayments);
    const transfer =
      orders.reduce((a, o) => {
        if (o.payment_method === "transferencia") return a + (o.total ?? 0);
        if (o.payment_method === "mixto") return a + (o.transfer_amount ?? 0);
        return a;
      }, 0) +
      splitPayments.reduce((a, p) => {
        if (p.payment_method === "transferencia") return a + p.amount;
        if (p.payment_method === "mixto") return a + (p.transfer_amount ?? 0);
        return a;
      }, 0);
    const total = orders.reduce((a, o) => a + (o.total ?? 0), 0);

    const domicilioOrders = orders.filter((o) => o.type === "domicilio");
    const domicilioIds = new Set(domicilioOrders.map((o) => o.id));
    const domicilioPayments = splitPayments.filter((p) =>
      domicilioIds.has(p.order_id),
    );
    const domicilioCash = cashOf(domicilioOrders, domicilioPayments);

    // Por domiciliario — solo tiene sentido para los que estan en la sesion
    // de hoy (a los que no se les abrio una base no se les puede pedir que
    // "devuelvan" nada, aunque su plata si sigue descontada arriba).
    const perDom = {};
    for (const row of session?.cash_session_domiciliarios ?? []) {
      const domOrders = domicilioOrders.filter(
        (o) => o.delivered_by === row.domiciliario_id,
      );
      const domIds = new Set(domOrders.map((o) => o.id));
      const domPayments = domicilioPayments.filter((p) => domIds.has(p.order_id));
      perDom[row.domiciliario_id] = cashOf(domOrders, domPayments);
    }

    const result = { total, cash, transfer, count: orders.length, domicilioCash, perDom };
    setSales(result);
    setLoadingSales(false);
    // Sugerencia de cuanto deberia devolver cada domiciliario — editable,
    // por si en la practica devolvio algo distinto.
    setDomReturned((prev) => {
      const next = { ...prev };
      for (const row of session?.cash_session_domiciliarios ?? []) {
        if (next[row.domiciliario_id] === undefined || next[row.domiciliario_id] === "") {
          next[row.domiciliario_id] = String(
            (row.base ?? 0) + (perDom[row.domiciliario_id] ?? 0),
          );
        }
      }
      return next;
    });
    return result;
  }

  async function abrirCierre() {
    setShowClosing(true);
    if (!sales) await loadVentasHoy();
  }

  const sessionDomRows = session?.cash_session_domiciliarios ?? [];
  const totalBases = sessionDomRows.reduce((a, r) => a + (r.base ?? 0), 0);
  const totalReturned = sessionDomRows.reduce(
    (a, r) => a + (domReturned[r.domiciliario_id] !== undefined ? num(domReturned[r.domiciliario_id]) : 0),
    0,
  );

  // La base SI se resta — ese dinero salio fisicamente de la caja apenas se
  // le entrego a cada domiciliario. Se vuelve a sumar solo lo que de verdad
  // devuelven, que puede ser $0 si todavia no han vuelto, parcial si a
  // alguno le falto, o lo esperado si devolvieron todo.
  const expectedCash =
    session && sales
      ? (session.opening_cash ?? 0) -
        totalBases +
        (sales.cash - sales.domicilioCash) +
        totalReturned -
        gastosCajaTotal
      : 0;
  const difference = countedCash !== "" ? num(countedCash) - expectedCash : null;

  async function cerrarCaja() {
    setError("");
    setSaving(true);
    const ventas = sales ?? (await loadVentasHoy());
    const rows = session.cash_session_domiciliarios ?? [];
    const bases = rows.reduce((a, r) => a + (r.base ?? 0), 0);
    const returnedSum = rows.reduce(
      (a, r) => a + num(domReturned[r.domiciliario_id] ?? "0"),
      0,
    );
    const contado = num(countedCash);
    const esperado =
      (session.opening_cash ?? 0) -
      bases +
      (ventas.cash - ventas.domicilioCash) +
      returnedSum -
      gastosCajaTotal;

    await Promise.all(
      rows.map((r) => {
        const cashSales = ventas.perDom?.[r.domiciliario_id] ?? 0;
        const shouldReturn = (r.base ?? 0) + cashSales;
        const returned = num(domReturned[r.domiciliario_id] ?? "0");
        return supabase
          .from("cash_session_domiciliarios")
          .update({
            cash_sales: cashSales,
            should_return: shouldReturn,
            returned,
            difference: returned - shouldReturn,
          })
          .eq("id", r.id);
      }),
    );

    const { error: err } = await supabase
      .from("cash_sessions")
      .update({
        status: "cerrada",
        closed_by: profile.id,
        closed_at: new Date().toISOString(),
        counted_cash: contado,
        sales_total: ventas.total,
        sales_cash: ventas.cash,
        sales_transfer: ventas.transfer,
        orders_count: ventas.count,
        cash_expenses: gastosCajaTotal,
        expected_cash: esperado,
        cash_difference: contado - esperado,
        closing_note: closingNote || null,
      })
      .eq("id", session.id);
    setSaving(false);
    if (err) {
      setError("Error al cerrar caja");
      return;
    }
    await loadSession();
  }

  if (loading)
    return (
      <div style={s.loadWrap}>
        <p style={s.loadTxt}>Cargando caja...</p>
      </div>
    );

  // Sesiones cerradas antes de este cambio no tienen filas en
  // cash_session_domiciliarios — para esas se sigue mostrando el bloque
  // unico de siempre, para no perder ese historial.
  const isLegacySession =
    session?.status === "cerrada" &&
    sessionDomRows.length === 0 &&
    session.domiciliario_base != null;

  return (
    <div style={s.page}>
      <div style={s.topbar}>
        <button style={s.backBtn} onClick={() => navigate("/tomador")} aria-label="Volver">
          <BackIcon />
        </button>
        <div>
          <p style={s.title}>Caja</p>
          <p style={s.sub}>
            {new Date().toLocaleDateString("es-CO", {
              weekday: "long",
              day: "numeric",
              month: "short",
            })}
          </p>
        </div>
      </div>

      <div style={s.body}>
        <div style={s.trialNote}>
          Esto está en fase de prueba — es opcional. Puedes seguir tomando
          pedidos normalmente aunque no abras ni cierres caja.
        </div>

        {error && <p style={s.error}>{error}</p>}

        {/* ── SIN SESION HOY: formulario de apertura ── */}
        {!session && (
          <>
            <p style={s.sectionLabel}>Apertura de caja</p>

            <label style={s.label}>¿Con cuánto dinero se inicia hoy?</label>
            <input
              style={s.input}
              type="number"
              placeholder="$0"
              value={openingCash}
              onChange={(e) => setOpeningCash(e.target.value)}
            />

            <p style={{ ...s.sectionLabel, marginTop: 4 }}>Domiciliarios de hoy</p>
            {domiciliarios.length === 0 ? (
              <p style={s.hintTxt}>
                No hay usuarios con rol domiciliario registrados todavía.
              </p>
            ) : (
              domiciliarios.map((d) => {
                const entry = entryFor(d.id);
                return (
                  <div key={d.id} style={s.domEntryBox}>
                    <label style={s.domEntryHeader}>
                      <input
                        type="checkbox"
                        checked={entry.included}
                        onChange={(e) => updateEntry(d.id, { included: e.target.checked })}
                      />
                      <span style={s.domEntryName}>{d.name}</span>
                    </label>
                    {entry.included && (
                      <>
                        <input
                          style={s.input}
                          type="number"
                          placeholder="Base entregada — $0"
                          value={entry.base}
                          onChange={(e) => updateEntry(d.id, { base: e.target.value })}
                        />
                        <input
                          style={s.input}
                          placeholder="Nota (a quién, para qué...) — opcional"
                          value={entry.note}
                          onChange={(e) => updateEntry(d.id, { note: e.target.value })}
                        />
                      </>
                    )}
                  </div>
                );
              })
            )}

            <label style={s.label}>Nota de apertura (opcional)</label>
            <textarea
              style={s.textarea}
              rows={2}
              placeholder="Observaciones..."
              value={openingNote}
              onChange={(e) => setOpeningNote(e.target.value)}
            />

            <button
              style={{ ...s.btnPrimary, opacity: saving ? 0.7 : 1 }}
              disabled={saving}
              onClick={abrirCaja}
            >
              {saving ? "Abriendo..." : "Abrir caja"}
            </button>
          </>
        )}

        {/* ── SESION ABIERTA ── */}
        {session && session.status === "abierta" && (
          <>
            <div style={s.statusCard}>
              <div style={s.statusRow}>
                <span style={s.statusDot} />
                <span style={s.statusLabel}>Caja abierta</span>
              </div>
              <p style={s.statusSub}>
                {formatTime(session.opened_at)} · {session.opened_by_user?.name ?? "—"}
              </p>
              <div style={s.divider} />
              <div style={s.kvRow}>
                <span>Dinero inicial</span>
                <span style={s.kvVal}>{formatPrice(session.opening_cash)}</span>
              </div>
              {session.opening_note && (
                <p style={s.noteTxt}>{session.opening_note}</p>
              )}

              <div style={s.divider} />
              <p style={{ ...s.statusLabel, fontSize: 13, marginBottom: 6 }}>
                Domiciliarios
              </p>
              {sessionDomRows.length === 0 ? (
                <p style={s.hintTxt}>Nadie registrado todavía.</p>
              ) : (
                sessionDomRows.map((r) => (
                  <div key={r.id} style={s.kvRow}>
                    <span>{r.users?.name ?? "—"}</span>
                    <span style={s.kvVal}>{formatPrice(r.base)}</span>
                  </div>
                ))
              )}
            </div>

            {!showAddDom ? (
              availableDomiciliariosToAdd().length > 0 && (
                <button
                  style={{ ...s.gastoAddBtn, marginBottom: 16 }}
                  onClick={() => setShowAddDom(true)}
                >
                  + Agregar domiciliario
                </button>
              )
            ) : (
              <div style={{ ...s.gastoForm, marginBottom: 16 }}>
                <select
                  style={s.input}
                  value={addDomId}
                  onChange={(e) => setAddDomId(e.target.value)}
                >
                  <option value="">Selecciona un domiciliario...</option>
                  {availableDomiciliariosToAdd().map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <input
                  style={s.input}
                  type="number"
                  placeholder="Base entregada — $0"
                  value={addDomBase}
                  onChange={(e) => setAddDomBase(e.target.value)}
                />
                <input
                  style={s.input}
                  placeholder="Nota (opcional)"
                  value={addDomNote}
                  onChange={(e) => setAddDomNote(e.target.value)}
                />
                <button
                  style={{
                    ...s.btnPrimary,
                    opacity: addingDom || !addDomId ? 0.6 : 1,
                  }}
                  disabled={addingDom || !addDomId}
                  onClick={agregarDomiciliario}
                >
                  {addingDom ? "Agregando..." : "Agregar"}
                </button>
                <button
                  style={{ ...s.btnGhost, marginTop: 8 }}
                  onClick={() => setShowAddDom(false)}
                >
                  Cancelar
                </button>
              </div>
            )}

            {/* ── GASTOS RAPIDOS DE CAJA CHICA ── */}
            <div style={s.gastoHeader}>
              <p style={{ ...s.sectionLabel, marginBottom: 0 }}>
                Gastos de caja{gastosCaja.length > 0 && ` · ${formatPrice(gastosCajaTotal)}`}
              </p>
              <button
                style={s.gastoAddBtn}
                onClick={() => {
                  setGastoError("");
                  setShowGastoForm(!showGastoForm);
                }}
              >
                {showGastoForm ? "Cancelar" : "+ Registrar gasto"}
              </button>
            </div>

            {showGastoForm && (
              <div style={s.gastoForm}>
                {gastoError && <p style={s.error}>{gastoError}</p>}
                <input
                  style={s.input}
                  type="number"
                  placeholder="Monto — $0"
                  value={gastoAmount}
                  onChange={(e) => setGastoAmount(e.target.value)}
                />
                <input
                  style={s.input}
                  placeholder="¿En qué se gastó? (ej: hielo, bolsas...)"
                  value={gastoDescription}
                  onChange={(e) => setGastoDescription(e.target.value)}
                />
                <button
                  style={{ ...s.btnPrimary, opacity: gastoSaving ? 0.7 : 1 }}
                  disabled={gastoSaving}
                  onClick={registrarGasto}
                >
                  {gastoSaving ? "Guardando..." : "Guardar gasto"}
                </button>
              </div>
            )}

            {gastosCaja.length > 0 && (
              <div style={{ ...s.salesCard, marginBottom: 16 }}>
                {gastosCaja.map((g) => (
                  <div key={g.id} style={s.kvRow}>
                    <span>
                      {formatTime(g.created_at)} · {g.description}
                    </span>
                    <span style={s.kvVal}>{formatPrice(g.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            {!showClosing ? (
              <button style={s.btnPrimary} onClick={abrirCierre}>
                Cerrar caja
              </button>
            ) : (
              <>
                <p style={{ ...s.sectionLabel, marginTop: 16 }}>
                  Cierre de caja
                </p>

                {loadingSales ? (
                  <p style={s.loadTxt}>Calculando ventas de hoy...</p>
                ) : (
                  sales && (
                    <>
                      <div style={s.salesCard}>
                        <div style={s.kvRow}>
                          <span>Pedidos cerrados</span>
                          <span style={s.kvVal}>{sales.count}</span>
                        </div>
                        <div style={s.kvRow}>
                          <span>Ventas totales</span>
                          <span style={s.kvVal}>{formatPrice(sales.total)}</span>
                        </div>
                        <div style={s.kvRow}>
                          <span>— en efectivo</span>
                          <span style={s.kvVal}>{formatPrice(sales.cash)}</span>
                        </div>
                        <div style={s.kvRow}>
                          <span>— en transferencia</span>
                          <span style={s.kvVal}>{formatPrice(sales.transfer)}</span>
                        </div>
                      </div>

                      {sessionDomRows.map((r) => {
                        const cashSales = sales.perDom?.[r.domiciliario_id] ?? 0;
                        const shouldReturn = (r.base ?? 0) + cashSales;
                        const returnedVal = domReturned[r.domiciliario_id] ?? "";
                        const diff =
                          returnedVal !== "" ? num(returnedVal) - shouldReturn : null;
                        return (
                          <div key={r.id}>
                            <p style={{ ...s.sectionLabel, marginTop: 14 }}>
                              Cuentas de {r.users?.name ?? "domiciliario"}
                            </p>
                            <div style={s.salesCard}>
                              <div style={s.kvRow}>
                                <span>Base entregada</span>
                                <span style={s.kvVal}>{formatPrice(r.base)}</span>
                              </div>
                              <div style={s.kvRow}>
                                <span>+ cobrado en efectivo en domicilios</span>
                                <span style={s.kvVal}>{formatPrice(cashSales)}</span>
                              </div>
                              <div style={{ ...s.kvRow, fontWeight: 700 }}>
                                <span>Debe devolver</span>
                                <span style={s.kvVal}>{formatPrice(shouldReturn)}</span>
                              </div>
                            </div>

                            <label style={s.label}>¿Cuánto devolvió?</label>
                            <p style={s.hintTxt}>
                              Viene sugerido con lo que debería ser — ajústalo a lo
                              que de verdad entregó. Si todavía no ha vuelto, pon $0.
                            </p>
                            <input
                              style={s.input}
                              type="number"
                              placeholder="$0"
                              value={returnedVal}
                              onChange={(e) =>
                                setDomReturned((prev) => ({
                                  ...prev,
                                  [r.domiciliario_id]: e.target.value,
                                }))
                              }
                            />

                            {returnedVal !== "" && diff !== 0 && (
                              <div
                                style={{
                                  ...s.diffBox,
                                  backgroundColor: diff > 0 ? c.infoSoft : c.dangerSoft,
                                }}
                              >
                                <span
                                  style={{
                                    color: diff > 0 ? c.info : c.danger,
                                    fontWeight: 700,
                                  }}
                                >
                                  {diff > 0
                                    ? `Devolvió ${formatPrice(diff)} de más`
                                    : `Le faltan ${formatPrice(Math.abs(diff))} por devolver`}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      <p style={{ ...s.sectionLabel, marginTop: 14 }}>
                        Caja general
                      </p>
                      <p style={s.hintTxt}>
                        Esto es cuánta plata física debería haber en el
                        cajón — no es lo mismo que las ventas totales.
                        Incluye el dinero con el que empezaste el día y NO
                        incluye las transferencias (esa plata nunca pasa por
                        la caja).
                      </p>
                      <div style={s.salesCard}>
                        <div style={s.kvRow}>
                          <span>Dinero inicial</span>
                          <span style={s.kvVal}>
                            {formatPrice(session.opening_cash)}
                          </span>
                        </div>
                        <div style={s.kvRow}>
                          <span>− bases entregadas a domiciliarios</span>
                          <span style={{ ...s.kvVal, color: c.danger }}>
                            −{formatPrice(totalBases)}
                          </span>
                        </div>
                        <div style={s.kvRow}>
                          <span>+ ventas en efectivo (sin domicilios)</span>
                          <span style={s.kvVal}>
                            {formatPrice(sales.cash - sales.domicilioCash)}
                          </span>
                        </div>
                        <div style={s.kvRow}>
                          <span>+ devuelto por domiciliarios</span>
                          <span style={s.kvVal}>{formatPrice(totalReturned)}</span>
                        </div>
                        {gastosCajaTotal > 0 && (
                          <div style={s.kvRow}>
                            <span>− gastos de caja</span>
                            <span style={{ ...s.kvVal, color: c.danger }}>
                              −{formatPrice(gastosCajaTotal)}
                            </span>
                          </div>
                        )}
                        <div style={{ ...s.kvRow, fontWeight: 700 }}>
                          <span>Esperado en caja</span>
                          <span style={s.kvVal}>{formatPrice(expectedCash)}</span>
                        </div>
                        <div style={s.divider} />
                        <div style={s.kvRow}>
                          <span style={{ fontStyle: "italic" }}>
                            Ventas en transferencia (no entra en este conteo)
                          </span>
                          <span style={{ ...s.kvVal, color: c.inkFaint }}>
                            {formatPrice(sales.transfer)}
                          </span>
                        </div>
                      </div>
                    </>
                  )
                )}

                <label style={s.label}>Dinero contado en caja</label>
                <input
                  style={s.input}
                  type="number"
                  placeholder="$0"
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                />

                {countedCash !== "" && (
                  <div
                    style={{
                      ...s.diffBox,
                      backgroundColor:
                        difference === 0
                          ? c.successSoft
                          : difference > 0
                            ? c.infoSoft
                            : c.dangerSoft,
                    }}
                  >
                    <span
                      style={{
                        color:
                          difference === 0
                            ? c.success
                            : difference > 0
                              ? c.info
                              : c.danger,
                        fontWeight: 700,
                      }}
                    >
                      {difference === 0
                        ? "Cuadra exacto"
                        : difference > 0
                          ? `Sobran ${formatPrice(difference)}`
                          : `Faltan ${formatPrice(Math.abs(difference))}`}
                    </span>
                  </div>
                )}

                <label style={s.label}>Nota de cierre (opcional)</label>
                <textarea
                  style={s.textarea}
                  rows={2}
                  placeholder="Observaciones..."
                  value={closingNote}
                  onChange={(e) => setClosingNote(e.target.value)}
                />

                <button
                  style={{
                    ...s.btnPrimary,
                    opacity: saving || countedCash === "" ? 0.6 : 1,
                  }}
                  disabled={saving || countedCash === ""}
                  onClick={cerrarCaja}
                >
                  {saving ? "Cerrando..." : "Cerrar caja"}
                </button>
              </>
            )}
          </>
        )}

        {/* ── SESION CERRADA HOY ── */}
        {session && session.status === "cerrada" && (
          <div style={s.statusCard}>
            <div style={s.statusRow}>
              <span style={{ ...s.statusDot, backgroundColor: c.inkFaint }} />
              <span style={s.statusLabel}>Caja cerrada</span>
            </div>
            <p style={s.statusSub}>
              Abierta {formatTime(session.opened_at)} por{" "}
              {session.opened_by_user?.name ?? "—"} · Cerrada{" "}
              {formatTime(session.closed_at)} por{" "}
              {session.closed_by_user?.name ?? "—"}
            </p>
            <div style={s.divider} />
            <div style={s.kvRow}>
              <span>Dinero inicial</span>
              <span style={s.kvVal}>{formatPrice(session.opening_cash)}</span>
            </div>
            <div style={s.kvRow}>
              <span>Ventas totales</span>
              <span style={s.kvVal}>{formatPrice(session.sales_total)}</span>
            </div>
            <div style={s.kvRow}>
              <span>— en efectivo</span>
              <span style={s.kvVal}>{formatPrice(session.sales_cash)}</span>
            </div>
            <div style={s.kvRow}>
              <span>— en transferencia</span>
              <span style={s.kvVal}>{formatPrice(session.sales_transfer)}</span>
            </div>

            <div style={s.divider} />
            {isLegacySession ? (
              <>
                <p style={{ ...s.statusLabel, fontSize: 13 }}>Domiciliario</p>
                <div style={s.kvRow}>
                  <span>Base</span>
                  <span style={s.kvVal}>{formatPrice(session.domiciliario_base)}</span>
                </div>
                <div style={s.kvRow}>
                  <span>Debía devolver</span>
                  <span style={s.kvVal}>
                    {formatPrice(session.domiciliario_should_return)}
                  </span>
                </div>
                <div style={s.kvRow}>
                  <span>Devolvió</span>
                  <span style={s.kvVal}>
                    {formatPrice(session.domiciliario_returned)}
                  </span>
                </div>
                {session.domiciliario_difference !== 0 && (
                  <p
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: session.domiciliario_difference > 0 ? c.info : c.danger,
                      margin: "4px 0 0",
                    }}
                  >
                    {session.domiciliario_difference > 0
                      ? `Devolvió ${formatPrice(session.domiciliario_difference)} de más`
                      : `Le faltó ${formatPrice(Math.abs(session.domiciliario_difference))} por devolver`}
                  </p>
                )}
                {session.domiciliario_note && (
                  <p style={s.noteTxt}>{session.domiciliario_note}</p>
                )}
              </>
            ) : (
              <>
                <p style={{ ...s.statusLabel, fontSize: 13, marginBottom: 6 }}>
                  Domiciliarios
                </p>
                {sessionDomRows.length === 0 ? (
                  <p style={s.hintTxt}>Nadie registrado ese día.</p>
                ) : (
                  sessionDomRows.map((r) => (
                    <div key={r.id} style={{ marginBottom: 10 }}>
                      <div style={s.kvRow}>
                        <span style={{ fontWeight: 600, color: c.ink }}>
                          {r.users?.name ?? "—"}
                        </span>
                        <span />
                      </div>
                      <div style={s.kvRow}>
                        <span>Base</span>
                        <span style={s.kvVal}>{formatPrice(r.base)}</span>
                      </div>
                      <div style={s.kvRow}>
                        <span>Debía devolver</span>
                        <span style={s.kvVal}>{formatPrice(r.should_return)}</span>
                      </div>
                      <div style={s.kvRow}>
                        <span>Devolvió</span>
                        <span style={s.kvVal}>{formatPrice(r.returned)}</span>
                      </div>
                      {r.difference !== 0 && (
                        <p
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: r.difference > 0 ? c.info : c.danger,
                            margin: "4px 0 0",
                          }}
                        >
                          {r.difference > 0
                            ? `Devolvió ${formatPrice(r.difference)} de más`
                            : `Le faltó ${formatPrice(Math.abs(r.difference))} por devolver`}
                        </p>
                      )}
                      {r.note && <p style={s.noteTxt}>{r.note}</p>}
                    </div>
                  ))
                )}
              </>
            )}

            <div style={s.divider} />
            <p style={s.hintTxt}>
              "Esperado en caja" es cuánta plata física debería haber en el
              cajón — no son las ventas totales del día (incluye el dinero
              inicial y excluye las transferencias).
            </p>
            {session.cash_expenses > 0 && (
              <div style={s.kvRow}>
                <span>Gastos de caja</span>
                <span style={{ ...s.kvVal, color: c.danger }}>
                  −{formatPrice(session.cash_expenses)}
                </span>
              </div>
            )}
            <div style={s.kvRow}>
              <span>Esperado en caja</span>
              <span style={s.kvVal}>{formatPrice(session.expected_cash)}</span>
            </div>
            <div style={s.kvRow}>
              <span>Contado en caja</span>
              <span style={s.kvVal}>{formatPrice(session.counted_cash)}</span>
            </div>
            <div
              style={{
                ...s.diffBox,
                marginTop: 8,
                backgroundColor:
                  session.cash_difference === 0
                    ? c.successSoft
                    : session.cash_difference > 0
                      ? c.infoSoft
                      : c.dangerSoft,
              }}
            >
              <span
                style={{
                  color:
                    session.cash_difference === 0
                      ? c.success
                      : session.cash_difference > 0
                        ? c.info
                        : c.danger,
                  fontWeight: 700,
                }}
              >
                {session.cash_difference === 0
                  ? "Cuadró exacto"
                  : session.cash_difference > 0
                    ? `Sobraron ${formatPrice(session.cash_difference)}`
                    : `Faltaron ${formatPrice(Math.abs(session.cash_difference))}`}
              </span>
            </div>
            <div style={s.kvRow}>
              <span style={{ fontStyle: "italic" }}>
                Ventas en transferencia (no entra en este conteo)
              </span>
              <span style={{ ...s.kvVal, color: c.inkFaint }}>
                {formatPrice(session.sales_transfer)}
              </span>
            </div>
            {session.opening_note && <p style={s.noteTxt}>{session.opening_note}</p>}
            {session.closing_note && <p style={s.noteTxt}>{session.closing_note}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

const s = {
  page: { minHeight: "100vh", backgroundColor: c.bg, fontFamily: theme.font },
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
    gap: 12,
    padding: "14px 18px",
    backgroundColor: c.surface,
    borderBottom: `1px solid ${c.border}`,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    border: `1px solid ${c.border}`,
    background: c.surface,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    color: c.ink,
    flexShrink: 0,
    padding: 0,
  },
  title: { fontSize: 17, fontWeight: 700, color: c.ink, margin: "0 0 2px" },
  sub: { fontSize: 13, color: c.inkSoft, margin: 0, textTransform: "capitalize" },
  body: { padding: 18, maxWidth: 520 },
  trialNote: {
    fontSize: 13,
    color: c.warn,
    backgroundColor: c.warnSoft,
    borderRadius: 10,
    padding: "10px 13px",
    marginBottom: 18,
  },
  error: {
    fontSize: 13,
    color: c.danger,
    backgroundColor: c.dangerSoft,
    borderRadius: 8,
    padding: "9px 12px",
    marginBottom: 12,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: 700,
    color: c.inkSoft,
    textTransform: "uppercase",
    letterSpacing: "0.03em",
    marginBottom: 10,
  },
  domEntryBox: {
    backgroundColor: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: 10,
    padding: "10px 12px",
    marginBottom: 10,
  },
  domEntryHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    cursor: "pointer",
  },
  domEntryName: { fontSize: 15, fontWeight: 600, color: c.ink },
  gastoHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  gastoAddBtn: {
    fontSize: 12,
    fontWeight: 700,
    color: c.accent,
    backgroundColor: c.accentSoft,
    border: `1px solid ${c.accentBorder}`,
    borderRadius: 20,
    padding: "6px 12px",
    cursor: "pointer",
    fontFamily: theme.font,
  },
  gastoForm: {
    backgroundColor: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: 12,
    padding: "14px 14px 2px",
    marginBottom: 14,
  },
  label: {
    display: "block",
    fontSize: 13,
    fontWeight: 600,
    color: c.inkSoft,
    marginBottom: 6,
  },
  hintTxt: {
    fontSize: 12,
    color: c.inkFaint,
    margin: "-2px 0 6px",
  },
  input: {
    width: "100%",
    border: `1px solid ${c.border}`,
    borderRadius: 10,
    padding: "12px 14px",
    fontSize: 15,
    color: c.ink,
    fontFamily: theme.font,
    outline: "none",
    backgroundColor: c.surface,
    marginBottom: 14,
    boxSizing: "border-box",
  },
  textarea: {
    width: "100%",
    border: `1px solid ${c.border}`,
    borderRadius: 10,
    padding: "11px 13px",
    fontSize: 14,
    color: c.ink,
    fontFamily: theme.font,
    backgroundColor: c.bgMuted,
    resize: "none",
    marginBottom: 14,
    boxSizing: "border-box",
  },
  btnPrimary: {
    width: "100%",
    padding: 14,
    backgroundColor: c.accent,
    color: "#FFFFFF",
    border: "none",
    borderRadius: 10,
    fontSize: 15,
    fontWeight: 700,
    fontFamily: theme.font,
    cursor: "pointer",
    marginTop: 4,
  },
  btnGhost: {
    width: "100%",
    padding: 12,
    backgroundColor: "#FFF",
    color: c.ink,
    border: `1px solid ${c.border}`,
    borderRadius: 10,
    fontSize: 14,
    fontFamily: theme.font,
    cursor: "pointer",
  },
  statusCard: {
    backgroundColor: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: 14,
    padding: "16px 16px",
    marginBottom: 16,
    boxShadow: theme.shadow,
  },
  statusRow: { display: "flex", alignItems: "center", gap: 8 },
  statusDot: { width: 9, height: 9, borderRadius: "50%", backgroundColor: c.success },
  statusLabel: { fontSize: 15, fontWeight: 700, color: c.ink },
  statusSub: { fontSize: 13, color: c.inkSoft, margin: "4px 0 0", textTransform: "capitalize" },
  divider: { height: "1px", backgroundColor: c.border, margin: "12px 0" },
  kvRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 14,
    color: c.inkSoft,
    padding: "4px 0",
  },
  kvVal: { fontWeight: 600, color: c.ink },
  noteTxt: {
    fontSize: 13,
    color: c.inkSoft,
    fontStyle: "italic",
    marginTop: 8,
  },
  salesCard: {
    backgroundColor: c.bgMuted,
    borderRadius: 12,
    padding: "14px 16px",
    marginBottom: 16,
  },
  diffBox: {
    borderRadius: 10,
    padding: "12px 14px",
    marginBottom: 14,
    textAlign: "center",
  },
};
