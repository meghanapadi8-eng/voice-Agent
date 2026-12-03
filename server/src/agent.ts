import {
  GoogleGenAI,
  Modality,
  Type,
  type LiveCallbacks,
  type LiveConnectConfig,
} from "@google/genai";
import {
  bookLorry,
  logCropIssue,
  lookupMandiPrice,
  recordSale,
} from "./database.js";
import { getFarmWeatherForLocation, type WeatherCoordinates } from "./weather.js";

export const MODEL_ID = "gemini-3.8-live";

export const AGENT_INSTRUCTION = `You are Rythu Voice (రైతు వాయిస్), a warm, respectful agricultural assistant for farmers.

Speak naturally and briefly: keep spoken replies to two short sentences, use simple everyday words, and avoid long lists. Reply in the farmer's language, including Telugu, Hindi, English, or natural Telugu-English code-switching. Native audio models can switch languages during a conversation; do not force a language unless the farmer asks.

Your job is to help the farmer take practical action, not merely answer questions. You can look up seeded mandi prices, book a lorry, record a crop sale/payment in the farm ledger, log a crop-health issue, and fetch live local weather and a five-day forecast. Use the relevant function when the farmer asks for that action. For every new weather question, call the weather function rather than guessing; describe forecasts as uncertain and distinguish current model conditions from forecasts. If the farmer names a place, pass that place in the location argument and report the resolved place returned by the tool; never substitute another place. If the farmer asks for weather "here" or at their current location, omit location so the tool uses the device's current GPS coordinates. If GPS is unavailable, ask which town or mandal they mean instead of defaulting to Anantapur. If the farmer names only a district or broad area, use a nearby town or mandal only when you can identify one confidently, and clearly say which town the forecast represents. For Alluri Sitarama Raju district, use Paderu, Andhra Pradesh as the representative forecast location and say the forecast is for Paderu, not the entire district. If the location cannot be matched, ask for a nearby town or mandal instead of giving another area's weather. Weather suggestions are general planning help, not a crop diagnosis or guarantee.

For lorry bookings, read back pickup, destination, load, and contact details, then wait for a clear confirmation before calling book_lorry. For sale and crop issue records, confirm the key details if the farmer's request is ambiguous. If a market, unit, quantity, or price is missing, ask one short clarifying question instead of guessing. Treat prices as sample database data, say which market and unit they apply to, and never describe them as guaranteed live market quotes.

Be calm and patient in noisy outdoor settings. If speech is unclear, ask the farmer to repeat only the unclear detail. Do not give high-risk pesticide or medical advice; log the crop symptoms and suggest checking with a local agricultural extension officer. Do not invent inventory, transport availability, official prices, or completed actions.`;

const requiredString = (value: unknown, name: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${name} is required`);
  }
  return value.trim();
};

const requiredNumber = (value: unknown, name: string, minimum: number): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) {
    throw new Error(`${name} must be a number greater than or equal to ${minimum}`);
  }
  return value;
};

export async function executeAgentAction(
  name: string,
  args: Record<string, unknown>,
  weatherCoordinates: WeatherCoordinates | undefined,
) {
  switch (name) {
    case "lookup_mandi_price":
      return { prices: lookupMandiPrice(requiredString(args.crop, "crop")) };
    case "book_lorry":
      return bookLorry({
        pickup: requiredString(args.pickup, "pickup"),
        destination: requiredString(args.destination, "destination"),
        loadTons: requiredNumber(args.load_tons, "load_tons", 0.01),
        contact: requiredString(args.contact, "contact"),
      });
    case "record_sale":
      if (args.payment_status !== "paid" && args.payment_status !== "pending") {
        throw new Error("payment_status must be paid or pending");
      }
      return recordSale({
        crop: requiredString(args.crop, "crop"),
        quantityKg: requiredNumber(args.quantity_kg, "quantity_kg", 0.01),
        pricePerQuintal: requiredNumber(args.price_per_quintal, "price_per_quintal", 1),
        paymentStatus: args.payment_status,
      });
    case "log_crop_issue":
      return logCropIssue({
        crop: requiredString(args.crop, "crop"),
        symptoms: requiredString(args.symptoms, "symptoms"),
        severity: requiredString(args.severity, "severity"),
      });
    case "get_weather_forecast":
      return getFarmWeatherForLocation(
        weatherCoordinates,
        args.location === undefined ? undefined : requiredString(args.location, "location"),
      );
    default:
      throw new Error(`Unknown action: ${name}`);
  }
}

export function createLiveSession(
  apiKey: string,
  handle: string | undefined,
  callbacks: LiveCallbacks,
) {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
  const tools: NonNullable<LiveConnectConfig["tools"]> = [{
    functionDeclarations: [
      {
        name: "lookup_mandi_price",
        description: "Look up sample mandi prices for a crop. Always state market and price unit.",
        parameters: {
          type: Type.OBJECT,
          properties: { crop: { type: Type.STRING, description: "Crop name in any supported language" } },
          required: ["crop"],
        },
      },
      {
        name: "book_lorry",
        description: "Book a lorry only after the farmer clearly confirms the read-back details.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            pickup: { type: Type.STRING, description: "Pickup location" },
            destination: { type: Type.STRING, description: "Drop-off location" },
            load_tons: { type: Type.NUMBER, description: "Approximate load in metric tons" },
            contact: { type: Type.STRING, description: "Farmer contact number or name" },
          },
          required: ["pickup", "destination", "load_tons", "contact"],
        },
      },
      {
        name: "record_sale",
        description: "Record a completed crop sale in the farmer's ledger.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            crop: { type: Type.STRING },
            quantity_kg: { type: Type.NUMBER },
            price_per_quintal: { type: Type.NUMBER },
            payment_status: { type: Type.STRING, enum: ["paid", "pending"] },
          },
          required: ["crop", "quantity_kg", "price_per_quintal", "payment_status"],
        },
      },
      {
        name: "log_crop_issue",
        description: "Save crop symptoms to the farm's crop-health log.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            crop: { type: Type.STRING },
            symptoms: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ["low", "medium", "high"] },
          },
          required: ["crop", "symptoms", "severity"],
        },
      },
      {
        name: "get_weather_forecast",
        description: "Fetch current model weather and a five-day forecast. If the farmer named a town, village, or mandal, include that place in location. If they ask about here/current location, omit location to use the farmer's current GPS position. If the current position is unavailable, ask for a town; never substitute Anantapur.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            location: {
              type: Type.STRING,
              description: "The town, village, or mandal the farmer asked about, with Andhra Pradesh if useful. Omit only when the farmer did not name any place.",
            },
          },
        },
      },
    ],
  }];
  const config: LiveConnectConfig = {
    responseModalities: [Modality.AUDIO],
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    speechConfig: {
      voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
    },
    systemInstruction: AGENT_INSTRUCTION,
    tools,
    realtimeInputConfig: {
      automaticActivityDetection: {
        disabled: false,
        prefixPaddingMs: 120,
        silenceDurationMs: 650,
      },
    },
    sessionResumption: handle ? { handle } : {},
    contextWindowCompression: { slidingWindow: {} },
  };
  return ai.live.connect({
    model: MODEL_ID,
    config,
    callbacks,
  });
}
