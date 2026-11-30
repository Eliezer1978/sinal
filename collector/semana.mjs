#!/usr/bin/env node
/**
 * Edição semanal — "O Sinal da Semana".
 *
 * O clipping diário responde "o que saiu hoje?". Esta etapa responde à
 * pergunta de quem lidera: "o que, desta semana, muda uma decisão minha?".
 *
 * Como funciona
 * -------------
 *   1. Lê os dias do acervo que cabem na semana (segunda a domingo, em
 *      Brasília) e junta as matérias pelo id, sem repetir.
 *   2. Tira o ruído que o RSS traz e não é notícia: vagas de emprego,
 *      cotação de ação, ofertas de Black Friday, "print edition".
 *   3. Monta um conjunto de candidatas equilibrado entre Brasil, mundo e
 *      gestão/liderança, e conta em quantos veículos diferentes cada fato
 *      apareceu (a repetição entre veículos é o sinal de "mais comentado").
 *   4. Pede a um modelo que faça o trabalho editorial: escolher o que
 *      importa, juntar o que é o mesmo fato em idiomas diferentes e escrever,
 *      para cada assunto, o que aconteceu, por que importa e que pergunta
 *      levar ao time. O modelo só pode citar ids que recebeu; o código
 *      resolve cada id em veículo e link reais. Item sem fonte é descartado.
 *   5. Monta o texto pronto para colar no WhatsApp a partir da estrutura
 *      (não do modelo), para ele nunca sair diferente da edição do site.
 *
 * Sem chave de API o arquivo não quebra: publica um RASCUNHO com as matérias
 * mais fortes de cada bloco, sem a análise. O site avisa que é rascunho.
 *
 * Saída:
 *   site/data/semanas/AAAA-Www.json   a edição
 *   site/data/semanas/indice.json     lista das edições, da mais nova à mais antiga
 */

import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokens, clusterItems } from './cluster.mjs';
import { DATA, DIAS } from './saida.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SEMANAS = process.env.SEMANAS_DIR || join(DATA, 'semanas');
const FEEDS = process.env.FEEDS_FILE || join(__dirname, 'feeds.json');
const TOPICS = join(__dirname, 'topics.json');

const API_KEY = process.env.ANTHROPIC_API_KEY;
const API = process.env.ANTHROPIC_API_BASE || 'https://api.anthropic.com/v1';
const VERSION = '2023-06-01';
const SITE_URL = (process.env.SITE_URL || 'https://eliezer1978.github.io/sinal/').replace(/\/?$/, '/');

const CFG = {
  candidatas: int(process.env.SEMANA_CANDIDATAS, 150),
  porFonte: int(process.env.SEMANA_POR_FONTE, 6),
  model: process.env.SEMANA_MODEL || process.env.BRIEFING_MODEL || '',
  maxTokens: int(process.env.SEMANA_MAX_TOKENS, 9000),
};

function int(v, d) { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? n : d; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- calendário

/** Data (AAAA-MM-DD) → objeto Date ao meio-dia UTC, para a conta de dias não tropeçar em fuso. */
const dia = (iso) => new Date(`${iso}T12:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
const somaDias = (s, n) => iso(new Date(dia(s).getTime() + n * 86400000));
const hojeBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** Semana ISO: a que contém a quinta-feira da data. */
export function semanaISO(s) {
  const d = dia(s);
  const dow = (d.getUTCDay() + 6) % 7;                 // segunda = 0
  const quinta = new Date(d.getTime() + (3 - dow) * 86400000);
  const ano = quinta.getUTCFullYear();
  const jan1 = new Date(Date.UTC(ano, 0, 1, 12));
  const n = Math.floor((quinta - jan1) / 86400000 / 7) + 1;
  return `${ano}-W${String(n).padStart(2, '0')}`;
}

/**
 * O fim padrão é o domingo mais recente que já acabou ou é hoje. Rodar numa
 * segunda de manhã (o agendador do GitHub atrasa) fecha a semana que passou,
 * e rodar no domingo à noite fecha a semana corrente.
 */
export function fimPadrao(hoje = hojeBR()) {
  const dow = dia(hoje).getUTCDay();                    // domingo = 0
  return somaDias(hoje, -dow);
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function rotuloPeriodo(de, ate) {
  const [a1, m1, d1] = de.split('-').map(Number);
  const [a2, m2, d2] = ate.split('-').map(Number);
  if (m1 === m2 && a1 === a2) return `${d1} a ${d2} de ${MESES[m2 - 1]}`;
  return `${d1} ${MESES[m1 - 1]} a ${d2} ${MESES[m2 - 1]}`;
}

// ---------------------------------------------------------------- arquivos

async function lerJson(caminho, padrao) {
  try { return JSON.parse(await readFile(caminho, 'utf8')); } catch { return padrao; }
}

async function lerSemana(de, ate) {
  let arquivos = [];
  try { arquivos = (await readdir(DIAS)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)); } catch { /* sem acervo */ }
  const vistos = new Map();
  const diasLidos = [];
  for (const f of arquivos.sort()) {
    const d = f.slice(0, 10);
    if (d < de || d > ate) continue;
    const json = await lerJson(join(DIAS, f), null);
    if (!json || !Array.isArray(json.itens)) continue;
    diasLidos.push(d);
    for (const it of json.itens) {
      const antigo = vistos.get(it.id);
      // a mesma matéria aparece em vários dias; vale a de melhor pontuação,
      // preferindo a que já tem tradução
      if (!antigo || (it.title_pt && !antigo.title_pt) || (it.score || 0) > (antigo.score || 0)) {
        vistos.set(it.id, { ...it, _dia: d });
      }
    }
  }
  return { itens: [...vistos.values()], dias: diasLidos };
}

// ---------------------------------------------------------------- ruído

// O RSS traz muita coisa que não é notícia. Cada regra existe porque apareceu
// de verdade no acervo.
const RUIDO = [
  /\b(stock price|share price|stock quote)\b/i,
  /\bprint edition\b/i,
  /\bmarket talk\b/i,
  /\b(tech, media (&|and) telecom )?roundup\b/i,
  /\bblack friday\b.*\b(deals?|sale|picks|ofertas|promo)/i,
  /\b(deals?|sale|ofertas)\b.*\bblack friday\b/i,
  /\bcyber monday\b/i,
  /\|\s*(pan india|engineering|bengaluru|hyderabad|ahmedabad|mumbai|gurugram|chennai|pune)\b/i,
  /^(senior|lead|principal|staff)?\s*(consultant|associate|analyst|manager|developer)\s*\|/i,
  /\b(horoscopo|horóscopo|palpites|resultado da (mega|quina|lotof))/i,
  /\b(crossword|wordle|sudoku|palavras cruzadas)\b/i,
  /^[-–—\s]*(deloitte|ey|pwc|kpmg)\s*$/i,
];
export const ehRuido = (it) => {
  const t = (it.title || '').trim();
  if (t.length < 18) return true;                       // "- Deloitte", títulos soltos
  return RUIDO.some((r) => r.test(t));
};

// ---------------------------------------------------------------- candidatas

const TEMAS_GENTE = new Set(['futuro-trabalho', 'lideranca-gestao', 'dei-equidade', 'performance-humana', 'educacao-aprendizagem']);

async function montarCandidatas(itens, fontes) {
  const meta = new Map(fontes.map((s) => [s.id, s]));
  const limpas = itens.filter((it) => !ehRuido(it) && meta.has(it.sourceId));

  // Quantos veículos DIFERENTES cobriram o mesmo fato. O clusterSize do
  // coletor conta matérias, não veículos: uma agência com 30 despachos sobre a
  // mesma notícia parecia "cobertura de 30". Aqui o que vale é a variedade.
  const vista = limpas.map((it) => ({ _tokens: tokens(it.title_pt || it.title), ts: it.ts }));
  const grupos = clusterItems(vista, { maxHoursApart: 96, minScore: 0.6, minShared: 3 });
  const veiculos = new Map();                            // id → nº de veículos distintos
  for (const g of grupos) {
    const set = new Set(g.map((i) => limpas[i].sourceId));
    for (const i of g) veiculos.set(limpas[i].id, set.size);
  }

  const pontuadas = limpas.map((it) => {
    const m = meta.get(it.sourceId);
    const gente = (it.topics || []).filter((t) => TEMAS_GENTE.has(t)).length;
    const cobertura = Math.min(1, ((veiculos.get(it.id) || 1) - 1) / 3);
    const alsoIn = new Set([it.sourceId, ...(it.alsoIn || []).map((a) => a.sourceId)]);
    const coberturaColetor = Math.min(1, (alsoIn.size - 1) / 3);
    const peso =
      0.34 * (it.score || 0) +
      0.30 * Math.max(cobertura, coberturaColetor) +
      0.20 * (m.weight || 0.7) +
      0.16 * Math.min(1, gente / 2);
    return {
      it, m, peso,
      veiculos: Math.max(veiculos.get(it.id) || 1, alsoIn.size),
      regiao: m.lang === 'pt' ? 'br' : 'int',
      gente: gente > 0 && ['gestao', 'consultorias', 'multilateral', 'ensaio'].includes(m.group),
    };
  });

  // Equilíbrio: sem reserva, as fontes em inglês (a maioria) engolem o Brasil
  // e a gestão, que o público desta edição mais precisa.
  const quota = { br: 0.38, int: 0.40, gente: 0.22 };
  const total = CFG.candidatas;
  const escolhidas = new Map();
  const porFonte = new Map();
  const tentar = (p) => {
    if (escolhidas.has(p.it.id)) return false;
    if ((porFonte.get(p.it.sourceId) || 0) >= CFG.porFonte) return false;
    escolhidas.set(p.it.id, p);
    porFonte.set(p.it.sourceId, (porFonte.get(p.it.sourceId) || 0) + 1);
    return true;
  };
  const ordenar = (a, b) => b.peso - a.peso;
  const fatias = [
    ['gente', pontuadas.filter((p) => p.gente).sort(ordenar), Math.round(total * quota.gente)],
    ['br',    pontuadas.filter((p) => p.regiao === 'br' && !p.gente).sort(ordenar), Math.round(total * quota.br)],
    ['int',   pontuadas.filter((p) => p.regiao === 'int' && !p.gente).sort(ordenar), Math.round(total * quota.int)],
  ];
  for (const [, lista, n] of fatias) {
    let c = 0;
    for (const p of lista) { if (c >= n) break; if (tentar(p)) c++; }
  }
  return [...escolhidas.values()].sort(ordenar);
}

// ---------------------------------------------------------------- IA

async function callApi(path, init = {}, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    if (i > 0) await sleep(1500 * Math.pow(2, i - 1) + Math.random() * 500);
    try {
      const res = await fetch(`${API}${path}`, {
        ...init,
        headers: { 'x-api-key': API_KEY, 'anthropic-version': VERSION, 'content-type': 'application/json', ...(init.headers || {}) },
      });
      if (res.status === 429 || res.status >= 500) { lastErr = `HTTP ${res.status}`; continue; }
      const body = await res.json();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${body?.error?.message || JSON.stringify(body).slice(0, 300)}`);
      return body;
    } catch (e) {
      lastErr = e.message || String(e);
      if (!/HTTP (429|5\d\d)/.test(lastErr) && i >= 1) throw e;
    }
  }
  throw new Error(lastErr);
}

async function escolherModelos() {
  if (CFG.model) return [CFG.model];
  let ids = [];
  try { ids = ((await callApi('/models?limit=100', { method: 'GET' }, 2)).data || []).map((m) => m.id); }
  catch (e) { console.log(`  aviso: não consegui listar modelos (${e.message})`); }
  // versão datada primeiro: o apelido pode constar na lista e recusar a chamada
  const novo = (tipo) => {
    const c = ids.filter((id) => id.includes(tipo));
    const d = c.filter((id) => /-\d{8}$/.test(id));
    return (d.length ? d : c).sort().reverse()[0] || null;
  };
  return [...new Set([novo('sonnet'), novo('opus'), novo('haiku'), 'claude-sonnet-4-5'].filter(Boolean))].slice(0, 3);
}

const textOf = (msg) => (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
function parseJson(texto) {
  const t = String(texto).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < 0) throw new Error('resposta sem JSON');
  return JSON.parse(t.slice(a, b + 1));
}

export const BLOCOS = [
  { id: 'brasil', titulo: 'Brasil que move negócios', icone: '🇧🇷', n: 3 },
  { id: 'mundo',  titulo: 'Mundo que chega aqui',     icone: '🌍', n: 3 },
  { id: 'gente',  titulo: 'Gente e liderança',        icone: '👥', n: 3 },
  { id: 'radar',  titulo: 'Radar da semana',          icone: '🔭', n: 2 },
];

function sistema(periodo) {
  return `Você é o editor-chefe de uma edição semanal, escrita em português do Brasil, para uma comunidade de lideranças médias e altas: gerentes, diretores, vice-presidentes, conselheiros e quem forma líderes. Eles não têm tempo de ler dez veículos. Precisam saber o que, nesta semana (${periodo}), muda uma decisão de quem lidera.

Você recebe candidatas já filtradas, de veículos nacionais e internacionais, com um id e a contagem de veículos que cobriram o mesmo fato ("veiculos"). Manchetes estrangeiras podem estar em inglês ou espanhol; trate-as pelo sentido, e escreva tudo em português.

Seu trabalho:
1. Escolher o que importa. Muito comentado e importante não são a mesma coisa. Uma notícia entra se (a) afeta estratégia, mercado, regulação ou risco de negócio, ou (b) afeta pessoas, cultura, talento ou o jeito de liderar, ou (c) vai chegar à mesa do conselho ou do comitê nas próximas semanas. Fofoca, esporte, entretenimento e promoções ficam de fora, a menos que virem pauta de liderança.
2. Juntar o que é o mesmo fato em manchetes e idiomas diferentes num único assunto, listando todos os ids que o sustentam.
3. Para cada assunto, escrever três coisas:
   - "aconteceu": o fato, em uma ou duas frases curtas. Só o que está nas manchetes e resumos recebidos.
   - "importa": por que isso importa para quem lidera, em uma ou duas frases. Seja concreto: o que muda numa decisão, num risco, num time. Se a ligação com liderança for indireta, diga isso em vez de forçar.
   - "pergunta": uma pergunta que o líder pode levar ao seu time ou ao seu comitê. Deve abrir conversa, não ter resposta de sim ou não.
4. Terminar com um caminho. Em "caminho", escreva duas ou três frases que apontem uma direção prática para a liderança a partir do que a semana mostrou, com esperança fundamentada: o que dá para fazer, não só o que preocupa.

Regras que não se negociam:
- Não invente fato, número, citação ou causa que não esteja nas manchetes e resumos. Se não souber, não afirme.
- Use somente ids que recebeu, exatamente como vieram. Todo assunto precisa de pelo menos um id. Prefira ids de veículos diferentes quando houver.
- Se um assunto repousa em uma única fonte, escreva "aconteceu" de forma que isso fique claro ("segundo o veículo X") e não o trate como consenso.
- Distinga fato de análise. Opinião de colunista é opinião.
- Frases curtas, voz ativa. Sem jargão de consultoria, sem "num mundo cada vez mais".
- Se a semana foi fraca num bloco, entregue menos itens em vez de encher.

Blocos e quantidade de assuntos (no máximo):
- "brasil": ${BLOCOS[0].n} — economia, política econômica, regulação e mercado no Brasil.
- "mundo": ${BLOCOS[1].n} — geopolítica, comércio e tecnologia com efeito em organizações.
- "gente": ${BLOCOS[2].n} — trabalho, talento, cultura, saúde mental, diversidade, aprendizagem e práticas de gestão.
- "radar": ${BLOCOS[3].n} — sinais ainda fracos que podem virar pauta. Aqui "importa" explica por que vale acompanhar.

Devolva SOMENTE um objeto JSON, sem cerca de código:
{
  "manchete": "uma frase que resume a semana, até 90 caracteres",
  "abertura": "dois ou três períodos situando a semana",
  "blocos": [
    {"id":"brasil","itens":[{"titulo":"curto e direto","aconteceu":"...","importa":"...","pergunta":"...","ids":["..."]}]},
    {"id":"mundo","itens":[]},
    {"id":"gente","itens":[]},
    {"id":"radar","itens":[]}
  ],
  "caminho": "duas ou três frases"
}`;
}

async function pedirEdicao(candidatas, periodo, modelo) {
  const digest = candidatas.map((p) => ({
    id: p.it.id,
    veiculo: p.m.name,
    origem: p.regiao === 'br' ? 'Brasil' : 'internacional',
    veiculos: p.veiculos > 1 ? p.veiculos : undefined,
    titulo: p.it.title_pt || p.it.title,
    resumo: (p.it.summary_pt || p.it.summary || '').replace(/\s+/g, ' ').slice(0, 260) || undefined,
  }));
  const res = await callApi('/messages', {
    method: 'POST',
    body: JSON.stringify({
      model: modelo,
      max_tokens: CFG.maxTokens,
      temperature: 0.3,
      system: sistema(periodo),
      messages: [{ role: 'user', content: `Candidatas da semana (${periodo}):\n\n${JSON.stringify(digest)}` }],
    }),
  });
  return { edicao: parseJson(textOf(res)), usage: res.usage };
}

// ---------------------------------------------------------------- montagem

function fonteDe(p) {
  return { nome: p.m.name, url: p.it.url, titulo: (p.it.title_pt || p.it.title || '').slice(0, 160) };
}

/** Um link por veículo, na ordem de chegada. Cinco links da mesma agência não são cinco fontes. */
export function umPorVeiculo(fontes, max = 6) {
  const vistos = new Set();
  const out = [];
  for (const f of fontes) {
    if (!f || !f.nome || vistos.has(f.nome)) continue;
    vistos.add(f.nome);
    out.push(f);
    if (out.length >= max) break;
  }
  return out;
}

/** Resolve ids em veículo e link reais. Item que sobra sem fonte é descartado. */
export function resolverEdicao(bruta, candidatas) {
  const porId = new Map(candidatas.map((p) => [p.it.id, p]));
  const descartes = [];
  const blocos = BLOCOS.map((def) => {
    const origem = (bruta.blocos || []).find((b) => b && b.id === def.id);
    const itens = [];
    for (const it of (origem?.itens || []).slice(0, def.n)) {
      if (!it || !it.titulo || !it.aconteceu) continue;
      const vistos = new Set();
      const fontes = [];
      for (const id of Array.isArray(it.ids) ? it.ids : []) {
        const p = porId.get(id);
        if (!p || vistos.has(p.it.url)) continue;
        vistos.add(p.it.url);
        fontes.push(fonteDe(p));
        // matérias do mesmo fato que o coletor já tinha agrupado
        for (const a of p.it.alsoIn || []) {
          if (!a?.url || vistos.has(a.url) || fontes.length >= 6) continue;
          vistos.add(a.url);
          fontes.push({ nome: a.source || a.sourceId, url: a.url, titulo: String(a.title || '').slice(0, 160) });
        }
      }
      const unicas = umPorVeiculo(fontes);
      if (!unicas.length) { descartes.push(it.titulo); continue; }
      itens.push({
        titulo: String(it.titulo).trim(),
        aconteceu: String(it.aconteceu).trim(),
        importa: it.importa ? String(it.importa).trim() : null,
        pergunta: it.pergunta ? String(it.pergunta).trim() : null,
        fontes: unicas,
        fonteUnica: unicas.length < 2,
      });
    }
    return { id: def.id, titulo: def.titulo, icone: def.icone, itens };
  });
  return { blocos, descartes };
}

/** Sem IA: as matérias mais fortes de cada bloco, sem análise. */
export function rascunho(candidatas) {
  const usadas = new Set();
  const pega = (filtro, n) => {
    const out = [];
    for (const p of candidatas) {
      if (out.length >= n) break;
      if (usadas.has(p.it.id) || !filtro(p)) continue;
      usadas.add(p.it.id);
      const fontes = umPorVeiculo([fonteDe(p), ...(p.it.alsoIn || []).map((a) => ({ nome: a.source || a.sourceId, url: a.url, titulo: String(a.title || '').slice(0, 160) }))]);
      out.push({
        titulo: (p.it.title_pt || p.it.title).trim(),
        aconteceu: corta(p.it.summary_pt || p.it.summary || '', 230) || null,
        importa: null,
        pergunta: null,
        fontes,
        fonteUnica: fontes.length < 2,
      });
    }
    return out;
  };
  const sel = {
    brasil: pega((p) => p.regiao === 'br' && !p.gente, BLOCOS[0].n),
    mundo:  pega((p) => p.regiao === 'int' && !p.gente, BLOCOS[1].n),
    gente:  pega((p) => p.gente, BLOCOS[2].n),
    radar:  pega(() => true, BLOCOS[3].n),
  };
  return BLOCOS.map((b) => ({ id: b.id, titulo: b.titulo, icone: b.icone, itens: sel[b.id] }));
}

// ---------------------------------------------------------------- WhatsApp

function corta(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const c = t.slice(0, n - 1);
  return c.slice(0, Math.max(c.lastIndexOf(' '), n - 30)).replace(/[,;:.\s]+$/, '') + '…';
}
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'];

/**
 * Texto para colar no WhatsApp. Sai da estrutura da edição, nunca do modelo,
 * para site e mensagem não divergirem. Formatação do WhatsApp: *negrito*, _itálico_.
 * Cada destaque: título, uma linha de "por que importa" e os veículos citados.
 */
export function textoWhatsApp(ed) {
  const L = [];
  L.push(`*📡 SINAL DA SEMANA* · ${ed.periodo.rotulo}`);
  if (ed.manchete) L.push(`_${corta(ed.manchete, 120)}_`);
  let n = 0;
  for (const b of ed.blocos) {
    const itens = b.itens.slice(0, b.id === 'radar' ? 1 : 2);
    if (!itens.length) continue;
    L.push('', `*${b.icone} ${b.titulo}*`);
    for (const it of itens) {
      const veic = [...new Set(it.fontes.map((f) => f.nome))].slice(0, 3).join(', ');
      L.push(`${NUM[n++] || '▪️'} *${corta(it.titulo, 90)}*`);
      const linha = corta(it.importa || it.aconteceu, 170);
      if (linha || veic) L.push((linha ? linha + ' ' : '') + (veic ? `_(${veic})_` : ''));
    }
  }
  const pergunta = ed.blocos.flatMap((b) => b.itens).find((i) => i.pergunta)?.pergunta;
  if (pergunta) L.push('', `*Para levar ao seu time:* ${corta(pergunta, 200)}`);
  if (ed.caminho) L.push('', `*Um caminho:* ${corta(ed.caminho, 260)}`);
  L.push('', `Edição completa, com todas as fontes e links:`, `${SITE_URL}#semana=${ed.semana}`);
  return L.join('\n');
}

// ---------------------------------------------------------------- principal

export async function main() {
  const t0 = Date.now();
  const ate = process.env.SEMANA_FIM || fimPadrao();
  const de = somaDias(ate, -6);
  const semana = semanaISO(ate);
  const periodo = { de, ate, rotulo: rotuloPeriodo(de, ate) };
  console.log(`→ edição ${semana}: ${de} a ${ate}`);

  // Os disparos agendados são redundantes de propósito (o agendador do GitHub
  // atrasa). O primeiro que rodar faz o trabalho; os outros saem aqui, sem API.
  if (process.env.SEMANA_SO_SE_FALTAR) {
    const feita = await lerJson(join(SEMANAS, `${semana}.json`), null);
    if (feita && feita.modo === 'ia') {
      console.log(`→ ${semana} já foi publicada com IA; nada a fazer.`);
      return;
    }
  }

  const feeds = await lerJson(FEEDS, { sources: [] });
  const { itens, dias } = await lerSemana(de, ate);
  if (!itens.length) {
    console.log('✗ nenhum dia do acervo dentro da semana; nada a publicar.');
    return;
  }
  console.log(`→ ${itens.length} matérias únicas em ${dias.length} dia(s) do acervo`);

  const candidatas = await montarCandidatas(itens, feeds.sources);
  console.log(`→ ${candidatas.length} candidatas depois do filtro de ruído e do equilíbrio`);

  let blocos, manchete = null, abertura = null, caminho = null, modo = 'rascunho', modelo = null, usage = null, erro = null, descartes = [];

  if (API_KEY) {
    const modelos = await escolherModelos();
    const erros = [];
    for (const m of modelos) {
      try {
        const { edicao, usage: u } = await pedirEdicao(candidatas, periodo.rotulo, m);
        const r = resolverEdicao(edicao, candidatas);
        const total = r.blocos.reduce((s, b) => s + b.itens.length, 0);
        if (total < 4) throw new Error(`só ${total} assunto(s) com fonte válida`);
        blocos = r.blocos; descartes = r.descartes;
        manchete = edicao.manchete ? String(edicao.manchete).trim() : null;
        abertura = edicao.abertura ? String(edicao.abertura).trim() : null;
        caminho = edicao.caminho ? String(edicao.caminho).trim() : null;
        modo = 'ia'; modelo = m; usage = u || null;
        console.log(`→ edição escrita com ${m}: "${manchete}"`);
        if (descartes.length) console.log(`  ${descartes.length} assunto(s) descartado(s) por falta de fonte válida`);
        break;
      } catch (e) {
        erros.push(`${m}: ${e.message}`);
        console.log(`✗ falhou com ${m}: ${e.message}`);
      }
    }
    if (modo !== 'ia') erro = erros.join(' | ');
  } else {
    erro = 'ANTHROPIC_API_KEY ausente';
  }

  if (modo !== 'ia') {
    blocos = rascunho(candidatas);
    console.log(`→ publicando RASCUNHO (${erro}).`);
  }

  const edicao = {
    semana,
    periodo,
    geradoEm: new Date().toISOString(),
    modo,
    modelo: modelo || undefined,
    erro: erro || undefined,
    manchete, abertura, caminho,
    blocos,
    estatisticas: {
      materiasNaSemana: itens.length,
      candidatas: candidatas.length,
      veiculos: new Set(itens.map((i) => i.sourceId)).size,
      dias: dias.length,
      fontesCitadas: new Set(blocos.flatMap((b) => b.itens.flatMap((i) => i.fontes.map((f) => f.nome)))).size,
    },
    uso: usage || undefined,
  };
  edicao.whatsapp = textoWhatsApp(edicao);

  await mkdir(SEMANAS, { recursive: true });
  await writeFile(join(SEMANAS, `${semana}.json`), JSON.stringify(edicao), 'utf8');

  // índice, da mais nova para a mais antiga
  const arquivos = (await readdir(SEMANAS)).filter((f) => /^\d{4}-W\d{2}\.json$/.test(f)).sort().reverse();
  const lista = [];
  for (const f of arquivos) {
    const e = await lerJson(join(SEMANAS, f), null);
    if (e) lista.push({ semana: e.semana, rotulo: e.periodo?.rotulo, manchete: e.manchete || null, modo: e.modo });
  }
  await writeFile(join(SEMANAS, 'indice.json'), JSON.stringify({ atualizadoEm: edicao.geradoEm, semanas: lista }), 'utf8');

  const n = blocos.reduce((s, b) => s + b.itens.length, 0);
  console.log(`✓ ${semana} publicada em ${((Date.now() - t0) / 1000).toFixed(1)}s — ${n} assunto(s), ${edicao.estatisticas.fontesCitadas} veículo(s) citado(s), modo ${modo}`);
}

const executadoDireto = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (executadoDireto) {
  main().catch((e) => {
    console.error('edição semanal falhou:', e.message);
    process.exit(0);   // nunca derruba o fluxo diário
  });
}
