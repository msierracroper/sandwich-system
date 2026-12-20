// ARCHIVO: src/pages/tomador/PedidoActivo.jsx

import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

const c = theme.color;

const STATUS_LABEL = {
  abierto: { label: "Abierto", bg: c.infoSoft, color: c.info },
  en_preparacion: { label: "En preparacion", bg: c.warnSoft, color: c.warn },
  listo: { label: "Listo", bg: c.successSoft, color: c.success },
  en_reparto: { label: "En reparto", bg: c.indigoSoft, color: c.indigo },
  entregado: { label: "Entregado", bg: c.infoSoft, color: c.info },
};

const PREP_LABEL = {
  pendiente: { label: "Pendiente", color: c.inkFaint },
  en_preparacion: { label: "Preparando", color: c.warn },
  listo: { label: "Listo", color: c.success },
};

const CATEGORIAS = [
  { value: "todos", label: "Todos" },
  { value: "sandwich", label: "Sandwiches" },
  { value: "granizado", label: "Granizados" },
  { value: "adicion", label: "Adiciones" },
];

function EditIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
    </svg>
  );
}

function SwapIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 2l4 4-4 4" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <path d="M7 22l-4-4 4-4" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

export default function PedidoActivo() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [method, setMethod] = useState("efectivo");
  const [cashReceived, setCashReceived] = useState("");
  const [mixedCash, setMixedCash] = useState("");
  const [saving, setSaving] = useState(false);
  const [payments, setPayments] = useState([]); // pagos por cuenta (cuentas divididas)
  const [subMethod, setSubMethod] = useState({}); // { cuenta: 'efectivo' | 'transferencia' | 'mixto' }
  const [subCashReceived, setSubCashReceived] = useState({}); // { cuenta: string }
  const [subMixedCash, setSubMixedCash] = useState({}); // { cuenta: string }
  const [payingLabel, setPayingLabel] = useState(null);
  const [showMesaChanger, setShowMesaChanger] = useState(false);
  const [freeTables, setFreeTables] = useState([]);
  const [changingMesa, setChangingMesa] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editQtys, setEditQtys] = useState({});
  const [editNotes, setEditNotes] = useState({});
  const [editGeneralNote, setEditGeneralNote] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editCustomerName, setEditCustomerName] = useState("");
  const [editCustomerPhone, setEditCustomerPhone] = useState("");
  const [editPaymentMethod, setEditPaymentMethod] = useState("efectivo");
  const [savingEdit, setSavingEdit] = useState(false);
  const [showPrepaidPicker, setShowPrepaidPicker] = useState(false);

  // Para agregar nuevos productos
  const [products, setProducts] = useState([]);
  const [catFilter, setCatFilter] = useState("todos");
  const [newItems, setNewItems] = useState({}); // { productId: qty }
  const [newItemNotes, setNewItemNotes] = useState({}); // { productId: note }
  const [showAddProducts, setShowAddProducts] = useState(false);

  useEffect(() => {
    loadOrder();
    const channel = supabase
      .channel(`order-${id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "order_items",
          filter: `order_id=eq.${id}`,
        },
        () => loadOrder(),
      )
      .subscribe((status) => {
        console.log("[realtime order-" + id + "]", status);
      });

    // Red de seguridad: si el canal falla en silencio, esto refresca igual
    // cada 15s para que este pedido no se quede desactualizado.
    const poll = setInterval(loadOrder, 15000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
    };
  }, [id]);

  async function loadOrder() {
    const [{ data: orderData }, { data: itemsData }, { data: paymentsData }] =
      await Promise.all([
        supabase.from("orders").select("*, tables(name)").eq("id", id).single(),
        supabase
          .from("order_items")
          .select("*, products(name, station)")
          .eq("order_id", id),
        supabase.from("order_payments").select("*").eq("order_id", id),
      ]);
    setOrder(orderData);
    setItems(itemsData ?? []);
    setPayments(paymentsData ?? []);
    setLoading(false);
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
      .eq("id", id);
    if (error) {
      alert("Error al cambiar de mesa");
      setChangingMesa(false);
      return;
    }
    setShowMesaChanger(false);
    setChangingMesa(false);
    await loadOrder();
  }

  function formatPrice(n) {
    return "$" + (n ?? 0).toLocaleString("es-CO");
  }

  function vuelto() {
    const received = parseInt(cashReceived.replace(/\D/g, "")) || 0;
    return received - (order?.total ?? 0);
  }

  function mixedCashNum() {
    return parseInt(mixedCash.replace(/\D/g, "")) || 0;
  }

  function mixedTransferNum() {
    return Math.max((order?.total ?? 0) - mixedCashNum(), 0);
  }

  // ── Cuentas divididas ────────────────────────────────────────────────────
  function subcuentaLabels() {
    return [...new Set(items.map((i) => i.subcuenta).filter(Boolean))];
  }

  function isSplit() {
    return subcuentaLabels().length > 1;
  }

  function subcuentaSubtotal(label) {
    return items
      .filter((i) => i.subcuenta === label)
      .reduce((acc, i) => acc + i.unit_price * i.quantity, 0);
  }

  function paymentFor(label) {
    return payments.find((p) => p.subcuenta === label);
  }

  function subVuelto(label) {
    const received =
      parseInt((subCashReceived[label] ?? "").replace(/\D/g, "")) || 0;
    return received - subcuentaSubtotal(label);
  }

  function subMixedCashNum(label) {
    return parseInt((subMixedCash[label] ?? "").replace(/\D/g, "")) || 0;
  }

  function subMixedTransferNum(label) {
    return Math.max(subcuentaSubtotal(label) - subMixedCashNum(label), 0);
  }

  async function cobrarSubcuenta(label) {
    setPayingLabel(label);
    const m = subMethod[label] ?? "efectivo";
    const amount = subcuentaSubtotal(label);
    const received =
      parseInt((subCashReceived[label] ?? "").replace(/\D/g, "")) || null;

    const { error } = await supabase.from("order_payments").insert({
      order_id: id,
      subcuenta: label,
      payment_method: m,
      amount,
      cash_received: m === "efectivo" ? received : null,
      cash_amount: m === "mixto" ? subMixedCashNum(label) : null,
      transfer_amount: m === "mixto" ? subMixedTransferNum(label) : null,
    });

    if (error) {
      alert(`Error al registrar el pago de ${label}`);
      setPayingLabel(null);
      return;
    }

    const { data: paymentsData } = await supabase
      .from("order_payments")
      .select("*")
      .eq("order_id", id);
    setPayments(paymentsData ?? []);

    const missing = subcuentaLabels().filter(
      (l) => !(paymentsData ?? []).some((p) => p.subcuenta === l),
    );

    if (missing.length === 0) {
      await supabase
        .from("orders")
        .update({
          status: "cerrado",
          payment_method: "dividido",
          closed_at: new Date().toISOString(),
        })
        .eq("id", id);
      navigate("/tomador");
      return;
    }

    setPayingLabel(null);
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
    setEditGeneralNote(order?.note ?? "");
    setEditAddress(order?.address ?? "");
    setEditCustomerName(order?.customer_name ?? "");
    setEditCustomerPhone(order?.customer_phone ?? "");
    setEditPaymentMethod(order?.payment_method ?? "efectivo");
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

  // Total edicion = items existentes + items nuevos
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
    setSavingEdit(true);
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
      // Actualizar cantidades y notas existentes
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
            order_id: id,
            product_id: original.product_id,
            quantity: delta,
            unit_price: original.unit_price,
            station: original.station,
            prep_status: "pendiente",
            note: null,
          }),
        ]),
      ]);

      // Eliminar items con cantidad 0
      await Promise.all(
        toDelete.map(([itemId]) =>
          supabase.from("order_items").delete().eq("id", itemId),
        ),
      );

      // Insertar nuevos items
      if (toInsert.length > 0) {
        const newOrderItems = toInsert.map(([productId, qty]) => {
          const p = products.find((p) => p.id === productId);
          return {
            order_id: id,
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

      // Recalcular total y nota general — si hay trabajo nuevo para la
      // cocina y el pedido ya estaba listo, vuelve a en_preparacion
      await supabase
        .from("orders")
        .update({
          total: editTotal,
          note: editGeneralNote || null,
          ...(order.type === "domicilio"
            ? {
                address: editAddress || null,
                customer_name: editCustomerName || null,
                customer_phone: editCustomerPhone || null,
                payment_method: editPaymentMethod,
              }
            : {}),
          ...(needsPrep && order.status === "listo"
            ? { status: "en_preparacion" }
            : {}),
        })
        .eq("id", id);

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
      await loadOrder();
    } catch (e) {
      alert("Error al guardar cambios");
    } finally {
      setSavingEdit(false);
    }
  }

  async function registrarPago() {
    setSaving(true);
    const received = parseInt(cashReceived.replace(/\D/g, "")) || null;
    const { error } = await supabase
      .from("orders")
      .update({
        status: "cerrado",
        payment_method: method,
        cash_received: method === "efectivo" ? received : null,
        cash_amount: method === "mixto" ? mixedCashNum() : null,
        transfer_amount: method === "mixto" ? mixedTransferNum() : null,
        closed_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) {
      alert("Error al registrar pago");
      setSaving(false);
      return;
    }
    navigate("/tomador");
  }

  async function marcarPrepagado() {
    setSaving(true);
    const received = parseInt(cashReceived.replace(/\D/g, "")) || null;
    const payload = {
      prepaid: true,
      payment_method: method,
      cash_received: method === "efectivo" ? received : null,
      cash_amount: method === "mixto" ? mixedCashNum() : null,
      transfer_amount: method === "mixto" ? mixedTransferNum() : null,
    };
    const { error } = await supabase
      .from("orders")
      .update(payload)
      .eq("id", id);
    setSaving(false);
    if (error) {
      alert("Error al guardar el pago");
      return;
    }
    setOrder((prev) => ({ ...prev, ...payload }));
    setShowPrepaidPicker(false);
  }

  async function desmarcarPrepagado() {
    const payload = {
      prepaid: false,
      payment_method: null,
      cash_received: null,
      cash_amount: null,
      transfer_amount: null,
    };
    const { error } = await supabase
      .from("orders")
      .update(payload)
      .eq("id", id);
    if (error) {
      alert("Error al actualizar");
      return;
    }
    setOrder((prev) => ({ ...prev, ...payload }));
  }

  async function cerrarPrepagado() {
    setSaving(true);
    const { error } = await supabase
      .from("orders")
      .update({ status: "cerrado", closed_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      alert("Error al cerrar el pedido");
      setSaving(false);
      return;
    }
    navigate("/tomador");
  }

  async function cerrarDomicilioEntregado() {
    setSaving(true);
    const { error } = await supabase
      .from("orders")
      .update({ status: "cerrado", closed_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      alert("Error al cerrar el pedido");
      setSaving(false);
      return;
    }
    navigate("/tomador");
  }

  if (loading)
    return (
      <div style={s.loadWrap}>
        <p style={s.loadTxt}>Cargando pedido...</p>
      </div>
    );
  if (!order)
    return (
      <div style={s.loadWrap}>
        <p style={s.loadTxt}>Pedido no encontrado</p>
      </div>
    );

  const statusInfo = STATUS_LABEL[order.status] ?? STATUS_LABEL.abierto;
  const orderLabel =
    order.type === "mesa"
      ? order.tables?.name
      : order.type === "para_llevar"
        ? "Para llevar"
        : "Domicilio";
  const canEdit =
    order.status !== "cerrado" &&
    order.status !== "entregado" &&
    order.status !== "en_reparto";
  const hasChanges =
    Object.values(editQtys).some((q, i) => q !== items[i]?.quantity) ||
    Object.values(newItems).some((q) => q > 0);

  return (
    <div style={s.page}>
      <div style={s.topbar}>
        <div style={s.topLeft}>
          <button style={s.backBtn} onClick={() => navigate("/tomador")}>
            ←
          </button>
          <div>
            <p style={s.title}>
              {orderLabel} · Pedido #{id.slice(-4).toUpperCase()}
            </p>
            <p style={s.sub}>
              {new Date(order.created_at).toLocaleTimeString("es-CO", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {canEdit && !editMode && order.type === "mesa" && (
            <button style={s.editBtn} onClick={openMesaChanger}>
              <SwapIcon /> Mesa
            </button>
          )}
          {canEdit && !editMode && (
            <button style={s.editBtn} onClick={openEdit}>
              <EditIcon /> Editar
            </button>
          )}
          <div
            style={{
              ...s.pill,
              backgroundColor: statusInfo.bg,
              color: statusInfo.color,
            }}
          >
            {statusInfo.label}
          </div>
        </div>
      </div>

      {showMesaChanger && (
        <div style={s.mesaChangerBox}>
          <div style={s.mesaChangerHeader}>
            <p style={s.mesaChangerTitle}>Cambiar a que mesa?</p>
            <button
              style={s.mesaChangerClose}
              onClick={() => setShowMesaChanger(false)}
              aria-label="Cerrar"
            >
              <CloseIcon />
            </button>
          </div>
          {freeTables.length === 0 ? (
            <p style={s.emptyMesaTxt}>No hay mesas libres en este momento</p>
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

      <div style={s.steps}>
        <div style={{ ...s.stepDot, backgroundColor: c.accent }} />
        <div style={{ ...s.stepLine, backgroundColor: c.accent }} />
        <div style={{ ...s.stepDot, backgroundColor: c.accent }} />
        <div style={{ ...s.stepLine, backgroundColor: c.border }} />
        <div style={{ ...s.stepDot, backgroundColor: c.borderStrong }} />
      </div>

      <div style={s.body}>
        {/* ── MODO EDICION ── */}
        {editMode ? (
          <div style={s.editBox}>
            <p style={s.editTitle}>Editando pedido</p>
            <p style={s.editSub}>
              Ajusta cantidades y notas · Pon 0 para eliminar · Agrega
              productos nuevos
            </p>

            {/* Items existentes */}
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
                            [item.id]: (prev[item.id] ?? item.quantity) + 1,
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

            {/* Items nuevos agregados */}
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

            {/* Boton agregar productos */}
            <button
              style={{ ...s.addProdBtn, marginTop: 8 }}
              onClick={() => setShowAddProducts(!showAddProducts)}
            >
              {showAddProducts
                ? "▲ Ocultar productos"
                : "+ Agregar producto al pedido"}
            </button>

            {/* Selector de productos */}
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
                        color: catFilter === cat.value ? c.accent : c.inkSoft,
                        fontWeight: catFilter === cat.value ? 600 : 400,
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

            <p style={{ ...s.sectionLabel, marginTop: 10 }}>
              Nota general del pedido
            </p>
            <textarea
              style={s.generalNoteTextarea}
              placeholder="Nota general del pedido (opcional)..."
              value={editGeneralNote}
              onChange={(e) => setEditGeneralNote(e.target.value)}
              rows={2}
            />

            {order.type === "domicilio" && (
              <>
                <p style={{ ...s.sectionLabel, marginTop: 10 }}>
                  Datos de domicilio
                </p>
                <input
                  style={s.cashInput}
                  placeholder="Direccion de entrega..."
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                />
                <input
                  style={s.cashInput}
                  placeholder="Nombre del cliente..."
                  value={editCustomerName}
                  onChange={(e) => setEditCustomerName(e.target.value)}
                />
                <input
                  style={s.cashInput}
                  placeholder="Telefono del cliente..."
                  type="tel"
                  value={editCustomerPhone}
                  onChange={(e) => setEditCustomerPhone(e.target.value)}
                />
                <p style={s.sectionLabel}>Medio de pago</p>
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
              <button style={{ ...s.btnGhost, flex: 1 }} onClick={cancelEdit}>
                Cancelar
              </button>
              <button
                style={{
                  ...s.btnPrimary,
                  flex: 2,
                  opacity: savingEdit ? 0.7 : 1,
                }}
                disabled={
                  savingEdit || Object.values(editQtys).every((q) => q === 0)
                }
                onClick={saveEdit}
              >
                {savingEdit ? "Guardando..." : "Guardar cambios"}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* ── VISTA NORMAL ── */}
            <div style={s.resumenBox}>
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
                <span>{formatPrice(order.total)}</span>
              </div>
            </div>

            {order.status !== "cerrado" &&
              order.status !== "entregado" &&
              order.status !== "en_reparto" &&
              !isSplit() && (
                <div
                  style={{
                    ...s.prepaidBox,
                    backgroundColor: order.prepaid ? c.successSoft : c.bgMuted,
                  }}
                >
                  {order.prepaid ? (
                    <div style={s.prepaidRow}>
                      <div>
                        <p style={{ ...s.prepaidTitle, color: c.success }}>
                          ✓ Ya pagado ·{" "}
                          {order.payment_method === "efectivo"
                            ? "Efectivo"
                            : order.payment_method === "mixto"
                              ? "Mixto"
                              : "Transferencia"}
                        </p>
                        <p style={s.prepaidDesc}>
                          Se cerrara con este medio de pago cuando termines.
                        </p>
                      </div>
                      <button
                        style={s.prepaidUndoBtn}
                        onClick={desmarcarPrepagado}
                      >
                        Deshacer
                      </button>
                    </div>
                  ) : showPrepaidPicker ? (
                    <>
                      <p style={s.sectionLabel}>Como te pagaron?</p>
                      <div style={s.methodRow}>
                        {["efectivo", "transferencia", "mixto"].map((m) => (
                          <button
                            key={m}
                            style={{
                              ...s.methodBtn,
                              backgroundColor:
                                method === m ? c.successSoft : "#FFF",
                              borderColor:
                                method === m ? c.success : c.border,
                              color: method === m ? c.success : c.inkSoft,
                              fontWeight: method === m ? 600 : 400,
                            }}
                            onClick={() => setMethod(m)}
                          >
                            {m === "efectivo"
                              ? "$ Efectivo"
                              : m === "transferencia"
                                ? "⇄ Transferencia"
                                : "◐ Mixto"}
                          </button>
                        ))}
                      </div>

                      {method === "efectivo" && (
                        <>
                          <input
                            style={s.cashInput}
                            placeholder="Efectivo recibido: $0"
                            value={cashReceived}
                            onChange={(e) => setCashReceived(e.target.value)}
                            type="number"
                          />
                          {cashReceived !== "" && vuelto() >= 0 && (
                            <div style={s.vueltoBox}>
                              <span style={s.vueltoLabel}>Vuelto</span>
                              <span style={s.vueltoVal}>
                                {formatPrice(vuelto())}
                              </span>
                            </div>
                          )}
                          {cashReceived !== "" && vuelto() < 0 && (
                            <div
                              style={{
                                ...s.vueltoBox,
                                backgroundColor: c.dangerSoft,
                              }}
                            >
                              <span
                                style={{ ...s.vueltoLabel, color: c.danger }}
                              >
                                Falta
                              </span>
                              <span
                                style={{ ...s.vueltoVal, color: c.danger }}
                              >
                                {formatPrice(Math.abs(vuelto()))}
                              </span>
                            </div>
                          )}
                        </>
                      )}

                      {method === "mixto" && (
                        <>
                          <input
                            style={s.cashInput}
                            placeholder="Monto en efectivo: $0"
                            value={mixedCash}
                            onChange={(e) => setMixedCash(e.target.value)}
                            type="number"
                          />
                          {mixedCashNum() > order.total ? (
                            <div
                              style={{
                                ...s.vueltoBox,
                                backgroundColor: c.dangerSoft,
                              }}
                            >
                              <span
                                style={{ ...s.vueltoLabel, color: c.danger }}
                              >
                                El efectivo supera el total
                              </span>
                            </div>
                          ) : (
                            <div style={s.vueltoBox}>
                              <span style={s.vueltoLabel}>Transferencia</span>
                              <span style={s.vueltoVal}>
                                {formatPrice(mixedTransferNum())}
                              </span>
                            </div>
                          )}
                        </>
                      )}

                      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                        <button
                          style={{ ...s.btnGhost, flex: 1 }}
                          onClick={() => setShowPrepaidPicker(false)}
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
                            saving ||
                            (method === "efectivo" && vuelto() < 0) ||
                            (method === "mixto" &&
                              (mixedCash === "" ||
                                mixedCashNum() > order.total))
                          }
                          onClick={marcarPrepagado}
                        >
                          {saving ? "Guardando..." : "Confirmar pago"}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div
                      style={s.prepaidRow}
                      onClick={() => setShowPrepaidPicker(true)}
                    >
                      <div>
                        <p style={s.prepaidTitle}>Ya me pagaron este pedido?</p>
                        <p style={s.prepaidDesc}>
                          Registra el medio de pago para no volver a cobrar al
                          cerrar.
                        </p>
                      </div>
                      <span style={s.prepaidArrow}>›</span>
                    </div>
                  )}
                </div>
              )}

            {order.note && (
              <div style={s.noteBox}>
                <span style={s.noteLabel}>Nota: </span>
                {order.note}
              </div>
            )}

            {order.type === "domicilio" && (
              <div style={s.noteBox}>
                {order.address && (
                  <p style={{ margin: "0 0 4px" }}>
                    <span style={s.noteLabel}>Direccion: </span>
                    {order.address}
                  </p>
                )}
                {order.customer_name && (
                  <p style={{ margin: "0 0 4px" }}>
                    <span style={s.noteLabel}>Cliente: </span>
                    {order.customer_name}
                  </p>
                )}
                {order.customer_phone && (
                  <p style={{ margin: "0 0 4px" }}>
                    <span style={s.noteLabel}>Telefono: </span>
                    {order.customer_phone}
                  </p>
                )}
                {order.payment_method && (
                  <p style={{ margin: 0 }}>
                    <span style={s.noteLabel}>Medio de pago: </span>
                    {order.payment_method === "efectivo"
                      ? "Efectivo"
                      : order.payment_method === "mixto"
                        ? "Mixto"
                        : "Transferencia"}
                  </p>
                )}
              </div>
            )}

            {order.status === "cerrado" && (
              <div style={s.closedBox}>
                <p style={s.closedTxt}>
                  Pedido cerrado ·{" "}
                  {order.payment_method === "dividido"
                    ? "cuenta dividida"
                    : order.payment_method}
                </p>
                {order.payment_method === "efectivo" && order.cash_received && (
                  <p style={s.closedSub}>
                    Recibido: {formatPrice(order.cash_received)} · Vuelto:{" "}
                    {formatPrice(order.cash_received - order.total)}
                  </p>
                )}
                {order.payment_method === "mixto" && (
                  <p style={s.closedSub}>
                    Efectivo: {formatPrice(order.cash_amount)} ·
                    Transferencia: {formatPrice(order.transfer_amount)}
                  </p>
                )}
                {order.payment_method === "dividido" &&
                  payments.map((p) => (
                    <p key={p.id} style={s.closedSub}>
                      {p.subcuenta}: {formatPrice(p.amount)} ·{" "}
                      {p.payment_method === "mixto"
                        ? `mixto (efvo ${formatPrice(p.cash_amount)} / transf ${formatPrice(p.transfer_amount)})`
                        : p.payment_method}
                    </p>
                  ))}
              </div>
            )}

            {order.status === "entregado" && (
              <>
                <div style={s.divider} />
                <div style={s.closedBox}>
                  <p style={s.closedTxt}>Pedido entregado</p>
                  <p style={s.closedSub}>
                    Medio de pago:{" "}
                    {order.payment_method === "efectivo"
                      ? "Efectivo"
                      : order.payment_method === "mixto"
                        ? "Mixto"
                        : "Transferencia"}
                  </p>
                </div>
                <button
                  style={{
                    ...s.btnPrimary,
                    opacity: saving ? 0.7 : 1,
                    cursor: saving ? "not-allowed" : "pointer",
                  }}
                  disabled={saving}
                  onClick={cerrarDomicilioEntregado}
                >
                  {saving ? "Cerrando..." : "Cerrar pedido"}
                </button>
              </>
            )}

            {order.status !== "cerrado" &&
              order.status !== "entregado" &&
              order.status !== "en_reparto" && (
              <>
                <div style={s.divider} />

                {order.prepaid && !isSplit() ? (
                  <>
                    <div style={s.closedBox}>
                      <p style={s.closedTxt}>
                        Ya pagado ·{" "}
                        {order.payment_method === "efectivo"
                          ? "Efectivo"
                          : order.payment_method === "mixto"
                            ? "Mixto"
                            : "Transferencia"}
                      </p>
                      {order.payment_method === "efectivo" &&
                        order.cash_received && (
                          <p style={s.closedSub}>
                            Recibido: {formatPrice(order.cash_received)} ·
                            Vuelto:{" "}
                            {formatPrice(order.cash_received - order.total)}
                          </p>
                        )}
                      {order.payment_method === "mixto" && (
                        <p style={s.closedSub}>
                          Efectivo: {formatPrice(order.cash_amount)} ·
                          Transferencia: {formatPrice(order.transfer_amount)}
                        </p>
                      )}
                    </div>
                    <button
                      style={{
                        ...s.btnPrimary,
                        opacity: saving ? 0.7 : 1,
                        cursor: saving ? "not-allowed" : "pointer",
                      }}
                      disabled={saving}
                      onClick={cerrarPrepagado}
                    >
                      {saving ? "Cerrando..." : "Cerrar pedido"}
                    </button>
                  </>
                ) : isSplit() ? (
                  <>
                    <p style={s.sectionLabel}>Cobrar por cuenta</p>
                    {subcuentaLabels().map((label) => {
                      const paid = paymentFor(label);
                      const subtotal = subcuentaSubtotal(label);
                      const m = subMethod[label] ?? "efectivo";

                      if (paid)
                        return (
                          <div key={label} style={s.subPaidBox}>
                            <span>
                              {label} · {formatPrice(subtotal)}
                            </span>
                            <span style={s.subPaidTag}>
                              ✓{" "}
                              {paid.payment_method === "mixto"
                                ? "mixto"
                                : paid.payment_method}
                            </span>
                          </div>
                        );

                      return (
                        <div key={label} style={s.subPayCard}>
                          <div style={s.subPayHeader}>
                            <span style={s.subPayLabel}>{label}</span>
                            <span style={s.subPayTotal}>
                              {formatPrice(subtotal)}
                            </span>
                          </div>
                          <div style={s.methodRow}>
                            {["efectivo", "transferencia", "mixto"].map((mm) => (
                              <button
                                key={mm}
                                style={{
                                  ...s.methodBtn,
                                  backgroundColor:
                                    m === mm ? c.successSoft : "#FFF",
                                  borderColor:
                                    m === mm ? c.success : c.border,
                                  color: m === mm ? c.success : c.inkSoft,
                                  fontWeight: m === mm ? 600 : 400,
                                }}
                                onClick={() =>
                                  setSubMethod((prev) => ({
                                    ...prev,
                                    [label]: mm,
                                  }))
                                }
                              >
                                {mm === "efectivo"
                                  ? "$ Efectivo"
                                  : mm === "transferencia"
                                    ? "⇄ Transferencia"
                                    : "◐ Mixto"}
                              </button>
                            ))}
                          </div>

                          {m === "efectivo" && (
                            <>
                              <input
                                style={s.cashInput}
                                placeholder="Efectivo recibido: $0"
                                type="number"
                                value={subCashReceived[label] ?? ""}
                                onChange={(e) =>
                                  setSubCashReceived((prev) => ({
                                    ...prev,
                                    [label]: e.target.value,
                                  }))
                                }
                              />
                              {(subCashReceived[label] ?? "") !== "" &&
                                subVuelto(label) >= 0 && (
                                  <div style={s.vueltoBox}>
                                    <span style={s.vueltoLabel}>Vuelto</span>
                                    <span style={s.vueltoVal}>
                                      {formatPrice(subVuelto(label))}
                                    </span>
                                  </div>
                                )}
                              {(subCashReceived[label] ?? "") !== "" &&
                                subVuelto(label) < 0 && (
                                  <div
                                    style={{
                                      ...s.vueltoBox,
                                      backgroundColor: c.dangerSoft,
                                    }}
                                  >
                                    <span
                                      style={{
                                        ...s.vueltoLabel,
                                        color: c.danger,
                                      }}
                                    >
                                      Falta
                                    </span>
                                    <span
                                      style={{
                                        ...s.vueltoVal,
                                        color: c.danger,
                                      }}
                                    >
                                      {formatPrice(Math.abs(subVuelto(label)))}
                                    </span>
                                  </div>
                                )}
                            </>
                          )}

                          {m === "mixto" && (
                            <>
                              <input
                                style={s.cashInput}
                                placeholder="Monto en efectivo: $0"
                                type="number"
                                value={subMixedCash[label] ?? ""}
                                onChange={(e) =>
                                  setSubMixedCash((prev) => ({
                                    ...prev,
                                    [label]: e.target.value,
                                  }))
                                }
                              />
                              {subMixedCashNum(label) > subtotal ? (
                                <div
                                  style={{
                                    ...s.vueltoBox,
                                    backgroundColor: c.dangerSoft,
                                  }}
                                >
                                  <span
                                    style={{
                                      ...s.vueltoLabel,
                                      color: c.danger,
                                    }}
                                  >
                                    El efectivo supera el total de esta cuenta
                                  </span>
                                </div>
                              ) : (
                                <div style={s.vueltoBox}>
                                  <span style={s.vueltoLabel}>
                                    Transferencia
                                  </span>
                                  <span style={s.vueltoVal}>
                                    {formatPrice(subMixedTransferNum(label))}
                                  </span>
                                </div>
                              )}
                            </>
                          )}

                          <button
                            style={{
                              ...s.btnPrimary,
                              opacity: payingLabel ? 0.7 : 1,
                              cursor: payingLabel ? "not-allowed" : "pointer",
                            }}
                            disabled={
                              payingLabel !== null ||
                              (m === "efectivo" && subVuelto(label) < 0) ||
                              (m === "mixto" &&
                                ((subMixedCash[label] ?? "") === "" ||
                                  subMixedCashNum(label) > subtotal))
                            }
                            onClick={() => cobrarSubcuenta(label)}
                          >
                            {payingLabel === label
                              ? "Registrando..."
                              : `Cobrar ${label}`}
                          </button>
                        </div>
                      );
                    })}
                  </>
                ) : (
                  <>
                    <p style={s.sectionLabel}>Forma de pago</p>
                    <div style={s.methodRow}>
                      {["efectivo", "transferencia", "mixto"].map((m) => (
                        <button
                          key={m}
                          style={{
                            ...s.methodBtn,
                            backgroundColor: method === m ? c.successSoft : "#FFF",
                            borderColor: method === m ? c.success : c.border,
                            color: method === m ? c.success : c.inkSoft,
                            fontWeight: method === m ? 600 : 400,
                          }}
                          onClick={() => setMethod(m)}
                        >
                          {m === "efectivo"
                            ? "$ Efectivo"
                            : m === "transferencia"
                              ? "⇄ Transferencia"
                              : "◐ Mixto"}
                        </button>
                      ))}
                    </div>

                    {method === "efectivo" && (
                      <>
                        <input
                          style={s.cashInput}
                          placeholder="Efectivo recibido: $0"
                          value={cashReceived}
                          onChange={(e) => setCashReceived(e.target.value)}
                          type="number"
                        />
                        {cashReceived !== "" && vuelto() >= 0 && (
                          <div style={s.vueltoBox}>
                            <span style={s.vueltoLabel}>Vuelto</span>
                            <span style={s.vueltoVal}>
                              {formatPrice(vuelto())}
                            </span>
                          </div>
                        )}
                        {cashReceived !== "" && vuelto() < 0 && (
                          <div
                            style={{ ...s.vueltoBox, backgroundColor: c.dangerSoft }}
                          >
                            <span style={{ ...s.vueltoLabel, color: c.danger }}>
                              Falta
                            </span>
                            <span style={{ ...s.vueltoVal, color: c.danger }}>
                              {formatPrice(Math.abs(vuelto()))}
                            </span>
                          </div>
                        )}
                      </>
                    )}

                    {method === "mixto" && (
                      <>
                        <input
                          style={s.cashInput}
                          placeholder="Monto en efectivo: $0"
                          value={mixedCash}
                          onChange={(e) => setMixedCash(e.target.value)}
                          type="number"
                        />
                        {mixedCashNum() > order.total ? (
                          <div
                            style={{ ...s.vueltoBox, backgroundColor: c.dangerSoft }}
                          >
                            <span style={{ ...s.vueltoLabel, color: c.danger }}>
                              El efectivo supera el total
                            </span>
                          </div>
                        ) : (
                          <div style={s.vueltoBox}>
                            <span style={s.vueltoLabel}>Transferencia</span>
                            <span style={s.vueltoVal}>
                              {formatPrice(mixedTransferNum())}
                            </span>
                          </div>
                        )}
                      </>
                    )}

                    <button
                      style={{
                        ...s.btnPrimary,
                        opacity: saving ? 0.7 : 1,
                        cursor: saving ? "not-allowed" : "pointer",
                      }}
                      disabled={
                        saving ||
                        (method === "efectivo" && vuelto() < 0) ||
                        (method === "mixto" &&
                          (mixedCash === "" || mixedCashNum() > order.total))
                      }
                      onClick={registrarPago}
                    >
                      {saving ? "Registrando..." : "Registrar pago y cerrar"}
                    </button>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const s = {
  page: {
    minHeight: "100vh",
    backgroundColor: c.bg,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  loadWrap: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100vh",
  },
  loadTxt: { fontSize: 16, color: c.inkSoft },
  topbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 16px",
    backgroundColor: "#FFF",
    borderBottom: `0.5px solid ${c.border}`,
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
  title: { fontSize: 16, fontWeight: 600, color: c.ink, margin: "0 0 2px" },
  sub: { fontSize: 13, color: c.inkSoft, margin: 0 },
  pill: {
    fontSize: 13,
    fontWeight: 500,
    padding: "3px 10px",
    borderRadius: 20,
  },
  editBtn: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    fontSize: 15,
    fontWeight: 600,
    color: c.warn,
    backgroundColor: c.warnSoft,
    border: `1px solid ${c.warnBorder}`,
    borderRadius: 20,
    padding: "7px 13px",
    cursor: "pointer",
    fontFamily: theme.font,
  },
  mesaChangerBox: {
    backgroundColor: "#FFF",
    borderBottom: `0.5px solid ${c.border}`,
    padding: 14,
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
    width: 30,
    height: 30,
    background: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: 9,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: c.inkSoft,
    cursor: "pointer",
    padding: 0,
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
  steps: {
    display: "flex",
    alignItems: "center",
    padding: "8px 16px",
    backgroundColor: c.bgMuted,
    borderBottom: `0.5px solid ${c.border}`,
  },
  stepDot: { width: 8, height: 8, borderRadius: "50%", flexShrink: 0 },
  stepLine: { flex: 1, height: 1, backgroundColor: c.border },
  body: { padding: 16 },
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
  resumenBox: {
    backgroundColor: c.bgMuted,
    borderRadius: 8,
    padding: "12px 14px",
    marginBottom: 10,
  },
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
  itemRight: { textAlign: "right" },
  itemPrice: {
    fontSize: 15,
    fontWeight: 500,
    color: c.ink,
    margin: "0 0 2px",
  },
  itemStatus: { fontSize: 12, margin: 0 },
  qtyCtrl: { display: "flex", alignItems: "center", gap: 10, marginRight: 10 },
  qtyBtn: {
    width: 38,
    height: 38,
    borderRadius: "50%",
    backgroundColor: c.bgMuted,
    border: `1.5px solid ${c.border}`,
    fontSize: 20,
    fontWeight: 700,
    color: c.ink,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: theme.font,
    padding: 0,
  },
  qtyNum: { fontSize: 19, fontWeight: 800, color: c.ink, minWidth: 24, textAlign: "center" },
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
    marginBottom: 10,
    fontStyle: "italic",
  },
  noteLabel: { fontWeight: 500, fontStyle: "normal" },
  closedBox: {
    backgroundColor: c.successSoft,
    borderRadius: 8,
    padding: "10px 14px",
    marginBottom: 10,
  },
  closedTxt: {
    fontSize: 15,
    fontWeight: 500,
    color: c.success,
    margin: "0 0 2px",
    textTransform: "capitalize",
  },
  closedSub: { fontSize: 14, color: c.success, margin: 0 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: 500,
    color: c.inkSoft,
    marginBottom: 8,
  },
  prepaidBox: {
    borderRadius: 8,
    padding: "10px 12px",
    marginBottom: 10,
  },
  prepaidRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    cursor: "pointer",
  },
  prepaidTitle: { fontSize: 15, fontWeight: 500, margin: "0 0 2px" },
  prepaidDesc: { fontSize: 13, color: c.inkFaint, margin: 0 },
  prepaidArrow: { fontSize: 20, color: c.inkFaint },
  prepaidUndoBtn: {
    fontSize: 13,
    fontWeight: 500,
    color: c.inkSoft,
    background: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderRadius: 20,
    padding: "5px 10px",
    cursor: "pointer",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    flexShrink: 0,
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
  methodRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: 8,
    marginBottom: 12,
  },
  subPayCard: {
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: "10px 12px",
    marginBottom: 10,
    backgroundColor: "#FFF",
  },
  subPayHeader: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 15,
    fontWeight: 600,
    color: c.ink,
    marginBottom: 8,
  },
  subPayLabel: { color: c.ink },
  subPayTotal: { color: c.ink },
  subPaidBox: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 12px",
    marginBottom: 8,
    backgroundColor: c.successSoft,
    borderRadius: 8,
    fontSize: 15,
    color: c.success,
  },
  subPaidTag: { fontWeight: 600, textTransform: "capitalize" },
  methodBtn: {
    border: "0.5px solid",
    borderRadius: 8,
    padding: "12px 8px",
    fontSize: 14,
    cursor: "pointer",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  cashInput: {
    width: "100%",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: "10px 12px",
    fontSize: 16,
    color: c.ink,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    backgroundColor: "#FFF",
    marginBottom: 8,
    boxSizing: "border-box",
  },
  vueltoBox: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: c.successSoft,
    borderRadius: 8,
    padding: "10px 14px",
    marginBottom: 12,
  },
  vueltoLabel: { fontSize: 15, fontWeight: 500, color: c.success },
  vueltoVal: { fontSize: 18, fontWeight: 600, color: c.success },
  btnPrimary: {
    width: "100%",
    padding: 14,
    backgroundColor: c.accent,
    color: "#FFFFFF",
    border: "none",
    borderRadius: 10,
    fontSize: 16,
    fontWeight: 700,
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
};
