import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { TAG_TIENDA } from "@/lib/storeCache";
import type { Metadata } from "next";
import AddToCart from "@/components/store/AddToCart";
import ProductGallery from "@/components/store/ProductGallery";
import FavHeart from "@/components/store/FavHeart";
import { ordenarTalles } from "@/lib/sizes";
import ProductBreadcrumbs from "@/components/store/ProductBreadcrumbs";
import RelatedProducts, { type RelatedProduct } from "@/components/store/RelatedProducts";
import ViewContentTracker from "@/components/ViewContentTracker";
import { offerExtras } from "@/lib/seo";
import FichaObra from "@/components/arte/FichaObra";
import { aObra, urlFoto, CATEGORIA_ARTE } from "@/lib/arte";
import { getObras } from "@/lib/arteDatos";

const SITE_URL = process.env.NEXT_PUBLIC_URL || "https://www.memberclubargentina.com";
const RELATED_PRODUCTS_LIMIT = 8;

// cache(): el titulo de la pagina y la pagina comparten una sola consulta
const getProduct = cache(async (slug: string) => {
  return prisma.product.findFirst({
    where: { slug, isActive: true, deletedAt: null },
    include: {
      brand: { select: { name: true, slug: true } },
      category: { select: { name: true, slug: true } },
      images: { orderBy: { sortOrder: "asc" } },
      variants: { orderBy: { sortOrder: "asc" } },
    },
  });
});

const RELATED_INCLUDE = {
  brand: { select: { name: true } },
  images: { orderBy: [{ isPrimary: "desc" as const }, { sortOrder: "asc" as const }], take: 2 },
  variants: { select: { size: true, stock: true }, orderBy: { sortOrder: "asc" as const } },
};

async function getRelatedProducts(product: { id: string; categoryId: string; brandId: string }): Promise<RelatedProduct[]> {
  // Criterio v1: misma categoría + misma marca. Si no alcanza, se completa con misma categoría.
  const sameCategoryAndBrand = await prisma.product.findMany({
    where: {
      id: { not: product.id },
      categoryId: product.categoryId,
      brandId: product.brandId,
      isActive: true,
      deletedAt: null,
    },
    include: RELATED_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: RELATED_PRODUCTS_LIMIT,
  });

  let related = sameCategoryAndBrand;

  if (related.length < RELATED_PRODUCTS_LIMIT) {
    const fillers = await prisma.product.findMany({
      where: {
        id: { notIn: [product.id, ...related.map((p) => p.id)] },
        categoryId: product.categoryId,
        isActive: true,
        deletedAt: null,
      },
      include: RELATED_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: RELATED_PRODUCTS_LIMIT - related.length,
    });
    related = [...related, ...fillers];
  }

  return related.map((p) => ({
    id: p.id,
    slug: p.slug,
    image: p.images[0]?.url ?? null,
    secondImage: p.images[1]?.url ?? null,
    brand: p.brand.name,
    name: p.name,
    price: p.price.toString(),
    comparePrice: p.comparePrice?.toString() ?? null,
    inStock: p.variants.some((v) => v.stock > 0),
    sizes: p.variants.map((v) => ({ size: v.size, stock: v.stock })),
  }));
}

// Los relacionados cambian poco: se guardan 5 minutos
const getRelatedCached = unstable_cache(getRelatedProducts, ["relacionados-v1"], { revalidate: 300, tags: [TAG_TIENDA] });

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);

  // Producto inexistente o dado de baja: 404 real (antes respondia "OK" y
  // Google lo tomaba como pagina vacia).
  if (!product) notFound();

  // Sin esto, el título quedaba "Onitsuka Tiger | Onitsuka" (repite la marca,
  // no dice qué categoría es) y la descripción era literalmente el campo
  // description crudo ("Mexico 66", sin más contexto). Ninguno de los dos le
  // daba a Google la señal de "esto es una zapatilla" para búsquedas tipo
  // "onitsuka zapas". Se arma automático para los ~60+ productos del catálogo,
  // sin depender de que se cargue metaTitle/metaDescription a mano en cada uno.
  const isShoes = product.category.slug === "zapatillas";
  const categoryLabel = isShoes ? `${product.category.name} (zapas)` : product.category.name;

  const obra = product.category.slug === CATEGORIA_ARTE ? aObra(product) : null;
  const title =
    product.metaTitle ||
    (obra
      ? `${product.name} | ${obra.esCuadro ? "Cuadro de" : "Figura de colección"} ${obra.autor} | Member Club`
      : `${product.name} | ${product.category.name} ${product.brand.name} | Member Club`);
  const description =
    product.metaDescription ||
    (obra
      ? [`${product.name}, ${obra.esCuadro ? "cuadro original de" : "figura de colección"} ${obra.autor}`, obra.datos["Técnica"], obra.datos.Medidas, "Envíos a todo el país"].filter(Boolean).join(". ").slice(0, 160)
      : null) ||
    `${product.description ? product.description + ". " : ""}${categoryLabel} ${product.brand.name} en Member Club Argentina. Envíos a todo el país.`.slice(0, 160);
  const image = obra?.foto?.recorte ? urlFoto(obra.foto, 1280) : product.images[0]?.url;
  const url = `${SITE_URL}/product/${product.slug}`;

  return {
    // absolute: el titulo ya termina en "| Member Club"; sin esto se repetia
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      siteName: "Member Club",
      images: image ? [{ url: image, ...(obra ? {} : { width: 1200, height: 1500 }), alt: product.name }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const product = await getProduct(slug);

  if (!product) notFound();

  // Cuadros y figuras: ficha propia (sin talles)
  const obra = product.category.slug === CATEGORIA_ARTE ? aObra(product) : null;
  const otrasObras = obra
    ? (await getObras()).filter((o) => o.id !== obra.id && o.esCuadro === obra.esCuadro && (!obra.foto?.recorte || o.foto?.recorte !== obra.foto.recorte))
    : [];

  const relatedProducts = obra ? [] : await getRelatedCached({
    id: product.id,
    categoryId: product.categoryId,
    brandId: product.brandId,
  });

  const sizeGuideType = product.category.slug === "zapatillas" ? "calzado" : "indumentaria";

  const inStock = product.variants.some((v) => v.stock > 0);
  const productUrl = `${SITE_URL}/product/${product.slug}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description:
      product.metaDescription ||
      product.description ||
      `${product.name} de ${product.brand.name} en Member Club.`,
    image: obra?.foto?.recorte ? [urlFoto(obra.foto, 1280)] : product.images.map((img) => img.url),
    sku: product.id,
    brand: {
      "@type": "Brand",
      name: product.brand.name,
    },
    category: product.category.name,
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "ARS",
      price: Number(product.price),
      // Encargos: se piden y llegan despues -> PreOrder (antes figuraban "en stock")
      availability: product.isEncargo
        ? "https://schema.org/PreOrder"
        : inStock
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", name: "Member Club" },
      ...offerExtras(Number(product.price)),
    },
  };

  // Recorrido Inicio > Categoria > Producto (Google lo muestra en vez de la URL)
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: product.category.name, item: obra ? `${SITE_URL}/arte` : `${SITE_URL}/catalog?category=${product.category.slug}` },
      { "@type": "ListItem", position: 3, name: product.name, item: productUrl },
    ],
  };

  return (
    <>
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify([jsonLd, breadcrumbLd]) }}
    />
    {/* Precio para Meta (Instagram/Facebook). React los sube al <head>. */}
    <meta property="product:price:amount" content={String(Number(product.price))} />
    <meta property="product:price:currency" content="ARS" />
    <meta property="product:availability" content={product.isEncargo ? "preorder" : inStock ? "in stock" : "out of stock"} />
    <meta property="product:brand" content={product.brand.name} />
    <meta property="product:retailer_item_id" content={product.id} />
    <ViewContentTracker
      id={product.id}
      name={product.name}
      price={Number(product.price)}
      category={product.category.name}
    />
    {obra ? <FichaObra obra={obra} otras={otrasObras} pickupLocation={product.pickupLocation} url={productUrl} /> : <>
    <div className="pdp-wrap">
      <ProductBreadcrumbs
        categoryName={product.category.name}
        categorySlug={product.category.slug}
        productName={product.name}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-20">

        <div style={{ position: "relative", minWidth: 0 }}>
          <ProductGallery images={product.images} productName={product.name} />
          <FavHeart slug={product.slug} name={product.name} brand={product.brand.name} sizes={product.variants.map((v) => ({ size: v.size, stock: v.stock }))} hideTag />
        </div>

        <div className="pdp-info">
          <p className="text-[11px] tracking-widest uppercase text-neutral-400 pdp-marca">
            {product.brand.name}
          </p>
          <h1 className="nombre-producto text-xl md:text-[26px] leading-snug pdp-titulo">
            {product.name}
          </h1>
          {product.colorName && (
            <p className="text-sm text-neutral-400 pdp-color">
              Color: {product.colorName}
            </p>
          )}
          <div className="flex items-baseline gap-3 pdp-precio">
            <p className="precio text-lg md:text-xl">
              ${Number(product.price).toLocaleString("es-AR")}
            </p>
            {product.comparePrice && (
              <p className="precio text-lg md:text-xl text-neutral-400 line-through">
                ${Number(product.comparePrice).toLocaleString("es-AR")}
              </p>
            )}
          </div>

          <AddToCart
            variants={ordenarTalles(product.variants)}
            product={{
              id: product.id,
              slug: product.slug,
              name: product.name,
              brand: product.brand.name,
              price: Number(product.price),
              image: product.images[0]?.url ?? null,
              isEncargo: product.isEncargo,
            }}
            pickupLocation={product.pickupLocation}
            sizeGuideType={sizeGuideType}
          />

          {product.description && (
            <div className="mt-10 pt-10 border-t border-neutral-100">
              <p className="text-[11px] font-semibold tracking-widest uppercase mb-4">
                Descripción
              </p>
              <p className="text-sm text-neutral-500 leading-relaxed">
                {product.description}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>

    <RelatedProducts products={relatedProducts} />
    </>}
    </>
  );
}
