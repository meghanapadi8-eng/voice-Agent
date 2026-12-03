import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  AudioLines,
  Check,
  ChevronDown,
  CircleHelp,
  Cloud,
  Leaf,
  Menu,
  Mic,
  MicOff,
  Radio,
  Sprout,
  Truck,
  Volume2,
  Wallet,
  Wheat,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import i18n from "./i18n";
import { apiUrl } from "./api";
import { useVoiceAgent } from "./useVoiceAgent";
import { WeatherPanel } from "./WeatherPanel";
import { useVoiceStore, type VoiceStatus } from "./store";
import { Button, Card, cn } from "./ui";

type Overview = {
  salesCount: number;
  salesTotal: number;
  pendingPayments: number;
  lorryBookings: number;
  cropIssues: number;
  latestSales: Array<{
    id: number;
    crop: string;
    quantityKg: number;
    totalAmount: number;
    paymentStatus: "paid" | "pending";
    createdAt: string;
  }>;
};

type Price = {
  id: number;
  crop: string;
  cropTe: string;
  market: string;
  pricePerQuintal: number;
  change: number;
};

const fallbackPrices: Price[] = [
  { id: 1, crop: "Turmeric", cropTe: "పసుపు", market: "Duggirala", pricePerQuintal: 12850, change: 3.2 },
  { id: 2, crop: "Chilli", cropTe: "మిరప", market: "Guntur", pricePerQuintal: 18400, change: 1.8 },
  { id: 3, crop: "Cotton", cropTe: "పత్తి", market: "Warangal", pricePerQuintal: 7120, change: -0.6 },
  { id: 4, crop: "Paddy", cropTe: "వరి", market: "Anantapur", pricePerQuintal: 2380, change: 0.9 },
];

const fallbackOverview: Overview = {
  salesCount: 6,
  salesTotal: 48200,
  pendingPayments: 3600,
  lorryBookings: 2,
  cropIssues: 1,
  latestSales: [
    { id: 1, crop: "Turmeric", quantityKg: 80, totalAmount: 9920, paymentStatus: "paid", createdAt: new Date().toISOString() },
    { id: 2, crop: "Paddy", quantityKg: 400, totalAmount: 9520, paymentStatus: "pending", createdAt: new Date().toISOString() },
    { id: 3, crop: "Chilli", quantityKg: 120, totalAmount: 22080, paymentStatus: "paid", createdAt: new Date().toISOString() },
  ],
};

const roiData = [
  { week: "W1", estimated: 1_400 },
  { week: "W2", estimated: 3_100 },
  { week: "W3", estimated: 4_900 },
  { week: "W4", estimated: 8_000 },
];

const actionLabels: Record<string, string> = {
  lookup_mandi_price: "marketAction",
  book_lorry: "lorryAction",
  record_sale: "saleAction",
  log_crop_issue: "cropAction",
};

function formatRupees(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function compactTime(value: string) {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function LanguageSwitcher() {
  const languages = [
    { value: "te", label: "తెలుగు" },
    { value: "hi", label: "हिन्दी" },
    { value: "en", label: "English" },
  ];
  return (
    <label className="relative flex items-center">
      <span className="sr-only">Choose interface language</span>
      <select
        className="h-10 appearance-none rounded-xl border border-[#e6e9e1] bg-white py-2 pl-3 pr-9 text-sm font-semibold text-ink outline-none focus:ring-2 focus:ring-leaf-500"
        value={i18n.language}
        onChange={(event) => void i18n.changeLanguage(event.target.value)}
      >
        {languages.map((language) => (
          <option key={language.value} value={language.value}>{language.label}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-muted" />
    </label>
  );
}

function MetricCard({
  icon,
  label,
  value,
  footnote,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  footnote: string;
  tone: "green" | "amber" | "blue";
}) {
  return (
    <Card className="metric-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted">{label}</p>
          <p className="mt-2 text-[1.65rem] font-semibold tracking-tight text-ink">{value}</p>
          <p className="mt-1 text-xs text-muted">{footnote}</p>
        </div>
        <span className={cn("metric-icon", `metric-icon-${tone}`)}>{icon}</span>
      </div>
    </Card>
  );
}

function VoiceStateBadge({ status }: { status: VoiceStatus }) {
  const { t } = useTranslation();
  const active = ["listening", "thinking", "speaking", "connecting", "reconnecting"].includes(status);
  const labels: Record<VoiceStatus, string> = {
    idle: t("readyWhen"),
    connecting: t("startingSession"),
    listening: t("listening"),
    thinking: t("understandRequest"),
    speaking: t("speakingStatus"),
    reconnecting: t("reconnecting"),
    demo: t("demoInProgress"),
    error: t("needsAttention"),
  };
  return (
    <div className={cn("inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold", active ? "bg-white/15 text-white" : "bg-white/80 text-leaf-900")}>
      <span className={cn("h-2 w-2 rounded-full", active ? "animate-pulse bg-lime-300" : "bg-leaf-500")} />
      {labels[status]}
    </div>
  );
}

function FlowStep({ number, title, active, complete }: { number: string; title: string; active: boolean; complete: boolean }) {
  return (
    <div className={cn("flow-step", active && "flow-step-active", complete && "flow-step-complete")}>
      <span className="flow-number">{complete ? <Check size={13} /> : number}</span>
      <span>{title}</span>
    </div>
  );
}

export default function App() {
  const { t } = useTranslation();
  const { start, stop, runDemo } = useVoiceAgent();
  const {
    status,
    transcript,
    response,
    latencyMs,
    actions,
    error,
    demoStage,
  } = useVoiceStore();
  const [overview, setOverview] = useState(fallbackOverview);
  const [prices, setPrices] = useState(fallbackPrices);
  const [liveConfigured, setLiveConfigured] = useState(false);
  const [serverAvailable, setServerAvailable] = useState(false);
  const [showEconomics, setShowEconomics] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const active = ["connecting", "listening", "thinking", "speaking", "reconnecting"].includes(status);
  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date()).toUpperCase();

  const refreshDashboard = useCallback(async () => {
    try {
      const [overviewResponse, pricesResponse, healthResponse] = await Promise.all([
        fetch(apiUrl("/api/overview")),
        fetch(apiUrl("/api/prices")),
        fetch(apiUrl("/api/health")),
      ]);
      if (!overviewResponse.ok || !pricesResponse.ok || !healthResponse.ok) {
        throw new Error("The farm service returned an error.");
      }
      const [overviewData, priceData, healthData] = await Promise.all([
        overviewResponse.json() as Promise<Overview>,
        pricesResponse.json() as Promise<Price[]>,
        healthResponse.json() as Promise<{ liveConfigured: boolean }>,
      ]);
      setOverview(overviewData);
      if (priceData.length) setPrices(priceData);
      setLiveConfigured(healthData.liveConfigured);
      setServerAvailable(true);
    } catch {
      setServerAvailable(false);
      setLiveConfigured(false);
    }
  }, []);

  useEffect(() => {
    void refreshDashboard();
  }, [refreshDashboard]);

  useEffect(() => {
    if (actions.length) void refreshDashboard();
  }, [actions.length, refreshDashboard]);

  const demo = status === "demo";
  const handleVoiceClick = () => {
    if (active) stop();
    else start();
  };

  return (
    <div className="app-shell">
      <aside className={cn("sidebar", mobileMenuOpen && "sidebar-open")}>
        <div className="brand-lockup">
          <div className="brand-mark"><Sprout size={24} strokeWidth={2.2} /></div>
          <div>
            <p className="brand-title">Rythu Voice</p>
            <p className="brand-subtitle">రైతు వాయిస్</p>
          </div>
          <button className="ml-auto rounded-lg p-2 text-white/60 md:hidden" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu"><X size={19} /></button>
        </div>

        <p className="nav-caption">{t("yourFarm")}</p>
        <nav className="sidebar-nav" aria-label="Main navigation">
          <a className="nav-link nav-link-active" href="#dashboard" onClick={() => setMobileMenuOpen(false)}><Activity size={17} />{t("overview")}</a>
          <a className="nav-link" href="#market" onClick={() => setMobileMenuOpen(false)}><Wheat size={17} />{t("market")}</a>
          <a className="nav-link" href="#ledger" onClick={() => setMobileMenuOpen(false)}><Wallet size={17} />{t("ledger")}<span className="nav-count">{overview.salesCount}</span></a>
          <a className="nav-link" href="#impact" onClick={() => setMobileMenuOpen(false)}><Leaf size={17} />{t("roi")}</a>
        </nav>

        <div className="sidebar-weather">
          <div className="flex items-center justify-between">
            <span className="weather-eyebrow">{t("yourArea")}</span>
            <Cloud size={18} className="text-[#cad9bc]" />
          </div>
          <p className="mt-3 text-lg font-semibold">{t("localWeather")}</p>
          <p className="mt-1 text-xs text-white/55">{t("locationApprox")}</p>
          <div className="weather-rule" />
          <p className="text-xs leading-5 text-white/65">{t("weatherSidebarNote")}</p>
          <a className="mt-1 block text-[9px] text-white/45 underline underline-offset-2" href="https://open-meteo.com/" target="_blank" rel="noreferrer">{t("weatherSource")}</a>
        </div>

        <div className="sidebar-footer">
          <span className="sidebar-avatar">RN</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">Rama Naidu</p>
            <p className="mt-0.5 truncate text-xs text-white/50">{t("weatherLocationViaGps")}</p>
          </div>
          <CircleHelp className="ml-auto shrink-0 text-white/45" size={17} />
        </div>
      </aside>

      <main className="main-content" id="dashboard">
        <header className="topbar">
          <button className="menu-toggle" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div>
            <p className="topbar-kicker">{dateLabel}</p>
            <h1 className="topbar-title">{t("overview")}</h1>
          </div>
          <div className="ml-auto flex items-center gap-2.5">
            <div className={cn("service-pill", liveConfigured ? "service-pill-live" : "service-pill-demo")}>
              <span className="service-dot" />
              <span className="hidden sm:inline">{liveConfigured ? t("liveReady") : t("example")}</span>
              <span className="sm:hidden">{liveConfigured ? "Live" : "Demo"}</span>
            </div>
            <LanguageSwitcher />
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <p className="eyebrow-label">{t("voiceEyebrow")}</p>
              <h2 className="welcome-title">{t("subtitle")}</h2>
            </div>
            <div className="hidden items-center gap-2 rounded-full border border-[#e6e9e1] bg-white px-3.5 py-2 text-xs font-medium text-muted md:flex">
              <span className={cn("h-2 w-2 rounded-full", serverAvailable ? "bg-leaf-500" : "bg-amber-400")} />
              {serverAvailable ? t("syncFarmData") : t("sampleFarmData")}
            </div>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Farm summary">
            <MetricCard icon={<Wallet size={18} />} label={t("recordedSales")} value={formatRupees(overview.salesTotal)} footnote={`${overview.salesCount} ${t("ledgerEntries")}`} tone="green" />
            <MetricCard icon={<Truck size={18} />} label={t("transport")} value={`${overview.lorryBookings} ${t("trips")}`} footnote={t("bookingsSaved")} tone="blue" />
            <MetricCard icon={<Activity size={18} />} label={t("paymentDue")} value={formatRupees(overview.pendingPayments)} footnote={t("paymentDue")} tone="amber" />
            <MetricCard icon={<Leaf size={18} />} label={t("cropHealth")} value={`${overview.cropIssues} ${t("issue")}`} footnote={t("cropNotes")} tone="green" />
          </section>

          <WeatherPanel />

          <section className="primary-grid">
            <Card className="voice-panel">
              <div className="voice-panel-top">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="live-wave-icon"><AudioLines size={17} /></span>
                    <span className="voice-section-label">RYTHU VOICE</span>
                    <span className="native-audio-tag"><Radio size={11} /> NATIVE AUDIO</span>
                  </div>
                  <h3 className="voice-headline">{t("voiceLineOne")}<br /><span>{t("voiceLineTwo")}</span></h3>
                  <p className="voice-description">{t("voiceDescription")}</p>
                </div>
                <div className="voice-metric">
                  <span className="voice-metric-label">{t("responseTime")}</span>
                  <span className="voice-metric-value">{latencyMs === null ? "—" : `${(latencyMs / 1000).toFixed(1)}s`}</span>
                  <span className="voice-metric-caption">{t("firstAudioResponse")}</span>
                </div>
              </div>

              <div className={cn("voice-interaction", active && "voice-interaction-active", demo && "voice-interaction-demo")}>
                <div className="voice-orb-wrap">
                  {active && <span className="voice-orb-ring voice-orb-ring-one" />}
                  {active && <span className="voice-orb-ring voice-orb-ring-two" />}
                  <button
                    className={cn("voice-orb", active && "voice-orb-active")}
                    onClick={handleVoiceClick}
                    disabled={demo}
                    aria-label={active ? t("stop") : t("connect")}
                  >
                    {active ? <MicOff size={26} /> : <Mic size={28} />}
                  </button>
                </div>
                <VoiceStateBadge status={status} />
                <p className="voice-hint">
                  {active ? status === "reconnecting" ? t("reconnecting") : status === "thinking" ? t("understandRequest") : t("listening") : t("tapMic")}
                </p>
              </div>

              <AnimatePresence mode="wait">
                {(transcript || response || demoStage > 0) && (
                  <motion.div
                    key="conversation"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="conversation-box"
                  >
                    {transcript && <p><span className="conversation-label">{t("youLabel")}</span>{transcript}</p>}
                    {response && <p><span className="conversation-label conversation-label-agent">{t("agentLabel")}</span>{response}</p>}
                    {demo && demoStage > 0 && (
                      <p className="demo-stage-line">
                        {demoStage === 1 && t("simulatingVoice")}
                        {demoStage === 2 && t("understandRequest")}
                        {demoStage === 3 && t("geminiReasoning")}
                        {demoStage === 4 && t("actionExecuting")}
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {error && (
                <div className="voice-error" role="alert">
                  <span>{error}</span>
                  <button onClick={() => useVoiceStore.getState().setError(null)} aria-label="Dismiss error"><X size={15} /></button>
                </div>
              )}

              <div className="voice-footer">
                <div className="voice-features">
                  <span><Volume2 size={14} /> {t("voiceFeatureNoise")}</span>
                  <span><AudioLines size={14} /> {t("voiceFeatureInterrupt")}</span>
                  <span><Check size={14} /> {t("voiceFeatureLanguages")}</span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="demo-button"
                  onClick={() => void runDemo()}
                  disabled={active || demo}
                >
                  <Activity size={14} /> {t("tryDemo")}
                </Button>
              </div>
            </Card>

            <Card className="action-panel">
              <div className="card-heading">
                <div>
                  <p className="eyebrow-label">{t("fromWordsToWork")}</p>
                  <h3 className="card-title">{t("fullLoop")}</h3>
                </div>
                <span className="card-heading-icon"><AudioLines size={17} /></span>
              </div>
              <div className="flow-list">
                {[
                  { title: t("voiceStep"), number: "01" },
                  { title: t("understandingStep"), number: "02" },
                  { title: t("reasoningStep"), number: "03" },
                  { title: t("actionStep"), number: "04" },
                ].map((step, index) => (
                  <FlowStep
                    key={step.number}
                    number={step.number}
                    title={step.title}
                    active={demoStage === index + 1}
                    complete={demoStage > index + 1 || (demoStage === 0 && actions.length > 0)}
                  />
                ))}
              </div>
              <div className="action-outcome">
                <div className="action-outcome-icon"><Check size={16} /></div>
                <div>
                  <p className="action-outcome-title">{actions[0] ? t(actionLabels[actions[0].name] ?? "actionStep") : t("realWork")}</p>
                  <p className="action-outcome-copy">{actions[0] ? compactTime(actions[0].occurredAt) : t("actionsSaved")}</p>
                </div>
              </div>
              <div className="capability-chips">
                <span><Wheat size={13} /> {t("capabilityPrice")}</span>
                <span><Truck size={13} /> {t("capabilityTransport")}</span>
                <span><Wallet size={13} /> {t("capabilityLedger")}</span>
                <span><Leaf size={13} /> {t("capabilityCrop")}</span>
                <span><Cloud size={13} /> {t("capabilityWeather")}</span>
              </div>
              {!liveConfigured && (
                <p className="setup-note">
                  <CircleHelp size={14} />
                  <span>{t("liveSetup")}<br />Demo turn is simulated; its SQLite action is real.</span>
                </p>
              )}
            </Card>
          </section>

          <section className="content-grid">
            <Card className="market-card" id="market">
              <div className="section-heading">
                <div>
                  <p className="eyebrow-label">{t("example").toUpperCase()} · {t("sampleDatabase")}</p>
                  <h3 className="card-title">{t("market")}</h3>
                </div>
                <button className="text-link" onClick={() => void refreshDashboard()}>{t("refresh")} <ArrowUpRight size={14} /></button>
              </div>
              <div className="market-table" role="table" aria-label="Sample mandi prices">
                <div className="market-row market-header" role="row">
                  <span>{t("crop")}</span><span>{t("marketName")}</span><span className="text-right">{t("priceUnit")}</span><span className="text-right">{t("todayChange")}</span>
                </div>
                {prices.slice(0, 4).map((price) => (
                  <div className="market-row" role="row" key={price.id}>
                    <span className="crop-name"><span className="crop-avatar">{price.cropTe.slice(0, 1)}</span><span><b>{price.cropTe}</b><small>{price.crop}</small></span></span>
                    <span className="market-place">{price.market}</span>
                    <span className="price-number">{formatRupees(price.pricePerQuintal)}</span>
                    <span className={cn("price-change", price.change >= 0 ? "price-up" : "price-down")}>
                      {price.change >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                      {Math.abs(price.change).toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
              <p className="sample-disclaimer">{t("sampleDisclaimer")}</p>
            </Card>

            <Card className="roi-card" id="impact">
              <div className="section-heading">
                <div>
                  <p className="eyebrow-label">{t("monthlyModel")}</p>
                  <h3 className="card-title">{t("roi")}</h3>
                </div>
                <button className="info-button" onClick={() => setShowEconomics((current) => !current)} aria-label="Show ROI assumptions"><CircleHelp size={17} /></button>
              </div>
              <div className="roi-highlight">
                <div>
                  <p className="roi-big">₹7,750</p>
                  <p className="roi-caption">{t("estimatedNet")}</p>
                </div>
                <span className="roi-multiplier">~32× ROI</span>
              </div>
              <div className="roi-chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={roiData} margin={{ top: 8, right: 3, bottom: 0, left: -21 }}>
                    <defs>
                      <linearGradient id="roiFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#73a95a" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#73a95a" stopOpacity={0.015} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#edf0e9" strokeDasharray="3 4" />
                    <XAxis dataKey="week" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#91998e" }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#91998e" }} tickFormatter={(value: number) => `₹${value / 1000}k`} />
                    <Tooltip formatter={(value) => [formatRupees(Number(value)), "Estimated benefit"]} contentStyle={{ borderRadius: 12, border: "1px solid #e8ece3", fontSize: 12 }} />
                    <Area type="monotone" dataKey="estimated" stroke="#43833a" strokeWidth={2.5} fill="url(#roiFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="roi-cost-row">
                <span>{t("aiVoiceCost")}</span>
                <b>~$0.023 / minute</b>
                <span>{t("costPerMonth")}</span>
              </div>
              <AnimatePresence>
                {showEconomics && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="economics-details">
                    Assumption: 20 sales × ₹350 improved-price value + 2 trips × ₹500 saved. AI usage assumes 130 voice minutes/month and ₹83/USD; model rates are Google paid-tier estimates, excluding local operations.
                  </motion.div>
                )}
              </AnimatePresence>
              <p className="economics-footnote">{t("projectionOnly")} · <a href="https://ai.google.dev/gemini-api/docs/models/gemini-3.8-live#pricing" target="_blank" rel="noreferrer">Google model pricing</a></p>
            </Card>
          </section>

          <section className="bottom-grid">
            <Card className="ledger-card" id="ledger">
              <div className="section-heading">
                <div>
                  <p className="eyebrow-label">{t("savedByVoice")}</p>
                  <h3 className="card-title">{t("recentSales")}</h3>
                </div>
                <span className="sample-data-pill">{t("example")}</span>
              </div>
              <div className="ledger-list">
                {overview.latestSales.slice(0, 4).map((sale) => (
                  <div className="ledger-row" key={sale.id}>
                    <div className="ledger-crop-icon"><Wheat size={16} /></div>
                    <div className="ledger-main">
                      <p className="ledger-crop">{sale.crop}</p>
                      <p className="ledger-meta">{sale.quantityKg} kg · {compactTime(sale.createdAt)}</p>
                    </div>
                    <div className="text-right">
                      <p className="ledger-amount">{formatRupees(sale.totalAmount)}</p>
                      <p className={cn("ledger-status", sale.paymentStatus === "paid" ? "status-paid" : "status-pending")}>
                        {sale.paymentStatus === "paid" ? t("paid") : t("paymentDue")}
                      </p>
                    </div>
                  </div>
                ))}
                {!overview.latestSales.length && <p className="empty-state">Your voice-saved sales will appear here.</p>}
              </div>
            </Card>

            <Card className="action-log-card">
              <div className="section-heading">
                <div>
                  <p className="eyebrow-label">{t("realActions")}</p>
                  <h3 className="card-title">{t("actionLog")}</h3>
                </div>
                <span className="action-count">{actions.length}</span>
              </div>
              <div className="action-log-list">
                {actions.slice(0, 3).map((action) => (
                  <div className="action-log-row" key={action.id}>
                    <span className="action-log-check"><Check size={13} /></span>
                    <div>
                      <p>{t(actionLabels[action.name] ?? action.name.replaceAll("_", " "))}</p>
                      <small>{compactTime(action.occurredAt)} · {t("savedInSqlite")}</small>
                    </div>
                  </div>
                ))}
                {!actions.length && (
                  <div className="action-log-empty">
                    <span className="empty-pulse"><Radio size={18} /></span>
                    <p>{t("noActions")}</p>
                    <small>{t("runDemoOrTalk")}</small>
                  </div>
                )}
              </div>
              <div className="data-storage-note"><Check size={13} /> {t("storedPersistently")}</div>
            </Card>
          </section>

          <footer className="page-footer">
            <span><Sprout size={14} /> Built for the hands that feed us.</span>
            <span>Telugu-first · Offline-ready · Voice-native</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
