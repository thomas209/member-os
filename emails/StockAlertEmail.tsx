import { Marco, Rotulo, Titulo, Bajada, Panel, Fila, Boton } from "./_base";

// Aviso interno: una vendedora resto stock de un producto que ya existia.
export default function StockAlertEmail({ quien, producto, cambios, motivo, cuando, url }: {
  quien: string; producto: string; cambios: { talle: string; antes: number; despues: number }[]; motivo: string; cuando: string; url: string;
}) {
  const total = cambios.reduce((a, c) => a + (c.antes - c.despues), 0);
  return (
    <Marco preview={quien + " restó " + total + " u. de " + producto}>
      <Rotulo>Aviso de stock</Rotulo>
      <Titulo>{quien} restó {total} u.</Titulo>
      <Bajada>{producto} · {cuando}</Bajada>
      <Panel style={{ margin: "0 0 12px 0" }}>
        {cambios.map((c) => <Fila key={c.talle} label={"Talle " + c.talle} value={c.antes + " → " + c.despues} />)}
        <Fila label="Motivo" value={motivo || "(sin motivo)"} fuerte />
      </Panel>
      <div style={{ height: "16px", lineHeight: "16px", fontSize: "1px" }}>&nbsp;</div>
      <Boton href={url}>Ver el stock</Boton>
    </Marco>
  );
}
