// ARCHIVO: src/pages/admin/Reportes.jsx

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

const c = theme.color;

function bogotaHour(dateStr) {
  const h = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Bogota",
    hour: "2-digit",
    hour12: false,
  }).format(new Date(dateStr));
  return parseInt(h, 10) % 24;
}

function hourLabel(h) {
  return `${String(h).padStart(2, "0")}:00`;
}

function bogotaDateStr(dateStr) {
  return new Date(dateStr).toLocaleDateString("en-CA", {
    timeZone: "America/Bogota",
  });
}

// Supabase corta cualquier consulta en 1000 filas por defecto — esto pagina
// hasta traer todo, para reportes de periodos con mucho volumen.
async function fetchAllPaginated(buildQuery) {
  const pageSize = 1000;
  let from = 0;
  let all = [];
  while (true) {
    const { data } = await buildQuery(from, from + pageSize - 1);
    if (!data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

export default function Reportes() {
  const navigate = useNavigate();
  const todayStr = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Bogota",
  });
  const [tab, setTab] = useState("hoy");
  const [histTab, setHistTab] = useState("semana");
  const [statsTab, setStatsTab] = useState("semana");
  const [viewDate, setViewDate] = useState(todayStr);
  const [stats, setStats] = useState(null);
  const [orders, setOrders] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [history, setHistory] = useState([]);
  const [statsData, setStatsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingStats, setLoadingStats] = useState(false);
  const [closing, setClosing] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [dayAlreadyClosed, setDayAlreadyClosed] = useState(false);
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [statsDesde, setStatsDesde] = useState("");
  const [statsHasta, setStatsHasta] = useState("");
  const [statsCat, setStatsCat] = useState("todas");
  const [missingDays, setMissingDays] = useState([]);
  const [loadingMissing, setLoadingMissing] = useState(false);
  const [domTab, setDomTab] = useState("semana");
  const [domDesde, setDomDesde] = useState("");
  const [domHasta, setDomHasta] = useState("");
  const [domiciliosData, setDomiciliosData] = useState(null);
  const [loadingDomicilios, setLoadingDomicilios] = useState(false);
  const [cajaTab, setCajaTab] = useState("semana");
  const [cajaDesde, setCajaDesde] = useState("");
  const [cajaHasta, setCajaHasta] = useState("");
  const [cajaSessions, setCajaSessions] = useState([]);
  const [loadingCaja, setLoadingCaja] = useState(false);

  async function loadDay(dateStr) {
    setLoading(true);
    const [{ data: ordersData }, { data: summary }] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "*, tables(name), order_items(quantity, unit_price, products(name))",
        )
        .eq("status", "cerrado")
        .gte("closed_at", dateStr + "T00:00:00")
        .lte("closed_at", dateStr + "T23:59:59")
        .order("closed_at", { ascending: false }),
      supabase
        .from("daily_summaries")
        .select("*")
        .eq("date", dateStr)
        .maybeSingle(),
    ]);
    setDayAlreadyClosed(!!summary?.exported);
    const data = ordersData ?? [];
    setOrders(data);

    // Pedidos con cuenta dividida: el desglose vive en order_payments, no en las
    // columnas de orders, asi que hay que traerlo aparte para no perder esa plata
    // de los totales del dia.
    const splitOrderIds = data
      .filter((o) => o.payment_method === "dividido")
      .map((o) => o.id);
    let splitPayments = [];
    if (splitOrderIds.length > 0) {
      const { data: paymentsData } = await supabase
        .from("order_payments")
        .select("*")
        .in("order_id", splitOrderIds);
      splitPayments = paymentsData ?? [];
    }

    const total = data.reduce((a, o) => a + (o.total ?? 0), 0);
    const cash =
      data.reduce((a, o) => {
        if (o.payment_method === "efectivo") return a + (o.total ?? 0);
        if (o.payment_method === "mixto") return a + (o.cash_amount ?? 0);
        return a;
      }, 0) +
      splitPayments.reduce((a, p) => {
        if (p.payment_method === "efectivo") return a + p.amount;
        if (p.payment_method === "mixto") return a + (p.cash_amount ?? 0);
        return a;
      }, 0);
    const transfer =
      data.reduce((a, o) => {
        if (o.payment_method === "transferencia") return a + (o.total ?? 0);
        if (o.payment_method === "mixto") return a + (o.transfer_amount ?? 0);
        return a;
      }, 0) +
      splitPayments.reduce((a, p) => {
        if (p.payment_method === "transferencia") return a + p.amount;
        if (p.payment_method === "mixto") return a + (p.transfer_amount ?? 0);
        return a;
      }, 0);
    const byType = { mesa: 0, para_llevar: 0, domicilio: 0 };
    for (const o of data) {
      if (byType[o.type] !== undefined) byType[o.type] += o.total ?? 0;
    }

    const hourlyMap = {};
    for (const o of data) {
      const h = bogotaHour(o.closed_at);
      hourlyMap[h] = (hourlyMap[h] ?? 0) + (o.total ?? 0);
    }
    const hourly = Object.entries(hourlyMap)
      .map(([hour, total]) => ({ hour: parseInt(hour, 10), total }))
      .sort((a, b) => a.hour - b.hour);

    setStats({
      total,
      orders: data.length,
      cash,
      transfer,
      avg: data.length > 0 ? Math.round(total / data.length) : 0,
      byType,
      hourly,
    });
    const prodMap = {};
    for (const order of data) {
      for (const item of order.order_items ?? []) {
        const name = item.products?.name ?? "Desconocido";
        prodMap[name] = (prodMap[name] ?? 0) + item.quantity;
      }
    }
    const sorted = Object.entries(prodMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, qty]) => ({ name, qty }));
    setTopProducts(sorted);
    setLoading(false);
  }

  async function fetchAllClosedOrders() {
    return fetchAllPaginated((from, to) =>
      supabase
        .from("orders")
        .select("closed_at, total")
        .eq("status", "cerrado")
        .order("closed_at", { ascending: true })
        .range(from, to),
    );
  }

  async function loadMissingDays() {
    setLoadingMissing(true);
    const [closedOrders, { data: summaries }] = await Promise.all([
      fetchAllClosedOrders(),
      supabase.from("daily_summaries").select("date"),
    ]);
    const closedDates = new Set((summaries ?? []).map((s) => s.date));
    const byDate = {};
    for (const o of closedOrders ?? []) {
      if (!o.closed_at) continue;
      const d = bogotaDateStr(o.closed_at);
      if (closedDates.has(d)) continue;
      if (!byDate[d]) byDate[d] = { date: d, orders: 0, total: 0 };
      byDate[d].orders += 1;
      byDate[d].total += o.total ?? 0;
    }
    setMissingDays(Object.values(byDate).sort((a, b) => (a.date < b.date ? -1 : 1)));
    setLoadingMissing(false);
  }

  async function loadHistory() {
    const today = new Date();
    let fromStr, toStr;

    if (histTab === "semana") {
      const from = new Date(today);
      from.setDate(today.getDate() - 7);
      fromStr = from.toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      toStr = today.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    } else if (histTab === "mes") {
      const from = new Date(today);
      from.setDate(1);
      fromStr = from.toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      toStr = today.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    } else {
      // personalizado
      if (!fechaDesde || !fechaHasta) return;
      fromStr = fechaDesde;
      toStr = fechaHasta;
    }

    const { data } = await supabase
      .from("daily_summaries")
      .select("*")
      .gte("date", fromStr)
      .lte("date", toStr)
      .order("date", { ascending: false });
    setHistory(data ?? []);
  }

  async function loadEstadisticas() {
    setLoadingStats(true);
    const today = new Date();
    let from, fromStr, toStr;

    if (statsTab === "hoy") {
      fromStr = todayStr;
      toStr = todayStr;
    } else if (statsTab === "semana") {
      from = new Date(today);
      from.setDate(today.getDate() - 7);
      fromStr = from.toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      toStr = today.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    } else if (statsTab === "mes") {
      from = new Date(today);
      from.setDate(1);
      fromStr = from.toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      toStr = today.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    } else {
      // personalizado
      if (!statsDesde || !statsHasta) {
        setLoadingStats(false);
        return;
      }
      fromStr = statsDesde;
      toStr = statsHasta;
    }

    // Cargar items, pedidos cerrados y gastos en paralelo, paginando para no
    // cortar en 1000 filas. Los pedidos se traen aparte (no solo order_items)
    // porque la forma de pago (efectivo/transferencia/mixto) vive en orders.
    const [itemsData, ordersData, expensesData] = await Promise.all([
      fetchAllPaginated((from, to) =>
        supabase
          .from("order_items")
          .select(
            "quantity, unit_price, station, products(name, category), orders!inner(status, closed_at, type)",
          )
          .eq("orders.status", "cerrado")
          .gte("orders.closed_at", fromStr + "T00:00:00")
          .lte("orders.closed_at", toStr + "T23:59:59")
          .range(from, to),
      ),
      fetchAllPaginated((from, to) =>
        supabase
          .from("orders")
          .select("id, total, payment_method, cash_amount, transfer_amount")
          .eq("status", "cerrado")
          .gte("closed_at", fromStr + "T00:00:00")
          .lte("closed_at", toStr + "T23:59:59")
          .range(from, to),
      ),
      fetchAllPaginated((from, to) =>
        supabase
          .from("expenses")
          .select("amount, category, description, quantity, expense_items(name), measurement_units(name)")
          .gte("date", fromStr)
          .lte("date", toStr)
          .range(from, to),
      ),
    ]);

    if (!itemsData) {
      setLoadingStats(false);
      return;
    }

    // Ingresos por forma de pago — mismo criterio que el tab "Hoy": los
    // pedidos divididos guardan su desglose en order_payments, no en orders.
    const orders = ordersData ?? [];
    const splitOrderIds = orders
      .filter((o) => o.payment_method === "dividido")
      .map((o) => o.id);
    let splitPayments = [];
    if (splitOrderIds.length > 0) {
      const { data: paymentsData } = await supabase
        .from("order_payments")
        .select("*")
        .in("order_id", splitOrderIds);
      splitPayments = paymentsData ?? [];
    }
    const cashIngresos =
      orders.reduce((a, o) => {
        if (o.payment_method === "efectivo") return a + (o.total ?? 0);
        if (o.payment_method === "mixto") return a + (o.cash_amount ?? 0);
        return a;
      }, 0) +
      splitPayments.reduce((a, p) => {
        if (p.payment_method === "efectivo") return a + p.amount;
        if (p.payment_method === "mixto") return a + (p.cash_amount ?? 0);
        return a;
      }, 0);
    const transferIngresos =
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

    // Agrupar por producto
    const prodMap = {};
    let totalIngresos = 0;
    let totalUnidades = 0;
    const typeMap = { mesa: 0, para_llevar: 0, domicilio: 0 };
    const hourlyMap = {};

    for (const item of itemsData) {
      const name = item.products?.name ?? "Desconocido";
      const category = item.products?.category ?? "otro";
      const station = item.station;
      const qty = item.quantity;
      const ingreso = item.unit_price * qty;
      if (!prodMap[name])
        prodMap[name] = { name, category, station, qty: 0, ingreso: 0 };
      prodMap[name].qty += qty;
      prodMap[name].ingreso += ingreso;
      totalIngresos += ingreso;
      totalUnidades += qty;

      const type = item.orders?.type;
      if (typeMap[type] !== undefined) typeMap[type] += ingreso;

      const h = bogotaHour(item.orders?.closed_at);
      hourlyMap[h] = (hourlyMap[h] ?? 0) + ingreso;
    }

    const ranking = Object.values(prodMap).sort((a, b) => b.qty - a.qty);
    const hourly = Object.entries(hourlyMap)
      .map(([hour, total]) => ({ hour: parseInt(hour, 10), total }))
      .sort((a, b) => a.hour - b.hour);

    // Por categoria ventas
    const catMap = {};
    for (const p of ranking) {
      if (!catMap[p.category]) catMap[p.category] = { qty: 0, ingreso: 0 };
      catMap[p.category].qty += p.qty;
      catMap[p.category].ingreso += p.ingreso;
    }

    // Gastos
    const totalGastos = (expensesData ?? []).reduce(
      (a, e) => a + (e.amount ?? 0),
      0,
    );
    const gastosPorCat = {};
    const gastosPorItem = {};
    // Cantidad acumulada por insumo (solo si todos sus registros usan la
    // misma unidad — mezclar kg con unidades no se puede sumar directo).
    const gastosPorItemQty = {};
    for (const e of expensesData ?? []) {
      gastosPorCat[e.category] = (gastosPorCat[e.category] ?? 0) + e.amount;
      // Agrupa por el insumo del catalogo (estable), no por el texto libre de
      // la descripcion — dos compras del mismo insumo con una nota distinta
      // ("1,2 kg" vs "1,2 kilos") antes quedaban como lineas separadas.
      const label = e.expense_items?.name || e.description || "Sin descripcion";
      if (!gastosPorItem[e.category]) gastosPorItem[e.category] = {};
      gastosPorItem[e.category][label] =
        (gastosPorItem[e.category][label] ?? 0) + e.amount;

      if (e.quantity != null) {
        if (!gastosPorItemQty[e.category]) gastosPorItemQty[e.category] = {};
        const unitName = e.measurement_units?.name ?? "";
        const bucket = gastosPorItemQty[e.category][label];
        if (!bucket) {
          gastosPorItemQty[e.category][label] = { qty: e.quantity, unit: unitName, mixed: false };
        } else if (bucket.unit === unitName) {
          bucket.qty += e.quantity;
        } else {
          bucket.mixed = true;
        }
      }
    }

    const utilidad = totalIngresos - totalGastos;

    setStatsData({
      ranking,
      totalIngresos,
      totalUnidades,
      catMap,
      typeMap,
      hourly,
      totalGastos,
      gastosPorCat,
      gastosPorItem,
      gastosPorItemQty,
      utilidad,
      periodo: statsTab,
      cashIngresos,
      transferIngresos,
      fromStr,
      toStr,
    });
    setLoadingStats(false);
  }

  async function loadDomicilios() {
    setLoadingDomicilios(true);
    const today = new Date();
    let from, fromStr, toStr;

    if (domTab === "semana") {
      from = new Date(today);
      from.setDate(today.getDate() - 7);
      fromStr = from.toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      toStr = today.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    } else if (domTab === "mes") {
      from = new Date(today);
      from.setDate(1);
      fromStr = from.toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      toStr = today.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    } else {
      // personalizado
      if (!domDesde || !domHasta) {
        setLoadingDomicilios(false);
        return;
      }
      fromStr = domDesde;
      toStr = domHasta;
    }

    // Los "domicilios" son items de producto (DOMICILIO 3K, 4K, ...) dentro del
    // pedido, no un cargo aparte — el pago al domiciliario es el precio de ese item.
    const { data } = await supabase
      .from("order_items")
      .select(
        `
        quantity, unit_price,
        products!inner(name),
        orders!inner(id, status, closed_at, type, delivered_by, domiciliario:users!orders_delivered_by_fkey(name))
      `,
      )
      .eq("orders.status", "cerrado")
      .eq("orders.type", "domicilio")
      .gte("orders.closed_at", fromStr + "T00:00:00")
      .lte("orders.closed_at", toStr + "T23:59:59")
      .ilike("products.name", "domicilio%");

    const grouped = {};
    for (const item of data ?? []) {
      const key = item.orders?.delivered_by ?? "sin_asignar";
      const name = item.orders?.domiciliario?.name ?? "Sin asignar";
      const amount = item.unit_price * item.quantity;
      if (!grouped[key]) grouped[key] = { name, count: 0, total: 0, orders: [] };
      grouped[key].count += 1;
      grouped[key].total += amount;
      grouped[key].orders.push({
        orderId: item.orders.id,
        amount,
        closedAt: item.orders.closed_at,
      });
    }

    const list = Object.values(grouped).sort((a, b) => b.total - a.total);
    setDomiciliosData({
      list,
      totalDeliveries: list.reduce((a, p) => a + p.count, 0),
      totalToPay: list.reduce((a, p) => a + p.total, 0),
    });
    setLoadingDomicilios(false);
  }

  // Aperturas y cierres de caja del tomador (modulo "fase de prueba",
  // agregado 2026-10-22) — cada fila de cash_sessions es un dia.
  async function loadCajaHistorial() {
    setLoadingCaja(true);
    const today = new Date();
    let from, fromStr, toStr;

    if (cajaTab === "semana") {
      from = new Date(today);
      from.setDate(today.getDate() - 7);
      fromStr = from.toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      toStr = today.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    } else if (cajaTab === "mes") {
      from = new Date(today);
      from.setDate(1);
      fromStr = from.toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      toStr = today.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    } else {
      // personalizado
      if (!cajaDesde || !cajaHasta) {
        setLoadingCaja(false);
        return;
      }
      fromStr = cajaDesde;
      toStr = cajaHasta;
    }

    const { data } = await supabase
      .from("cash_sessions")
      .select(
        "*, opened_by_user:users!cash_sessions_opened_by_fkey(name), closed_by_user:users!cash_sessions_closed_by_fkey(name), cash_session_domiciliarios(*, users(name))",
      )
      .gte("date", fromStr)
      .lte("date", toStr)
      .order("date", { ascending: false });

    setCajaSessions(data ?? []);
    setLoadingCaja(false);
  }

  // eslint-disable-next-line
  useEffect(() => {
    // eslint-disable-next-line
    loadDay(viewDate);
  }, [viewDate]);

  // eslint-disable-next-line
  useEffect(() => {
    // eslint-disable-next-line
    loadMissingDays();
  }, []);

  // eslint-disable-next-line
  useEffect(() => {
    // eslint-disable-next-line
    if (tab === "historico") loadHistory();
  }, [tab, histTab, fechaDesde, fechaHasta]);

  // eslint-disable-next-line
  useEffect(() => {
    // eslint-disable-next-line
    if (tab === "estadisticas") loadEstadisticas();
  }, [tab, statsTab, statsDesde, statsHasta]);

  // eslint-disable-next-line
  useEffect(() => {
    // eslint-disable-next-line
    if (tab === "domicilios") loadDomicilios();
  }, [tab, domTab, domDesde, domHasta]);

  // eslint-disable-next-line
  useEffect(() => {
    // eslint-disable-next-line
    if (tab === "caja") loadCajaHistorial();
  }, [tab, cajaTab, cajaDesde, cajaHasta]);

  async function cerrarDia() {
    setClosing(true);
    const { error } = await supabase.from("daily_summaries").upsert(
      {
        date: viewDate,
        total: stats.total,
        orders_count: stats.orders,
        cash_total: stats.cash,
        transfer_total: stats.transfer,
        exported: true,
        closed_at: new Date().toISOString(),
      },
      { onConflict: "date" },
    );
    if (error) {
      alert("Error al cerrar el dia");
      setClosing(false);
      return;
    }
    setDayAlreadyClosed(true);
    setShowConfirm(false);
    setClosing(false);
    await loadMissingDays();
    alert("Dia cerrado correctamente.");
  }

  function formatPrice(n) {
    return "$" + (n ?? 0).toLocaleString("es-CO");
  }
  function formatDate(dateStr) {
    return new Date(dateStr + "T12:00:00").toLocaleDateString("es-CO", {
      weekday: "long",
      day: "numeric",
      month: "short",
    });
  }
  function formatDateShort(dateStr) {
    return new Date(dateStr + "T12:00:00").toLocaleDateString("es-CO", {
      day: "numeric",
      month: "short",
    });
  }
  function formatTime(dateStr) {
    if (!dateStr) return "";
    return new Date(dateStr).toLocaleTimeString("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const CAT_LABEL = {
    sandwich: "Sándwiches",
    granizado: "Granizados",
    adicion: "Adiciones",
  };
  const CAT_COLOR = {
    sandwich: c.accent,
    granizado: c.teal,
    adicion: c.warn,
  };
  const TYPE_LABEL = {
    mesa: "Mesa",
    para_llevar: "Para llevar",
    domicilio: "Domicilio",
  };
  const TYPE_COLOR = {
    mesa: c.accent,
    para_llevar: c.warn,
    domicilio: c.teal,
  };
  const GASTO_LABEL = {
    materia_prima: "Materia prima",
    servicios: "Servicios",
    arriendo: "Arriendo",
    nomina: "Nómina",
    otro: "Otro",
  };
  const GASTO_COLOR = {
    materia_prima: c.accent,
    servicios: c.teal,
    arriendo: c.warn,
    nomina: c.indigo,
    otro: c.inkSoft,
  };

  const maxQty = topProducts[0]?.qty ?? 1;
  const filteredRanking =
    statsCat === "todas"
      ? (statsData?.ranking ?? [])
      : (statsData?.ranking ?? []).filter((p) => p.category === statsCat);
  const maxRankQty = filteredRanking[0]?.qty ?? 1;
  const maxHourlyToday = Math.max(...(stats?.hourly?.map((h) => h.total) ?? [1]), 1);
  const maxHourlyStats = Math.max(
    ...(statsData?.hourly?.map((h) => h.total) ?? [1]),
    1,
  );

  return (
    <div style={s.page}>
      <div style={s.topbar}>
        <div style={s.topLeft}>
          <button style={s.backBtn} onClick={() => navigate("/admin")}>
            ←
          </button>
          <div>
            <p style={s.title}>Reportes</p>
            <p style={s.sub}>
              {new Date().toLocaleDateString("es-CO", {
                weekday: "long",
                day: "numeric",
                month: "short",
              })}
            </p>
          </div>
        </div>
        {dayAlreadyClosed && <span style={s.closedBadge}>Dia cerrado</span>}
      </div>

      <div style={s.tabs}>
        {[
          ["hoy", "Hoy"],
          ["historico", "Histórico"],
          ["estadisticas", "Estadísticas"],
          ["domicilios", "Domicilios"],
          ["caja", "Caja"],
        ].map(([val, lbl]) => (
          <button
            key={val}
            style={{
              ...s.tab,
              backgroundColor: tab === val ? c.accentSoft : "#FFF",
              borderColor: tab === val ? c.accent : c.border,
              color: tab === val ? c.accent : c.inkSoft,
              fontWeight: tab === val ? 600 : 400,
            }}
            onClick={() => setTab(val)}
          >
            {lbl}
          </button>
        ))}
      </div>
      {/* Selector de fechas — solo cuando es personalizado */}
      {histTab === "personalizado" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <div>
            <p style={{ fontSize: 13, color: c.inkSoft, margin: "0 0 4px" }}>
              Desde
            </p>
            <input
              type="date"
              style={s.dateInput}
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
            />
          </div>
          <div>
            <p style={{ fontSize: 13, color: c.inkSoft, margin: "0 0 4px" }}>
              Hasta
            </p>
            <input
              type="date"
              style={s.dateInput}
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* ── TAB HOY ── */}
      {tab === "hoy" && (
        <div style={s.body}>
          <div style={s.dateBarHoy}>
            <input
              type="date"
              style={s.dateInput}
              value={viewDate}
              max={todayStr}
              onChange={(e) => setViewDate(e.target.value)}
            />
          </div>

          {viewDate !== todayStr && (
            <div style={s.viewingPastBox}>
              <span style={s.viewingPastTxt}>
                Viendo: {formatDate(viewDate)}
              </span>
              <button
                style={s.backToTodayBtn}
                onClick={() => setViewDate(todayStr)}
              >
                ‹ Volver a hoy
              </button>
            </div>
          )}

          {viewDate === todayStr && !loadingMissing && missingDays.length > 0 && (
            <div style={s.missingBox}>
              <p style={s.missingTitle}>
                ⚠ Tienes {missingDays.length} día
                {missingDays.length !== 1 ? "s" : ""} sin cerrar
              </p>
              <div style={s.missingList}>
                {missingDays.map((d) => (
                  <button
                    key={d.date}
                    style={s.missingRow}
                    onClick={() => setViewDate(d.date)}
                  >
                    <span>{formatDate(d.date)}</span>
                    <span style={s.missingMeta}>
                      {d.orders} pedidos · {formatPrice(d.total)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <p style={s.loadTxt}>Calculando...</p>
          ) : (
            <>
              <div style={s.statsGrid}>
                <div style={s.statCard}>
                  <p style={s.statLabel}>Total vendido</p>
                  <p style={s.statVal}>{formatPrice(stats.total)}</p>
                  <p style={s.statSub}>{stats.orders} pedidos</p>
                </div>
                <div style={s.statCard}>
                  <p style={s.statLabel}>Ticket promedio</p>
                  <p style={s.statVal}>{formatPrice(stats.avg)}</p>
                  <p style={s.statSub}>por pedido</p>
                </div>
                <div style={s.statCard}>
                  <p style={s.statLabel}>Efectivo</p>
                  <p style={s.statVal}>{formatPrice(stats.cash)}</p>
                  <p style={s.statSub}>
                    {stats.total > 0
                      ? Math.round((stats.cash / stats.total) * 100)
                      : 0}
                    %
                  </p>
                </div>
                <div style={s.statCard}>
                  <p style={s.statLabel}>Transferencia</p>
                  <p style={s.statVal}>{formatPrice(stats.transfer)}</p>
                  <p style={s.statSub}>
                    {stats.total > 0
                      ? Math.round((stats.transfer / stats.total) * 100)
                      : 0}
                    %
                  </p>
                </div>
              </div>
              {stats.total > 0 && (
                <div style={s.barWrap}>
                  <div style={s.barLabels}>
                    <span style={{ color: c.success, fontSize: 13 }}>
                      Efectivo {Math.round((stats.cash / stats.total) * 100)}%
                    </span>
                    <span style={{ color: c.accent, fontSize: 13 }}>
                      Transferencia{" "}
                      {Math.round((stats.transfer / stats.total) * 100)}%
                    </span>
                  </div>
                  <div style={s.barTrack}>
                    <div
                      style={{
                        ...s.barFill,
                        width: `${Math.round((stats.cash / stats.total) * 100)}%`,
                        backgroundColor: c.success,
                      }}
                    />
                    <div
                      style={{
                        ...s.barFill,
                        width: `${Math.round((stats.transfer / stats.total) * 100)}%`,
                        backgroundColor: c.accent,
                      }}
                    />
                  </div>
                </div>
              )}
              {topProducts.length > 0 && (
                <>
                  <div style={s.divider} />
                  <p style={s.sectionLabel}>Más vendidos hoy</p>
                  <div style={s.rankList}>
                    {topProducts.map((p, i) => (
                      <div key={p.name} style={s.rankRow}>
                        <span style={s.rankNum}>{i + 1}</span>
                        <span style={s.rankName}>{p.name}</span>
                        <div style={s.rankBarWrap}>
                          <div
                            style={{
                              ...s.rankBar,
                              width: `${Math.round((p.qty / maxQty) * 100)}%`,
                            }}
                          />
                        </div>
                        <span style={s.rankQty}>{p.qty} uds</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {stats.total > 0 && (
                <>
                  <div style={s.divider} />
                  <p style={s.sectionLabel}>Ventas por tipo de pedido</p>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      marginBottom: 4,
                    }}
                  >
                    {Object.entries(stats.byType)
                      .filter(([, amount]) => amount > 0)
                      .map(([type, amount]) => (
                        <div key={type} style={s.catRow}>
                          <div
                            style={{
                              ...s.catDot,
                              backgroundColor: TYPE_COLOR[type] ?? c.inkFaint,
                            }}
                          />
                          <span style={s.catName}>
                            {TYPE_LABEL[type] ?? type}
                          </span>
                          <span style={s.catIngreso}>
                            {formatPrice(amount)}
                          </span>
                        </div>
                      ))}
                  </div>
                </>
              )}
              {stats.hourly.length > 0 && (
                <>
                  <div style={s.divider} />
                  <p style={s.sectionLabel}>Ventas por hora</p>
                  <div style={s.rankList}>
                    {stats.hourly.map((h) => (
                      <div key={h.hour} style={s.rankRow}>
                        <span style={s.hourLabel}>{hourLabel(h.hour)}</span>
                        <div style={s.rankBarWrap}>
                          <div
                            style={{
                              ...s.rankBar,
                              width: `${Math.round((h.total / maxHourlyToday) * 100)}%`,
                            }}
                          />
                        </div>
                        <span style={s.rankQty}>{formatPrice(h.total)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {orders.length > 0 && (
                <>
                  <div style={s.divider} />
                  <p style={s.sectionLabel}>Pedidos del día</p>
                  <div style={s.orderList}>
                    {orders.map((order) => (
                      <div key={order.id} style={s.orderRow}>
                        <div>
                          <p style={s.orderTitle}>
                            {order.type === "mesa"
                              ? order.tables?.name
                              : order.type === "para_llevar"
                                ? "Para llevar"
                                : "Domicilio"}{" "}
                            · #{order.id.slice(-4).toUpperCase()}
                          </p>
                          <p style={s.orderMeta}>
                            {order.payment_method === "mixto"
                              ? `mixto (efvo ${formatPrice(order.cash_amount)} / transf ${formatPrice(order.transfer_amount)})`
                              : order.payment_method === "dividido"
                                ? "cuenta dividida"
                                : order.payment_method}{" "}
                            · {order.order_items?.length ?? 0} items
                          </p>
                        </div>
                        <p style={s.orderTotal}>{formatPrice(order.total)}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <div style={s.divider} />
              {dayAlreadyClosed ? (
                <div style={s.closedBox}>
                  <p style={s.closedTxt}>✓ Día cerrado correctamente</p>
                  <p style={s.closedSub}>El resumen fue guardado.</p>
                  <button
                    style={s.btnRecalcular}
                    onClick={() => setShowConfirm(true)}
                  >
                    ↻ Recalcular y volver a cerrar
                  </button>
                </div>
              ) : (
                <button
                  style={s.btnCierre}
                  onClick={() => setShowConfirm(true)}
                >
                  Cerrar día y guardar resumen →
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* ── TAB HISTORICO ── */}
      {tab === "historico" && (
        <div style={s.body}>
          <div style={s.histTabs}>
            {[
              ["semana", "Semana"],
              ["mes", "Mes"],
              ["personalizado", "Personalizado"],
            ].map(([val, lbl]) => (
              <button
                key={val}
                style={{
                  ...s.histTab,
                  backgroundColor: histTab === val ? c.accentSoft : "#FFF",
                  borderColor: histTab === val ? c.accent : c.border,
                  color: histTab === val ? c.accent : c.inkSoft,
                  fontWeight: histTab === val ? 600 : 400,
                }}
                onClick={() => setHistTab(val)}
              >
                {lbl}
              </button>
            ))}
          </div>
          {history.length === 0 ? (
            <p style={s.loadTxt}>No hay días cerrados en este período</p>
          ) : (
            <>
              <p style={s.sectionLabel}>Tendencia</p>
              <div style={{ ...s.rankList, marginBottom: 4 }}>
                {[...history].reverse().map((day) => (
                  <div key={day.id} style={s.rankRow}>
                    <span style={s.histTrendLabel}>
                      {new Date(day.date + "T12:00:00").toLocaleDateString(
                        "es-CO",
                        { weekday: "short", day: "numeric" },
                      )}
                    </span>
                    <div style={s.rankBarWrap}>
                      <div
                        style={{
                          ...s.rankBar,
                          width: `${Math.round(
                            (day.total /
                              Math.max(...history.map((d) => d.total), 1)) *
                              100,
                          )}%`,
                        }}
                      />
                    </div>
                    <span style={s.rankQty}>{formatPrice(day.total)}</span>
                  </div>
                ))}
              </div>
              <div style={s.divider} />
              {history.map((day) => (
                <div
                  key={day.id}
                  style={s.histRow}
                  onClick={() => {
                    setViewDate(day.date);
                    setTab("hoy");
                  }}
                >
                  <div>
                    <p style={s.histDate}>{formatDate(day.date)}</p>
                    <p style={s.histMeta}>
                      {day.orders_count} pedidos · cerrado
                    </p>
                  </div>
                  <div style={s.histRight}>
                    <p style={s.histTotal}>{formatPrice(day.total)}</p>
                    <span style={s.histArrow}>›</span>
                  </div>
                </div>
              ))}
              <div style={s.divider} />
              <div style={s.summaryCard}>
                <p style={s.statLabel}>
                  Total {histTab === "semana" ? "semana" : "mes"}
                </p>
                <p style={{ ...s.statVal, fontSize: 22 }}>
                  {formatPrice(history.reduce((a, d) => a + d.total, 0))}
                </p>
                <p style={s.statSub}>
                  {history.reduce((a, d) => a + d.orders_count, 0)} pedidos ·{" "}
                  {history.length} días cerrados
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── TAB ESTADISTICAS ── */}
      {tab === "estadisticas" && (
        <div style={s.body}>
          <div style={s.histTabs}>
            {[
              ["hoy", "Hoy"],
              ["semana", "Esta semana"],
              ["mes", "Este mes"],
              ["personalizado", "Personalizado"],
            ].map(([val, lbl]) => (
              <button
                key={val}
                style={{
                  ...s.histTab,
                  backgroundColor: statsTab === val ? c.accentSoft : "#FFF",
                  borderColor: statsTab === val ? c.accent : c.border,
                  color: statsTab === val ? c.accent : c.inkSoft,
                  fontWeight: statsTab === val ? 600 : 400,
                }}
                onClick={() => setStatsTab(val)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {statsTab === "personalizado" && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div>
                <p
                  style={{ fontSize: 13, color: c.inkSoft, margin: "0 0 4px" }}
                >
                  Desde
                </p>
                <input
                  type="date"
                  style={s.dateInput}
                  value={statsDesde}
                  onChange={(e) => setStatsDesde(e.target.value)}
                />
              </div>
              <div>
                <p
                  style={{ fontSize: 13, color: c.inkSoft, margin: "0 0 4px" }}
                >
                  Hasta
                </p>
                <input
                  type="date"
                  style={s.dateInput}
                  value={statsHasta}
                  onChange={(e) => setStatsHasta(e.target.value)}
                />
              </div>
            </div>
          )}

          {loadingStats ? (
            <p style={s.loadTxt}>Calculando estadísticas...</p>
          ) : !statsData || statsData.ranking.length === 0 ? (
            <p style={s.loadTxt}>No hay datos para este período</p>
          ) : (
            <>
              {/* ── PERIODO CONSULTADO ── */}
              <div style={s.periodBox}>
                <p style={s.periodLabel}>Período consultado</p>
                <p style={s.periodValue}>
                  {statsData.fromStr === statsData.toStr
                    ? formatDate(statsData.fromStr)
                    : `${formatDateShort(statsData.fromStr)} – ${formatDateShort(statsData.toStr)}`}
                </p>
              </div>

              {/* ── INGRESOS POR FORMA DE PAGO ── */}
              <p style={s.sectionLabel}>Ingresos por forma de pago</p>
              <div style={s.finGrid}>
                <div style={{ ...s.finCard, borderLeftColor: c.success }}>
                  <p style={s.statLabel}>Efectivo</p>
                  <p style={{ ...s.statVal, fontSize: 18, color: c.success }}>
                    {formatPrice(statsData.cashIngresos)}
                  </p>
                  <p style={s.statSub}>
                    {statsData.totalIngresos > 0
                      ? Math.round(
                          (statsData.cashIngresos / statsData.totalIngresos) *
                            100,
                        )
                      : 0}
                    % del total
                  </p>
                </div>
                <div style={{ ...s.finCard, borderLeftColor: c.info }}>
                  <p style={s.statLabel}>Transferencia</p>
                  <p style={{ ...s.statVal, fontSize: 18, color: c.info }}>
                    {formatPrice(statsData.transferIngresos)}
                  </p>
                  <p style={s.statSub}>
                    {statsData.totalIngresos > 0
                      ? Math.round(
                          (statsData.transferIngresos /
                            statsData.totalIngresos) *
                            100,
                        )
                      : 0}
                    % del total
                  </p>
                </div>
              </div>
              {statsData.totalIngresos > 0 && (
                <div style={{ ...s.barTrack, height: 8, marginBottom: 16 }}>
                  <div
                    style={{
                      ...s.barFill,
                      width: `${Math.round((statsData.cashIngresos / statsData.totalIngresos) * 100)}%`,
                      backgroundColor: c.success,
                    }}
                  />
                  <div
                    style={{
                      ...s.barFill,
                      width: `${Math.round((statsData.transferIngresos / statsData.totalIngresos) * 100)}%`,
                      backgroundColor: c.info,
                    }}
                  />
                </div>
              )}

              <div style={s.divider} />

              {/* ── INGRESOS vs GASTOS vs UTILIDAD ── */}
              <p style={s.sectionLabel}>Resumen financiero</p>
              <div style={s.finGrid}>
                <div style={{ ...s.finCard, borderLeftColor: c.success }}>
                  <p style={s.statLabel}>Ingresos</p>
                  <p style={{ ...s.statVal, fontSize: 18, color: c.success }}>
                    {formatPrice(statsData.totalIngresos)}
                  </p>
                  <p style={s.statSub}>
                    {statsData.totalUnidades} uds vendidas
                  </p>
                </div>
                <div style={{ ...s.finCard, borderLeftColor: c.danger }}>
                  <p style={s.statLabel}>Gastos</p>
                  <p style={{ ...s.statVal, fontSize: 18, color: c.danger }}>
                    {formatPrice(statsData.totalGastos)}
                  </p>
                  <p style={s.statSub}>registrados</p>
                </div>
              </div>

              {/* Utilidad */}
              <div
                style={{
                  ...s.utilCard,
                  backgroundColor:
                    statsData.utilidad >= 0 ? c.successSoft : c.dangerSoft,
                  borderColor: statsData.utilidad >= 0 ? c.success : c.danger,
                }}
              >
                <div>
                  <p
                    style={{
                      ...s.statLabel,
                      color: statsData.utilidad >= 0 ? c.success : c.danger,
                    }}
                  >
                    {statsData.utilidad >= 0
                      ? "✓ Utilidad estimada"
                      : "⚠ Pérdida estimada"}
                  </p>
                  <p
                    style={{
                      fontSize: 12,
                      color: statsData.utilidad >= 0 ? c.success : c.danger,
                      margin: 0,
                    }}
                  >
                    Ingresos − Gastos registrados
                  </p>
                </div>
                <p
                  style={{
                    fontSize: 22,
                    fontWeight: 700,
                    color: statsData.utilidad >= 0 ? c.success : c.danger,
                    margin: 0,
                  }}
                >
                  {formatPrice(Math.abs(statsData.utilidad))}
                </p>
              </div>

              {/* Barra ingresos vs gastos */}
              {statsData.totalIngresos > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ fontSize: 13, color: c.success }}>
                      Ingresos{" "}
                      {Math.round(
                        (statsData.totalIngresos /
                          (statsData.totalIngresos + statsData.totalGastos)) *
                          100,
                      )}
                      %
                    </span>
                    <span style={{ fontSize: 13, color: c.danger }}>
                      Gastos{" "}
                      {Math.round(
                        (statsData.totalGastos /
                          (statsData.totalIngresos + statsData.totalGastos)) *
                          100,
                      )}
                      %
                    </span>
                  </div>
                  <div style={{ ...s.barTrack, height: 10 }}>
                    <div
                      style={{
                        ...s.barFill,
                        width: `${Math.round((statsData.totalIngresos / (statsData.totalIngresos + statsData.totalGastos)) * 100)}%`,
                        backgroundColor: c.success,
                      }}
                    />
                    <div
                      style={{
                        ...s.barFill,
                        width: `${Math.round((statsData.totalGastos / (statsData.totalIngresos + statsData.totalGastos)) * 100)}%`,
                        backgroundColor: c.danger,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Gastos por categoria */}
              {statsData.totalGastos > 0 && (
                <>
                  <div style={s.divider} />
                  <p style={s.sectionLabel}>Gastos por categoría</p>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      marginBottom: 12,
                    }}
                  >
                    {Object.entries(statsData.gastosPorCat).map(
                      ([cat, amount]) => (
                        <div key={cat}>
                          <div style={s.catRow}>
                            <div
                              style={{
                                ...s.catDot,
                                backgroundColor: GASTO_COLOR[cat] ?? c.inkFaint,
                              }}
                            />
                            <span style={s.catName}>
                              {GASTO_LABEL[cat] ?? cat}
                            </span>
                            <span
                              style={{
                                fontSize: 14,
                                fontWeight: 500,
                                color: c.danger,
                              }}
                            >
                              {formatPrice(amount)}
                            </span>
                          </div>
                          <div style={s.gastoItemList}>
                            {Object.entries(statsData.gastosPorItem[cat] ?? {})
                              .sort((a, b) => b[1] - a[1])
                              .map(([item, itemAmount]) => {
                                const qty = statsData.gastosPorItemQty?.[cat]?.[item];
                                return (
                                  <div key={item} style={s.gastoItemRow}>
                                    <span>
                                      {item}
                                      {qty && !qty.mixed && (
                                        <span style={{ color: c.inkFaint }}>
                                          {" "}
                                          · {qty.qty.toLocaleString("es-CO")} {qty.unit}
                                        </span>
                                      )}
                                    </span>
                                    <span>{formatPrice(itemAmount)}</span>
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                </>
              )}

              {/* Ventas por categoria */}
              <div style={s.divider} />
              <p style={s.sectionLabel}>Ventas por categoría</p>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  marginBottom: 12,
                }}
              >
                {Object.entries(statsData.catMap).map(([cat, data]) => (
                  <div key={cat} style={s.catRow}>
                    <div
                      style={{
                        ...s.catDot,
                        backgroundColor: CAT_COLOR[cat] ?? c.inkFaint,
                      }}
                    />
                    <span style={s.catName}>{CAT_LABEL[cat] ?? cat}</span>
                    <span style={s.catQty}>{data.qty} uds</span>
                    <span style={s.catIngreso}>
                      {formatPrice(data.ingreso)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Ventas por tipo de pedido */}
              <div style={s.divider} />
              <p style={s.sectionLabel}>Ventas por tipo de pedido</p>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  marginBottom: 12,
                }}
              >
                {Object.entries(statsData.typeMap)
                  .filter(([, amount]) => amount > 0)
                  .map(([type, amount]) => (
                    <div key={type} style={s.catRow}>
                      <div
                        style={{
                          ...s.catDot,
                          backgroundColor: TYPE_COLOR[type] ?? c.inkFaint,
                        }}
                      />
                      <span style={s.catName}>{TYPE_LABEL[type] ?? type}</span>
                      <span style={s.catIngreso}>{formatPrice(amount)}</span>
                    </div>
                  ))}
              </div>

              {/* Ventas por hora */}
              {statsData.hourly.length > 0 && (
                <>
                  <div style={s.divider} />
                  <p style={s.sectionLabel}>Ventas por hora</p>
                  <div style={{ ...s.rankList, marginBottom: 12 }}>
                    {statsData.hourly.map((h) => (
                      <div key={h.hour} style={s.rankRow}>
                        <span style={s.hourLabel}>{hourLabel(h.hour)}</span>
                        <div style={s.rankBarWrap}>
                          <div
                            style={{
                              ...s.rankBar,
                              width: `${Math.round((h.total / maxHourlyStats) * 100)}%`,
                            }}
                          />
                        </div>
                        <span style={s.rankQty}>{formatPrice(h.total)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Ranking productos */}
              <div style={s.divider} />
              <p style={s.sectionLabel}>Ranking de productos</p>
              <div style={{ ...s.histTabs, marginBottom: 10 }}>
                {[["todas", "Todas"], ...Object.entries(CAT_LABEL)].map(
                  ([val, lbl]) => (
                    <button
                      key={val}
                      style={{
                        ...s.histTab,
                        backgroundColor:
                          statsCat === val ? c.accentSoft : "#FFF",
                        borderColor: statsCat === val ? c.accent : c.border,
                        color: statsCat === val ? c.accent : c.inkSoft,
                        fontWeight: statsCat === val ? 600 : 400,
                      }}
                      onClick={() => setStatsCat(val)}
                    >
                      {lbl}
                    </button>
                  ),
                )}
              </div>
              {filteredRanking.length === 0 ? (
                <p style={{ ...s.loadTxt, marginBottom: 12 }}>
                  No hay ventas de esta categoría en este período
                </p>
              ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                {filteredRanking.map((p, i) => (
                  <div key={p.name} style={s.statProdRow}>
                    <div style={s.statProdTop}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <span style={{ ...s.rankNum, fontSize: 14 }}>
                          {i + 1}
                        </span>
                        <span style={s.statProdName}>{p.name}</span>
                      </div>
                      <span style={s.statProdQty}>{p.qty} uds</span>
                    </div>
                    <div style={s.statBarTrack}>
                      <div
                        style={{
                          ...s.statBarFill,
                          width: `${Math.round((p.qty / maxRankQty) * 100)}%`,
                          backgroundColor: CAT_COLOR[p.category] ?? c.accent,
                        }}
                      />
                    </div>
                    <div style={s.statProdBottom}>
                      <span style={{ ...s.catName, fontSize: 12 }}>
                        {CAT_LABEL[p.category] ?? p.category}
                      </span>
                      <span
                        style={{
                          fontSize: 13,
                          color: c.success,
                          fontWeight: 500,
                        }}
                      >
                        {formatPrice(p.ingreso)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              )}

              {/* Tabla completa */}
              <div style={s.divider} />
              <p style={s.sectionLabel}>
                Tabla completa
                {statsCat !== "todas" && ` — ${CAT_LABEL[statsCat] ?? statsCat}`}
              </p>
              <div style={s.tabla}>
                <div style={s.tablaHeader}>
                  <span style={{ flex: 1 }}>Producto</span>
                  <span style={{ minWidth: 50, textAlign: "right" }}>Uds</span>
                  <span style={{ minWidth: 80, textAlign: "right" }}>
                    Ingresos
                  </span>
                </div>
                {filteredRanking.map((p) => (
                  <div key={p.name} style={s.tablaRow}>
                    <span style={{ flex: 1, fontSize: 14, color: c.ink }}>
                      {p.name}
                    </span>
                    <span
                      style={{
                        minWidth: 50,
                        textAlign: "right",
                        fontSize: 14,
                        fontWeight: 500,
                        color: c.ink,
                      }}
                    >
                      {p.qty}
                    </span>
                    <span
                      style={{
                        minWidth: 80,
                        textAlign: "right",
                        fontSize: 14,
                        color: c.success,
                        fontWeight: 500,
                      }}
                    >
                      {formatPrice(p.ingreso)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ── TAB DOMICILIOS ── */}
      {tab === "domicilios" && (
        <div style={s.body}>
          <div style={s.histTabs}>
            {[
              ["semana", "Esta semana"],
              ["mes", "Este mes"],
              ["personalizado", "Personalizado"],
            ].map(([val, lbl]) => (
              <button
                key={val}
                style={{
                  ...s.histTab,
                  backgroundColor: domTab === val ? c.accentSoft : "#FFF",
                  borderColor: domTab === val ? c.accent : c.border,
                  color: domTab === val ? c.accent : c.inkSoft,
                  fontWeight: domTab === val ? 600 : 400,
                }}
                onClick={() => setDomTab(val)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {domTab === "personalizado" && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div>
                <p style={{ fontSize: 13, color: c.inkSoft, margin: "0 0 4px" }}>
                  Desde
                </p>
                <input
                  type="date"
                  style={s.dateInput}
                  value={domDesde}
                  onChange={(e) => setDomDesde(e.target.value)}
                />
              </div>
              <div>
                <p style={{ fontSize: 13, color: c.inkSoft, margin: "0 0 4px" }}>
                  Hasta
                </p>
                <input
                  type="date"
                  style={s.dateInput}
                  value={domHasta}
                  onChange={(e) => setDomHasta(e.target.value)}
                />
              </div>
            </div>
          )}

          {loadingDomicilios ? (
            <p style={s.loadTxt}>Calculando...</p>
          ) : !domiciliosData || domiciliosData.list.length === 0 ? (
            <p style={s.loadTxt}>No hay domicilios entregados en este período</p>
          ) : (
            <>
              <div style={s.summaryCard}>
                <p style={s.statLabel}>Total a pagar</p>
                <p style={{ ...s.statVal, fontSize: 22 }}>
                  {formatPrice(domiciliosData.totalToPay)}
                </p>
                <p style={s.statSub}>
                  {domiciliosData.totalDeliveries} domicilios entregados
                </p>
              </div>

              <div style={s.divider} />
              <p style={s.sectionLabel}>Por domiciliario</p>
              <div
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
              >
                {domiciliosData.list.map((p) => (
                  <div key={p.name} style={s.domCard}>
                    <div style={s.domCardTop}>
                      <span style={s.domCardName}>{p.name}</span>
                      <span style={s.domCardTotal}>
                        {formatPrice(p.total)}
                      </span>
                    </div>
                    <p style={s.domCardMeta}>
                      {p.count} domicilio{p.count !== 1 ? "s" : ""}
                    </p>
                    <div style={s.domOrderList}>
                      {p.orders.map((o) => (
                        <div key={o.orderId} style={s.domOrderRow}>
                          <span>
                            #{o.orderId.slice(-4).toUpperCase()} ·{" "}
                            {new Date(o.closedAt).toLocaleDateString("es-CO", {
                              day: "numeric",
                              month: "short",
                            })}
                          </span>
                          <span>{formatPrice(o.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === "caja" && (
        <div style={s.body}>
          <div style={s.histTabs}>
            {[
              ["semana", "Esta semana"],
              ["mes", "Este mes"],
              ["personalizado", "Personalizado"],
            ].map(([val, lbl]) => (
              <button
                key={val}
                style={{
                  ...s.histTab,
                  backgroundColor: cajaTab === val ? c.accentSoft : "#FFF",
                  borderColor: cajaTab === val ? c.accent : c.border,
                  color: cajaTab === val ? c.accent : c.inkSoft,
                  fontWeight: cajaTab === val ? 600 : 400,
                }}
                onClick={() => setCajaTab(val)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {cajaTab === "personalizado" && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div>
                <p style={{ fontSize: 13, color: c.inkSoft, margin: "0 0 4px" }}>
                  Desde
                </p>
                <input
                  type="date"
                  style={s.dateInput}
                  value={cajaDesde}
                  onChange={(e) => setCajaDesde(e.target.value)}
                />
              </div>
              <div>
                <p style={{ fontSize: 13, color: c.inkSoft, margin: "0 0 4px" }}>
                  Hasta
                </p>
                <input
                  type="date"
                  style={s.dateInput}
                  value={cajaHasta}
                  onChange={(e) => setCajaHasta(e.target.value)}
                />
              </div>
            </div>
          )}

          {loadingCaja ? (
            <p style={s.loadTxt}>Cargando...</p>
          ) : cajaSessions.length === 0 ? (
            <p style={s.loadTxt}>No hay aperturas de caja en este período</p>
          ) : (
            (() => {
              const closedSessions = cajaSessions.filter(
                (sess) => sess.status === "cerrada",
              );
              const totalDiff = closedSessions.reduce(
                (a, sess) => a + (sess.cash_difference ?? 0),
                0,
              );
              return (
                <>
                  <div style={s.summaryCard}>
                    <p style={s.statLabel}>Diferencia acumulada del período</p>
                    <p
                      style={{
                        ...s.statVal,
                        fontSize: 22,
                        color:
                          totalDiff === 0
                            ? c.success
                            : totalDiff > 0
                              ? c.info
                              : c.danger,
                      }}
                    >
                      {totalDiff === 0
                        ? "Cuadró exacto"
                        : (totalDiff > 0 ? "+" : "−") +
                          formatPrice(Math.abs(totalDiff))}
                    </p>
                    <p style={s.statSub}>
                      {closedSessions.length} caja
                      {closedSessions.length !== 1 ? "s" : ""} cerrada
                      {closedSessions.length !== 1 ? "s" : ""} de{" "}
                      {cajaSessions.length} en el período
                    </p>
                  </div>

                  <div style={s.divider} />

                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {cajaSessions.map((sess) => (
                      <div key={sess.id} style={s.domCard}>
                        <div style={s.domCardTop}>
                          <span style={s.domCardName}>{formatDate(sess.date)}</span>
                          <span
                            style={{
                              ...s.cajaBadge,
                              backgroundColor:
                                sess.status === "cerrada"
                                  ? c.bgMuted
                                  : c.successSoft,
                              color:
                                sess.status === "cerrada" ? c.inkSoft : c.success,
                            }}
                          >
                            {sess.status === "cerrada" ? "Cerrada" : "Abierta"}
                          </span>
                        </div>
                        <p style={s.domCardMeta}>
                          Abrió {formatTime(sess.opened_at)} ·{" "}
                          {sess.opened_by_user?.name ?? "—"}
                          {sess.status === "cerrada" && (
                            <>
                              {" "}
                              · Cerró {formatTime(sess.closed_at)} ·{" "}
                              {sess.closed_by_user?.name ?? "—"}
                            </>
                          )}
                        </p>

                        <div style={s.domOrderList}>
                          <div style={s.domOrderRow}>
                            <span>Dinero inicial</span>
                            <span>{formatPrice(sess.opening_cash)}</span>
                          </div>
                          {sess.cash_session_domiciliarios &&
                          sess.cash_session_domiciliarios.length > 0 ? (
                            sess.cash_session_domiciliarios.map((dom) => (
                              <div style={s.domOrderRow} key={dom.id}>
                                <span>Base — {dom.users?.name ?? "—"}</span>
                                <span>{formatPrice(dom.base)}</span>
                              </div>
                            ))
                          ) : (
                            <div style={s.domOrderRow}>
                              <span>Base domiciliario</span>
                              <span>{formatPrice(sess.domiciliario_base)}</span>
                            </div>
                          )}
                          {sess.status === "cerrada" && (
                            <>
                              <div style={s.domOrderRow}>
                                <span>Ventas totales</span>
                                <span>{formatPrice(sess.sales_total)}</span>
                              </div>
                              <div style={s.domOrderRow}>
                                <span>— efectivo</span>
                                <span>{formatPrice(sess.sales_cash)}</span>
                              </div>
                              <div style={s.domOrderRow}>
                                <span>— transferencia</span>
                                <span>{formatPrice(sess.sales_transfer)}</span>
                              </div>
                              {sess.cash_expenses > 0 && (
                                <div style={s.domOrderRow}>
                                  <span>Gastos de caja</span>
                                  <span>−{formatPrice(sess.cash_expenses)}</span>
                                </div>
                              )}
                              {sess.cash_session_domiciliarios &&
                              sess.cash_session_domiciliarios.length > 0
                                ? sess.cash_session_domiciliarios.map(
                                    (dom) =>
                                      dom.difference !== null &&
                                      dom.difference !== 0 && (
                                        <div
                                          style={{
                                            ...s.domOrderRow,
                                            color:
                                              dom.difference > 0
                                                ? c.info
                                                : c.danger,
                                          }}
                                          key={dom.id}
                                        >
                                          <span>{dom.users?.name ?? "—"}</span>
                                          <span>
                                            {dom.difference > 0
                                              ? `devolvió +${formatPrice(dom.difference)}`
                                              : `le faltó ${formatPrice(Math.abs(dom.difference))}`}
                                          </span>
                                        </div>
                                      ),
                                  )
                                : sess.domiciliario_difference !== null &&
                                  sess.domiciliario_difference !== 0 && (
                                    <div
                                      style={{
                                        ...s.domOrderRow,
                                        color:
                                          sess.domiciliario_difference > 0
                                            ? c.info
                                            : c.danger,
                                      }}
                                    >
                                      <span>Domiciliario</span>
                                      <span>
                                        {sess.domiciliario_difference > 0
                                          ? `devolvió +${formatPrice(sess.domiciliario_difference)}`
                                          : `le faltó ${formatPrice(Math.abs(sess.domiciliario_difference))}`}
                                      </span>
                                    </div>
                                  )}
                              <div
                                style={{
                                  ...s.domOrderRow,
                                  fontWeight: 700,
                                  color: c.ink,
                                }}
                              >
                                <span>Esperado en caja</span>
                                <span>{formatPrice(sess.expected_cash)}</span>
                              </div>
                              <div
                                style={{
                                  ...s.domOrderRow,
                                  fontWeight: 700,
                                  color: c.ink,
                                }}
                              >
                                <span>Contado en caja</span>
                                <span>{formatPrice(sess.counted_cash)}</span>
                              </div>
                            </>
                          )}
                        </div>

                        {sess.status === "cerrada" && (
                          <div
                            style={{
                              ...s.cajaDiffBox,
                              backgroundColor:
                                sess.cash_difference === 0
                                  ? c.successSoft
                                  : sess.cash_difference > 0
                                    ? c.infoSoft
                                    : c.dangerSoft,
                              color:
                                sess.cash_difference === 0
                                  ? c.success
                                  : sess.cash_difference > 0
                                    ? c.info
                                    : c.danger,
                            }}
                          >
                            {sess.cash_difference === 0
                              ? "Cuadró exacto"
                              : sess.cash_difference > 0
                                ? `Sobraron ${formatPrice(sess.cash_difference)}`
                                : `Faltaron ${formatPrice(Math.abs(sess.cash_difference))}`}
                          </div>
                        )}

                        {sess.opening_note && (
                          <p style={s.cajaNote}>{sess.opening_note}</p>
                        )}
                        {sess.cash_session_domiciliarios &&
                        sess.cash_session_domiciliarios.length > 0
                          ? sess.cash_session_domiciliarios.map(
                              (dom) =>
                                dom.note && (
                                  <p style={s.cajaNote} key={dom.id}>
                                    {dom.users?.name ?? "—"}: {dom.note}
                                  </p>
                                ),
                            )
                          : sess.domiciliario_note && (
                              <p style={s.cajaNote}>
                                {sess.domiciliario_note}
                              </p>
                            )}
                        {sess.closing_note && (
                          <p style={s.cajaNote}>{sess.closing_note}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              );
            })()
          )}
        </div>
      )}

      {/* Modal confirmacion cierre */}
      {showConfirm && (
        <div style={s.overlay} onClick={() => setShowConfirm(false)}>
          <div style={s.modal} onClick={(e) => e.stopPropagation()}>
            <div style={s.modalHeader}>
              <p style={s.modalTitle}>
                {dayAlreadyClosed
                  ? "Recalcular resumen del día"
                  : "Confirmar cierre del día"}
              </p>
              <button style={s.closeBtn} onClick={() => setShowConfirm(false)}>
                ✕
              </button>
            </div>
            <div style={s.modalBody}>
              <p style={s.modalDesc}>
                {dayAlreadyClosed
                  ? "Este día ya estaba cerrado. Esto reemplaza el resumen guardado con los totales actuales (útil si faltaban pedidos por cerrar)."
                  : "Se guardará el resumen del día. Esta acción no se puede deshacer."}
              </p>
              <div style={s.confirmBox}>
                <div style={s.confirmRow}>
                  <span>Pedidos cerrados</span>
                  <span>{stats?.orders}</span>
                </div>
                <div style={s.confirmRow}>
                  <span>Efectivo</span>
                  <span>{formatPrice(stats?.cash)}</span>
                </div>
                <div style={s.confirmRow}>
                  <span>Transferencia</span>
                  <span>{formatPrice(stats?.transfer)}</span>
                </div>
                <div style={s.divider} />
                <div style={{ ...s.confirmRow, fontWeight: 600, fontSize: 17 }}>
                  <span>Total del día</span>
                  <span>{formatPrice(stats?.total)}</span>
                </div>
              </div>
              <button
                style={{ ...s.btnConfirm, opacity: closing ? 0.7 : 1 }}
                disabled={closing}
                onClick={cerrarDia}
              >
                {closing
                  ? "Guardando..."
                  : dayAlreadyClosed
                    ? "Recalcular y guardar"
                    : "Confirmar y cerrar día"}
              </button>
              <button style={s.btnGhost} onClick={() => setShowConfirm(false)}>
                ← Volver sin cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  page: {
    minHeight: "100vh",
    backgroundColor: c.bg,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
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
  title: { fontSize: 18, fontWeight: 600, color: c.ink, margin: "0 0 2px" },
  sub: {
    fontSize: 13,
    color: c.inkSoft,
    margin: 0,
    textTransform: "capitalize",
  },
  closedBadge: {
    fontSize: 13,
    fontWeight: 500,
    backgroundColor: c.successSoft,
    color: c.success,
    padding: "4px 10px",
    borderRadius: 20,
  },
  tabs: {
    display: "flex",
    gap: 6,
    padding: "10px 16px",
    backgroundColor: "#FFF",
    borderBottom: `0.5px solid ${c.border}`,
    overflowX: "auto",
  },
  tab: {
    flex: 1,
    border: "0.5px solid",
    borderRadius: 8,
    padding: "8px 4px",
    fontSize: 14,
    cursor: "pointer",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  body: { padding: 16 },
  loadTxt: { fontSize: 15, color: c.inkFaint, textAlign: "center", padding: 20 },
  dateBarHoy: { marginBottom: 10 },
  viewingPastBox: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: c.accentSoft,
    borderRadius: 8,
    padding: "8px 12px",
    marginBottom: 12,
  },
  viewingPastTxt: {
    fontSize: 14,
    fontWeight: 500,
    color: c.accent,
    textTransform: "capitalize",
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
  },
  missingBox: {
    backgroundColor: c.dangerSoft,
    border: `0.5px solid ${c.dangerBorder}`,
    borderRadius: 8,
    padding: "10px 12px",
    marginBottom: 12,
  },
  missingTitle: {
    fontSize: 14,
    fontWeight: 600,
    color: c.danger,
    margin: "0 0 8px",
  },
  missingList: { display: "flex", flexDirection: "column", gap: 6 },
  missingRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.dangerBorder}`,
    borderRadius: 6,
    padding: "8px 10px",
    fontSize: 14,
    fontWeight: 500,
    color: c.ink,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    cursor: "pointer",
    textTransform: "capitalize",
  },
  missingMeta: {
    fontSize: 13,
    fontWeight: 400,
    color: c.inkFaint,
    textTransform: "none",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 8,
    marginBottom: 12,
  },
  statCard: {
    backgroundColor: c.bgMuted,
    borderRadius: 8,
    padding: "10px 12px",
  },
  statLabel: { fontSize: 12, color: c.inkSoft, margin: "0 0 4px" },
  statVal: {
    fontSize: 20,
    fontWeight: 600,
    color: c.ink,
    margin: "0 0 2px",
  },
  statSub: { fontSize: 12, color: c.inkSoft, margin: 0 },
  barWrap: { marginBottom: 12 },
  barLabels: {
    display: "flex",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  barTrack: {
    height: 8,
    backgroundColor: c.bgMuted,
    borderRadius: 4,
    display: "flex",
    overflow: "hidden",
  },
  barFill: { height: "100%" },
  divider: { height: "0.5px", backgroundColor: c.border, margin: "12px 0" },
  sectionLabel: {
    fontSize: 13,
    fontWeight: 500,
    color: c.inkSoft,
    marginBottom: 8,
  },
  rankList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginBottom: 4,
  },
  rankRow: { display: "flex", alignItems: "center", gap: 8 },
  rankNum: { fontSize: 13, color: c.inkFaint, minWidth: 14, fontWeight: 500 },
  rankName: { fontSize: 14, color: c.ink, flex: 1 },
  rankBarWrap: {
    width: 60,
    height: 6,
    backgroundColor: c.bgMuted,
    borderRadius: 3,
    overflow: "hidden",
  },
  rankBar: { height: "100%", backgroundColor: c.accent, borderRadius: 3 },
  rankQty: { fontSize: 13, color: c.inkFaint, minWidth: 60, textAlign: "right" },
  hourLabel: {
    fontSize: 14,
    color: c.ink,
    minWidth: 42,
    fontWeight: 500,
  },
  histTrendLabel: {
    fontSize: 13,
    color: c.inkSoft,
    minWidth: 42,
    textTransform: "capitalize",
  },
  orderList: { display: "flex", flexDirection: "column", gap: 6 },
  orderRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 12px",
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
  },
  orderTitle: {
    fontSize: 14,
    fontWeight: 500,
    color: c.ink,
    margin: "0 0 2px",
    textTransform: "capitalize",
  },
  orderMeta: {
    fontSize: 13,
    color: c.inkFaint,
    margin: 0,
    textTransform: "capitalize",
  },
  orderTotal: { fontSize: 15, fontWeight: 500, color: c.ink },
  btnCierre: {
    width: "100%",
    padding: 12,
    backgroundColor: c.accent,
    color: "#FFFFFF",
    border: "none",
    borderRadius: 8,
    fontSize: 16,
    fontWeight: 600,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    cursor: "pointer",
    marginTop: 4,
  },
  closedBox: {
    backgroundColor: c.successSoft,
    borderRadius: 8,
    padding: "12px 14px",
  },
  closedTxt: {
    fontSize: 15,
    fontWeight: 500,
    color: c.success,
    margin: "0 0 4px",
  },
  closedSub: { fontSize: 13, color: c.success, margin: 0, lineHeight: 1.5 },
  btnRecalcular: {
    marginTop: 10,
    width: "100%",
    padding: "8px 12px",
    backgroundColor: "#FFF",
    color: c.success,
    border: `0.5px solid ${c.success}`,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 500,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    cursor: "pointer",
  },
  histTabs: { display: "flex", gap: 8, marginBottom: 12 },
  histTab: {
    flex: 1,
    border: "0.5px solid",
    borderRadius: 8,
    padding: "7px",
    fontSize: 14,
    cursor: "pointer",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  histRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 12px",
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    marginBottom: 6,
    cursor: "pointer",
  },
  histDate: {
    fontSize: 15,
    fontWeight: 500,
    color: c.ink,
    margin: "0 0 2px",
    textTransform: "capitalize",
  },
  histMeta: { fontSize: 13, color: c.inkFaint, margin: 0 },
  histRight: { display: "flex", alignItems: "center", gap: 4 },
  histTotal: { fontSize: 15, fontWeight: 500, color: c.ink },
  histArrow: { fontSize: 18, color: c.inkFaint },
  summaryCard: {
    backgroundColor: c.bgMuted,
    borderRadius: 8,
    padding: "12px 14px",
  },
  domCard: {
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: "10px 12px",
  },
  domCardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 2,
  },
  domCardName: { fontSize: 16, fontWeight: 600, color: c.ink },
  domCardTotal: { fontSize: 16, fontWeight: 600, color: c.success },
  domCardMeta: { fontSize: 13, color: c.inkFaint, margin: "0 0 8px" },
  domOrderList: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    borderTop: `0.5px solid ${c.border}`,
    paddingTop: 6,
  },
  domOrderRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 13,
    color: c.inkSoft,
  },
  cajaBadge: {
    fontSize: 12,
    fontWeight: 600,
    padding: "3px 10px",
    borderRadius: 20,
  },
  cajaDiffBox: {
    marginTop: 8,
    borderRadius: 8,
    padding: "8px 10px",
    fontSize: 13,
    fontWeight: 700,
    textAlign: "center",
  },
  cajaNote: {
    fontSize: 12,
    color: c.inkFaint,
    fontStyle: "italic",
    margin: "6px 0 0",
  },
  periodBox: {
    backgroundColor: c.bgMuted,
    borderRadius: 8,
    padding: "10px 12px",
    marginBottom: 14,
  },
  periodLabel: {
    fontSize: 11,
    fontWeight: 600,
    color: c.inkSoft,
    textTransform: "uppercase",
    letterSpacing: "0.03em",
    margin: "0 0 2px",
  },
  periodValue: {
    fontSize: 14,
    fontWeight: 600,
    color: c.ink,
    margin: 0,
    textTransform: "capitalize",
  },
  finGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 8,
    marginBottom: 10,
  },
  finCard: {
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderLeft: "3px solid",
    borderRadius: 8,
    padding: "10px 12px",
  },
  utilCard: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    border: "1.5px solid",
    borderRadius: 10,
    padding: "12px 14px",
    marginBottom: 12,
  },
  catRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "7px 10px",
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
  },
  catDot: { width: 10, height: 10, borderRadius: "50%", flexShrink: 0 },
  catName: { fontSize: 14, color: c.inkSoft, flex: 1 },
  gastoItemList: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    padding: "4px 10px 2px 28px",
  },
  gastoItemRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 13,
    color: c.inkFaint,
  },
  catQty: {
    fontSize: 14,
    fontWeight: 500,
    color: c.ink,
    minWidth: 50,
    textAlign: "right",
  },
  catIngreso: {
    fontSize: 14,
    fontWeight: 500,
    color: c.success,
    minWidth: 80,
    textAlign: "right",
  },
  statProdRow: {
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    padding: "8px 10px",
  },
  statProdTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
  },
  statProdName: { fontSize: 15, fontWeight: 500, color: c.ink },
  statProdQty: { fontSize: 14, fontWeight: 500, color: c.ink },
  statBarTrack: {
    height: 6,
    backgroundColor: c.bgMuted,
    borderRadius: 3,
    overflow: "hidden",
    marginBottom: 5,
  },
  statBarFill: { height: "100%", borderRadius: 3 },
  statProdBottom: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  tabla: {
    backgroundColor: "#FFF",
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    overflow: "hidden",
  },
  tablaHeader: {
    display: "flex",
    padding: "8px 12px",
    backgroundColor: c.bgMuted,
    borderBottom: `0.5px solid ${c.border}`,
    fontSize: 13,
    fontWeight: 500,
    color: c.inkSoft,
  },
  tablaRow: {
    display: "flex",
    padding: "8px 12px",
    borderBottom: `0.5px solid ${c.border}`,
  },
  overlay: {
    position: "fixed",
    inset: 0,
    backgroundColor: "rgba(0,0,0,0.3)",
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "center",
    zIndex: 100,
  },
  modal: {
    backgroundColor: "#FFF",
    borderRadius: "16px 16px 0 0",
    width: "100%",
    maxWidth: 480,
  },
  modalHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "16px 16px 0",
  },
  modalTitle: { fontSize: 18, fontWeight: 600, color: c.ink, margin: 0 },
  closeBtn: {
    background: "none",
    border: "none",
    fontSize: 18,
    cursor: "pointer",
    color: c.inkSoft,
  },
  modalBody: { padding: 16 },
  modalDesc: {
    fontSize: 15,
    color: c.inkSoft,
    marginBottom: 12,
    lineHeight: 1.5,
  },
  confirmBox: {
    backgroundColor: c.bgMuted,
    borderRadius: 8,
    padding: "10px 14px",
    marginBottom: 14,
  },
  confirmRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 15,
    color: c.inkSoft,
    padding: "3px 0",
  },
  btnConfirm: {
    width: "100%",
    padding: 12,
    backgroundColor: c.success,
    color: c.successSoft,
    border: "none",
    borderRadius: 8,
    fontSize: 16,
    fontWeight: 600,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    marginBottom: 8,
    cursor: "pointer",
  },
  btnGhost: {
    width: "100%",
    padding: 10,
    backgroundColor: "#FFF",
    color: c.ink,
    border: `0.5px solid ${c.border}`,
    borderRadius: 8,
    fontSize: 15,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    cursor: "pointer",
  },
  dateInput: {
    width: "100%",
    border: `0.5px solid ${c.inkFaint}`,
    borderRadius: 8,
    padding: "8px 10px",
    fontSize: 15,
    color: c.ink,
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    boxSizing: "border-box",
  },
};
