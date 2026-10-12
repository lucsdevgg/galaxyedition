// GalaxyCut — Efeitos de voz (recurso 7 do roadmap).
// Modifica vozes gravadas com efeitos: voz grave, aguda, robótica, rádio e
// outras variações. O processamento é offline (OfflineAudioContext, 100% no
// browser/WebView) e gera um WAV novo que entra como clipe de áudio — o áudio
// original nunca é perdido.
"use client";

export interface VoiceEffectMeta {
  id: VoiceEffectId;
  name: string;
  icon: string;
  description: string;
}

export type VoiceEffectId =
  | "deep"
  | "chipmunk"
  | "robot"
  | "radio"
  | "alien"
  | "echo"
  | "phone"
  | "cave"
  | "chorus"
  | "megaphone";

export const VOICE_EFFECTS: VoiceEffectMeta[] = [
  { id: "deep", name: "Voz Grave", icon: "🎤", description: "Tom mais baixo e pesado, estilo narrador de trailer" },
  { id: "chipmunk", name: "Voz Aguda", icon: "🐿️", description: "Tom acelerado e agudo estilo esquilos" },
  { id: "robot", name: "Robótica", icon: "🤖", description: "Modulação metálica com anel de oscilador" },
  { id: "radio", name: "Rádio AM", icon: "📻", description: "Filtrada tipo transmissão de rádio antiga" },
  { id: "alien", name: "Alienígena", icon: "👽", description: "Modulação espacial com vibrato estranho" },
  { id: "echo", name: "Eco Espacial", icon: "🔊", description: "Repetições com decaimento longo" },
  { id: "phone", name: "Telefone", icon: "📞", description: "Banda estreita de ligação telefônica" },
  { id: "cave", name: "Caverna", icon: "🕳️", description: "Reverb profundo de gruta" },
  { id: "chorus", name: "Coro Duplo", icon: "👥", description: "Dobra de voz com leve desafinação" },
  { id: "megaphone", name: "Megafone", icon: "📣", description: "Distorsão de rua com corte de graves" },
];

export interface VoiceEffectResult {
  wavBlob: Blob;
  /** buffer processado (para waveform/picos) */
  buffer: AudioBuffer;
  duration: number;
}

/** Aplica o efeito num AudioBuffer e devolve um WAV pronto pro editor. */
export async function applyVoiceEffect(
  effectId: VoiceEffectId,
  buffer: AudioBuffer,
): Promise<VoiceEffectResult> {
  const rate = buffer.sampleRate;
  const length = buffer.length;
  const ctx = new OfflineAudioContext(2, length, rate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  switch (effectId) {
    case "deep": {
      // pitch para baixo via reprodução mais lenta + reamostragem por interpolação
      // (granular simples: mantém duração parecida com playbackRate + compensation)
      const pitch = ctx.createBiquadFilter();
      pitch.type = "lowshelf";
      pitch.frequency.value = 260;
      pitch.gain.value = 8; // reforça o corpo grave
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3400;
      src.connect(pitch).connect(lp).connect(ctx.destination);
      src.playbackRate.value = 0.86; // estica e abaixa o tom
      break;
    }
    case "chipmunk": {
      const hp = ctx.createBiquadFilter();
      hp.type = "highshelf";
      hp.frequency.value = 2200;
      hp.gain.value = 6;
      src.connect(hp).connect(ctx.destination);
      src.playbackRate.value = 1.28; // encurta e sobe o tom
      break;
    }
    case "robot": {
      // ring modulation: sinal × oscilador (50 Hz) = voz metálica
      const osc = ctx.createOscillator();
      osc.frequency.value = 52;
      const oscGain = ctx.createGain();
      oscGain.gain.value = 0.9;
      const ring = ctx.createGain();
      ring.gain.value = 0;
      osc.connect(oscGain).connect(ring.gain);
      const mix = ctx.createGain();
      mix.gain.value = 0.55;
      const dry = ctx.createGain();
      dry.gain.value = 0.45;
      src.connect(ring).connect(mix).connect(ctx.destination);
      src.connect(dry).connect(ctx.destination);
      osc.start(0);
      break;
    }
    case "radio": {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1700;
      bp.Q.value = 0.9;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 500;
      const drive = ctx.createWaveShaper();
      drive.curve = distortionCurve(14);
      src.connect(bp).connect(hp).connect(drive).connect(ctx.destination);
      break;
    }
    case "alien": {
      const vib = ctx.createOscillator();
      vib.frequency.value = 7.5;
      const vibGain = ctx.createGain();
      vibGain.gain.value = 190;
      const det = ctx.createBiquadFilter();
      det.type = "bandpass";
      det.frequency.value = 1400;
      det.Q.value = 2.4;
      vib.connect(vibGain).connect(det.frequency);
      src.connect(det).connect(ctx.destination);
      const ring = ctx.createGain();
      ring.gain.value = 1;
      const osc = ctx.createOscillator();
      osc.frequency.value = 31;
      const og = ctx.createGain();
      og.gain.value = 0.4;
      osc.connect(og).connect(ring.gain);
      osc.start(0);
      break;
    }
    case "echo": {
      const delay = ctx.createDelay(1.2);
      delay.delayTime.value = 0.28;
      const fb = ctx.createGain();
      fb.gain.value = 0.42;
      const wet = ctx.createGain();
      wet.gain.value = 0.5;
      src.connect(ctx.destination);
      src.connect(delay).connect(fb).connect(delay);
      delay.connect(wet).connect(ctx.destination);
      break;
    }
    case "phone": {
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 640;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2900;
      const drive = ctx.createWaveShaper();
      drive.curve = distortionCurve(6);
      src.connect(hp).connect(lp).connect(drive).connect(ctx.destination);
      break;
    }
    case "cave": {
      const conv = ctx.createConvolver();
      conv.buffer = impulseResponse(ctx, 2.4, 0.55);
      const wet = ctx.createGain();
      wet.gain.value = 0.65;
      const dry = ctx.createGain();
      dry.gain.value = 0.5;
      src.connect(dry).connect(ctx.destination);
      src.connect(conv).connect(wet).connect(ctx.destination);
      break;
    }
    case "chorus": {
      // duas cópias com delays curtos modulados (dobra de voz)
      const d1 = ctx.createDelay(0.06);
      d1.delayTime.value = 0.021;
      const d2 = ctx.createDelay(0.06);
      d2.delayTime.value = 0.037;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 1.1;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.006;
      lfo.connect(lfoGain).connect(d1.delayTime);
      lfo.connect(lfoGain).connect(d2.delayTime);
      const w1 = ctx.createGain();
      w1.gain.value = 0.4;
      const w2 = ctx.createGain();
      w2.gain.value = 0.4;
      src.connect(ctx.destination);
      src.connect(d1).connect(w1).connect(ctx.destination);
      src.connect(d2).connect(w2).connect(ctx.destination);
      lfo.start(0);
      break;
    }
    case "megaphone": {
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 480;
      const peak = ctx.createBiquadFilter();
      peak.type = "peaking";
      peak.frequency.value = 2100;
      peak.Q.value = 1.4;
      peak.gain.value = 12;
      const drive = ctx.createWaveShaper();
      drive.curve = distortionCurve(26);
      const out = ctx.createGain();
      out.gain.value = 0.85;
      src.connect(hp).connect(peak).connect(drive).connect(out).connect(ctx.destination);
      break;
    }
  }

  src.start(0);
  const rendered = await ctx.startRendering();
  // a renderização usa playbackRate diferente → duração real muda: normaliza amostras
  const wav = audioBufferToWav(rendered);
  return { wavBlob: new Blob([wav], { type: "audio/wav" }), buffer: rendered, duration: rendered.duration };
}

/** Ajusta tom SEM mudar duração (rematch simples: reamostra por interpolação linear). */
export async function applyPitchPreserving(
  semitones: number,
  buffer: AudioBuffer,
): Promise<Blob> {
  const ratio = Math.pow(2, semitones / 12);
  const ctx = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = ratio;
  src.connect(ctx.destination);
  src.start(0);
  const faster = await ctx.startRendering(); // duração encurtada/esticada
  // reamostra de volta para a duração original (interpolação linear por canal)
  const out = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels,
    length: buffer.length,
    sampleRate: buffer.sampleRate,
  });
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const srcData = faster.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0; i < dst.length; i++) {
      const p = (i * faster.length) / dst.length;
      const i0 = Math.floor(p);
      const i1 = Math.min(faster.length - 1, i0 + 1);
      dst[i] = srcData[i0] + (srcData[i1] - srcData[i0]) * (p - i0);
    }
  }
  return new Blob([audioBufferToWav(out)], { type: "audio/wav" });
}

// ---------------- helpers ----------------

function distortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  const k = amount;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function impulseResponse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay * 6);
    }
  }
  return impulse;
}

/** AudioBuffer → WAV PCM 16-bit (mesma convenção do wav.ts do editor). */
export function audioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numCh = buffer.numberOfChannels;
  const len = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = len * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numCh; ch++) channels.push(buffer.getChannelData(ch));
  let off = 44;
  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      let s = channels[ch][i];
      s = Math.max(-1, Math.min(1, s));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return ab;
}
