import "./env.js";
import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import type { RawData } from "ws";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createLiveSession, executeAgentAction, MODEL_ID } from "./agent.js";
import {
  getFarmWeather,
  isValidWeatherCoordinates,
  type WeatherCoordinates,
} from "./weather.js";
import {
  closeDatabase,
  getLatestSales,
  getOverview,
  getPrices,
  recordSale,
} from "./database.js";

const app = Fastify({ logger: true, bodyLimit: 64 * 1024 });
const apiKey = process.env.GEMINI_API_KEY;
const allowedOrigins = process.env.CORS_ORIGIN?.split(",").map((origin) => origin.trim()).filter(Boolean);

await app.register(cors, {
  origin: allowedOrigins?.length ? allowedOrigins : true,
});
await app.register(websocket, { options: { maxPayload: 64 * 1024 } });

app.get("/api/health", async () => ({
  ok: true,
  modelId: MODEL_ID,
  liveConfigured: Boolean(apiKey),
}));

app.get("/api/overview", async () => getOverview());
app.get("/api/prices", async () => getPrices());
app.get("/api/ledger", async () => getLatestSales(20));
app.post("/api/weather", async (request, reply) => {
  if (!isValidWeatherCoordinates(request.body)) {
    return reply.code(400).send({ error: "Valid latitude and longitude are required." });
  }
  try {
    return await getFarmWeather(request.body, "your current GPS location");
  } catch {
    app.log.warn("Weather provider request failed");
    return reply.code(502).send({ error: "Live weather is temporarily unavailable. Please try again." });
  }
});

app.post("/api/demo/run", async () => {
  const sale = recordSale({
    crop: "Turmeric",
    quantityKg: 80,
    pricePerQuintal: 9500,
    paymentStatus: "paid",
  });
  return {
    action: "record_sale",
    sale,
    transcript: "నేను 80 కిలోల పసుపు క్వింటాల్‌కు ₹9,500కి అమ్మాను. డబ్బులు వచ్చాయి.",
    reply: "మీ పసుపు అమ్మకాన్ని లెడ్జర్‌లో నమోదు చేశాను. ₹7,600 అందినట్లు గుర్తించాను.",
  };
});

app.get("/live", { websocket: true }, (socket) => {
  let liveSession: Awaited<ReturnType<typeof createLiveSession>> | undefined;
  let disposed = false;
  let starting = false;
  let handle: string | undefined;
  let weatherCoordinates: WeatherCoordinates | undefined;

  const send = (payload: unknown) => {
    if (socket.readyState === 1) socket.send(JSON.stringify(payload));
  };

  const startSession = async (resumptionHandle?: string) => {
    if (!apiKey) {
      send({ type: "error", message: "Gemini Live is not configured. Add GEMINI_API_KEY to server/.env." });
      return;
    }
    if (starting || disposed) return;
    starting = true;
    try {
      handle = resumptionHandle;
      const currentSession = await createLiveSession(apiKey, handle, {
        onopen: () => undefined,
        onmessage: (message) => {
          send({ type: "live", payload: message });
          const calls = message.toolCall?.functionCalls;
          if (calls?.length) {
            void (async () => {
              const functionResponses = [];
              for (const call of calls) {
                if (!call.id || !call.name) {
                  send({ type: "error", message: "Gemini returned a tool call without its required name or id." });
                  continue;
                }
                try {
                  const result = await executeAgentAction(call.name, call.args ?? {}, weatherCoordinates);
                  send({ type: "action", name: call.name, result, occurredAt: new Date().toISOString() });
                  functionResponses.push({ id: call.id, name: call.name, response: { result } });
                } catch (error) {
                  const messageText = error instanceof Error ? error.message : "The action failed.";
                  send({ type: "action_error", name: call.name, message: messageText });
                  functionResponses.push({ id: call.id, name: call.name, response: { error: messageText } });
                }
              }
              if (functionResponses.length && !disposed) currentSession.sendToolResponse({ functionResponses });
            })();
          }
          const update = message.sessionResumptionUpdate;
          if (update?.resumable && update.newHandle) {
            handle = update.newHandle;
            send({ type: "resumption", handle });
          }
          if (message.goAway) {
            send({ type: "reconnect", reason: "The Gemini connection is rotating." });
          }
        },
        onerror: (event) => send({ type: "error", message: event.message || "Gemini Live connection error." }),
        onclose: (event) => {
          if (!disposed) send({ type: "upstream_closed", reason: event.reason });
        },
      });
      liveSession = currentSession;
      if (!disposed) send({ type: "ready", modelId: MODEL_ID });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not connect to Gemini Live.";
      send({ type: "error", message });
    } finally {
      starting = false;
    }
  };

  socket.on("message", (raw: RawData) => {
    try {
      const message = JSON.parse(String(raw)) as Record<string, unknown>;
      if (message.type === "location" && isValidWeatherCoordinates(message)) {
        weatherCoordinates = {
          latitude: message.latitude,
          longitude: message.longitude,
        };
      } else if (message.type === "location_unavailable") {
        weatherCoordinates = undefined;
      } else if (message.type === "start") {
        void startSession(typeof message.handle === "string" ? message.handle : undefined);
      } else if (message.type === "audio" && typeof message.data === "string" && message.data.length <= 48_000) {
        liveSession?.sendRealtimeInput({
          audio: { data: message.data, mimeType: "audio/pcm;rate=16000" },
        });
      } else if (message.type === "text" && typeof message.text === "string" && message.text.length <= 2_000) {
        liveSession?.sendRealtimeInput({ text: message.text });
      } else if (message.type === "audio_end") {
        liveSession?.sendRealtimeInput({ audioStreamEnd: true });
      } else if (message.type === "stop") {
        disposed = true;
        liveSession?.close();
        socket.close(1000, "Session closed by farmer");
      }
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "Invalid live message.";
      send({ type: "error", message: messageText });
    }
  });

  socket.on("close", () => {
    disposed = true;
    liveSession?.close();
  });
  socket.on("error", (error: Error) => {
    app.log.warn({ err: error }, "Live WebSocket error");
    disposed = true;
    liveSession?.close();
  });
});

const staticDirectory = resolve(process.cwd(), "dist");
if (existsSync(staticDirectory)) {
  await app.register(fastifyStatic, {
    root: staticDirectory,
    prefix: "/",
    wildcard: false,
  });
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/") || request.url === "/live") {
      return reply.code(404).send({ error: "Not found" });
    }
    return reply.sendFile("index.html");
  });
}

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "0.0.0.0";
await app.listen({ port, host });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.close().finally(() => {
      closeDatabase();
      process.exit(0);
    });
  });
}
