import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./ProductDetail.css";
import "./ProductDetail.overrides.css";
import logo from "../content/logo-cropped.png";

type Language = "tr" | "de" | "en";
type Variant = { id: string; name: string; price: string | number; currency?: string; stock?: number; sku?: string | null };
type DetailField = { id?: string; label?: string; value?: unknown };
type DetailSection = { id?: string; title?: string; fields?: DetailField[] };
type Product = {
  id: string; name: string; slug?: string; detail: string; description?: string | null; availabilityStatus?: "AVAILABLE" | "RESTOCK_PENDING" | "PREORDER" | "DISCONTINUED";
  price: number; category: string; label?: string; image: string; stock?: number;
  details?: Record<string, unknown> | null;
  images?: { id?: string; url: string; altText?: string | null; isPrimary?: boolean }[];
  variants?: Variant[];
  bundleItems?: {id:string;quantity:number;isOptional:boolean;includedVariant:{id:string;name:string;price?:string|number;currency?:string;stock?:number;product:{id:string;name:string;imageUrl?:string|null}}}[];
};
type CartSelection = { variantId?: string; variant?: string; addOnVariantIds?: string[] };
type Props = {
  product: Product; language: Language; onClose: () => void;
  contactPhone?: string;
  contactUsername?: string;
  contactDirectLink?: string;
  onAddToCart: (productId: string, quantity: number, variants: CartSelection, unitPrice: number) => void;
  onOpenCart?: () => void;
  cartCount?: number;
  onBuyNow?: (productId: string, quantity: number, variants: CartSelection, unitPrice: number) => void;
  isLoggedIn?: boolean; onRequestLogin?: () => void; onTrack?: (eventName:string,targetId?:string,targetLabel?:string,metadata?:Record<string,string|number|boolean>)=>void;
  isFavorite?: boolean; favoriteLoading?: boolean; onToggleFavorite?: (productId: string) => void;
};

const copy = {
  tr: { back: "MAĞAZAYA DÖN", product: "ÜRÜN DETAYI", stock: "Stok", inStock: "Stokta · Gönderime hazır", lowStock: "Son {count} adet · Stok sınırlı", waitingStock: "Stok bekleniyor · Şu an temin edilemiyor", preorder: "Ön siparişe açık", discontinued: "Satıştan kaldırıldı", quantity: "Adet", add: "SEPETE EKLE", unavailable: "STOKTA YOK", description: "Ürün açıklaması", variant: "Ürün seçeneği", total: "Ara toplam", unit: "Birim fiyat", dossier: "ÜRÜNÜN TÜM DETAYLARI", details: "Ürün hakkında", noDetails: "Bu ürün için henüz ek bilgi girilmemiş.", noImage: "Ürün görseli henüz eklenmedi", choose: "Görseli seç", addFavorite: "FAVORİLERE EKLE", removeFavorite: "FAVORİLERDEN ÇIKAR", savingFavorite: "KAYDEDİLİYOR", notifyMe: "STOK GELİNCE BANA HABER VER", notificationRequested: "STOK BİLDİRİMİ TALEBİN ALINDI", notificationSending: "TALEP KAYDEDİLİYOR…", notificationError: "Talep kaydedilemedi. Tekrar deneyebilirsin.", usernameSearch: "WhatsApp kullanıcı adı", copyUsername: "KULLANICI ADINI KOPYALA", usernameCopied: "Kullanıcı adı kopyalandı.", whatsappDirect: "WHATSAPP SOHBETİNİ AÇ" },
  de: { back: "ZURÜCK ZUM SHOP", product: "PRODUKTDETAILS", stock: "Bestand", inStock: "Auf Lager · Versandbereit", lowStock: "Nur noch {count} verfügbar", waitingStock: "Wareneingang ausstehend · Derzeit nicht verfügbar", preorder: "Vorbestellung möglich", discontinued: "Nicht mehr erhältlich", quantity: "Menge", add: "IN DEN WARENKORB", unavailable: "NICHT VERFÜGBAR", description: "Beschreibung", variant: "Variante", total: "Zwischensumme", unit: "Einzelpreis", dossier: "ALLE PRODUKTDETAILS", details: "Über das Produkt", noDetails: "Für dieses Produkt wurden noch keine weiteren Angaben hinterlegt.", noImage: "Noch kein Produktbild vorhanden", choose: "Bild auswählen", addFavorite: "ZU FAVORITEN HINZUFÜGEN", removeFavorite: "AUS FAVORITEN ENTFERNEN", savingFavorite: "WIRD GESPEICHERT", notifyMe: "BEI NEUEM BESTAND BENACHRICHTIGEN", notificationRequested: "DEINE BENACHRICHTIGUNG IST VORGEMERKT", notificationSending: "ANFRAGE WIRD GESPEICHERT…", notificationError: "Anfrage konnte nicht gespeichert werden. Bitte erneut versuchen.", usernameSearch: "WhatsApp-Benutzername", copyUsername: "BENUTZERNAME KOPIEREN", usernameCopied: "Benutzername kopiert.", whatsappDirect: "WHATSAPP-CHAT ÖFFNEN" },
  en: { back: "BACK TO SHOP", product: "PRODUCT DETAILS", stock: "Stock", inStock: "In stock · Ready to ship", lowStock: "Only {count} left · Limited stock", waitingStock: "Restock pending · Currently unavailable", preorder: "Available for preorder", discontinued: "No longer available", quantity: "Quantity", add: "ADD TO BAG", unavailable: "OUT OF STOCK", description: "Description", variant: "Variant", total: "Subtotal", unit: "Unit price", dossier: "EXPLORE THE DETAILS", details: "About this product", noDetails: "No additional product information has been added yet.", noImage: "Product image not added yet", choose: "Choose image", addFavorite: "ADD TO FAVORITES", removeFavorite: "REMOVE FROM FAVORITES", savingFavorite: "SAVING", notifyMe: "NOTIFY ME WHEN BACK IN STOCK", notificationRequested: "YOUR STOCK ALERT REQUEST IS SAVED", notificationSending: "SAVING REQUEST…", notificationError: "Could not save your request. Please try again.", usernameSearch: "WhatsApp username", copyUsername: "COPY USERNAME", usernameCopied: "Username copied.", whatsappDirect: "OPEN WHATSAPP CHAT" },
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const displayValue = (value: unknown): string => {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(displayValue).filter(Boolean).join(" · ");
  if (isRecord(value)) return Object.entries(value).map(([key, item]) => {
    const text = displayValue(item);
    return text ? `${key}: ${text}` : "";
  }).filter(Boolean).join(" · ");
  return "";
};

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>\"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'\"':"&quot;", "'":"&#39;"}[char] || char));

const PDF_API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "");

async function openProductPdf(product: Product, details: Record<string, unknown>, variant?: Variant) {
  const pdf = isRecord(details.pdf) ? details.pdf : {};
  const fileUrl = typeof pdf.fileUrl === "string" ? pdf.fileUrl.trim() : "";
  if (fileUrl && pdf.membersOnly) {
    // Open the tab before awaiting the protected request so popup blockers do not stop it.
    const opened = window.open("about:blank", "_blank");
    if (!opened) { window.alert("PDF'yi açmak için açılır pencereye izin ver."); return; }
    try {
      const response = await fetch(`${PDF_API_BASE}/api/products/${product.id}/pdf`, { credentials: "include" });
      if (!response.ok) { const payload = await response.json().catch(() => ({})); throw new Error(payload.message || "PDF açılamadı."); }
      const blob = await response.blob(); const objectUrl = URL.createObjectURL(blob);
      opened.location.href = objectUrl;
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch (error) { opened.close(); throw error; }
    return;
  }
  if (fileUrl) { window.open(fileUrl, "_blank", "noopener,noreferrer"); return; }
  const title = typeof pdf.title === "string" && pdf.title.trim() ? pdf.title : `${product.name} — Ürün Bilgi Formu`;
  const customContent = typeof pdf.content === "string" ? pdf.content : "";
  const sections = Array.isArray(details.sections) ? details.sections.filter(isRecord) : [];
  const sectionHtml = sections.map((section) => {
    const fields = Array.isArray(section.fields) ? section.fields.filter(isRecord) : [];
    const rows = fields.map((field) => `<p><strong>${escapeHtml(field.label)}</strong><br>${escapeHtml(displayValue(field.value))}</p>`).join("");
    return rows ? `<section><h2>${escapeHtml(section.title)}</h2>${rows}</section>` : "";
  }).join("");
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) { window.alert("PDF oluşturmak için açılır pencereye izin ver."); return; }
  win.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:14px/1.65 Arial,sans-serif;color:#20231d;max-width:760px;margin:48px auto;padding:0 28px}header{border-bottom:3px solid #c5ff4a;padding-bottom:18px;margin-bottom:28px}header small{letter-spacing:3px;font-weight:bold}h1{font-size:28px;margin:12px 0}h2{font-size:17px;border-bottom:1px solid #ddd;padding-bottom:6px;margin-top:26px}p{white-space:pre-wrap}.meta{color:#666;font-size:12px}.custom{white-space:pre-wrap;margin:24px 0}@media print{body{margin:18mm auto;padding:0}}</style></head><body><header><small>PEP-VIT / PRODUCT DOCUMENT</small><h1>${escapeHtml(title)}</h1><div class="meta">Ürün: ${escapeHtml(product.name)} · Ürün kodu: ${escapeHtml(variant?.sku || product.variants?.[0]?.sku || "—")}</div></header><section><h2>Ürün açıklaması</h2><p>${escapeHtml(product.description || product.detail)}</p></section>${sectionHtml}<section><h2>Varyant bilgisi</h2><p>${escapeHtml(variant?.name || "Standard")} · ${escapeHtml(variant?.sku || "")}</p></section><div class="custom">${escapeHtml(customContent)}</div><script>window.onload=()=>window.print()</script></body></html>`);
  win.document.close();
}

export function ProductDetail({ product, language, onClose, onAddToCart, onBuyNow, onOpenCart, cartCount = 0, contactPhone = "", contactUsername = "", contactDirectLink = "", isLoggedIn = false, onRequestLogin, onTrack, isFavorite = false, favoriteLoading = false, onToggleFavorite }: Props) {
  const t = copy[language];
  const details = isRecord(product.details) ? product.details : {};
  const variants = product.variants ?? [];
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const variant = variants.find((item) => item.id === variantId) ?? variants[0];
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [stockNotificationRequested, setStockNotificationRequested] = useState(false);
  const [stockNotificationBusy, setStockNotificationBusy] = useState(false);
  const [stockNotificationMessage, setStockNotificationMessage] = useState("");
  const [stockNotificationAfterLogin, setStockNotificationAfterLogin] = useState(false);
  const [usernameCopied, setUsernameCopied] = useState(false);
  const [activeImage, setActiveImage] = useState(product.images?.find((item) => item.isPrimary)?.url || product.images?.[0]?.url || product.image || "");
  useEffect(() => {
    const primary = product.images?.find((item) => item.isPrimary)?.url || product.image || product.images?.[0]?.url || "";
    setActiveImage(primary);
  }, [product.id, product.images, product.image]);
  const touchStartX = useRef<number | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const [selectedExtras,setSelectedExtras]=useState<string[]>([]);
  const description=(product.description||product.detail||"").trim();
  const descriptionRef=useRef<HTMLElement|null>(null);
  const price = Number(variant?.price ?? product.price ?? 0);
  const stock = Math.max(0, Number(variant?.stock ?? product.stock ?? 0) || 0);
  const availabilityStatus=product.availabilityStatus||"AVAILABLE";
  const stockState=availabilityStatus==="RESTOCK_PENDING"||availabilityStatus==="DISCONTINUED"||(stock<=0&&availabilityStatus!=="PREORDER")?"waiting":availabilityStatus==="PREORDER"?"preorder":stock<=5?"low":"available";
  const stockMessage=stockState==="waiting"?(availabilityStatus==="DISCONTINUED"?t.discontinued:t.waitingStock):stockState==="preorder"?t.preorder:stockState==="low"?t.lowStock.replace("{count}",String(stock)):t.inStock;
  const canAddToCart=availabilityStatus==="PREORDER"||(availabilityStatus==="AVAILABLE"&&stock>0);
  const createStockNotification = useCallback(async () => {
    setStockNotificationBusy(true);
    setStockNotificationMessage("");
    try {
      const response = await fetch(`${PDF_API_BASE}/api/products/${product.id}/stock-notification`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || t.notificationError);
      setStockNotificationRequested(true);
      setStockNotificationMessage(t.notificationRequested);
    } catch (error) {
      setStockNotificationMessage(error instanceof Error ? error.message : t.notificationError);
    } finally { setStockNotificationBusy(false); }
  }, [product.id, t.notificationError, t.notificationRequested]);

  useEffect(() => {
    if (!isLoggedIn || canAddToCart || availabilityStatus === "DISCONTINUED") return;
    let cancelled = false;
    fetch(`${PDF_API_BASE}/api/products/${product.id}/stock-notification`, { credentials: "include" })
      .then(response => response.ok ? response.json() : null)
      .then(payload => { if (!cancelled && payload?.data?.requested) { setStockNotificationRequested(true); setStockNotificationMessage(t.notificationRequested); } })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isLoggedIn, canAddToCart, availabilityStatus, product.id, t.notificationRequested]);

  useEffect(() => {
    if (!isLoggedIn || !stockNotificationAfterLogin) return;
    setStockNotificationAfterLogin(false);
    void createStockNotification();
  }, [isLoggedIn, stockNotificationAfterLogin, createStockNotification]);

  const requestStockNotification = () => {
    if (!isLoggedIn) {
      setStockNotificationAfterLogin(true);
      onRequestLogin?.();
      return;
    }
    void createStockNotification();
  };
  const cartSelection:CartSelection={variantId:variant?.id,variant:variant?.name,addOnVariantIds:selectedExtras};
  //const currency = variant?.currency || "TRY";
  const currency = variant?.currency || "TRY";
  const money = useMemo(() => new Intl.NumberFormat(language === "tr" ? "tr-TR" : language === "de" ? "de-DE" : "en-GB", { style: "currency", currency }).format(price), [price, currency, language]);
  const extrasUnitPrice = (product.bundleItems || []).filter(item => selectedExtras.includes(item.includedVariant.id)).reduce((sum,item)=>sum+Number(item.includedVariant.price||0)*Math.max(1,Number(item.quantity)||1),0);
  const total = useMemo(() => new Intl.NumberFormat(language === "tr" ? "tr-TR" : language === "de" ? "de-DE" : "en-GB", { style: "currency", currency }).format((price + extrasUnitPrice) * quantity), [price, extrasUnitPrice, quantity, currency, language]);


  useEffect(()=>{const node=descriptionRef.current;if(!node||!description||!onTrack)return;let sent=false;const observer=new IntersectionObserver(entries=>{if(!sent&&entries.some(entry=>entry.isIntersecting)){sent=true;onTrack("product_description_view",product.id,product.name,{sectionLabel:"Ürün açıklaması"});observer.disconnect();}},{threshold:.5});observer.observe(node);return()=>observer.disconnect();},[description,onTrack,product.id]);

  // The storefront renders only sections and fields actually supplied by the API.
  const apiSections: DetailSection[] = Array.isArray(details.sections)
    ? (details.sections as unknown[]).filter(isRecord).map((section) => ({
        id: typeof section.id === "string" ? section.id : undefined,
        title: typeof section.title === "string" ? section.title : undefined,
        fields: Array.isArray(section.fields) ? section.fields.filter(isRecord).map((field) => ({
          id: typeof field.id === "string" ? field.id : undefined,
          label: typeof field.label === "string" ? field.label : undefined,
          value: field.value,
        })) : [],
      })).map((section) => ({ ...section, fields: section.fields?.filter((field) => displayValue(field.value).trim().length > 0) }))
      .filter((section) => !!section.title?.trim() && !!section.fields?.length)
    : [];
  const toggle = (key: string) => {
    const opening = !open.includes(key);
    if (opening && onTrack) {
      const section = apiSections.find(item => item.id === key);
      if (section) onTrack("product_section_open", product.id, section.title || "Ürün bölümü", { sectionId: key, sectionTitle: section.title || "Ürün bölümü" });
    }
    setOpen(current => current.includes(key) ? current.filter(x => x !== key) : [...current, key]);
  };
  const gallery = (product.images ?? []).filter((item) => !!item.url);
  useEffect(() => {
    if (!onTrack || !("IntersectionObserver" in window)) return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(".pd-api-fields [data-pd-field-id]"));
    if (!nodes.length) return;
    const sent = new Set<string>();
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const node = entry.target as HTMLElement;
      const id = node.dataset.pdFieldId || "field";
      if (sent.has(id)) return;
      sent.add(id);
      onTrack("product_field_view", product.id, node.dataset.pdFieldLabel || "Ürün bilgisi", { fieldId: id });
      observer.unobserve(node);
    }), { threshold: 0.6 });
    nodes.forEach(node => observer.observe(node));
    return () => observer.disconnect();
  }, [apiSections, onTrack, product.id, open]);
  const hasImage = !!activeImage && !activeImage.includes("photo-1579722821273");
  const activeGalleryIndex = Math.max(0, gallery.findIndex((item) => item.url === activeImage));
  const changeGalleryImage = (direction: -1 | 1) => {
    if (gallery.length < 2) return;
    const nextIndex = (activeGalleryIndex + direction + gallery.length) % gallery.length;
    setActiveImage(gallery[nextIndex].url);
  };

  return <main className="product-detail-page pd-redesign">
    <header className="product-detail-topbar pd-topbar-redesign">
      <button type="button" className="product-back" onClick={onClose}>← <span>{t.back}</span></button>
      <a className="product-detail-brand pd-logo-lockup" href="/" aria-label="Ana sayfaya dön"><img className="pd-logo-image" src={logo} alt="pep-vit — Science / Performance / Health" /></a>
    </header>

    <div className="product-detail-layout pd-hero-layout">
      <section className="product-gallery pd-gallery-redesign">
        <div
          className="product-main-image pd-main-image-redesign"
          onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? null; }}
          onTouchEnd={(event) => {
            if (touchStartX.current === null) return;
            const delta = event.changedTouches[0].clientX - touchStartX.current;
            if (Math.abs(delta) > 45) changeGalleryImage(delta < 0 ? 1 : -1);
            touchStartX.current = null;
          }}
        >
          {hasImage ? <img key={activeImage} className="pd-gallery-image-transition" src={activeImage} alt={product.name}/> : <div className="pd-image-placeholder"><span>PEP-VIT<span>.</span></span><strong>{product.name}</strong><small>{t.noImage}</small></div>}
          {gallery.length > 1 && <>
            <button type="button" className="pd-gallery-arrow pd-gallery-arrow-prev" onClick={() => changeGalleryImage(-1)} aria-label="Önceki görsel">‹</button>
            <button type="button" className="pd-gallery-arrow pd-gallery-arrow-next" onClick={() => changeGalleryImage(1)} aria-label="Sonraki görsel">›</button>
            <span className="pd-gallery-count">{activeGalleryIndex + 1} / {gallery.length}</span>
          </>}
          <span className="product-detail-index">{product.slug || "PEP-VIT / PRODUCT"}</span>
          <span className="pd-image-watermark">P.</span>
        </div>
        {gallery.length > 1 && <div className="pd-gallery-thumbs" aria-label={t.choose}>{gallery.map((item, index) => <button type="button" key={item.id || item.url} className={activeImage === item.url ? "active" : ""} onClick={() => setActiveImage(item.url)} aria-label={`${t.choose} ${index + 1}`}><img src={item.url} alt={item.altText || `${product.name} ${index + 1}`}/></button>)}</div>}
      </section>

      <section className="product-purchase-panel pd-purchase-redesign">
        <div className="pd-title-tools">
          <p className="product-detail-eyebrow">{t.product} <span>/</span> {product.category}</p>
          <button type="button" className={`pd-favorite-button ${isFavorite ? "is-favorite" : ""}`} onClick={() => onToggleFavorite?.(product.id)} disabled={favoriteLoading} aria-pressed={isFavorite} aria-label={isFavorite ? t.removeFavorite : t.addFavorite}>
            <span aria-hidden="true">{favoriteLoading ? "…" : isFavorite ? "♥" : "♡"}</span>
            <span>{favoriteLoading ? t.savingFavorite : isFavorite ? t.removeFavorite : t.addFavorite}</span>
          </button>
        </div>
        <p className="pd-brand">PEP-VIT</p>
        <h1>{product.name}</h1>
        <div className="product-detail-price"><strong>{money}</strong>{product.label && <span>{product.label}</span>}</div>
        {variants.length > 1 && <label className="product-variant-group pd-variant"><span>{t.variant}</span><select value={variant?.id ?? ""} onChange={(event) => { setVariantId(event.target.value); setQuantity(1); }}>{variants.map((item) => <option key={item.id} value={item.id}>{item.name} — {new Intl.NumberFormat("tr-TR", { style: "currency", currency: item.currency || "TRY" }).format(Number(item.price))}</option>)}</select></label>}
        <div className="product-buy-row"><div className="product-quantity-control"><span>{t.quantity}</span><div><button type="button" aria-label="Adedi azalt" onClick={() => setQuantity((value) => Math.max(1, value - 1))}>−</button><output>{quantity}</output><button type="button" aria-label="Adedi artır" disabled={!canAddToCart || (availabilityStatus!=="PREORDER"&&quantity>=stock)} onClick={() => setQuantity(value=>availabilityStatus==="PREORDER"?value+1:Math.min(stock,value+1))}>+</button></div></div><div className="product-line-total"><span>{t.total}</span><strong>{total}</strong></div></div>
        <div className={`pd-stock-status is-${stockState}`} role="status" aria-live="polite">
          <span className="pd-stock-status-dot" aria-hidden="true" />
          <span className="pd-stock-status-copy"><strong>{stockMessage}</strong>{stock > 0 && <small>{t.stock}: {stock}</small>}</span>
        </div>
        <div className="pd-action-stack">
          <button type="button" className="product-add-button pd-buy-now" disabled={!canAddToCart} onClick={() => { (onBuyNow || onAddToCart)(product.id, quantity, cartSelection, price); setAdded(true); window.setTimeout(() => setAdded(false), 1400); }}><span>{!canAddToCart ? t.unavailable : added ? "✓ SEPETE EKLENDİ" : "SEPETE EKLE"}</span><span>↗</span></button>
          {!canAddToCart && availabilityStatus !== "DISCONTINUED" && <button type="button" className="pd-stock-notify-button" onClick={requestStockNotification} disabled={stockNotificationBusy || stockNotificationRequested}><span>{stockNotificationBusy ? t.notificationSending : stockNotificationRequested ? t.notificationRequested : t.notifyMe}</span><span>{stockNotificationRequested ? "✓" : "↗"}</span></button>}
          {stockNotificationMessage && <p className={`pd-stock-notify-message${stockNotificationRequested ? " is-success" : ""}`} role="status">{stockNotificationMessage}</p>}
          {onOpenCart && <button type="button" className="pd-view-cart-button" onClick={onOpenCart}><span>SEPETE GİT{cartCount > 0 ? ` · ${cartCount}` : ""}</span><span>↗</span></button>}
          <button type="button" className="pd-whatsapp-button" onClick={() => setContactOpen(true)}><span>WHATSAPP’TAN İLETİŞİME GEÇ</span><span>↗</span></button>
        </div>
        <p className="product-secure-note">{t.unit}: {money}</p>
        <div className="pd-product-meta"><span>{language === "tr" ? "Ürün kodu" : language === "de" ? "Artikelnummer" : "Product code"}</span><strong>{variant?.sku || variants[0]?.sku || "—"}</strong><button type="button" onClick={() => {const pdf=isRecord(details.pdf)?details.pdf:{};if(pdf.membersOnly&&pdf.locked&&!isLoggedIn){onRequestLogin?.();return;}void openProductPdf(product,details,variant).catch(error=>window.alert(error instanceof Error?error.message:"PDF açılamadı."));}}>{(() => {const pdf=isRecord(details.pdf)?details.pdf:{};return pdf.membersOnly&&pdf.locked?(language==="tr"?"Üyelere özel PDF · Giriş yap":language==="de"?"PDF nur für Mitglieder · Anmelden":"Members-only PDF · Sign in"):(language==="tr"?"PDF ürün belgesini aç":language==="de"?"Produkt-PDF öffnen":"Open product PDF");})()} ↗</button></div>
      </section>
    </div>

    {description && <section className="pd-description-below" ref={descriptionRef}><div className="pd-description-label">PEP-VIT / {t.description}</div><p>{description}</p></section>}

    {!!product.bundleItems?.length && <section className="pd-bundle-contents"><div><span>PEP-VIT / BUNDLE</span><h2>Pakette neler var?</h2><p>Dahil olan ürünler paketin içinde gelir. İstersen ek ürünleri de seçebilirsin.</p></div><div className="pd-bundle-items">{product.bundleItems.filter(item=>!item.isOptional).map(item=><article key={item.id}><span>Pakete dahil</span><strong>{item.includedVariant.product.name}</strong><small>{item.includedVariant.name} · {item.quantity} adet</small></article>)}</div>{product.bundleItems.some(item=>item.isOptional)&&<div className="pd-bundle-extras"><h3>Pakete eklemek ister misin?</h3>{product.bundleItems.filter(item=>item.isOptional).map(item=><label className="pd-bundle-extra" key={item.id}><input type="checkbox" checked={selectedExtras.includes(item.includedVariant.id)} onChange={event=>setSelectedExtras(old=>event.target.checked?[...old,item.includedVariant.id]:old.filter(id=>id!==item.includedVariant.id))}/><span><strong>{item.includedVariant.product.name}</strong><small>{item.includedVariant.name} · {item.quantity} adet</small></span><b>{new Intl.NumberFormat(language==="tr"?"tr-TR":language==="de"?"de-DE":"en-GB",{style:"currency",currency:item.includedVariant.currency||"TRY"}).format(Number(item.includedVariant.price||0))}</b></label>)}</div>}</section>}

    <section className="product-information pd-information-redesign">
      <div className="product-information-heading"><p className="product-detail-eyebrow">PEP-VIT / PRODUCT DOSSIER</p><h2>{t.dossier}<span>.</span></h2><p className="pd-intro">{t.details}</p></div>
      <div className="product-accordions pd-dynamic-accordions">
        {description && <article className="product-accordion" key="description"><button type="button" onClick={() => toggle("description")} aria-expanded={open.includes("description")}><span>01 — {t.description}</span><b>{open.includes("description") ? "−" : "+"}</b></button>{open.includes("description") && <div className="product-accordion-content"><p>{description}</p></div>}</article>}
        {apiSections.map((section, index) => {
          const key = section.id || `section-${index}`;
          const expanded = open.includes(key);
          return <article className="product-accordion" key={key}>
            <button type="button" onClick={() => toggle(key)} aria-expanded={expanded}><span>{String(index + (description ? 2 : 1)).padStart(2, "0")} — {section.title}</span><b>{expanded ? "−" : "+"}</b></button>
            {expanded && <div className="product-accordion-content pd-api-fields"><dl className="pd-facts">{section.fields?.map((field, fieldIndex) => <div key={field.id || `${key}-${fieldIndex}`} data-pd-field-id={field.id || `${key}-${fieldIndex}`} data-pd-field-label={field.label || "Ürün bilgisi"}><dt>{field.label || "—"}</dt><dd>{displayValue(field.value)}</dd></div>)}</dl></div>}
          </article>;
        })}
        {!description && apiSections.length === 0 && <div className="pd-no-details">{t.noDetails}</div>}
      </div>
    </section>
    {contactOpen && createPortal(
      <div className="pd-contact-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setContactOpen(false); }}>
        <section className="pd-contact-dialog" role="dialog" aria-modal="true" aria-label="WhatsApp iletişim">
          <button type="button" className="pd-contact-close" onClick={() => setContactOpen(false)} aria-label="Kapat">×</button>
          <p className="product-detail-eyebrow">PEP-VIT / DIRECT CONTACT</p>
          <h2>WhatsApp’tan bize ulaş.</h2>
          <p>WhatsApp Business bağlantımızı veya kullanıcı adımızı kullanarak bize ulaşabilirsin.</p>
          {(() => {
            const username = contactUsername.trim().replace(/^@/, "");
            const phone = contactPhone.replace(/\D/g, "");
            const sku = variant?.sku || variants[0]?.sku || "—";
            const message = `Merhaba, ${product.name} ürünü hakkında bilgi almak istiyorum. Ürün kodu: ${sku}.`;
            const chatUrl = contactDirectLink.trim() || (phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : "");
            const qrUrl = chatUrl ? `https://api.qrserver.com/v1/create-qr-code/?size=360x360&data=${encodeURIComponent(chatUrl)}` : "";
            if (!chatUrl && !username) return <p className="pd-contact-missing">WhatsApp iletişim bilgisi henüz mağaza yönetiminde tanımlanmamış.</p>;
            return <>
              {qrUrl && <img className="pd-contact-qr" src={qrUrl} alt="WhatsApp iletişim QR kodu" />}
              {username && <div className="pd-contact-username"><span>{t.usernameSearch}</span><strong>@{username}</strong><button type="button" onClick={() => { void navigator.clipboard?.writeText(`@${username}`).then(() => { setUsernameCopied(true); window.setTimeout(() => setUsernameCopied(false), 1800); }).catch(() => setUsernameCopied(false)); }}>{usernameCopied ? t.usernameCopied : t.copyUsername}</button></div>}
              {contactPhone.trim() && <strong className="pd-contact-phone">{contactPhone}</strong>}
              <div className="pd-contact-sku"><span>ÜRÜN KODU / SKU</span><strong>{sku}</strong></div>
              {chatUrl && <a className="pd-contact-link" href={chatUrl} target="_blank" rel="noreferrer">{t.whatsappDirect} ↗</a>}
              {username && !chatUrl && <p className="pd-contact-missing">WhatsApp içinde tam olarak <strong>@{username}</strong> kullanıcı adını aratabilirsin.</p>}
            </>;
          })()}
        </section>
      </div>,
      document.body
    )}
  </main>;
}
