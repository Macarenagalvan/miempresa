// Nombre corto para las cuentas de Lucid: LFE…004 → "Flex 004".
const SHORT = [[/^LFE\d*?(\d{3})$/, "Flex"], [/^LFF\d*?(\d{3})$/, "Fondeada"], [/^LDE\d*?(\d{3})$/, "Daily"], [/^LPE\d*?(\d{3})$/, "Pro"], [/^LPF\d*?(\d{3})$/, "Pro fondeada"]];
export function shortName(name) {
  for (const [re, label] of SHORT) { const m = re.exec(name); if (m) return label + " " + m[1]; }
  return name;
}
