#!/usr/bin/env node
/**
 * Roda semana.mjs com a API da Anthropic simulada.
 *
 * O modelo falso devolve de propósito uma resposta "suja": JSON dentro de cerca
 * de código, um id que não existe e um assunto que só tem ids inventados. O
 * teste confere que o código resolve ids em links reais e descarta o que não
 * tem fonte.
 *
 * MODO=falha faz a API responder erro, para testar o rascunho de reserva.
 */
const real = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
  if (u.includes('/models')) return json({ data: [{ id: 'claude-sonnet-4-5-20250929' }] });
  if (u.includes('/messages')) {
    if (process.env.MODO === 'falha') return json({ error: { message: 'simulado' } }, 400);
    const body = JSON.parse(init.body);
    const texto = body.messages[0].content;
    const digest = JSON.parse(texto.slice(texto.indexOf('['), texto.lastIndexOf(']') + 1));
    const br = digest.filter((d) => d.origem === 'Brasil').map((d) => d.id);
    const int = digest.filter((d) => d.origem !== 'Brasil').map((d) => d.id);
    const item = (t, ids) => ({ titulo: t, aconteceu: 'Fato simulado.', importa: 'Importa porque é um teste.', pergunta: 'E se for de verdade?', ids });
    const edicao = {
      manchete: 'Semana de teste',
      abertura: 'Abertura simulada.',
      blocos: [
        { id: 'brasil', itens: [item('Brasil 1', [br[0], br[1], 'id-que-nao-existe']), item('Brasil sem fonte', ['fantasma-1', 'fantasma-2'])] },
        { id: 'mundo',  itens: [item('Mundo 1', [int[0], int[1]]), item('Mundo 2', [int[2]])] },
        { id: 'gente',  itens: [item('Gente 1', [int[3]]), item('Gente 2', [br[2]])] },
        { id: 'radar',  itens: [item('Radar 1', [int[4]])] },
      ],
      caminho: 'Um caminho simulado, com esperança.',
    };
    return json({ content: [{ type: 'text', text: '```json\n' + JSON.stringify(edicao) + '\n```' }], usage: { input_tokens: 10, output_tokens: 10 } });
  }
  return real(url, init);
};
const { main } = await import('../collector/semana.mjs');
await main();
