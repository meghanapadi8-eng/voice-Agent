import assert from "node:assert/strict";
import { test } from "node:test";
import { getFarmWeatherForLocation } from "./weather.js";

const forecastResponse = {
  timezone: "Asia/Kolkata",
  current: {
    time: "2026-12-03T09:00",
    temperature_2m: 28,
    apparent_temperature: 30,
    relative_humidity_2m: 55,
    precipitation: 0,
    weather_code: 1,
    wind_speed_10m: 8,
    wind_gusts_10m: 12,
  },
  daily: {
    time: ["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"],
    weather_code: [1, 2, 2, 3, 1],
    temperature_2m_max: [31, 32, 30, 29, 31],
    temperature_2m_min: [20, 21, 20, 19, 20],
    precipitation_probability_max: [0, 10, 20, 30, 0],
    rain_sum: [0, 0, 0, 1, 0],
    wind_speed_10m_max: [12, 14, 16, 18, 12],
    uv_index_max: [6, 6, 5, 5, 6],
  },
};

test("uses the farmer's requested town coordinates and returns its resolved label", async (context) => {
  const originalFetch = globalThis.fetch;
  const requests: URL[] = [];
  context.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    requests.push(url);
    if (url.hostname === "geocoding-api.open-meteo.com") {
      return new Response(JSON.stringify({
        results: [
          {
            name: "Alluri Sitarama Raju International Airport",
            latitude: 17.9731,
            longitude: 83.50568,
            country_code: "IN",
            feature_code: "AIRP",
          },
          {
            name: "Pāderu",
            latitude: 18.07776,
            longitude: 82.66037,
            country_code: "IN",
            country: "India",
            admin1: "Andhra Pradesh",
            admin2: "Alluri Sitharama Raju",
            feature_code: "PPL",
          },
        ],
      }), { status: 200 });
    }
    return new Response(JSON.stringify(forecastResponse), { status: 200 });
  };

  const weather = await getFarmWeatherForLocation(
    { latitude: 14.6819, longitude: 77.6006 },
    "Paderu, Andhra Pradesh",
  );

  assert.equal(weather.location, "Pāderu, Alluri Sitharama Raju, Andhra Pradesh, India");
  assert.equal(requests.length, 2);
  assert.equal(requests[1].searchParams.get("latitude"), "18.07776");
  assert.equal(requests[1].searchParams.get("longitude"), "82.66037");
});

test("does not substitute an unrelated airport when a district has no town match", async (context) => {
  const originalFetch = globalThis.fetch;
  const requests: URL[] = [];
  context.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    requests.push(url);
    return new Response(JSON.stringify({
      results: [{
        name: "Alluri Sitarama Raju International Airport",
        latitude: 17.9731,
        longitude: 83.50568,
        country_code: "IN",
        feature_code: "AIRP",
      }],
    }), { status: 200 });
  };

  await assert.rejects(
    getFarmWeatherForLocation(
      { latitude: 14.6819, longitude: 77.6006 },
      "Alluri Sitarama Raju district",
    ),
    /Ask for a nearby town or mandal/,
  );
  assert.equal(requests.length, 1);
});

test("accepts a geocoder match when its place name is returned in English", async (context) => {
  const originalFetch = globalThis.fetch;
  context.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.hostname === "geocoding-api.open-meteo.com") {
      return new Response(JSON.stringify({
        results: [{
          name: "Pāderu",
          latitude: 18.07776,
          longitude: 82.66037,
          country_code: "IN",
          country: "India",
          admin1: "Andhra Pradesh",
          admin2: "Alluri Sitharama Raju",
          feature_code: "PPL",
        }],
      }), { status: 200 });
    }
    return new Response(JSON.stringify(forecastResponse), { status: 200 });
  };

  const weather = await getFarmWeatherForLocation(
    { latitude: 14.6819, longitude: 77.6006 },
    "పాడేరు",
  );

  assert.equal(weather.location, "Pāderu, Alluri Sitharama Raju, Andhra Pradesh, India");
});

test("uses the current GPS coordinates when no place was spoken", async (context) => {
  const originalFetch = globalThis.fetch;
  const requests: URL[] = [];
  context.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    requests.push(url);
    return new Response(JSON.stringify(forecastResponse), { status: 200 });
  };

  const weather = await getFarmWeatherForLocation({ latitude: 18.07776, longitude: 82.66037 });

  assert.equal(weather.location, "your current GPS location");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].searchParams.get("latitude"), "18.07776");
  assert.equal(requests[0].searchParams.get("longitude"), "82.66037");
});

test("requires a spoken place if GPS is unavailable", async () => {
  await assert.rejects(
    getFarmWeatherForLocation(undefined),
    /don't have your current location/,
  );
});
