import { create } from "zustand";

export type VoiceStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "reconnecting"
  | "demo"
  | "error";

export type AgentAction = {
  id: string;
  name: string;
  occurredAt: string;
  result: Record<string, unknown>;
};

type VoiceStore = {
  status: VoiceStatus;
  transcript: string;
  response: string;
  latencyMs: number | null;
  actions: AgentAction[];
  error: string | null;
  demoStage: number;
  setStatus: (status: VoiceStatus) => void;
  setTranscript: (transcript: string) => void;
  setResponse: (response: string) => void;
  setLatency: (latencyMs: number) => void;
  addAction: (action: Omit<AgentAction, "id">) => void;
  setError: (error: string | null) => void;
  setDemoStage: (demoStage: number) => void;
  reset: () => void;
};

export const useVoiceStore = create<VoiceStore>((set) => ({
  status: "idle",
  transcript: "",
  response: "",
  latencyMs: null,
  actions: [],
  error: null,
  demoStage: 0,
  setStatus: (status) => set({ status }),
  setTranscript: (transcript) => set({ transcript }),
  setResponse: (response) => set({ response }),
  setLatency: (latencyMs) => set({ latencyMs }),
  addAction: (action) =>
    set((state) => ({
      actions: [{ ...action, id: `${Date.now()}-${state.actions.length}` }, ...state.actions].slice(0, 8),
    })),
  setError: (error) => set({ error }),
  setDemoStage: (demoStage) => set({ demoStage }),
  reset: () => set({ status: "idle", error: null, demoStage: 0 }),
}));
