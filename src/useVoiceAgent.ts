import { useCallback, useEffect, useRef } from "react";
import { getCurrentLocation, type FarmCoordinates } from "./location";
import { useVoiceStore } from "./store";
import { apiUrl, liveSocketUrl } from "./api";

type ServerMessage = {
  type: string;
  payload?: {
    serverContent?: {
      inputTranscription?: { text?: string };
      outputTranscription?: { text?: string };
      modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> };
      interrupted?: boolean;
    };
  };
  handle?: string;
  modelId?: string;
  name?: string;
  result?: Record<string, unknown>;
  occurredAt?: string;
  message?: string;
  reason?: string;
};

function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary);
}

function base64ToBytes(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

export function useVoiceAgent() {
  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const inputNodeRef = useRef<AudioWorkletNode | null>(null);
  const outputNodeRef = useRef<AudioWorkletNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const mutedOutputRef = useRef<GainNode | null>(null);
  const resumptionHandleRef = useRef<string | undefined>();
  const currentLocationRef = useRef<FarmCoordinates | null>(null);
  const stoppedRef = useRef(true);
  const retryCountRef = useRef(0);
  const speechStartedRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | undefined>();
  const {
    setStatus,
    setTranscript,
    setResponse,
    setLatency,
    addAction,
    setError,
  } = useVoiceStore();

  const stopAudio = useCallback(() => {
    inputNodeRef.current?.disconnect();
    outputNodeRef.current?.disconnect();
    sourceRef.current?.disconnect();
    mutedOutputRef.current?.disconnect();
    inputNodeRef.current = null;
    outputNodeRef.current = null;
    sourceRef.current = null;
    mutedOutputRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      void audioContextRef.current.close();
    }
    audioContextRef.current = null;
  }, []);

  const close = useCallback(() => {
    stoppedRef.current = true;
    if (reconnectTimerRef.current !== undefined) window.clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = undefined;
    socketRef.current?.send(JSON.stringify({ type: "stop" }));
    socketRef.current?.close();
    socketRef.current = null;
    stopAudio();
    setStatus("idle");
  }, [setStatus, stopAudio]);

  const setupAudio = useCallback(async () => {
    if (audioContextRef.current) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const context = new AudioContext({ sampleRate: 48_000 });
    await Promise.all([
      context.audioWorklet.addModule("/audio-input-processor.js"),
      context.audioWorklet.addModule("/audio-output-processor.js"),
    ]);
    const source = context.createMediaStreamSource(stream);
    const inputNode = new AudioWorkletNode(context, "rythu-input-processor", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: "explicit",
      outputChannelCount: [1],
    });
    const mutedOutput = context.createGain();
    mutedOutput.gain.value = 0;
    const outputNode = new AudioWorkletNode(context, "rythu-output-processor", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    source.connect(inputNode);
    inputNode.connect(mutedOutput);
    mutedOutput.connect(context.destination);
    outputNode.connect(context.destination);
    streamRef.current = stream;
    audioContextRef.current = context;
    sourceRef.current = source;
    mutedOutputRef.current = mutedOutput;
    inputNodeRef.current = inputNode;
    outputNodeRef.current = outputNode;

    inputNode.port.onmessage = ({ data }: MessageEvent<{ type: string; buffer?: ArrayBuffer }>) => {
      if (data.type === "pcm" && data.buffer && socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(JSON.stringify({ type: "audio", data: bytesToBase64(data.buffer) }));
      } else if (data.type === "speech-start") {
        speechStartedRef.current = performance.now();
        if (useVoiceStore.getState().status === "speaking") {
          outputNode.port.postMessage({ type: "flush" });
          setStatus("listening");
        }
      } else if (data.type === "speech-end") {
        if (socketRef.current?.readyState === WebSocket.OPEN) {
          socketRef.current.send(JSON.stringify({ type: "audio_end" }));
        }
      }
    };
    outputNode.port.onmessage = ({ data }: MessageEvent<{ type: string }>) => {
      if (data.type === "drained" && useVoiceStore.getState().status === "speaking") {
        setStatus("listening");
      }
    };
    await context.resume();
  }, [setStatus]);

  const connectSocket = useCallback(async () => {
    if (stoppedRef.current) return;
    setStatus(retryCountRef.current ? "reconnecting" : "connecting");
    const socket = new WebSocket(liveSocketUrl());
    socketRef.current = socket;
    socket.addEventListener("open", () => {
      const currentLocation = currentLocationRef.current;
      socket.send(JSON.stringify(currentLocation
        ? { type: "location", ...currentLocation }
        : { type: "location_unavailable" }));
      socket.send(JSON.stringify({ type: "start", handle: resumptionHandleRef.current }));
    });
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch {
        setError("Received an unreadable message from the voice service.");
        return;
      }

      if (message.type === "ready") {
        retryCountRef.current = 0;
        setStatus("listening");
        void setupAudio().catch((error: unknown) => {
          setError(error instanceof Error ? error.message : "Could not start the microphone.");
          close();
        });
      } else if (message.type === "resumption" && message.handle) {
        resumptionHandleRef.current = message.handle;
      } else if (message.type === "live" && message.payload?.serverContent) {
        const content = message.payload.serverContent;
        if (content.inputTranscription?.text) {
          useVoiceStore.setState((state) => ({
            transcript: `${state.transcript} ${content.inputTranscription?.text ?? ""}`.trim(),
          }));
          setStatus("thinking");
        }
        if (content.outputTranscription?.text) {
          useVoiceStore.setState((state) => ({
            response: `${state.response} ${content.outputTranscription?.text ?? ""}`.trim(),
          }));
        }
        const parts = content.modelTurn?.parts ?? [];
        for (const part of parts) {
          if (part.inlineData?.data) {
            outputNodeRef.current?.port.postMessage({
              type: "audio",
              buffer: base64ToBytes(part.inlineData.data),
            });
            setStatus("speaking");
            if (speechStartedRef.current !== null) {
              setLatency(Math.round(performance.now() - speechStartedRef.current));
              speechStartedRef.current = null;
            }
          }
        }
        if (content.interrupted) {
          outputNodeRef.current?.port.postMessage({ type: "flush" });
          setStatus("listening");
        }
        if (!parts.length && content.inputTranscription?.text) setStatus("thinking");
      } else if (message.type === "action" && message.name && message.result) {
        addAction({
          name: message.name,
          result: message.result,
          occurredAt: message.occurredAt ?? new Date().toISOString(),
        });
      } else if (message.type === "action_error") {
        setError(message.message ?? "The requested action could not be completed.");
      } else if (message.type === "error") {
        setError(message.message ?? "The voice service returned an error.");
        if (message.message?.includes("not configured")) close();
      } else if (message.type === "reconnect" || message.type === "upstream_closed") {
        outputNodeRef.current?.port.postMessage({ type: "flush" });
        setStatus("reconnecting");
        socket.close();
      }
    });
    socket.addEventListener("close", () => {
      if (stoppedRef.current) return;
      if (retryCountRef.current >= 5) {
        setError("Could not reconnect. Check your connection, then try again.");
        setStatus("error");
        stopAudio();
        return;
      }
      retryCountRef.current += 1;
      setStatus("reconnecting");
      reconnectTimerRef.current = window.setTimeout(() => {
        void getCurrentLocation().then((location) => {
          if (stoppedRef.current) return;
          currentLocationRef.current = location;
          void connectSocket();
        });
      }, Math.min(800 * 2 ** (retryCountRef.current - 1), 8_000));
    });
    socket.addEventListener("error", () => {
      if (!stoppedRef.current) setStatus("reconnecting");
    });
  }, [
    addAction,
    close,
    setError,
    setLatency,
    setResponse,
    setStatus,
    setTranscript,
    setupAudio,
    stopAudio,
  ]);

  const start = useCallback(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access is not available in this browser.");
      setStatus("error");
      return;
    }
    stoppedRef.current = false;
    retryCountRef.current = 0;
    setError(null);
    setTranscript("");
    setResponse("");
    setStatus("connecting");
    void connectSocket();
  }, [connectSocket, setError, setResponse, setStatus, setTranscript]);

  const runDemo = useCallback(async () => {
    setError(null);
    setTranscript("");
    setResponse("");
    setStatus("demo");
    useVoiceStore.getState().setDemoStage(1);
    const startTime = performance.now();
    await new Promise((resolve) => window.setTimeout(resolve, 600));
    useVoiceStore.getState().setTranscript("నేను 80 కిలోల పసుపు క్వింటాల్‌కు ₹9,500కి అమ్మాను. డబ్బులు వచ్చాయి.");
    useVoiceStore.getState().setDemoStage(2);
    await new Promise((resolve) => window.setTimeout(resolve, 650));
    useVoiceStore.getState().setDemoStage(3);
    try {
      const response = await fetch(apiUrl("/api/demo/run"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error(`Demo action failed (${response.status}).`);
      const result = await response.json() as {
        action: string;
        sale: Record<string, unknown>;
        reply: string;
      };
      useVoiceStore.getState().setDemoStage(4);
      useVoiceStore.getState().addAction({
        name: result.action,
        result: result.sale,
        occurredAt: new Date().toISOString(),
      });
      useVoiceStore.getState().setResponse(result.reply);
      useVoiceStore.getState().setLatency(Math.round(performance.now() - startTime));
      await new Promise((resolve) => window.setTimeout(resolve, 2_500));
      useVoiceStore.getState().setDemoStage(0);
      setStatus("idle");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not run the demo action.");
      setStatus("error");
      useVoiceStore.getState().setDemoStage(0);
    }
  }, [setError, setResponse, setStatus, setTranscript]);

  useEffect(() => () => {
    stoppedRef.current = true;
    socketRef.current?.close();
    stopAudio();
  }, [stopAudio]);

  return { start, stop: close, runDemo };
}
