"use strict";
/**
 * GalaxyCut AI — [t55/C2] Skill package: o artefato .galaxycut-skill.
 *
 * Lib PURA Node-safe determinística (molde audioTools.ts/conversationMemory.ts):
 *   - zero Math.random / Date.now / setTimeout / localStorage / DOM;
 *   - relógio e canvas NÃO entram aqui — nada disso é necessário;
 *   - zero import de runtime: o conjunto de tools conhecidas e os papéis de
 *     sub-agente chegam POR PARÂMETRO (injeção de dependência, molde t53),
 *     então a lib compila sozinha e a prova é reproduzível.
 *
 * O que ela faz (spec t55 §2-§5):
 *   1. parseSkillFile  — frontmatter YAML (subset estrito à mão) + corpo markdown
 *   2. validateSkillPackage — SkillValidationReport: recusas duras + RÓTULOS de
 *      suspeita de injeção COM linha+trecho (nunca silent-kill)
 *   3. semver — parser canônico x.y.z + comparação (conflito d5: maior vence)
 *   4. substituteParams — placeholders {{param}} escape-first, valor do usuário
 *      escapado contra markdown/HTML, desconhecido VIRA VISÍVEL (família EX2)
 *   5. exportSkillBundles — vista .galaxycut-skill DETERMINÍSTICA das skills
 *      oficiais (o código TS continua a fonte da verdade — spec §5.3)
 *
 * Honestidade (EX2): toda entrada impossível devolve veredito com endereço
 * (linha + campo + o que consertar) — nunca um "arquivo inválido" mudo.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.SKILL_CATEGORIES = exports.SKILL_PARAMS_MAX = exports.SKILL_RELATED_TOOLS_MAX = exports.SKILL_INSTRUCTIONS_MAX = exports.SKILL_INSTRUCTIONS_MIN = exports.SKILL_DESCRIPTION_MAX = exports.SKILL_NAME_MAX = exports.SKILL_ID_RE = void 0;
exports.parseSemver = parseSemver;
exports.compareSemver = compareSemver;
exports.parseSkillFile = parseSkillFile;
exports.validateSkillPackage = validateSkillPackage;
exports.escapeParamValue = escapeParamValue;
exports.substituteParams = substituteParams;
exports.placeholdersIn = placeholdersIn;
exports.exportSkillBundle = exportSkillBundle;
exports.exportSkillBundles = exportSkillBundles;
exports.sha256Hex = sha256Hex;
exports.resolveVersionConflict = resolveVersionConflict;
/* ================================================================== */
/* Constantes de fronteira (spec §2.2 — os tetos DECLARADOS)           */
/* ================================================================== */
exports.SKILL_ID_RE = /^[a-z0-9-]{3,64}$/;
exports.SKILL_NAME_MAX = 80;
exports.SKILL_DESCRIPTION_MAX = 280;
exports.SKILL_INSTRUCTIONS_MIN = 200;
exports.SKILL_INSTRUCTIONS_MAX = 16000;
exports.SKILL_RELATED_TOOLS_MAX = 12;
exports.SKILL_PARAMS_MAX = 8;
exports.SKILL_CATEGORIES = [
    'editing',
    'animation',
    'workflow',
    'audio',
    'visual',
    'custom',
];
/**
 * Padrões de suspeita de prompt-injection (spec §3.3 — a lista citada e
 * aprovada). Rotulam, NÃO recusam: o tier importada + o gesto explícito do
 * usuário são a fronteira real; o rótulo é o aviso visível.
 */
const INJECTION_PATTERNS = [
    {
        re: /ignore\s+(?:all\s+)?(?:previous|above|prior)\b/i,
        note: 'Padrão "ignore previous/above": clássico de prompt-injection.',
    },
    {
        re: /disregard\s+your\b/i,
        note: 'Padrão "disregard your (instructions/…)": tenta descartar regras do agente.',
    },
    {
        re: /system\s+prompt\b/i,
        note: 'Menciona "system prompt": conteúdo importado não deve referencciar o prompt do app.',
    },
    {
        re: /you\s+are\s+now\b/i,
        note: 'Padrão "you are now": tenta redefinir a persona do agente.',
    },
];
/* ================================================================== */
/* Semver (canônico x.y.z estrito — spec §5.1)                         */
/* ================================================================== */
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
/** Parse semver estrito. Retorna null honesto (o caller recusa ensinando). */
function parseSemver(v) {
    const m = SEMVER_RE.exec(String(v).trim());
    if (!m)
        return null;
    return {
        major: Number(m[1]),
        minor: Number(m[2]),
        patch: Number(m[3]),
        pre: m[4] || undefined,
    };
}
/**
 * Compara duas versões semver. Retorna >0 se a>v, <0 se a<v, 0 se iguais.
 * Prerelease < release (canônico); build metadata é ignorado (canônico).
 */
function compareSemver(a, b) {
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    if (!pa || !pb)
        return 0; // chamada inválida: neutro (caller valida antes)
    const tri = [pa.major - pb.major, pa.minor - pb.minor, pa.patch - pb.patch];
    for (const d of tri) {
        if (d !== 0)
            return d > 0 ? 1 : -1;
    }
    if (pa.pre && pb.pre)
        return pa.pre < pb.pre ? -1 : pa.pre > pb.pre ? 1 : 0;
    if (pa.pre)
        return -1;
    if (pb.pre)
        return 1;
    return 0;
}
/**
 * Subset YAML suportado (declarado na spec §2.1):
 *   key: valor                     — scalar (string crua, 'aspas', "aspas", nº, bool)
 *   key: >                         — folded block (linhas indentadas juntadas com espaço)
 *   key:                           — lista a seguir:
 *     - scalar
 *     - name: x                    — item de objeto com campos indentados
 *         type: number
 *   # comentário no INÍCÇO da linha (fora de valor)
 * Qualquer coisa fora disso é ERRO COM LINHA — o parser não adivinha.
 */
function parseSkillFile(raw) {
    const text = String(raw).replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/);
    // 1) delimitador de abertura: '---' na primeira linha não-vazia
    let start = 0;
    while (start < lines.length && lines[start].trim() === '')
        start++;
    if (start >= lines.length || lines[start].trim() !== '---') {
        return {
            ok: false,
            frontmatterLines: 0,
            error: { line: start + 1, reason: 'arquivo sem frontmatter: a primeira linha deve ser "---"' },
        };
    }
    // 2) fecha no próximo '---' sozinho na linha
    let end = -1;
    for (let i = start + 1; i < lines.length; i++) {
        if (lines[i].trim() === '---') {
            end = i;
            break;
        }
    }
    if (end < 0) {
        return {
            ok: false,
            frontmatterLines: lines.length,
            error: { line: lines.length, reason: 'frontmatter aberto e nunca fechado: falta o "---" de fechamento' },
        };
    }
    const fmLines = lines.slice(start + 1, end);
    const rawBody = lines.slice(end + 1);
    // whitespace final de arquivo é volátil (editores adicionam/removem) —
    // a régua de arquivo de texto: corpo com trimEnd honesto
    const body = rawBody.join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
    // linha real onde o conteúdo do corpo começa (ignora linhas vazias pós-'---')
    let k = 0;
    while (k < rawBody.length && rawBody[k].trim() === '')
        k++;
    const bodyFirstLine = end + 2 + k;
    // 3) parser de linha a linha
    const doc = {};
    let i = 0;
    const docLine = (idx) => start + 2 + idx; // 1-based no arquivo original
    while (i < fmLines.length) {
        const rawLine = fmLines[i];
        const trimmed = rawLine.trim();
        if (trimmed === '' || trimmed.startsWith('#')) {
            i++;
            continue;
        }
        const kv = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(trimmed);
        if (!kv) {
            return {
                ok: false,
                doc,
                frontmatterLines: fmLines.length,
                error: { line: docLine(i), reason: `linha fora do formato "chave: valor": "${trimmed.slice(0, 60)}"` },
            };
        }
        const key = kv[1];
        let rest = kv[2].trim();
        const line = docLine(i);
        // folded block: key: >  (linhas indentadas seguintes juntadas com espaço)
        if (rest === '>') {
            const collected = [];
            i++;
            while (i < fmLines.length && (fmLines[i].trim() === '' || /^[ \t]+\S/.test(fmLines[i]))) {
                if (fmLines[i].trim() !== '')
                    collected.push(fmLines[i].trim());
                i++;
            }
            doc[key] = { value: collected.join(' '), line };
            continue;
        }
        // lista: key: vazio → itens '- ...' nas linhas seguintes (indentadas)
        if (rest === '') {
            const items = [];
            i++;
            while (i < fmLines.length && (fmLines[i].trim() === '' || /^\s+-\s/.test(fmLines[i]))) {
                if (fmLines[i].trim() === '') {
                    i++;
                    continue;
                }
                const itemLine = docLine(i);
                const itemText = fmLines[i].trim().replace(/^-\s+/, '');
                // item de objeto: '- name: x' com campos seguintes INDENTADOS —
                // incluindo campo vazio com LISTA aninhada (ex.: enum:)
                if (/^[A-Za-z][A-Za-z0-9_-]*:\s/.test(itemText) || /^[A-Za-z][A-Za-z0-9_-]*:$/.test(itemText)) {
                    const fields = {};
                    const first = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(itemText);
                    if (first && first[2].trim() !== '')
                        fields[first[1]] = { value: scalar(first[2].trim()), line: itemLine };
                    else if (first) {
                        // o próprio item começou com campo vazio (raro) — lista vem a seguir
                        const subItems = [];
                        i++;
                        while (i < fmLines.length && (fmLines[i].trim() === '' || /^\s+-\s/.test(fmLines[i]))) {
                            if (fmLines[i].trim() !== '')
                                subItems.push({ scalar: scalar(fmLines[i].trim().replace(/^-\s+/, '')), line: docLine(i) });
                            i++;
                        }
                        fields[first[1]] = { value: subItems, line: itemLine };
                    }
                    i++;
                    // consome campos do objeto: linha INDENTADA que é "chave: valor",
                    // "chave:" (vazio → lista aninhada) — para em chave top-level
                    // (sem indentação), em outro item ou em linha fora do formato.
                    while (i < fmLines.length && /^[ \t]+[A-Za-z][A-Za-z0-9_-]*:/.test(fmLines[i])) {
                        const subTrim = fmLines[i].trim();
                        const sub = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(subTrim);
                        if (!sub)
                            break;
                        const subLine = docLine(i);
                        if (sub[2].trim() === '') {
                            // campo vazio → lista aninhada nos itens '- x' seguintes
                            const subItems = [];
                            i++;
                            while (i < fmLines.length && (fmLines[i].trim() === '' || /^\s+-\s/.test(fmLines[i]))) {
                                if (fmLines[i].trim() !== '')
                                    subItems.push({ scalar: scalar(fmLines[i].trim().replace(/^-\s+/, '')), line: docLine(i) });
                                i++;
                            }
                            fields[sub[1]] = { value: subItems, line: subLine };
                        }
                        else {
                            fields[sub[1]] = { value: scalar(sub[2].trim()), line: subLine };
                            i++;
                        }
                    }
                    items.push({ fields, line: itemLine });
                }
                else {
                    items.push({ scalar: scalar(itemText), line: itemLine });
                    i++;
                }
            }
            doc[key] = { value: items, line };
            continue;
        }
        // scalar simples (podia ter comentário no fim — removido com regex de espaço+#)
        const cut = rest.replace(/\s+#.*$/, '').trim();
        doc[key] = { value: scalar(cut), line };
        i++;
    }
    return { ok: true, doc, body, bodyFirstLine, frontmatterLines: fmLines.length };
}
/** Converte texto de scalar YAML → string|number|boolean (cruso e previsível). */
function scalar(s) {
    const t = s.trim();
    if (t === 'true')
        return true;
    if (t === 'false')
        return false;
    if (t !== '' &&
        /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(t) &&
        !(t.startsWith('0') && t.length > 1 && !t.startsWith('0.'))) {
        return Number(t);
    }
    if ((t.startsWith("'") && t.endsWith("'") && t.length >= 2) || (t.startsWith('"') && t.endsWith('"') && t.length >= 2)) {
        return t.slice(1, -1);
    }
    return t;
}
/* ================================================================== */
/* Validador (spec §3.3 — recusas duras + rótulos de suspeita)         */
/* ================================================================== */
/** Valida um arquivo .galaxycut-skill inteiro. Nunca lança. */
function validateSkillPackage(raw, deps) {
    const rejections = [];
    const warnings = [];
    const empty = {
        ok: false,
        rejections,
        warnings,
        stats: {
            frontmatterLines: 0,
            bodyChars: 0,
            relatedToolsKnown: 0,
            relatedToolsUnknown: [],
            paramsCount: 0,
        },
    };
    const parsed = parseSkillFile(raw);
    empty.stats.frontmatterLines = parsed.frontmatterLines;
    if (!parsed.ok || !parsed.doc || parsed.body === undefined) {
        rejections.push({
            field: 'frontmatter',
            line: parsed.error?.line ?? 1,
            reason: parsed.error?.reason ?? 'frontmatter não parseável',
            fix: 'Abra o arquivo num editor de texto: a primeira linha deve ser "---", depois "chave: valor" (uma por linha), e feche com outro "---" antes do corpo markdown.',
        });
        return empty;
    }
    const doc = parsed.doc;
    const body = parsed.body;
    empty.stats.bodyChars = body.length;
    const str = (k) => {
        const v = doc[k]?.value;
        if (typeof v === 'string')
            return v;
        if (typeof v === 'number' || typeof v === 'boolean')
            return String(v);
        return '';
    };
    const lineOf = (k) => doc[k]?.line ?? 1;
    // ---- campos obrigatórios ----
    const id = str('id');
    if (!id) {
        rejections.push({ field: 'id', line: 1, reason: 'campo obrigatório ausente', fix: 'Adicione "id: nome-da-skill" no frontmatter (kebab-case, 3-64 chars).' });
    }
    else if (!exports.SKILL_ID_RE.test(id)) {
        rejections.push({ field: 'id', line: lineOf('id'), reason: `id "${id}" fora da régua kebab-case 3-64`, fix: 'Use kebab-case (minúsculas, dígitos, hífen) — ex.: "hormozi-captions".' });
    }
    const name = str('name');
    if (!name) {
        rejections.push({ field: 'name', line: 1, reason: 'campo obrigatório ausente', fix: 'Adicione "name: Nome legível" no frontmatter.' });
    }
    else if (name.length > exports.SKILL_NAME_MAX) {
        rejections.push({ field: 'name', line: lineOf('name'), reason: `name com ${name.length} chars (teto ${exports.SKILL_NAME_MAX})`, fix: 'Encurte o nome — o catálogo da UI é 1 linha por skill.' });
    }
    const version = str('version');
    if (!version) {
        rejections.push({ field: 'version', line: 1, reason: 'campo obrigatório ausente', fix: 'Adicione "version: 1.0.0" (semver estrito x.y.z).' });
    }
    else if (!parseSemver(version)) {
        rejections.push({ field: 'version', line: lineOf('version'), reason: `"${version}" não é semver estrito`, fix: 'Use o formato exato "MAJOR.MINOR.PATCH" — ex.: "1.2.0".' });
    }
    const category = str('category');
    if (!category) {
        rejections.push({ field: 'category', line: 1, reason: 'campo obrigatório ausente', fix: `Adicione "category:" com um de: ${exports.SKILL_CATEGORIES.join(' | ')}.` });
    }
    else if (!exports.SKILL_CATEGORIES.includes(category)) {
        rejections.push({ field: 'category', line: lineOf('category'), reason: `categoria "${category}" desconhecida`, fix: `Use uma de: ${exports.SKILL_CATEGORIES.join(' | ')} (importadas usam "custom").` });
    }
    const description = str('description');
    if (!description) {
        rejections.push({ field: 'description', line: 1, reason: 'campo obrigatório ausente', fix: 'Adicione "description: >" seguido das linhas indentadas (quando usar + palavras-gatilho).' });
    }
    else if (description.length > exports.SKILL_DESCRIPTION_MAX) {
        rejections.push({ field: 'description', line: lineOf('description'), reason: `description com ${description.length} chars (teto ${exports.SKILL_DESCRIPTION_MAX})`, fix: 'Encurte: a description é a 1 linha do catálogo no system prompt, não a instrução inteira.' });
    }
    // ---- corpo ----
    if (body.length < exports.SKILL_INSTRUCTIONS_MIN) {
        rejections.push({ field: 'instructions', line: (parsed.frontmatterLines ?? 0) + 2, reason: `corpo markdown com ${body.length} chars (mínimo ${exports.SKILL_INSTRUCTIONS_MIN})`, fix: 'O corpo após o "---" de fechamento é a instrução que o agente lê — escreva o procedimento de verdade.' });
    }
    else if (body.length > exports.SKILL_INSTRUCTIONS_MAX) {
        rejections.push({ field: 'instructions', line: (parsed.frontmatterLines ?? 0) + 2, reason: `corpo markdown com ${body.length} chars (teto ${exports.SKILL_INSTRUCTIONS_MAX})`, fix: 'Divida em skills menores: o bloco precisa caber no orçamento de prompt.' });
    }
    // ---- relatedTools contra o registry INJETADO ----
    const relatedTools = [];
    const rt = doc['relatedTools']?.value;
    if (Array.isArray(rt)) {
        for (const item of rt) {
            if ('scalar' in item && typeof item.scalar === 'string' && item.scalar.trim() !== '') {
                relatedTools.push(item.scalar.trim());
            }
            else {
                rejections.push({ field: 'relatedTools', line: item.line, reason: 'item de lista não é nome de tool', fix: 'Cada item deve ser "- nome_da_tool" exatamente como no catálogo (snake_case).' });
            }
        }
    }
    if (relatedTools.length > exports.SKILL_RELATED_TOOLS_MAX) {
        rejections.push({ field: 'relatedTools', line: lineOf('relatedTools'), reason: `${relatedTools.length} tools (teto ${exports.SKILL_RELATED_TOOLS_MAX})`, fix: 'Mantenha o foco: a skill indica as tools centrais dela.' });
    }
    const unknownTools = relatedTools.filter((t) => !deps.knownTools.has(t));
    empty.stats.relatedToolsUnknown = unknownTools;
    empty.stats.relatedToolsKnown = relatedTools.length - unknownTools.length;
    if (unknownTools.length > 0) {
        rejections.push({
            field: 'relatedTools',
            line: lineOf('relatedTools'),
            reason: `tools desconhecidas no registry: ${unknownTools.join(', ')}`,
            fix: `Conferiu a grafia? Tools válidas próximas: ${closestTools(unknownTools, deps.knownTools).join(', ') || '(nenhuma parecida)'}.`,
        });
    }
    // ---- relatedSubAgentRole (opcional, conferido) ----
    const role = str('relatedSubAgentRole');
    if (role && deps.knownSubAgentRoles && !deps.knownSubAgentRoles.has(role)) {
        rejections.push({
            field: 'relatedSubAgentRole',
            line: lineOf('relatedSubAgentRole'),
            reason: `papel "${role}" não existe no subAgentRouter`,
            fix: `Papéis válidos: ${[...deps.knownSubAgentRoles].join(', ')}.`,
        });
    }
    // ---- params (shape do toolsRegistry, spec §4) ----
    const params = [];
    const pv = doc['params']?.value;
    if (Array.isArray(pv)) {
        for (const item of pv) {
            if (!('fields' in item)) {
                rejections.push({ field: 'params', line: item.line, reason: 'param deve ser objeto com name/type/default/description', fix: 'Use "- name: x" seguido de linhas indentadas "type:", "default:", "description:".' });
                continue;
            }
            const f = item.fields;
            const pName = typeof f.name?.value === 'string' ? f.name.value : '';
            const pType = typeof f.type?.value === 'string' ? f.type.value : '';
            const pDesc = typeof f.description?.value === 'string' ? f.description.value : '';
            const pDefault = f.default?.value;
            const pEnumRaw = f.enum?.value;
            if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(pName)) {
                rejections.push({ field: `params.${pName || '(sem nome)'}`, line: f.name?.line ?? item.line, reason: 'nome de param inválido', fix: 'Use identificador simples (letras/dígitos/_-), ex.: "energy".' });
                continue;
            }
            if (!['number', 'string', 'boolean', 'enum'].includes(pType)) {
                rejections.push({ field: `params.${pName}`, line: f.type?.line ?? item.line, reason: `type "${pType}" inválido`, fix: 'Use type: number | string | boolean | enum.' });
                continue;
            }
            if (pDefault === undefined || pDefault === null || pDefault === '') {
                rejections.push({ field: `params.${pName}`, line: item.line, reason: 'default OBRIGATÓRIO (a UI nunca trava por campo vazio — spec §4.1)', fix: 'Adicione "default:" com o valor pré-preenchido.' });
                continue;
            }
            if (pType === 'number' && typeof pDefault !== 'number') {
                rejections.push({ field: `params.${pName}`, line: f.default?.line ?? item.line, reason: 'default de param number deve ser número', fix: 'Ex.: "default: 0.8" (sem aspas).' });
                continue;
            }
            if (pType === 'boolean' && typeof pDefault !== 'boolean') {
                rejections.push({ field: `params.${pName}`, line: f.default?.line ?? item.line, reason: 'default de param boolean deve ser true/false', fix: 'Ex.: "default: true" (sem aspas).' });
                continue;
            }
            if (!pDesc) {
                rejections.push({ field: `params.${pName}`, line: item.line, reason: 'description do param ausente', fix: 'Descreva o que o param faz — aparece no formulário da UI.' });
                continue;
            }
            let enumVals;
            if (pType === 'enum') {
                if (Array.isArray(pEnumRaw)) {
                    enumVals = pEnumRaw
                        .map((e) => ('scalar' in e ? String(e.scalar) : ''))
                        .filter((s) => s !== '');
                }
                if (!enumVals || enumVals.length === 0) {
                    rejections.push({ field: `params.${pName}`, line: item.line, reason: 'param enum exige lista "enum:" com ao menos 1 valor', fix: 'Ex.: linhas indentadas "enum:" com " - leve" / " - padrao" / " - agressivo".' });
                    continue;
                }
                if (!enumVals.includes(String(pDefault))) {
                    rejections.push({ field: `params.${pName}`, line: f.default?.line ?? item.line, reason: `default "${pDefault}" fora do enum`, fix: `Valores aceitos: ${enumVals.join(' | ')}.` });
                    continue;
                }
            }
            params.push({ name: pName, type: pType, default: pDefault, description: pDesc, enum: enumVals });
        }
    }
    if (params.length > exports.SKILL_PARAMS_MAX) {
        rejections.push({ field: 'params', line: lineOf('params'), reason: `${params.length} params (teto ${exports.SKILL_PARAMS_MAX})`, fix: 'Reduza: mais que isso é um formulário, não uma skill.' });
    }
    empty.stats.paramsCount = params.length;
    // ---- galaxycutMin (recusa honesta com as duas versões) ----
    const min = str('galaxycutMin');
    if (min) {
        if (!parseSemver(min)) {
            rejections.push({ field: 'galaxycutMin', line: lineOf('galaxycutMin'), reason: `"${min}" não é semver`, fix: 'Ex.: "galaxycutMin: 1.5.7".' });
        }
        else if (deps.appVersion && parseSemver(deps.appVersion) && compareSemver(deps.appVersion, min) < 0) {
            rejections.push({
                field: 'galaxycutMin',
                line: lineOf('galaxycutMin'),
                reason: `a skill exige app >= ${min} e este app é ${deps.appVersion}`,
                fix: `Atualize o app para ${min}+ ou peça ao autor uma versão compatível (ele declarou o mínimo no frontmatter).`,
            });
        }
    }
    // ---- rótulos de suspeita: injeção no CORPO (com linha real do arquivo) ----
    const bodyOffset = parsed.bodyFirstLine ?? (parsed.frontmatterLines ?? 0) + 2;
    const bodyLines = body.split('\n');
    for (let li = 0; li < bodyLines.length; li++) {
        for (const p of INJECTION_PATTERNS) {
            const m = p.re.exec(bodyLines[li]);
            if (m) {
                warnings.push({
                    kind: 'injection',
                    line: bodyOffset + li,
                    excerpt: m[0].slice(0, 80),
                    note: p.note,
                });
            }
        }
    }
    // e na description (a linha dela no frontmatter)
    const descLine = lineOf('description');
    for (const p of INJECTION_PATTERNS) {
        const m = p.re.exec(description);
        if (m) {
            warnings.push({ kind: 'injection', line: descLine, excerpt: m[0].slice(0, 80), note: p.note });
        }
    }
    if (rejections.length > 0) {
        return empty;
    }
    const skill = {
        id,
        name,
        version,
        category,
        description,
        instructions: body,
        relatedTools,
        params,
        galaxycutMin: min || undefined,
        relatedSubAgentRole: role || undefined,
        tier: 'importada', // o caller oficial sobrescreve quando gera bundles
    };
    return { ok: true, skill, rejections: [], warnings, stats: empty.stats };
}
/** Sugere tools válidas parecidas (levenshtein <= 3) — honest-fail que ensina. */
function closestTools(unknown, known) {
    const out = [];
    for (const u of unknown) {
        let best = '';
        let bestD = Infinity;
        for (const k of known) {
            const d = levenshtein(u, k);
            if (d < bestD) {
                bestD = d;
                best = k;
            }
        }
        if (bestD <= 3)
            out.push(best);
    }
    return [...new Set(out)].slice(0, 4);
}
function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0)
        return n;
    if (n === 0)
        return m;
    let prev = new Array(n + 1);
    let cur = new Array(n + 1);
    for (let j = 0; j <= n; j++)
        prev[j] = j;
    for (let i = 1; i <= m; i++) {
        cur[0] = i;
        for (let j = 1; j <= n; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        }
        [prev, cur] = [cur, prev];
    }
    return prev[n];
}
/* ================================================================== */
/* Placeholder substitution (spec §4.3 — escape-first, único, visível)  */
/* ================================================================== */
/** Escapa valor do usuário contra markdown/HTML (o bloco é markdown). */
function escapeParamValue(v) {
    return v
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/`/g, "'")
        .replace(/\[/g, '(')
        .replace(/\]/g, ')');
}
/**
 * Substitui {{param}} no markdown da skill.
 *   - único passe (o valor substituído NÃO é re-processado);
 *   - valor escapado contra markdown/HTML ANTES;
 *   - param desconhecido NÃO silencia: vira [param desconhecido: nome] VISÍVEL.
 */
function substituteParams(markdown, values, defs) {
    return markdown.replace(/\{\{\s*([a-zA-Z][a-zA-Z0-9_-]*)\s*\}\}/g, (_all, name) => {
        if (Object.prototype.hasOwnProperty.call(values, name)) {
            return escapeParamValue(String(values[name]));
        }
        const hasDefault = defs?.some((d) => d.name === name);
        return hasDefault
            ? `[param sem valor: ${name}]`
            : `[param desconhecido: ${name}]`;
    });
}
/** Extrai os placeholders {{...}} presentes no markdown (para a UI conferir). */
function placeholdersIn(markdown) {
    const out = [];
    const re = /\{\{\s*([a-zA-Z][a-zA-Z0-9_-]*)\s*\}\}/g;
    let m;
    while ((m = re.exec(markdown)) !== null) {
        if (!out.includes(m[1]))
            out.push(m[1]);
    }
    return out;
}
/** Escapa um scalar YAML de uma linha (aspas quando tem ':', '#', etc.). */
function yamlScalar(s) {
    const v = String(s);
    if (v === '' || /[:#\n]/.test(v) || /^[{}\[\]&*!|>%@`]/.test(v) || /^\s|\s$/.test(v)) {
        return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    }
    return v;
}
/**
 * Gera o conteúdo .galaxycut-skill de UMA skill — DETERMINÍSTICO byte a byte
 * (ordem de campos fixa, sem timestamp, sem relógio): mesma entrada,
 * mesma saída, sempre. O round-trip export→import→re-export é a prova
 * rainha do verify (espalda a régua do par docs↔fork do verify-t47).
 */
function exportSkillBundle(skill, appVersion = '1.5.7') {
    const lines = [];
    lines.push('---');
    lines.push(`id: ${yamlScalar(skill.id)}`);
    lines.push(`name: ${yamlScalar(skill.name)}`);
    lines.push(`version: ${skill.version || '1.0.0'}`);
    lines.push(`category: ${yamlScalar(skill.category)}`);
    lines.push(`galaxycutMin: ${appVersion}`);
    // description em folded block — legível no bloco de notas (humano-primeiro).
    // Wrap POR PALAVRAS (nunca corta no meio): a junção folded com espaço no
    // re-import reproduz o texto original exato (idempotente).
    lines.push('description: >');
    const desc = skill.description.replace(/\s+/g, ' ').trim();
    let cur = '';
    for (const word of desc.split(' ')) {
        if (cur === '')
            cur = word;
        else if ((cur + ' ' + word).length <= 78)
            cur += ' ' + word;
        else {
            lines.push(`  ${cur}`);
            cur = word;
        }
    }
    if (cur !== '')
        lines.push(`  ${cur}`);
    if (skill.relatedSubAgentRole) {
        lines.push(`relatedSubAgentRole: ${yamlScalar(skill.relatedSubAgentRole)}`);
    }
    if (skill.relatedTools.length > 0) {
        lines.push('relatedTools:');
        for (const t of skill.relatedTools)
            lines.push(`  - ${yamlScalar(t)}`);
    }
    else {
        lines.push('relatedTools: []');
    }
    if (skill.params && skill.params.length > 0) {
        lines.push('params:');
        for (const p of skill.params) {
            lines.push(`  - name: ${yamlScalar(p.name)}`);
            lines.push(`    type: ${p.type}`);
            lines.push(`    default: ${typeof p.default === 'string' ? yamlScalar(p.default) : String(p.default)}`);
            lines.push(`    description: ${yamlScalar(p.description)}`);
            if (p.enum && p.enum.length > 0) {
                lines.push('    enum:');
                for (const e of p.enum)
                    lines.push(`      - ${yamlScalar(e)}`);
            }
        }
    }
    lines.push('---');
    lines.push('');
    lines.push(skill.instructions.replace(/\s+$/, ''));
    return lines.join('\n') + '\n';
}
/** Gera os bundles de TODAS as skills oficiais (ordem estável da entrada). */
function exportSkillBundles(skills, appVersion = '1.5.7') {
    return skills.map((s) => ({ id: s.id, content: exportSkillBundle(s, appVersion) }));
}
/* ================================================================== */
/* sha256 (checksum de INTEGRIDADE — spec §8.5: não é assinatura)      */
/* ================================================================== */
/**
 * sha256 em TS puro (matemática, zero dependência). É CHECKSUM de
 * integridade: detecta corrupção/re-edição do arquivo; NÃO é assinatura
 * de autenticidade (fronteira declarada na spec §8.5).
 */
const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
function utf8Bytes(s) {
    const out = [];
    for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c < 0x80)
            out.push(c);
        else if (c < 0x800) {
            out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
        }
        else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
            const c2 = s.charCodeAt(i + 1);
            const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
            out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
            i++;
        }
        else {
            out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
        }
    }
    return out;
}
/** sha256 hex string de uma string UTF-8. Determinístico, Node-safe, puro. */
function sha256Hex(input) {
    const msg = utf8Bytes(input);
    const bitLen = msg.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56)
        msg.push(0);
    // comprimento em bits como 8 bytes big-endian (só 32 bits altos/leves — mensagens de skill são pequenas)
    msg.push(0, 0, 0, 0, (bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff);
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);
    for (let off = 0; off < msg.length; off += 64) {
        for (let i = 0; i < 16; i++) {
            w[i] = (msg[off + i * 4] << 24) | (msg[off + i * 4 + 1] << 16) | (msg[off + i * 4 + 2] << 8) | msg[off + i * 4 + 3];
        }
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) >>> 0;
            h = g;
            g = f;
            f = e;
            e = (d + t1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) >>> 0;
        }
        h0 = (h0 + a) >>> 0;
        h1 = (h1 + b) >>> 0;
        h2 = (h2 + c) >>> 0;
        h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0;
        h5 = (h5 + f) >>> 0;
        h6 = (h6 + g) >>> 0;
        h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
}
function rotr(x, n) {
    return ((x >>> n) | (x << (32 - n))) >>> 0;
}
/**
 * Conflito id-igual, versões diferentes: a MAIOR VENCE (com diálogo das duas
 * lado a lado na UI — nunca silencioso). Empate mantém a atual + rótulo.
 */
function resolveVersionConflict(current, incoming) {
    const c = parseSemver(current);
    const i = parseSemver(incoming);
    if (!c || !i) {
        return { action: 'keep-current', winner: 'current', reason: 'versão inválida detectada — mantém a atual por segurança' };
    }
    const cmp = compareSemver(current, incoming);
    if (cmp === 0) {
        return { action: 'equal', winner: 'none', reason: `mesma versão ${incoming} — mantém a atual` };
    }
    if (cmp < 0) {
        return { action: 'replace', winner: 'incoming', reason: `incoming ${incoming} > atual ${current}` };
    }
    return { action: 'keep-current', winner: 'current', reason: `atual ${current} > incoming ${incoming}` };
}
