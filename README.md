# Rythu Voice — రైతు వాయిస్

A Telugu-first voice action agent for farmers. Speak naturally to check seeded mandi prices, save crop sales, book transport, and log crop-health issues. The browser streams 16 kHz mono PCM to a Fastify WebSocket proxy; Gemini Live returns native 24 kHz audio and can call server-side actions that persist to SQLite.

## Run locally

Requirements: Node.js 24 and npm. `better-sqlite3` uses a native addon; if npm cannot fetch a matching prebuilt binary, Windows needs the Visual Studio C++ Build Tools and Node headers to compile it. The Dockerfile installs the Linux build tools automatically.

```powershell
npm.cmd install
Copy-Item server\.env.example server\.env
# Add GEMINI_API_KEY to server\.env for Gemini Live voice sessions.
npm.cmd run dev
```

Open the Vite URL printed in the terminal. The Vite server proxies `/api` and `/live` to Fastify on port 3001. Without a Gemini key, the dashboard and one-tap demo still work; the demo labels itself as simulated voice but really writes a sale record to SQLite. Database files are created under `data\rythu.sqlite`.

To seed the sample market prices without starting the server:

```powershell
npm.cmd run seed
```

Build and type-check:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd start
```

The backend reads `GEMINI_API_KEY` from `server\.env` (or from the hosting environment). It is never imported into frontend code or returned by an endpoint. Only the boolean `liveConfigured` is exposed by `/api/health`.

## Voice session and actions

- The backend uses `@google/genai` and the Gemini Live API model `gemini-3.8-live`, with audio-only responses, input/output transcription, native voice, automatic VAD, interruption handling, session resumption, context compression, and five function declarations.
- `public\audio-input-processor.js` captures and resamples microphone audio to mono PCM16 at 16 kHz. `public\audio-output-processor.js` queues 24 kHz PCM and plays it through an AudioWorklet. No `ScriptProcessorNode` or speech-to-text/text-to-speech relay is used.
- Gemini interruption events flush queued audio immediately; local speech detection also clears playback while server VAD cancels the current turn. Microphone capture enables the browser's noise suppression, echo cancellation, and automatic gain control.
- The server runs tool calls and writes `record_sale`, `book_lorry`, and `log_crop_issue` records into SQLite. `lookup_mandi_price` reads from the seeded price table. All prices are clearly marked as sample data, not live market quotes.
- `get_weather_forecast` fetches current model conditions and a five-day Open-Meteo forecast for approximate Anantapur. The lookup runs only when the farmer asks about weather. Weather data is not saved in SQLite; the assistant uses this returned data rather than inventing weather details.
- A reconnect preserves the latest resumable session handle. Google documents audio-only sessions up to 15 minutes without compression, WebSocket connections of roughly 10 minutes, and resumption handles valid for two hours after termination. The app enables context compression and displays reconnect status.
- Telugu, Hindi, and English are supported by the model (Google lists 99 Live API languages). UI language selection is Telugu by default, with Hindi and English options. The agent follows the farmer's spoken language and permits code-switching.

## Live weather and location privacy

Weather uses the visitor's location when the website opens. The browser requests location permission; after approval, the dashboard fetches current conditions and a five-day forecast from Open-Meteo and displays temperature, condition, humidity, wind, and rainfall. The page shows the location-to-weather steps as they happen. If permission is unavailable, the panel explains how to retry and the voice agent can still look up a town the farmer names. During a voice session, "weather here" uses the same temporary GPS coordinates; a named place overrides them and is resolved with Open-Meteo's geocoding API. The agent reports the matched place rather than silently substituting Anantapur. For Alluri Sitarama Raju district, Paderu is the representative forecast point and is named explicitly. Weather suggestions are general planning help, not crop-specific diagnoses or guaranteed forecasts; verify local conditions before acting.

The browser sends GPS coordinates to the backend after the visitor grants permission. The backend requests weather from Open-Meteo for the dashboard flow; coordinates are held only in page/session memory and are not saved to SQLite. Gemini receives the resolved place name and weather conditions for voice replies, not the raw coordinates.

This feature fetches weather context for Gemini; it does not train or fine-tune the Gemini model. Review Open-Meteo's current terms and service plan before commercial deployment.

## Economics shown in the UI

The dashboard labels its ROI as an illustrative model, not measured field data. Its example assumes 20 sales per month with ₹350 improved-price value per sale, two transport bookings saving ₹500 each, 130 voice minutes per month, and ₹83/USD. That gives ₹8,000 gross estimated benefit and about ₹248 estimated Gemini audio cost, or roughly ₹7,750 net benefit. Google's currently published Gemini 3.8 Live paid Standard rates are $0.005/min input audio and $0.018/min output audio (about $0.023/min combined). Actual usage varies with audio duration and generated output.

## Deployment

### Cloud Run (combined frontend and backend)

The Docker image serves the Vite build and Fastify API/WebSocket from one origin on port 8080.

1. Store the API key in Secret Manager, for example as `gemini-api-key`.
2. Build and deploy:

```powershell
gcloud run deploy rythu-voice `
  --source . `
  --region YOUR_REGION `
  --allow-unauthenticated `
  --port 8080 `
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest `
  --set-env-vars DATABASE_PATH=/app/data/rythu.sqlite
```

Cloud Run's container filesystem is ephemeral. This configuration is suitable for the prototype, but SQLite records are not durable across instance replacement. For production, mount storage with SQLite-compatible locking and run a single writer, or replace the repository in `server\src\database.ts` with a managed persistent database. Do not put a SQLite database on a storage system without reliable locking/WAL semantics.

### Vercel or Netlify frontend

Deploy the Vite app as a static site with `npm run build` and `dist` as the publish directory. Set `VITE_API_BASE_URL` to the HTTPS origin of a separately deployed Fastify backend before building (for example `https://api.example.com`). Set `CORS_ORIGIN` on the backend to the frontend origin. The backend must support long-lived WebSocket connections at `/live`; serverless functions that do not support WebSockets are not suitable for the live proxy. Configure the host's SPA fallback to `/index.html`.

## Google API details verified before implementation

Verified against the official Gemini Developer API docs on 2 December 2026:

- Model ID: stable `gemini-3.8-live`, described as the default for low-latency audio-to-audio agents.
- Audio: raw 16-bit little-endian PCM; 16 kHz input and 24 kHz output.
- Live API supports native multilingual audio, barge-in, transcription, and function calling. The current supported-language list includes Telugu (`te`), Hindi (`hi`), and English (`en`).
- Session management: audio-only limit 15 minutes without compression; connection lifetime about 10 minutes; resumption handle validity two hours. Context-window compression can extend session duration.
- Paid Standard audio pricing: $0.005/min input audio and $0.018/min output audio. Pricing can change; consult the linked model page before launch.
- The Gemini API docs recommend the `@google/genai` SDK. The server-to-server WebSocket proxy keeps the long-lived API key server-side.

Sources: [Live API overview](https://ai.google.dev/gemini-api/docs/live), [capabilities](https://ai.google.dev/gemini-api/docs/live-api/capabilities), [tools](https://ai.google.dev/gemini-api/docs/live-api/tools), [session management](https://ai.google.dev/gemini-api/docs/live-api/session-management), [Gemini 3.8 Live model and pricing](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-live).
