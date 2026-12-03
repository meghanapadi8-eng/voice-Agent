export type WeatherCoordinates = {
  latitude: number;
  longitude: number;
};

export type WeatherRisk = "rain_coming" | "high_heat" | "strong_wind" | "high_uv";

export type FarmWeather = {
  location: string;
  timezone: string;
  current: {
    time: string;
    temperature: number;
    feelsLike: number;
    humidity: number;
    precipitation: number;
    weatherCode: number;
    windSpeed: number;
    windGusts: number;
  };
  daily: Array<{
    date: string;
    weatherCode: number;
    temperatureMax: number;
    temperatureMin: number;
    precipitationProbabilityMax: number;
    rainSum: number;
    windSpeedMax: number;
    uvIndexMax: number;
  }>;
  risks: WeatherRisk[];
};

type OpenMeteoResponse = {
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    wind_gusts_10m?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
    rain_sum?: number[];
    wind_speed_10m_max?: number[];
    uv_index_max?: number[];
  };
};

type GeocodingResult = {
  name?: string;
  latitude?: number;
  longitude?: number;
  country_code?: string;
  country?: string;
  admin1?: string;
  admin2?: string;
  feature_code?: string;
};

type GeocodingResponse = {
  results?: GeocodingResult[];
};

function normalizePlaceName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

async function findWeatherLocation(query: string): Promise<{ coordinates: WeatherCoordinates; label: string }> {
  const cleanedQuery = query
    .replace(/\b(?:district|dist\.?|jilla|zilla|mandal|taluk|taluka|tehsil)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const searchName = cleanedQuery.split(",")[0].trim();
  if (searchName.length < 2) {
    throw new Error("Please say the town, village, or mandal for the weather update.");
  }

  const params = new URLSearchParams({
    name: cleanedQuery.slice(0, 120),
    count: "10",
    language: "en",
    format: "json",
    countryCode: "IN",
  });
  const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, {
    signal: AbortSignal.timeout(8_000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`The location service returned HTTP ${response.status}.`);
  }

  const data = await response.json() as GeocodingResponse;
  const targetName = normalizePlaceName(searchName);
  const placeMatches = data.results?.filter((result) =>
    result.country_code?.toUpperCase() === "IN"
    && result.feature_code?.startsWith("PPL")
    && typeof result.name === "string"
    && typeof result.latitude === "number"
    && typeof result.longitude === "number"
  ) ?? [];
  const match = placeMatches.find((result) =>
    typeof result.name === "string" && normalizePlaceName(result.name) === targetName,
  )
    ?? placeMatches[0];
  if (!match || typeof match.latitude !== "number" || typeof match.longitude !== "number") {
    throw new Error(`I couldn't match "${query}" to a town in India. Ask for a nearby town or mandal; do not substitute another area.`);
  }

  const labelParts = [match.name, match.admin2, match.admin1, match.country]
    .filter((part): part is string => Boolean(part))
    .filter((part, index, parts) => parts.findIndex(
      (candidate) => normalizePlaceName(candidate) === normalizePlaceName(part),
    ) === index);
  return {
    coordinates: { latitude: match.latitude, longitude: match.longitude },
    label: labelParts.join(", "),
  };
}

export function isValidWeatherCoordinates(value: unknown): value is WeatherCoordinates {
  if (!value || typeof value !== "object") return false;
  const coordinates = value as Record<string, unknown>;
  return typeof coordinates.latitude === "number"
    && Number.isFinite(coordinates.latitude)
    && coordinates.latitude >= -90
    && coordinates.latitude <= 90
    && typeof coordinates.longitude === "number"
    && Number.isFinite(coordinates.longitude)
    && coordinates.longitude >= -180
    && coordinates.longitude <= 180;
}

function requiredNumber(value: number | undefined, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`The weather provider returned incomplete ${field} data.`);
  }
  return value;
}

export async function getFarmWeather(coordinates: WeatherCoordinates, location: string): Promise<FarmWeather> {
  const params = new URLSearchParams({
    latitude: String(coordinates.latitude),
    longitude: String(coordinates.longitude),
    current: [
      "temperature_2m",
      "relative_humidity_2m",
      "apparent_temperature",
      "precipitation",
      "weather_code",
      "wind_speed_10m",
      "wind_gusts_10m",
    ].join(","),
    daily: [
      "weather_code",
      "temperature_2m_max",
      "temperature_2m_min",
      "precipitation_probability_max",
      "rain_sum",
      "wind_speed_10m_max",
      "uv_index_max",
    ].join(","),
    forecast_days: "5",
    timezone: "auto",
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    signal: AbortSignal.timeout(10_000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`The weather provider returned HTTP ${response.status}.`);
  }

  const data = await response.json() as OpenMeteoResponse;
  const current = data.current;
  const daily = data.daily;
  if (!current || !daily?.time?.length || !data.timezone) {
    throw new Error("The weather provider returned incomplete forecast data.");
  }

  const days = daily.time.map((date, index) => ({
    date,
    weatherCode: requiredNumber(daily.weather_code?.[index], "daily condition"),
    temperatureMax: requiredNumber(daily.temperature_2m_max?.[index], "daily high"),
    temperatureMin: requiredNumber(daily.temperature_2m_min?.[index], "daily low"),
    precipitationProbabilityMax: requiredNumber(daily.precipitation_probability_max?.[index], "rain probability"),
    rainSum: requiredNumber(daily.rain_sum?.[index], "rainfall"),
    windSpeedMax: requiredNumber(daily.wind_speed_10m_max?.[index], "wind speed"),
    uvIndexMax: requiredNumber(daily.uv_index_max?.[index], "UV index"),
  }));
  const risks: WeatherRisk[] = [];
  const today = days[0];
  if (today.precipitationProbabilityMax >= 60 || today.rainSum >= 2) risks.push("rain_coming");
  if (today.temperatureMax >= 36) risks.push("high_heat");
  if (today.windSpeedMax >= 35) risks.push("strong_wind");
  if (today.uvIndexMax >= 9) risks.push("high_uv");

  return {
    location,
    timezone: data.timezone,
    current: {
      time: current.time ?? new Date().toISOString(),
      temperature: requiredNumber(current.temperature_2m, "current temperature"),
      feelsLike: requiredNumber(current.apparent_temperature, "feels-like temperature"),
      humidity: requiredNumber(current.relative_humidity_2m, "humidity"),
      precipitation: requiredNumber(current.precipitation, "current precipitation"),
      weatherCode: requiredNumber(current.weather_code, "current condition"),
      windSpeed: requiredNumber(current.wind_speed_10m, "current wind speed"),
      windGusts: requiredNumber(current.wind_gusts_10m, "wind gusts"),
    },
    daily: days,
    risks,
  };
}

export async function getFarmWeatherForLocation(
  fallbackCoordinates: WeatherCoordinates | undefined,
  requestedLocation?: string,
): Promise<FarmWeather> {
  let place: { coordinates: WeatherCoordinates; label: string };
  if (requestedLocation?.trim()) {
    place = await findWeatherLocation(requestedLocation.trim());
  } else if (fallbackCoordinates) {
    place = { coordinates: fallbackCoordinates, label: "your current GPS location" };
  } else {
    throw new Error("I don't have your current location. Ask which town or mandal the farmer means.");
  }
  return getFarmWeather(place.coordinates, place.label);
}