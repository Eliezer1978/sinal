/* ============================================================
   Sinal — edição semanal (cliente)

   Lê data/semanas/indice.json e a edição pedida, e desenha a aba
   "Semana": manchete, quatro blocos, cada assunto com o que
   aconteceu, por que importa, uma pergunta para o time e as fontes
   com link. Também entrega o texto pronto para o WhatsApp, editável
   antes de copiar.

   Nenhuma chamada de API acontece aqui: a edição já vem escrita da
   coleta semanal.
   ============================================================ */

(function () {
  'use strict';

  var BASE = 'data/semanas/';
  var estado = { indice: null, edicao: null, vista: null };

  function $(sel, raiz) { return (raiz || document).querySelector(sel); }
  function $$(sel, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Só links http(s) viram href. Uma URL estranha no JSON não pode virar javascript:
  function urlSegura(u) {
    return /^https?:\/\//i.test(String(u || '')) ? String(u) : '';
  }

  function aviso(texto) {
    var el = $('#aviso');
    if (!el) return;
    el.textContent = texto;
    el.hidden = false;
    clearTimeout(aviso._t);
    aviso._t = setTimeout(function () { el.hidden = true; }, 2600);
  }

  // ------------------------------------------------------------ vista

  function lerHash() {
    var h = String(location.hash || '').replace(/^#/, '');
    if (h === 'dia') return { vista: 'dia' };
    var m = /^semana(?:=(\d{4}-W\d{2}))?$/.exec(h);
    if (m) return { vista: 'semana', semana: m[1] || null };
    return { vista: null };
  }

  function mostrar(vista) {
    estado.vista = vista;
    document.body.setAttribute('data-aba', vista);
    $$('[data-vista-btn]').forEach(function (b) {
      var on = b.getAttribute('data-vista-btn') === vista;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var raiz = $('#semana-view');
    if (raiz) raiz.hidden = vista !== 'semana';
    window.scrollTo(0, 0);
  }

  function irParaDia() {
    mostrar('dia');
    if (location.hash !== '#dia') history.replaceState(null, '', '#dia');
  }

  function irParaSemana(semana) {
    mostrar('semana');
    var alvo = semana || (estado.indice && estado.indice.semanas[0] && estado.indice.semanas[0].semana);
    if (alvo) {
      var h = '#semana=' + alvo;
      if (location.hash !== h) history.replaceState(null, '', h);
      carregarEdicao(alvo);
    }
  }

  // ------------------------------------------------------------ dados

  function buscar(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function carregarIndice() {
    return buscar(BASE + 'indice.json').then(function (j) {
      if (!j || !Array.isArray(j.semanas) || !j.semanas.length) throw new Error('sem edições');
      estado.indice = j;
      return j;
    });
  }

  function carregarEdicao(semana) {
    var raiz = $('#semana-corpo');
    if (raiz) raiz.innerHTML = '<p class="sem-carregando">Carregando a edição…</p>';
    return buscar(BASE + semana + '.json').then(function (ed) {
      estado.edicao = ed;
      desenhar(ed);
    }).catch(function () {
      if (raiz) raiz.innerHTML = '<p class="sem-erro">Não consegui abrir a edição ' + esc(semana) + '. Tente de novo em instantes ou volte ao <a href="#dia">clipping diário</a>.</p>';
    });
  }

  // ------------------------------------------------------------ desenho

  function fontesHtml(fontes) {
    if (!fontes || !fontes.length) return '';
    var itens = fontes.map(function (f) {
      var href = urlSegura(f.url);
      var nome = esc(f.nome || 'fonte');
      var titulo = f.titulo ? ' title="' + esc(f.titulo) + '"' : '';
      return href
        ? '<li><a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer"' + titulo + '>' + nome + '</a></li>'
        : '<li>' + nome + '</li>';
    }).join('');
    return '<div class="sem-fontes"><span class="sem-rot">Fontes</span><ul>' + itens + '</ul></div>';
  }

  function itemHtml(it) {
    var h = '<article class="sem-item">';
    h += '<h4>' + esc(it.titulo) + '</h4>';
    if (it.aconteceu) h += '<p class="sem-fato">' + esc(it.aconteceu) + '</p>';
    if (it.importa) h += '<p class="sem-importa"><span class="sem-rot">Por que importa</span>' + esc(it.importa) + '</p>';
    if (it.pergunta) h += '<p class="sem-pergunta"><span class="sem-rot">Para levar ao time</span>' + esc(it.pergunta) + '</p>';
    h += fontesHtml(it.fontes);
    if (it.fonteUnica) h += '<p class="sem-unica">Apoiado em uma única fonte nesta semana. Vale conferir antes de repassar.</p>';
    h += '</article>';
    return h;
  }

  function blocoHtml(b) {
    if (!b.itens || !b.itens.length) return '';
    return '<section class="sem-bloco" aria-labelledby="bl-' + esc(b.id) + '">' +
      '<h3 id="bl-' + esc(b.id) + '"><span aria-hidden="true">' + esc(b.icone || '') + '</span> ' + esc(b.titulo) + '</h3>' +
      b.itens.map(itemHtml).join('') +
      '</section>';
  }

  function seletorHtml(atual) {
    var lista = (estado.indice && estado.indice.semanas) || [];
    if (lista.length < 2) return '';
    var opts = lista.map(function (s) {
      return '<option value="' + esc(s.semana) + '"' + (s.semana === atual ? ' selected' : '') + '>' +
        esc(s.rotulo || s.semana) + '</option>';
    }).join('');
    return '<label class="sem-sel"><span class="sem-rot">Edição</span><select id="sem-escolher">' + opts + '</select></label>';
  }

  function zapHtml(ed) {
    var texto = ed.whatsapp || '';
    return '<details class="sem-zap" open>' +
      '<summary>Mensagem para o WhatsApp</summary>' +
      '<p class="sem-zap-dica">Revise e ajuste o tom antes de enviar. O texto abaixo é editável e já traz o link desta edição.</p>' +
      '<textarea id="sem-zap-texto" rows="16" spellcheck="true" aria-label="Texto da mensagem para o WhatsApp">' + esc(texto) + '</textarea>' +
      '<div class="sem-zap-acoes">' +
        '<button type="button" class="btn btn-accent" id="sem-copiar">Copiar mensagem</button>' +
        '<a class="btn" id="sem-abrir-zap" target="_blank" rel="noopener noreferrer" href="#">Abrir no WhatsApp</a>' +
        '<button type="button" class="btn btn-ghost" id="sem-copiar-link">Copiar link da edição</button>' +
        '<span class="sem-zap-conta" id="sem-zap-conta"></span>' +
      '</div>' +
      '</details>';
  }

  function desenhar(ed) {
    var raiz = $('#semana-corpo');
    if (!raiz) return;
    var h = '';

    h += '<header class="sem-cab">';
    h += '<p class="sem-kicker">Sinal da Semana · ' + esc((ed.periodo && ed.periodo.rotulo) || ed.semana) + '</p>';
    h += '<h2>' + esc(ed.manchete || 'Os assuntos da semana para quem lidera') + '</h2>';
    if (ed.abertura) h += '<p class="sem-abertura">' + esc(ed.abertura) + '</p>';
    h += seletorHtml(ed.semana);
    h += '</header>';

    if (ed.modo !== 'ia') {
      h += '<aside class="sem-rascunho" role="note"><b>Rascunho sem análise.</b> ' +
        'Esta edição lista as matérias mais fortes da semana, mas o texto de “por que importa” e as perguntas ' +
        'para o time só aparecem quando a camada de IA roda (precisa da chave <code>ANTHROPIC_API_KEY</code> no GitHub). ' +
        'Não envie à comunidade antes de revisar.</aside>';
    }

    h += (ed.blocos || []).map(blocoHtml).join('');

    if (ed.caminho) {
      h += '<section class="sem-caminho"><h3>Um caminho</h3><p>' + esc(ed.caminho) + '</p></section>';
    }

    h += zapHtml(ed);

    var e = ed.estatisticas || {};
    h += '<footer class="sem-rodape"><p>' +
      esc(e.materiasNaSemana || 0) + ' matérias lidas em ' + esc(e.veiculos || 0) + ' veículos; ' +
      esc(e.fontesCitadas || 0) + ' citados nesta edição. ' +
      (ed.modo === 'ia' ? 'Escrita com apoio de IA a partir dos títulos e resumos publicados pelos veículos, que seguem sempre linkados; confira a fonte antes de citar.' : '') +
      '</p></footer>';

    raiz.innerHTML = h;
    ligar(ed);
    atualizarZap();
  }

  // ------------------------------------------------------------ whatsapp

  function textoZap() { var t = $('#sem-zap-texto'); return t ? t.value : ''; }

  function atualizarZap() {
    var conta = $('#sem-zap-conta');
    var a = $('#sem-abrir-zap');
    var t = textoZap();
    if (conta) conta.textContent = t.length + ' caracteres';
    if (a) a.setAttribute('href', 'https://wa.me/?text=' + encodeURIComponent(t));
  }

  function copiar(texto) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto);
    return new Promise(function (ok, falha) {
      var ta = document.createElement('textarea');
      ta.value = texto;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var feito = false;
      try { feito = document.execCommand('copy'); } catch (e) { feito = false; }
      document.body.removeChild(ta);
      feito ? ok() : falha(new Error('copy'));
    });
  }

  function linkDaEdicao(ed) {
    return location.origin + location.pathname + '#semana=' + ed.semana;
  }

  function ligar(ed) {
    var sel = $('#sem-escolher');
    if (sel) sel.addEventListener('change', function (e) { irParaSemana(e.target.value); });

    var txt = $('#sem-zap-texto');
    if (txt) txt.addEventListener('input', atualizarZap);

    var c = $('#sem-copiar');
    if (c) c.addEventListener('click', function () {
      copiar(textoZap()).then(
        function () { aviso('Mensagem copiada. É só colar no WhatsApp.'); },
        function () { aviso('Não consegui copiar. Selecione o texto e copie à mão.'); }
      );
    });

    var l = $('#sem-copiar-link');
    if (l) l.addEventListener('click', function () {
      copiar(linkDaEdicao(ed)).then(
        function () { aviso('Link da edição copiado.'); },
        function () { aviso('Não consegui copiar o link.'); }
      );
    });
  }

  // ------------------------------------------------------------ início

  function boot() {
    $$('[data-vista-btn]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-vista-btn') === 'dia') irParaDia();
        else irParaSemana();
      });
    });

    window.addEventListener('hashchange', function () {
      var h = lerHash();
      if (h.vista === 'dia' && estado.vista !== 'dia') mostrar('dia');
      else if (h.vista === 'semana') {
        if (estado.vista !== 'semana') mostrar('semana');
        var alvo = h.semana || (estado.indice && estado.indice.semanas[0].semana);
        if (alvo && (!estado.edicao || estado.edicao.semana !== alvo)) carregarEdicao(alvo);
      }
    });

    var pedido = lerHash();
    if (pedido.vista === 'dia') { mostrar('dia'); return; }

    carregarIndice().then(function () {
      var existe = pedido.semana && estado.indice.semanas.some(function (s) { return s.semana === pedido.semana; });
      irParaSemana(existe ? pedido.semana : null);
    }).catch(function () {
      // ainda não há edição publicada: o clipping diário continua sendo a casa
      var aba = $('[data-vista-btn="semana"]');
      if (aba) aba.hidden = true;
      mostrar('dia');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
