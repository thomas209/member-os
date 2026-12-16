// Dia calendario en Argentina ("15/12/2026"), para comparar si dos momentos son del mismo dia.
export function diaAR(d: Date | string) {
  return new Date(d).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });
}

// Una caja que quedo abierta de un dia anterior: junta ventas de varios dias en un mismo cierre.
export function esDeOtroDia(d: Date | string) {
  return diaAR(d) !== diaAR(new Date());
}
