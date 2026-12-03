import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Globe2,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import { apiUrl } from "./api";
import { getCurrentLocation } from "./location";
import { Card, cn } from "./ui";

type WeatherDay = {
  date: string;
  weatherCode: number;
  temperatureMax: number;
  temperatureMin: number;
  precipitationProbabilityMax: number;
  rainSum: number;
};

type LocalWeather = {
  current: {
    time: string;
    temperature: number;
    feelsLike: number;
    humidity: number;
    weatherCode: number;
    windSpeed: number;
  };
  daily: WeatherDay[];
};

type WeatherState = "locating" | "fetching" | "ready" | "denied" | "error";

const weatherConditionKeys: Record<number, string> = {
  0: "weatherClear",
  1: "weatherMostlyClear",
  2: "weatherPartlyCloudy",
  3: "weatherOvercast",
  45: "weatherFog",
  48: "weatherFog",
  51: "weatherDrizzle",
  53: "weatherDrizzle",
  55: "weatherDrizzle",
  56: "weatherFreezingRain",
  57: "weatherFreezingRain",
  61: "weatherRain",
  63: "weatherRain",
  65: "weatherHeavyRain",
  66: "weatherFreezingRain",
  67: "weatherFreezingRain",
  71: "weatherSnow",
  73: "weatherSnow",
  75: "weatherSnow",
  77: "weatherSnow",
  80: "weatherShowers",
  81: "weatherShowers",
  82: "weatherHeavyRain",
  85: "weatherSnow",
  86: "weatherSnow",
  95: "weatherThunderstorm",
  96: "weatherThunderstorm",
  99: "weatherThunderstorm",
};

function conditionIcon(code: number, size = 21) {
  if (code === 0) return <Sun size={size} />;
  if (code === 1 || code === 2) return <CloudSun size={size} />;
  if (code === 45 || code === 48) return <CloudFog size={size} />;
  if (code >= 51 && code <= 57) return <CloudDrizzle size={size} />;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return <CloudSnow size={size} />;
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return <CloudRain size={size} />;
  if (code >= 95) return <CloudLightning size={size} />;
  return <Cloud size={size} />;
}

function getConditionLabel(code: number, t: (key: string) => string) {
  return t(weatherConditionKeys[code] ?? "weatherUnknown");
}

function formatForecastDate(date: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { weekday: "short" }).format(new Date(`${date}T12:00:00`));
}

function isLocalWeather(value: unknown): value is LocalWeather {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  const current = record.current;
  const daily = record.daily;
  if (!current || typeof current !== "object" || !Array.isArray(daily) || !daily.length) return false;
  const currentValues = current as Record<string, unknown>;
  if (!daily[0] || typeof daily[0] !== "object") return false;
  const today = daily[0] as Record<string, unknown>;
  return typeof currentValues.time === "string"
    && typeof currentValues.temperature === "number"
    && typeof currentValues.feelsLike === "number"
    && typeof currentValues.humidity === "number"
    && typeof currentValues.weatherCode === "number"
    && typeof currentValues.windSpeed === "number"
    && typeof today.rainSum === "number"
    && typeof today.precipitationProbabilityMax === "number";
}

export function WeatherPanel() {
  const { t, i18n } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<WeatherState>("locating");
  const [weather, setWeather] = useState<LocalWeather | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const busy = state === "locating" || state === "fetching";

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setState("locating");
    setErrorMessage(null);

    void getCurrentLocation(attempt > 0).then(async (coordinates) => {
      if (cancelled) return;
      if (!coordinates) {
        setState("denied");
        return;
      }

      setState("fetching");
      try {
        const response = await fetch(apiUrl("/api/weather"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(coordinates),
          signal: controller.signal,
        });
        const result = await response.json() as LocalWeather | { error?: string };
        if (!response.ok) {
          throw new Error("error" in result && result.error ? result.error : "Weather service returned an error.");
        }
        if (!cancelled) {
          if (!isLocalWeather(result)) throw new Error("Weather service returned incomplete conditions.");
          setWeather(result);
          setState("ready");
        }
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(error instanceof Error ? error.message : "");
        setState("error");
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [attempt]);

  const steps = [
    { title: t("weatherStepOpen"), icon: <Globe2 size={16} />, complete: true, active: false, failed: false },
    {
      title: t("weatherStepLocation"),
      icon: <MapPin size={16} />,
      complete: state !== "locating" && state !== "denied",
      active: state === "locating",
      failed: state === "denied",
    },
    {
      title: t("weatherStepFetch"),
      icon: <CloudSun size={16} />,
      complete: state === "ready",
      active: state === "fetching",
      failed: state === "error",
    },
    {
      title: t("weatherStepDisplay"),
      icon: <Sun size={16} />,
      complete: state === "ready",
      active: false,
      failed: false,
    },
  ];

  return (
    <Card className="weather-panel">
      <div className="weather-panel-heading">
        <div>
          <p className="eyebrow-label">{t("weatherFlowEyebrow")}</p>
          <h3 className="card-title">{t("weatherPanelTitle")}</h3>
          <p className="weather-panel-subtitle">{t("weatherPanelDescription")}</p>
        </div>
        <button
          className="weather-refresh"
          onClick={() => setAttempt((current) => current + 1)}
          disabled={busy}
          aria-label={t("weatherRetry")}
        >
          {busy ? <LoaderCircle className="animate-spin" size={15} /> : <RefreshCw size={15} />}
          <span>{busy ? t("weatherWorking") : t("weatherRetry")}</span>
        </button>
      </div>

      <div className="weather-flow" aria-label={t("weatherFlowEyebrow")}>
        {steps.map((step, index) => (
          <div className="weather-flow-item" key={step.title}>
            <div className={cn(
              "weather-flow-icon",
              step.complete && "weather-flow-icon-complete",
              step.active && "weather-flow-icon-active",
              step.failed && "weather-flow-icon-failed",
            )}>
              {step.complete ? <Check size={16} /> : step.active ? <LoaderCircle className="animate-spin" size={16} /> : step.icon}
            </div>
            <span className="weather-flow-title">{step.title}</span>
            {index < steps.length - 1 && <span className="weather-flow-arrow" aria-hidden="true">↓</span>}
          </div>
        ))}
      </div>

      {state === "ready" && weather && (
        <>
          <div className="weather-current" aria-live="polite">
            <div className="weather-current-main">
              <div className="weather-current-icon">{conditionIcon(weather.current.weatherCode, 27)}</div>
              <div>
                <p className="weather-location">{t("weatherNearYou")}</p>
                <p className="weather-temperature">{Math.round(weather.current.temperature)}°C</p>
                <p className="weather-condition">{getConditionLabel(weather.current.weatherCode, t)}</p>
              </div>
            </div>
            <WeatherMetric icon={<Thermometer size={16} />} label={t("weatherFeelsLike")} value={`${Math.round(weather.current.feelsLike)}°C`} />
            <WeatherMetric icon={<Droplets size={16} />} label={t("weatherHumidity")} value={`${Math.round(weather.current.humidity)}%`} />
            <WeatherMetric icon={<Wind size={16} />} label={t("weatherWind")} value={`${Math.round(weather.current.windSpeed)} km/h`} />
            <WeatherMetric
              icon={<CloudRain size={16} />}
              label={t("weatherRainToday")}
              value={`${weather.daily[0]?.rainSum ?? 0} mm`}
              detail={`${Math.round(weather.daily[0]?.precipitationProbabilityMax ?? 0)}% ${t("weatherRainChance")}`}
            />
            <p className="weather-updated">{t("weatherUpdated")} {new Intl.DateTimeFormat(i18n.language, { hour: "numeric", minute: "2-digit" }).format(new Date(weather.current.time))}</p>
          </div>
          <div className="weather-forecast">
            <p className="weather-forecast-heading">{t("weatherForecastHeading")}</p>
            <div className="weather-forecast-list">
              {weather.daily.slice(0, 5).map((day, index) => (
                <div className="weather-forecast-day" key={day.date}>
                  <span>{index === 0 ? t("todayLabel") : formatForecastDate(day.date, i18n.language)}</span>
                  {conditionIcon(day.weatherCode, 17)}
                  <strong>{Math.round(day.temperatureMax)}° <span>{Math.round(day.temperatureMin)}°</span></strong>
                  <small><Droplets size={11} /> {Math.round(day.precipitationProbabilityMax)}%</small>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {(state === "locating" || state === "fetching" || state === "denied" || state === "error") && (
        <div className={cn("weather-status-message", state === "denied" && "weather-status-warning", state === "error" && "weather-status-error")} role="status">
          {state === "locating" && t("weatherRequestingLocation")}
          {state === "fetching" && t("weatherFetching")}
          {state === "denied" && t("weatherLocationDenied")}
          {state === "error" && (errorMessage || t("weatherLoadError"))}
        </div>
      )}

      <div className="weather-panel-footer">
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">{t("weatherSource")}</a>
      </div>
    </Card>
  );
}

function WeatherMetric({
  icon,
  label,
  value,
  detail,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="weather-metric">
      <span className="weather-metric-icon">{icon}</span>
      <span className="weather-metric-label">{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}
