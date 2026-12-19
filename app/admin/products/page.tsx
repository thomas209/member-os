export const dynamic = "force-dynamic";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import DeleteProductButton from "./DeleteProductButton";
import BuscarProducto from "./BuscarProducto";

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Filtros. "Para publicar" = esta en el local pero no en la web (espera la foto de estudio).
// "local" se sigue aceptando por los links viejos.
const FILTROS = [
  { key: "", label: "Todos" },
  { key: "web", label: "En la web" },
  { key: "publicar", label: "Para publicar" },
  { key: "encargo", label: "Encargos" },
];

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver: verRaw = "" } = await searchParams;
  const ver = verRaw === "local" ? "publicar" : verRaw;
  const products = await prisma.product.findMany({
    where: {
      deletedAt: null,
      ...(ver === "web" ? { isActive: true } : ver === "publicar" ? { isActive: false, isEncargo: false } : ver === "encargo" ? { isEncargo: true } : {}),
    },
    include: {
      brand: { select: { name: true } },
      category: { select: { name: true } },
      variants: { select: { stock: true } },
      images: { where: { isPrimary: true }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div style={{padding:"48px"}}>
      <div className="adm-head" style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"32px"}}>
        <div>
          <h1 style={{fontSize:"24px",fontWeight:"700",letterSpacing:"-0.02em",marginBottom:"4px"}}>Productos</h1>
          <p style={{fontSize:"13px",color:"#737373"}}>{products.length} productos{ver === "publicar" ? " esperando foto de estudio" : ver === "web" ? " en la web" : ver === "encargo" ? " por encargo" : " en total"}</p>
        </div>
        {/* Dos formas de que entre un producto: esta en el local (carga rapida) o es un encargo */}
        <details className="prod-add">
          <summary className="adm-btn-main" style={{padding:"12px 24px",backgroundColor:"#0A0A0A",color:"white",fontSize:"12px",fontWeight:"600",letterSpacing:"0.08em",textTransform:"uppercase",cursor:"pointer",listStyle:"none"}}>
            + Agregar
          </summary>
          <div className="prod-add-menu">
            <Link href="/admin/stock/cargar"><b>📷 Está en el local</b><span>Carga rápida: foto del celu, talles y stock</span></Link>
            <Link href="/admin/products/new?encargo=1"><b>📦 Encargo</b><span>No lo tenés: llega en 14 días. Ficha completa</span></Link>
          </div>
        </details>
      </div>
      <style>{`
        .prod-add{position:relative}
        .prod-add summary::-webkit-details-marker{display:none}
        .prod-add-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:20;width:290px;background:#fff;border:1px solid #E8E8E8;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.12);padding:6px}
        .prod-add-menu a{display:flex;flex-direction:column;gap:2px;padding:12px;border-radius:10px;text-decoration:none;color:#0A0A0A}
        .prod-add-menu a:hover{background:#F4F4F4}
        .prod-add-menu b{font-size:14px}
        .prod-add-menu span{font-size:12px;color:#737373}
      `}</style>

      <div style={{display:"flex",gap:"8px",marginBottom:"16px",flexWrap:"wrap"}}>
        {FILTROS.map((f) => (
          <Link key={f.key} href={f.key ? "/admin/products?ver=" + f.key : "/admin/products"} style={{padding:"8px 14px",fontSize:"12px",fontWeight:"600",textDecoration:"none",border:"1px solid " + (ver === f.key ? "#0A0A0A" : "#D1D1D1"),backgroundColor:ver === f.key ? "#0A0A0A" : "white",color:ver === f.key ? "white" : "#0A0A0A"}}>
            {f.label}
          </Link>
        ))}
      </div>

      <BuscarProducto total={products.length} />

      <div className="adm-card" style={{backgroundColor:"white",border:"1px solid #E8E8E8"}}>
        <table className="adm-cards" style={{width:"100%",borderCollapse:"collapse"}}>
          <thead>
            <tr style={{borderBottom:"1px solid #E8E8E8"}}>
              {["Producto","Marca","Categoria","Stock","Precio","Estado",""].map((h) => (
                <th key={h} style={{padding:"12px 16px",textAlign:"left",fontSize:"11px",fontWeight:"600",letterSpacing:"0.08em",textTransform:"uppercase",color:"#737373"}}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const totalStock = product.variants.reduce((acc, v) => acc + v.stock, 0);
              return (
                <tr key={product.id} data-q={normal([product.name, product.brand.name, product.colorName || ""].join(" "))} style={{borderBottom:"1px solid #F4F4F4"}}>
                  <td className="c-main" style={{padding:"16px"}}>
                    <div style={{display:"flex",alignItems:"center",gap:"12px"}}>
                      <div style={{width:"48px",height:"60px",backgroundColor:"#F4F4F4",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center"}}>
                        {product.images[0] ? (
                          <img src={product.images[0].url} alt={product.name} style={{width:"100%",height:"100%",objectFit:"cover"}} />
                        ) : (
                          <span style={{fontSize:"9px",color:"#A3A3A3"}}>IMG</span>
                        )}
                      </div>
                      <div>
                        <p style={{fontSize:"13px",fontWeight:"500"}}>{product.name}</p>
                        {product.colorName && <p style={{fontSize:"11px",color:"#737373"}}>{product.colorName}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="c-hide" style={{padding:"16px",fontSize:"13px",color:"#737373"}}>{product.brand.name}</td>
                  <td className="c-hide" style={{padding:"16px",fontSize:"13px",color:"#737373"}}>{product.category.name}</td>
                  <td data-l="Stock" style={{padding:"16px"}}>
                    <span style={{fontSize:"12px",fontWeight:"600",color:totalStock===0?"#DC2626":totalStock<=3?"#D97706":"#16A34A"}}>
                      {totalStock} u.
                    </span>
                  </td>
                  <td data-l="Precio" style={{padding:"16px",fontSize:"13px",fontWeight:"700"}}>{Number(product.price) > 0 ? "$" + Number(product.price).toLocaleString("es-AR") : <span style={{color:"#D97706",fontWeight:"600"}}>Sin precio</span>}</td>
                  <td data-l="Estado" style={{padding:"16px"}}>
                    <span style={{fontSize:"11px",fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",color:product.isActive?"#16A34A":"#B45309",backgroundColor:product.isActive?"#DCFCE7":"#FEF3C7",padding:"4px 8px"}}>
                      {product.isActive ? "En la web" : product.isEncargo ? "Encargo oculto" : "Para publicar"}
                    </span>
                    {product.isEncargo && product.isActive && <span style={{marginLeft:"6px",fontSize:"11px",fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",color:"#2563EB",backgroundColor:"#DBEAFE",padding:"4px 8px"}}>Encargo</span>}
                  </td>
                  <td className="c-actions" style={{padding:"16px"}}>
                    <div style={{display:"flex",gap:"8px"}}>
                      {!product.isActive && !product.isEncargo && (
                        <Link href={"/admin/publicar/" + product.id} style={{fontSize:"11px",fontWeight:"600",letterSpacing:"0.08em",textTransform:"uppercase",color:"white",textDecoration:"none",border:"1px solid #0A0A0A",padding:"8px 16px",backgroundColor:"#0A0A0A"}}>
                          Publicar
                        </Link>
                      )}
                      <Link href={"/admin/products/" + product.id + "/edit"} style={{fontSize:"11px",fontWeight:"600",letterSpacing:"0.08em",textTransform:"uppercase",color:"#0A0A0A",textDecoration:"none",border:"1px solid #0A0A0A",padding:"8px 16px",backgroundColor:"white"}}>
                        Editar
                      </Link>
                      <DeleteProductButton id={product.id} name={product.name} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
