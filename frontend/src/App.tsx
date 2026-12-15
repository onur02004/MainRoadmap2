import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import "./App.overrides.css";
import LoginModal from "./components/LoginModal";
import { ProductDetail } from "./components/ProductDetail";
import { CartPage } from "./components/CartPage";
import AccountPage, { type SavedAddress } from "./components/AccountPage";
import AdminPage from "./admin/AdminPage";
import logo from "./content/logo-cropped.png";

type Language = "tr" | "de" | "en";

type Locale = "tr" | "de" | "en";
type Benefit = { icon: string; label: string };
type CampaignPopup = { id: string; enabled: boolean; type: "image" | "mixed"; displayMode?: "modal" | "announcement" | "background"; title: string; body: string; imageUrl: string; buttonText: string; buttonUrl: string; buttonProductId?: string };
type ThemePalette = {
  accent?: string;
  page?: string;
  surface?: string;
  surfaceRaised?: string;
  text?: string;
  muted?: string;
  subtle?: string;
  line?: string;
};

type StorefrontSettings = {
  theme?: {
    accent?: string;
    page?: string;
    surface?: string;
    text?: string;
    dark?: ThemePalette;
    light?: ThemePalette;
  };
  brand?: { name?: string; tagline?: string; logoUrl?: string };
  content?: Partial<Record<Locale, Record<string, string>>>;
  hero?: Record<string, any>;
  benefits?: Benefit[];
  manifesto?: Record<string, any>;
  footer?: Partial<Record<Locale, string>>;
  communication?: { whatsappPhone?: string; whatsappUsername?: string; whatsappDirectLink?: string; whatsappQrUrl?: string };
  announcementCarouselEnabled?: boolean;
  popups?: CampaignPopup[];
};

const API_BASE = (
  import.meta.env.VITE_API_URL || "http://localhost:3000"
).replace(/\/$/, "");
const GUEST_FAVORITES_KEY = "pep-vit-guest-favorites";
const GUEST_CART_KEY = "pep-vit-guest-cart-v1";

type GuestCartEntry = { key: string; productId: string; variantId: string; quantity: number; addOnVariantIds: string[] };
type CartLineState = {
  id?: string; productId: string; quantity: number; variants: Record<string, string>; unitPrice: number;
  guestEntryKey?: string; guestLineType?: "base" | "addon"; guestVariantId?: string; quantityLocked?: boolean;
};

function readGuestCartEntries(): GuestCartEntry[] {
  try {
    const rows = JSON.parse(localStorage.getItem(GUEST_CART_KEY) || "[]");
    if (!Array.isArray(rows)) return [];
    return rows.filter((row): row is GuestCartEntry => Boolean(row) && typeof row.key === "string" && typeof row.productId === "string" && typeof row.variantId === "string" && Number.isFinite(Number(row.quantity)) && Array.isArray(row.addOnVariantIds)).map(row => ({
      key: row.key, productId: row.productId, variantId: row.variantId, quantity: Math.max(1, Math.min(99, Math.floor(Number(row.quantity)))),
      addOnVariantIds: [...new Set(row.addOnVariantIds.filter((id: unknown): id is string => typeof id === "string"))],
    }));
  } catch { return []; }
}

function makeCartKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `guest-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function readGuestFavoriteIds(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(GUEST_FAVORITES_KEY) || "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

const translations = {
  tr: {
    announcement: "GÜCÜNÜN YENİ SEVİYESİNE ULAŞ",
    shipping: "Hızlı kargo",
    shop: "Mağaza",
    categories: "Kategoriler",
    philosophy: "Yaklaşımımız",
    search: "Ürün ara",
    cart: "Sepet",
    home: "Ana sayfa",
    explore: "Keşfet",
    theme: "Tema",
    login: "Giriş yap",
    heroKicker: "HEDEFLERİN İÇİN TASARLANDI",
    heroFirst: "BAHANE YOK.",
    heroSecond: "SADECE GELİŞİM.",
    heroDescription: "Hedeflerin. Disiplinin. Bir sonraki seviyen.",
    heroDescription2: "Antrenman rutinin için doğru ürünleri keşfet.",
    exploreShop: "ÜRÜNLERİ KEŞFET",
    collection: "PERFORMANS KOLEKSİYONU",
    quality: "Kalite önceliğimiz",
    everyday: "Günlük kullanım için",
    performance: "Performans odaklı",
    essentials: "01 — TEMEL ÜRÜNLER",
    sectionNote: "GÜNLÜK RUTİNİNİ GELİŞTİR",
    findFormula: "Sana uygun ",
    formula: "formülü bul.",
    sectionDescription: "Antrenman rutinin için özenle seçilmiş ürünler.",
    exploreCategories: "KATEGORİLERİ KEŞFET",
    all: "Tümü",
    protein: "Protein",
    gain: "Kas kazanımı",
    recovery: "Toparlanma",
    bestseller: "ÇOK SATAN",
    massBuilding: "KAS KAZANIMI",
    pureFormula: "SAF FORMÜL",
    training: "ANTRENMAN",
    add: "SEPETE EKLE +",
    added: "EKLENDİ ✓",
    addFavorite: "Favorilere ekle",
    removeFavorite: "Favorilerden çıkar",
    noResults: "SONUÇ BULUNAMADI",
    nothingFound: "Aradığın ürün burada yok.",
    tryAgain: "Başka bir arama yapabilir veya kategori seçebilirsin.",
    reset: "FİLTRELERİ TEMİZLE",
    goodHabits: "İYİ ALIŞKANLIKLAR. DAHA İYİ RUTİNLER.",
    viewAll: "TÜM ÜRÜNLERİ GÖR",
    mindset: "02 — pep-vit YAKLAŞIMI",
    manifesto1: "Gelişim tesadüf değil.",
    manifesto2: "Her gün inşa edilir.",
    manifestoText:
      "Sporcu beslenmesine özenli bir yaklaşım. Hedeflerine uygun ürünleri keşfet.",
    findEssentials: "ÜRÜNLERİ KEŞFET",
    footer: "BİLİNÇLİ ANTRENMAN. AMAÇLI TOPARLANMA.",
    loginEyebrow: "pep-vit MEMBERSHIP",
    loginTitle: "Tekrar hoş geldin.",
    loginDescription: "Hesabına giriş yap ve kaldığın yerden devam et.",
    email: "E-posta adresi",
    password: "Şifre",
    submit: "Giriş yap",
    loading: "Giriş yapılıyor...",
    noAccount: "Henüz hesabın yok mu?",
    registerInfo: "Kayıt ekranını sonraki adımda ekleyeceğiz.",
    invalid: "E-posta adresini ve şifreni kontrol et.",
    loginError: "Bir hata oluştu. Lütfen tekrar dene.",
    close: "Kapat",
    loggedIn: "Giriş başarılı.",
    cartInfo:
      "Sepet sayacı demo amaçlıdır. Gerçek sepeti sonraki adımda oluşturacağız.",
  },
  de: {
    announcement: "ERREICHE DEIN NÄCHSTES LEVEL",
    shipping: "Schneller Versand",
    shop: "Shop",
    categories: "Kategorien",
    philosophy: "Unsere Philosophie",
    search: "Produkte suchen",
    cart: "Warenkorb",
    home: "Startseite",
    explore: "Entdecken",
    theme: "Design",
    login: "Anmelden",
    heroKicker: "FÜR DEINE ZIELE ENTWICKELT",
    heroFirst: "KEINE AUSREDEN.",
    heroSecond: "NUR FORTSCHRITT.",
    heroDescription: "Deine Ziele. Deine Disziplin. Dein nächstes Level.",
    heroDescription2: "Entdecke Essentials für dein Training.",
    exploreShop: "SHOP ENTDECKEN",
    collection: "PERFORMANCE-KOLLEKTION",
    quality: "Qualität zuerst",
    everyday: "Für jeden Tag",
    performance: "Performance im Fokus",
    essentials: "01 — DEINE ESSENTIALS",
    sectionNote: "BRING DEINE ROUTINE WEITER",
    findFormula: "Finde deine ",
    formula: "Formel.",
    sectionDescription: "Ausgewählte Produkte für deine Trainingsroutine.",
    exploreCategories: "KATEGORIEN ENTDECKEN",
    all: "Alle",
    protein: "Protein",
    gain: "Muskelaufbau",
    recovery: "Regeneration",
    bestseller: "BESTSELLER",
    massBuilding: "MUSKELAUFBAU",
    pureFormula: "REINE FORMEL",
    training: "TRAINING",
    add: "IN DEN WARENKORB +",
    added: "HINZUGEFÜGT ✓",
    addFavorite: "Zu Favoriten hinzufügen",
    removeFavorite: "Aus Favoriten entfernen",
    noResults: "KEINE TREFFER",
    nothingFound: "Dieses Produkt wurde nicht gefunden.",
    tryAgain: "Versuche eine andere Suche oder wähle eine andere Kategorie.",
    reset: "FILTER ZURÜCKSETZEN",
    goodHabits: "GUTE GEWOHNHEITEN. BESSERE ROUTINEN.",
    viewAll: "ALLE PRODUKTE ANSEHEN",
    mindset: "02 — DIE pep-vit PHILOSOPHIE",
    manifesto1: "Fortschritt ist kein Zufall.",
    manifesto2: "Er entsteht jeden Tag.",
    manifestoText:
      "Ein bewusster Ansatz für Sporternährung. Entdecke Produkte, die zu deinen Zielen passen.",
    findEssentials: "PRODUKTE ENTDECKEN",
    footer: "BEWUSST TRAINIEREN. GEZIELT REGENERIEREN.",
    loginEyebrow: "pep-vit MEMBERSHIP",
    loginTitle: "Schön, dass du da bist.",
    loginDescription:
      "Melde dich an und mach dort weiter, wo du aufgehört hast.",
    email: "E-Mail-Adresse",
    password: "Passwort",
    submit: "Anmelden",
    loading: "Anmeldung läuft...",
    noAccount: "Noch kein Konto?",
    registerInfo: "Die Registrierung richten wir im nächsten Schritt ein.",
    invalid: "Bitte überprüfe deine E-Mail-Adresse und dein Passwort.",
    loginError: "Ein Fehler ist aufgetreten. Bitte versuche es erneut.",
    close: "Schließen",
    loggedIn: "Erfolgreich angemeldet.",
    cartInfo:
      "Der Warenkorb ist noch eine Demo. Den echten Warenkorb bauen wir als Nächstes.",
  },
  en: {
    announcement: "YOUR NEXT LEVEL STARTS HERE",
    shipping: "Fast shipping",
    shop: "Shop",
    categories: "Categories",
    philosophy: "Our philosophy",
    search: "Search products",
    cart: "Bag",
    home: "Home",
    explore: "Explore",
    theme: "Theme",
    login: "Sign in",
    heroKicker: "MADE FOR YOUR GOALS",
    heroFirst: "NO EXCUSES.",
    heroSecond: "JUST PROGRESS.",
    heroDescription: "Your goals. Your discipline. Your next level.",
    heroDescription2: "Discover essentials for your training routine.",
    exploreShop: "EXPLORE THE SHOP",
    collection: "PERFORMANCE COLLECTION",
    quality: "Quality first",
    everyday: "Built for everyday",
    performance: "Performance focused",
    essentials: "01 — THE ESSENTIALS",
    sectionNote: "YOUR DAILY ROUTINE, REFINED",
    findFormula: "Find your ",
    formula: "formula.",
    sectionDescription:
      "Thoughtfully selected essentials for your training routine.",
    exploreCategories: "EXPLORE CATEGORIES",
    all: "All",
    protein: "Protein",
    gain: "Muscle gain",
    recovery: "Recovery",
    bestseller: "BESTSELLER",
    massBuilding: "MASS BUILDING",
    pureFormula: "PURE FORMULA",
    training: "TRAINING",
    add: "ADD TO BAG +",
    added: "ADDED ✓",
    addFavorite: "Add to favorites",
    removeFavorite: "Remove from favorites",
    noResults: "NO RESULTS",
    nothingFound: "Nothing found here yet.",
    tryAgain: "Try another search or choose a different category.",
    reset: "RESET FILTERS",
    goodHabits: "GOOD HABITS. BETTER ROUTINES.",
    viewAll: "VIEW ALL PRODUCTS",
    mindset: "02 — THE pep-vit MINDSET",
    manifesto1: "Progress isn't given.",
    manifesto2: "It's built daily.",
    manifestoText:
      "A thoughtful approach to sports nutrition. Find products that fit your goals.",
    findEssentials: "FIND YOUR ESSENTIALS",
    footer: "TRAIN WITH INTENTION. RECOVER WITH PURPOSE.",
    loginEyebrow: "pep-vit MEMBERSHIP",
    loginTitle: "Good to have you back.",
    loginDescription: "Sign in to your account and pick up where you left off.",
    email: "Email address",
    password: "Password",
    submit: "Sign in",
    loading: "Signing in...",
    noAccount: "Don't have an account?",
    registerInfo: "We'll add registration in the next step.",
    invalid: "Check your email address and password.",
    loginError: "Something went wrong. Please try again.",
    close: "Close",
    loggedIn: "Successfully signed in.",
    cartInfo: "The cart is still a demo. We'll build the real cart next.",
  },
} as const;

type ProductVariant = {
  id: string;
  name: string;
  price: string | number;
  currency?: string;
  stock?: number;
  sku?: string | null;
  options?: unknown;
};

type ProductImage = {
  id: string;
  url: string;
  altText?: string | null;
  isPrimary?: boolean;
};

type Product = {
  id: string;
  name: string;
  slug: string;
  detail: string;
  description?: string | null;
  price: number;
  oldPrice?: number;
  category: string;
  label?: string;
  image: string;
  imageUrl?: string | null;
  details?: Record<string, unknown> | null;
  variants?: ProductVariant[];
  images?: ProductImage[];
  availabilityStatus?: "AVAILABLE" | "RESTOCK_PENDING" | "PREORDER" | "DISCONTINUED";
  bundleItems?: { id:string; quantity:number; isOptional:boolean; includedVariant:{id:string;name:string;price?:string|number;currency?:string;stock?:number;product:{id:string;name:string;imageUrl?:string|null;availabilityStatus?: "AVAILABLE" | "RESTOCK_PENDING" | "PREORDER" | "DISCONTINUED"}} }[];
  components?: {
    id: string;
    componentName: string;
    amountLabel?: string | null;
  }[];
  categoryRef?: { name?: string; description?: string | null } | null;
  [key: string]: unknown;
};

type ApiProduct = {
  id: string | number;
  name: string;
  slug: string;
  description?: string | null;
  imageUrl?: string | null;
  category?: string | null;
  categoryRef?: Product["categoryRef"];
  details?: Record<string, unknown> | null;
  variants?: ProductVariant[];
  availabilityStatus?: "AVAILABLE" | "RESTOCK_PENDING" | "PREORDER" | "DISCONTINUED";
  bundleItems?: Product["bundleItems"];
  images?: ProductImage[];
  components?: Product["components"];
  [key: string]: unknown;
};

function resolveProductImageUrl(value?: string | null): string {
  if (!value) return "";
  const url = value.trim();
  if (!url) return "";

  // API media paths must be requested from the backend origin, not the storefront origin.
  if (url.startsWith("/api/")) return `${API_BASE}${url}`;
  if (url.startsWith("api/")) return `${API_BASE}/${url}`;

  // Older records may contain localhost URLs from local development. On the live
  // storefront those URLs would point to the visitor's own computer, so rebase them.
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      const apiOrigin = new URL(API_BASE, window.location.origin).origin;
      return `${apiOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // Keep unusual but valid stored paths unchanged; the image onError handler handles failures.
  }

  return url;
}

function mapApiProduct(raw: ApiProduct): Product {
  const variants = Array.isArray(raw.variants) ? raw.variants : [];
  const rawImages = Array.isArray(raw.images) ? raw.images : [];
  const images = rawImages.map((image) => ({
    ...image,
    url: resolveProductImageUrl(image.url),
  }));
  const primaryImage =
    images.find((image) => image.isPrimary)?.url ||
    resolveProductImageUrl(raw.imageUrl) ||
    images[0]?.url ||
    "";

  return {
    ...raw,
    id: String(raw.id),
    detail: raw.description || "",
    price: Number(variants[0]?.price ?? 0),
    category: raw.categoryRef?.name || raw.category || "",
    image: primaryImage,
    variants,
    images,
  };
}

type CartSelection = { variantId?: string; variant?: string; addOnVariantIds?: string[] };

function buildGuestCartLines(entries: GuestCartEntry[], products: Product[]): CartLineState[] {
  const lines: CartLineState[] = [];
  for (const entry of entries) {
    const product = products.find(item => item.id === entry.productId);
    if (!product) continue;
    const variant = product.variants?.find(item => item.id === entry.variantId) || product.variants?.[0];
    if (!variant) continue;
    lines.push({
      id: `guest:${entry.key}:base`, productId: product.id, quantity: entry.quantity,
      variants: { variantId: variant.id, variant: variant.name || "Standard" },
      unitPrice: Number(variant.price || 0), guestEntryKey: entry.key, guestLineType: "base",
    });
    for (const addOnId of entry.addOnVariantIds) {
      const bundleItem = product.bundleItems?.find(item => item.isOptional && item.includedVariant.id === addOnId);
      if (!bundleItem) continue;
      const includedProductId = bundleItem.includedVariant.product.id;
      if (!products.some(item => item.id === includedProductId)) continue;
      lines.push({
        id: `guest:${entry.key}:addon:${addOnId}`, productId: includedProductId,
        quantity: entry.quantity * Math.max(1, Number(bundleItem.quantity) || 1),
        variants: { variantId: addOnId, variant: bundleItem.includedVariant.name || "Standard", package: product.name },
        unitPrice: Number(bundleItem.includedVariant.price || 0), guestEntryKey: entry.key,
        guestLineType: "addon", guestVariantId: addOnId, quantityLocked: true,
      });
    }
  }
  return lines;
}

function normalizeSearch(value: unknown): string {
  return String(value ?? "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .trim();
}

const DEFAULT_THEME_PALETTES = {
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
} satisfies Record<"dark" | "light", Required<ThemePalette>>;

function validThemeColor(value: string | undefined, fallback: string) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value
    : fallback;
}

function colorLuminance(color: string) {
  const channels = color.slice(1).match(/.{2}/g)?.map((part) => parseInt(part, 16) / 255) ?? [0, 0, 0];
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(first: string, second: string) {
  const [lighter, darker] = [colorLuminance(first), colorLuminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function readableTextOn(color: string) {
  return contrastRatio(color, "#ffffff") >= contrastRatio(color, "#11130e")
    ? "#ffffff"
    : "#11130e";
}

function readableAccentText(accent: string, page: string) {
  if (contrastRatio(accent, page) >= 3) return accent;
  return contrastRatio("#11130e", page) >= contrastRatio("#ffffff", page)
    ? "#11130e"
    : "#ffffff";
}


type DeferredProductImageProps = {
  src?: string | null;
  alt: string;
  eager?: boolean;
};

function DeferredProductImage({ src, alt, eager = false }: DeferredProductImageProps) {
  const imageContainerRef = useRef<HTMLDivElement | null>(null);
  const [shouldLoad, setShouldLoad] = useState(eager);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    setShouldLoad(eager);
  }, [src, eager]);

  useEffect(() => {
    if (!src || eager || shouldLoad) return;
    const element = imageContainerRef.current;
    if (!element) return;

    if (!("IntersectionObserver" in window)) {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { root: null, rootMargin: "450px 0px", threshold: 0.01 },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [src, eager, shouldLoad]);

  return (
    <div className={`product-image-frame${loaded ? " is-loaded" : ""}`} ref={imageContainerRef}>
      {(!loaded || failed || !src) && (
        <div className="product-image-skeleton" aria-hidden="true" />
      )}
      {src && shouldLoad && !failed && (
        <img
          src={src}
          alt={alt}
          className="product-image"
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

export default function App() {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem("pulse-language");
      return saved === "de" || saved === "en" || saved === "tr" ? saved : "tr";
    } catch {
      return "tr";
    }
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [analyticsConsent,setAnalyticsConsent]=useState<"granted"|"denied"|null>(()=>{try{const v=localStorage.getItem("pep-vit-analytics-consent");return v==="granted"||v==="denied"?v:null;}catch{return null;}});
  const analyticsSessionRef=useRef<string|null>(null);
  const trackEvent=useCallback((eventName:string,targetId?:string,targetLabel?:string,metadata:Record<string,string|number|boolean>={})=>{
    if(analyticsConsent!=="granted"||window.location.pathname.startsWith("/admin"))return;
    try{if(!analyticsSessionRef.current){let sessionId=sessionStorage.getItem("pep-vit-analytics-session");if(!sessionId){sessionId=typeof crypto!=="undefined"&&"randomUUID"in crypto?crypto.randomUUID():`pv_${Date.now()}_${Math.random().toString(36).slice(2)}`;sessionStorage.setItem("pep-vit-analytics-session",sessionId);}analyticsSessionRef.current=sessionId;}
      void fetch(`${API_BASE}/api/analytics/events`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({eventName,sessionId:analyticsSessionRef.current,targetId,targetLabel,metadata}),keepalive:true}).catch(()=>{});
    }catch{/* analytics must never interrupt the shop */}
  },[analyticsConsent]);
  const chooseAnalyticsConsent=(choice:"granted"|"denied")=>{try{localStorage.setItem("pep-vit-analytics-consent",choice);}catch{}setAnalyticsConsent(choice);if(choice==="denied"){analyticsSessionRef.current=null;try{sessionStorage.removeItem("pep-vit-analytics-session");}catch{}}};
  const [storefront, setStorefront] = useState<StorefrontSettings | null>(null);
  const [modalPopups, setModalPopups] = useState<CampaignPopup[]>([]);
  const [modalPopupIndex, setModalPopupIndex] = useState(0);
  const [announcementSlideIndex, setAnnouncementSlideIndex] = useState(0);
  const announcementSlides = useMemo(
    () => (storefront?.popups || []).filter(popup =>
      popup.enabled && (popup.displayMode === "announcement" || popup.displayMode === "background") &&
      Boolean(popup.title?.trim() || popup.body?.trim() || popup.buttonText?.trim() || popup.imageUrl?.trim())
    ),
    [storefront?.popups],
  );
  // Older settings used "background" for this feature. Interpret those records as
  // announcement-bar slides so they no longer alter the page background.
  const announcementCarouselEnabled = storefront?.announcementCarouselEnabled ??
    Boolean(storefront?.popups?.some(popup => popup.enabled && popup.displayMode === "background"));
  const popupSequenceStarted = useRef(false);
  const [storefrontLoading, setStorefrontLoading] = useState(true);
  const [layoutReady, setLayoutReady] = useState(false);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [productsLoadingMore, setProductsLoadingMore] = useState(false);
  const [productsHasMore, setProductsHasMore] = useState(false);
  const [productsNextCursor, setProductsNextCursor] = useState<string | null>(null);
  const [productsPageError, setProductsPageError] = useState("");
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem("pulse-theme") !== "light";
    } catch {
      return true;
    }
  });
  const [activeCategory, setActiveCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [headerVisible, setHeaderVisible] = useState(true);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
  const [favorites, setFavorites] = useState<string[]>(() => readGuestFavoriteIds());
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const [addedProduct, setAddedProduct] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [pendingCartAdd, setPendingCartAdd] = useState<GuestCartEntry | null>(null);
  const [guestCartEntries, setGuestCartEntries] = useState<GuestCartEntry[]>(() => readGuestCartEntries());
  const [accountOpen, setAccountOpen] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [accountInitials, setAccountInitials] = useState("👤");
  const [copiedAction, setCopiedAction] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<{
    name: string;
    quantity: number;
  } | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const selectedProductFetchRef = useRef<string | null>(null);
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartNumber, setCartNumber] = useState("");
  const [cartShippingAddressId, setCartShippingAddressId] = useState("");
  const [checkoutAddress, setCheckoutAddress] = useState<SavedAddress | null>(null);
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [checkoutHelpOpen, setCheckoutHelpOpen] = useState(false);
  const [pendingWhatsApp, setPendingWhatsApp] = useState(false);

  const [cartLines, setCartLines] = useState<CartLineState[]>([]);
  const guestCartLines = useMemo(() => buildGuestCartLines(guestCartEntries, products), [guestCartEntries, products]);
  const visibleCartLines = isLoggedIn ? [...cartLines, ...guestCartLines] : guestCartLines;

  useEffect(() => {
    try {
      if (guestCartEntries.length) localStorage.setItem(GUEST_CART_KEY, JSON.stringify(guestCartEntries));
      else localStorage.removeItem(GUEST_CART_KEY);
    } catch { /* Guest cart persistence is best-effort when browser storage is unavailable. */ }
  }, [guestCartEntries]);

  const cartCount = visibleCartLines.reduce((total, line) => total + line.quantity, 0);

  useEffect(()=>{if(analyticsConsent!=="granted"||window.location.pathname.startsWith("/admin"))return;trackEvent("page_view",window.location.pathname||"/","Mağaza ana sayfa",{language});},[analyticsConsent]);
  useEffect(()=>{if(analyticsConsent!=="granted"||window.location.pathname.startsWith("/admin")||selectedProduct||cartOpen||accountOpen)return;const sent=new Set<number>();const record=()=>{const max=Math.max(1,document.documentElement.scrollHeight-window.innerHeight);const p=Math.min(100,Math.round(window.scrollY/max*100));[25,50,75,90].forEach(v=>{if(p>=v&&!sent.has(v)){sent.add(v);trackEvent("scroll_depth","home","Ana sayfa",{percent:v});}});};window.addEventListener("scroll",record,{passive:true});record();return()=>window.removeEventListener("scroll",record);},[analyticsConsent,trackEvent,selectedProduct,cartOpen,accountOpen]);
  useEffect(()=>{if(analyticsConsent!=="granted"||window.location.pathname.startsWith("/admin")||selectedProduct||cartOpen||accountOpen||!("IntersectionObserver"in window))return;const nodes=[{selector:".hero",id:"hero",label:"Ana görsel"},{selector:"#products",id:"products",label:"Ürünler"},{selector:"#categories",id:"categories",label:"Kategoriler"},{selector:"#about",id:"about",label:"Marka yaklaşımı"}];const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){const found=nodes.find(node=>(entry.target as HTMLElement).matches(node.selector));if(found)trackEvent("section_view",found.id,found.label,{sectionId:found.id});observer.unobserve(entry.target);}}),{threshold:.35});nodes.forEach(node=>{const el=document.querySelector(node.selector);if(el)observer.observe(el);});return()=>observer.disconnect();},[analyticsConsent,trackEvent,products.length,selectedProduct,cartOpen,accountOpen]);

  useEffect(() => {
    if (!settingsMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!settingsMenuRef.current?.contains(event.target as Node)) {
        setSettingsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettingsMenuOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [settingsMenuOpen]);

  useEffect(() => {
    let previousScrollY = window.scrollY;
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (Math.abs(currentScrollY - previousScrollY) < 4) return;
      if (settingsMenuOpen) {
        setHeaderVisible(true);
      } else if (currentScrollY < 80 || currentScrollY < previousScrollY) {
        setHeaderVisible(true);
      } else {
        setHeaderVisible(false);
      }
      previousScrollY = currentScrollY;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [settingsMenuOpen]);

  useEffect(() => {
    let frame = 0;
    let secondFrame = 0;
    frame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => setLayoutReady(true));
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  // Guest favorites stay in this browser. Once a user signs in, merge them
  // into the account's server-side list and then use that list as the source
  // of truth for all devices.
  useEffect(() => {
    let cancelled = false;
    if (!isLoggedIn) {
      setFavorites(readGuestFavoriteIds());
      return () => { cancelled = true; };
    }

    async function syncFavorites() {
      try {
        const response = await fetch(`${API_BASE}/api/products/favorites/sync`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productIds: readGuestFavoriteIds() }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || "Favoriler eşitlenemedi.");
        if (cancelled) return;
        const productIds = payload?.data?.productIds;
        if (Array.isArray(productIds)) setFavorites(productIds.filter((id: unknown): id is string => typeof id === "string"));
        localStorage.removeItem(GUEST_FAVORITES_KEY);
      } catch (error) {
        if (!cancelled) console.error("Favori eşitleme hatası:", error);
      }
    }

    void syncFavorites();
    return () => { cancelled = true; };
  }, [isLoggedIn]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/storefront/settings`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!cancelled && payload?.data && typeof payload.data === "object") {
          setStorefront(payload.data);
        }
      })
      .catch(() => {
        /* CMS verisi yoksa placeholder içerik gösterilmez. */
      })
      .finally(() => {
        if (!cancelled) setStorefrontLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!storefront || window.location.pathname.startsWith("/admin") || popupSequenceStarted.current) return;
    popupSequenceStarted.current = true;
    const sessionKey = "pep-vit-seen-campaign-popups";
    let seen: string[] = [];
    try {
      const stored = JSON.parse(sessionStorage.getItem(sessionKey) || "[]");
      if (Array.isArray(stored)) seen = stored.filter((id): id is string => typeof id === "string");
    } catch { /* malformed session data is ignored */ }
    const candidates = (storefront.popups || []).filter(popup => {
      const isAnnouncement = popup.displayMode === "announcement" || popup.displayMode === "background";
      const hasImage = Boolean(popup.imageUrl?.trim());
      const hasCopy = popup.type === "mixed" && Boolean(popup.title?.trim() || popup.body?.trim());
      return popup.enabled && !isAnnouncement && (hasImage || hasCopy) && !seen.includes(popup.id);
    });
    if (candidates.length) {
      try { sessionStorage.setItem(sessionKey, JSON.stringify([...seen, ...candidates.map(popup => popup.id)])); } catch { /* popups still work for this visit */ }
      setModalPopups(candidates);
      setModalPopupIndex(0);
    }
  }, [storefront]);

  useEffect(() => {
    if (!announcementCarouselEnabled || announcementSlides.length < 2) {
      setAnnouncementSlideIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setAnnouncementSlideIndex(index => (index + 1) % announcementSlides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [announcementCarouselEnabled, announcementSlides.length]);

  useEffect(() => {
    let cancelled = false;

    async function loadProducts() {
      try {
        const response = await fetch(`${API_BASE}/api/productsshort?limit=15`, {
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error("Ürünler yüklenemedi.");

        const payload: unknown = await response.json();
        const data = typeof payload === "object" && payload !== null && "data" in payload
          ? (payload as { data?: unknown }).data
          : null;
        const rows = typeof data === "object" && data !== null && "products" in data
          ? (data as { products?: unknown }).products
          : null;
        const pagination = typeof data === "object" && data !== null && "pagination" in data
          ? (data as { pagination?: { hasMore?: boolean; nextCursor?: string | null } }).pagination
          : undefined;

        if (!Array.isArray(rows)) throw new Error("API ürün listesi beklenen formatta değil.");
        if (!cancelled) {
          setProducts(rows.map((row: unknown) => mapApiProduct(row as ApiProduct)));
          setProductsHasMore(Boolean(pagination?.hasMore));
          setProductsNextCursor(pagination?.nextCursor ?? null);
        }
      } catch (error) {
        if (!cancelled) setProductsError(error instanceof Error ? error.message : "Ürünler yüklenemedi.");
      } finally {
        if (!cancelled) setProductsLoading(false);
      }
    }

    void loadProducts();
    return () => { cancelled = true; };
  }, []);

  const loadMoreProducts = useCallback(async () => {
    if (!productsHasMore || !productsNextCursor || productsLoadingMore) return;
    setProductsLoadingMore(true);
    setProductsPageError("");
    try {
      const response = await fetch(
        `${API_BASE}/api/productsshort?limit=10&cursor=${encodeURIComponent(productsNextCursor)}`,
        { credentials: "include", headers: { Accept: "application/json" } },
      );
      if (!response.ok) throw new Error("Diğer ürünler yüklenemedi.");
      const payload: unknown = await response.json();
      const data = typeof payload === "object" && payload !== null && "data" in payload
        ? (payload as { data?: unknown }).data : null;
      const rows = typeof data === "object" && data !== null && "products" in data
        ? (data as { products?: unknown }).products : null;
      const pagination = typeof data === "object" && data !== null && "pagination" in data
        ? (data as { pagination?: { hasMore?: boolean; nextCursor?: string | null } }).pagination
        : undefined;
      if (!Array.isArray(rows)) throw new Error("API ürün listesi beklenen formatta değil.");
      const mapped = rows.map((row: unknown) => mapApiProduct(row as ApiProduct));
      setProducts(current => {
        const knownIds = new Set(current.map(product => product.id));
        return [...current, ...mapped.filter(product => !knownIds.has(product.id))];
      });
      setProductsHasMore(Boolean(pagination?.hasMore));
      setProductsNextCursor(pagination?.nextCursor ?? null);
    } catch (error) {
      setProductsPageError(error instanceof Error ? error.message : "Diğer ürünler yüklenemedi.");
    } finally {
      setProductsLoadingMore(false);
    }
  }, [productsHasMore, productsNextCursor, productsLoadingMore]);

  // Load the complete product dossier and full image gallery only when a product is opened.
  useEffect(() => {
    if (!selectedProduct?.id) {
      selectedProductFetchRef.current = null;
      return;
    }
    const productId = selectedProduct.id;
    if (selectedProductFetchRef.current === productId) return;
    selectedProductFetchRef.current = productId;
    let cancelled = false;

    fetch(`${API_BASE}/api/products/${productId}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
    })
      .then(response => response.ok ? response.json() : null)
      .then(payload => {
        const raw = payload?.data?.product;
        if (!cancelled && raw) {
          const completeProduct = mapApiProduct(raw);
          setSelectedProduct(current => current?.id === productId ? completeProduct : current);
          setProducts(current => current.map(item => item.id === productId ? completeProduct : item));
        }
      })
      .catch(error => console.error("Ürün detayları yüklenemedi:", error));

    return () => { cancelled = true; };
  }, [selectedProduct?.id]);

  useEffect(() => {
    let cancelled = false;

    async function checkSession() {
      try {
        const response = await fetch(`${API_BASE}/api/account/me`, {
          method: "GET",
          credentials: "include",
        });

        if (!cancelled) {
          setIsLoggedIn(response.ok);
          if (response.ok) {
            if (readGuestCartEntries().length) void mergeGuestCartToAccount();
            else void refreshCart();
            const payload = await response.json().catch(() => null);
            const user = payload?.data?.user ?? payload?.user ?? payload?.data;
            const first = String(user?.firstName || user?.name || "").trim();
            const last = String(user?.lastName || "").trim();
            const email = String(user?.email || "").trim();
            const initials =
              `${first.charAt(0)}${last.charAt(0)}` || email.slice(0, 2);
            if (initials.trim())
              setAccountInitials(initials.toLocaleUpperCase("tr-TR"));
          } else {
            setAccountInitials("👤");
          }
        }
      } catch {
        if (!cancelled) {
          setIsLoggedIn(false);
        }
      }
    }

    checkSession();

    return () => {
      cancelled = true;
    };
  }, []);

  // Admin panelini mağaza arayüzünden ayrı tut.
  if (window.location.pathname.startsWith("/admin")) {
    return <AdminPage />;
  }

  if (!layoutReady || storefrontLoading) {
    return (
      <div className="app-boot-screen" role="status" aria-live="polite">
        <div className="app-boot-brand">
          <img src={logo} alt="pep-vit" />
        </div>
        <div className="app-boot-track">
          <span />
        </div>
        <p>EXPERIENCE IS LOADING</p>
      </div>
    );
  }

  type Translation = {
    [K in keyof typeof translations.tr]: string;
  };

  const base: Translation = translations[language];
  const copy: Record<string, string> = storefront?.content?.[language] ?? {};

  const t: Translation = {
    ...base,
    ...copy,
  } as Translation;
  const isFreeShippingOffer = (value: string) => /ücretsiz|free\s+shipping|kostenlos(?:er)?\s+versand|gratis\s+versand/i.test(value);
  const cmsShippingMessage = typeof copy.shipping === "string" ? copy.shipping.trim() : "";
  const cmsAnnouncement = typeof copy.announcement === "string" ? copy.announcement.trim() : "";
  const shippingMessage = cmsShippingMessage && !isFreeShippingOffer(cmsShippingMessage) ? cmsShippingMessage : base.shipping;
  const announcementMessage = cmsAnnouncement && !isFreeShippingOffer(cmsAnnouncement) ? cmsAnnouncement : base.announcement;
  const theme = storefront?.theme || {};
  const paletteDefaults = darkMode ? DEFAULT_THEME_PALETTES.dark : DEFAULT_THEME_PALETTES.light;
  const storedPalette = darkMode ? theme.dark : theme.light;
  const legacyDarkPalette = darkMode
    ? { page: theme.page, surface: theme.surface, text: theme.text }
    : {};
  const activePalette = {
    ...paletteDefaults,
    ...legacyDarkPalette,
    ...storedPalette,
    accent: validThemeColor(
      storedPalette?.accent || (darkMode || !theme.light ? theme.accent : undefined),
      paletteDefaults.accent,
    ),
    page: validThemeColor(storedPalette?.page || legacyDarkPalette.page, paletteDefaults.page),
    surface: validThemeColor(storedPalette?.surface || legacyDarkPalette.surface, paletteDefaults.surface),
    surfaceRaised: validThemeColor(storedPalette?.surfaceRaised, paletteDefaults.surfaceRaised),
    text: validThemeColor(storedPalette?.text || legacyDarkPalette.text, paletteDefaults.text),
    muted: validThemeColor(storedPalette?.muted, paletteDefaults.muted),
    subtle: validThemeColor(storedPalette?.subtle, paletteDefaults.subtle),
    line: validThemeColor(storedPalette?.line, paletteDefaults.line),
  };
  const themeVariables = {
    "--accent": activePalette.accent,
    "--accent-ink": readableAccentText(activePalette.accent, activePalette.page),
    "--accent-contrast": readableTextOn(activePalette.accent),
    "--page": activePalette.page,
    "--bg": activePalette.page,
    "--surface": activePalette.surface,
    "--surface-raised": activePalette.surfaceRaised,
    "--text": activePalette.text,
    "--text-h": activePalette.text,
    "--muted": activePalette.muted,
    "--subtle": activePalette.subtle,
    "--line-color": activePalette.line,
  } as React.CSSProperties;
  const activeAnnouncementSlide = announcementSlides.length
    ? announcementSlides[announcementSlideIndex % announcementSlides.length]
    : null;
  const activeAnnouncementProduct = activeAnnouncementSlide?.buttonProductId
    ? products.find(product => product.id === activeAnnouncementSlide.buttonProductId)
    : undefined;
  const activeModalPopup = modalPopups[modalPopupIndex] || null;
  const advanceModalPopup = () => {
    if (modalPopupIndex + 1 >= modalPopups.length) {
      setModalPopups([]);
      setModalPopupIndex(0);
    } else {
      setModalPopupIndex(index => index + 1);
    }
  };
  const popupHref = (value: string) => {
    const url = value.trim();
    return url.startsWith("/") || url.startsWith("#") || /^https?:\/\//i.test(url) ? url : "";
  };
  const commonHero = (storefront?.hero || {}) as Record<string, any>;
  const localizedHero = (commonHero[language] || {}) as Record<string, any>;
  // Use the common text only for Turkish, while retaining its shared image in every locale.
  const hero = {
    ...(language === "tr" ? commonHero : {}),
    ...localizedHero,
    imageUrl: localizedHero.imageUrl || commonHero.imageUrl || commonHero.tr?.imageUrl || "",
  } as Record<string, string>;
  const benefits =
    language === "tr" && Array.isArray(storefront?.benefits)
      ? storefront.benefits.filter((item) => item.label?.trim())
      : [
          { icon: "✳", label: t.quality },
          { icon: "↗", label: t.everyday },
          { icon: "◎", label: t.performance },
        ];
  const manifesto =
    (storefront?.manifesto?.[language] as Record<string, string> | undefined) ||
    (language === "tr" ? storefront?.manifesto || {} : {});

  const settingsLabel = language === "tr" ? "Görünüm ve dil" : language === "de" ? "Ansicht und Sprache" : "Appearance & language";
  const languageLabel = language === "tr" ? "Dil" : language === "de" ? "Sprache" : "Language";
  const appearanceLabel = language === "tr" ? "Tema" : language === "de" ? "Design" : "Theme";
  const switchThemeLabel = darkMode
    ? (language === "tr" ? "Açık temaya geç" : language === "de" ? "Helles Design aktivieren" : "Switch to light theme")
    : (language === "tr" ? "Koyu temaya geç" : language === "de" ? "Dunkles Design aktivieren" : "Switch to dark theme");

  function toggleTheme() {
    setDarkMode((current) => {
      const next = !current;
      try {
        localStorage.setItem("pulse-theme", next ? "dark" : "light");
      } catch {
        /* Theme still changes for this session. */
      }
      return next;
    });
  }

  function changeLanguage(next: Language) {
    setLanguage(next);
    try {
      localStorage.setItem("pulse-language", next);
    } catch {
      /* Session language still changes. */
    }
    setSettingsMenuOpen(false);
  }

  const categoryOptions = [
    { id: "all", label: t.all },
    ...Array.from(
      new Set(products.map((product) => product.category).filter(Boolean)),
    ).map((category) => ({ id: category, label: category })),
  ];

  const normalizedQuery = normalizeSearch(search);
  const visibleProducts = products.filter((product) => {
    const matchesCategory =
      activeCategory === "all" ||
      product.category === activeCategory ||
      product.categoryRef?.name === activeCategory;
    const searchable = [
      product.name,
      product.slug,
      product.detail,
      product.description,
      product.category,
      product.categoryRef?.name,
      product.label,
      ...(product.variants || []).flatMap((variant) => [
        variant.name,
        variant.sku,
      ]),
      JSON.stringify(product.details ?? {}),
    ]
      .map(normalizeSearch)
      .join(" ");
    return (
      matchesCategory &&
      (!normalizedQuery || searchable.includes(normalizedQuery))
    );
  });

  async function toggleFavorite(id: string) {
    if (favoriteBusyId === id) return;
    const shouldAdd = !favorites.includes(id);

    if (!isLoggedIn) {
      setFavorites((current) => {
        const next = shouldAdd
          ? [...current.filter((favoriteId) => favoriteId !== id), id]
          : current.filter((favoriteId) => favoriteId !== id);
        try { localStorage.setItem(GUEST_FAVORITES_KEY, JSON.stringify(next)); } catch { /* local favorites are best-effort */ }
        return next;
      });
      return;
    }

    setFavoriteBusyId(id);
    try {
      const response = await fetch(`${API_BASE}/api/products/${id}/favorite`, {
        method: shouldAdd ? "POST" : "DELETE",
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) {
          setIsLoggedIn(false);
          setLoginOpen(true);
        }
        throw new Error(payload.message || "Favori işlemi tamamlanamadı.");
      }
      setFavorites((current) => shouldAdd
        ? [...current.filter((favoriteId) => favoriteId !== id), id]
        : current.filter((favoriteId) => favoriteId !== id));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Favori işlemi tamamlanamadı.");
    } finally {
      setFavoriteBusyId(null);
    }
  }

  async function refreshCart() {
    const response = await fetch(`${API_BASE}/api/cart`, {
      credentials: "include",
    });
    if (!response.ok) return;
    const payload = await response.json();
    const cart = payload?.data;
    if (!cart) {
      setCartNumber("");
      setCartLines([]);
      setCartShippingAddressId("");
      return;
    }
    setCartNumber(cart.cartNumber || "");
    setCartShippingAddressId(cart.shippingAddressId || "");
    setCartLines(
      (cart.items || []).map((item: any) => ({
        id: item.id,
        productId: item.productId,
        quantity: item.quantity,
        variants: {
          variantId: item.variantId || "",
          variant: item.variantName || "",
        },
        unitPrice: Number(item.unitPrice),
      })),
    );
  }

  async function mergeGuestCartToAccount(extraEntries: GuestCartEntry[] = []) {
    let remaining = [...readGuestCartEntries(), ...extraEntries];
    const seenKeys = new Set<string>();
    remaining = remaining.filter(entry => !seenKeys.has(entry.key) && Boolean(seenKeys.add(entry.key)));
    setGuestCartEntries(remaining);
    if (!remaining.length) {
      await refreshCart();
      return true;
    }

    for (const entry of [...remaining]) {
      try {
        const response = await fetch(`${API_BASE}/api/cart/items`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId: entry.productId,
            variantId: entry.variantId,
            addOnVariantIds: entry.addOnVariantIds,
            quantity: entry.quantity,
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || "Misafir sepeti hesaba aktarılamadı.");
        remaining = remaining.filter(item => item.key !== entry.key);
        setGuestCartEntries(remaining);
      } catch (error) {
        console.error("Misafir sepeti aktarımı başarısız:", error);
        window.alert(error instanceof Error ? error.message : "Misafir sepeti hesaba aktarılamadı. Sepet bu tarayıcıda korundu.");
        await refreshCart();
        return false;
      }
    }
    await refreshCart();
    return true;
  }

  function addGuestCartEntry(entry: GuestCartEntry) {
    const product = products.find(item => item.id === entry.productId);
    if (!product) { window.alert("Ürün bilgisi henüz yüklenmedi. Lütfen tekrar dene."); return false; }
    if (["RESTOCK_PENDING", "DISCONTINUED"].includes(product.availabilityStatus || "")) {
      window.alert(product.availabilityStatus === "DISCONTINUED" ? "Bu ürün artık satışta değil." : "Bu ürün için yeni stok bekleniyor.");
      return false;
    }
    const variant = entry.variantId
      ? product.variants?.find(item => item.id === entry.variantId)
      : product.variants?.[0];
    if (!variant) { window.alert("Ürün seçeneği bulunamadı. Lütfen ürünü yeniden seç."); return false; }
    if (product.availabilityStatus !== "PREORDER" && Number(variant.stock ?? 0) < entry.quantity) {
      window.alert("Yeterli stok bulunmuyor."); return false;
    }
    const validAddOns: string[] = [];
    for (const addOnId of entry.addOnVariantIds) {
      const item = product.bundleItems?.find(bundleItem => bundleItem.isOptional && bundleItem.includedVariant.id === addOnId);
      if (!item) continue;
      const componentProduct = item.includedVariant.product;
      if (["RESTOCK_PENDING", "DISCONTINUED"].includes(componentProduct.availabilityStatus || "")) {
        window.alert(`${componentProduct.name} şu anda pakete ekstra olarak eklenemiyor.`);
        return false;
      }
      const requiredQuantity = entry.quantity * Math.max(1, Number(item.quantity) || 1);
      if (componentProduct.availabilityStatus !== "PREORDER" && Number(item.includedVariant.stock ?? 0) < requiredQuantity) {
        window.alert(`${componentProduct.name} için yeterli stok bulunmuyor.`);
        return false;
      }
      validAddOns.push(addOnId);
    }
    const signature = `${entry.productId}|${variant.id}|${[...validAddOns].sort().join(",")}`;
    setGuestCartEntries(current => {
      const existing = current.find(item => `${item.productId}|${item.variantId}|${[...item.addOnVariantIds].sort().join(",")}` === signature);
      if (existing) return current.map(item => item.key === existing.key ? { ...item, quantity: Math.min(99, item.quantity + entry.quantity) } : item);
      return [...current, { ...entry, variantId: variant.id, addOnVariantIds: validAddOns }];
    });
    setAddedProduct(product.id);
    setCartNotice({ name: product.name, quantity: entry.quantity });
    trackEvent("add_to_cart", product.id, product.name, { quantity: entry.quantity, variantId: variant.id, addOnCount: validAddOns.length, guest: true });
    window.setTimeout(() => setAddedProduct(null), 1600);
    window.setTimeout(() => setCartNotice(null), 9000);
    return true;
  }

  async function addToCart(
    id: string,
    quantity = 1,
    variants: CartSelection = {},
  ) {
    const product = products.find((item) => item.id === id);
    if (!product) return false;
    if (!isLoggedIn) {
      const variant = product.variants?.find(item => item.id === variants.variantId) || product.variants?.[0];
      if (!variant) { window.alert("Ürün seçeneği bulunamadı."); return false; }
      setPendingCartAdd({
        key: makeCartKey(), productId: id, variantId: variant.id,
        quantity: Math.max(1, Math.min(99, Math.floor(Number(quantity) || 1))),
        addOnVariantIds: [...new Set(variants.addOnVariantIds || [])],
      });
      setLoginOpen(true);
      return false;
    }
    try {
      const response = await fetch(`${API_BASE}/api/cart/items`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: id,
          variantId: variants.variantId || undefined,
          addOnVariantIds: variants.addOnVariantIds || [],
          quantity,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(payload.message || "Ürün sepete eklenemedi.");
      const cart = payload.data;
      setCartNumber(cart.cartNumber || "");
      setCartShippingAddressId(cart.shippingAddressId || "");
      setCartLines(
        (cart.items || []).map((item: any) => ({
          id: item.id,
          productId: item.productId,
          quantity: item.quantity,
          variants: {
            variantId: item.variantId || "",
            variant: item.variantName || "",
          },
          unitPrice: Number(item.unitPrice),
        })),
      );
      setAddedProduct(id);
      setCartNotice({ name: product.name, quantity });
      trackEvent("add_to_cart",product.id,product.name,{quantity,variantId:variants.variantId||"",addOnCount:(variants.addOnVariantIds||[]).length});
      window.setTimeout(() => setAddedProduct(null), 1600);
      window.setTimeout(() => setCartNotice(null), 9000);
      return true;
    } catch (error) {
      window.alert(
        error instanceof Error ? error.message : "Sepete eklenemedi.",
      );
      return false;
    }
  }

  async function copyWithFeedback(value: string, action: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedAction(action);
      window.setTimeout(() => setCopiedAction(current => current === action ? null : current), 2200);
    } catch {
      setCopiedAction(null);
    }
  }

  function continueAsGuest() {
    if (pendingCartAdd) addGuestCartEntry(pendingCartAdd);
    setPendingCartAdd(null);
    setLoginOpen(false);
  }

  async function updateVisibleCartQuantity(index: number, quantity: number) {
    const line = visibleCartLines[index];
    if (!line) return;
    if (line.guestEntryKey) {
      if (line.quantityLocked) return;
      setGuestCartEntries(current => current.map(entry => entry.key === line.guestEntryKey ? { ...entry, quantity: Math.max(1, Math.min(99, quantity)) } : entry));
      return;
    }
    if (!line.id) return;
    const response = await fetch(`${API_BASE}/api/cart/items/${line.id}`, {
      method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity }),
    });
    if (response.ok) await refreshCart();
    else { const payload = await response.json().catch(() => ({})); window.alert(payload.message || "Adet güncellenemedi."); }
  }

  async function removeVisibleCartItem(index: number) {
    const line = visibleCartLines[index];
    if (!line) return;
    if (line.guestEntryKey) {
      setGuestCartEntries(current => current.flatMap(entry => {
        if (entry.key !== line.guestEntryKey) return [entry];
        if (line.guestLineType === "base") return [];
        return [{ ...entry, addOnVariantIds: entry.addOnVariantIds.filter(id => id !== line.guestVariantId) }];
      }));
      return;
    }
    if (!line.id) return;
    const response = await fetch(`${API_BASE}/api/cart/items/${line.id}`, { method: "DELETE", credentials: "include" });
    if (response.ok) await refreshCart();
  }

  return (
    <div
      className={`app-shell ${darkMode ? "dark" : "light"}`}
      style={themeVariables}
    >
      {announcementCarouselEnabled && activeAnnouncementSlide ? (
        <div className="announcement announcement-carousel" aria-label="Mağaza duyuruları" aria-live="polite">
          {announcementSlides.length > 1 && (
            <button
              type="button"
              className="announcement-carousel-arrow"
              aria-label="Önceki duyuru"
              onClick={() => setAnnouncementSlideIndex(index => (index - 1 + announcementSlides.length) % announcementSlides.length)}
            >‹</button>
          )}
          <div className="announcement-slide" key={activeAnnouncementSlide.id}>
            <span className="announcement-dot" />
            {activeAnnouncementSlide.imageUrl && (
              <img className="announcement-slide-image" src={activeAnnouncementSlide.imageUrl} alt="" />
            )}
            <div className="announcement-slide-copy">
              {activeAnnouncementSlide.title && <strong>{activeAnnouncementSlide.title}</strong>}
              {activeAnnouncementSlide.body && <span>{activeAnnouncementSlide.body}</span>}
              {!activeAnnouncementSlide.title && !activeAnnouncementSlide.body && <span>{announcementMessage}</span>}
            </div>
            {activeAnnouncementSlide.buttonText && activeAnnouncementProduct && (
              <button
                type="button"
                className="announcement-slide-action"
                onClick={() => {
                  trackEvent("product_view", activeAnnouncementProduct.id, activeAnnouncementProduct.name, { fromAnnouncementCarousel: true });
                  setSelectedProduct(activeAnnouncementProduct);
                }}
              >{activeAnnouncementSlide.buttonText} ↗</button>
            )}
            {activeAnnouncementSlide.buttonText && !activeAnnouncementSlide.buttonProductId && popupHref(activeAnnouncementSlide.buttonUrl) && (
              <a className="announcement-slide-action" href={popupHref(activeAnnouncementSlide.buttonUrl)}>{activeAnnouncementSlide.buttonText} ↗</a>
            )}
          </div>
          {shippingMessage && <span className="announcement-extra">· {shippingMessage}</span>}
          {announcementSlides.length > 1 && (
            <div className="announcement-carousel-controls">
              <span>{announcementSlideIndex + 1}/{announcementSlides.length}</span>
              <button
                type="button"
                className="announcement-carousel-arrow"
                aria-label="Sonraki duyuru"
                onClick={() => setAnnouncementSlideIndex(index => (index + 1) % announcementSlides.length)}
              >›</button>
            </div>
          )}
        </div>
      ) : (copy.announcement || t.announcement || shippingMessage) && (
        <div className="announcement">
          <span className="announcement-dot" />
          {announcementMessage}
          {shippingMessage && <span className="announcement-extra">· {shippingMessage}</span>}
        </div>
      )}

      <header className={`site-header${headerVisible ? "" : " header-hidden"}`}>
        <a className="brand" href="#" aria-label="pep-vit home">
          <img className="brand-logo-image" src={logo} alt="pep-vit" />
        </a>

        <nav className="desktop-nav" aria-label="Main navigation">
          <a className="nav-active" href="#products">
            {t.shop}
          </a>
          <a href="#categories">{t.categories}</a>
        </nav>

        <div className="header-actions">
          <div
            className={`search-box ${mobileSearchOpen ? "mobile-search-open" : ""}`}
          >
            <button
              type="button"
              className="search-icon-toggle"
              aria-label={t.search}
              onClick={() => setMobileSearchOpen((open) => !open)}
            >
              ⌕
            </button>
            <input
              type="search"
              aria-label={t.search}
              placeholder={t.search}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter")
                  document
                    .getElementById("products")
                    ?.scrollIntoView({ behavior: "smooth" });
              }}
            />
            {search && (
              <button
                type="button"
                className="search-clear"
                aria-label={
                  language === "tr"
                    ? "Aramayı temizle"
                    : language === "de"
                      ? "Suche löschen"
                      : "Clear search"
                }
                onClick={() => setSearch("")}
              >
                ×
              </button>
            )}
          </div>

          <button
            className="icon-button account-button"
            onClick={() => {
              if (isLoggedIn) {
                // Hesap sayfasını aç
                setAccountOpen(true);
              } else {
                setLoginOpen(true);
              }
            }}
            aria-label={t.login}
            title={t.login}
          >
            {isLoggedIn ? (
              <>
                <span className="account-avatar-initials">
                  {accountInitials}
                </span>
                <span className="account-button-label">
                  {language === "tr"
                    ? "Hesabım"
                    : language === "de"
                      ? "Konto"
                      : "Account"}
                </span>
              </>
            ) : (
              <>
                <span className="account-login-icon">♙</span>
                <span className="account-button-label">
                  {language === "tr"
                    ? "Giriş yap"
                    : language === "de"
                      ? "Anmelden"
                      : "Sign in"}
                </span>
              </>
            )}
          </button>

          <div className="header-settings" ref={settingsMenuRef}>
            <button
              type="button"
              className="icon-button header-settings-trigger"
              aria-label={settingsLabel}
              aria-haspopup="menu"
              aria-expanded={settingsMenuOpen}
              title={settingsLabel}
              onClick={() => setSettingsMenuOpen((open) => !open)}
            >
              <span aria-hidden="true">⋮</span>
            </button>
            {settingsMenuOpen && (
              <div className="header-settings-panel" role="menu" aria-label={settingsLabel}>
                <label className="header-settings-field">
                  <span>{languageLabel}</span>
                  <select
                    className="settings-language-select"
                    aria-label={languageLabel}
                    value={language}
                    onChange={(event) => changeLanguage(event.currentTarget.value as Language)}
                  >
                    <option value="tr">Türkçe</option>
                    <option value="de">Deutsch</option>
                    <option value="en">English</option>
                  </select>
                </label>
                <div className="header-settings-divider" />
                <div className="header-settings-field">
                  <span>{appearanceLabel}</span>
                  <button
                    type="button"
                    className="settings-theme-toggle"
                    role="menuitem"
                    onClick={toggleTheme}
                  >
                    <span className="settings-theme-icon" aria-hidden="true">{darkMode ? "☼" : "☾"}</span>
                    <span>{switchThemeLabel}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            className="cart-button"
            aria-label={`${t.cart}, ${cartCount}`}
            onClick={() => setCartOpen(true)}
          >
            <span className="cart-icon">↗</span>
            <span className="cart-label">{t.cart}</span>
            <span className="cart-count">{cartCount}</span>
          </button>
        </div>
      </header>

      <main>
        {(hero.imageUrl ||
          hero.kicker ||
          hero.headline1 ||
          hero.headline2 ||
          hero.description ||
          hero.description2 ||
          t.heroFirst ||
          t.heroSecond) && (
          <section className={`hero ${hero.imageUrl ? "" : "hero-no-image"}`}>
            {hero.imageUrl && (
              <div
                className="hero-image"
                style={{
                  backgroundImage: `var(--image-overlay), url("${hero.imageUrl}")`,
                }}
              />
            )}
            <div className="hero-content">
              {(hero.kicker || t.heroKicker) && (
                <div className="hero-kicker">
                  <span className="live-dot" />
                  {hero.kicker || t.heroKicker}
                </div>
              )}
              <h1>
                {hero.headline1 || t.heroFirst}
                {(hero.headline2 || t.heroSecond) && (
                  <>
                    <br />
                    <span>{hero.headline2 || t.heroSecond}</span>
                  </>
                )}
              </h1>
              {(hero.description || hero.description2 || t.heroDescription) && (
                <p>
                  {hero.description || t.heroDescription}
                  {(hero.description2 || t.heroDescription2) && (
                    <>
                      <br className="desktop-break" />
                      {hero.description2 || t.heroDescription2}
                    </>
                  )}
                </p>
              )}
              {(hero.buttonText || t.exploreShop) && (
                <a className="primary-button" href="#products">
                  {hero.buttonText || t.exploreShop} <span>↗</span>
                </a>
              )}
              {hero.collectionLabel && (
                <div className="hero-footnote">
                  <span className="hero-line" />
                  <span>{hero.collectionLabel}</span>
                </div>
              )}
            </div>
            {hero.sideLabel &&
              !/^\s*(pep[- ]?vit|pulse|pulse performance|p\.)\s*$/i.test(
                String(hero.sideLabel),
              ) && <div className="hero-side-label">{hero.sideLabel}</div>}
          </section>
        )}

        {benefits.length > 0 && (
          <section className="benefits" aria-label="Store benefits">
            {benefits.map((item: Benefit, index: number) => (
              <div key={`${item.label}-${index}`}>
                <span>{item.icon}</span> {item.label}
              </div>
            ))}
          </section>
        )}

        <section className="products-section" id="products">
          <div className="section-topline">
            <span className="section-index">
              {copy.productsEyebrow || t.essentials}
            </span>
            <span className="section-note">
              {copy.productsNote || t.sectionNote}
            </span>
          </div>

          <div className="section-heading">
            <div>
              <h2>
                {copy.productsTitle1 || t.findFormula}
                <span>{copy.productsTitle2 || t.formula}</span>
              </h2>
              <p>{copy.productsDescription || t.sectionDescription}</p>
            </div>

            <a href="#categories" className="text-link">
              {copy.exploreCategories || t.exploreCategories} <span>↗</span>
            </a>
          </div>

          <div className="category-list" id="categories">
            {categoryOptions.map((category) => (
              <button
                key={category.id}
                className={`category-chip ${activeCategory === category.id ? "selected" : ""}`}
                onClick={() => {setActiveCategory(category.id);trackEvent("category_select",category.id,category.label,{});}}
              >
                {category.label}
                {activeCategory === category.id && <span>↗</span>}
              </button>
            ))}
          </div>

          {search.trim() && !productsLoading && (
            <p className="search-result-count" aria-live="polite">
              {visibleProducts.length}{" "}
              {language === "tr"
                ? "ürün bulundu"
                : language === "de"
                  ? "Produkte gefunden"
                  : "products found"}
            </p>
          )}
          {productsLoading && (
            <div
              className="product-grid product-grid-loading"
              aria-label="Ürünler yükleniyor"
            >
              {Array.from({ length: 4 }, (_, index) => (
                <div className="product-skeleton-card" key={index}>
                  <div className="product-skeleton-image" />
                  <div className="product-skeleton-line short" />
                  <div className="product-skeleton-line" />
                  <div className="product-skeleton-line price" />
                </div>
              ))}
            </div>
          )}
          {!productsLoading && productsError && (
            <div className="empty-state">
              <span>API ERROR</span>
              <h3>{productsError}</h3>
              <p>
                Backend sunucusunun çalıştığını ve /api/products adresini
                kontrol et.
              </p>
            </div>
          )}
          <div className="product-grid">
            {visibleProducts.map((product, index) => (
              <article
                className="product-card"
                style={{ animationDelay: `${Math.min(index, 12) * 65}ms` }}
                key={product.id}
                role="link"
                tabIndex={0}
                aria-label={`${product.name} - ${language === "tr" ? "Ürün detayları" : language === "de" ? "Produktdetails" : "Product details"}`}
                onClick={() => {trackEvent("product_card_click",product.id,product.name,{});trackEvent("product_view",product.id,product.name,{});setSelectedProduct(product);}}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;

                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedProduct(product);
                  }
                }}
              >
                <div className="product-image-wrap">
                  <DeferredProductImage
                    src={product.image}
                    alt={product.name}
                    eager={index < 5}
                  />

                  {(product.label ||
                    product.categoryRef?.name ||
                    product.category) && (
                    <span className="product-label">
                      {product.label ||
                        product.categoryRef?.name ||
                        product.category}
                    </span>
                  )}

                  <button
                    type="button"
                    className={`favorite-button ${favorites.includes(product.id) ? "favorited" : ""}`}
                    aria-label={
                      favorites.includes(product.id)
                        ? t.removeFavorite
                        : t.addFavorite
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      void toggleFavorite(product.id);
                    }}
                    disabled={favoriteBusyId === product.id}
                  >
                    {favorites.includes(product.id) ? "♥" : "♡"}
                  </button>

                  <button
                    className="quick-add"
                    onClick={() => addToCart(product.id)}
                  >
                    {addedProduct === product.id ? t.added : t.add}
                  </button>
                </div>

                <div className="product-pricing product-pricing-under-image">
                  <strong>
                    {new Intl.NumberFormat("tr-TR", {
                      style: "currency",
                      currency: "TRY",
                      maximumFractionDigits: 0,
                    }).format(product.price)}
                  </strong>
                  {product.oldPrice && (
                    <del>
                      {new Intl.NumberFormat("tr-TR", {
                        style: "currency",
                        currency: "TRY",
                        maximumFractionDigits: 0,
                      }).format(product.oldPrice)}
                    </del>
                  )}
                </div>

                <div className="product-info">
                  <div>
                    <p className="product-category">
                      {categoryOptions.find(
                        (category) => category.id === product.category,
                      )?.label ?? product.category}
                    </p>
                    <h3>{product.name}</h3>
                    <p className="product-detail">{product.detail}</p>

                    <button
                      type="button"
                      className="product-open-button"
                      onClick={(event) => {
                        event.stopPropagation();
                        trackEvent("quick_preview",product.id,product.name,{});
                        setPreviewProduct(product);
                      }}
                    >
                      {language === "tr"
                        ? "Hızlı önizleme"
                        : language === "de"
                          ? "Schnell ansehen"
                          : "Quick preview"}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {!productsLoading && !productsError && productsHasMore && (
            <div className="all-products load-more-products" aria-live="polite">
              {productsPageError && <p role="alert">{productsPageError}</p>}
              <button
                type="button"
                className="primary-button load-more-products-button"
                onClick={() => void loadMoreProducts()}
                disabled={productsLoadingMore}
              >
                {productsLoadingMore
                  ? (language === "tr" ? "Ürünler yükleniyor…" : language === "de" ? "Produkte werden geladen…" : "Loading products…")
                  : (language === "tr" ? "Daha fazla ürün yükle" : language === "de" ? "Weitere Produkte laden" : "Load more products")}
                {!productsLoadingMore && <span aria-hidden="true"> ↓</span>}
              </button>
            </div>
          )}

          {!productsLoading &&
            !productsError &&
            visibleProducts.length === 0 && (
              <div className="empty-state">
                <span>{t.noResults}</span>
                <h3>{t.nothingFound}</h3>
                <p>{t.tryAgain}</p>
                <button
                  className="primary-button"
                  onClick={() => {
                    setSearch("");
                    setActiveCategory("all");
                  }}
                >
                  {t.reset}
                </button>
              </div>
            )}

        </section>

        {(manifesto.eyebrow ||
          manifesto.title1 ||
          manifesto.title2 ||
          manifesto.description ||
          manifesto.buttonText ||
          t.mindset) && (
          <section className="manifesto" id="about">
            <span className="section-index">
              {manifesto.eyebrow || t.mindset}
            </span>
            <h2>
              {manifesto.title1 || t.manifesto1}
              <br />
              <span>{manifesto.title2 || t.manifesto2}</span>
            </h2>
            <p>{manifesto.description || t.manifestoText}</p>
            <a href="#products" className="primary-button">
              {manifesto.buttonText || t.findEssentials} <span>↗</span>
            </a>
          </section>
        )}
      </main>

      <footer className="site-footer">
        <a className="brand footer-brand" href="#">
          <img
            className="brand-logo-image footer-logo-image"
            src={logo}
            alt="pep-vit"
          />
        </a>
        <p>{storefront?.footer?.[language] || t.footer}</p>
        <span>© 2026 pep-vit · SCIENCE / PERFORMANCE / HEALTH</span>
        <button type="button" className="analytics-preferences" onClick={() => { try { localStorage.removeItem("pep-vit-analytics-consent"); sessionStorage.removeItem("pep-vit-analytics-session"); } catch {} analyticsSessionRef.current=null; setAnalyticsConsent(null); }}>Gizlilik tercihleri</button>
      </footer>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        <a className="mobile-nav-active" href="#">
          <span className="mobile-nav-icon" aria-hidden="true">⌂</span>
          <span>{t.home}</span>
        </a>
        <a href="#categories">
          <span className="mobile-nav-icon" aria-hidden="true">⌗</span>
          <span>{t.explore}</span>
        </a>
        <button type="button" onClick={() => setCartOpen(true)} aria-label={`${t.cart} (${cartCount})`}>
          <span className="mobile-nav-icon" aria-hidden="true">↗</span>
          <span>{t.cart} ({cartCount})</span>
        </button>
      </nav>

      {accountOpen && isLoggedIn && (
        <AccountPage
          apiBase={API_BASE}
          language={language}
          onClose={() => setAccountOpen(false)}
          onAdmin={() => {
            setAccountOpen(false);
            window.location.href = "/admin";
          }}
          onLogout={() => {
            setIsLoggedIn(false);
            setAccountOpen(false);
          }}
        />
      )}

      {activeModalPopup && !selectedProduct && !cartOpen && !accountOpen && !loginOpen && (
        <div className="campaign-popup-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) advanceModalPopup(); }}>
          <section className={`campaign-popup-dialog ${activeModalPopup.type === "image" ? "is-image-only" : ""} ${!activeModalPopup.imageUrl ? "has-no-image" : ""}`} role="dialog" aria-modal="true" aria-label={activeModalPopup.title || "Mağaza duyurusu"}>
            <button type="button" className="campaign-popup-close" aria-label="Kapat" onClick={advanceModalPopup}>×</button>
            {activeModalPopup.imageUrl && <img className="campaign-popup-image" src={activeModalPopup.imageUrl} alt={activeModalPopup.title || "Mağaza duyurusu"}/>}
            {activeModalPopup.type === "mixed" && <div className="campaign-popup-content"><p className="campaign-popup-kicker">PEP-VIT / DUYURU</p>{activeModalPopup.title && <h2>{activeModalPopup.title}</h2>}{activeModalPopup.body && <p>{activeModalPopup.body}</p>}{activeModalPopup.buttonText && activeModalPopup.buttonProductId && products.some(product => product.id === activeModalPopup.buttonProductId) && <button type="button" className="campaign-popup-action" onClick={() => { const target = products.find(product => product.id === activeModalPopup.buttonProductId); if (target) { trackEvent("product_view", target.id, target.name, { fromCampaignPopup: true }); advanceModalPopup(); setSelectedProduct(target); } }}>{activeModalPopup.buttonText}<span>↗</span></button>}{activeModalPopup.buttonText && !activeModalPopup.buttonProductId && popupHref(activeModalPopup.buttonUrl) && <a className="campaign-popup-action" href={popupHref(activeModalPopup.buttonUrl)} onClick={advanceModalPopup}>{activeModalPopup.buttonText}<span>↗</span></a>}</div>}
            <div className="campaign-popup-footer"><span>{modalPopupIndex + 1} / {modalPopups.length}</span><button type="button" onClick={advanceModalPopup}>{modalPopupIndex + 1 < modalPopups.length ? (language === "tr" ? "SONRAKİ" : language === "de" ? "WEITER" : "NEXT") : (language === "tr" ? "KAPAT" : language === "de" ? "SCHLIESSEN" : "CLOSE")} ↗</button></div>
          </section>
        </div>
      )}

      {loginOpen && (
        <LoginModal
          language={language}
          showGuestContinue={Boolean(pendingCartAdd)}
          onContinueAsGuest={continueAsGuest}
          onClose={() => { setLoginOpen(false); setPendingCartAdd(null); }}
          onLoginSuccess={() => {
            const pending = pendingCartAdd;
            setPendingCartAdd(null);
            setIsLoggedIn(true);
            if (selectedProduct?.id) {
              fetch(`${API_BASE}/api/products/${selectedProduct.id}`, { credentials: "include" })
                .then(response => response.ok ? response.json() : null)
                .then(payload => { const raw = payload?.data?.product; if (raw) { const refreshed = mapApiProduct(raw); setSelectedProduct(refreshed); setProducts(old => old.map(item => item.id === refreshed.id ? refreshed : item)); } })
                .catch(() => {});
            }
            void mergeGuestCartToAccount(pending ? [pending] : []);
            if (pendingWhatsApp) {
              setWhatsappOpen(true);
              setPendingWhatsApp(false);
            }
            fetch(`${API_BASE}/api/account/me`, { credentials: "include" })
              .then((response) => (response.ok ? response.json() : null))
              .then((payload) => {
                const user =
                  payload?.data?.user ?? payload?.user ?? payload?.data;
                const first = String(
                  user?.firstName || user?.name || "",
                ).trim();
                const last = String(user?.lastName || "").trim();
                const email = String(user?.email || "").trim();
                const initials =
                  `${first.charAt(0)}${last.charAt(0)}` || email.slice(0, 2);
                if (initials.trim())
                  setAccountInitials(initials.toLocaleUpperCase("tr-TR"));
              })
              .catch(() => setAccountInitials("👤"));
          }}
        />
      )}

      {cartNotice && !cartOpen && (
        <div className="cart-add-banner" role="status" aria-live="polite">
          <span className="cart-add-banner-icon">✓</span>
          <div className="cart-add-banner-copy">
            <strong>
              {language === "tr"
                ? "Sepetine eklendi"
                : language === "de"
                  ? "Zum Warenkorb hinzugefügt"
                  : "Added to your cart"}
            </strong>
            <span>
              {cartNotice.name} · {cartNotice.quantity}{" "}
              {language === "tr"
                ? "adet"
                : language === "de"
                  ? "Stück"
                  : "item(s)"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setCartOpen(true);
              setCartNotice(null);
            }}
          >
            {language === "tr"
              ? "Sepete git"
              : language === "de"
                ? "Zum Warenkorb"
                : "View cart"}{" "}
            ↗
          </button>
          <button
            type="button"
            className="cart-add-banner-close"
            aria-label="Close"
            onClick={() => setCartNotice(null)}
          >
            ×
          </button>
        </div>
      )}

      {previewProduct && (
        <div
          className="product-preview-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setPreviewProduct(null);
            }
          }}
        >
          <section
            className="product-preview"
            role="dialog"
            aria-modal="true"
            aria-label={previewProduct.name}
          >
            <button
              type="button"
              className="product-preview-close"
              aria-label="Close"
              onClick={() => setPreviewProduct(null)}
            >
              ×
            </button>

            <div className="product-preview-media">
              {previewProduct.image ? (
                <img
                  className="product-preview-image"
                  src={previewProduct.image}
                  alt={previewProduct.name}
                />
              ) : (
                <div className="product-preview-image-fallback" aria-label={previewProduct.name}>
                  <span>PEP-VIT<span>.</span></span>
                  <strong>{previewProduct.name}</strong>
                  <small>{language === "tr" ? "Görsel mevcut değil" : language === "de" ? "Kein Bild verfügbar" : "No image available"}</small>
                </div>
              )}
              {previewProduct.label && <span className="product-preview-label">{previewProduct.label}</span>}
            </div>

            <div className="product-preview-content">
              <span className="product-preview-eyebrow">
                PEP-VIT <i /> {language === "tr" ? "ÜRÜN ÖNİZLEMESİ" : language === "de" ? "PRODUKT-VORSCHAU" : "PRODUCT PREVIEW"}
              </span>
              <p className="product-preview-category">{previewProduct.category}</p>
              <h2>{previewProduct.name}</h2>

              <strong className="product-preview-price">
                {new Intl.NumberFormat(language === "tr" ? "tr-TR" : language === "de" ? "de-DE" : "en-GB", {
                  style: "currency",
                  currency: "TRY",
                  maximumFractionDigits: 0,
                }).format(previewProduct.price)}
              </strong>

              <div className="product-preview-description">
                <span>{language === "tr" ? "ÜRÜN HAKKINDA" : language === "de" ? "ÜBER DAS PRODUKT" : "ABOUT THIS PRODUCT"}</span>
                <p>{previewProduct.description || previewProduct.detail || (language === "tr" ? "Bu ürün için henüz açıklama eklenmemiş." : language === "de" ? "Für dieses Produkt wurde noch keine Beschreibung hinzugefügt." : "No description has been added yet.")}</p>
              </div>

              <div className="product-preview-actions">
                <button
                  type="button"
                  className="product-preview-add"
                  onClick={() => {
                    addToCart(previewProduct.id);
                    setPreviewProduct(null);
                  }}
                >
                  {language === "tr" ? "SEPETE EKLE" : language === "de" ? "IN DEN WARENKORB" : "ADD TO BAG"}<span>＋</span>
                </button>
                <button
                  type="button"
                  className="product-preview-details"
                  onClick={() => {
                    trackEvent("product_view",previewProduct.id,previewProduct.name,{fromPreview:true});
                    setPreviewProduct(null);
                    setSelectedProduct(previewProduct);
                  }}
                >
                  {language === "tr"
                    ? "Tüm ürün detayları"
                    : language === "de"
                      ? "Alle Produktdetails"
                      : "View full details"}
                  <span>↗</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {analyticsConsent===null&&!window.location.pathname.startsWith("/admin")&&<section className="analytics-consent" aria-label="Analitik izni"><div><strong>Siteyi geliştirmemize yardımcı olur musun?</strong><p>İzin verirsen hangi sayfalara ve ürünlere bakıldığını anonim olarak ölçeriz. IP adresi, e-posta veya hesap bilgisi kaydetmeyiz.</p></div><div className="analytics-consent-actions"><button type="button" onClick={()=>chooseAnalyticsConsent("denied")}>Şimdi değil</button><button type="button" className="accept" onClick={()=>chooseAnalyticsConsent("granted")}>Kabul et</button></div></section>}

      {selectedProduct && (
        <ProductDetail
          key={selectedProduct.id}
          product={selectedProduct}
          language={language}
          contactPhone={storefront?.communication?.whatsappPhone || ""}
          contactUsername={storefront?.communication?.whatsappUsername || ""}
          contactDirectLink={storefront?.communication?.whatsappDirectLink || ""}
          isLoggedIn={isLoggedIn}
          onRequestLogin={() => setLoginOpen(true)}
          onTrack={trackEvent}
          isFavorite={favorites.includes(selectedProduct.id)}
          favoriteLoading={favoriteBusyId === selectedProduct.id}
          onToggleFavorite={(id) => { void toggleFavorite(id); }}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={addToCart}
          cartCount={cartCount}
          onOpenCart={() => { setSelectedProduct(null); setCartOpen(true); }}
          onBuyNow={async (id, quantity, variants) => {
            const added = await addToCart(id, quantity, variants);
            if (added) setCartOpen(true);
          }}
        />
      )}

      {cartOpen && (
        <CartPage
          products={products}
          items={visibleCartLines}
          isLoggedIn={isLoggedIn}
          cartNumber={cartNumber}
          apiBase={API_BASE}
          selectedAddressId={cartShippingAddressId}
          language={language}
          onClose={() => setCartOpen(false)}
          onUpdateQuantity={updateVisibleCartQuantity}
          onRemove={removeVisibleCartItem}
          onManageAddresses={() => {
            setCartOpen(false);
            setAccountOpen(true);
          }}
          onCheckout={(address) => {
            setCheckoutAddress(address);
            if (!cartNumber) {
              const guestReference = `GUEST-${Date.now().toString(36).toUpperCase()}`;
              setCartNumber(guestReference);
            }
            setCartOpen(false);
            setCheckoutHelpOpen(true);
          }}
        />
      )}

      {checkoutHelpOpen && (
        <div
          className="pv-wa-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setCheckoutHelpOpen(false);
          }}
        >
          <section
            className="pv-checkout-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Sepet numarası ve WhatsApp ile iletişim"
          >
            <button
              type="button"
              className="pv-wa-close"
              onClick={() => setCheckoutHelpOpen(false)}
            >
              ×
            </button>
            <p className="pv-wa-kicker">PEP-VIT / SEPETİN HAZIR</p>
            <h2>Siparişine devam etmek için bizimle iletişime geç.</h2>
            <p>
              WhatsApp üzerinden bize yaz ve aşağıdaki sepet numaranı mesajında
              mutlaka belirt. Böylece sepetindeki ürünleri hemen bulabiliriz.
              {checkoutAddress ? " Teslimat adresini de seçtin; bilgilerini mesajına ekledik." : " Henüz adres paylaşmadın; adresini WhatsApp üzerinden iletebilirsin."}
            </p>
            {checkoutAddress && (
              <div className="pv-cart-number-card pv-checkout-address-card">
                <span>TESLİMAT ADRESİ · {checkoutAddress.label.toLocaleUpperCase("tr-TR")}</span>
                <strong>{checkoutAddress.recipientName}</strong>
                <p>{checkoutAddress.addressLine1}{checkoutAddress.addressLine2 ? `, ${checkoutAddress.addressLine2}` : ""}</p>
                <p>{[checkoutAddress.district, checkoutAddress.city, checkoutAddress.postalCode, checkoutAddress.country].filter(Boolean).join(" · ")}</p>
                <p>{checkoutAddress.phone}</p>
              </div>
            )}
            <div className="pv-cart-number-card">
              <span>SEPET NUMARAN</span>
              <strong>{cartNumber || "Sepet numarası yükleniyor…"}</strong>
              {cartNumber && (
                <button
                  type="button"
                  className={copiedAction === "cart-number" ? "is-copied" : ""}
                  onClick={() => void copyWithFeedback(cartNumber, "cart-number")}
                >
                  {copiedAction === "cart-number" ? "✓ KOPYALANDI" : "NUMARAYI KOPYALA"}
                </button>
              )}
            </div>
            {(storefront?.communication?.whatsappPhone || storefront?.communication?.whatsappUsername || storefront?.communication?.whatsappDirectLink) &&
              (() => {
                const phone = (storefront?.communication?.whatsappPhone || "").replace(/\D/g, "");
                const username = (storefront?.communication?.whatsappUsername || "").replace(/^@/, "");
                const addressMessage = checkoutAddress
                  ? `\nTeslimat adresi (${checkoutAddress.label}): ${checkoutAddress.recipientName}, ${checkoutAddress.phone}, ${checkoutAddress.addressLine1}${checkoutAddress.addressLine2 ? `, ${checkoutAddress.addressLine2}` : ""}, ${[checkoutAddress.district, checkoutAddress.city, checkoutAddress.postalCode, checkoutAddress.country].filter(Boolean).join(", ")}${checkoutAddress.deliveryNote ? `\nTeslimat notu: ${checkoutAddress.deliveryNote}` : ""}.`
                  : "";
                const orderLines = visibleCartLines.map((line) => {
                  const product = products.find((item) => item.id === line.productId);
                  return product ? `\n- ${product.name} x${line.quantity} (${(line.unitPrice * line.quantity).toLocaleString("tr-TR")} TL)` : "";
                }).join("");
                const message = `Merhaba, siparişime devam etmek istiyorum. Sepet numaram: ${cartNumber}.\nSepetim:${orderLines}${addressMessage}`;
                const chatUrl = storefront?.communication?.whatsappDirectLink || (phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : "");
                return (
                  <>
                    {chatUrl && <a className="pv-wa-link" href={chatUrl} target="_blank" rel="noreferrer">WHATSAPP'TAN İLETİŞİME GEÇ ↗</a>}
                    {username && !chatUrl && <div className="pv-checkout-reminder">WhatsApp kullanıcı adı: <strong>@{username}</strong> — WhatsApp içinde bu adı aratıp sepet numaranı gönder. <button type="button" className={copiedAction === "checkout-username" ? "is-copied" : ""} onClick={() => void copyWithFeedback(`@${username}`, "checkout-username")}>{copiedAction === "checkout-username" ? "✓ KOPYALANDI" : "KULLANICI ADINI KOPYALA"}</button></div>}
                  </>
                );
              })()}
            <p className="pv-checkout-reminder">
              Mesajında sepet numaranı paylaşmayı unutma.
            </p>
          </section>
        </div>
      )}

      {whatsappOpen && (
        <div
          className="pv-wa-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setWhatsappOpen(false);
          }}
        >
          <section
            className="pv-wa-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="WhatsApp iletişim"
          >
            <button
              type="button"
              className="pv-wa-close"
              onClick={() => setWhatsappOpen(false)}
            >
              ×
            </button>
            <p className="pv-wa-kicker">PEP-VIT / DIRECT CONTACT</p>
            <h2>WhatsApp'tan bize ulaş.</h2>
            <p>
              {storefront?.communication?.whatsappUsername && !storefront?.communication?.whatsappPhone && !storefront?.communication?.whatsappDirectLink
                ? "WhatsApp Business kullanıcı adımızı uygulama içinde arayarak bize ulaşabilirsin."
                : "QR kodunu taratabilir veya aşağıdaki bağlantıdan doğrudan sohbeti açabilirsin."}
            </p>
            {(storefront?.communication?.whatsappPhone || storefront?.communication?.whatsappUsername || storefront?.communication?.whatsappDirectLink) ? (
              (() => {
                const phone = (storefront?.communication?.whatsappPhone || "").replace(/\D/g, "");
                const username = (storefront?.communication?.whatsappUsername || "").replace(/^@/, "");
                const chatUrl = storefront?.communication?.whatsappDirectLink || (phone ? `https://wa.me/${phone}` : "");
                const qrUrl = chatUrl ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(chatUrl)}` : "";
                return (
                  <>
                    {qrUrl && <img className="pv-wa-qr" src={qrUrl} alt="WhatsApp sohbetini açan QR kodu" />}
                    {storefront?.communication?.whatsappPhone && <strong>{storefront.communication.whatsappPhone}</strong>}
                    {username && <><strong>@{username}</strong><button className={`pv-wa-link${copiedAction === "wa-username" ? " is-copied" : ""}`} type="button" onClick={() => void copyWithFeedback(`@${username}`, "wa-username")}>{copiedAction === "wa-username" ? "✓ KOPYALANDI" : "KULLANICI ADINI KOPYALA"}</button></>}
                    {chatUrl && <a className="pv-wa-link" href={chatUrl} target="_blank" rel="noreferrer">WHATSAPP'TA SOHBETİ AÇ ↗</a>}
                    {username && !chatUrl && <div className="pv-wa-noqr">WhatsApp içinde tam olarak @{username} kullanıcı adını aratabilirsin.</div>}
                  </>
                );
              })()
            ) : (
              <div className="pv-wa-noqr">
                WhatsApp iletişim bilgisi henüz ayarlanmamış.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
