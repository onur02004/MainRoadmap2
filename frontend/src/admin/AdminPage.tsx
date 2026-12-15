import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import "./Admin.css";
import logo from "../content/logo-cropped.png";

const API = import.meta.env.VITE_API_URL || "http://localhost:3000";

type Variant = {
  id: string;
  name?: string;
  sku?: string | null;
  price: string | number;
  currency?: string;
  stock: number;
  options?: Record<string, string[]>;
};

type Category = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  isActive?: boolean;
  _count?: { products: number };
};


type Locale = "tr" | "de" | "en";
type Benefit = { icon: string; label: string };
type CampaignPopup = { id: string; enabled: boolean; type: "image" | "mixed"; displayMode?: "modal" | "announcement" | "background"; title: string; body: string; imageUrl: string; buttonText: string; buttonUrl: string; buttonProductId?: string };
type ThemePalette = {
  accent: string;
  page: string;
  surface: string;
  surfaceRaised: string;
  text: string;
  muted: string;
  subtle: string;
  line: string;
};

type StorefrontSettings = {
  theme?: {
    accent?: string; page?: string; surface?: string; text?: string;
    dark?: Partial<ThemePalette>; light?: Partial<ThemePalette>;
  };
  brand?: { name?: string; tagline?: string; logoUrl?: string };
  content?: Partial<Record<Locale, Record<string, string>>>;
  hero?: Record<string, string>;
  benefits?: Benefit[];
  manifesto?: Record<string, string>;
  footer?: Partial<Record<Locale, string>>;
  communication?: { whatsappPhone?: string; whatsappUsername?: string; whatsappDirectLink?: string };
  announcementCarouselEnabled?: boolean;
  popups?: CampaignPopup[];
};

type Product = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  status: string;
  availabilityStatus?: "AVAILABLE" | "RESTOCK_PENDING" | "PREORDER" | "DISCONTINUED";
  type?: string;
  complianceStatus?: string;
  complianceNote?: string | null;
  imageUrl?: string | null;
  label?: string | null;
  categoryId?: string | null;
  categoryRef?: Category | null;
  variants: Variant[];
  createdAt?: string;
  images?: { id:string; url:string; altText?:string|null; sortOrder:number; isPrimary:boolean }[];
  details?: { sections?: DetailSection[]; optionGroups?: { id: string; name: string; choices: string[] }[]; [key: string]: unknown } | null;
  bundleItems?: { id:string; variantId:string; quantity:number; isOptional:boolean; includedVariant:{id:string;name:string;sku?:string|null;product:{id:string;name:string;slug:string;imageUrl?:string|null}} }[];
};

type User = {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  accessLevel: "USER" | "STAFF" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "DELETED";
  createdAt?: string;
};

type CartRecord = {
  id: string; cartNumber: string; status: string; createdAt: string; updatedAt: string;
  user: { id: string; email: string; firstName: string; lastName: string };
  items: { id: string; productName: string; variantName?: string | null; quantity: number; unitPrice: string | number; currency: string; variant?: { sku?: string | null } | null }[];
};
type Section = "overview" | "products" | "inventory" | "categories" | "storefront" | "users" | "carts" | "contact" | "notifications" | "analytics" | "media";
type StockNotification = {
  id: string; createdAt: string;
  user: { id: string; firstName: string; lastName: string; email: string };
  product: { id: string; name: string; slug: string; imageUrl?: string | null; availabilityStatus: string; variants: { id: string; name: string; stock: number; sku?: string | null }[] };
};

const money = (value: string | number, currency = "TRY") =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency }).format(Number(value || 0));

const statusLabel: Record<string, string> = {
  DRAFT: "Taslak",
  PENDING_REVIEW: "İnceleme bekliyor",
  PUBLISHED: "Yayında",
  BLOCKED: "Engellendi",
  ARCHIVED: "Arşivlendi",
  UNREVIEWED: "İncelenmedi",
  UNDER_REVIEW: "İncelemede",
  APPROVED: "Onaylandı",
  REJECTED: "Reddedildi",
  AVAILABLE: "Satışta", RESTOCK_PENDING: "Stok bekleniyor", PREORDER: "Ön sipariş", DISCONTINUED: "Satıştan kaldırıldı",
};

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      ...options,
      credentials: "include",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Sunucuya bağlanılamadı. İnternet bağlantını ve sunucu durumunu kontrol edip tekrar dene. Girdiğin bilgiler korunuyor.");
  }

  const payload = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const details = Array.isArray(payload.errors)
      ? payload.errors.map((item: any) => typeof item === "string" ? item : item.message || item.path?.join(".")).filter(Boolean)
      : [];
    const statusMessage: Record<number, string> = {
      400: "Gönderilen bilgiler doğrulanamadı.",
      401: "Oturumun sona ermiş. Yeniden giriş yapıp tekrar dene.",
      403: "Bu işlemi yapmak için yetkin bulunmuyor.",
      404: "İstenen kayıt veya adres bulunamadı.",
      409: "Bu kayıt başka bir kayıtla çakışıyor. Slug ve SKU değerlerini kontrol et.",
      413: "Yüklenen içerik sunucunun kabul ettiği boyutu aşıyor. Fotoğrafları küçültüp tekrar dene.",
      429: "Çok fazla istek gönderildi. Biraz bekleyip tekrar dene.",
    };
    const message = payload.message || statusMessage[response.status] || (response.status >= 500
      ? "Sunucuda beklenmeyen bir hata oluştu. Biraz sonra tekrar dene."
      : `İstek başarısız (${response.status}).`);
    throw new Error([message, ...details].join("\n"));
  }
  return payload.data as T;
}

function Icon({ children }: { children: string }) {
  return <span className="pa-icon" aria-hidden="true">{children}</span>;
}

function HelpTip({text}:{text:string}){const [open,setOpen]=useState(false);return <span className="pa-help-wrap"><button type="button" className="pa-help-button" aria-label="Yardımı göster" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>?</button>{open&&<span className="pa-help-popover" role="tooltip">{text}</span>}</span>}
type AnalyticsOverview={periodDays:number;visitors:number;pageViews:number;productViews:number;quickPreviews:number;productVisitors:number;categorySelections:number;cartAdds:number;trackedEvents:number;sampleLimit:number|null;topProducts:{id:string;label:string;events:number;visitors:number}[];topCategories:{id:string;label:string;events:number;visitors:number}[];topSections:{id:string;label:string;events:number;visitors:number}[];topDescriptions:{id:string;label:string;events:number;visitors:number}[];topProductSections:{id:string;label:string;events:number;visitors:number}[];topProductFields:{id:string;label:string;events:number;visitors:number}[];scrollDepth:{percent:number;visitors:number}[]};

function UnsavedChangesDialog({onStay,onDiscard,changes=[]}:{onStay:()=>void;onDiscard:()=>void;changes?:string[]}) {
  return <div className="pa-overlay pa-unsaved-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onStay();}}>
    <section className="pa-dialog pa-dialog-small pa-unsaved-dialog" role="alertdialog" aria-modal="true" aria-labelledby="pa-unsaved-title" aria-describedby="pa-unsaved-description">
      <div className="pa-unsaved-icon">!</div>
      <p className="pa-eyebrow">KAYDEDİLMEMİŞ DEĞİŞİKLİKLER</p>
      <h2 id="pa-unsaved-title">Değişikliklerini kaydetmedin</h2>
      <p id="pa-unsaved-description">Bu sayfadan şimdi ayrılırsan yaptığın düzenlemeler kaybolacak. Devam etmeden önce ne yapmak istediğini seç.</p>
      {!!changes.length && <div className="pa-unsaved-changes"><strong>Değişen alanlar</strong><ul>{changes.map((item,index)=><li key={`${index}-${item}`}>{item}</li>)}</ul></div>}
      <div className="pa-dialog-actions">
        <button type="button" className="pa-button pa-button-quiet" onClick={onStay}>Düzenlemeye devam et</button>
        <button type="button" className="pa-button pa-button-danger" onClick={onDiscard}>Değişiklikleri sil ve çık</button>
      </div>
    </section>
  </div>;
}

function ErrorPopup({message,onClose}:{message:string;onClose:()=>void}) {
  if (!message) return null;
  return <div className="pa-overlay pa-error-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="pa-dialog pa-dialog-small pa-error-dialog" role="alertdialog" aria-modal="true" aria-labelledby="pa-error-title" aria-describedby="pa-error-message">
      <div className="pa-error-icon">!</div>
      <p className="pa-eyebrow">İŞLEM TAMAMLANAMADI</p>
      <h2 id="pa-error-title">Bir sorun oluştu</h2>
      <div id="pa-error-message" className="pa-error-message">{message.split("\n").map((line,index)=><p key={`${index}-${line}`}>{line}</p>)}</div>
      <div className="pa-dialog-actions"><button type="button" className="pa-button pa-button-primary" onClick={onClose}>Tamam</button></div>
    </section>
  </div>;
}

export default function AdminPage() {
  const [section, setSection] = useState<Section>("overview");
  const [adminTheme, setAdminTheme] = useState<"dark" | "light">(() => {
    try { return localStorage.getItem("pulse-theme") === "light" ? "light" : "dark"; } catch { return "dark"; }
  });
  const [user, setUser] = useState<User | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [showArchivedProducts, setShowArchivedProducts] = useState(false);
  const [productModal, setProductModal] = useState<Product | null | "new">(null);
  const [categoryModal, setCategoryModal] = useState<Category | null | "new">(null);
  const [storefrontSettings, setStorefrontSettings] = useState<StorefrontSettings>({});
  const [storefrontLoading, setStorefrontLoading] = useState(true);
  const [storefrontLoadError, setStorefrontLoadError] = useState("");
  const [storefrontSaving, setStorefrontSaving] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersQuery, setUsersQuery] = useState("");
  const [carts, setCarts] = useState<CartRecord[]>([]);
  const [cartsLoading, setCartsLoading] = useState(false);
  const [cartsQuery, setCartsQuery] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactUsername, setContactUsername] = useState("");
  const [contactDirectLink, setContactDirectLink] = useState("");
  const [stockNotifications, setStockNotifications] = useState<StockNotification[]>([]);
  const [stockNotificationsLoading, setStockNotificationsLoading] = useState(false);
  const [contactLoading, setContactLoading] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);
  const [analytics,setAnalytics]=useState<AnalyticsOverview|null>(null);
  const [analyticsLoading,setAnalyticsLoading]=useState(false);
  const [analyticsDays,setAnalyticsDays]=useState(30);
  const [mediaAssets,setMediaAssets]=useState<any[]>([]);
  const [mediaLoading,setMediaLoading]=useState(false);
  const [storefrontDirty,setStorefrontDirty]=useState(false);
  const [storefrontDirtyAreas,setStorefrontDirtyAreas]=useState<string[]>([]);
  const [confirmSectionChange,setConfirmSectionChange]=useState<Section|null>(null);
  const handleStorefrontDirtyChange = useCallback((dirty:boolean,areas:string[] = []) => {
    setStorefrontDirty(dirty);
    setStorefrontDirtyAreas(areas);
  },[]);
  useEffect(()=>{
    if(!storefrontDirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return()=>window.removeEventListener("beforeunload",warn);
  },[storefrontDirty]);
  

  const loadData = useCallback(async () => {
    try {
      const [me, productRows, categoryRows] = await Promise.all([
        api<{ user: User }>("/api/account/me"),
        api<Product[]>("/api/admin/products"),
        api<Category[]>("/api/admin/categories"),
      ]);
      setUser(me.user);
      setProducts(productRows);
      setCategories(categoryRows);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Veriler yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      try {
        const [me, productRows, categoryRows, settings] = await Promise.all([
          api<{ user: User }>("/api/account/me"),
          api<Product[]>("/api/admin/products"),
          api<Category[]>("/api/admin/categories"),
          api<StorefrontSettings>("/api/admin/storefront-settings"),
        ]);

        if (cancelled) return;
        setUser(me.user);
        setProducts(productRows);
        setCategories(categoryRows);
        setStorefrontSettings(settings || {});
        setError("");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Veriler yüklenemedi.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadInitialData();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (section !== "media") return;
    let cancelled = false;
    setMediaLoading(true);
    api<any[]>("/api/admin/media").then(rows => { if (!cancelled) setMediaAssets(rows || []); })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : "Fotoğraf kütüphanesi yüklenemedi."); })
      .finally(() => { if (!cancelled) setMediaLoading(false); });
    return () => { cancelled = true; };
  }, [section]);

  useEffect(()=>{if(section!=="analytics" && section!=="overview")return;let cancelled=false;setAnalyticsLoading(true);api<AnalyticsOverview>(`/api/analytics/overview?days=${analyticsDays}`).then(data=>{if(!cancelled)setAnalytics(data);}).catch(err=>{if(!cancelled)setError(err instanceof Error?err.message:"Ziyaret verileri yüklenemedi.");}).finally(()=>{if(!cancelled)setAnalyticsLoading(false);});return()=>{cancelled=true;};},[section,analyticsDays]);

  useEffect(() => {
    if (section !== "storefront") return;
    let cancelled = false;
    api<StorefrontSettings>("/api/admin/storefront-settings")
      .then((settings) => { if (!cancelled) setStorefrontSettings(settings || {}); })
      .catch((err) => { if (!cancelled) setStorefrontLoadError(err instanceof Error ? err.message : "Mağaza ayarları yüklenemedi."); })
      .finally(() => { if (!cancelled) setStorefrontLoading(false); });
    return () => { cancelled = true; };
  }, [section]);

  useEffect(() => {
    if (section !== "users") return;
    let cancelled = false;
    api<User[]>("/api/admin/users")
      .then((rows) => { if (!cancelled) setUsers(rows); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : "Kullanıcılar yüklenemedi."); })
      .finally(() => { if (!cancelled) setUsersLoading(false); });
    return () => { cancelled = true; };
  }, [section]);

  useEffect(() => {
    if (section !== "carts") return;
    let cancelled = false;
    setCartsLoading(true);
    api<CartRecord[]>("/api/admin/carts")
      .then(rows => { if (!cancelled) setCarts(rows || []); })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : "Sepetler yüklenemedi."); })
      .finally(() => { if (!cancelled) setCartsLoading(false); });
    return () => { cancelled = true; };
  }, [section]);

  useEffect(() => {
    if (section !== "notifications") return;
    let cancelled = false;
    setStockNotificationsLoading(true);
    api<StockNotification[]>("/api/admin/stock-notifications")
      .then(rows => { if (!cancelled) setStockNotifications(rows || []); })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : "Stok talepleri yüklenemedi."); })
      .finally(() => { if (!cancelled) setStockNotificationsLoading(false); });
    return () => { cancelled = true; };
  }, [section]);

  useEffect(() => {
    if (section !== "contact") return;
    let cancelled = false;
    setContactLoading(true);
    api<StorefrontSettings>("/api/admin/storefront-settings")
      .then(settings => {
        if (!cancelled) {
          setStorefrontSettings(settings || {});
          setContactPhone(settings?.communication?.whatsappPhone || "");
          setContactUsername(settings?.communication?.whatsappUsername || "");
          setContactDirectLink(settings?.communication?.whatsappDirectLink || "");
        }
      })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : "İletişim ayarları yüklenemedi."); })
      .finally(() => { if (!cancelled) setContactLoading(false); });
    return () => { cancelled = true; };
  }, [section]);

  const saveContactDetails = async () => {
    const normalizedUsername = contactUsername.trim().replace(/^@/, "").toLowerCase();
    if (normalizedUsername && (!/^(?=.*[a-z])[a-z0-9._]{3,35}$/.test(normalizedUsername) || normalizedUsername.startsWith(".") || normalizedUsername.endsWith(".") || normalizedUsername.includes("..") || normalizedUsername.startsWith("www") || /\.(com|org|net|de|tr)$/i.test(normalizedUsername))) {
      setError("WhatsApp kullanıcı adı geçersiz. 3–35 karakter kullan; en az bir harf içermeli, nokta ile başlayıp bitmemeli ve art arda iki nokta içermemeli.");
      return;
    }
    if (contactDirectLink.trim()) {
      try { const parsed = new URL(contactDirectLink.trim()); if (parsed.protocol !== 'https:') throw new Error(); }
      catch { setError("WhatsApp kısa bağlantısı geçerli bir https:// ile başlayan bir adres olmalı."); return; }
    }
    setContactSaving(true);
    try {
      const next = {
        ...storefrontSettings,
        communication: {
          ...(storefrontSettings.communication || {}),
          whatsappPhone: contactPhone.trim(),
          whatsappUsername: normalizedUsername,
          whatsappDirectLink: contactDirectLink.trim(),
        },
      };
      const saved = await api<StorefrontSettings>("/api/admin/storefront-settings", {
        method: "PUT", body: JSON.stringify(next),
      });
      setStorefrontSettings(saved || next);
      flash("WhatsApp iletişim bilgileri kaydedildi.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "WhatsApp bilgileri kaydedilemedi.");
    } finally { setContactSaving(false); }
  };

  const saveStorefrontSettings = async (settings: StorefrontSettings) => {
    setStorefrontSaving(true);
    const darkPalette = settings.theme?.dark;
    const normalizedSettings: StorefrontSettings = {
      ...settings,
      theme: {
        ...settings.theme,
        accent: darkPalette?.accent || settings.theme?.accent,
        page: darkPalette?.page || settings.theme?.page,
        surface: darkPalette?.surface || settings.theme?.surface,
        text: darkPalette?.text || settings.theme?.text,
      },
    };
    try {
      const saved = await api<StorefrontSettings>("/api/admin/storefront-settings", {
        method: "PUT", body: JSON.stringify(normalizedSettings),
      });
      setStorefrontSettings(saved || normalizedSettings);
      flash("Mağaza tasarımı kaydedildi.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ayarlar kaydedilemedi.");
      throw err;
    } finally { setStorefrontSaving(false); }
  };

  const stats = useMemo(() => {
    const activeProducts = products.filter((p) => p.status !== "ARCHIVED");
    const variants = activeProducts.flatMap((p) => p.variants || []);
    return {
      products: activeProducts.length,
      live: activeProducts.filter((p) => p.status === "PUBLISHED").length,
      units: variants.reduce((sum, v) => sum + Number(v.stock || 0), 0),
      low: variants.filter((v) => Number(v.stock || 0) <= 5).length,
    };
  }, [products]);

const filteredProducts = products.filter((p) => {
  const q = query.trim().toLocaleLowerCase("tr");

  return (
    !q ||
    [p.name, p.slug, p.categoryRef?.name, ...p.variants.map((v) => v.sku || "")]
      .some((v) => String(v || "").toLocaleLowerCase("tr").includes(q))
  );
});

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  };

  const legacyAdminPalette = adminTheme === "dark" ? {
    accent: storefrontSettings.theme?.accent, page: storefrontSettings.theme?.page,
    surface: storefrontSettings.theme?.surface, text: storefrontSettings.theme?.text,
  } : {};
  const adminPalette = normalizeCmsPalette(
    defaultThemePalettes[adminTheme],
    storefrontSettings.theme?.[adminTheme],
    legacyAdminPalette,
  );
  const adminThemeStyle = {
    "--pa-bg": adminPalette.page,
    "--pa-panel": adminPalette.surface,
    "--pa-panel2": adminPalette.surfaceRaised,
    "--pa-line": adminPalette.line,
    "--pa-text": adminPalette.text,
    "--pa-muted": adminPalette.muted,
    "--pa-subtle": adminPalette.subtle,
    "--pa-accent": adminPalette.accent,
    "--pa-sidebar": `color-mix(in srgb, ${adminPalette.page} 86%, ${adminPalette.text} 4%)`,
    "--pa-accent-ink": themeButtonText(adminPalette.accent),
  } as CSSProperties;

  const saveProduct = async (form: Record<string, unknown>, id?: string) => {
    const path = id ? `/api/admin/products/${id}` : "/api/admin/products";
    await api(path, { method: id ? "PATCH" : "POST", body: JSON.stringify(form) });
    setProductModal(null);
    try { await loadData(); } catch { /* kayıt başarılı; liste yenilemesi ayrı hata olarak gösterilir */ }
    flash(id ? "Ürün bilgileri güncellendi." : "Ürün oluşturuldu.");
  };

  const archiveProduct = async (id: string) => {
    await api(`/api/admin/products/${id}`, { method: "DELETE" });
    setProductModal(null);
    try { await loadData(); } catch { /* arşivleme başarılı; liste yenilemesi ayrı hata olarak ele alınır */ }
    flash("Ürün mağazadan kaldırıldı ve arşive alındı.");
  };

  const saveCategory = async (form: Record<string, unknown>, id?: string) => {
    const path = id ? `/api/admin/categories/${id}` : "/api/admin/categories";
    await api(path, { method: id ? "PATCH" : "POST", body: JSON.stringify(form) });
    setCategoryModal(null);
    await loadData();
    flash(id ? "Kategori güncellendi." : "Kategori oluşturuldu.");
  };

  if (loading && !user && !error) {
    return <div className="pa-loading"><span className="pa-loader" /> Yönetim alanı hazırlanıyor</div>;
  }

  if (error && !user) {
    return (
      <main className="pa-gate">
        <div className="pa-gate-mark">P<span>.</span></div>
        <p className="pa-eyebrow">PEP-VIT / PERFORMANCE</p>
        <h1>Yönetim alanı</h1>
        <p>{error.includes("giriş") || error.includes("Oturum") ? "Bu alanı görüntülemek için giriş yapmalısın." : error}</p>
        <button className="pa-button pa-button-primary" onClick={() => { window.location.href = "/"; }}>Mağazaya dön</button>
      </main>
    );
  }

  if (user && user.accessLevel !== "ADMIN") {
    return (
      <main className="pa-gate">
        <div className="pa-gate-mark">P<span>.</span></div>
        <p className="pa-eyebrow">ERİŞİM KISITLI</p>
        <h1>Bu alan sana açık değil.</h1>
        <p>Yönetim paneline yalnızca admin yetkisi olan hesaplar erişebilir.</p>
        <button className="pa-button pa-button-primary" onClick={() => { window.location.href = "/"; }}>Mağazaya dön</button>
      </main>
    );
  }

  const navigateSection = (next: Section) => {
    if (next === section) return;
    if (section === "storefront" && storefrontDirty) { setConfirmSectionChange(next); return; }
    if (next === "storefront") {
      setStorefrontLoading(true);
      setStorefrontLoadError("");
    }
    if (next === "users") setUsersLoading(true);
    if (next === "carts") setCartsLoading(true);
    if (next === "contact") setContactLoading(true);
    if (next === "notifications") setStockNotificationsLoading(true);
    setSection(next);
  };

  const nav: { id: Section; label: string; icon: string }[] = [
    { id: "overview", label: "Genel bakış", icon: "◫" },
    { id: "products", label: "Ürünler", icon: "▤" },
    { id: "inventory", label: "Envanter", icon: "▦" },
    { id: "categories", label: "Kategoriler", icon: "⌘" },
    { id: "storefront", label: "Mağaza tasarımı", icon: "◈" },
    { id: "users", label: "Kullanıcılar", icon: "♙" },
    { id: "carts", label: "Sepetler", icon: "▣" },
    { id: "contact", label: "İletişim", icon: "☏" },
    { id: "notifications", label: "Stok bildirimleri", icon: "◉" },
    { id: "analytics", label: "Ziyaretler", icon: "⌁" },
    { id: "media", label: "Fotoğraf kütüphanesi", icon: "▧" },
  ];

  return (
    <div className={`pa-shell ${adminTheme}`} style={adminThemeStyle}>
      <aside className="pa-sidebar">
        <a className="pa-brand" href="/" aria-label="pep-vit ana sayfa"><img className="pa-brand-logo" src={logo} alt="pep-vit — Science / Performance / Health" /></a>
        <div className="pa-side-caption">WORKSPACE</div>
        <nav className="pa-nav">
          {nav.map((item) => (
            <button key={item.id} className={`pa-nav-item ${section === item.id ? "active" : ""}`} onClick={() => navigateSection(item.id)}>
              <Icon>{item.icon}</Icon>{item.label}
              {item.id === "inventory" && stats.low > 0 && <span className="pa-nav-count">{stats.low}</span>}
              {item.id === "notifications" && stockNotifications.length > 0 && <span className="pa-nav-count">{stockNotifications.length}</span>}
            </button>
          ))}
        </nav>
        <a className="pa-back-store" href="/">← Mağazaya dön</a>
      </aside>

      <main className="pa-main">
        <header className="pa-topbar">
          <div className="pa-breadcrumb">PEP-VIT <span>/</span> Yönetim</div>
          <div className="pa-top-actions">
            <button className="pa-theme-toggle" type="button" onClick={() => setAdminTheme(current => { const next = current === "dark" ? "light" : "dark"; try { localStorage.setItem("pulse-theme", next); } catch {} return next; })} aria-label={adminTheme === "dark" ? "Açık temaya geç" : "Koyu temaya geç"}>
              <span>{adminTheme === "dark" ? "☼" : "☾"}</span>{adminTheme === "dark" ? "Light mode" : "Dark mode"}
            </button>
            <div className="pa-top-user"><div className="pa-avatar">{(user?.firstName?.[0] || "A").toUpperCase()}</div><div><strong>{user?.firstName || "Admin"} {user?.lastName || ""}</strong><small>Administrator</small></div></div>
          </div>
        </header>

        <div className="pa-content">
          {error && <div className="pa-alert">{error}<button onClick={() => { setLoading(true); void loadData(); }}>Tekrar dene</button></div>}
          {notice && <div className="pa-toast"><span>✓</span>{notice}</div>}

          {section === "overview" && (
            <>
              <div className="pa-heading-row"><div><p className="pa-eyebrow">OPERASYON MERKEZİ / 01</p><h1>Genel bakış<span>.</span></h1><p className="pa-subtitle">Mağazanın bugünkü envanter ve katalog görünümü.</p></div><button className="pa-button pa-button-primary" onClick={() => setProductModal("new")}>＋ Yeni ürün</button></div>
              <section className="pa-stat-grid">
                <Stat label="Toplam ürün" value={stats.products} note={`${stats.live} ürün yayında`} icon="▤" />
                <Stat label="Satışta" value={stats.live} note="Yayınlanmış ürünler" icon="↗" />
                <Stat label="Toplam stok" value={stats.units} note="Varyantların toplam adedi" icon="▦" />
                <Stat label="Düşük stok" value={stats.low} note="5 veya daha az adet" icon="!" alert={stats.low > 0} />
                <Stat label="Son 30 gün ziyaret" value={analytics?.visitors ?? "—"} note={analytics ? `${analytics.pageViews} sayfa görüntüleme` : "Ziyaret verisi yükleniyor"} icon="⌁" />
              </section>
              <section className="pa-panel pa-recent">
                <div className="pa-panel-head"><div><p className="pa-eyebrow">KATALOG</p><h2>Son eklenen ürünler</h2></div><button className="pa-text-button" onClick={() => navigateSection("products")}>Tüm ürünler <span>→</span></button></div>
                <ProductTable products={products.filter(p => p.status !== "ARCHIVED").slice(0, 5)} onEdit={setProductModal} />
              </section>
              <section className="pa-bottom-grid">
                <div className="pa-panel pa-note-panel"><p className="pa-eyebrow">MAĞAZA SAĞLIĞI</p><h3>Canlı mağaza özeti</h3><p><strong>{stats.products}</strong> aktif katalog ürünü ve <strong>{stats.live}</strong> yayındaki ürün bulunuyor. <strong>{stats.units}</strong> adet toplam stok kayıtlı. Son 30 günlük ziyaret ve dönüşüm ayrıntıları Ziyaretler bölümünde görüntülenebilir.</p></div>
                <div className="pa-panel pa-category-panel"><div className="pa-panel-head"><div><p className="pa-eyebrow">YAPI</p><h2>Kategoriler</h2></div><strong className="pa-big-number">{categories.length.toString().padStart(2, "0")}</strong></div>{categories.slice(0, 4).map(c => <div className="pa-category-line" key={c.id}><span>{c.name}</span><small>{c._count?.products ?? 0} ürün</small></div>)}</div>
              </section>
            </>
          )}

          {section === "products" && (
            <>
              <div className="pa-heading-row"><div><p className="pa-eyebrow">KATALOG / 02</p><h1>Ürünler<span>.</span></h1><p className="pa-subtitle">Ürün kayıtlarını oluştur, düzenle ve yayın durumlarını takip et.</p></div><button className="pa-button pa-button-primary" onClick={() => setProductModal("new")}>＋ Ürün oluştur</button></div>
              <div className="pa-toolbar"><label className="pa-search"><span>⌕</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Ürün, kategori veya SKU ara..." /></label><label className="pa-archive-filter"><input type="checkbox" checked={showArchivedProducts} onChange={e=>setShowArchivedProducts(e.target.checked)}/> Arşivlenmiş ürünleri göster</label><span className="pa-result-count">{filteredProducts.length} kayıt</span></div>
              <section className="pa-panel"><ProductTable products={filteredProducts} onEdit={setProductModal} /></section>
            </>
          )}

          {section === "media" && (
            <MediaLibrary assets={mediaAssets} loading={mediaLoading}
              onAssetsChange={setMediaAssets}
              onError={message=>setError(message)} />
          )}

          {section === "inventory" && (
            <>
              <div className="pa-heading-row"><div><p className="pa-eyebrow">STOK KONTROLÜ / 03</p><h1>Envanter<span>.</span></h1><p className="pa-subtitle">Varyant bazında stok görünümü ve kritik stok takibi.</p></div></div>
              <div className="pa-inventory-summary"><div><small>Toplam adet</small><strong>{stats.units}</strong></div><div><small>Kritik varyant</small><strong className={stats.low ? "pa-danger-text" : ""}>{stats.low}</strong></div><div><small>Takip edilen varyant</small><strong>{products.reduce((n,p) => n + p.variants.length, 0)}</strong></div></div>
              <section className="pa-panel">
                <div className="pa-panel-head"><div><p className="pa-eyebrow">STOK LİSTESİ</p><h2>Tüm varyantlar</h2></div><span className="pa-readonly-tag">GÖRÜNTÜLEME</span></div>
                <div className="pa-table-wrap"><table className="pa-table"><thead><tr><th>ÜRÜN / VARYANT</th><th>SKU</th><th>FİYAT</th><th>STOK</th><th>DURUM</th></tr></thead><tbody>
                  {products.filter(p=>p.status!=="ARCHIVED").flatMap(p => p.variants.map(v => ({p,v}))).map(({p,v}) => <tr key={v.id}><td data-label="Ürün / varyant"><strong>{p.name}</strong><small>{v.name || "Standard"}</small></td><td data-label="SKU" className="pa-mono">{v.sku || "—"}</td><td data-label="Fiyat">{money(v.price, v.currency)}</td><td data-label="Stok"><strong>{v.stock}</strong></td><td data-label="Durum"><span className={`pa-stock-pill ${v.stock <= 5 ? "low" : "healthy"}`}>{p.availabilityStatus === "RESTOCK_PENDING" ? "Stok bekleniyor" : p.availabilityStatus === "PREORDER" ? "Ön sipariş" : p.availabilityStatus === "DISCONTINUED" ? "Satış dışı" : v.stock <= 5 ? "Düşük stok" : "Stokta"}</span></td></tr>)}
                  {!products.some(p => p.status!=="ARCHIVED" && p.variants.length) && <tr><td colSpan={5} className="pa-empty">Henüz varyant kaydı yok.</td></tr>}
                </tbody></table></div>
                <p className="pa-footnote">Stok ve varyant fiyatı düzenleme endpointi henüz mevcut değil. Bu ekran şu an canlı veriyi salt okunur gösterir.</p>
              </section>
            </>
          )}

          {section === "categories" && (
            <>
              <div className="pa-heading-row"><div><p className="pa-eyebrow">MAĞAZA YAPISI / 04</p><h1>Kategoriler<span>.</span></h1><p className="pa-subtitle">Ana menünün ürün gruplarını buradan yönet.</p></div><button className="pa-button pa-button-primary" onClick={() => setCategoryModal("new")}>＋ Yeni kategori</button></div>
              <section className="pa-category-grid">{categories.map((c, i) => <article className="pa-category-card" key={c.id}><div className="pa-category-card-top"><span className="pa-category-index">{String(i + 1).padStart(2, "0")}</span><span className={`pa-status ${c.isActive === false ? "muted" : "published"}`}>{c.isActive === false ? "Pasif" : "Aktif"}</span></div><h2>{c.name}</h2><p>{c.description || "Açıklama eklenmemiş."}</p><div className="pa-category-card-bottom"><span>{c._count?.products ?? 0} ürün</span><button className="pa-edit-link" onClick={() => setCategoryModal(c)}>Düzenle ↗</button></div></article>)}
                {!categories.length && <div className="pa-panel pa-empty">Henüz kategori oluşturulmamış.</div>}</section>
            </>
          )}

          {section === "storefront" && (
            <StorefrontEditor
              value={storefrontSettings}
              products={products}
              loading={storefrontLoading}
              loadError={storefrontLoadError}
              saving={storefrontSaving}
              onSave={saveStorefrontSettings}
              onDirtyChange={handleStorefrontDirtyChange}
            />
          )}
          {section === "notifications" && (
            <StockNotificationManagement
              rows={stockNotifications}
              loading={stockNotificationsLoading}
              onComplete={async (id) => {
                await api(`/api/admin/stock-notifications/${id}/complete`, { method: "PATCH" });
                setStockNotifications(old => old.filter(row => row.id !== id));
                flash("Stok bildirimi talebi tamamlandı olarak işaretlendi.");
              }}
            />
          )}
          {section === "analytics" && <AnalyticsDashboard data={analytics} loading={analyticsLoading} days={analyticsDays} onDays={setAnalyticsDays} />}
      {section === "users" && (
            <UserManagement
              users={users}
              loading={usersLoading}
              query={usersQuery}
              onQuery={setUsersQuery}
              currentUserId={user?.id || ""}
              onChanged={(updated) => setUsers(old => old.map(item => item.id === updated.id ? updated : item))}
              onNotice={flash}
            />
          )}
          {section === "carts" && <CartManagement carts={carts} loading={cartsLoading} query={cartsQuery} onQuery={setCartsQuery} />}
          {section === "contact" && (
            <section className="pa-contact-page">
              <div className="pa-heading-row"><div><p className="pa-eyebrow">MAĞAZA / İLETİŞİM</p><h1>İletişim<span>.</span></h1><p className="pa-subtitle">Ürün sayfalarında kullanılacak WhatsApp Business kullanıcı adını, telefon numarasını veya doğrudan sohbet bağlantısını yönet.</p></div></div>
              <div className="pa-panel pa-contact-panel">
                {contactLoading ? <p className="pa-empty">Ayarlar yükleniyor…</p> : <>
                  <label className="pa-field"><span>WhatsApp kullanıcı adı</span><input type="text" value={contactUsername} onChange={event => setContactUsername(event.target.value)} placeholder="pepvit" autoComplete="off" /></label>
                  <p className="pa-footnote">@ işareti olmadan yaz. 3–35 karakter; küçük harf, rakam, nokta ve alt çizgi kullan. Örnek: pepvit veya pep.vit. WhatsApp kullanıcı adları hesabında ve bölgenizde etkinleştirilmiş olmalı; müşteriler seni tam kullanıcı adınla arayabilir.</p>
                  <label className="pa-field"><span>WhatsApp telefon numarası (isteğe bağlı)</span><input type="tel" value={contactPhone} onChange={event => setContactPhone(event.target.value)} placeholder="+90 5xx xxx xx xx" autoComplete="tel" /></label>
                  <label className="pa-field"><span>WhatsApp Business kısa bağlantısı (isteğe bağlı)</span><input type="url" value={contactDirectLink} onChange={event => setContactDirectLink(event.target.value)} placeholder="https://wa.me/message/..." autoComplete="url" /></label>
                  <p className="pa-footnote">WhatsApp Business uygulamasındaki Araçlar → Kısa bağlantı bölümünden oluşturduğun resmi bağlantıyı buraya ekleyebilirsin. Bu bağlantı varsa buton doğrudan sohbeti açar; yalnızca kullanıcı adı girilmişse ziyaretçi adı kopyalayıp WhatsApp içinde arayabilir.</p>
                  <button className="pa-button pa-button-primary" type="button" onClick={() => void saveContactDetails()} disabled={contactSaving}>{contactSaving ? "Kaydediliyor…" : "WhatsApp bilgilerini kaydet"}</button>
                </>}
              </div>
            </section>
          )}
        </div>
      </main>

      {productModal && <ProductDialog key={productModal === "new" ? "new-product" : productModal.id} value={productModal === "new" ? null : productModal} categories={categories} products={products} onClose={() => setProductModal(null)} onSave={saveProduct} onDelete={archiveProduct} />}
      {categoryModal && <CategoryDialog value={categoryModal === "new" ? null : categoryModal} onClose={() => setCategoryModal(null)} onSave={saveCategory} />}
      {confirmSectionChange && <UnsavedChangesDialog changes={storefrontDirtyAreas} onStay={()=>setConfirmSectionChange(null)} onDiscard={()=>{
        const next=confirmSectionChange; setConfirmSectionChange(null); setStorefrontDirty(false); setStorefrontDirtyAreas([]);
        if(next==="storefront"){setStorefrontLoading(true);setStorefrontLoadError("");}
        if(next==="users")setUsersLoading(true); if(next==="carts")setCartsLoading(true); if(next==="contact")setContactLoading(true);
        setSection(next);
      }}/>}
    </div>
  );
}

function StockNotificationManagement({rows,loading,onComplete}:{rows:StockNotification[];loading:boolean;onComplete:(id:string)=>Promise<void>}) {
  const [query,setQuery]=useState("");
  const [busyId,setBusyId]=useState<string|null>(null);
  const filtered=rows.filter(row=>[
    row.user?.firstName,row.user?.lastName,row.user?.email,row.product?.name,row.product?.slug,
    ...(row.product?.variants||[]).flatMap(variant=>[variant.name,variant.sku]),
  ].some(value=>String(value||"").toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr"))));
  const complete=async(id:string)=>{
    setBusyId(id);
    try{await onComplete(id);}finally{setBusyId(null);}
  };
  return <section className="pa-stock-notifications-page">
    <div className="pa-heading-row"><div><p className="pa-eyebrow">MÜŞTERİ TALEPLERİ / STOK TAKİBİ</p><h1>Stok bildirimleri<span>.</span></h1><p className="pa-subtitle">Stokta olmayan ürünler için haber bekleyen müşterileri ve ürün varyantlarını görüntüle.</p></div><strong className="pa-big-number">{rows.length.toString().padStart(2,"0")}</strong></div>
    <div className="pa-toolbar"><label className="pa-search"><span>⌕</span><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Müşteri, e-posta, ürün veya SKU ara..."/></label><span className="pa-result-count">{filtered.length} bekleyen talep</span></div>
    <p className="pa-stock-notification-note">Bu liste müşterilerin stok bildirimi taleplerini gösterir. Otomatik e-posta veya WhatsApp mesajı gönderilmez; müşteriye ulaştıktan sonra talebi tamamlandı olarak işaretleyebilirsin.</p>
    <div className="pa-stock-notification-list">
      {loading?<div className="pa-panel pa-empty">Stok bildirimleri yükleniyor…</div>:filtered.map(row=>{
        const fullName=[row.user?.firstName,row.user?.lastName].filter(Boolean).join(" ")||"İsimsiz kullanıcı";
        return <article className="pa-panel pa-stock-notification-card" key={row.id}>
          <div className="pa-stock-notification-product">{row.product?.imageUrl?<img src={row.product.imageUrl} alt=""/>:<div className="pa-product-placeholder">P.</div>}<div><span className="pa-eyebrow">ÜRÜN</span><strong>{row.product?.name||"Silinmiş ürün"}</strong><small>{row.product?.slug||"—"}</small><small>{(row.product?.variants||[]).map(variant=>`${variant.name||"Standard"}: ${variant.stock} adet${variant.sku?` · ${variant.sku}`:""}`).join(" / ")||"Varyant bilgisi yok"}</small></div></div>
          <div className="pa-stock-notification-user"><span className="pa-eyebrow">HABER BEKLEYEN MÜŞTERİ</span><strong>{fullName}</strong><a href={`mailto:${row.user?.email}`}>{row.user?.email}</a><small>Talep: {new Date(row.createdAt).toLocaleString("tr-TR")}</small></div>
          <button type="button" className="pa-button pa-button-primary" disabled={busyId===row.id} onClick={()=>void complete(row.id)}>{busyId===row.id?"Kaydediliyor…":"Talebi tamamlandı işaretle"}</button>
        </article>;
      })}
      {!loading&&!filtered.length&&<div className="pa-panel pa-empty">{rows.length?"Aramana uygun talep bulunamadı.":"Henüz bekleyen stok bildirimi yok."}</div>}
    </div>
  </section>;
}

function AnalyticsDashboard({data,loading,days,onDays}:{data:AnalyticsOverview|null;loading:boolean;days:number;onDays:(value:number)=>void}){
 const max=Math.max(1,...(data?.scrollDepth||[]).map(r=>r.visitors));
 const BarList=({title,rows}:{title:string;rows:AnalyticsOverview["topProducts"]})=><section className="pa-panel pa-analytics-list"><div className="pa-panel-head"><div><p className="pa-eyebrow">EN ÇOK İLGİ GÖREN</p><h2>{title}</h2></div></div>{rows.length?rows.map((r,i)=><div className="pa-analytics-row" key={r.id}><span className="pa-analytics-rank">{String(i+1).padStart(2,"0")}</span><div className="pa-analytics-row-main"><strong>{r.label||"Adsız"}</strong><span><i style={{width:`${Math.max(4,Math.round(r.events/Math.max(1,rows[0].events)*100))}%`}}/></span></div><div className="pa-analytics-row-count"><strong>{r.events}</strong><small>{r.visitors} kişi</small></div></div>):<p className="pa-empty">Henüz yeterli veri yok.</p>}</section>;
 return <section className="pa-analytics-page"><div className="pa-heading-row"><div><p className="pa-eyebrow">MAĞAZA DAVRANIŞI / ANALİZ</p><h1>Ziyaretler<span>.</span></h1><p className="pa-subtitle">Hangi alanların ilgi gördüğünü, ziyaretçilerin sayfada ne kadar ilerlediğini ve hangi ürünlere baktığını gör.</p></div><label className="pa-period-select">Tarih aralığı<select value={days} onChange={e=>onDays(Number(e.target.value))}><option value={7}>Son 7 gün</option><option value={30}>Son 30 gün</option><option value={90}>Son 90 gün</option></select></label></div>
 {loading?<div className="pa-loading"><span className="pa-loader"/> Ziyaret verileri yükleniyor…</div>:!data?<div className="pa-panel pa-empty">Veriler yüklenemedi. Analitik izni veren ziyaretçiler geldikçe burada sonuçlar görünür.</div>:<>
 <div className="pa-stat-grid pa-analytics-stats"><Stat label="Tekil ziyaretçi" value={data.visitors} note={`${days} günlük dönem`} icon="♙"/><Stat label="Sayfa görüntüleme" value={data.pageViews} note="Ana sayfa açılışları" icon="◫"/><Stat label="Ürün inceleme" value={data.productViews} note={`${data.productVisitors} kişi · ${data.quickPreviews} hızlı önizleme`} icon="▤"/><Stat label="Kategori seçimi" value={data.categorySelections} note="Kategori butonlarına tıklama" icon="⌘"/><Stat label="Sepete ekleme" value={data.cartAdds} note="Başarılı ekleme işlemleri" icon="＋"/></div>
 <div className="pa-analytics-grid"><section className="pa-panel pa-scroll-panel"><div className="pa-panel-head"><div><p className="pa-eyebrow">ANA SAYFA / KAYDIRMA</p><h2>Sayfada ne kadar ilerlediler?</h2></div></div><p className="pa-analytics-note">Her çizgi, bu noktaya ulaşan farklı ziyaretçileri gösterir.</p>{data.scrollDepth.map(r=><div className="pa-scroll-row" key={r.percent}><span>%{r.percent}</span><div className="pa-scroll-track"><i style={{width:`${Math.round(r.visitors/max*100)}%`}}/></div><strong>{r.visitors}</strong></div>)}</section><section className="pa-panel pa-scroll-panel"><div className="pa-panel-head"><div><p className="pa-eyebrow">SAYFADA GEZİNME</p><h2>En çok görüntülenen alanlar</h2></div></div>{data.topSections.length?data.topSections.map(r=><div className="pa-simple-metric" key={r.id}><span>{r.label}</span><strong>{r.visitors} kişi</strong></div>):<p className="pa-empty">Henüz bölüm verisi yok.</p>}</section></div>
 <div className="pa-analytics-grid"><BarList title="En çok incelenen ürünler" rows={data.topProducts}/><BarList title="En çok seçilen kategoriler" rows={data.topCategories}/></div><div className="pa-analytics-grid"><BarList title="En çok görüntülenen ürün açıklamaları" rows={data.topDescriptions}/><BarList title="Ürün sayfasında ilgi gören bölümler" rows={data.topProductSections}/></div><BarList title="En çok açılan ürün bilgi alanları" rows={data.topProductFields}/>
 <p className="pa-analytics-footnote">{data.trackedEvents.toLocaleString("de-DE")} anonim hareket kaydedildi. {data.sampleLimit?"Rapor son 30.000 hareket üzerinden hesaplandı. ":""}Takip yalnızca ziyaretçi izin verdikten sonra başlar; IP, e-posta veya hesap bilgisi kaydedilmez.</p>
 </>}</section>;
}

function Stat({label, value, note, icon, alert}: {label:string; value:number; note:string; icon:string; alert?:boolean}) {
  return <article className={`pa-stat ${alert ? "alert" : ""}`}><div className="pa-stat-top"><span>{label}</span><b>{icon}</b></div><strong>{value.toLocaleString("de-DE")}</strong><small>{note}</small></article>;
}

function ProductTable({products, onEdit}: {products:Product[]; onEdit:(p:Product)=>void}) {
  return <div className="pa-table-wrap"><table className="pa-table pa-product-table"><thead><tr><th>ÜRÜN</th><th>KATEGORİ</th><th>FİYAT</th><th>STOK</th><th>DURUM</th><th /></tr></thead><tbody>
    {products.map(p => { const v = p.variants?.[0]; const stock = p.variants.reduce((n,x) => n + Number(x.stock || 0),0); return <tr key={p.id}>
      <td data-label="Ürün"><div className="pa-product-cell">{p.imageUrl ? <img src={p.imageUrl} alt="" /> : <div className="pa-product-placeholder">P.</div>}<div className="pa-product-copy"><strong title={p.name}>{p.name}</strong><small title={p.slug}>{p.slug}</small></div></div></td>
      <td data-label="Kategori">{p.categoryRef?.name || "—"}</td><td data-label="Fiyat">{v ? money(v.price, v.currency) : "—"}</td><td data-label="Toplam stok"><strong>{stock}</strong></td>
      <td data-label="Durum"><span className={`pa-status ${p.status === "PUBLISHED" ? "published" : "muted"}`}>{statusLabel[p.status] || p.status}</span><small className="pa-availability-inline">{statusLabel[p.availabilityStatus||"AVAILABLE"]}</small></td>
      <td data-label="İşlem"><button className="pa-row-action" onClick={() => onEdit(p)} aria-label={`${p.name} düzenle`}>↗</button></td>
    </tr>; })}
    {!products.length && <tr><td colSpan={6} className="pa-empty">Aramana uygun ürün bulunamadı.</td></tr>}
  </tbody></table></div>;
}

function CartManagement({ carts, loading, query, onQuery }: { carts: CartRecord[]; loading: boolean; query: string; onQuery: (value: string) => void }) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const filtered = carts.filter(cart => [
    cart.cartNumber, cart.status, cart.user?.firstName, cart.user?.lastName, cart.user?.email,
    ...cart.items.flatMap(item => [item.productName, item.variantName, item.variant?.sku]),
  ].some(value => String(value || "").toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr"))));
  const statusName: Record<string, string> = { ACTIVE: "Aktif", CONTACTED: "İletişime geçildi", CONVERTED: "Dönüştürüldü", ABANDONED: "Terk edildi" };
  return <>
    <div className="pa-heading-row"><div><p className="pa-eyebrow">SİPARİŞ ÖNCESİ / SEPET YÖNETİMİ</p><h1>Sepetler<span>.</span></h1><p className="pa-subtitle">Müşterilerin sepetlerini ve ürün detaylarını görüntüle.</p></div><strong className="pa-big-number">{carts.length.toString().padStart(2, "0")}</strong></div>
    <div className="pa-toolbar"><label className="pa-search"><span>⌕</span><input value={query} onChange={event => onQuery(event.target.value)} placeholder="Sepet no, müşteri, e-posta, ürün veya SKU ara..." /></label><span className="pa-result-count">{filtered.length} sepet</span></div>
    <section className="pa-cart-list">
      {loading ? <div className="pa-panel pa-empty">Sepetler yükleniyor…</div> : filtered.map(cart => {
        const isOpen = expanded.includes(cart.id);
        const total = cart.items.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0);
        const currency = cart.items[0]?.currency || "TRY";
        return <article className={`pa-panel pa-cart-card ${isOpen ? "is-open" : ""}`} key={cart.id}>
          <button className="pa-cart-summary" type="button" onClick={() => setExpanded(old => isOpen ? old.filter(id => id !== cart.id) : [...old, cart.id])} aria-expanded={isOpen}>
            <span className="pa-cart-main"><strong>{cart.cartNumber}</strong><small>{cart.user?.firstName} {cart.user?.lastName} · {cart.user?.email}</small></span>
            <span className="pa-cart-meta"><span className={`pa-status ${cart.status === "ACTIVE" ? "published" : "muted"}`}>{statusName[cart.status] || cart.status}</span><small>{new Date(cart.updatedAt || cart.createdAt).toLocaleString("tr-TR")}</small></span>
            <span className="pa-cart-total">{money(total, currency)}<small>{cart.items.length} ürün · {cart.items.reduce((sum, item) => sum + item.quantity, 0)} adet</small></span>
            <b className="pa-cart-chevron">{isOpen ? "−" : "+"}</b>
          </button>
          {isOpen && <div className="pa-cart-items">
            {!cart.items.length ? <p className="pa-empty">Bu sepette ürün bulunmuyor.</p> : <div className="pa-table-wrap"><table className="pa-table"><thead><tr><th>ÜRÜN</th><th>VARYANT</th><th>SKU</th><th>ADET</th><th>BİRİM FİYAT</th><th>TOPLAM</th></tr></thead><tbody>
              {cart.items.map(item => <tr key={item.id}><td data-label="Ürün"><strong>{item.productName}</strong></td><td data-label="Varyant">{item.variantName || "—"}</td><td data-label="SKU" className="pa-mono">{item.variant?.sku || "—"}</td><td data-label="Adet">{item.quantity}</td><td data-label="Birim fiyat">{money(item.unitPrice, item.currency)}</td><td data-label="Toplam"><strong>{money(Number(item.unitPrice) * item.quantity, item.currency)}</strong></td></tr>)}
            </tbody></table></div>}
          </div>}
        </article>;
      })}
      {!loading && !filtered.length && <div className="pa-panel pa-empty">Aramana uygun sepet bulunamadı.</div>}
    </section>
  </>;
}

function UserManagement({ users, loading, query, onQuery, currentUserId, onChanged, onNotice }: {
  users: User[];
  loading: boolean;
  query: string;
  onQuery: (value: string) => void;
  currentUserId: string;
  onChanged: (user: User) => void;
  onNotice: (message: string) => void;
}) {
  const [selected, setSelected] = useState<User | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetPassword, setResetPassword] = useState("");
  const [error, setError] = useState("");
  const filtered = users.filter(user => [user.firstName, user.lastName, user.email, user.accessLevel, user.status]
    .some(value => String(value || "").toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr"))));
  const save = async () => {
    if (!selected) return;
    setSaving(true); setError("");
    try {
      const updated = await api<User>(`/api/admin/users/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          firstName: selected.firstName,
          lastName: selected.lastName,
          email: selected.email,
          accessLevel: selected.accessLevel,
          status: selected.status,
        }),
      });
      onChanged(updated); setSelected(null); onNotice("Kullanıcı bilgileri güncellendi.");
    } catch (err) { setError(err instanceof Error ? err.message : "Kullanıcı güncellenemedi."); }
    finally { setSaving(false); }
  };
  const changePassword = async () => {
    if (!selected || resetPassword.length < 8) { setError("Yeni şifre en az 8 karakter olmalı."); return; }
    setSaving(true); setError("");
    try {
      await api(`/api/admin/users/${selected.id}/password`, {
        method: "POST", body: JSON.stringify({ password: resetPassword }),
      });
      setResetPassword(""); onNotice("Kullanıcı şifresi yenilendi.");
    } catch (err) { setError(err instanceof Error ? err.message : "Şifre yenilenemedi."); }
    finally { setSaving(false); }
  };
  return <>
    <div className="pa-heading-row"><div><p className="pa-eyebrow">HESAP YÖNETİMİ / 06</p><h1>Kullanıcılar<span>.</span></h1><p className="pa-subtitle">Hesapları, rolleri ve erişim durumlarını yönet.</p></div><strong className="pa-big-number">{users.length.toString().padStart(2,"0")}</strong></div>
    <div className="pa-toolbar"><label className="pa-search"><span>⌕</span><input value={query} onChange={e=>onQuery(e.target.value)} placeholder="İsim, e-posta veya rol ara..."/></label><span className="pa-result-count">{filtered.length} kullanıcı</span></div>
    <section className="pa-panel"><div className="pa-table-wrap"><table className="pa-table"><thead><tr><th>KULLANICI</th><th>E-POSTA</th><th>ROL</th><th>HESAP DURUMU</th><th>KAYIT TARİHİ</th><th/></tr></thead><tbody>
      {loading ? <tr><td colSpan={6} className="pa-empty"><span className="pa-loader"/> Kullanıcılar yükleniyor…</td></tr> : filtered.map(item=><tr key={item.id}>
        <td><strong>{item.firstName} {item.lastName}</strong>{item.id===currentUserId&&<small>Senin hesabın</small>}</td>
        <td>{item.email}</td><td>{item.accessLevel}</td><td><span className={`pa-status ${item.status==="ACTIVE"?"published":"muted"}`}>{item.status==="ACTIVE"?"Aktif":item.status==="SUSPENDED"?"Askıya alındı":"Silinmiş"}</span></td>
        <td>{item.createdAt?new Date(item.createdAt).toLocaleDateString("de-DE"):"—"}</td>
        <td><button className="pa-row-action" onClick={()=>{setSelected({...item});setResetPassword("");setError("");}}>↗</button></td>
      </tr>)}
      {!loading&&!filtered.length&&<tr><td colSpan={6} className="pa-empty">Kullanıcı bulunamadı.</td></tr>}
    </tbody></table></div></section>
    {selected&&<div className="pa-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setSelected(null);}}><div className="pa-dialog pa-dialog-small">
      <div className="pa-dialog-head"><div><p className="pa-eyebrow">HESAP DETAYI</p><h2>Kullanıcıyı düzenle</h2></div><button className="pa-close" onClick={()=>setSelected(null)}>×</button></div>
      <div className="pa-form-grid">
        <label>Ad<input value={selected.firstName||""} onChange={e=>setSelected({...selected,firstName:e.target.value})}/></label>
        <label>Soyad<input value={selected.lastName||""} onChange={e=>setSelected({...selected,lastName:e.target.value})}/></label>
        <label className="wide">E-posta<input type="email" value={selected.email} onChange={e=>setSelected({...selected,email:e.target.value})}/></label>
        <label>Rol<select value={selected.accessLevel} onChange={e=>setSelected({...selected,accessLevel:e.target.value as User["accessLevel"]})}><option value="USER">USER</option><option value="STAFF">STAFF</option><option value="ADMIN">ADMIN</option></select></label>
        <label>Durum<select value={selected.status} onChange={e=>setSelected({...selected,status:e.target.value as User["status"]})}><option value="ACTIVE">Aktif</option><option value="SUSPENDED">Askıya al</option><option value="DELETED">Silinmiş</option></select></label>
      </div>
      <div className="pa-user-password"><h3>Şifre sıfırlama</h3><p>Yeni şifreyi kullanıcıya güvenli bir kanaldan ilet. Şifre hiçbir zaman listede gösterilmez.</p><input type="password" autoComplete="new-password" value={resetPassword} onChange={e=>setResetPassword(e.target.value)} placeholder="Yeni şifre (en az 8 karakter)"/><button className="pa-button pa-button-quiet" disabled={saving||resetPassword.length<8} onClick={()=>void changePassword()}>Şifreyi yenile</button></div>
      {error&&<div className="pa-form-error">{error}</div>}
      <div className="pa-dialog-actions"><button className="pa-button pa-button-quiet" onClick={()=>setSelected(null)} disabled={saving}>Vazgeç</button><button className="pa-button pa-button-primary" onClick={()=>void save()} disabled={saving}>{saving?"Kaydediliyor…":"Değişiklikleri kaydet"}</button></div>
    </div></div>}
  </>;
}

type ProductImageDraft = { url: string; altText: string; isPrimary: boolean };
type BundleItemDraft={variantId:string;quantity:number;isOptional:boolean};
type VariantDraft = { id?: string; name: string; sku: string; price: string; stock: string; options: Record<string,string[]> };
type DetailField = { id: string; label: string; value: string };
type DetailSection = { id: string; title: string; fields: DetailField[] };

const makeId = () => `field-${Math.random().toString(36).slice(2,9)}`;
const defaultSections = (): DetailSection[] => [
  { id:"overview", title:"Ürün bilgileri", fields:[{id:makeId(),label:"Marka",value:""},{id:makeId(),label:"Model / seri",value:""},{id:makeId(),label:"Ürün kodu",value:""},{id:makeId(),label:"Menşei",value:""}]},
  { id:"package", title:"Ambalaj ve içerik", fields:[{id:makeId(),label:"Ambalaj tipi",value:""},{id:makeId(),label:"Net miktar",value:""},{id:makeId(),label:"Paket içeriği",value:""}]},
  { id:"specs", title:"Teknik özellikler", fields:[{id:makeId(),label:"Özellik",value:""},{id:makeId(),label:"Saklama koşulları",value:""},{id:makeId(),label:"Üretici bilgisi",value:""}]},
];

function ProductDialog({value,categories,products,onClose,onSave,onDelete}:{value:Product|null;categories:Category[];products:Product[];onClose:()=>void;onSave:(f:Record<string,unknown>,id?:string)=>Promise<void>;onDelete:(id:string)=>Promise<void>}) {
  const existingDetails = value?.details ?? {};
  const existingPdf = (existingDetails as any)?.pdf || {};
  const [tab,setTab] = useState("content");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [imageWarnings,setImageWarnings] = useState<string[]>([]);
  const [form,setForm] = useState({
    name:value?.name || "", slug:value?.slug || "", description:value?.description || "",
    type:value?.type || "STANDARD", status:value?.status || "DRAFT", availabilityStatus:value?.availabilityStatus || "AVAILABLE",
    complianceStatus:value?.complianceStatus || "UNREVIEWED", complianceNote:value?.complianceNote || "",
    categoryId:value?.categoryId || "", label:value?.label || "",
  });
  const [images,setImages] = useState<ProductImageDraft[]>(() => {
    const saved = (value?.images ?? []).map((im)=>({url:im.url,altText:im.altText||"",isPrimary:!!im.isPrimary})) || [];
    if (!saved.length && value?.imageUrl) saved.push({url:value.imageUrl,altText:value.name,isPrimary:true});
    return saved;
  });
  const [imageUrl,setImageUrl] = useState("");
  const [libraryOpen,setLibraryOpen]=useState(false);
  const [libraryItems,setLibraryItems]=useState<MediaAsset[]>([]);
  const [libraryLoading,setLibraryLoading]=useState(false);
  const openLibrary=async()=>{
    setLibraryOpen(true);setLibraryLoading(true);
    try{setLibraryItems(await api<MediaAsset[]>("/api/admin/media"));}
    catch(e){setError(e instanceof Error?e.message:"Fotoğraf kütüphanesi açılamadı.");setLibraryOpen(false);}
    finally{setLibraryLoading(false);}
  };
  const selectLibraryImage=(asset:MediaAsset)=>{
    const url=`${API}${asset.url}`;
    setImages(old=>old.length>=8?old:[...old,{url,altText:asset.name,isPrimary:old.length===0}]);
    setLibraryOpen(false);
  };

  const [variants,setVariants] = useState<VariantDraft[]>(() => value?.variants?.length
    ? value.variants.map((v)=>({id:v.id,name:v.name||"Standard",sku:v.sku||"",price:String(v.price??""),stock:String(v.stock??0),options:v.options||{}}))
    : [{name:"Standard",sku:"",price:"",stock:"0",options:{}}]);
  const [sections,setSections] = useState<DetailSection[]>(() => Array.isArray(existingDetails?.sections) ? existingDetails.sections : defaultSections());
  const [pdfTitle,setPdfTitle] = useState<string>(existingPdf.title || `${value?.name || "Ürün"} — Ürün Bilgi Formu`);
  const [pdfContent,setPdfContent] = useState<string>(existingPdf.content || "Bu belge ürün sayfasındaki bilgiler kullanılarak otomatik oluşturulur.\n\nÜrün açıklaması ve teknik bilgiler aşağıda yer alır.");
  const [pdfUrl,setPdfUrl] = useState<string>(existingPdf.fileUrl || "");
  const [pdfFileName,setPdfFileName] = useState<string>(existingPdf.fileName || "");
  const [pdfMembersOnly,setPdfMembersOnly]=useState(Boolean(existingPdf.membersOnly));
  const [productAnalytics,setProductAnalytics]=useState<{views:number;visitors:number;favorites:{count:number;users:{id:string;firstName:string;lastName:string;email:string;createdAt:string}[]};description:{percent:number;visitors:number};sections:{id:string;title:string;percent:number;visitors:number}[];fields:{id:string;label:string;percent:number;visitors:number}[]}|null>(null);
  const [bundleItems,setBundleItems]=useState<BundleItemDraft[]>(()=> (value?.bundleItems||[]).map(item=>({variantId:item.variantId||item.includedVariant?.id,quantity:Number(item.quantity||1),isOptional:Boolean(item.isOptional)})));
  const [optionGroups,setOptionGroups] = useState<{id:string;name:string;choices:string[]}[]>(() => Array.isArray(existingDetails?.optionGroups) ? existingDetails.optionGroups : []);
  const [confirmDiscard,setConfirmDiscard] = useState(false);
  const [showDeleteConfirm,setShowDeleteConfirm] = useState(false);
  const [deleteConfirmation,setDeleteConfirmation] = useState("");
  const [deleting,setDeleting] = useState(false);
  const initialDraft = useRef<string | null>(null);
  const draftSnapshot = {form,images,imageUrl,variants,sections,pdfTitle,pdfContent,pdfUrl,pdfFileName,pdfMembersOnly,bundleItems,optionGroups};
  const draftSignature = JSON.stringify(draftSnapshot);
  if (initialDraft.current === null) initialDraft.current = draftSignature;
  const isDirty = draftSignature !== initialDraft.current;
  const initialSnapshot = JSON.parse(initialDraft.current) as typeof draftSnapshot;
  const productChangeLabels: Record<keyof typeof draftSnapshot,string> = {
    form:"Temel bilgiler ve yayın ayarları", images:"Ürün fotoğrafları", imageUrl:"Fotoğraf URL alanı",
    variants:"Fiyatlar, SKU ve stoklar", sections:"Ürün detay bölümleri", pdfTitle:"PDF başlığı",
    pdfContent:"PDF içerik metni", pdfUrl:"PDF dosyası / bağlantısı", pdfFileName:"PDF dosya adı",
    pdfMembersOnly:"PDF erişim ayarı", bundleItems:"Paket içeriği", optionGroups:"Ürün seçenek grupları",
  };
  const changedAreas = (Object.keys(draftSnapshot) as (keyof typeof draftSnapshot)[])
    .filter(key=>JSON.stringify(draftSnapshot[key])!==JSON.stringify(initialSnapshot[key]))
    .map(key=>productChangeLabels[key]);
  useEffect(()=>{if(!isDirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[isDirty]);
  const requestClose = () => { if (busy) return; if (isDirty) setConfirmDiscard(true); else onClose(); };
  useEffect(()=>{if(!value?.id)return;let cancelled=false;api<{views:number;visitors:number;favorites:{count:number;users:{id:string;firstName:string;lastName:string;email:string;createdAt:string}[]};description:{percent:number;visitors:number};sections:{id:string;title:string;percent:number;visitors:number}[];fields:{id:string;label:string;percent:number;visitors:number}[]}>(`/api/analytics/products/${value.id}?days=30`).then(data=>{if(!cancelled)setProductAnalytics(data);}).catch(()=>{if(!cancelled)setProductAnalytics(null);});return()=>{cancelled=true;};},[value?.id]);
  const possibleBundleVariants=products.filter(p=>p.id!==value?.id&&p.status==="PUBLISHED").flatMap(p=>p.variants.map(v=>({variantId:v.id,label:`${p.name} · ${v.name||"Standart"}`,stock:v.stock})));
  const set = (key:string,val:string) => setForm(old=>({...old,[key]:val}));
  const primaryImage = images.find(x=>x.isPrimary)?.url || images[0]?.url || "";
  const addImage = () => {
    const url=imageUrl.trim();
    if(!url) return;
    setImages(old=>[...old,{url,altText:form.name,isPrimary:old.length===0}]);
    setImageUrl("");
  };
  const addPdfFile = async (file?: File) => {
    if (!file) return;
    if (file.type !== "application/pdf") { setError("Yalnızca PDF dosyası yükleyebilirsin."); return; }
    if (file.size > 700 * 1024) { setError("PDF dosyası en fazla 700 KB olabilir."); return; }
    try {
      const dataUrl = await new Promise<string>((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("PDF dosyası okunamadı."));
        reader.readAsDataURL(file);
      });
      setPdfUrl(dataUrl);
      setPdfFileName(file.name);
      setError("");
    } catch (err) { setError(err instanceof Error ? err.message : "PDF yüklenemedi."); }
  };
  const formatFileSize = (bytes:number) => bytes >= 1024*1024
    ? `${(bytes/(1024*1024)).toFixed(2)} MB` : `${Math.max(1,Math.round(bytes/1024))} KB`;

  const compressImage = async (file:File):Promise<string> => {
    const bitmap = await createImageBitmap(file);
    try {
      const maxDimension = 2000;
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Fotoğraf sıkıştırma başlatılamadı.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
        result=>result?resolve(result):reject(new Error("Fotoğraf sıkıştırılamadı.")),
        "image/webp", 0.82
      ));
      if (blob.size > 3*1024*1024) {
        const smaller = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
          result=>result?resolve(result):reject(new Error("Fotoğraf küçültülemedi.")),
          "image/webp", 0.68
        ));
        if (smaller.size < blob.size) return await blobToDataUrl(smaller);
      }
      return await blobToDataUrl(blob);
    } finally { bitmap.close(); }
  };

  const blobToDataUrl = (blob:Blob) => new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(new Error("Görsel okunamadı."));
    reader.readAsDataURL(blob);
  });

  const addFiles = async (files:FileList|null) => {
    if(!files) return;
    const selected=Array.from(files);
    const accepted=selected.filter(file=>file.type.startsWith("image/") && ["image/jpeg","image/png","image/webp"].includes(file.type));
    const warnings:string[]=[];
    selected.filter(file=>!accepted.includes(file)).forEach(file=>warnings.push(`${file.name}: Desteklenmeyen dosya türü.`));
    if(accepted.length+images.length>8){
      warnings.push(`En fazla 8 görsel ekleyebilirsin. Şu an ${images.length} görsel bulunuyor; bu seçimde ${accepted.length} dosya var.`);
      setImageWarnings(warnings); return;
    }
    const tooLarge=accepted.filter(file=>file.size>20*1024*1024);
    tooLarge.forEach(file=>warnings.push(`${file.name} — ${formatFileSize(file.size)} (tek dosya için 20 MB kaynak sınırı aşıldı).`));
    const candidates=accepted.filter(file=>!tooLarge.includes(file));
    try {
      const converted=await Promise.all(candidates.map(async file=>{
        try { return {file,url:await compressImage(file)}; }
        catch { return {file,url:await blobToDataUrl(file)}; }
      }));
      const existingEncodedBytes=images.reduce((sum,image)=>sum+(image.url.startsWith("data:")?image.url.length:0),0);
      let totalBytes=existingEncodedBytes;
      const acceptedUrls:{file:File;url:string}[]=[];
      for(const item of converted){
        const estimatedBytes=item.url.length;
        if(estimatedBytes>3*1024*1024){
          warnings.push(`${item.file.name} — sıkıştırılmış veri boyutu ${formatFileSize(estimatedBytes)}. Tek fotoğraf sınırı 3 MB.`);
          continue;
        }
        if(totalBytes+estimatedBytes>8*1024*1024){
          warnings.push(`${item.file.name} — ${formatFileSize(estimatedBytes)}. Fotoğrafların toplam veri sınırı (8 MB) aşılacağı için eklenmedi.`);
          continue;
        }
        totalBytes+=estimatedBytes;
        acceptedUrls.push(item);
      }
      if(acceptedUrls.length){
        setImages(old=>[...old,...acceptedUrls.map(({url})=>({url,altText:form.name,isPrimary:old.length===0}))]);
      }
      setImageWarnings(warnings);
      setError(warnings.length ? "Bazı fotoğraflar eklenmedi. Ayrıntıları fotoğraf alanında görebilirsin." : "");
    } catch(e){
      setError(e instanceof Error?e.message:"Görseller eklenemedi.");
    }
  };
  const removeOptionGroup = (groupId: string, groupName: string) => {
    setOptionGroups(old => old.filter(group => group.id !== groupId));
    setVariants(old => old.map(variant => {
      const options = { ...variant.options };
      delete options[groupName];
      return { ...variant, options };
    }));
  };
  const updateSection=(sectionId:string,patch:Partial<DetailSection>)=>setSections(old=>old.map(s=>s.id===sectionId?{...s,...patch}:s));
  const updateField=(sectionId:string,fieldId:string,patch:Partial<DetailField>)=>setSections(old=>old.map(s=>s.id===sectionId?{...s,fields:s.fields.map(f=>f.id===fieldId?{...f,...patch}:f)}:s));
  const addSection=()=>setSections(old=>[...old,{id:makeId(),title:"Yeni bölüm",fields:[{id:makeId(),label:"Yeni alan",value:""}]}]);
  const updateVariant=(i:number,patch:Partial<VariantDraft>)=>setVariants(old=>old.map((v,n)=>n===i?{...v,...patch}:v));
  const toggleOption=(variantIndex:number,group:string,choice:string)=>{
    setVariants(old=>old.map((v,i)=>{
      if(i!==variantIndex)return v;
      const current=v.options[group]||[];
      return {...v,options:{...v.options,[group]:current.includes(choice)?current.filter(x=>x!==choice):[...current,choice]}};
    }));
  };
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();setError("");
    const validationErrors:string[]=[];
    if(!form.name.trim()) validationErrors.push("Temel bilgiler → Ürün adı: Mağazada ve ürün detay sayfasında görünecek ürün adını yazmalısın.");
    if(!form.slug.trim()) validationErrors.push("Temel bilgiler → Ürün bağlantısı (URL/slug): Ürünün web adresi için kısa bir bağlantı adı girmelisin. Örn. whey-protein-vanilya.");
    else if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim()))
      validationErrors.push("Temel bilgiler → Ürün bağlantısı (URL/slug): Yalnızca küçük İngilizce harf, rakam ve kelimeler arasında tek tire kullan. Örn. whey-protein.");
    if(!variants.length) validationErrors.push("Fiyat & stok → Ürün seçeneği: En az bir varyant/fiyat satırı eklemelisin. Tek tip ürünlerde “Standart” satırını kullanabilirsin.");
    variants.forEach((variant,index)=>{
      const label=`Fiyat & stok → ${variant.name?.trim() || `Varyant ${index+1}`}`;
      if(String(variant.price).trim()==="" || !Number.isFinite(Number(variant.price)) || Number(variant.price)<0)
        validationErrors.push(`${label} → Satış fiyatı: Boş bırakma; 0 veya daha büyük sayısal bir fiyat gir. Para birimini de kontrol et.`);
      if(String(variant.stock).trim()==="" || !Number.isInteger(Number(variant.stock)) || Number(variant.stock)<0)
        validationErrors.push(`${label} → Stok adedi: 0 veya daha büyük tam sayı gir. Ondalıklı değer kabul edilmez.`);
    });
    if(form.status==="PUBLISHED" && form.complianceStatus!=="APPROVED")
      validationErrors.push("Yayın → Uygunluk onayı: Ürünü yayına almak için “Uygunluk durumu” alanını “Onaylandı” olarak seçmelisin. Henüz onaylanmadıysa ürünü Taslak bırak.");
    if(validationErrors.length){setError(validationErrors.join("\n"));return;}
    setBusy(true);
    try {
      const selectedPrimaryIndex = images.findIndex((image) => image.isPrimary);
      const primaryIndex = selectedPrimaryIndex >= 0 ? selectedPrimaryIndex : (images.length ? 0 : -1);
      const normalizedImages = images.map((image, index) => ({
        ...image,
        isPrimary: index === primaryIndex,
      }));
      const body:Record<string,unknown>={
        ...form,categoryId:form.categoryId||null,imageUrl:normalizedImages.find(x=>x.isPrimary)?.url||null,
        images:normalizedImages,
        variants:variants.map(v=>({...v,price:Number(v.price),stock:Number(v.stock),sku:v.sku.trim()||undefined})),
        details:{...(existingDetails || {}),sections,optionGroups,pdf:{title:pdfTitle,content:pdfContent,fileUrl:pdfUrl.trim(),fileName:pdfFileName,membersOnly:pdfMembersOnly}},
        bundleItems:(form.type==="BUNDLE"||form.type==="COMBINATION")?bundleItems.filter(i=>i.variantId).map(i=>({...i,quantity:Math.max(1,Number(i.quantity)||1)})):[],
      };
      await onSave(body,value?.id);
    }catch(e){setError(e instanceof Error?e.message:"Kaydedilemedi.");}
    finally{setBusy(false);}
  };
  const confirmProductDelete = async () => {
    if (!value || deleteConfirmation.trim() !== "sil") return;
    setDeleting(true);
    try {
      await onDelete(value.id);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Ürün mağazadan kaldırılamadı.");
      setShowDeleteConfirm(false);
    } finally {
      setDeleting(false);
    }
  };
  const tabs=[["content","Genel"],["media","Fotoğraflar"],["variants","Fiyat & stok"],...((form.type==="BUNDLE"||form.type==="COMBINATION")?[["bundle","Paket içeriği"]]:[]),["sections","Ürün detayları"],["pdf","PDF belgesi"],["settings","Yayın"]];
  return <div className="pa-overlay pa-editor-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)requestClose();}}>
    <form className="pa-product-editor" onSubmit={submit}>
      <header className="pa-editor-header"><div><p className="pa-eyebrow">PEP-VIT COMMERCE / PRODUCT STUDIO</p><h2>{value?"Ürün düzenleyici":"Yeni ürün oluştur"}</h2><p>Mağazada görünecek ürün sayfasını düzenle.</p></div><div className="pa-editor-header-actions"><span className="pa-editor-save-state">{busy?"Kaydediliyor…":"Taslak düzenleme"}</span><button type="button" className="pa-close" onClick={requestClose} disabled={busy}>×</button></div></header>
      <nav className="pa-editor-tabs">{tabs.map(([id,label])=><button type="button" key={id} className={tab===id?"active":""} onClick={()=>setTab(id)}>{label}</button>)}</nav>
      <div className="pa-editor-layout">
        <main className="pa-editor-workspace">
          {tab==="content"&&<section className="pa-editor-card"><div className="pa-editor-section-title"><div><span>01 / TEMEL BİLGİLER</span><h3>Ürün içeriği</h3></div><span className="pa-editor-help">Mağaza sayfasındaki ana içerik</span></div>
            <label className="pa-editor-label">Ürün adı <HelpTip text="Mağazada müşterilerin göreceği ürün adı. Kısa ve anlaşılır yazman yeterli."/><input required value={form.name} onChange={e=>set("name",e.target.value)} placeholder="Örn. Ürün adı" /></label>
            <div className="pa-editor-two"><label className="pa-editor-label">URL adresi / slug <HelpTip text="Ürün linkinde kullanılacak kısa adres. Boşluk kullanma; örneğin whey-protein-vanilla."/><input required value={form.slug} onChange={e=>set("slug",e.target.value)} placeholder="urun-adi" /></label><label className="pa-editor-label">Kategori <HelpTip text="Ürünün listeleneceği kategori. Uygun kategori yoksa önce Kategoriler bölümünden ekleyebilirsin."/><select value={form.categoryId} onChange={e=>set("categoryId",e.target.value)}><option value="">Kategori seç</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
            <label className="pa-editor-label">Ürün açıklaması <HelpTip text="Ürünün kısa tanıtımı. Teknik ayrıntıları aşağıdaki Ürün detayları bölümüne yazabilirsin."/>{productAnalytics&&<span className="pa-interest-pill">İlgi %{productAnalytics.description.percent}</span>}<textarea rows={7} value={form.description} onChange={e=>set("description",e.target.value)} placeholder="Ürün hakkında mağazada gösterilecek açıklama..." /></label>
            <div className="pa-editor-two"><label className="pa-editor-label">Ürün tipi <HelpTip text="Standart ürün tek başına satılır. Paket / Bundle birden fazla ürünü bir araya getirir. Kombinasyon, seçenekleri bir arada sunmak içindir."/><select value={form.type} onChange={e=>set("type",e.target.value)}><option value="STANDARD">Standart ürün</option><option value="COMBINATION">Kombinasyon</option><option value="BUNDLE">Paket / Bundle</option></select></label><label className="pa-editor-label">Kart etiketi <HelpTip text="Ürün kartında küçük bir etiket olarak görünür. Örneğin YENİ veya ÇOK SATAN."/><input value={form.label} onChange={e=>set("label",e.target.value)} placeholder="Örn. YENİ" /></label></div>
          </section>}
          {tab==="media"&&<section className="pa-editor-card"><div className="pa-editor-section-title"><div><span>02 / MEDYA KÜTÜPHANESİ</span><h3>Ürün fotoğrafları</h3></div><span className="pa-editor-help">{images.length}/8 görsel</span></div>
            <div className="pa-image-grid">{images.map((im,i)=><div className={`pa-image-tile ${im.isPrimary?"primary":""}`} key={`${i}-${im.url.slice(0,20)}`}><img src={im.url} alt={im.altText}/><div className="pa-image-tile-actions"><button type="button" onClick={()=>setImages(old=>old.map((x,n)=>({...x,isPrimary:n===i})))}>{im.isPrimary?"Ana görsel":"Ana yap"}</button><button type="button" onClick={()=>setImages(old=>old.filter((_,n)=>n!==i).map((x,n)=>({...x,isPrimary:n===0?true:x.isPrimary})))}>Sil</button></div><input aria-label="Görsel açıklaması" value={im.altText} onChange={e=>setImages(old=>old.map((x,n)=>n===i?{...x,altText:e.target.value}:x))} placeholder="Alternatif metin"/></div>)}
              <label className="pa-image-add"><input type="file" accept="image/*" multiple onChange={e=>{void addFiles(e.target.files);e.currentTarget.value="";}}/><strong>＋</strong><span>Bilgisayardan görsel ekle</span><small>JPG, PNG, WEBP · En fazla 8 görsel · Otomatik sıkıştırma</small></label>
            </div>
            <div className="pa-image-url-row"><button type="button" className="pa-button pa-button-quiet" onClick={()=>void openLibrary()}>▧ Kütüphaneden seç</button><input value={imageUrl} onChange={e=>setImageUrl(e.target.value)} placeholder="Görsel URL'si ekle"/><button type="button" className="pa-button pa-button-quiet" onClick={addImage}>URL ekle</button></div>
            {imageWarnings.length>0&&<div className="pa-form-error pa-image-warnings" role="alert"><strong>Eklenmeyen fotoğraflar</strong><ul>{imageWarnings.map((warning,index)=><li key={`${index}-${warning}`}>{warning}</li>)}</ul></div>}
             <p className="pa-editor-help">Fotoğraflar tarayıcıda WebP formatına sıkıştırılır (maksimum 2000 px). Tek fotoğraf veri sınırı 3 MB, toplam fotoğraf veri sınırı 8 MB. Kaynak dosya 20 MB üzerindeyse seçilmez.</p>
             <p className="pa-editor-help">Ana görsel ürün kartında ve ürün detayının ilk fotoğrafında kullanılır. Diğer fotoğraflar galeri olarak görünür.</p>
          </section>}
          {tab==="variants"&&<section className="pa-editor-card"><div className="pa-editor-section-title"><div><span>03 / SATIŞ SEÇENEKLERİ</span><h3>Fiyat ve stok seçenekleri</h3><p>Tek çeşit ürünse tek satır yeterli. Boy, aroma veya miktar değişiyorsa her seçeneği ayrı satır olarak ekle.</p><p className="pa-variant-guide">Örnek: 500 g · 1 kg · Çilek aromalı. Her satırın fiyatı ve stoğu ayrı tutulur.</p></div><button type="button" className="pa-button pa-button-quiet" onClick={()=>setVariants(old=>[...old,{name:`Seçenek ${old.length+1}`,sku:"",price:"",stock:"0",options:{}}])}>＋ Varyant ekle</button></div>
            {optionGroups.map(group=><div className="pa-option-group" key={group.id}><div className="pa-option-group-head"><strong>{group.name}</strong><button type="button" onClick={()=>removeOptionGroup(group.id,group.name)}>Menüyü kaldır</button></div><div className="pa-chip-row">{group.choices.map(choice=><span className="pa-option-chip" key={choice}>{choice}</span>)}</div></div>)}
            {variants.map((v,i)=><div className="pa-variant-editor" key={i}><div className="pa-variant-head"><strong>Varyant {String(i+1).padStart(2,"0")}</strong>{variants.length>1&&<button type="button" onClick={()=>setVariants(old=>old.filter((_,n)=>n!==i))}>Sil</button>}</div><div className="pa-editor-two"><label className="pa-editor-label">Varyant adı <HelpTip text="Tek çeşit ürünse Standard yazabilirsin. Boyut, aroma veya gramaj gibi farklı seçenekler varsa her birini ayrı satır olarak ekle."/><input value={v.name} onChange={e=>updateVariant(i,{name:e.target.value})}/></label><label className="pa-editor-label">SKU / Ürün kodu <HelpTip text="Depoda ürünü ayırt etmek için kullanılan kod. Boş bırakırsan sistem otomatik oluşturur."/><input value={v.sku} onChange={e=>updateVariant(i,{sku:e.target.value})} placeholder="Boş bırak: otomatik üret"/></label><label className="pa-editor-label">Fiyat (₺) <HelpTip text="Bu seçeneğin satış fiyatı. Farklı boyların fiyatı farklıysa ayrı satır kullan."/><input type="number" min="0" step=".01" required value={v.price} onChange={e=>updateVariant(i,{price:e.target.value})}/></label><label className="pa-editor-label">Stok adedi <HelpTip text="Bu seçeneğin depodaki satışa hazır adedi. Stok bekleniyor veya ön sipariş durumunu Yayın sekmesinden seç."/><input type="number" min="0" step="1" value={v.stock} onChange={e=>updateVariant(i,{stock:e.target.value})}/></label></div>
              {optionGroups.map(group=><div className="pa-choice-block" key={group.id}><span>{group.name}</span><div className="pa-choice-buttons">{group.choices.map(choice=><button type="button" key={choice} className={(v.options[group.name]||[]).includes(choice)?"selected":""} onClick={()=>toggleOption(i,group.name,choice)}>{choice}</button>)}</div></div>)}
            </div>)}
          </section>}
          {tab==="bundle"&&<section className="pa-editor-card"><div className="pa-editor-section-title"><div><span>04 / PAKET İÇERİĞİ</span><h3>Pakete hangi ürünler giriyor?</h3><p>Önceden oluşturduğun ürünleri seç. İsteğe bağlı işaretlediklerin müşteriye ek ürün olarak sunulur.</p></div><HelpTip text="Pakete dahil seçeneği paketin sabit parçasıdır. Ekstra seçeneği ise müşteri isterse ayrıca sepete ekler; kendi fiyatı ve stoğu kullanılır."/></div>{!possibleBundleVariants.length?<div className="pa-form-hint">Önce bir ürün ve varyant oluşturmalısın. Kaydedilmiş ürünler burada seçilebilir.</div>:<>{bundleItems.map((item,index)=><div className="pa-bundle-row" key={`${index}-${item.variantId}`}><label className="pa-editor-label">Ürün / varyant<select value={item.variantId} onChange={e=>setBundleItems(old=>old.map((r,i)=>i===index?{...r,variantId:e.target.value}:r))}><option value="">Ürün seç</option>{possibleBundleVariants.map(o=><option key={o.variantId} value={o.variantId} disabled={bundleItems.some((r,i)=>i!==index&&r.variantId===o.variantId)}>{o.label}</option>)}</select></label><label className="pa-editor-label">Adet<input type="number" min="1" max="100" value={item.quantity} onChange={e=>setBundleItems(old=>old.map((r,i)=>i===index?{...r,quantity:Math.max(1,Number(e.target.value)||1)}:r))}/></label><label className="pa-bundle-optional"><input type="checkbox" checked={item.isOptional} onChange={e=>setBundleItems(old=>old.map((r,i)=>i===index?{...r,isOptional:e.target.checked}:r))}/> İsteğe bağlı ekstra</label><button type="button" className="pa-option-delete" onClick={()=>setBundleItems(old=>old.filter((_,i)=>i!==index))}>Kaldır</button></div>)}<button type="button" className="pa-button pa-button-quiet" onClick={()=>setBundleItems(old=>[...old,{variantId:possibleBundleVariants.find(o=>!old.some(r=>r.variantId===o.variantId))?.variantId||possibleBundleVariants[0].variantId,quantity:1,isOptional:false}])} disabled={bundleItems.length>=possibleBundleVariants.length}>＋ Ürün ekle</button></>}</section>}
          {tab==="sections"&&<>
            {productAnalytics&&<section className="pa-editor-card pa-favorite-insight"><div className="pa-editor-section-title"><div><span>ÜRÜN İLGİSİ / FAVORİLER</span><h3>Bu ürünü kimler favoriledi?</h3><p>Son 30 günde {productAnalytics.visitors} farklı ziyaretçi ürünü görüntüledi. Favori sayısı hesabına giriş yapmış kullanıcıların toplam kayıtlarından oluşur.</p></div><div className="pa-favorite-total"><strong>{productAnalytics.favorites.count}</strong><span>TOPLAM FAVORİ</span></div></div>
              {productAnalytics.favorites.users.length?<div className="pa-favorite-users">{productAnalytics.favorites.users.map(favorite=><div className="pa-favorite-user" key={favorite.id}><div><strong>{`${favorite.firstName} ${favorite.lastName}`.trim()||"İsimsiz kullanıcı"}</strong><small>{favorite.email}</small></div><time dateTime={favorite.createdAt}>{new Date(favorite.createdAt).toLocaleDateString("tr-TR",{day:"2-digit",month:"short",year:"numeric"})}</time></div>)}</div>:<p className="pa-favorite-empty">Bu ürünü henüz favorilerine ekleyen kayıtlı bir kullanıcı yok.</p>}
            </section>}
            <section className="pa-editor-card"><div className="pa-editor-section-title"><div><span>04 / ÜRÜN SAYFASI YAPISI</span><h3>Menüler ve detay alanları</h3>{productAnalytics&&<p className="pa-interest-summary">Son 30 günde {productAnalytics.visitors} kişi ürüne baktı. Açıklamayı görenler: %{productAnalytics.description.percent}.</p>}<p>Bölüm başlıkları ana başlıklardır. Her alan adı alt başlık olarak görünür; değer alanına çok satırlı metin, liste ve **kalın metin** girebilirsin.</p></div><button type="button" className="pa-button pa-button-primary" onClick={addSection}>＋ Bölüm ekle</button></div>
            {sections.map(section=><div className="pa-detail-section" key={section.id}><div className="pa-detail-section-head"><div className="pa-section-title-edit"><input value={section.title} onChange={e=>updateSection(section.id,{title:e.target.value})}/>{productAnalytics&&<span className="pa-interest-pill">İlgi %{productAnalytics.sections.find(m=>m.id===section.id)?.percent??0}</span>}</div><button type="button" onClick={()=>setSections(old=>old.filter(s=>s.id!==section.id))}>Bölümü sil</button></div>
              {section.fields.map(field=><div className="pa-detail-field" key={field.id}><div className="pa-field-name-wrap"><input aria-label="Alan adı" value={field.label} onChange={e=>updateField(section.id,field.id,{label:e.target.value})} placeholder="Alan adı"/>{productAnalytics&&<span className="pa-interest-inline">%{productAnalytics.fields.find(m=>m.id===field.id)?.percent??0}</span>}</div><textarea aria-label="Alan değeri" rows={3} value={field.value} onChange={e=>updateField(section.id,field.id,{value:e.target.value})} placeholder="Değer / mağazada gösterilecek bilgi. Çok satırlı metin, listeler ve **kalın metin** kullanabilirsin."/><button type="button" onClick={()=>updateSection(section.id,{fields:section.fields.filter(f=>f.id!==field.id)})}>×</button></div>)}
              <button type="button" className="pa-add-field" onClick={()=>updateSection(section.id,{fields:[...section.fields,{id:makeId(),label:"Yeni alan",value:""}]})}>＋ Alan ekle</button>
            </div>)}
            <div className="pa-custom-options"><div className="pa-editor-section-title"><div><span>İSTEĞE BAĞLI / GELİŞMİŞ</span><h3>Ürün seçenek grupları</h3><p>Çoğu üründe buraya dokunmana gerek yok. Müşterinin birden fazla özelliği birlikte seçmesi gerekiyorsa kullan.</p><HelpTip text="Örneğin Boyut grubuna Küçük, Orta ve Büyük yaz. Ardından her varyantta geçerli olan seçenekleri işaretle."/></div><button type="button" className="pa-button pa-button-quiet" onClick={()=>setOptionGroups(old=>[...old,{id:makeId(),name:"Yeni seçenek",choices:["Seçenek 1","Seçenek 2"]}])}>＋ Seçenek grubu</button></div>
              {optionGroups.map(g=><div className="pa-option-edit" key={g.id}><input value={g.name} onChange={e=>setOptionGroups(old=>old.map(x=>x.id===g.id?{...x,name:e.target.value}:x))} placeholder="Grup adı"/><input value={g.choices.join(", ")} onChange={e=>setOptionGroups(old=>old.map(x=>x.id===g.id?{...x,choices:e.target.value.split(",").map(s=>s.trim()).filter(Boolean)}:x))} placeholder="Seçenekleri virgülle ayır"/><button type="button" className="pa-option-delete" onClick={()=>removeOptionGroup(g.id,g.name)}>Grubu sil</button></div>)}
            </div>
          </section>
          </>}
          {tab==="pdf"&&<section className="pa-editor-card"><div className="pa-editor-section-title"><div><span>05 / ÜRÜN BELGESİ</span><h3>Ürün PDF içeriği</h3><p>PDF yüklemek yerine hazır bir PDF bağlantısı girebilir veya aşağıdaki metni düzenleyerek otomatik ürün belgesi oluşturabilirsin.</p></div></div>
            <label className="pa-editor-label">PDF başlığı <HelpTip text="Ürün belgesinde gösterilecek başlık."/><input value={pdfTitle} onChange={e=>setPdfTitle(e.target.value)} placeholder="Ürün bilgi formu"/></label>
            <label className="pa-check pa-pdf-members-only"><input type="checkbox" checked={pdfMembersOnly} onChange={e=>setPdfMembersOnly(e.target.checked)}/> PDF yalnızca giriş yapmış üyeler tarafından görülsün <HelpTip text="Açarsan ziyaretçiler belgenin bağlantısını ve içeriğini alamaz. Giriş yapan üyeler belgeyi açabilir."/></label>
            <label className="pa-editor-label">PDF içerik metni <HelpTip text="Kendi PDF dosyan yoksa bu metin ürün bilgileriyle birlikte oluşturulan belgede görünür."/><textarea rows={12} value={pdfContent} onChange={e=>setPdfContent(e.target.value)} placeholder="Ürün hakkında PDF içinde yer almasını istediğin metin..."/></label>
            <label className="pa-editor-label">PDF dosyası yükle (en fazla 700 KB) <HelpTip text="Bilgisayarından hazır bir PDF seç. Dosya eklediğinde URL alanını boş bırak."/><input type="file" accept="application/pdf,.pdf" onChange={e=>void addPdfFile(e.target.files?.[0])}/></label>
            {pdfFileName && <div className="pa-form-hint">Yüklü PDF: {pdfFileName} <button type="button" className="pa-text-button" onClick={()=>{setPdfUrl("");setPdfFileName("");}}>Dosyayı kaldır</button></div>}
            <label className="pa-editor-label">veya hazır PDF URL'si (isteğe bağlı) <HelpTip text="Üyeye özel erişim istiyorsan PDF dosyasını bilgisayarından yükle. Dışarıdaki bir bağlantının kendi erişim ayarlarını bu site kontrol edemez."/><input type="url" value={pdfUrl.startsWith("data:application/pdf") ? "" : pdfUrl} onChange={e=>{setPdfUrl(e.target.value);setPdfFileName("");}} placeholder="https://.../urun-belgesi.pdf"/></label>
            <div className="pa-form-hint">Hazır PDF URL'si girilirse mağazada bu dosya açılır. PDF'yi üyelere özel yapmak için dosyayı buradan yükle; dışarıdaki herkese açık bir bağlantı korunamaz. URL alanı boşsa ürün bilgileriyle yazdırılabilir PDF hazırlanır.</div>
          </section>}
          {tab==="settings"&&<section className="pa-editor-card"><div className="pa-editor-section-title"><div><span>05 / YAYIN KONTROLÜ</span><h3>Yayın ve uygunluk</h3></div></div>
            <div className="pa-editor-two"><label className="pa-editor-label">Satışa uygunluk <HelpTip text="Stok hazırsa Satışta, yeni ürün bekliyorsan Stok bekleniyor, henüz gelmeden satacaksan Ön sipariş seç."/><select value={form.availabilityStatus} onChange={e=>set("availabilityStatus",e.target.value)}><option value="AVAILABLE">Satışta</option><option value="RESTOCK_PENDING">Stok bekleniyor</option><option value="PREORDER">Ön sipariş</option><option value="DISCONTINUED">Satıştan kaldırıldı</option></select></label><label className="pa-editor-label">Yayın durumu<select value={form.status} onChange={e=>set("status",e.target.value)}><option value="DRAFT">Taslak</option><option value="PENDING_REVIEW">İnceleme bekliyor</option><option value="PUBLISHED">Yayında</option><option value="BLOCKED">Engellendi</option><option value="ARCHIVED">Arşivlendi</option></select></label><label className="pa-editor-label">Uygunluk durumu<select value={form.complianceStatus} onChange={e=>set("complianceStatus",e.target.value)}><option value="UNREVIEWED">İncelenmedi</option><option value="UNDER_REVIEW">İncelemede</option><option value="APPROVED">Onaylandı</option><option value="REJECTED">Reddedildi</option></select></label></div>
            <label className="pa-editor-label">İnceleme notu<textarea rows={5} value={form.complianceNote} onChange={e=>set("complianceNote",e.target.value)} placeholder="Belge kontrolü, mevzuat incelemesi ve yayın kararı için iç not..." /></label>
            <div className="pa-form-hint">Yayınlama yalnızca uygunluk durumu onaylandığında etkinleşir. Ürün bilgileri ve iddialar ayrıca doğrulanmalıdır.</div>
            {value && <div className="pa-product-danger-zone"><div><strong>Ürünü mağazadan kaldır</strong><p>Ürün arşive alınır, mağazada yayınlanmaz. Sipariş ve sepet geçmişi korunur.</p></div><button type="button" className="pa-button pa-button-danger" onClick={()=>{setDeleteConfirmation("");setShowDeleteConfirm(true);}}>Ürünü sil</button></div>}
          </section>}
        </main>
        <aside className="pa-editor-preview"><div className="pa-preview-label"><span>CANLI ÖNİZLEME</span><span className="pa-live-dot"/></div><div className="pa-preview-product"><div className="pa-preview-image">{primaryImage?<img src={primaryImage} alt="Ürün önizleme"/>:<div className="pa-product-placeholder">P.</div>}{images.length>1&&<span>{images.length} FOTOĞRAF</span>}</div><div className="pa-preview-copy"><small>{categories.find(c=>c.id===form.categoryId)?.name||"KATEGORİ"}</small><h3>{form.name||"Ürün adı burada görünecek"}</h3><p>{form.description||"Ürün açıklaması mağaza sayfasında bu alanda gösterilir."}</p><strong>{variants[0]?.price?money(variants[0].price):"Fiyat girilmedi"}</strong><div className="pa-preview-options">{optionGroups.map(g=><div key={g.id}><small>{g.name}</small><div>{g.choices.slice(0,4).map(c=><span key={c}>{c}</span>)}</div></div>)}</div><button type="button" disabled>Sepete ekle · Önizleme</button></div></div><div className="pa-preview-meta"><span>Ürün kodu</span><strong>{variants[0]?.sku||"Kaydedilince otomatik atanacak"}</strong></div><p className="pa-editor-help">Önizleme temsili ürün sayfasıdır; gerçek mağaza görünümü tema ayarlarına göre değişebilir.</p></aside>
      </div>
      <footer className="pa-editor-footer">{error&&<span className="pa-footer-error">Kaydetme başarısız · Değişikliklerin korunuyor</span>}<button type="button" className="pa-button pa-button-quiet" onClick={requestClose} disabled={busy}>Vazgeç</button><button className="pa-button pa-button-primary" disabled={busy}>{busy?"Kaydediliyor…":"Ürünü kaydet"}</button></footer>
    </form>
    {libraryOpen&&<div className="pa-overlay pa-media-picker-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setLibraryOpen(false);}}><section className="pa-dialog pa-media-picker" role="dialog" aria-modal="true"><header><div><p className="pa-eyebrow">ORTAK MEDYA</p><h2>Fotoğraf kütüphanesinden seç</h2></div><button type="button" className="pa-icon-close" onClick={()=>setLibraryOpen(false)}>×</button></header>{libraryLoading?<p>Fotoğraflar yükleniyor…</p>:libraryItems.length?<div className="pa-media-picker-grid">{libraryItems.map(asset=><button type="button" key={asset.id} onClick={()=>selectLibraryImage(asset)}><img src={`${API}${asset.url}`} alt={asset.name}/><span>{asset.name}</span><small>{asset.category}</small></button>)}</div>:<p>Henüz kütüphaneye fotoğraf eklenmemiş. Önce Fotoğraf kütüphanesi bölümünden görsel ekle.</p>}</section></div>}
    {confirmDiscard&&<UnsavedChangesDialog changes={changedAreas} onStay={()=>setConfirmDiscard(false)} onDiscard={()=>{setConfirmDiscard(false);onClose();}}/>}
    {error&&<ErrorPopup message={error} onClose={()=>setError("")}/>}
    {showDeleteConfirm&&<div className="pa-overlay pa-delete-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!deleting)setShowDeleteConfirm(false);}}>
      <section className="pa-dialog pa-dialog-small pa-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="pa-delete-title" aria-describedby="pa-delete-description">
        <div className="pa-delete-icon">!</div>
        <p className="pa-eyebrow">ÜRÜNÜ ARŞİVLE</p>
        <h2 id="pa-delete-title">Bu ürünü kaldırmak istediğine emin misin?</h2>
        <p id="pa-delete-description"><strong>{value?.name}</strong> mağazadan kaldırılacak ve arşive alınacak. Sipariş/sepet geçmişi korunur. Ürün artık mağazada yayınlanmaz.</p>
        <label className="pa-editor-label pa-delete-confirm-label">Onaylamak için aşağıya <strong>sil</strong> yaz.
          <input autoComplete="off" autoFocus value={deleteConfirmation} onChange={event=>setDeleteConfirmation(event.target.value)} placeholder="sil"/>
        </label>
        <div className="pa-dialog-actions">
          <button type="button" className="pa-button pa-button-quiet" onClick={()=>setShowDeleteConfirm(false)} disabled={deleting}>Vazgeç</button>
          <button type="button" className="pa-button pa-button-danger" onClick={()=>void confirmProductDelete()} disabled={deleting||deleteConfirmation.trim()!=="sil"}>{deleting?"Kaldırılıyor…":"Ürünü sil"}</button>
        </div>
      </section>
    </div>}
  </div>;
}



type MediaAsset = { id:string; name:string; category:string; url:string; mimeType:string; sizeBytes:number; createdAt:string };
function MediaLibrary({assets,loading,onAssetsChange,onError}:{assets:MediaAsset[];loading:boolean;onAssetsChange:(items:MediaAsset[])=>void;onError:(message:string)=>void}) {
  const [name,setName]=useState("");
  const [category,setCategory]=useState("Logo");
  const [busy,setBusy]=useState(false);
  const [filter,setFilter]=useState("Tümü");
  const [file,setFile]=useState<File|null>(null);
  const readFile=(f:File)=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Dosya okunamadı."));reader.readAsDataURL(f);});
  const upload=async()=>{
    if(!file){onError("Önce yüklenecek bir fotoğraf seç.");return;}
    if(file.size>8*1024*1024){onError(`${file.name} ${ (file.size/1024/1024).toFixed(2)} MB. Fotoğraf kütüphanesi için sınır 8 MB.`);return;}
    setBusy(true);
    try {
      const dataUrl=await readFile(file);
      const response=await fetch(`${API}/api/admin/media`,{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:name.trim()||file.name.replace(/\.[^.]+$/,""),category,dataUrl})});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.message||"Fotoğraf yüklenemedi.");
      onAssetsChange([payload.data,...assets]);setName("");setFile(null);
      const input=document.getElementById("pa-media-file") as HTMLInputElement|null;if(input)input.value="";
    }catch(error){onError(error instanceof Error?error.message:"Fotoğraf yüklenemedi.");}
    finally{setBusy(false);}
  };
  const remove=async(asset:MediaAsset)=>{
    if(!window.confirm(`“${asset.name}” fotoğrafını kütüphaneden kaldırmak istediğine emin misin? Dosya geçmişte kullanılmış sayfalarda çalışmaya devam eder.`))return;
    try{const response=await fetch(`${API}/api/admin/media/${asset.id}`,{method:"DELETE",credentials:"include"});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.message||"Fotoğraf silinemedi.");onAssetsChange(assets.filter(x=>x.id!==asset.id));}
    catch(error){onError(error instanceof Error?error.message:"Fotoğraf silinemedi.");}
  };
  const categories=["Tümü",...Array.from(new Set(assets.map(x=>x.category)))];
  const visible=filter==="Tümü"?assets:assets.filter(x=>x.category===filter);
  return <section className="pa-media-library">
    <div className="pa-heading-row"><div><p className="pa-eyebrow">ORTAK DOSYALAR / MEDYA</p><h1>Fotoğraf kütüphanesi<span>.</span></h1><p className="pa-subtitle">Logo, ürün görselleri ve mağazada tekrar kullanacağın dosyaları tek yerde sakla.</p></div></div>
    <div className="pa-panel pa-media-upload">
      <div><p className="pa-eyebrow">YENİ GÖRSEL</p><h2>Kütüphaneye fotoğraf ekle</h2><p>JPG, PNG, WEBP veya GIF · En fazla 8 MB</p></div>
      <div className="pa-media-upload-fields">
        <label>Fotoğraf adı<input value={name} onChange={e=>setName(e.target.value)} placeholder="Örn. PEP-VIT beyaz logo"/></label>
        <label>Kategori<select value={category} onChange={e=>setCategory(e.target.value)}>{["Logo","Ürün","Arka plan","Banner","İkon","Genel"].map(x=><option key={x}>{x}</option>)}</select></label>
        <label className="pa-media-file">Dosya<input id="pa-media-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
        <button className="pa-button pa-button-primary" type="button" disabled={busy||!file} onClick={()=>void upload()}>{busy?"Yükleniyor…":"＋ Fotoğrafı ekle"}</button>
      </div>
      {file&&<p className="pa-editor-help">Seçilen: {file.name} · {(file.size/1024/1024).toFixed(2)} MB</p>}
    </div>
    <div className="pa-media-toolbar"><div><h2>Kayıtlı fotoğraflar</h2><span>{assets.length} görsel</span></div><div className="pa-media-categories">{categories.map(x=><button type="button" key={x} className={filter===x?"active":""} onClick={()=>setFilter(x)}>{x}</button>)}</div></div>
    {loading?<div className="pa-panel pa-empty">Fotoğraflar yükleniyor…</div>:visible.length?<div className="pa-media-grid">{visible.map(asset=><article className="pa-media-card" key={asset.id}><div className="pa-media-preview"><img src={`${API}${asset.url}`} alt={asset.name}/></div><div className="pa-media-card-info"><strong title={asset.name}>{asset.name}</strong><small>{asset.category} · {(asset.sizeBytes/1024).toFixed(0)} KB</small><button type="button" className="pa-text-button pa-danger-text" onClick={()=>void remove(asset)}>Kütüphaneden kaldır</button></div></article>)}</div>:<div className="pa-panel pa-empty">Bu kategoride henüz fotoğraf yok. Yukarıdan ilk görselini ekleyebilirsin.</div>}
  </section>;
}

function CategoryDialog({value,onClose,onSave}:{value:Category|null;onClose:()=>void;onSave:(f:Record<string,unknown>,id?:string)=>Promise<void>}) {
  const [name,setName]=useState(value?.name||""); const [slug,setSlug]=useState(value?.slug||""); const [description,setDescription]=useState(value?.description||""); const [active,setActive]=useState(value?.isActive!==false); const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [confirmDiscard,setConfirmDiscard]=useState(false);
  const initialDraft=useRef(JSON.stringify([name,slug,description,active]));
  const categorySnapshot=[name,slug,description,active];
  const initialCategorySnapshot=JSON.parse(initialDraft.current) as [string,string,string,boolean];
  const isDirty=JSON.stringify(categorySnapshot)!==initialDraft.current;
  const changedAreas=[
    ...(name!==initialCategorySnapshot[0]?["Kategori adı"]:[]),
    ...(slug!==initialCategorySnapshot[1]?["Kategori URL adresi (slug)"]:[]),
    ...(description!==initialCategorySnapshot[2]?["Kategori açıklaması"]:[]),
    ...(active!==initialCategorySnapshot[3]?["Kategori aktiflik durumu"]:[]),
  ];
  useEffect(()=>{if(!isDirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[isDirty]);
  const requestClose=()=>{if(busy)return;if(isDirty)setConfirmDiscard(true);else onClose();};
  const submit=async(e:React.FormEvent)=>{e.preventDefault();setError("");const issues:string[]=[];if(!name.trim())issues.push("Kategori adı zorunludur.");if(!slug.trim())issues.push("Kategori URL adresi (slug) zorunludur.");if(slug.trim()&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim()))issues.push("Slug yalnızca küçük İngilizce harf, rakam ve tek tirelerden oluşmalı.");if(issues.length){setError(issues.join("\n"));return;}setBusy(true);try{await onSave({name:name.trim(),slug:slug.trim(),description,isActive:active},value?.id);}catch(err){setError(err instanceof Error?err.message:"Kaydedilemedi.");}finally{setBusy(false);}};
  return <div className="pa-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)requestClose();}}><form className="pa-dialog pa-dialog-small" onSubmit={submit}>
    <div className="pa-dialog-head"><div><p className="pa-eyebrow">MAĞAZA YAPISI</p><h2>{value?"Kategoriyi düzenle":"Yeni kategori"}</h2></div><button type="button" className="pa-close" onClick={requestClose}>×</button></div>
    <div className="pa-form-grid"><label className="wide">Kategori adı <HelpTip text="Ürünlerin müşteriye gösterileceği kategori adı. Kısa ve anlaşılır tut."/><input required value={name} onChange={e=>setName(e.target.value)} /></label><label className="wide">Slug <HelpTip text="Kategori bağlantısında kullanılacak kısa adres. Türkçe karakter yerine küçük harf ve tire kullan."/><input required value={slug} onChange={e=>setSlug(e.target.value)} /></label><label className="wide">Açıklama <HelpTip text="İsteğe bağlı. Kategorinin ne içerdiğini kısaca anlatır."/><textarea rows={3} value={description} onChange={e=>setDescription(e.target.value)} /></label>{value&&<label className="pa-check wide"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)} /> Kategori aktif</label>}</div>
    <div className="pa-dialog-actions"><button type="button" className="pa-button pa-button-quiet" onClick={requestClose}>Vazgeç</button><button className="pa-button pa-button-primary" disabled={busy}>{busy?"Kaydediliyor…":"Kaydet"}</button></div>
  </form>{confirmDiscard&&<UnsavedChangesDialog changes={changedAreas} onStay={()=>setConfirmDiscard(false)} onDiscard={()=>{setConfirmDiscard(false);onClose();}}/>}{error&&<ErrorPopup message={error} onClose={()=>setError("")}/>}</div>;
}


type StorefrontEditorProps = {
  value: StorefrontSettings;
  products: Product[];
  loading: boolean;
  loadError: string;
  saving: boolean;
  onSave: (value: StorefrontSettings) => Promise<void>;
  onDirtyChange: (dirty:boolean,areas?:string[]) => void;
};

const defaultThemePalettes: Record<"dark" | "light", ThemePalette> = {
  dark: {
    accent: "#c5ff4a",
    page: "#10110f",
    surface: "#171815",
    surfaceRaised: "#20211e",
    text: "#f4f5ef",
    muted: "#a0a298",
    subtle: "#72756b",
    line: "#666b5d",
  },
  light: {
    accent: "#587b22",
    page: "#f7f8f4",
    surface: "#ffffff",
    surfaceRaised: "#eef1e8",
    text: "#1b2018",
    muted: "#51594a",
    subtle: "#737b6c",
    line: "#aeb8a4",
  },
};

function validCmsThemeColor(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value
    : fallback;
}

function normalizeCmsPalette(
  defaults: ThemePalette,
  stored?: Partial<ThemePalette>,
  legacy?: Partial<ThemePalette>,
): ThemePalette {
  const values = { ...defaults, ...legacy, ...stored };
  return {
    accent: validCmsThemeColor(values.accent, defaults.accent),
    page: validCmsThemeColor(values.page, defaults.page),
    surface: validCmsThemeColor(values.surface, defaults.surface),
    surfaceRaised: validCmsThemeColor(values.surfaceRaised, defaults.surfaceRaised),
    text: validCmsThemeColor(values.text, defaults.text),
    muted: validCmsThemeColor(values.muted, defaults.muted),
    subtle: validCmsThemeColor(values.subtle, defaults.subtle),
    line: validCmsThemeColor(values.line, defaults.line),
  };
}

function themeButtonText(color: string) {
  const luminance = (hex: string) => {
    const channels = hex.slice(1).match(/.{2}/g)?.map(part => parseInt(part, 16) / 255) ?? [0, 0, 0];
    const [r, g, b] = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const value = luminance(color);
  const contrast = (background: number) => (Math.max(value, background) + 0.05) / (Math.min(value, background) + 0.05);
  return contrast(1) >= contrast(0.005) ? "#ffffff" : "#11130e";
}

const defaultStorefront = () => ({
  theme: {
    accent: defaultThemePalettes.dark.accent,
    page: defaultThemePalettes.dark.page,
    surface: defaultThemePalettes.dark.surface,
    text: defaultThemePalettes.dark.text,
    dark: { ...defaultThemePalettes.dark },
    light: { ...defaultThemePalettes.light },
  },
  brand: { name: "", tagline: "", logoUrl: "" },
  content: {
    tr: { announcement: "", shipping: "", productsEyebrow: "", productsNote: "", productsTitle1: "", productsTitle2: "", productsDescription: "", exploreCategories: "" },
    de: { announcement: "", shipping: "" },
    en: { announcement: "", shipping: "" }
  },
  hero: { kicker: "", headline1: "", headline2: "", description: "", description2: "", buttonText: "", collectionLabel: "", sideLabel: "", imageUrl: "" },
  benefits: [],
  manifesto: { eyebrow: "", title1: "", title2: "", description: "", buttonText: "" },
  footer: { tr: "", de: "", en: "" },
  announcementCarouselEnabled: false,
  popups: [] as CampaignPopup[]
});

function StorefrontEditor({value,products,loading,loadError,saving,onSave,onDirtyChange}:StorefrontEditorProps) {
  type CmsDraft = {
  theme: {
    accent: string;
    page: string;
    surface: string;
    text: string;
    dark: ThemePalette;
    light: ThemePalette;
  };
  brand: {
    name: string;
    tagline: string;
    logoUrl: string;
  };
  content: Record<Locale, Record<string, string>>;
  hero: Record<string, string>;
  benefits: Benefit[];
  manifesto: Record<string, string>;
  footer: Record<Locale, string>;
  communication?: StorefrontSettings["communication"];
  announcementCarouselEnabled: boolean;
  popups: CampaignPopup[];
};
  const makeDraft = useCallback((settings: StorefrontSettings): CmsDraft => {
    const defaults = defaultStorefront();
    return {
      ...defaults,
      ...settings,
      theme: {
        accent: settings.theme?.accent || settings.theme?.dark?.accent || defaults.theme.accent,
        page: settings.theme?.page || settings.theme?.dark?.page || defaults.theme.page,
        surface: settings.theme?.surface || settings.theme?.dark?.surface || defaults.theme.surface,
        text: settings.theme?.text || settings.theme?.dark?.text || defaults.theme.text,
        dark: normalizeCmsPalette(defaults.theme.dark, settings.theme?.dark, {
          accent: settings.theme?.accent,
          page: settings.theme?.page,
          surface: settings.theme?.surface,
          text: settings.theme?.text,
        }),
        light: normalizeCmsPalette(defaults.theme.light, settings.theme?.light,
          settings.theme?.light ? {} : { accent: settings.theme?.accent }),
      },
      brand: { ...defaults.brand, ...settings.brand },
      hero: { ...defaults.hero, ...settings.hero },
      manifesto: { ...defaults.manifesto, ...settings.manifesto },
      content: {
        tr: { ...defaults.content.tr, ...settings.content?.tr },
        de: { ...defaults.content.de, ...settings.content?.de },
        en: { ...defaults.content.en, ...settings.content?.en },
      },
      footer: { ...defaults.footer, ...settings.footer },
      benefits: settings.benefits ?? [],
      announcementCarouselEnabled: settings.announcementCarouselEnabled ?? Boolean(settings.popups?.some(popup => popup.enabled && popup.displayMode === "background")),
      // Migrate the old mistaken "background" choice to the top announcement carousel.
      popups: (settings.popups ?? []).map(popup => ({ ...popup, displayMode: popup.displayMode === "background" ? "announcement" : (popup.displayMode || "modal") })),
    };
  }, []);
  const [draft,setDraft] = useState<CmsDraft>(() => makeDraft(value));
  const initialCmsDraft = useRef(JSON.stringify(makeDraft(value)));
  const [locale,setLocale] = useState<Locale>("tr");
  const [themeMode,setThemeMode] = useState<"dark" | "light">("dark");
  const [dirty,setDirty] = useState(false);
  const markDirty = (next:boolean) => { setDirty(next); };
  const cmsAreaLabels:Record<string,string> = {
    theme:"Tema renkleri",brand:"Marka adı, slogan ve logo",content:"Mağaza metinleri ve diller",
    hero:"Ana sayfa hero alanı",benefits:"Avantaj mesajları",manifesto:"Manifesto alanı",
    footer:"Alt bilgi metinleri",communication:"İletişim bilgileri",
    announcementCarouselEnabled:"Üst banner carousel ayarı",popups:"Pop-up ve duyurular",
  };
  const currentCmsDraft = JSON.stringify(draft);
  const cmsChangedAreas = useMemo(() => {
    const initialCmsSnapshot = JSON.parse(initialCmsDraft.current) as CmsDraft;
    return (Object.keys(draft) as (keyof CmsDraft)[])
      .filter(key=>JSON.stringify(draft[key])!==JSON.stringify(initialCmsSnapshot[key]))
      .map(key=>cmsAreaLabels[String(key)]||String(key));
  },[currentCmsDraft]);
  useEffect(() => {
    setDraft(makeDraft(value));
    initialCmsDraft.current=JSON.stringify(makeDraft(value));
    setDirty(false);
    onDirtyChange(false,[]);
  }, [value, makeDraft, onDirtyChange]);
  useEffect(() => {
    const nextDirty = currentCmsDraft !== initialCmsDraft.current;
    setDirty(nextDirty);
    onDirtyChange(nextDirty,cmsChangedAreas);
  }, [currentCmsDraft, cmsChangedAreas, onDirtyChange]);
  const setNested = (path:string,val:string) => {
    markDirty(true);
    setDraft(old => {
      const next = structuredClone(old) as Record<string, unknown>;
      const keys = path.split(".");
      let cursor: Record<string, unknown> = next;
      for (const key of keys.slice(0,-1)) {
        const child = cursor[key];
        if (typeof child !== "object" || child === null || Array.isArray(child)) cursor[key] = {};
        cursor = cursor[key] as Record<string, unknown>;
      }
      cursor[keys[keys.length-1]] = val;
      return next as CmsDraft;
    });
  };
  const resetActiveTheme = () => {
    markDirty(true);
    setDraft(old => ({
      ...old,
      theme: {
        ...old.theme,
        [themeMode]: { ...defaultThemePalettes[themeMode] },
        ...(themeMode === "dark" ? {
          accent: defaultThemePalettes.dark.accent,
          page: defaultThemePalettes.dark.page,
          surface: defaultThemePalettes.dark.surface,
          text: defaultThemePalettes.dark.text,
        } : {}),
      },
    }));
  };
  const readPath = (path:string): string => {
    let cursor: unknown = draft;
    for (const key of path.split(".")) {
      if (typeof cursor !== "object" || cursor === null || !(key in cursor)) return "";
      cursor = (cursor as Record<string, unknown>)[key];
    }
    return typeof cursor === "string" ? cursor : "";
  };
  const input = (label:string,path:string,placeholder="") => (
    <label className="pa-editor-label">{label}<HelpTip text={`Bu alan mağazadaki ${label.toLocaleLowerCase("tr-TR")} bölümünü değiştirir. Kısa ve anlaşılır bir metin kullan.`}/><input value={readPath(path)} onChange={e=>setNested(path,e.target.value)} placeholder={placeholder}/></label>
  );
  const textarea = (label:string,path:string) => (
    <label className="pa-editor-label">{label}<HelpTip text={`${label} alanında müşterilerin göreceği metni yaz. Satır sonları korunur.`}/><textarea rows={3} value={readPath(path)} onChange={e=>setNested(path,e.target.value)}/></label>
  );
  const uploadHeroImage=async(file?:File)=>{
    if(!file)return;
    if(!file.type.startsWith("image/")){window.alert("Bir görsel dosyası seçmelisin.");return;}
    if(file.size>8*1024*1024){window.alert("Görsel 8 MB'dan küçük olmalı.");return;}
    let data:string;
    try {
      if(typeof createImageBitmap === "function") {
        const bitmap=await createImageBitmap(file);
        const scale=Math.min(1,2000/Math.max(bitmap.width,bitmap.height));
        const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        const context=canvas.getContext("2d");if(!context)throw new Error("Görsel hazırlanamadı.");
        context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
        data=canvas.toDataURL("image/webp",0.82);
      } else {
        data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Görsel okunamadı."));reader.readAsDataURL(file);});
      }
    } catch { throw new Error("Görsel işlenemedi. Başka bir fotoğraf deneyebilirsin."); }
    setNested("hero.imageUrl",data);
  };
  const updatePopup=(index:number,patch:Partial<CampaignPopup>)=>{markDirty(true);setDraft(old=>({...old,popups:old.popups.map((item,n)=>n===index?{...item,...patch}:item)}));};
  const uploadPopupImage=async(index:number,file?:File)=>{
    if(!file)return;
    if(!file.type.startsWith("image/")){window.alert("Bir görsel dosyası seçmelisin.");return;}
    if(file.size>8*1024*1024){window.alert("Görsel 8 MB'dan küçük olmalı.");return;}
    let data:string;
    if(typeof createImageBitmap==="function"){const bitmap=await createImageBitmap(file);const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const context=canvas.getContext("2d");if(!context)throw new Error("Görsel hazırlanamadı.");context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();data=canvas.toDataURL("image/webp",0.82);}
    else data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Görsel okunamadı."));reader.readAsDataURL(file);});
    updatePopup(index,{imageUrl:data});
  };
  if (loading) return <div className="pa-loading"><span className="pa-loader" /> Mağaza ayarları veritabanından yükleniyor…</div>;
  if (loadError) return <div className="pa-panel pa-empty">Mağaza ayarları yüklenemedi: {loadError}<br/>Tekrar denemek için başka bir menüye geçip Mağaza tasarımı bölümünü yeniden aç.</div>;
  return <section className="pa-storefront-editor">
    <div className="pa-heading-row"><div><p className="pa-eyebrow">STOREFRONT / CMS</p><h1>Mağaza tasarımı<span>.</span></h1><p className="pa-subtitle">Ana sayfanın renklerini, metinlerini, banner görselini ve marka kimliğini buradan yönet.</p></div><button className="pa-button pa-button-primary" disabled={saving || !dirty} onClick={()=>void onSave(draft).then(()=>{initialCmsDraft.current=JSON.stringify(draft);markDirty(false);onDirtyChange(false,[]);}).catch(()=>{})}>{saving?"Kaydediliyor…":dirty?"Değişiklikleri kaydet":"Kaydedildi"}</button></div>
    <div className="pa-panel pa-cms-card"><div className="pa-panel-head"><div><p className="pa-eyebrow">01 / GÖRSEL KİMLİK</p><h2>Renk sistemi</h2><p className="pa-cms-help">Açık ve koyu temayı birbirinden bağımsız düzenle. Her temanın kendi renkleri vardır; değişiklikler mağazaya kaydedildiğinde uygulanır.</p></div></div>
      <div className="pa-theme-editor">
        <div className="pa-theme-mode-tabs" role="tablist" aria-label="Düzenlenecek tema">
          <button type="button" role="tab" aria-selected={themeMode === "dark"} className={themeMode === "dark" ? "active" : ""} onClick={() => setThemeMode("dark")}>◐ Koyu tema</button>
          <button type="button" role="tab" aria-selected={themeMode === "light"} className={themeMode === "light" ? "active" : ""} onClick={() => setThemeMode("light")}>☼ Açık tema</button>
          <button type="button" className="pa-theme-reset" onClick={resetActiveTheme}>Bu temayı sıfırla ↺</button>
        </div>
        <div className="pa-theme-editor-grid">
          <div className="pa-theme-color-grid">
            {([
              ["accent", "Vurgu rengi", "Buton, bağlantı ve öne çıkan etiketler"],
              ["page", "Sayfa arka planı", "Mağazanın ana zemin rengi"],
              ["surface", "Kart / panel", "Kartlar, menüler ve diyaloglar"],
              ["surfaceRaised", "İkinci seviye yüzey", "Giriş alanları ve yükseltilmiş paneller"],
              ["text", "Ana yazı", "Başlıklar ve temel metinler"],
              ["muted", "İkincil yazı", "Açıklamalar ve yardımcı metinler"],
              ["subtle", "Soluk yazı", "Daha düşük öncelikli metinler"],
              ["line", "Kenarlık", "Kart ve giriş alanı sınırları"],
            ] as const).map(([key,label,description]) => (
              <label className="pa-theme-color-field" key={key}>
                <span><strong>{label}</strong><small>{description}</small></span>
                <input type="color" value={draft.theme[themeMode][key]} onChange={e => setNested(`theme.${themeMode}.${key}`, e.target.value)} aria-label={label}/>
                <code>{draft.theme[themeMode][key]}</code>
              </label>
            ))}
          </div>
          <div className="pa-theme-live-preview" style={{ background: draft.theme[themeMode].page, color: draft.theme[themeMode].text, borderColor: draft.theme[themeMode].line }}>
            <span className="pa-theme-preview-kicker" style={{ color: draft.theme[themeMode].muted }}>CANLI ÖNİZLEME · {themeMode === "dark" ? "KOYU" : "AÇIK"}</span>
            <div className="pa-theme-preview-card" style={{ background: draft.theme[themeMode].surface, borderColor: draft.theme[themeMode].line }}>
              <small style={{ color: draft.theme[themeMode].muted }}>pep-vit / PERFORMANCE</small>
              <strong>Her gün bir adım ileri.</strong>
              <p style={{ color: draft.theme[themeMode].muted }}>Renk değişikliklerinin temel arayüzdeki görünümü.</p>
              <button type="button" style={{ background: draft.theme[themeMode].accent, color: themeButtonText(draft.theme[themeMode].accent) }}>KEŞFET ↗</button>
            </div>
          </div>
        </div>
      </div>
      <div className="pa-cms-grid">{input("Marka adı","brand.name")}{input("Alt başlık","brand.tagline")}</div>
    </div>
    <div className="pa-panel pa-cms-card"><div className="pa-panel-head"><div><p className="pa-eyebrow">02 / ÜST DUYURU</p><h2>Announcement bar</h2></div></div>
      <div className="pa-cms-languages"><button type="button" className={locale==="tr"?"active":""} onClick={()=>setLocale("tr")}>Türkçe</button><button type="button" className={locale==="de"?"active":""} onClick={()=>setLocale("de")}>Deutsch</button><button type="button" className={locale==="en"?"active":""} onClick={()=>setLocale("en")}>English</button></div>
      <div className="pa-cms-grid">{input("Üst banner yazısı",`content.${locale}.announcement`)}{input("Kargo / ek mesaj",`content.${locale}.shipping`)}{input("Footer yazısı",`footer.${locale}`)}</div>
      <label className="pa-announcement-carousel-toggle"><input type="checkbox" checked={draft.announcementCarouselEnabled} onChange={e=>{markDirty(true);setDraft(old=>({...old,announcementCarouselEnabled:e.target.checked}));}}/><span><strong>Üst bannerı kayan carousel olarak göster</strong><small>Açıldığında aşağıda “Üst banner carousel” olarak seçtiğin duyurular üst şeritte sırayla gösterilir. Kapalıysa mevcut tek satırlık banner metni kullanılır.</small></span></label>
    </div>
    <div className="pa-panel pa-cms-card"><div className="pa-panel-head"><div><p className="pa-eyebrow">03 / HERO BANNER</p><h2>Ana sayfa görseli ve başlıklar</h2></div></div>
      <div className="pa-cms-grid">{input("Küçük üst başlık","hero.kicker")}{input("Ana başlık — satır 1","hero.headline1")}{input("Ana başlık — satır 2","hero.headline2")}{textarea("Açıklama — satır 1","hero.description")}{textarea("Açıklama — satır 2","hero.description2")}{input("Buton yazısı","hero.buttonText")}{input("Koleksiyon etiketi","hero.collectionLabel")}{input("Sağ dikey yazı","hero.sideLabel")}{input("Banner fotoğrafı URL","hero.imageUrl","https://…")}</div><div className="pa-cms-upload-row"><label className="pa-cms-upload-button"><input type="file" accept="image/*" onChange={e=>void uploadHeroImage(e.target.files?.[0]).catch(()=>window.alert("Görsel eklenemedi."))}/><span>＋</span><strong>Bilgisayardan fotoğraf seç</strong><small>JPG, PNG, WEBP · En fazla 8 MB</small><HelpTip text="Bu fotoğraf ana sayfanın büyük açılış alanında görünür. Yatay ve yüksek çözünürlüklü bir fotoğraf daha iyi sonuç verir."/></label>{draft.hero?.imageUrl&&<button type="button" className="pa-button pa-button-quiet" onClick={()=>setNested("hero.imageUrl","")}>Fotoğrafı kaldır</button>}</div>
      {draft.hero?.imageUrl && <img className="pa-cms-hero-preview" src={draft.hero.imageUrl} alt="Hero önizleme"/>}
    </div>
    <div className="pa-panel pa-cms-card"><div className="pa-panel-head"><div><p className="pa-eyebrow">04 / MAĞAZA İÇERİĞİ</p><h2>Ürün bölümü ve manifesto</h2></div></div>
      <div className="pa-cms-grid">{input("Ürün bölümü etiketi",`content.${locale}.productsEyebrow`)}{input("Ürün bölümü sağ notu",`content.${locale}.productsNote`)}{input("Ürün başlığı — ilk kısım",`content.${locale}.productsTitle1`)}{input("Ürün başlığı — vurgulu kısım",`content.${locale}.productsTitle2`)}{textarea("Ürün bölümü açıklaması",`content.${locale}.productsDescription`)}{input("Kategori linki yazısı",`content.${locale}.exploreCategories`)}{input("Manifesto küçük başlık","manifesto.eyebrow")}{input("Manifesto başlık 1","manifesto.title1")}{input("Manifesto başlık 2","manifesto.title2")}{textarea("Manifesto açıklaması","manifesto.description")}{input("Manifesto butonu","manifesto.buttonText")}</div>
    </div>
    <div className="pa-panel pa-cms-card"><div className="pa-panel-head"><div><p className="pa-eyebrow">05 / AVANTAJLAR</p><h2>İkonlu kısa mesajlar</h2><p className="pa-cms-help">Ana sayfada öne çıkarmak istediğin kısa faydaları ekle. Her satır tek bir mesaj olsun.</p><HelpTip text="Örneğin hızlı gönderim, güvenli ödeme veya özenli ürün seçimi. Kısa tutarsan telefonda da rahat okunur."/></div><button className="pa-button pa-button-quiet" type="button" onClick={()=>{markDirty(true);setDraft(old=>({...old,benefits:[...(old.benefits||[]),{icon:"✦",label:""}]}));}}>＋ Ekle</button></div>
      {(draft.benefits||[]).map((b:Benefit,i:number)=><div className="pa-benefit-edit" key={i}><input value={b.icon} onChange={e=>{markDirty(true);setDraft(old=>({...old,benefits:old.benefits.map((x:Benefit,n:number)=>n===i?{...x,icon:e.target.value}:x)}));}} aria-label="İkon"/><input value={b.label} onChange={e=>{markDirty(true);setDraft(old=>({...old,benefits:old.benefits.map((x:Benefit,n:number)=>n===i?{...x,label:e.target.value}:x)}));}} aria-label="Mesaj"/><button type="button" onClick={()=>{markDirty(true);setDraft(old=>({...old,benefits:old.benefits.filter((_:Benefit,n:number)=>n!==i)}));}}>Sil</button></div>)}
    </div>
    <div className="pa-panel pa-cms-card pa-campaign-editor"><div className="pa-panel-head"><div><p className="pa-eyebrow">06 / DUYURU YÖNETİMİ</p><h2>Pop-up ve üst banner duyuruları</h2><p className="pa-cms-help">“Açılır pencere” seçilen duyurular ziyaretçiye modal olarak açılır. “Üst banner carousel” seçilenler, 02 / Üst duyuru bölümündeki carousel seçeneği açıksa sayfanın en üstündeki şeritte kayar. Artık hiçbir duyuru sitenin arka planını değiştirmez. Duyuru butonunu yayınlanmış bir ürüne veya URL’ye bağlayabilirsin.</p></div><button className="pa-button pa-button-quiet" type="button" onClick={()=>{markDirty(true);setDraft(old=>({...old,popups:[...old.popups,{id:crypto.randomUUID(),enabled:true,type:"mixed",displayMode:"modal",title:"",body:"",imageUrl:"",buttonText:"",buttonUrl:"",buttonProductId:""}]}));}}>＋ Duyuru ekle</button></div>
      {draft.popups.length===0&&<p className="pa-campaign-empty">Henüz açılış duyurusu eklenmemiş.</p>}
      {draft.popups.map((popup,index)=><article className="pa-campaign-item" key={popup.id}><div className="pa-campaign-item-head"><strong>Duyuru {index+1}</strong><div><label className="pa-campaign-enabled"><input type="checkbox" checked={popup.enabled} onChange={e=>updatePopup(index,{enabled:e.target.checked})}/> Yayında</label><button type="button" className="pa-button pa-button-quiet" disabled={index===0} aria-label="Duyuruyu yukarı taşı" onClick={()=>{markDirty(true);setDraft(old=>{const rows=[...old.popups];[rows[index-1],rows[index]]=[rows[index],rows[index-1]];return {...old,popups:rows};});}}>↑</button><button type="button" className="pa-button pa-button-quiet" disabled={index===draft.popups.length-1} aria-label="Duyuruyu aşağı taşı" onClick={()=>{markDirty(true);setDraft(old=>{const rows=[...old.popups];[rows[index+1],rows[index]]=[rows[index],rows[index+1]];return {...old,popups:rows};});}}>↓</button><button type="button" className="pa-button pa-button-quiet" onClick={()=>{markDirty(true);setDraft(old=>({...old,popups:old.popups.filter((_,n)=>n!==index)}));}}>Kaldır</button></div></div>
        <div className="pa-cms-grid"><label className="pa-editor-label">Gösterim yeri <HelpTip text="Açılır pencere modal olarak gösterilir. Üst banner carousel seçilirse, 02 / Üst duyuru bölümündeki carousel seçeneği açıkken üst şeritte gösterilir."/><select value={popup.displayMode==="background"?"announcement":(popup.displayMode||"modal")} onChange={e=>{const displayMode=e.target.value as "modal"|"announcement";markDirty(true);setDraft(old=>({...old,announcementCarouselEnabled:displayMode==="announcement"?true:old.announcementCarouselEnabled,popups:old.popups.map((item,n)=>n===index?{...item,displayMode,...(displayMode==="announcement"?{type:"mixed" as const}:{})}:item)}));}}><option value="modal">Açılır pencere</option><option value="announcement">Üst banner carousel</option></select></label>{popup.displayMode!=="announcement"&&popup.displayMode!=="background"&&<label className="pa-editor-label">Gösterim türü <HelpTip text="Sadece fotoğraf seçersen görsel ağırlıklı bir pop-up açılır. Fotoğraf + yazı seçersen başlık, açıklama ve buton da görünür."/><select value={popup.type} onChange={e=>updatePopup(index,{type:e.target.value as CampaignPopup["type"]})}><option value="image">Sadece fotoğraf</option><option value="mixed">Fotoğraf ve yazı</option></select></label>}{(popup.type==="mixed"||popup.displayMode==="announcement"||popup.displayMode==="background")&&<><label className="pa-editor-label">Başlık<input value={popup.title} onChange={e=>updatePopup(index,{title:e.target.value})} placeholder="Yeni koleksiyon yayında"/></label><label className="pa-editor-label">Açıklama<textarea rows={3} value={popup.body} onChange={e=>updatePopup(index,{body:e.target.value})} placeholder="Kısa bir duyuru yazısı…"/></label><label className="pa-editor-label">Buton yazısı<input value={popup.buttonText} onChange={e=>updatePopup(index,{buttonText:e.target.value})} placeholder="Ürünü incele"/></label><label className="pa-editor-label">Sitedeki ürüne bağla <HelpTip text="Ürün seçersen ziyaretçi butona bastığında başka bir URL'ye gitmek yerine doğrudan o ürünün detayını açar."/><select value={popup.buttonProductId||""} onChange={e=>updatePopup(index,{buttonProductId:e.target.value||undefined,buttonUrl:e.target.value?"":popup.buttonUrl})}><option value="">Ürün seçme · URL kullan</option>{products.filter(product=>product.status==="PUBLISHED").map(product=><option key={product.id} value={product.id}>{product.name}</option>)}</select></label>{!popup.buttonProductId&&<label className="pa-editor-label">Harici / site içi bağlantı<input value={popup.buttonUrl} onChange={e=>updatePopup(index,{buttonUrl:e.target.value})} placeholder="/ veya https://…"/></label>}</>}</div>
        <div className="pa-cms-upload-row"><label className="pa-cms-upload-button"><input type="file" accept="image/*" onChange={e=>void uploadPopupImage(index,e.target.files?.[0]).catch(()=>window.alert("Fotoğraf eklenemedi."))}/><span>＋</span><strong>{popup.imageUrl?"Fotoğrafı değiştir":popup.displayMode==="announcement"?"Küçük görsel ekle (isteğe bağlı)":"Fotoğraf seç"}</strong><small>JPG, PNG, WEBP · En fazla 8 MB</small><HelpTip text={popup.displayMode==="announcement"?"Üst şeritte küçük görsel olarak gösterilir; eklemek isteğe bağlıdır.":"Duyuruda gösterilecek görsel. Yatay görseller genellikle daha iyi görünür."}/></label>{popup.imageUrl&&<button type="button" className="pa-button pa-button-quiet" onClick={()=>updatePopup(index,{imageUrl:""})}>Fotoğrafı kaldır</button>}</div>{popup.imageUrl&&<img className="pa-campaign-preview" src={popup.imageUrl} alt={`Duyuru ${index+1} önizleme`}/>}
      </article>)}
    </div>
    <div className="pa-cms-actions"><button className="pa-button pa-button-primary" disabled={saving || !dirty} onClick={()=>void onSave(draft).then(()=>{initialCmsDraft.current=JSON.stringify(draft);markDirty(false);onDirtyChange(false,[]);}).catch(()=>{})}>{saving?"Kaydediliyor…":dirty?"Değişiklikleri kaydet":"Kaydedildi"}</button></div>
  </section>;
}
