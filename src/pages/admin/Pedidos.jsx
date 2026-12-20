// ARCHIVO: src/pages/admin/Pedidos.jsx

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

const c = theme.color;

const STATUS_LABEL = {
  abierto: { label: "Abierto", bg: c.infoSoft, color: c.info },
  en_preparacion: { label: "Preparando", bg: c.warnSoft, color: c.warn },
  listo: { label: "Listo", bg: c.successSoft, color: c.success },
  en_reparto: { label: "En reparto", bg: c.indigoSoft, color: c.indigo },
  entregado: { label: "Entregado", bg: c.infoSoft, color: c.info },
  cerrado: { label: "Cerrado", bg: c.bgMuted, color: c.inkSoft },
};

const PREP_LABEL = {
  pendiente: { label: "Pendiente", color: c.inkFaint },
  en_preparacion: { label: "Preparando", color: c.warn },
  listo: { label: "Listo", color: c.success },
};

// Los productos de un pedido solo tienen 3 estados posibles (pendiente /
// en_preparacion / listo) — cuando el admin fuerza el estado del PEDIDO
// (por ejemplo para corregir un cierre por error), cada producto debe
// quedar coherente con eso, no es solo el pedido el que cambia.
const STATUS_TO_PREP = {
  abierto: "pendiente",
  en_preparacion: "en_preparacion",
  listo: "listo",
  en_reparto: "listo",
  entregado: "listo",
  cerrado: "listo",
};

const CATEGORIAS = [
  { value: "todos", label: "Todos" },
  { value: "sandwich", label: "Sandwiches" },
  { value: "granizado", label: "Granizados" },
  { value: "adicion", label: "Adiciones" },
];

export default function Pedidos() {
  const navigate = useNavigate();
  const todayStr = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Bogota",
  });
  const [viewDate, setViewDate] = useState(todayStr);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null); // pedido seleccionado
  const [items, setItems] = useState([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editQtys, setEditQtys] = useState({});
  const [editNotes, setEditNotes] = useState({});
  const [editGeneralNote, setEditGeneralNote] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editCustomerName, setEditCustomerName] = useState("");
  const [editCustomerPhone, setEditCustomerPhone] = useState("");
  const [editPaymentMethod, setEditPaymentMethod] = useState("efectivo");
  const [newItems, setNewItems] = useState({});
  const [newItemNotes, setNewItemNotes] = useState({});
  const [products, setProducts] = useState([]);
  const [catFilter, setCatFilter] = useState("todos");
  const [showAddProducts, setShowAddProducts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filterStatus, setFilterStatus] = useState("todos");
  const [showMesaChanger, setShowMesaChanger] = useState(false);
  const [freeTables, setFreeTables] = useState([]);
  const [changingMesa, setChangingMesa] = useState(false);

  async function loadOrders() {
    setLoading(true);
    const { data } = await supabase
      .from("orders")
      .select(
        "*, tables(name), users!orders_user_id_fkey(name), domiciliario:users!orders_delivered_by_fkey(name)",
      )
      .gte("created_at", viewDate + "T00:00:00")
      .lte("created_at", viewDate + "T23:59:59")
      .order("created_at", { ascending: false });
    setOrders(data ?? []);
    setLoading(false);
  }

  function changeViewDate(d) {
    setViewDate(d);
    setSelected(null);
    setItems([]);
  }

  function formatDate(dateStr) {
    return new Date(dateStr + "T12:00:00").toLocaleDateString("es-CO", {
      weekday: "long",
      day: "numeric",
      month: "short",
    });
  }

  async function loadOrderItems(orderId) {
    setLoadingItems(true);
    const { data } = await supabase
      .from("order_items")
      .select("*, products(name, station, category)")
      .eq("order_id", orderId);
    setItems(data ?? []);
    setLoadingItems(false);
  }

  async function loadProducts() {
    const { data } = await supabase
      .from("products")
      .select("*")
      .eq("active", true)
      .order("category")
      .order("name");
    setProducts(data ?? []);
  }

  async function openMesaChanger() {
    const [{ data: tablesData }, { data: activeOrders }] = await Promise.all([
      supabase.from("tables").select("*").eq("active", true).order("name"),
      supabase
        .from("orders")
        .select("table_id")
        .in("status", ["abierto", "en_preparacion", "listo"])
        .not("table_id", "is", null),
    ]);
    const occupiedIds = new Set((activeOrders ?? []).map((o) => o.table_id));
    setFreeTables((tablesData ?? []).filter((t) => !occupiedIds.has(t.id)));
    setShowMesaChanger(true);
  }

  async function cambiarMesa(newTableId) {
    setChangingMesa(true);
    const { error } = await supabase
      .from("orders")
      .update({ table_id: newTableId })
      .eq("id", selected.id);
    if (error) {
      alert("Error al cambiar de mesa");
      setChangingMesa(false);
      return;
    }
    const { data: updated } = await supabase
      .from("orders")
      .select(
        "*, tables(name), users!orders_user_id_fkey(name), domiciliario:users!orders_delivered_by_fkey(name)",
      )
      .eq("id", selected.id)
      .single();
    setSelected(updated);
    setShowMesaChanger(false);
    setChangingMesa(false);
    await loadOrders();
  }

  // eslint-disable-next-line
  useEffect(() => {
    loadOrders();
  }, [viewDate]);

  function selectOrder(order) {
    setSelected(order);
    setEditMode(false);
    setEditQtys({});
    setEditNotes({});
    setEditGeneralNote("");
    setNewItems({});
    setNewItemNotes({});
    setShowAddProducts(false);
    setShowMesaChanger(false);
    loadOrderItems(order.id);
  }

  function openEdit() {
    const qtys = {};
    const notes = {};
    items.forEach((item) => {
      qtys[item.id] = item.quantity;
      notes[item.id] = item.note ?? "";
    });
    setEditQtys(qtys);
    setEditNotes(notes);
    setEditGeneralNote(selected?.note ?? "");
    setEditAddress(selected?.address ?? "");
    setEditCustomerName(selected?.customer_name ?? "");
    setEditCustomerPhone(selected?.customer_phone ?? "");
    setEditPaymentMethod(selected?.payment_method ?? "efectivo");
    setNewItems({});
    setNewItemNotes({});
    setShowAddProducts(false);
    loadProducts();
    setEditMode(true);
  }

  function cancelEdit() {
    setEditMode(false);
    setEditQtys({});
    setEditNotes({});
    setEditGeneralNote("");
    setEditAddress("");
    setEditCustomerName("");
    setEditCustomerPhone("");
    setEditPaymentMethod("efectivo");
    setNewItems({});
    setNewItemNotes({});
    setShowAddProducts(false);
  }

  function filteredProducts() {
    if (catFilter === "todos") return products;
    return products.filter((p) => p.category === catFilter);
  }

  function filteredOrders() {
    if (filterStatus === "todos") return orders;
    return orders.filter((o) => o.status === filterStatus);
  }

  const editTotal =
    Object.entries(editQtys).reduce((acc, [itemId, qty]) => {
      const item = items.find((i) => i.id === itemId);
      return acc + (item?.unit_price ?? 0) * qty;
    }, 0) +
    Object.entries(newItems).reduce((acc, [productId, qty]) => {
      const p = products.find((p) => p.id === productId);
      return acc + (p?.price ?? 0) * qty;
    }, 0);

  async function saveEdit() {
    setSaving(true);
    const toUpdate = Object.entries(editQtys).filter(([, qty]) => qty > 0);
    const toDelete = Object.entries(editQtys).filter(([, qty]) => qty === 0);
    const toInsert = Object.entries(newItems).filter(([, qty]) => qty > 0);

    // Si se agrega un item nuevo, o se aumenta la cantidad de uno que ya
    // estaba listo/en preparacion, hay trabajo nuevo para la cocina.
    const needsPrep =
      toInsert.length > 0 ||
      toUpdate.some(([itemId, qty]) => {
        const original = items.find((i) => i.id === itemId);
        return (
          original &&
          qty > original.quantity &&
          original.prep_status !== "pendiente"
        );
      });

    // Si se sube la cantidad de un item que ya estaba listo/en preparacion,
    // esa unidad ya trabajada no se toca: se agrega una linea nueva y
    // separada solo con lo adicional, igual que un producto nuevo.
    const splitOps = [];
    const normalUpdates = [];
    for (const [itemId, qty] of toUpdate) {
      const original = items.find((i) => i.id === itemId);
      const needsSplit =
        original &&
        qty > original.quantity &&
        original.prep_status !== "pendiente";
      if (needsSplit) {
        splitOps.push({ itemId, original, delta: qty - original.quantity });
      } else {
        normalUpdates.push([itemId, qty]);
      }
    }

    try {
      await Promise.all([
        ...normalUpdates.map(([itemId, qty]) =>
          supabase
            .from("order_items")
            .update({ quantity: qty, note: editNotes[itemId] || null })
            .eq("id", itemId),
        ),
        ...splitOps.flatMap(({ itemId, original, delta }) => [
          supabase
            .from("order_items")
            .update({ note: editNotes[itemId] || null })
            .eq("id", itemId),
          supabase.from("order_items").insert({
            order_id: selected.id,
            product_id: original.product_id,
            quantity: delta,
            unit_price: original.unit_price,
            station: original.station,
            prep_status: "pendiente",
            note: null,
          }),
        ]),
      ]);
      await Promise.all(
        toDelete.map(([itemId]) =>
          supabase.from("order_items").delete().eq("id", itemId),
        ),
      );
      if (toInsert.length > 0) {
        const newOrderItems = toInsert.map(([productId, qty]) => {
          const p = products.find((p) => p.id === productId);
          return {
            order_id: selected.id,
            product_id: productId,
            quantity: qty,
            unit_price: p?.price ?? 0,
            station: p?.station ?? "caliente",
            prep_status: "pendiente",
            note: newItemNotes[productId] || null,
          };
        });
        await supabase.from("order_items").insert(newOrderItems);
      }
      const newStatus =
        needsPrep && selected.status === "listo" ? "en_preparacion" : null;
      const domicilioFields =
        selected.type === "domicilio"
          ? {
              address: editAddress || null,
              customer_name: editCustomerName || null,
              customer_phone: editCustomerPhone || null,
              payment_method: editPaymentMethod,
            }
          : {};
      await supabase
        .from("orders")
        .update({
          total: editTotal,
          note: editGeneralNote || null,
          ...domicilioFields,
          ...(newStatus ? { status: newStatus } : {}),
        })
        .eq("id", selected.id);
      setEditMode(false);
      setEditQtys({});
      setEditNotes({});
      setEditGeneralNote("");
      setEditAddress("");
      setEditCustomerName("");
      setEditCustomerPhone("");
      setEditPaymentMethod("efectivo");
      setNewItems({});
      setNewItemNotes({});
      setShowAddProducts(false);
      await loadOrderItems(selected.id);
      await loadOrders();
      // Actualizar el pedido seleccionado con el nuevo total, nota, estado y datos de domicilio
      setSelected((prev) => ({
        ...prev,
        total: editTotal,
        note: editGeneralNote || null,
        ...domicilioFields,
        status: newStatus ?? prev.status,
      }));
    } catch (e) {
      alert("Error al guardar cambios");
    } finally {
      setSaving(false);
    }
  }

  async function cancelOrder(order) {
    if (
      !confirm(
        `¿Cancelar el pedido #${order.id.slice(-4).toUpperCase()}? Esta acción no se puede deshacer.`,
      )
    )
      return;
    setSaving(true);
    try {
      // Eliminar items primero (cascade debería hacerlo pero por seguridad)
      await supabase.from("order_items").delete().eq("order_id", order.id);
      await supabase.from("orders").delete().eq("id", order.id);
      setSelected(null);
      setItems([]);
      await loadOrders();
    } catch (e) {
      alert("Error al cancelar pedido");
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(order, newStatus) {
    if (order.status === newStatus) return;
    if (order.status === "cerrado") {
      if (
        !confirm(
          "Este pedido ya estaba cerrado. ¿Seguro que quieres cambiar su estado? Si ya se incluyó en un cierre de caja o en un reporte, eso no se ajusta solo.",
        )
      )
        return;
    }
    // Si se esta cerrando un pedido mientras se navega un dia pasado (ej:
    // un domicilio que quedo atascado en "entregado"), closed_at debe caer
    // en ESE dia, no en el momento actual — si no, la venta se corre al dia
    // en que se hizo la correccion y desaparece del dia real en Reportes.
    const closedAt =
      newStatus !== "cerrado"
        ? order.closed_at
        : viewDate === todayStr
          ? new Date().toISOString()
          : new Date(`${viewDate}T12:00:00-05:00`).toISOString();
    await supabase
      .from("orders")
      .update({ status: newStatus, closed_at: closedAt })
      .eq("id", order.id);

    const itemPayload = { prep_status: STATUS_TO_PREP[newStatus] ?? "pendiente" };
    if (newStatus === "abierto") itemPayload.prep_started_at = null;
    if (newStatus === "en_preparacion") itemPayload.prep_started_at = new Date().toISOString();
    await supabase.from("order_items").update(itemPayload).eq("order_id", order.id);

    setSelected((prev) => ({ ...prev, status: newStatus, closed_at: closedAt }));
    await loadOrders();
    await loadOrderItems(order.id);
  }

  function formatPrice(n) {
    return "$" + (n ?? 0).toLocaleString("es-CO");
  }
  function formatTime(d) {
    return new Date(d).toLocaleTimeString("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const orderLabel = (order) => {
    if (!order) return "";
    return order.type === "mesa"
      ? order.tables?.name
      : order.type === "para_llevar"
        ? "Para llevar"
        : "Domicilio";
  };

  return (
    <div style={s.page}>
      <div style={s.topbar}>
        <div style={s.topLeft}>
          <button style={s.backBtn} onClick={() => navigate("/admin")}>
            ←
          </button>
          <div>
            <p style={s.title}>Control de pedidos</p>
            <p style={s.sub}>
              {orders.length} pedidos ·{" "}
              {viewDate === todayStr ? "hoy" : formatDate(viewDate)}
            </p>
          </div>
        </div>
        <button style={s.refreshBtn} onClick={() => loadOrders()}>
          ↻ Actualizar
        </button>
      </div>

      <div style={s.layout}>
        {/* ── LISTA DE PEDIDOS ── */}
        <div style={s.leftPanel}>
          {/* Selector de fecha — para corregir pedidos de dias anteriores
              que se quedaron sin cerrar (ej: un domicilio entregado al que
              nunca se le dio "Cerrar pedido"). */}
          <div style={s.dateBar}>
            <input
              type="date"
              style={s.dateInput}
              value={viewDate}
              max={todayStr}
              onChange={(e) => changeViewDate(e.target.value)}
            />
            {viewDate !== todayStr && (
              <button
                style={s.backToTodayBtn}
                onClick={() => changeViewDate(todayStr)}
              >
                ‹ Volver a hoy
              </button>
            )}
          </div>

          {/* Filtro por estado */}
          <div style={s.filterRow}>
            {[
              ["todos", "Todos"],
              ["abierto", "Abiertos"],
              ["en_preparacion", "Preparando"],
              ["listo", "Listos"],
              ["en_reparto", "En reparto"],
              ["entregado", "Entregados"],
              ["cerrado", "Cerrados"],
            ].map(([val, lbl]) => (
              <button
                key={val}
                style={{
                  ...s.filterBtn,
                  backgroundColor: filterStatus === val ? c.accentSoft : "#FFF",
                  borderColor: filterStatus === val ? c.accent : c.border,
                  color: filterStatus === val ? c.accent : c.inkSoft,
                  fontWeight: filterStatus === val ? 600 : 400,
                }}
                onClick={() => setFilterStatus(val)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {loading ? (
            <p style={s.loadTxt}>Cargando...</p>
          ) : filteredOrders().length === 0 ? (
            <p style={s.loadTxt}>No hay pedidos</p>
          ) : (
            <div style={s.orderList}>
              {filteredOrders().map((order) => {
                const st = STATUS_LABEL[order.status] ?? STATUS_LABEL.abierto;
                const isSelected = selected?.id === order.id;
                return (
                  <div
                    key={order.id}
                    style={{
                      ...s.orderCard,
                      borderColor: isSelected ? c.accent : c.border,
                      borderWidth: isSelected ? 1.5 : 0.5,
                      backgroundColor: isSelected ? c.accentSoft : "#FFF",
                    }}
                    onClick={() => selectOrder(order)}
                  >
                    <div style={s.orderCardTop}>
                      <p style={s.orderCardTitle}>
                        {orderLabel(order)} · #
                        {order.id.slice(-4).toUpperCase()}
                        {order.prepaid && (
                          <span style={s.prepaidBadge}>
                            ${" "}
                            {order.payment_method === "efectivo"
                              ? "Efectivo"
                              : order.payment_method === "mixto"
                                ? "Mixto"
                                : "Transferencia"}
                          </span>
                        )}
                      </p>
                      <div
                        style={{
                          ...s.statusPill,
                          backgroundColor: st.bg,
                          color: st.color,
                        }}
                      >
                        {st.label}
                      </div>
                    </div>
                    <div style={s.orderCardMeta}>
                      <span>{formatTime(order.created_at)}</span>
                      <span style={{ fontWeight: 500, color: c.ink }}>
                        {formatPrice(order.total)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── DETALLE DEL PEDIDO ── */}
        <div style={s.rightPanel}>
          {!selected ? (
            <div style={s.emptyDetail}>
              <p style={s.emptyTxt}>Selecciona un pedido para ver el detalle</p>
            </div>
          ) : (
            <>
              {/* Header detalle */}
              <div style={s.detailHeader}>
                <div>
                  <p style={s.detailTitle}>
                    {orderLabel(selected)} · #
                    {selected.id.slice(-4).toUpperCase()}
                    {selected.prepaid && (
                      <span style={s.prepaidBadge}>
                        ${" "}
                        {selected.payment_method === "efectivo"
                          ? "Efectivo"
                          : selected.payment_method === "mixto"
                            ? "Mixto"
                            : "Transferencia"}
                      </span>
                    )}
                  </p>
                  <p style={s.detailSub}>
                    {formatTime(selected.created_at)} ·{" "}
                    {selected.users?.name ?? "Sin tomador"}
                  </p>
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: 6,
                    flexWrap: "wrap",
                    justifyContent: "flex-end",
                  }}
                >
                  {selected.status !== "cerrado" &&
                    !editMode &&
                    selected.type === "mesa" && (
                      <button style={s.editBtn} onClick={openMesaChanger}>
                        🔁 Mesa
                      </button>
                    )}
                  {selected.status !== "cerrado" && !editMode && (
                    <button style={s.editBtn} onClick={openEdit}>
                      ✏️ Editar
                    </button>
                  )}
                  {selected.status !== "cerrado" && !editMode && (
                    <button
                      style={s.cancelBtn}
                      onClick={() => cancelOrder(selected)}
                    >
                      🗑 Cancelar
                    </button>
                  )}
                </div>
              </div>

              {showMesaChanger && (
                <div style={s.mesaChangerBox}>
                  <div style={s.mesaChangerHeader}>
                    <p style={s.mesaChangerTitle}>Cambiar a que mesa?</p>
                    <button
                      style={s.mesaChangerClose}
                      onClick={() => setShowMesaChanger(false)}
                    >
                      ✕
                    </button>
                  </div>
                  {freeTables.length === 0 ? (
                    <p style={s.emptyMesaTxt}>
                      No hay mesas libres en este momento
                    </p>
                  ) : (
                    <div style={s.mesaChangerGrid}>
                      {freeTables.map((t) => (
                        <button
                          key={t.id}
                          style={{
                            ...s.mesaChangerBtn,
                            opacity: changingMesa ? 0.6 : 1,
                            cursor: changingMesa ? "not-allowed" : "pointer",
                          }}
                          disabled={changingMesa}
                          onClick={() => cambiarMesa(t.id)}
                        >
                          {t.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Items */}
              {loadingItems ? (
                <p style={s.loadTxt}>Cargando items...</p>
              ) : editMode ? (
                <div style={s.editBox}>
                  <p style={s.editTitle}>Editando pedido</p>
                  <p style={s.editSub}>
                    Ajusta cantidades y notas · Pon 0 para eliminar · Agrega
                    productos
                  </p>

                  {items.map((item) => {
                    const qty = editQtys[item.id] ?? item.quantity;
                    return (
                      <div key={item.id} style={{ opacity: qty === 0 ? 0.4 : 1 }}>
                        <div style={s.itemRow}>
                          <div style={s.itemLeft}>
                            <p style={s.itemName}>{item.products?.name}</p>
                            <p style={s.itemNote}>
                              {formatPrice(item.unit_price)} c/u
                            </p>
                          </div>
                          <div style={s.qtyCtrl}>
                            <button
                              style={s.qtyBtn}
                              onClick={() =>
                                setEditQtys((prev) => ({
                                  ...prev,
                                  [item.id]: Math.max(
                                    0,
                                    (prev[item.id] ?? item.quantity) - 1,
                                  ),
                                }))
                              }
                            >
                              −
                            </button>
                            <span
                              style={{
                                ...s.qtyNum,
                                color: qty === 0 ? c.danger : c.ink,
                              }}
                            >
                              {qty}
                            </span>
                            <button
                              style={s.qtyBtn}
                              onClick={() =>
                                setEditQtys((prev) => ({
                                  ...prev,
                                  [item.id]:
                                    (prev[item.id] ?? item.quantity) + 1,
                                }))
                              }
                            >
                              +
                            </button>
                          </div>
                          <p
                            style={{
                              fontSize: 15,
                              fontWeight: 500,
                              color: c.ink,
                              minWidth: 72,
                              textAlign: "right",
                            }}
                          >
                            {formatPrice(item.unit_price * qty)}
                          </p>
                        </div>
                        {qty > 0 && (
                          <input
                            style={s.noteInput}
                            placeholder={`Nota para ${item.products?.name} (ej: sin lechuga...)`}
                            value={editNotes[item.id] ?? ""}
                            onChange={(e) =>
                              setEditNotes((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                          />
                        )}
                      </div>
                    );
                  })}

                  {/* Items nuevos */}
                  {Object.entries(newItems)
                    .filter(([, qty]) => qty > 0)
                    .map(([productId, qty]) => {
                      const p = products.find((p) => p.id === productId);
                      if (!p) return null;
                      return (
                        <div key={productId}>
                          <div
                            style={{
                              ...s.itemRow,
                              backgroundColor: c.successSoft,
                              borderRadius: 6,
                              padding: "8px 6px",
                            }}
                          >
                            <div style={s.itemLeft}>
                              <p style={{ ...s.itemName, color: c.success }}>
                                + {p.name}
                              </p>
                              <p style={s.itemNote}>
                                {formatPrice(p.price)} c/u · nuevo
                              </p>
                            </div>
                            <div style={s.qtyCtrl}>
                              <button
                                style={s.qtyBtn}
                                onClick={() =>
                                  setNewItems((prev) => ({
                                    ...prev,
                                    [productId]: Math.max(
                                      0,
                                      (prev[productId] ?? 0) - 1,
                                    ),
                                  }))
                                }
                              >
                                −
                              </button>
                              <span style={s.qtyNum}>{qty}</span>
                              <button
                                style={s.qtyBtn}
                                onClick={() =>
                                  setNewItems((prev) => ({
                                    ...prev,
                                    [productId]: (prev[productId] ?? 0) + 1,
                                  }))
                                }
                              >
                                +
                              </button>
                            </div>
                            <p
                              style={{
                                fontSize: 15,
                                fontWeight: 500,
                                color: c.success,
                                minWidth: 72,
                                textAlign: "right",
                              }}
                            >
                              {formatPrice(p.price * qty)}
                            </p>
                          </div>
                          <input
                            style={s.noteInput}
                            placeholder={`Nota para ${p.name} (ej: sin lechuga...)`}
                            value={newItemNotes[productId] ?? ""}
                            onChange={(e) =>
                              setNewItemNotes((prev) => ({
                                ...prev,
                                [productId]: e.target.value,
                              }))
                            }
                          />
                        </div>
                      );
                    })}

                  <button
                    style={{ ...s.addProdBtn, marginTop: 8 }}
                    onClick={() => setShowAddProducts(!showAddProducts)}
                  >
                    {showAddProducts
                      ? "▲ Ocultar productos"
                      : "+ Agregar producto"}
                  </button>

                  {showAddProducts && (
                    <div style={s.addProdBox}>
                      <div style={s.catTabs}>
                        {CATEGORIAS.map((cat) => (
                          <button
                            key={cat.value}
                            style={{
                              ...s.catTab,
                              backgroundColor:
                                catFilter === cat.value ? c.accentSoft : "#FFF",
                              borderColor:
                                catFilter === cat.value ? c.accent : c.border,
                              color:
                                catFilter === cat.value ? c.accent : c.inkSoft,
                            }}
                            onClick={() => setCatFilter(cat.value)}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>
                      {filteredProducts().map((p) => {
                        const qty = newItems[p.id] ?? 0;
                        return (
                          <div key={p.id} style={s.prodRow}>
                            <div style={s.itemLeft}>
                              <p style={s.itemName}>{p.name}</p>
                              <p style={s.itemNote}>{formatPrice(p.price)}</p>
                            </div>
                            <div style={s.qtyCtrl}>
                              <button
                                style={s.qtyBtn}
                                onClick={() =>
                                  setNewItems((prev) => ({
                                    ...prev,
                                    [p.id]: Math.max(0, (prev[p.id] ?? 0) - 1),
                                  }))
                                }
                              >
                                −
                              </button>
                              <span style={s.qtyNum}>{qty}</span>
                              <button
                                style={s.qtyBtn}
                                onClick={() =>
                                  setNewItems((prev) => ({
                                    ...prev,
                                    [p.id]: (prev[p.id] ?? 0) + 1,
                                  }))
                                }
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <p style={{ fontSize: 13, fontWeight: 500, color: c.inkSoft, marginBottom: 8 }}>
                    Nota general del pedido
                  </p>
                  <textarea
                    style={s.generalNoteTextarea}
                    placeholder="Nota general del pedido (opcional)..."
                    value={editGeneralNote}
                    onChange={(e) => setEditGeneralNote(e.target.value)}
                    rows={2}
                  />

                  {selected.type === "domicilio" && (
                    <>
                      <p style={{ fontSize: 13, fontWeight: 500, color: c.inkSoft, margin: "10px 0 8px" }}>
                        Datos de domicilio
                      </p>
                      <input
                        style={s.fieldInput}
                        placeholder="Direccion de entrega..."
                        value={editAddress}
                        onChange={(e) => setEditAddress(e.target.value)}
                      />
                      <input
                        style={s.fieldInput}
                        placeholder="Nombre del cliente..."
                        value={editCustomerName}
                        onChange={(e) => setEditCustomerName(e.target.value)}
                      />
                      <input
                        style={s.fieldInput}
                        placeholder="Telefono del cliente..."
                        type="tel"
                        value={editCustomerPhone}
                        onChange={(e) => setEditCustomerPhone(e.target.value)}
                      />
                      <p style={{ fontSize: 13, fontWeight: 500, color: c.inkSoft, marginBottom: 8 }}>
                        Medio de pago
                      </p>
                      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                        {["efectivo", "transferencia"].map((m) => (
                          <button
                            key={m}
                            style={{
                              ...s.methodBtn,
                              flex: 1,
                              backgroundColor:
                                editPaymentMethod === m ? c.accentSoft : "#FFF",
                              borderColor:
                                editPaymentMethod === m ? c.accent : c.border,
                              color:
                                editPaymentMethod === m ? c.accent : c.inkSoft,
                              fontWeight: editPaymentMethod === m ? 600 : 400,
                            }}
                            onClick={() => setEditPaymentMethod(m)}
                          >
                            {m === "efectivo" ? "Efectivo" : "Transferencia"}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <div style={s.divider} />
                  <div style={s.totalRow}>
                    <span>Nuevo total</span>
                    <span>{formatPrice(editTotal)}</span>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                    <button
                      style={{ ...s.btnGhost, flex: 1 }}
                      onClick={cancelEdit}
                    >
                      Cancelar
                    </button>
                    <button
                      style={{
                        ...s.btnPrimary,
                        flex: 2,
                        opacity: saving ? 0.7 : 1,
                      }}
                      disabled={
                        saving || Object.values(editQtys).every((q) => q === 0)
                      }
                      onClick={saveEdit}
                    >
                      {saving ? "Guardando..." : "Guardar cambios"}
                    </button>
                  </div>
                </div>
              ) : (
                <div style={s.itemsBox}>
                  {items.map((item) => {
                    const prepInfo =
                      PREP_LABEL[item.prep_status] ?? PREP_LABEL.pendiente;
                    return (
                      <div key={item.id} style={s.itemRow}>
                        <div style={s.itemLeft}>
                          <p style={s.itemName}>
                            {item.quantity}x {item.products?.name}
                            {item.subcuenta && (
                              <span style={s.subcuentaTag}> · {item.subcuenta}</span>
                            )}
                          </p>
                          {item.note && <p style={s.itemNote}>{item.note}</p>}
                        </div>
                        <div style={s.itemRight}>
                          <p style={s.itemPrice}>
                            {formatPrice(item.unit_price * item.quantity)}
                          </p>
                          <p style={{ ...s.itemStatus, color: prepInfo.color }}>
                            {prepInfo.label}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  <div style={s.divider} />
                  <div style={s.totalRow}>
                    <span>Total</span>
                    <span>{formatPrice(selected.total)}</span>
                  </div>
                </div>
              )}

              {/* Cambiar estado — tambien disponible si el pedido ya esta
                  cerrado, para corregir un cierre hecho por error. */}
              {!editMode && (
                <>
                  <div style={s.divider} />
                  <p
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: c.inkSoft,
                      marginBottom: 8,
                    }}
                  >
                    Cambiar estado
                  </p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[
                      ["abierto", "Abierto"],
                      ["en_preparacion", "En preparacion"],
                      ["listo", "Listo"],
                      ["en_reparto", "En reparto"],
                      ["entregado", "Entregado"],
                      ["cerrado", "Cerrado"],
                    ].map(([st, lbl]) => {
                      const stInfo = STATUS_LABEL[st];
                      return (
                        <button
                          key={st}
                          style={{
                            ...s.stateBtn,
                            backgroundColor:
                              selected.status === st ? stInfo.bg : "#FFF",
                            borderColor:
                              selected.status === st ? stInfo.color : c.border,
                            color:
                              selected.status === st ? stInfo.color : c.inkSoft,
                            fontWeight: selected.status === st ? 600 : 400,
                          }}
                          onClick={() => changeStatus(selected, st)}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {selected.note && (
                <div style={{ ...s.noteBox, marginTop: 12 }}>
                  <span style={s.noteLabel}>Nota: </span>
                  {selected.note}
                </div>
              )}

              {selected.type === "domicilio" && (
                <div style={{ ...s.noteBox, marginTop: 8 }}>
                  {selected.address && (
                    <p style={{ margin: "0 0 4px" }}>
                      <span style={s.noteLabel}>Direccion: </span>
                      {selected.address}
                    </p>
                  )}
                  {selected.customer_name && (
                    <p style={{ margin: "0 0 4px" }}>
                      <span style={s.noteLabel}>Cliente: </span>
                      {selected.customer_name}
                    </p>
                  )}
                  {selected.customer_phone && (
                    <p style={{ margin: "0 0 4px" }}>
                      <span style={s.noteLabel}>Telefono: </span>
                      {selected.customer_phone}
                    </p>
                  )}
                  {selected.payment_method && (
                    <p style={{ margin: selected.domiciliario ? "0 0 4px" : 0 }}>
                      <span style={s.noteLabel}>Medio de pago: </span>
                      {selected.payment_method === "efectivo"
                        ? "Efectivo"
                        : selected.payment_method === "mixto"
                          ? "Mixto"
                          : selected.payment_method === "dividido"
                            ? "Cuenta dividida"
                            : "Transferencia"}
                    </p>
                  )}
                  {selected.domiciliario && (
                    <p style={{ margin: 0 }}>
                      <span style={s.noteLabel}>Entregado por: </span>
                      {selected.domiciliario.name}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const s = {
  page: {
    minHeight: "100vh",
    backgroundColor: c.bg,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    display: "flex",
    flexDirection: "column",
  },
  topbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 16px",
    backgroundColor: "#FFF",
    borderBottom: `0.5px solid ${c.border}`,
    flexShrink: 0,
  },
  topLeft: { display: "flex", alignItems: "center", gap: 10 },
  backBtn: {
    fontSize: 20,
    background: "none",
    border: "none",
    cursor: "pointer",
    color: c.inkSoft,
    padding: "0 4px",
  },
  title: { fontSize: 18, fontWeight: 600, color: c.ink, margin: "0 0 2px" },
  sub: { fontSize: 13, color: c.inkSoft, margin: 0 },
  refreshBtn: {
    fontSize: 14,
    color: c.accent,
    backgroundColor: c.accentSoft,
    border: `0.5px solid ${c.accentBorder}`,
    borderRadius: 20,
    padding: "5px 12px",
    cursor: "pointer",
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "1fr 1.4fr",
    flex: 1,
    overflow: "hidden",
  },
  leftPanel: {
    borderRight: `0.5px solid ${c.border}`,
    overflow: "auto",
    display: "flex",
    flexDirection: "column",
  },
  rightPanel: { overflow: "auto", padding: 16 },
  dateBar: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 10px",
    borderBottom: `0.5px solid ${c.border}`,
    flexShrink: 0,
  },
  dateInput: {
    fontSize: 13,
    color: c.inkSoft,
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: "5px 8px",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    backgroundColor: "#FFF",
  },
  backToTodayBtn: {
    fontSize: 13,
    fontWeight: 500,
    color: c.accent,
    background: "none",
    border: `0.5px solid ${c.accentBorder}`,
    borderRadius: 20,
    padding: "4px 10px",
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  filterRow: {
    display: "flex",
    gap: 4,
    padding: "8px 10px",
    overflowX: "auto",
    borderBottom: `0.5px solid ${c.border}`,
    flexShrink: 0,
  },
  filterBtn: {
    border: "0.5px solid",
    borderRadius: 20,
    padding: "4px 10px",
    fontSize: 13,
    cursor: "pointer",
    whiteSpace: "nowrap",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  loadTxt: { fontSize: 15, color: c.inkFaint, textAlign: "center", padding: 20 },
  orderList: { display: "flex", flexDirection: "column", gap: 6, padding: 10 },
  orderCard: {
    border: "solid",
    borderRadius: 8,
    padding: "10px 12px",
    cursor: "pointer",
  },
  orderCardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  orderCardTitle: {
    fontSize: 15,
    fontWeight: 500,
    color: c.ink,
    margin: 0,
  },
  prepaidBadge: {
    fontSize: 12,
    fontWeight: 600,
    color: c.success,
    backgroundColor: c.successSoft,
    padding: "1px 6px",
    borderRadius: 20,
    marginLeft: 6,
  },
  statusPill: {
    fontSize: 12,
    fontWeight: 500,
    padding: "2px 8px",
    borderRadius: 20,
  },
  orderCardMeta: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 13,
    color: c.inkFaint,
  },
  emptyDetail: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
  },
  emptyTxt: { fontSize: 15, color: c.inkFaint, textAlign: "center" },
  detailHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  detailTitle: {
    fontSize: 17,
    fontWeight: 600,
    color: c.ink,
    margin: "0 0 2px",
  },
  detailSub: { fontSize: 13, color: c.inkSoft, margin: 0 },
  editBtn: {
    fontSize: 14,
    fontWeight: 500,
    color: c.warn,
    backgroundColor: c.warnSoft,
    border: `0.5px solid ${c.warnBorder}`,
    borderRadius: 20,
    padding: "5px 10px",
    cursor: "pointer",
  },
  mesaChangerBox: {
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: 14,
    marginBottom: 12,
  },
  mesaChangerHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  mesaChangerTitle: {
    fontSize: 15,
    fontWeight: 600,
    color: c.ink,
    margin: 0,
  },
  mesaChangerClose: {
    background: "none",
    border: "none",
    fontSize: 16,
    color: c.inkSoft,
    cursor: "pointer",
    padding: "0 4px",
  },
  mesaChangerGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 8,
  },
  mesaChangerBtn: {
    border: `0.5px solid ${c.accentBorder}`,
    backgroundColor: c.accentSoft,
    color: c.accent,
    borderRadius: 8,
    padding: "10px 4px",
    fontSize: 15,
    fontWeight: 500,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  emptyMesaTxt: { fontSize: 14, color: c.inkFaint, margin: 0 },
  cancelBtn: {
    fontSize: 14,
    fontWeight: 500,
    color: c.danger,
    backgroundColor: c.dangerSoft,
    border: `0.5px solid ${c.dangerBorder}`,
    borderRadius: 20,
    padding: "5px 10px",
    cursor: "pointer",
  },
  itemsBox: {
    backgroundColor: c.bgMuted,
    borderRadius: 8,
    padding: "10px 14px",
    marginBottom: 10,
  },
  editBox: {
    backgroundColor: "#FFF",
    border: `1.5px solid ${c.accent}`,
    borderRadius: 10,
    padding: "12px 14px",
    marginBottom: 10,
  },
  editTitle: {
    fontSize: 16,
    fontWeight: 600,
    color: c.warn,
    margin: "0 0 2px",
  },
  editSub: { fontSize: 13, color: c.inkFaint, margin: "0 0 12px" },
  itemRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 0",
    borderBottom: `0.5px solid ${c.border}`,
  },
  itemLeft: { flex: 1 },
  itemName: {
    fontSize: 15,
    fontWeight: 500,
    color: c.ink,
    margin: "0 0 2px",
  },
  itemNote: {
    fontSize: 14,
    color: c.danger,
    margin: 0,
    fontStyle: "italic",
    fontWeight: 500,
  },
  subcuentaTag: {
    fontSize: 13,
    fontWeight: 500,
    color: c.accent,
  },
  noteInput: {
    width: "100%",
    border: `0.5px solid ${c.border}`,
    borderRadius: 6,
    padding: "6px 10px",
    fontSize: 13,
    color: c.inkSoft,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    backgroundColor: c.bg,
    marginTop: 6,
    marginBottom: 8,
    boxSizing: "border-box",
    borderLeft: `2px solid ${c.accent}`,
  },
  generalNoteTextarea: {
    width: "100%",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: "8px 12px",
    fontSize: 14,
    color: c.inkSoft,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    backgroundColor: c.bgMuted,
    resize: "none",
    boxSizing: "border-box",
  },
  fieldInput: {
    width: "100%",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: "10px 12px",
    fontSize: 15,
    color: c.ink,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    backgroundColor: "#FFF",
    marginBottom: 8,
    boxSizing: "border-box",
  },
  methodBtn: {
    border: "0.5px solid",
    borderRadius: 8,
    padding: "10px 8px",
    fontSize: 14,
    cursor: "pointer",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  itemRight: { textAlign: "right" },
  itemPrice: {
    fontSize: 15,
    fontWeight: 500,
    color: c.ink,
    margin: "0 0 2px",
  },
  itemStatus: { fontSize: 12, margin: 0 },
  qtyCtrl: { display: "flex", alignItems: "center", gap: 8, marginRight: 10 },
  qtyBtn: {
    width: 26,
    height: 26,
    borderRadius: "50%",
    backgroundColor: c.bgMuted,
    border: `0.5px solid ${c.border}`,
    fontSize: 18,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyNum: { fontSize: 16, fontWeight: 500, minWidth: 16, textAlign: "center" },
  divider: { height: "0.5px", backgroundColor: c.border, margin: "10px 0" },
  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 17,
    fontWeight: 600,
    color: c.ink,
    padding: "4px 0",
  },
  noteBox: {
    fontSize: 14,
    color: c.inkSoft,
    backgroundColor: c.bgMuted,
    borderRadius: 6,
    padding: "8px 10px",
    fontStyle: "italic",
  },
  noteLabel: { fontWeight: 500, fontStyle: "normal" },
  stateBtn: {
    border: "0.5px solid",
    borderRadius: 20,
    padding: "5px 12px",
    fontSize: 13,
    cursor: "pointer",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  addProdBtn: {
    width: "100%",
    padding: "8px 12px",
    backgroundColor: c.accentSoft,
    color: c.accent,
    border: `0.5px solid ${c.accentBorder}`,
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 500,
    cursor: "pointer",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  addProdBox: {
    backgroundColor: c.bg,
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: "10px",
    marginTop: 8,
  },
  catTabs: { display: "flex", gap: 4, marginBottom: 10, overflowX: "auto" },
  catTab: {
    border: "0.5px solid",
    borderRadius: 20,
    padding: "4px 10px",
    fontSize: 13,
    cursor: "pointer",
    whiteSpace: "nowrap",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  prodRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "7px 4px",
    borderBottom: `0.5px solid ${c.border}`,
  },
  btnPrimary: {
    width: "100%",
    padding: 12,
    backgroundColor: c.accent,
    color: "#FFFFFF",
    border: "none",
    borderRadius: 8,
    fontSize: 16,
    fontWeight: 600,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    marginTop: 4,
    cursor: "pointer",
  },
  btnGhost: {
    padding: 10,
    backgroundColor: "#FFF",
    color: c.ink,
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    fontSize: 15,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    cursor: "pointer",
  },
};
