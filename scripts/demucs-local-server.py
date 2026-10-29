#!/usr/bin/env python3
"""GalaxyCut — servidor Demucs LOCAL (wrapper da casa, r16/A.2).

Stems de VERDADE (htdemucs, Meta MIT) fora do app: o dono roda este wrapper na
máquina dele e aponta o endpoint no ModelCenter (aba Modelos → linha Demucs →
"Salvar e testar"). O app consulta POST /separate; sem servidor, a tool
audio_separate_stems segue no DSP com a nota honesta (honest-degraded).

Instalação (1 comando + este script):
    pip install demucs
    python scripts/demucs-local-server.py            # sobe em http://127.0.0.1:8471

Contrato (scripts/verify-r16a3-autocut.mjs D-bloco confere o lado do app):
    GET  /health   → {"ok": true, "model": "htdemucs"}
    POST /separate → {"in": <base64 do arquivo>, "return": "vocals"|"instrumental"}
                     → {"ok": true, "wav_base64": <WAV 16-bit PCM>,
                        "sample_rate": 44100, "stems": ["vocals","drums","bass","other"],
                        "note": "..."}

MIT-friendly (código NOSSO ~100 linhas; o modelo é de Meta/demucs — MIT; a
escolha de stems e a soma instrumental são decisões da casa).

Uso:
    python scripts/demucs-local-server.py [--port 8471] [--device cpu]
"""
import argparse
import base64
import io
import json
import os
import sys
import tempfile
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT_DEFAULT = 8471
STEMS = ["vocals", "drums", "bass", "other"]


def log(msg: str) -> None:
    print(f"[demucs-server] {msg}", flush=True)


class Handler(BaseHTTPRequestHandler):
    demucs = None          # callable(demucs.api.separate) carregado na 1ª chamada
    device = "cpu"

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
            loaded = Handler.demucs is not None
            self._json(200, {"ok": True, "model": "htdemucs", "loaded": loaded,
                             "device": self.device, "stems": STEMS,
                             "note": "servidor da casa (r16/A.2) — POST /separate {in, return}"})
            return
        self._json(404, {"ok": False, "error": f"caminho {self.path} não existe — use /health ou /separate"})

    def do_POST(self):
        if self.path.rstrip("/") != "/separate":
            self._json(404, {"ok": False, "error": f"caminho {self.path} não existe — use /separate"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            req = json.loads(self.rfile.read(length) or b"{}")
            want = req.get("return", "vocals")
            if want not in ("vocals", "instrumental"):
                self._json(400, {"ok": False, "error": f'return "{want}" inválido — "vocals" ou "instrumental"'})
                return
            audio_b64 = req.get("in", "")
            if not audio_b64:
                self._json(400, {"ok": False, "error": "campo 'in' (base64 do áudio) obrigatório"})
                return

            if Handler.demucs is None:
                log("1ª chamada: carregando demucs.api (o modelo baixa na 1ª vez, ~2,3 GB)…")
                from demucs.api import Separator
                Handler.demucs = Separator(model="htdemucs", device=self.device)
                log("htdemucs pronto.")

            raw = base64.b64decode(audio_b64)
            suffix = ".bin"
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
                f.write(raw)
                tmp_in = f.name
            try:
                # demucs lê por extensão: adivinha pelo header (wav/mp3/flac/ogg)
                kind = sniff_kind(raw)
                tmp_in_2 = tmp_in + kind
                os.replace(tmp_in, tmp_in_2)
                tmp_in = tmp_in_2
                wav, sr = Handler.demucs.separate_audio_file(tmp_in)
                # wav: tensor [stems, channels, samples] — ordem de STEMS
                import soundfile as sf  # demucs traz o soundfile como dependência
                buf = io.BytesIO()
                if want == "vocals":
                    data = wav[0].t().numpy()  # [samples, channels]
                else:  # instrumental = drums + bass + other somados
                    data = (wav[1] + wav[2] + wav[3]).t().numpy()
                sf.write(buf, data, sr, format="WAV", subtype="PCM_16")
                out_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
                self._json(200, {
                    "ok": True,
                    "wav_base64": out_b64,
                    "sample_rate": int(sr),
                    "stems": STEMS,
                    "returned": want,
                    "note": f"htdemucs ({self.device}) — stems de verdade, domínio do modelo",
                })
            finally:
                try:
                    os.unlink(tmp_in)
                except OSError:
                    pass
        except ImportError as e:
            self._json(500, {"ok": False, "error": f"dependência ausente: {e} — rode `pip install demucs`"})
        except Exception as e:
            log("ERRO: " + "".join(traceback.format_exception_only(type(e), e)).strip())
            self._json(500, {"ok": False, "error": f"{type(e).__name__}: {e}"})


def sniff_kind(raw: bytes) -> str:
    """Header mágico → extensão que o demucs/soundfile entendem."""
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
    return ".bin"


def main():
    ap = argparse.ArgumentParser(description="Servidor Demucs local do GalaxyCut (r16/A.2)")
    ap.add_argument("--port", type=int, default=PORT_DEFAULT)
    ap.add_argument("--device", default="cpu", help="cpu | cuda (GPU do dono)")
    args = ap.parse_args()
    Handler.device = args.device
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    log(f"no ar em http://127.0.0.1:{args.port} (modelo htdemucs carrega na 1ª separação; device={args.device})")
    log("configure no app: Modelos → Demucs local → http://127.0.0.1:" + str(args.port))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        log("tchau — servidor fechado.")


if __name__ == "__main__":
    sys.exit(main())
