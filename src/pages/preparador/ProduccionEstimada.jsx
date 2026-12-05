// ARCHIVO: src/pages/preparador/ProduccionEstimada.jsx
//
// Pronostico de cuanto prealistar hoy: promedio de ventas de sandwiches en
// el mismo dia de la semana, durante los ultimos 2 meses. Los panes vienen
// en barras de 30cm, asi que cada sandwich pesa 1 (completo) o 0.5 (medio
// de 15cm) panes — ver products.bread_units — para poder dar un total en
// "panes de 30cm" ademas del desglose por sabor/tamaño.

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

const c = theme.color;
const WINDOW_DAYS = 60;

const WEEKDAY_NAMES = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];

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

function weekdayOf(dateStr) {
  return new Date(dateStr + "T12:00:00").getDay();
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
}

function countWeekdayOccurrences(fromStr, toStr, weekday) {
  let count = 0;
  let cursor = fromStr;
  while (cursor <= toStr) {
    if (weekdayOf(cursor) === weekday) count++;
    cursor = addDays(cursor, 1);
  }
  return count;
}

// El join puede superar las 1000 filas que devuelve Postgrest por defecto
// en una ventana de 2 meses con buena venta — se pagina igual que en
// Admin > Reportes.
async function fetchAllPaginated(queryFn) {
  const pageSize = 1000;
  let from = 0;
  let all = [];
  for (;;) {
    const { data } = await queryFn(from, from + pageSize - 1);
    all = all.concat(data ?? []);
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

export default function ProduccionEstimada() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [occurrences, setOccurrences] = useState(0);
  const [totalLoaves, setTotalLoaves] = useState(0);
  const [missingUnits, setMissingUnits] = useState(false);

  async function loadEstimado() {
    setLoading(true);
    const todayStr = todayBogota();
    const todayWeekday = weekdayOf(todayStr);
    const toStr = addDays(todayStr, -1); // hasta ayer — hoy todavia esta en curso
    const fromStr = addDays(todayStr, -WINDOW_DAYS);

    const data = await fetchAllPaginated((from, to) =>
      supabase
        .from("order_items")
        .select(
          "quantity, products!inner(id, name, bread_units, category), orders!inner(status, closed_at)",
        )
        .eq("products.category", "sandwich")
        .eq("orders.status", "cerrado")
        .gte("orders.closed_at", fromStr + "T00:00:00")
        .lte("orders.closed_at", toStr + "T23:59:59")
        .range(from, to),
    );

    const byProduct = {};
    for (const r of data) {
      const closedDateStr = new Date(r.orders.closed_at).toLocaleDateString("en-CA", {
        timeZone: "America/Bogota",
      });
      if (weekdayOf(closedDateStr) !== todayWeekday) continue;
      const p = r.products;
      if (!byProduct[p.id]) {
        byProduct[p.id] = {
          id: p.id,
          name: p.name,
          breadUnits: p.bread_units ?? 1,
          hasUnits: p.bread_units != null,
          total: 0,
        };
      }
      byProduct[p.id].total += r.quantity;
    }

    const occ = countWeekdayOccurrences(fromStr, toStr, todayWeekday);

    const list = Object.values(byProduct)
      .map((p) => {
        const avg = occ > 0 ? p.total / occ : 0;
        return { ...p, avg, suggested: Math.ceil(avg) };
      })
      .sort((a, b) => b.avg - a.avg);

    const loaves = list.reduce((a, p) => a + p.avg * p.breadUnits, 0);

    setRows(list);
    setOccurrences(occ);
    setTotalLoaves(Math.ceil(loaves));
    setMissingUnits(list.some((p) => !p.hasUnits));
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line
    loadEstimado();
  }, []);

  function formatAvg(n) {
    return n.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  const todayWeekdayName = WEEKDAY_NAMES[weekdayOf(todayBogota())];

  return (
    <div style={s.page}>
      <div style={s.topbar}>
        <button style={s.backBtn} onClick={() => navigate("/preparador")} aria-label="Volver">
          <BackIcon />
        </button>
        <div>
          <p style={s.title}>Producción estimada</p>
          <p style={s.sub}>Para hoy, {todayWeekdayName}</p>
        </div>
      </div>

      <div style={s.body}>
        {loading ? (
          <p style={s.loadTxt}>Calculando...</p>
        ) : occurrences === 0 ? (
          <p style={s.loadTxt}>
            Todavía no hay historial suficiente — ningún {todayWeekdayName} cerrado
            en los últimos {WINDOW_DAYS} días.
          </p>
        ) : (
          <>
            <div style={s.heroCard}>
              <p style={s.heroLabel}>Panes de 30cm a alistar hoy</p>
              <p style={s.heroVal}>{totalLoaves}</p>
              <p style={s.heroSub}>
                Promedio de {occurrences} {todayWeekdayName}
                {occurrences !== 1 ? "s" : ""} de los últimos {WINDOW_DAYS} días
              </p>
            </div>

            {missingUnits && (
              <p style={s.warnTxt}>
                Algunos sándwiches no tienen configurado su tamaño en Productos — se
                asumió "completo" (1 pan). Pídele al admin que lo revise para que el
                total sea exacto.
              </p>
            )}

            <p style={s.sectionLabel}>Por sabor y tamaño</p>
            <div style={s.list}>
              {rows.length === 0 ? (
                <p style={s.loadTxt}>Sin ventas de sándwich registradas ese día</p>
              ) : (
                rows.map((p) => (
                  <div key={p.id} style={s.row}>
                    <div style={s.rowInfo}>
                      <p style={s.rowName}>{p.name}</p>
                      <p style={s.rowMeta}>
                        Promedio: {formatAvg(p.avg)} · {p.breadUnits === 1 ? "pan completo" : "medio pan"}
                      </p>
                    </div>
                    <div style={s.rowSuggested}>
                      <p style={s.rowSuggestedVal}>{p.suggested}</p>
                      <p style={s.rowSuggestedLabel}>alistar</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const s = {
  page: { minHeight: "100vh", backgroundColor: c.bg, fontFamily: theme.font },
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
  title: { fontSize: 18, fontWeight: 700, color: c.ink, margin: "0 0 2px" },
  sub: { fontSize: 13, color: c.inkSoft, margin: 0, textTransform: "capitalize" },
  body: { padding: 18, maxWidth: 560 },
  loadTxt: { fontSize: 15, color: c.inkFaint, textAlign: "center", padding: 20 },
  warnTxt: {
    fontSize: 13,
    color: c.warn,
    backgroundColor: c.warnSoft,
    borderRadius: 10,
    padding: "10px 13px",
    marginBottom: 18,
  },
  heroCard: {
    backgroundColor: c.accentSoft,
    borderRadius: 14,
    padding: "20px 20px",
    marginBottom: 18,
    textAlign: "center",
  },
  heroLabel: { fontSize: 13, fontWeight: 600, color: c.accentDark, margin: "0 0 6px" },
  heroVal: { fontSize: 44, fontWeight: 800, color: c.accentDark, margin: "0 0 6px" },
  heroSub: { fontSize: 12, color: c.accentDark, margin: 0, opacity: 0.85 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: 700,
    color: c.inkSoft,
    textTransform: "uppercase",
    letterSpacing: "0.03em",
    marginBottom: 10,
  },
  list: { display: "flex", flexDirection: "column", gap: 8 },
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: 10,
    padding: "12px 14px",
  },
  rowInfo: { flex: 1 },
  rowName: { fontSize: 15, fontWeight: 600, color: c.ink, margin: "0 0 3px" },
  rowMeta: { fontSize: 12, color: c.inkFaint, margin: 0, textTransform: "capitalize" },
  rowSuggested: { textAlign: "center", flexShrink: 0, minWidth: 54 },
  rowSuggestedVal: { fontSize: 20, fontWeight: 800, color: c.accent, margin: 0 },
  rowSuggestedLabel: { fontSize: 11, color: c.inkFaint, margin: 0 },
};
