# Sinal

Um clipping diário próprio. Todo dia às 6h da manhã, um robô do GitHub visita
os feeds oficiais de cerca de 80 seções de veículos nacionais e internacionais,
junta o que saiu, descarta repetição, agrupa as matérias que tratam do mesmo
fato, classifica tudo em 12 temas, traduz o que veio de fora e publica uma
página onde você escolhe, na hora, quais temas e quais fontes quer ver.

O site é estático. Não há servidor, não há banco de dados, não há chave de API
no navegador. É um arquivo JSON e três arquivos de front-end.

**No ar em:** <https://eliezer1978.github.io/sinal/>

---

## Publicar pela primeira vez

*(Já feito. Fica registrado para o caso de você precisar recriar tudo do zero,
ou montar uma segunda edição com outro recorte de fontes.)*

São seis passos. Leva por volta de quinze minutos, e depois disso nunca mais.

### 1. Criar o repositório

Crie um repositório novo no GitHub — pode ser privado, o GitHub Pages funciona
igual em conta paga e é gratuito em repositório público. Depois, na pasta deste
projeto:

```bash
git init
git add .
git commit -m "Sinal: primeira versão"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/sinal.git
git push -u origin main
```

### 2. Ligar o GitHub Pages

No repositório: **Settings → Pages → Source** e escolha **GitHub Actions**.
Não escolha "Deploy from a branch" — o fluxo aqui publica via Actions.

### 3. Dar permissão de escrita ao robô

**Settings → Actions → General**, role até **Workflow permissions** e marque
**Read and write permissions**. É isso que permite ao robô guardar a edição do
dia no repositório, para que o site continue no ar mesmo se uma coleta falhar.

### 4. Guardar a chave da API (opcional, mas é o que traz a tradução)

**Settings → Secrets and variables → Actions → New repository secret**

- Nome: `ANTHROPIC_API_KEY`
- Valor: sua chave, obtida em <https://console.anthropic.com>

Sem essa chave o site funciona normalmente — só que as matérias estrangeiras
aparecem no idioma original e não há análise do dia. Nada quebra.

### 5. Rodar a primeira coleta na mão

Aba **Actions → Coleta diária → Run workflow**. A primeira execução leva de dois
a quatro minutos. Ao final, o resumo da execução mostra quantas matérias
entraram e quais fontes não responderam.

### 6. Abrir o site

`https://SEU-USUARIO.github.io/sinal/`

A partir daí ele se atualiza sozinho todo dia às 6h.

---

## O que fazer quando alguma coisa não funcionar

**Nenhuma fonte respondeu.** Quase sempre é a permissão do passo 3 ou a chave
do passo 4 com nome errado. O resumo da execução em Actions diz qual foi o erro
de cada fonte, uma por uma.

**Algumas fontes falham sempre.** Normal, e previsto. Veículos mudam o endereço
do feed sem avisar e alguns bloqueiam robôs. Abra `collector/feeds.json`,
localize a fonte pelo `id` e conserte a URL — ou troque o tipo para `gnews`
(explicado adiante), que quase sempre funciona. Uma fonte quebrada nunca derruba
a coleta: ela aparece marcada em "Situação das fontes", no rodapé do site.

**Uma fonte responde mas não traz nada.** É o caso mais traiçoeiro: parece
saudável no painel e some da página sem explicação. O resumo de cada execução em
Actions traz uma tabela "Responderam sem trazer nada" com três colunas que
identificam a causa:

- *itens no feed = 0* e um trecho de XML na última coluna: o feed mudou de
  formato ou a busca no Google Notícias não achou nada. Foi assim que
  descobrimos que a HBR publica Atom com prefixo de namespace (`<ns6:feed>`) e
  que o WSJ abandonou seus feeds, que ainda respondem com conteúdo de 2025.
- *itens no feed > 0* e todos fora da janela: a fonte publica mais devagar do
  que a janela dela permite. Aumente o `window` dessa fonte.

**Fontes que já foram trocadas por esse motivo.** A AFP não tem feed público nem
aparece indexada por domínio próprio no Google Notícias; no lugar dela entrou a
**France 24**, principal redação de língua inglesa que publica o fio da AFP. A
**HR Brew** saiu: não tem feed próprio nem indexação, e a HR Dive cobre o mesmo
terreno. **WSJ, Quartz, Fórum Econômico Mundial** passaram a ser buscados via
Google Notícias porque seus feeds diretos estão mortos ou bloqueiam robôs.

**O site diz "Ainda não há edição publicada".** Falta rodar o passo 5.

**A página não atualiza no horário.** O GitHub agenda em UTC e não segue horário
de verão. O `cron: '0 9 * * *'` do arquivo `.github/workflows/coleta.yml`
equivale a 6h de Brasília enquanto o Brasil estiver em UTC−3. Se o horário de
verão voltar, troque para `'0 8 * * *'`. Vale saber também que o agendador do
GitHub atrasa alguns minutos em horários de pico — não é defeito.

---

## O acervo de 30 dias

Cada coleta grava a edição em `site/data/dias/AAAA-MM-DD.json` e atualiza
`site/data/indice.json`. O site abre com `latest.json` — instantâneo — e busca
os arquivos de dia que o período pedir, em segundo plano. Por padrão são os
últimos 7 dias; o seletor de período vai até 30.

Um mesmo link aparece em vários arquivos de dia, porque as janelas de coleta se
sobrepõem. O site junta tudo pelo `id`, que é derivado do endereço da matéria e
por isso **não muda de um dia para o outro**. É essa estabilidade que permite que
um favorito marcado hoje continue sendo o mesmo favorito daqui a três semanas.

O `prune.mjs` apaga os dias além de 30 e reconstrói o índice. O repositório
cresce cerca de 350 KB por dia de histórico do git; em um ano fica na casa de
100 MB, bem dentro do que o GitHub comporta.

---

## Favoritos, descartes e fontes esquecidas

Três ações aparecem em cada matéria. Tudo o que você marca fica **neste
aparelho**, no armazenamento do navegador. Nada disso sai daqui: não há conta,
não há servidor, ninguém mais vê.

**Favoritar** guarda uma cópia própria da matéria — título, resumo, fonte, link
e data. Por isso o favorito sobrevive à poda do acervo: mesmo quando o dia sai
dos 30, a matéria continua na sua lista. Só sai se você desmarcar.

**Descartar** pergunta o motivo, e o motivo tem consequência:

| Motivo | O que o site faz |
|---|---|
| Não tem a ver com meus temas | Penaliza aquela combinação de fonte e tema no ranking |
| Notícia local ou factual demais | Penaliza a fonte inteira, e um pouco mais no tema em questão |
| Só remover, sem motivo | Some da lista e não ensina nada |

A penalidade entra direto na ordenação, do lado do navegador, e vale no máximo
0,4 ponto — o suficiente para empurrar para baixo, nunca para sumir de vez.
O painel **O que o site aprendeu**, na barra lateral, mostra as combinações
penalizadas e de quanto. Restaurar um descarte desfaz o aprendizado dele, porque
as penalidades são recalculadas a partir dos descartes vigentes, não guardadas
à parte.

**Esquecer fonte** tira o veículo da vista, das contagens e da barra lateral.
É reversível a um clique, em "Fontes esquecidas". Se você quiser eliminar a
fonte de vez — economizando o tempo de coleta —, apague o bloco dela em
`collector/feeds.json`.

### Levar para outro aparelho

Enquanto não houver sincronia de verdade, use **exportar meus dados** e
**importar**, na barra lateral. O arquivo traz favoritos, descartes, fontes
esquecidas e preferências. A importação é somativa: nunca sobrescreve o que já
existe no aparelho de destino.

Sincronia automática entre Mac e iPhone exigiria um serviço à parte — dá para
fazer com a camada gratuita do Cloudflare Workers, e o código já está separado
o bastante para receber isso sem reescrita.

---

## Instalar no iPhone

O site é um aplicativo instalável. No iPhone, abra
<https://eliezer1978.github.io/sinal/> no Safari, toque em **Compartilhar** e
depois em **Adicionar à Tela de Início**. Ele ganha ícone próprio, abre em tela
cheia sem a barra do Safari e continua mostrando a última edição mesmo sem
internet — no avião, no metrô.

Não passa pela App Store e não custa nada. Um `service worker` guarda a página e
a última edição; os dados são buscados na rede primeiro e só caem para a cópia
guardada quando não há conexão.

Os ícones são gerados por `npm run icones`, sem depender de nenhuma biblioteca:
o script desenha as barras e escreve o PNG na mão. Para mudar a marca ou a cor,
edite `collector/icones.mjs` e rode de novo.

---

## A edição semanal (Sinal da Semana)

O clipping diário responde "o que saiu hoje?". A edição semanal responde à
pergunta de quem lidera: **"o que, desta semana, muda uma decisão minha?"**. É
a primeira tela do site e foi desenhada para alimentar a comunidade no
WhatsApp.

Toda segunda de madrugada (domingo às 21h47 em Brasília, com reserva às 7h17 de
segunda) o robô fecha a semana de segunda a domingo e publica
`site/data/semanas/AAAA-Www.json`. O que ela faz, em ordem:

1. **Junta** os 7 dias do acervo, sem repetir matéria.
2. **Tira o ruído** que o RSS traz e não é notícia: vagas de emprego,
   cotação de ação, ofertas de Black Friday, "print edition". As regras estão
   em `RUIDO`, no topo de `collector/semana.mjs`, e cada uma existe porque
   apareceu de verdade no acervo.
3. **Monta ~150 candidatas** equilibradas entre Brasil (38%), mundo (40%) e
   gestão/liderança (22%), com no máximo 6 por veículo. Sem essa reserva as
   fontes em inglês, que são a maioria, engolem o resto. A ordenação usa
   quantos **veículos diferentes** cobriram o mesmo fato, não quantas matérias:
   o `clusterSize` do coletor conta despachos, e uma agência com 30 despachos
   sobre a Black Friday parecia "cobertura de 30".
4. **Pede a um modelo o trabalho editorial**: escolher o que importa, juntar o
   que é o mesmo fato em idiomas diferentes (coisa que o agrupamento lexical
   não consegue) e escrever, para cada assunto, *o que aconteceu*, *por que
   importa para quem lidera* e *uma pergunta para levar ao time*. A edição
   fecha com um "caminho" prático.
5. **Resolve as fontes em código.** O modelo só pode citar ids que recebeu; cada
   id vira veículo e link reais. Assunto que sobra sem fonte válida é
   descartado, e assunto apoiado em um único veículo aparece marcado.
6. **Monta a mensagem do WhatsApp a partir da estrutura**, nunca do modelo,
   para site e mensagem não divergirem. No site ela fica num campo editável,
   com os botões *Copiar mensagem* e *Abrir no WhatsApp*.

Os quatro blocos são Brasil que move negócios, Mundo que chega aqui, Gente e
liderança e Radar da semana. O tom e o critério de entrada ("o teste do
líder") estão no prompt de `sistema()`, em `collector/semana.mjs`: é ali que
se ajusta o que entra e como se escreve.

**Sem chave de API** a edição sai como **rascunho**: as matérias mais fortes de
cada bloco, com fontes, mas sem a análise. O site avisa em amarelo, no topo, que
é rascunho. Nada quebra.

**O que você faz toda semana:** abrir o site, ler a edição (cinco minutos),
ajustar a mensagem no campo do WhatsApp se quiser e copiar. O envio é seu, de
propósito: mantém a voz pessoal da comunidade e evita as regras do WhatsApp
contra disparo automático.

Para refazer uma edição na hora: **Actions → Coleta diária → Run workflow →
`so-semana`**. Para outra semana, defina `SEMANA_FIM` (um domingo, AAAA-MM-DD) ao
rodar na sua máquina com `npm run semana`.

| Variável | Padrão | Efeito |
|---|---|---|
| `SEMANA_FIM` | último domingo | Último dia da semana a montar |
| `SEMANA_CANDIDATAS` | 150 | Quantas matérias o modelo recebe |
| `SEMANA_POR_FONTE` | 6 | Teto de candidatas por veículo |
| `SEMANA_MODEL` | descoberta automática | Fixa o modelo |
| `SITE_URL` | `https://eliezer1978.github.io/sinal/` | Link que vai na mensagem |

---

## Mexer nas fontes

Tudo mora em `collector/feeds.json`. Cada fonte é um objeto:

```json
{
  "id": "guardian-world",
  "name": "The Guardian",
  "group": "global",
  "type": "rss",
  "url": "https://www.theguardian.com/world/rss",
  "section": "Mundo",
  "lang": "en",
  "weight": 0.9,
  "paywall": false,
  "site": "https://www.theguardian.com",
  "hint": ["geopolitica"]
}
```

- **`weight`** é o peso editorial, de 0,5 a 1,0. Entra no ranking e decide qual
  veículo vira a matéria principal quando vários cobrem o mesmo fato. É o botão
  mais direto para dizer "confio mais nesse".
- **`hint`** são os temas que a fonte costuma cobrir. Dá um empurrão na
  classificação, mas nunca inventa tema do nada: só reforça o que o texto já
  sugeriu, ou serve de último recurso quando o texto não sugeriu nada.
- **`section`** é só rótulo, aparece ao lado do nome do veículo.
- **`window`** é a janela de tempo daquela fonte, em horas. Ausente, valem 48h.
  É o campo mais importante depois do `weight`, e o motivo está abaixo.

### Por que cada fonte tem seu próprio relógio

Uma agência de notícias envelhece em horas. A Harvard Business Review, não; a
piauí é mensal; o Josh Bersin publica poucas vezes por mês. Com uma janela única
de 48 horas, **todas as fontes de análise desapareciam da página** — não por
erro, mas porque nada que elas publicaram estava dentro do prazo. Foi exatamente
o que aconteceu na primeira coleta real: 25 fontes responderam e não entregaram
nada, entre elas HBR, MIT Sloan, McKinsey, MIT Technology Review e Foreign
Affairs.

Hoje a janela é escalonada: 48h para diários e agências, 120h para diários
estrangeiros e seções que rendem pouco no fim de semana, 240h para revistas,
consultorias e institutos, 480h para mensais e 720h para o Bersin.

A meia-vida do ranking acompanha: é sempre um quarto da janela da fonte. Uma
matéria de agência perde metade do valor em 12 horas; um artigo da HBR, em 60.
Sem isso, o conteúdo de ritmo lento entraria na coleta e afundaria no fim da
página, o que dá no mesmo que não entrar.

### Quando o veículo não tem RSS

Reuters, AP, AFP e Bloomberg desativaram seus feeds públicos. Para esses, o tipo
é `gnews`, que monta uma busca no Google Notícias:

```json
{ "id": "reuters", "name": "Reuters", "type": "gnews", "query": "site:reuters.com", "lang": "en", "gl": "US" }
```

O `query` aceita a sintaxe de busca do Google: `site:`, `OR`, aspas para
expressão exata. É o caminho para adicionar praticamente qualquer veículo.

### Adicionar uma fonte nova

Copie um bloco existente, troque `id`, `name`, `url` e `hint`. O `id` precisa
ser único. Se o grupo ainda não existir, acrescente-o em `groups`, no topo do
arquivo. Nada mais precisa mudar: a barra lateral se monta sozinha a partir
desse arquivo.

---

## Mexer nos temas

`collector/topics.json`. Cada tema tem duas listas de termos:

- **`strong`** — termos que sozinhos já indicam o tema. Valem 3 pontos.
- **`weak`** — termos de apoio, que só contam somados. Valem 1 ponto.

Uma matéria entra no tema quando soma 3 pontos ou mais. Ou seja: um termo forte
basta, ou três fracos. A comparação ignora acentos e maiúsculas, e termos com
espaço são casados como expressão inteira.

É aqui que se afina a pontaria. Se um tema estiver trazendo lixo, o culpado
quase sempre é um termo fraco genérico demais — mova para `strong` ou remova.
Se estiver trazendo pouco, acrescente sinônimos e as formas em inglês.

Para criar um tema novo, acrescente um bloco com `id`, `label`, `short`,
`description`, `strong` e `weak`. O chip aparece no site na coleta seguinte.

---

## Como o ranking funciona

Sem nenhuma IA. Cada matéria recebe uma nota entre 0 e 1, somando quatro
componentes com pesos fixos (definidos em `WEIGHTS`, no topo de
`collector/collect.mjs`):

| Componente | Peso | O que mede |
|---|---|---|
| Recência | 0,34 | Meia-vida igual a um quarto da janela da fonte |
| Peso da fonte | 0,26 | O `weight` que você definiu no registro |
| Relevância temática | 0,28 | Quanto o texto casou com os seus temas |
| Corroboração | 0,12 | Quantos veículos cobriram o mesmo fato |

Depois disso vêm três limites, nesta ordem:

1. **Vaga garantida:** cada fonte entra com pelo menos 3 matérias, antes de
   qualquer corte. Sem essa reserva, veículo de ritmo lento nunca sobrevive ao
   teto global — perde no quesito recência para o noticiário de agência e some
   da página mesmo tendo publicado.
2. **Teto por fonte:** 25 matérias, para nenhum feed prolífico dominar.
3. **Teto global:** 900 matérias, para o JSON continuar leve.

### Agrupamento

Duas matérias entram no mesmo grupo quando metade das palavras de conteúdo da
mais curta aparece na mais longa, com pelo menos três palavras em comum e menos
de 36 horas entre elas. A de maior peso editorial vira a principal; as outras
viram "também em N outros".

A comparação é lexical, então **não cruza idiomas por conta própria**. A versão
brasileira de uma notícia americana só se junta ao grupo depois de traduzida —
por isso, com a chave de API ligada, roda um segundo passe de agrupamento sobre
os títulos em português. Sem a chave, as duas versões aparecem separadas.

---

## A camada de IA

Roda uma vez por dia, dentro da coleta, e faz duas coisas: traduz título e
resumo das matérias estrangeiras, e escreve a análise do dia que aparece no
botão "Curadoria IA".

O resultado fica gravado no JSON. O botão no site apenas mostra ou esconde um
texto que já está pronto — nenhuma chamada de API acontece no navegador, e sua
chave nunca sai do GitHub.

### Volume e custo

Com os padrões atuais (400 matérias traduzidas, lotes de 20), um dia consome
aproximadamente 60 mil tokens de entrada e 40 mil de saída, distribuídos em umas
21 chamadas. O custo depende do modelo escolhido e dos preços vigentes —
confira em <https://www.anthropic.com/pricing>. Com um modelo da linha Haiku
fica na casa de centavos de dólar por dia.

Para gastar menos, reduza `MAX_TRANSLATE` no arquivo do workflow. Com 150, você
traduz só o topo da página e o resto fica no original.

### Escolha do modelo

Por padrão o script consulta a API, vê quais modelos sua conta tem disponíveis e
escolhe sozinho: o mais recente da linha Haiku para traduzir, o mais recente da
linha Sonnet para a análise. Assim nada quebra quando os nomes mudam. Para
fixar um modelo específico, defina `TRANSLATE_MODEL` e `BRIEFING_MODEL` no
workflow.

### Desligar a IA num dia específico

Em **Actions → Coleta diária → Run workflow**, marque "Rodar sem a camada de IA".

---

## Rodar na sua máquina

Precisa de Node 20 ou mais novo.

```bash
npm install
npm run coletar          # busca os feeds e gera site/data/latest.json
npm run ia               # traduz e escreve a análise (precisa de ANTHROPIC_API_KEY)
npm run edicao           # os dois de uma vez
npm run servir           # coleta e abre em http://localhost:5173
npm test                 # testa o pipeline inteiro contra feeds simulados
npm run preview          # gera a prévia de arquivo único com dados fictícios
npm run telas            # abre a prévia num Chromium e exercita a interface
npm run icones           # regera os ícones do aplicativo
```

Variáveis de ambiente úteis:

| Variável | Padrão | Efeito |
|---|---|---|
| `WINDOW_HOURS` | 48 | Janela padrão, para fontes sem `window` próprio |
| `PER_SOURCE_CAP` | 25 | Teto de matérias por fonte |
| `MIN_PER_SOURCE` | 3 | Vagas garantidas por fonte antes do teto global |
| `GLOBAL_CAP` | 900 | Teto total |
| `CONCURRENCY` | 8 | Feeds buscados em paralelo |
| `MAX_TRANSLATE` | 400 | Teto de matérias traduzidas |
| `KEEP_DAYS` | 30 | Dias de arquivo mantidos |

---

## Estrutura

```
collector/
  feeds.json          registro das fontes — o arquivo que você mais vai mexer
  topics.json         dicionário de termos por tema
  collect.mjs         busca, normaliza, deduplica, classifica e ranqueia
  cluster.mjs         agrupamento de matérias sobre o mesmo fato
  enrich.mjs          tradução e análise do dia (opcional)
  saida.mjs           grava a edição, o arquivo do dia e o índice do acervo
  semana.mjs          edição semanal: seleção, texto editorial e mensagem do WhatsApp
  prune.mjs           poda o acervo além de 30 dias
  icones.mjs          gera os ícones do aplicativo
  build-preview.mjs   gera a prévia de arquivo único
site/
  index.html          estrutura da página
  styles.css          identidade visual, temas claro e escuro
  app.js              filtros, busca, favoritos, descartes, tudo no navegador
  semana.js           aba "Semana": edição semanal e mensagem do WhatsApp
  sw.js               funcionamento offline e abertura instantânea
  manifest.webmanifest  o que faz o site virar aplicativo instalável
  icones/             ícones do aplicativo, em PNG
  data/latest.json    a edição atual (gerada, não edite)
  data/indice.json    que dias existem no acervo
  data/dias/          uma edição por dia, últimos 30
test/
  mock-feeds.mjs      servidor de feeds falsos, com defeitos propositais
  run.mjs             45 verificações do pipeline
  shot.mjs            exercita a interface num Chromium e captura telas
.github/workflows/
  coleta.yml          a automação diária
```

---

## Sobre direitos

O site guarda e exibe apenas o que os próprios veículos publicam em seus feeds:
manchete, resumo curto e link. Todo item leva ao original, com o crédito do
veículo em destaque. Não há cópia de texto integral, não há remoção de paywall e
não há republicação. É a mesma coisa que um leitor de RSS faz — a diferença é
que este organiza por tema.
