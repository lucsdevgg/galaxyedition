"use strict";
/**
 * GalaxyCut AI — [t55/C4] Registro de Skills + seleção contextual.
 * Progressive disclosure: as DESCRIPTIONS vão sempre no system prompt;
 * as INSTRUCTIONS completas só entram quando a skill é ativada.
 *
 * [t55] Skills v2 — o registro vira UNIÃO com tier (spec §3.1):
 *   - oficiais: as 24 que compilam junto (código TS = fonte da verdade);
 *   - importadas: artefatos .galaxycut-skill validados no skillStore.
 *
 * A REGRA DE CONFIANÇA (d2): importada NUNCA auto-ativa — o
 * selectSkillsForTask pontua SÓ oficiais; a importada entra no turno
 * exclusivamente pelo gesto explícito do usuário (/skill <id>), que
 * força a skill no próximo turno via AgentRuntime.forceSkillForNextTurn.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.AGENT_SKILLS = void 0;
exports.setImportedSkillsForTest = setImportedSkillsForTest;
exports.getSkillRegistry = getSkillRegistry;
exports.getSkillById = getSkillById;
exports.skillsCatalogForPrompt = skillsCatalogForPrompt;
exports.skillInstructionsForPrompt = skillInstructionsForPrompt;
exports.selectSkillsForTask = selectSkillsForTask;
exports.skillsListingForChat = skillsListingForChat;
const editorSkills_1 = require("./editorSkills");
const animationSkills_1 = require("./animationSkills");
const workflowSkills_1 = require("./workflowSkills");
const skillStore_1 = require("./skillStore");
const skillPackage_1 = require("./skillPackage");
/** Todas as skills OFICIAIS do app (fonte da verdade: código TS). */
exports.AGENT_SKILLS = [
    ...editorSkills_1.EDITOR_SKILLS,
    ...animationSkills_1.ANIMATION_SKILLS,
    ...workflowSkills_1.WORKFLOW_SKILLS,
];
/** Injeção de importadas para provas (verify) — produção lê o skillStore. */
let importedOverride = null;
function setImportedSkillsForTest(recs) {
    importedOverride = recs ?? null;
}
function currentImported() {
    if (importedOverride !== null)
        return importedOverride;
    return (0, skillStore_1.listImportedSkills)();
}
/** O REGISTRO COMPLETO: oficiais + importadas (com tier e versão). */
function getSkillRegistry() {
    const oficiais = exports.AGENT_SKILLS.map((def) => ({
        def: { ...def, tier: 'oficial', version: def.version || '1.0.0' },
        tier: 'oficial',
        version: def.version || '1.0.0',
    }));
    const importadas = currentImported().map((r) => ({
        def: r.skill,
        tier: 'importada',
        version: r.skill.version,
    }));
    return [...oficiais, ...importadas];
}
function getSkillById(id) {
    return getSkillRegistry().find((s) => s.def.id === id)?.def;
}
/**
 * Catálogo compacto (1 linha por skill) — vai SEMPRE no system prompt
 * para o agente saber o que existe. [t55] importadas aparecem com o
 * sufixo de tier: o agente SABE que ela existe, mas só a usa quando o
 * usuário ativar explicitamente (d2 — a linha traz o aviso).
 */
function skillsCatalogForPrompt() {
    return getSkillRegistry()
        .map((s) => `- [${s.def.id}] ${s.def.name}${s.tier === 'importada' ? ' (importada — usar só se o usuário ativou explicitamente)' : ''} — ${s.def.description}`)
        .join('\n');
}
/**
 * Instruções completas de skills selecionadas.
 * [t55] params (d4): placeholders {{param}} substituídos — sem valores
 * informados, os DEFAULTS entram (a UI nunca trava por campo vazio);
 * valores do usuário chegam escapados (escape-first na lib pura).
 */
function skillInstructionsForPrompt(ids, paramValues) {
    return ids
        .map((id) => getSkillById(id))
        .filter((s) => !!s)
        .map((s) => {
        const params = s.params || [];
        if (params.length === 0)
            return s.instructions; // byte a byte o de hoje (não-regressão)
        const values = {};
        for (const p of params)
            values[p.name] = p.default;
        if (paramValues && paramValues[s.id]) {
            for (const [k, v] of Object.entries(paramValues[s.id]))
                values[k] = v;
        }
        return (0, skillPackage_1.substituteParams)(s.instructions, values, params);
    })
        .join('\n\n---\n\n');
}
/**
 * Seleção por palavras-gatilho: pontua cada skill contra o texto da tarefa.
 * Também puxa skills cujas ferramentas relacionadas serão usadas.
 *
 * [t55/d2] SÓ OFICIAIS: importada NUNCA entra no auto-score — conteúdo de
 * fora não entra no turno sem gesto explícito do usuário (a fronteira do
 * tier). O /skill <id> é o caminho explícito.
 */
function selectSkillsForTask(taskText, plannedTools = []) {
    const text = ` ${taskText.toLowerCase()} `;
    const scores = new Map();
    for (const skill of exports.AGENT_SKILLS) {
        let score = 0;
        // palavras-gatilho derivadas da própria descrição + nome + id
        const tokens = tokenize(`${skill.name} ${skill.id} ${skill.description}`);
        for (const token of tokens) {
            if (text.includes(` ${token} `) || text.includes(`${token}`)) {
                score += 2;
            }
        }
        // ferramentas planejadas puxam a skill correspondente
        for (const tool of plannedTools) {
            if (skill.relatedTools.includes(tool))
                score += 5;
        }
        if (score > 0)
            scores.set(skill.id, score);
    }
    // regras fixas de co-ativação
    if (plannedTools.some((t) => t.startsWith('code_'))) {
        scores.set('remotion-core-rules', (scores.get('remotion-core-rules') || 0) + 10);
    }
    if (plannedTools.includes('subagent_delegate_task')) {
        scores.set('delegation-protocol', (scores.get('delegation-protocol') || 0) + 10);
    }
    return [...scores.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([id]) => id);
}
/** Gera descrição das skills disponíveis para exibir no chat (/skills). */
function skillsListingForChat() {
    const byCat = getSkillRegistry().reduce((acc, s) => {
        acc[s.def.category] = acc[s.def.category] || [];
        acc[s.def.category].push(s);
        return acc;
    }, {});
    const catNames = {
        editing: 'Edição',
        animation: 'Animação por código',
        workflow: 'Workflow do agente',
        audio: 'Áudio',
        visual: 'Visão',
        custom: 'Importadas por você',
    };
    let out = '**Skills disponíveis nesta sessão:**\n';
    for (const [cat, skills] of Object.entries(byCat)) {
        out += `\n**${catNames[cat] || cat}**\n`;
        for (const s of skills) {
            out += `- \`${s.def.id}\` v${s.version}${s.tier === 'importada' ? ' · importada' : ''} — ${s.def.name}: ${s.def.description}\n`;
        }
    }
    out += '\nAtivo uma skill automaticamente quando a tarefa for relevante, e sigo as instruções dela.';
    out += '\nSkills **importadas** nunca ativam sozinhas — use `/skill <id>` para ativar uma.';
    return out;
}
function tokenize(text) {
    return text
        .toLowerCase()
        .replace(/[^\wáàâãéêíóôõúüç\s-]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 4 && !STOPWORDS.has(t))
        .map((t) => t.replace(/-/g, ''));
}
const STOPWORDS = new Set([
    'use', 'quando', 'para', 'como', 'mais', 'isso', 'esse', 'essa', 'este', 'esta',
    'uma', 'com', 'sem', 'por', 'que', 'dos', 'das', 'aos', 'nas', 'nos', 'seu', 'sua',
    'the', 'and', 'for', 'with', 'when', 'this', 'that', 'from', 'into', 'your',
    'sempre', 'toda', 'tudo', 'também', 'ainda', 'aqui', 'onde', 'qual', 'quais',
]);
