export const dynamic = "force-dynamic";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import DeleteProductButton from "./DeleteProductButton";

// Filtro: todos / en la web / solo local (los ocultos, ej. cargados rapido desde el local sin precio).
const FILTROS = [
  { key: "", label: "Todos" },
  { key: "web", label: "En la web" },
  { key: "local", label: "Solo local" },
];

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver = "" } = await searchParams;
  const products = await prisma.product.findMany({
    where: { deletedAt: null, ...(ver === "web" ? { isActive: true } : ver === "local" ? { isActive: false } : {}) },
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
          <p style={{fontSize:"13px",color:"#737373"}}>{products.length} productos{ver === "local" ? " solo en el local" : ver === "web" ? " en la web" : " en total"}</p>
        </div>
        <Link href="/admin/products/new" className="adm-btn-main" style={{padding:"12px 24px",backgroundColor:"#0A0A0A",color:"white",fontSize:"12px",fontWeight:"600",letterSpacing:"0.08em",textTransform:"uppercase",textDecoration:"none"}}>
          + Nuevo producto
        </Link>
      </div>

      <div style={{display:"flex",gap:"8px",marginBottom:"16px",flexWrap:"wrap"}}>
        {FILTROS.map((f) => (
          <a key={f.key} href={f.key ? "/admin/products?ver=" + f.key : "/admin/products"} style={{padding:"8px 14px",fontSize:"12px",fontWeight:"600",textDecoration:"none",border:"1px solid " + (ver === f.key ? "#0A0A0A" : "#D1D1D1"),backgroundColor:ver === f.key ? "#0A0A0A" : "white",color:ver === f.key ? "white" : "#0A0A0A"}}>
            {f.label}
          </a>
        ))}
      </div>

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
                <tr key={product.id} style={{borderBottom:"1px solid #F4F4F4"}}>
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
                    <span style={{fontSize:"11px",fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",color:product.isActive?"#16A34A":"#737373",backgroundColor:product.isActive?"#DCFCE7":"#F4F4F4",padding:"4px 8px"}}>
                      {product.isActive ? "En la web" : "Solo local"}
                    </span>
                  </td>
                  <td className="c-actions" style={{padding:"16px"}}>
                    <div style={{display:"flex",gap:"8px"}}>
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
