#!/usr/bin/env python3
"""GalaxyCut — servidor Whisper local (wrapper da casa, r17/t66·d4).

Transcrição word-level de VERDADE com faster-whisper large-v3 FORA do app: o
dono roda este wrapper na máquina dele e aponta o endpoint no ModelCenter
(aba Modelos → linha Whisper local → "Salvar e testar"). A tool
subtitle_generate_word_sync consulta POST /transcribe; sem servidor, a tool
segue no wasm base com a guarda de alucinação (offline-first intacto).

O porquê (decreto r17/t66·d4): o ref do dono github.com/vitormenoli/
claude-video-editor usa whisper large-v3 (8 GB) e tem transcripts limpos; o
nosso wasm base alucinou na voz real do dono (o campo provou). A via
local-server dá o degrau de qualidade pra quem tem RAM sem quebrar o
offline-first do base como fallback.

Instalação (1 comando + este script):
    pip install faster-whisper
    python scripts/whisper-local-server.py            # sobe em http://127.0.0.1:8472

Contrato (scripts/verify-t66-whisper-honesto.mjs confere o lado do app):
    GET  /health     → {"ok": true, "model": "large-v3", "loaded": false}
    POST /transcribe → {"in": <base64 do arquivo>, "lang": "pt"|null}
                       → {"ok": true, "words": [{"w": "...", "s": 0.0, "e": 0.4}],
                          "model": "large-v3", "note": "..."}

MIT-friendly (código NOSSO ~120 linhas; faster-whisper é MIT; o modelo
large-v3 é OpenAI Whisper — Apache-2.0).

Uso:
    python scripts/whisper-local-server.py [--port 8472] [--device cpu]
                                          [--model large-v3] [--compute int8]
"""
import argparse
import base64
import json
import os
import sys
import tempfile
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT_DEFAULT = 8472
MODEL_DEFAULT = "large-v3"


def log(msg: str) -> None:
    print(f"[whisper-server] {msg}", flush=True)


class Handler(BaseHTTPRequestHandler):
    asr = None            # WhisperModel carregado na 1ª chamada
    model_name = MODEL_DEFAULT
    device = "cpu"
    compute = "int8"

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def _json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):  # silencia o log padrão verborrágico
        pass

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if self.path.rstrip("/") in ("/health", ""):
            loaded = Handler.asr is not None
            self._json(200, {
                "ok": True,
                "model": self.model_name,
                "loaded": loaded,
                "device": self.device,
                "compute": self.compute,
                "note": "servidor da casa (r17/t66·d4) — POST /transcribe {in, lang}",
            })
            return
        self._json(404, {"ok": False, "error": f"caminho {self.path} não existe — use /health ou /transcribe"})

    def do_POST(self):
        if self.path.rstrip("/") != "/transcribe":
            self._json(404, {"ok": False, "error": f"caminho {self.path} não existe — use /health ou /transcribe"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            req = json.loads(self.rfile.read(length) or b"{}")
            audio_b64 = req.get("in", "")
            if not audio_b64:
                self._json(400, {"ok": False, "error": "campo 'in' (base64 do áudio) obrigatório"})
                return
            lang = req.get("lang") or None  # None = auto-detect (o app manda 'pt' normalmente)

            if Handler.asr is None:
                log(f"1ª chamada: carregando faster-whisper {self.model_name} "
                    f"(large-v3 baixa ~3 GB na 1ª vez; device={self.device}, compute={self.compute})…")
                from faster_whisper import WhisperModel
                Handler.asr = WhisperModel(self.model_name, device=self.device, compute_type=self.compute)
                log(f"{self.model_name} pronto.")

            raw = base64.b64decode(audio_b64)
            suffix = sniff_kind(raw)
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
                f.write(raw)
                tmp_in = f.name
            try:
                segments, info = Handler.asr.transcribe(
                    tmp_in,
                    language=lang,
                    word_timestamps=True,
                    vad_filter=True,       # corta silêncio antes do decode (menos alucinação de fundo)
                    vad_parameters={"min_silence_duration_ms": 250},
                )
                words = []
                for seg in segments:
                    for w in (seg.words or []):
                        token = (w.word or "").strip()
                        if not token:
                            continue
                        words.append({
                            "w": token,
                            "s": round(float(w.start), 3),
                            "e": round(float(w.end), 3),
                        })
                self._json(200, {
                    "ok": True,
                    "words": words,
                    "model": self.model_name,
                    "language": getattr(info, "language", lang),
                    "duration_sec": round(float(getattr(info, "duration", 0.0) or 0.0), 3),
                    "note": (f"faster-whisper {self.model_name} ({self.device}/{self.compute}) — "
                             f"word-level com VAD; timestamps em segundos do ARQUIVO enviado"),
                })
            finally:
                try:
                    os.unlink(tmp_in)
                except OSError:
                    pass
        except ImportError as e:
            self._json(500, {"ok": False, "error": f"dependência ausente: {e} — rode `pip install faster-whisper`"})
        except Exception as e:
            log("ERRO: " + "".join(traceback.format_exception_only(type(e), e)).strip())
            self._json(500, {"ok": False, "error": f"{type(e).__name__}: {e}"})


def sniff_kind(raw: bytes) -> str:
    """Header mágico → extensão que o faster-whisper (PyAV) entende."""
    if raw[:4] == b"RIFF":
        return ".wav"
    if raw[:3] == b"ID3" or raw[:2] == b"\xff\xfb" or raw[:2] == b"\xff\xf3":
        return ".mp3"
    if raw[:4] == b"fLaC":
        return ".flac"
    if raw[:4] == b"OggS":
        return ".ogg"
    if raw[:4] == b"caff":
        return ".caf"
    if raw[4:8] == b"ftyp":
        return ".m4a"
    return ".bin"


def main():
    ap = argparse.ArgumentParser(description="Servidor Whisper local do GalaxyCut (r17/t66·d4)")
    ap.add_argument("--port", type=int, default=PORT_DEFAULT)
    ap.add_argument("--device", default="cpu", help="cpu | cuda (GPU do dono)")
    ap.add_argument("--model", default=MODEL_DEFAULT, help="large-v3 (default) | large-v3-turbo | medium…")
    ap.add_argument("--compute", default="int8", help="int8 (default) | float16 (GPU) | int8_float16")
    args = ap.parse_args()
    Handler.model_name = args.model
    Handler.device = args.device
    Handler.compute = args.compute
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    log(f"no ar em http://127.0.0.1:{args.port} (modelo {args.model} carrega na 1ª transcrição; "
        f"device={args.device}/{args.compute})")
    log("configure no app: Modelos → Whisper local → http://127.0.0.1:" + str(args.port))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        log("tchau — servidor fechado.")


if __name__ == "__main__":
    sys.exit(main())
