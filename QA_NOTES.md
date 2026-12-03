# Rythu Voice — QA and User Notes

## What the website is

Rythu Voice is a Telugu-first, voice-action prototype for farmers. It presents a small farm command center for mandi prices, transport, sales, pending payments, crop-health records, and an estimated cost/ROI view.

The dashboard is intentionally designed for quick field use:

- Large, readable cards
- Minimal typing
- Telugu as the default interface language
- Hindi and English language switching
- A one-tap voice control
- A persistent action log
- Clearly labeled sample and illustrative data

## Main areas

### Left navigation

- **ఈరోజు మీ పొలం / Today / आज का खेत:** returns to the overview.
- **మార్కెట్ ధరలు / Market prices / मंडी भाव:** moves to the sample mandi price section.
- **పంట లెడ్జర్ / Farm ledger / फ़सल बही:** moves to the sales ledger.
- **మీకు వచ్చే లాభం / ROI:** moves to the economic-impact section.

### Farm summary cards

The four cards show:

1. Recorded sales and the number of ledger entries.
2. Confirmed lorry trips.
3. Pending payment amount.
4. Crop-health issue count.

The server-backed values replace the initial fallback values when the API is running.

### Voice panel

The central control is the large microphone button. It is intended to start a live Gemini session:

- The page asks for microphone permission.
- Audio is captured as 16 kHz mono PCM16 through an AudioWorklet.
- A separate AudioWorklet queues Gemini's 24 kHz PCM output.
- Automatic server VAD supports natural turns and barge-in.
- Interruption events and local speech detection cut off playback.
- The response-time card measures the elapsed time until the first audio response.

Live voice cannot respond until `GEMINI_API_KEY` is set in `server/.env`. Without a key, the UI explicitly shows: `Gemini Live is not configured`.

### Full-loop panel

The full-loop panel explains the action flow:

1. **Voice** — the farmer speaks.
2. **Understanding** — Gemini and the Live API receive transcription.
3. **Gemini** — the model reasons and chooses a function.
4. **Action** — the backend executes and persists the requested operation.

The capability chips represent:

- Mandi lookup
- Lorry booking
- Farm-ledger sale
- Crop-health issue logging

### Mandi price table

This table is seed/sample database data. It is not presented as a live market feed. Every label explains that today's real mandi rate must be confirmed with the market.

### ROI and unit economics

The economics card is illustrative, not measured field evidence. It uses a ₹7,750 net-benefit estimate and an approximately 32× ROI.

The assumptions:

- 20 sales/month
- ₹350 improved-price value per sale
- 2 transport bookings/month
- ₹500 saved per booking
- 130 voice minutes/month
- ₹83/USD conversion
- Gemini published paid audio rates used for the cost estimate

Opening the small help button expands the assumptions. The Google model-pricing link opens the official Gemini pricing page.

### Recent sales

The recent-sales section shows persisted ledger entries. A sale stores:

- Crop
- Quantity
- Unit price
- Total amount
- Payment status
- Creation time

### Action log

The action log confirms actions completed by the backend. It shows:

- Action name
- Completion time
- Persistence confirmation

An empty action log means no action has been run since the database started.

### Voice weather

- On page load, allow browser location access. Confirm the UI progresses through location permission and weather fetch, then shows current temperature, condition, humidity, wind, rainfall, and a five-day forecast.
- Deny location access and confirm the panel shows a retry/help state; voice weather should still work when the farmer names a town.
- Ask the live agent for weather "here"; it should use current GPS coordinates. Ask for a named town or village; it should geocode and report that place instead.
- For Alluri Sitarama Raju district, the agent should say the representative forecast is for Paderu. Location/weather values are not saved in SQLite; Gemini receives conditions, not raw GPS coordinates. This feature adds weather context; it does not retrain Gemini.

## Demo behavior

The **Run the demo** button runs a deterministic, no-Gemini sample workflow:

1. Simulates a Telugu voice request.
2. Moves through understanding and reasoning stages.
3. Calls `/api/demo/run`.
4. Records an 80 kg turmeric sale at ₹9,500/quintal.
5. Saves ₹7,600 with paid status in SQLite.
6. Displays the elapsed simulated response latency.
7. Refreshes the farm summary and action log.

This is a real backend action. Its spoken turn is simulated, while the sale and dashboard update are real persistence behavior.

## Language behavior

The language selector supports:

- Telugu — default
- Hindi
- English

It changes interface text. Gemini Live's speech system instruction also asks it to follow the farmer's spoken Telugu, Hindi, English, or code-switched language naturally.

## QA results

Verified during the browser pass:

- Telugu, Hindi, and English switch without a page reload.
- Desktop and 390 px mobile layouts render.
- The mobile menu opens and exposes navigation.
- Market prices, refresh, and navigation links work.
- The ROI assumptions panel expands and collapses.
- The demo completes and updates the ledger.
- Repeated demo runs persist repeated sales.
- The live microphone button reports the missing API-key condition clearly.
- The backend `/api/health`, `/api/prices`, `/api/overview`, and `/api/demo/run` endpoints respond when Fastify is running.
- The `/api/weather` endpoint requests live data from Open-Meteo and rejects out-of-range or malformed coordinates.

### Live voice-agent test pass

Ran five isolated Gemini Live sessions using local 16 kHz mono synthesized speech streamed through the `/live` WebSocket. Every scenario produced an input transcript, invoked the expected read-only backend function, and returned native audio:

1. Asked for today's Anantapur weather and rain chance — `get_weather_forecast`.
2. Asked for Guntur chilli price per quintal — `lookup_mandi_price`.
3. Asked about forecast heat and strong wind — `get_weather_forecast`.
4. Asked for Anantapur paddy price per quintal — `lookup_mandi_price`.
5. Asked for tomorrow's Anantapur forecast and rain chance — `get_weather_forecast`.

The spoken “chili” test exposed a spelling mismatch with the seeded “Chilli” crop. Added common chili/chilies spellings as aliases and retested the live voice lookup; it returned the seeded Guntur price of ₹18,400/quintal. These scenarios were read-only and did not add sales, bookings, or crop records.

This pass validates the live audio-to-audio model and server tool flow, but it does not replace testing with a farmer's microphone in outdoor noise. The installed speech synthesizer only provided an en-US test voice, so the five scenarios did not validate live spoken Telugu/Hindi or barge-in.

Known environment/deployment conditions:

- Live audio requires a real `GEMINI_API_KEY`.
- Microphone access requires a secure context or `localhost`.
- The demo text is stored in Telugu even when the interface is switched to Hindi or English; it demonstrates a cross-language field scenario.
- Weather requires a working connection to the backend and Open-Meteo. On provider failure, the UI shows an error rather than substituting invented weather data.
- `better-sqlite3` native builds require matching Node headers/build tools; this environment falls back to Node's built-in SQLite implementation.
- Without persistent Cloud Run storage or a managed database, SQLite state can disappear with an ephemeral container.
