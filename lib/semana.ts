// Semana de lunes a domingo en hora Argentina, como "2026-12-14" / "2026-12-20".
// atras: 0 = esta semana, 1 = la pasada.
const UN_DIA = 24 * 60 * 60 * 1000;
export function semana(atras = 0, ahora = new Date()) {
  const hoy = new Date(ahora.getTime() - 3 * 60 * 60 * 1000); // UTC-3 todo el año
  const lunes = new Date(hoy.getTime() - (((hoy.getUTCDay() + 6) % 7) + atras * 7) * UN_DIA);
  const dia = (d: Date) => d.toISOString().slice(0, 10);
  return { desde: dia(lunes), hasta: dia(new Date(lunes.getTime() + 6 * UN_DIA)) };
}
