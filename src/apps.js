// The QNH apps shown in the cockpit. Add a new app here.
// `stats` maps keys of the app's admin_stats() result to overview tiles.

export const APPS = [
  {
    id: "downwind",
    name: "Downwind",
    tagline: "Fly, Log, Share",
    color: "#1673BD",
    logo: "/logos/downwind.svg", // app icon (public/logos)
    url: import.meta.env.VITE_DOWNWIND_SUPABASE_URL,
    anonKey: import.meta.env.VITE_DOWNWIND_SUPABASE_ANON_KEY,
    tabs: ["trend", "feedback", "errors", "beta", "verify", "reports", "mail"],
    // progress bar on "Heute" and the app page
    goal: { key: "pilots", target: 50, label: "Beta-Ziel", unit: "Piloten" },
    // tab "Store & Builds": App Store Connect (bundle ID) and Codemagic (part of the Codemagic app name)
    // `launched`: App Store downloads from that day on (card on the overview, needs ASC_VENDOR_NUMBER, docs/store-setup.md)
    store: { bundleId: "ch.umbricht.downwind", codemagic: "downwind", launched: "2027-01-01" },
    // card «Seit dem Start» on the overview: registered pilots without test accounts (Edge Function admin-pilots of the app)
    pilots: true,
    // tab «Nutzer» (group Übersicht): pilots with activity, from admin-pilots op users/user; shown once USERS_LIVE (src/users/logic.js)
    users: true,
    // tab "Verlauf": columns of admin_timeseries(); "line" = running total, "bar" = count per day/week
    trend: [
      { key: "pilots_total", kind: "line", label: "Piloten total" },
      { key: "pilots_new", kind: "bar", label: "Neue Piloten" },
      { key: "flights", kind: "bar", label: "Erfasste Flüge" },
      { key: "beta", kind: "bar", label: "Beta-Anmeldungen" },
      { key: "feedback", kind: "bar", label: "Feedback" },
      { key: "errors", kind: "bar", label: "Fehlermeldungen" },
    ],
    // tiles with `list` count rows of a loaded list instead of an admin_stats() key
    stats: [
      { key: "pilots", spark: ["pilots_total", "line"], label: "Piloten", sub: (s) => `+${s.pilots_7d ?? 0} in 7 Tagen` },
      { key: "active_7d", spark: ["active", "bar"], label: "Aktiv (7 Tage)", sub: (s) => `${s.flights_7d ?? 0} Flüge in 7 Tagen` },
      { key: "flights", spark: ["flights", "bar"], label: "Flüge total" },
      { key: "feedback_new", spark: ["feedback", "bar"], label: "Feedback neu", tab: "feedback", alert: (s) => s.feedback_new > 0 },
      { key: "errors_24h", spark: ["errors", "bar"], label: "Fehler (24 h)", sub: (s) => `${s.errors_7d ?? 0} in 7 Tagen`, tab: "errors", alert: (s) => s.errors_24h > 0 },
      { key: "beta_new", spark: ["beta", "bar"], label: "Beta neu", sub: (s) => `${s.beta_total ?? 0} Anmeldungen total`, tab: "beta", alert: (s) => s.beta_new > 0 },
      { list: "verify", count: (rows) => rows.filter((r) => r.status === "pending").length, label: "Verifizierungen offen", one: "Verifizierung offen", tab: "verify" },
      { list: "reports", count: (rows) => rows.filter((r) => r.status === "open").length, label: "Meldungen offen", one: "Meldung offen", tab: "reports" },
    ],
  },
  {
    id: "lebensfaden",
    name: "Lebensfaden",
    tagline: "Lebensgeschichten als Buch",
    color: "#C2362B",
    logo: "/logos/lebensfaden.svg",
    offline: true,
    offlineTitle: "In Entwicklung",
    note: "Ziel: Muttertag 2027. Zahlen folgen, sobald die Admin-Funktionen in QNH Core stehen. Aufgaben im Tab Roadmap.",
  },
  {
    // Shop of the website «Zeitreise Schweiz» (02_Apps/Zeitreise-Web), Christoph 24.12.2026
    id: "damalsheute",
    name: "damals heute",
    tagline: "Zeitreise Schweiz: alte Karten und Luftbilder als Druck",
    color: "#1673BD",
    logo: "/logos/damalsheute.svg",
    core: "shop", // its data lives in QNH Core (table shop_orders, src/shop), no Supabase project of its own
    coreTab: "Bestellungen",
    coreSub: "Koordinaten, Status, Druckdatei",
    coreCard: "Bestellungen der Website",
    tabs: [],
  },
  {
    // Social media for Swiss clubs (02_Apps/KMU-Social/app, updraft.setqnh.ch): unlock clubs that signed up, Christoph 29.12.2026
    id: "clupdraft",
    name: "CluPdraft",
    tagline: "Social Media für Vereine: neue Vereine freischalten",
    color: "#1F6F4A",
    logo: "/logos/clupdraft.svg",
    core: "clubs", // QNH Core, table kmu_tenants + Edge Function kmu (src/clubs)
    coreTab: "Vereine",
    coreSub: "Freischalten und sperren",
    coreCard: "Neue Vereine freischalten",
    tabs: [],
  },
  {
    // Space station building game in the browser (02_Apps/Dockside, chat 66), Christoph 1.1.2027: «als projekt ins cockpit
    // mit einem eigenen reiter». No database: the chat keeps docs/cockpit-status.json (docs/projekt-status.md), src/project.
    id: "dockside",
    name: "Dockside",
    tagline: "Weltraumstation bauen, im Browser",
    color: "#2B4C7E",
    logo: "/logos/dockside.svg",
    core: "dockside", // module from createProject in main.js (PROJECTS)
    project: true,
    coreTab: "Stand",
    coreSub: "Releases, Zeitplan, Gremium, offene Punkte",
    coreCard: "Stand des Spiels",
    tabs: [],
  },
];

// Taken out of the cockpit (Christoph 20.12.2026). Their roadmap rows stay in the database, they are only not shown.
export const RETIRED = ["secondseat"];

// QNH's own Supabase project ("QNH Core"): cockpit login gate, social media posts.
export const QNH = {
  id: "qnh",
  name: "QNH Core",
  url: import.meta.env.VITE_QNH_SUPABASE_URL,
  anonKey: import.meta.env.VITE_QNH_SUPABASE_ANON_KEY,
};

// Brands that only have a social media channel (no app data in the cockpit yet)
export const BRANDS = [
  { id: "leesidelab", name: "Leeside Lab", tagline: "Aviation weather & PPL theory in 3D", color: "#12243D", logo: "/logos/leesidelab.svg" },
  { id: "wolkenhof", name: "Flughafen Wolkenhof", tagline: "Kindersendung über Flugzeuge (YouTube, für Kinder)", color: "#E8A317", logo: "/logos/wolkenhof.svg" },
  { id: "airspaceunfolded", name: "Airspace Unfolded", tagline: "Flughäfen und Lufträume in 3D (YouTube)", color: "#0D1822", logo: "/logos/airspaceunfolded.svg" },
];

// A channel whose public name differs from its app or brand (the id stays, posts and tokens hang on it).
// leesidelab/youtube is the channel «Zeitkacheln» (Christoph 7.11.2026, shown everywhere since 12.11.2026).
export const CHANNELS = { "leesidelab/youtube": { name: "Zeitkacheln", logo: "/logos/zeitkacheln.svg" } };
export const channelOf = (appId, platform) => CHANNELS[`${appId}/${platform}`] ?? null;
export const channelName = (appId, platform) => CHANNELS[`${appId}/${platform}`]?.name ?? null;

export const appById = (id) => (id === QNH.id ? QNH : APPS.find((a) => a.id === id) ?? BRANDS.find((b) => b.id === id));
