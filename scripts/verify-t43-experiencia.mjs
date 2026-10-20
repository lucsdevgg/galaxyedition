#!/usr/bin/env node
/**
 * GalaxyCut AI — [t43] Verificação da EXPERIÊNCIA corrigida pelo teste real.
 *
 * Prova ESTRUTURAL (DOM/Electron não roda em Node — cada asserção mira o
 * padrão exato do fonte, molde verify-dead-code da casa):
 *
 *     node scripts/verify-t43-experiencia.mjs
 *
 * 5 CENÁRIOS:
 *   E1 — AGULHA LIVRE: scrub contínuo por pointer events (não onClick),
 *        scrollLeft do próprio container, pxPerSec ao vivo (ResizeObserver)
 *   E2 — PROTOCOLO DE TOOLS: toolName no ChatMessageIn; Gemini casa
 *        functionResponse pelo NOME; Ollama preserva tool_calls + tool_name;
 *        agentRuntime empurra call.name
 *   E3 — MODELOS HONESTOS: Whisper medido (chave real) + ciclo de vida
 *        (Baixar agora/Limpar cache/Remover/Baixar de novo) + auto-medição
 *        ao entrar na aba + auto-listagem do picker
 *   E4 — UI CLEAN FASE 1: top bar [status · ⚙ · Exportar] (menu com modelo/
 *        ponte/tema/atualizações + badge), sessão em 1 barra com ícones
 *        (sem emoji), cores de faixa por tokens nos DOIS temas
 *   E5 — PREVIEW ≡ EXPORT: canvas overlay no stage + copy honesta do estúdio
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf-8');

const failures = [];
let checks = 0;
function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else { failures.push(label); console.log(`  ✗ FALHOU: ${label}`); }
}
function hr(t) { console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`); }

const timeline = read('src/components/harness/TimelineCodeView.tsx');
const workspace = read('src/components/harness/AgentHarnessWorkspace.tsx');
const llm = read('src/lib/agent/llmClient.ts');
const runtime = read('src/lib/agent/agentRuntime.ts');
const hub = read('src/components/agent/ModelHubModal.tsx');
const topnav = read('src/components/harness/HarnessTopNav.tsx');
const chat = read('src/components/harness/AgentCommandCenter.tsx');
const css = read('src/app/globals.css');
const studio = read('src/components/agent/RemotionCodeStudio.tsx');
const executor = read('src/lib/agent/toolExecutor.ts');

/* ================================================================ */
hr('E1 — agulha livre (scrub contínuo)');

assert(/onPointerDown=\{onLanePointerDown\}/.test(timeline), 'scrub por POINTER EVENTS no container da timeline (down inicia o drag)');
assert(/window\.addEventListener\('pointermove', onMove\)/.test(timeline), 'pointermove na JANELA durante o drag (agulha segue contínuo)');
assert(/window\.addEventListener\('pointercancel', onUp\)/.test(timeline), 'pointercancel tratado (drag não vaza)');
assert(!/onClick=\{seekFromEvent\}/.test(timeline), 'onClick de clique-único MORTO (a causa da agulha "pausada")');
assert(/laneRef\.current\.scrollLeft/.test(timeline) && !/parentElement\?\.scrollLeft/.test(timeline), 'scrollLeft do PRÓPRIO container (antes: parentElement errado)');
assert(/new ResizeObserver/.test(timeline), 'pxPerSec ao vivo via ResizeObserver (antes: stale após resize)');
assert(/touchAction: 'none'/.test(timeline), 'touch-action none (drag funciona no touch)');
assert(/cursor-ew-resize/.test(timeline), 'cursor de arraste horizontal (afinidade visual de scrub)');

/* ================================================================ */
hr('E2 — protocolo: resultado das tools chega no LLM');

assert(/toolName\?: string;/.test(llm), 'ChatMessageIn carrega toolName');
assert(/name: m\.toolName \|\| 'tool'/.test(llm), 'Gemini: functionResponse.name = NOME da função (antes: toolCallId "gcall_0" que nunca casava)');
assert(!/name: m\.toolCallId \|\| 'tool'/.test(llm), 'Gemini: o bug do toolCallId no functionResponse MORREU');
assert(/tool_name: m\.toolName/.test(llm), 'Ollama: resultado com tool_name');
assert(/tool_calls: m\.toolCalls\.map/.test(llm), 'Ollama: tool_calls PRESERVADOS no histórico (antes: achatados para content vazio)');
assert(!/filter\(\(m\) => m\.role !== 'tool' \|\| true\)/.test(llm), 'Ollama: filtro no-op morto removido');
assert(/toolName: call\.name/.test(runtime), 'agentRuntime empurra call.name junto do toolCallId');

/* ================================================================ */
hr('E3 — modelos locais honestos');

assert(/whisperReadyKey\(MODEL_IDS\[model\]\)/.test(hub), 'Whisper: estado medido pela MESMA chave do editor (fonte única)');
assert(/const downloadWhisper = async/.test(hub), 'Whisper: botão Baixar agora (downloadModel real com progresso)');
assert(/const clearWhisperCache = async/.test(hub), 'Whisper: botão Limpar cache (chaves + CacheStorage)');
assert(/runCommand\('ollama', \['rm', modelTag\]/.test(hub), 'Ollama: Remover de verdade (ollama rm via IPC)');
assert(/Baixar de novo/.test(hub), 'Ollama: Rebaixar visível quando instalado (antes o botão SUMIA)');
assert(/localModelsAutoChecked/.test(hub), 'auto-medição ao ENTRAR na aba (Whisper na hora + sonda Ollama 1×/abertura)');
assert(/provider === 'ollama_local' \|\| \!\!apiKey/.test(hub), 'picker: auto-listagem de modelos ao abrir (Ollama ou chave salva)');
assert(/transcribeFileWordSync/.test(read('src/lib/editor/subtitles.ts')), 'subtitles exporta a porta word-level (motor do editor ligado à tool)');
assert(/transcribeFileWordSync/.test(executor), 'tool word_sync usa o Whisper REAL (import dinâmico)');
assert(/analyzeSilences/.test(executor) && /Fallback honesto/.test(executor), 'word_sync: honest-fall para blocos RMS com direção (nunca mente)');

/* ================================================================ */
hr('E4 — UI clean fase 1');

assert(/<Settings className/.test(topnav), 'top bar: menu ⚙ de configurações');
assert(/Modelos & APIs/.test(topnav) && /Modo Ponte/.test(topnav) && /Aparência/.test(topnav) && /Atualizações/.test(topnav), '⚙ reúne modelos, ponte, tema e atualizações');
assert(!/ThemeToggle \/>/.test(topnav), 'top bar: ThemeToggle solto MIGROU para o menu');
assert(/updateAvailable \|\| downloadPct !== null/.test(topnav), 'badge no ⚙ quando há update (aviso nunca invisível)');
assert(/ShieldCheck/.test(chat) && /PenLine/.test(chat), 'modos do chat com ÍCONES lucide (Zap/ShieldCheck/PenLine)');
assert(!/🔓|🛡|📝/.test(chat), 'EMOJIS dos modos mortos (tom profissional)');
assert(/justify-between gap-2 px-5 pt-3 pb-2/.test(chat), 'sessão em UMA barra (modos + HUD juntos, ~90px devolvidos ao feed)');
assert(/--clip-v1-bg/.test(css) && /\.clip-v1\s*\{/.test(css), 'tokens de clipe no CSS (classes utilitárias)');
assert(css.includes('--clip-v1-bg: #dbe7fe'), 'tokens --clip-* no tema CLARO (valores pastéis legíveis)');
assert(css.includes('--clip-v1-bg: #26304e'), 'tokens --clip-* no tema ESCURO (fundo profundo + texto claro — fim dos pastéis gritando no dark)');
assert(css.includes('--clip-a1-bg: #12301f') && css.includes('--clip-a1-bg: #d1fae5'), 'todas as faixas com par claro/escuro (V1..A2)');
assert(/'clip-v1'/.test(timeline) && !/bg-\[#dbe7fe\]/.test(timeline), 'timeline usa as classes tokenizadas (zero hex hardcoded)');

/* ================================================================ */
hr('E5 — preview ≡ export');

assert(/drawCodeLayer/.test(workspace) && /overlayRef/.test(workspace), 'stage: canvas overlay desenha os motion graphics NA PREVIEW');
assert(/parseCodeLayerSpec/.test(workspace), 'preview deriva o spec igual ao export (uma verdade só)');
assert(!/O render real acontece na track de motion da timeline/.test(studio), 'estúdio: a promessa FALSA de render morreu');
assert(/mesmo desenho sai no vídeo exportado/.test(studio), 'estúdio: copy honesta aponta para a prévia real do stage');

/* ================================================================ */
hr(`RESULTADO — ${checks} asserções`);
if (failures.length) {
  console.log(`✗ ${failures.length} FALHA(S):`);
  failures.forEach((f) => console.log('  - ' + f));
  process.exitCode = 1;
}
console.log(`[t43-verify] experiência do teste real verificada: agulha, protocolo, modelos, UI e preview.`);
