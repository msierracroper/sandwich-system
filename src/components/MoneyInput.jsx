// ARCHIVO: src/components/MoneyInput.jsx
//
// Input para montos en pesos (COP, siempre enteros) que muestra separador
// de miles mientras se escribe, pero entrega a onChange el mismo string de
// solo digitos de siempre — para no tener que tocar los parseInt(...).

export default function MoneyInput({ value, onChange, style, ...rest }) {
  const digits = String(value ?? "").replace(/\D/g, "");
  const display = digits ? Number(digits).toLocaleString("es-CO") : "";

  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      style={style}
      value={display}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
    />
  );
}
