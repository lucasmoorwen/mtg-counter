/*
 * app.js — INTERFACE
 * -------------------------------------------------------------
 * Liga a tela ao motor (js/partida.js). Não tem regra de jogo aqui:
 * toda conta passa pelo Partida.*.
 *
 *   1. Utilidades e armazenamento
 *   2. Tela de configuração (formato, quantidade, nomes e cores)
 *   3. Mesa (quadros girados, vida, desfazer, reiniciar, painel de marcadores)
 *   4. Início e PWA (offline + botão Instalar)
 */
(function () {
  'use strict';

  const VERSAO = 'v1.1';
  const P = window.Partida;

  // ===========================================================
  // 1. UTILIDADES E ARMAZENAMENTO
  // ===========================================================
  const $ = sel => document.querySelector(sel);

  function el(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const f of filhos) if (f != null) e.append(f);
    return e;
  }

  const CHAVE_CONFIG = 'contador-mtg:config';
  const CHAVE_PARTIDA = 'contador-mtg:partida';

  function ler(chave) {
    try { return JSON.parse(localStorage.getItem(chave)); } catch (e) { return null; }
  }
  function gravar(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (e) { /* modo privado: segue sem salvar */ }
  }

  const NOME_COR = {
    azul: 'Azul', vermelho: 'Vermelho', verde: 'Verde', roxo: 'Roxo',
    laranja: 'Laranja', rosa: 'Rosa', turquesa: 'Turquesa', grafite: 'Grafite'
  };

  // ===========================================================
  // 2. TELA DE CONFIGURAÇÃO
  // ===========================================================

  // Guardamos SEMPRE os 8 lugares (nome + cor). Assim, diminuir para 3
  // jogadores e voltar para 5 não apaga os nomes digitados. As 8 cores
  // formam uma permutação: nunca há duas iguais, nem nos lugares escondidos.
  function configPadrao() {
    return {
      formato: 'commander',
      qtd: 4,
      lugares: P.CORES.map(cor => ({ nome: '', cor }))
    };
  }

  function configValida(c) {
    if (!c || !P.FORMATOS[c.formato]) return false;
    if (!Number.isInteger(c.qtd) || c.qtd < P.MIN_JOGADORES || c.qtd > P.MAX_JOGADORES) return false;
    if (!Array.isArray(c.lugares) || c.lugares.length !== P.MAX_JOGADORES) return false;
    const cores = c.lugares.map(l => l && l.cor);
    return P.CORES.every(cor => cores.includes(cor));
  }

  let config = ler(CHAVE_CONFIG);
  if (!configValida(config)) config = configPadrao();
  let paletaAberta = null; // índice do jogador com a paleta aberta

  function salvarConfig() { gravar(CHAVE_CONFIG, config); }

  function textoVida(chave) {
    if (chave === 'brawl') return { numero: config.qtd === 2 ? '25' : '30', extra: '25 com 2 · 30 com 3+' };
    return { numero: String(P.vidaInicial(chave, config.qtd)), extra: 'de vida' };
  }

  function desenharFormatos() {
    const lista = $('#lista-formatos');
    lista.replaceChildren();
    for (const [chave, f] of Object.entries(P.FORMATOS)) {
      const v = textoVida(chave);
      const marcado = chave === config.formato;
      lista.append(el('button', {
        type: 'button', class: 'formato', role: 'radio',
        'aria-checked': String(marcado), 'data-formato': chave,
        'aria-label': f.nome + ': ' + v.numero + ' de vida. ' + f.descricao,
        onclick: () => { config.formato = chave; salvarConfig(); desenharConfig(); }
      },
        el('span', { class: 'formato-nome', text: f.nome }),
        el('span', { class: 'formato-desc', text: f.descricao }),
        el('span', { class: 'formato-vida', 'aria-hidden': 'true' }, v.numero, el('small', { text: v.extra }))
      ));
    }
  }

  function desenharQtd() {
    const lista = $('#lista-qtd');
    lista.replaceChildren();
    for (let n = P.MIN_JOGADORES; n <= P.MAX_JOGADORES; n++) {
      lista.append(el('button', {
        type: 'button', class: 'chip', role: 'radio',
        'aria-checked': String(n === config.qtd), 'data-qtd': String(n),
        'aria-label': n + ' jogadores', text: String(n),
        onclick: () => {
          config.qtd = n;
          if (paletaAberta !== null && paletaAberta >= n) paletaAberta = null;
          salvarConfig(); desenharConfig();
        }
      }));
    }
  }

  function nomeExibido(i) { return config.lugares[i].nome.trim() || 'Jogador ' + (i + 1); }

  // Escolher uma cor que já é de outro lugar: os dois trocam.
  function escolherCor(i, cor) {
    const outro = config.lugares.findIndex(l => l.cor === cor);
    if (outro !== -1 && outro !== i) config.lugares[outro].cor = config.lugares[i].cor;
    config.lugares[i].cor = cor;
    paletaAberta = null;
    salvarConfig();
    desenharConfig();
    const b = document.querySelector('#lista-jogadores [data-jogador="' + i + '"] .bolinha');
    if (b) b.focus();
  }

  function desenharJogadores() {
    const lista = $('#lista-jogadores');
    lista.replaceChildren();
    for (let i = 0; i < config.qtd; i++) {
      const lugar = config.lugares[i];
      const aberta = paletaAberta === i;
      const li = el('li', { class: 'jogador', 'data-jogador': String(i), 'data-cor': lugar.cor },
        el('button', {
          type: 'button', class: 'bolinha', 'aria-expanded': String(aberta),
          'aria-label': 'Cor de ' + nomeExibido(i) + ': ' + NOME_COR[lugar.cor] + '. Toque para trocar',
          text: String(i + 1),
          onclick: () => { paletaAberta = aberta ? null : i; desenharJogadores(); }
        }),
        el('input', {
          class: 'campo-nome', type: 'text', maxlength: '20', autocomplete: 'off',
          value: lugar.nome, placeholder: 'Jogador ' + (i + 1),
          'aria-label': 'Nome do jogador ' + (i + 1),
          oninput: e => { lugar.nome = e.target.value; salvarConfig(); }
        })
      );
      if (aberta) {
        const paleta = el('div', { class: 'paleta', role: 'group', 'aria-label': 'Escolha a cor de ' + nomeExibido(i) });
        for (const cor of P.CORES) {
          const dono = config.lugares.findIndex(l => l.cor === cor);
          const donoAtivo = dono !== -1 && dono !== i && dono < config.qtd;
          paleta.append(el('button', {
            type: 'button', class: 'bolinha', 'data-cor': cor, 'data-escolher': cor,
            'aria-pressed': String(cor === lugar.cor),
            'aria-label': NOME_COR[cor] + (donoAtivo ? ' (troca com ' + nomeExibido(dono) + ')' : ''),
            title: NOME_COR[cor],
            onclick: () => escolherCor(i, cor)
          }, donoAtivo ? el('span', { class: 'dono', 'aria-hidden': 'true', text: String(dono + 1) }) : null));
        }
        li.append(paleta);
      }
      lista.append(li);
    }
  }

  function desenharResumo() {
    const f = P.FORMATOS[config.formato];
    $('#resumo').textContent = f.nome + ' · ' + config.qtd + ' jogadores · todos começam com ' +
      P.vidaInicial(config.formato, config.qtd) + ' de vida';
  }

  function desenharConfig() {
    desenharFormatos();
    desenharQtd();
    desenharJogadores();
    desenharResumo();
  }

  // ===========================================================
  // 3. MESA
  // ===========================================================
  let partida = null;
  let pilhaDesfazer = [];          // cópias da partida antes de cada mudança
  const MAX_DESFAZER = 50;

  function mostrarTela(qual) {
    document.body.dataset.tela = qual;
    $('#tela-config').hidden = qual !== 'config';
    $('#tela-mesa').hidden = qual !== 'mesa';
    if (qual === 'config') desenharRodapeConfig();
    window.scrollTo(0, 0);
    manterTelaAcesa(qual === 'mesa');
  }

  // ---------- Onde cada jogador senta ----------
  // Devolve a grade e, para cada jogador (na ordem J1, J2...), a casa e o giro.
  // Ordem no SENTIDO HORÁRIO olhando a mesa de cima, começando embaixo:
  //   2 jogadores: J1 embaixo, J2 em cima (180°, frente a frente)
  //   ímpar: J1 no quadro largo de baixo; depois a coluna esquerda de baixo
  //          para cima (90°) e a direita de cima para baixo (−90°)
  //   par: coluna esquerda de baixo para cima, depois a direita de cima para baixo
  function arranjo(n) {
    if (n === 2) {
      return { colunas: 1, linhas: 2, lugares: [
        { linha: 2, coluna: 1, largura: 1, giro: 0 },
        { linha: 1, coluna: 1, largura: 1, giro: 180 }
      ] };
    }
    const impar = n % 2 === 1;
    const porColuna = Math.floor(n / 2);
    const linhas = porColuna + (impar ? 1 : 0);
    const lugares = [];
    if (impar) lugares.push({ linha: linhas, coluna: 1, largura: 2, giro: 0 });
    for (let l = porColuna; l >= 1; l--) lugares.push({ linha: l, coluna: 1, largura: 1, giro: 90 });
    for (let l = 1; l <= porColuna; l++) lugares.push({ linha: l, coluna: 2, largura: 1, giro: -90 });
    return { colunas: 2, linhas, lugares };
  }

  // ---------- Montagem (uma vez por partida) ----------
  function montarMesa() {
    const mesa = $('#mesa');
    const a = arranjo(partida.jogadores.length);
    mesa.style.gridTemplateColumns = 'repeat(' + a.colunas + ', 1fr)';
    mesa.style.gridTemplateRows = 'repeat(' + a.linhas + ', 1fr)';
    mesa.replaceChildren();
    partida.jogadores.forEach((j, i) => {
      const casa = a.lugares[i];
      const lugar = el('section', {
        class: 'lugar', 'data-jogador': String(j.id), 'data-giro': String(casa.giro),
        'aria-label': j.nome
      },
        el('div', { class: 'quadro', 'data-cor': j.cor },
          el('button', {
            type: 'button', class: 'quadro-nome', text: j.nome,
            'aria-label': 'Marcadores de ' + j.nome, 'aria-haspopup': 'dialog',
            onclick: () => abrirPainel(j.id)
          }),
          el('output', { class: 'quadro-vida', 'aria-label': 'Vida de ' + j.nome }),
          el('div', { class: 'quadro-delta', 'aria-hidden': 'true' }),
          el('div', { class: 'quadro-sorteio', hidden: '', 'aria-live': 'polite' }),
          el('div', { class: 'quadro-rodape' },
            el('div', { class: 'quadro-derrota', role: 'status' }),
            el('div', { class: 'quadro-marcas' })
          ),
          botaoVida(j, -1),
          botaoVida(j, 1)
        )
      );
      lugar.style.gridRow = String(casa.linha);
      lugar.style.gridColumn = casa.coluna + ' / span ' + casa.largura;
      mesa.append(lugar);
    });
    $('#btn-planar').hidden = !P.FORMATOS[partida.formato].planar;
    posicionarMenu(a, partida.jogadores.length);
    desenharMesa();
  }

  // O botão ☰ fica numa linha entre fileiras (onde 4 quadros se encontram,
  // ou o "T" do quadro largo). Os nomes ficam no meio das bordas ou nos
  // cantos de fora, então nunca ficam embaixo dele.
  function posicionarMenu(a, n) {
    const porColuna = n === 2 ? 1 : Math.floor(n / 2);
    const k = Math.max(1, Math.round(porColuna / 2)); // fronteira depois da fileira k
    $('#btn-menu').style.top = (k / a.linhas * 100) + '%';
  }

  function botaoVida(j, passo) {
    const b = el('button', {
      type: 'button', class: 'btn-vida', 'data-passo': String(passo),
      'aria-label': j.nome + ': ' + (passo < 0 ? 'perder' : 'ganhar') + ' 1 de vida'
    }, el('span', { 'aria-hidden': 'true', text: passo < 0 ? '−' : '+' }));
    ligarRepeticao(b, () => mudarVida(j.id, passo));
    return b;
  }

  // ---------- Toque e "segurar para repetir" ----------
  // Toque = 1 vez. Segurando: depois de 0,45 s repete a cada 0,12 s.
  // Todo o "segurar" vira UM passo de desfazer (a cópia é feita no começo).
  const ESPERA_REPETIR = 450;
  const INTERVALO_REPETIR = 120;

  function ligarRepeticao(botao, acao) {
    let espera = null, repete = null;
    function parar() {
      clearTimeout(espera); clearInterval(repete);
      espera = repete = null;
      botao.classList.remove('apertado');
    }
    botao.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();               // evita seleção de texto e o "click" fantasma
      guardarParaDesfazer();
      botao.classList.add('apertado');
      acao();
      espera = setTimeout(() => { repete = setInterval(acao, INTERVALO_REPETIR); }, ESPERA_REPETIR);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => botao.addEventListener(t, parar));
    botao.addEventListener('contextmenu', e => e.preventDefault()); // segurar no celular não abre menu
    // Teclado (Enter/Espaço) gera "click" com detail 0
    botao.addEventListener('click', e => {
      if (e.detail === 0) { guardarParaDesfazer(); acao(); }
    });
  }

  // ---------- Mudanças ----------
  function guardarParaDesfazer() {
    pilhaDesfazer.push(JSON.stringify(partida));
    if (pilhaDesfazer.length > MAX_DESFAZER) pilhaDesfazer.shift();
    $('#btn-desfazer').disabled = false;
  }

  function desfazer() {
    const anterior = pilhaDesfazer.pop();
    if (!anterior) return;
    partida = JSON.parse(anterior);
    deltas.clear();
    salvarPartida();
    desenharMesa();
    $('#btn-desfazer').disabled = pilhaDesfazer.length === 0;
  }

  function salvarPartida() { gravar(CHAVE_PARTIDA, partida); }

  // Mudança acumulada mostrada no quadro ("−3"), some 1,5 s depois do último toque
  const deltas = new Map(); // id -> { valor, timer }
  const TEMPO_DELTA = 1500;

  function mostrarDelta(id, valor) {
    if (!valor) return;
    const d = deltas.get(id) || { valor: 0, timer: null };
    d.valor += valor;
    clearTimeout(d.timer);
    d.timer = setTimeout(() => { deltas.delete(id); desenharJogador(id); }, TEMPO_DELTA);
    deltas.set(id, d);
  }

  function mudarVida(id, passo) {
    P.alterarVida(partida, id, passo);
    mostrarDelta(id, passo);
    salvarPartida();
    desenharJogador(id);
  }

  // ---------- Desenho ----------
  function sinal(n) { return n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0'; }

  function desenharJogador(id) {
    const j = partida.jogadores[id];
    const lugar = document.querySelector('.lugar[data-jogador="' + id + '"]');
    if (!lugar) return;
    lugar.querySelector('.quadro-vida').textContent = String(j.vida);
    const d = deltas.get(id);
    const delta = lugar.querySelector('.quadro-delta');
    delta.textContent = d && d.valor !== 0 ? sinal(d.valor) : '';
    delta.classList.toggle('visivel', !!(d && d.valor !== 0));
    const derrota = P.derrota(partida, id);
    lugar.querySelector('.quadro').classList.toggle('derrotado', !!derrota);
    lugar.querySelector('.quadro').classList.toggle('inicial', partida.inicial === id);
    lugar.querySelector('.quadro-derrota').textContent = derrota ? '☠ DERROTADO · ' + derrota.texto : '';
    lugar.querySelector('.quadro-marcas').textContent = textoMarcas(j);
  }

  // Resumo curto dos marcadores ativos, para todos verem sem abrir o painel
  function textoMarcas(j) {
    const f = P.FORMATOS[partida.formato];
    const partes = [];
    if (partida.inicial === j.id) partes.push('▶ começa');
    if (partida.monarca === j.id) partes.push('👑');
    if (partida.iniciativa === j.id) partes.push('🏰');
    if (j.veneno) partes.push('☠ ' + j.veneno);
    if (f.danoComandante) {
      const maior = Math.max(...j.danoCmd);
      if (maior) partes.push('⚔ ' + maior);
    }
    if (j.energia) partes.push('⚡ ' + j.energia);
    if (j.experiencia) partes.push('★ ' + j.experiencia);
    if (f.imposto && j.conjuracoes) partes.push('Imp +' + P.imposto(j));
    return partes.join(' · ');
  }

  function desenharMesa() {
    partida.jogadores.forEach(j => desenharJogador(j.id));
  }

  // ---------- Painel de marcadores ----------
  // Montado UMA vez ao abrir; cada toque só atualiza os números (atualizarPainel).
  // Por quê: se o botão fosse recriado no meio do "segurar", o pointerup se
  // perderia e a repetição nunca pararia.
  let painelDe = null; // id do jogador com o painel aberto

  const INFO_MARCADOR = {
    veneno: { rotulo: '☠ Veneno', dica: () => P.LIMITE_VENENO + ' = derrota' },
    energia: { rotulo: '⚡ Energia', dica: () => 'gasta para pagar custos {E}' },
    experiencia: { rotulo: '★ Experiência', dica: () => 'só aumenta, em geral' }
  };

  function linhaContador(chave, nome, dica, acao, extra) {
    return el('div', { class: 'linha-contador', 'data-linha': chave },
      el('div', { class: 'linha-nome' }, extra || null, nome, dica != null ? el('small', { text: dica }) : null),
      botaoPasso(nome, -1, acao),
      el('output', { class: 'linha-valor', 'data-valor': chave, 'aria-label': nome }),
      botaoPasso(nome, 1, acao)
    );
  }

  function botaoPasso(nome, passo, acao) {
    const b = el('button', {
      type: 'button', class: 'btn-passo', 'data-passo': String(passo),
      'aria-label': nome + ': ' + (passo < 0 ? 'menos 1' : 'mais 1'), text: passo < 0 ? '−' : '+'
    });
    ligarRepeticao(b, () => { acao(passo); depoisDeMudar(); });
    return b;
  }

  function depoisDeMudar() {
    salvarPartida();
    desenharMesa();
    atualizarPainel();
  }

  function abrirPainel(id) {
    const j = partida.jogadores[id];
    const f = P.FORMATOS[partida.formato];
    const dlg = $('#painel');
    painelDe = id;
    const casa = document.querySelector('.lugar[data-jogador="' + id + '"]');
    dlg.dataset.giro = casa ? casa.dataset.giro : '0';
    dlg.dataset.cor = j.cor;
    $('#painel-titulo').textContent = j.nome;

    const corpo = $('#painel-corpo');
    corpo.replaceChildren();

    // Marcadores de todos os formatos
    const secMarcas = el('section', { class: 'painel-secao' }, el('h3', { text: 'Marcadores' }));
    for (const m of P.MARCADORES) {
      const info = INFO_MARCADOR[m];
      secMarcas.append(linhaContador(m, info.rotulo, info.dica(), passo => P.alterarMarcador(partida, id, m, passo)));
    }
    corpo.append(secMarcas);

    // Títulos: um jogador por vez
    corpo.append(el('section', { class: 'painel-secao' },
      el('h3', { text: 'Títulos' }),
      el('div', { class: 'titulos' },
        botaoTitulo('monarca', '👑 Monarca', 'compra 1 carta no fim do turno'),
        botaoTitulo('iniciativa', '🏰 Iniciativa', 'avança na Masmorra Subterrânea')
      )
    ));

    // Commander: dano recebido de cada comandante (também tira vida)
    if (f.danoComandante) {
      const sec = el('section', { class: 'painel-secao' },
        el('h3', { text: '⚔ Dano de comandante recebido' }),
        el('p', { class: 'dica', text: P.LIMITE_COMANDANTE + ' do mesmo comandante = derrota. Mexer aqui também muda a vida.' }));
      for (const o of partida.jogadores) {
        if (o.id === id) continue;
        sec.append(linhaContador('cmd-' + o.id, o.nome, 'comandante de ' + o.nome, passo => {
          const antes = partida.jogadores[id].vida;
          P.alterarDanoComandante(partida, id, o.id, passo);
          mostrarDelta(id, partida.jogadores[id].vida - antes);
        }, el('span', { class: 'ponto-cor', 'data-cor': o.cor, 'aria-hidden': 'true' })));
      }
      corpo.append(sec);
    }

    // Commander e Brawl: imposto do próprio comandante
    if (f.imposto) {
      corpo.append(el('section', { class: 'painel-secao' },
        el('h3', { text: 'Imposto de comandante' }),
        el('p', { class: 'dica', text: 'Conte quantas vezes seu comandante saiu da zona de comando. Cada vez soma 2 de mana ao custo.' }),
        linhaContador('conjuracoes', 'Vezes conjurado', '', passo => P.alterarConjuracoes(partida, id, passo))
      ));
    }

    atualizarPainel();
    dlg.showModal();
    $('#painel-fechar').focus();
  }

  function botaoTitulo(titulo, rotulo, dica) {
    return el('button', {
      type: 'button', class: 'btn-titulo', 'data-titulo': titulo,
      onclick: () => {
        guardarParaDesfazer();
        P.alternarTitulo(partida, titulo, painelDe);
        depoisDeMudar();
      }
    }, rotulo, el('small', { 'data-dica': dica, text: dica }));
  }

  function atualizarPainel() {
    if (painelDe === null) return;
    const j = partida.jogadores[painelDe];
    const corpo = $('#painel-corpo');
    const valor = (chave, v) => {
      const o = corpo.querySelector('[data-valor="' + chave + '"]');
      if (o) o.textContent = String(v);
    };
    for (const m of P.MARCADORES) valor(m, j[m]);
    corpo.querySelector('[data-linha="veneno"]').classList.toggle('perigo', j.veneno >= P.LIMITE_VENENO);
    for (const o of partida.jogadores) {
      if (o.id === painelDe) continue;
      valor('cmd-' + o.id, j.danoCmd[o.id]);
      const linha = corpo.querySelector('[data-linha="cmd-' + o.id + '"]');
      if (linha) linha.classList.toggle('perigo', j.danoCmd[o.id] >= P.LIMITE_COMANDANTE);
    }
    valor('conjuracoes', j.conjuracoes);
    const imp = corpo.querySelector('[data-linha="conjuracoes"] small');
    if (imp) imp.textContent = 'imposto atual: +' + P.imposto(j) + ' de mana';
    for (const t of ['monarca', 'iniciativa']) {
      const b = corpo.querySelector('[data-titulo="' + t + '"]');
      const dono = partida[t];
      b.setAttribute('aria-pressed', String(dono === painelDe));
      const legenda = b.querySelector('small');
      legenda.textContent = (dono !== null && dono !== painelDe)
        ? 'agora com ' + partida.jogadores[dono].nome + ' (toque para tomar)'
        : legenda.dataset.dica;
    }
  }

  function fecharPainel() {
    painelDe = null;
    $('#painel').close();
  }

  // ---------- Dado planar (Planechase) e aviso central ----------
  let timerAviso = null;
  function mostrarAviso(texto, detalhe, ms) {
    const a = $('#aviso');
    a.replaceChildren(texto, detalhe ? el('small', { text: detalhe }) : '');
    a.hidden = false;
    clearTimeout(timerAviso);
    timerAviso = setTimeout(() => { a.hidden = true; }, ms || 3000);
  }

  const DETALHE_PLANAR = {
    Planeswalk: 'Vá para o próximo plano',
    Caos: 'Acontece o efeito de caos do plano',
    'Em branco': 'Nada acontece'
  };
  function rolarPlanar() {
    const r = P.rolarPlanar();
    const ico = r === 'Planeswalk' ? '🌀 ' : r === 'Caos' ? '💥 ' : '⬜ ';
    mostrarAviso(ico + r, DETALHE_PLANAR[r]);
  }

  // ---------- Quem começa (regra 103.1) ----------
  // Cada jogador vivo rola um d20, que aparece no próprio quadro (girado
  // para ele). Os empatados no maior valor rolam de novo. O vencedor escolhe
  // quem começa numa janela girada para ele.
  let sorteando = false;
  const animacaoReduzida = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esperar = ms => new Promise(r => setTimeout(r, animacaoReduzida() ? ms / 4 : ms));
  const PAUSA_RODADA = 1600;
  const PAUSA_VENCEDOR = 1200;

  function caixaSorteio(id) {
    return document.querySelector('.lugar[data-jogador="' + id + '"] .quadro-sorteio');
  }

  function mostrarSorteio(id, valor, legenda, classe) {
    const c = caixaSorteio(id);
    if (!c) return;
    c.hidden = false;
    c.className = 'quadro-sorteio' + (classe ? ' ' + classe : '');
    c.replaceChildren(el('small', { class: 'rotulo-d20', text: '🎲 d20' }), String(valor), el('small', { text: legenda }));
  }

  function limparSorteio() {
    document.querySelectorAll('.quadro-sorteio').forEach(c => { c.hidden = true; c.replaceChildren(); });
    sorteando = false;
  }

  async function quemComeca() {
    fecharMenu();
    if (sorteando) return;
    sorteando = true;
    let ids = P.vivos(partida);
    if (ids.length < 2) ids = partida.jogadores.map(j => j.id);
    const r = P.sortearInicio(partida, ids);
    const ultimo = {}; // último valor de cada um (quem sai fica mostrando o seu)
    for (let i = 0; i < r.rodadas.length; i++) {
      const rodada = r.rodadas[i];
      const final = i === r.rodadas.length - 1;
      const maior = Math.max(...Object.values(rodada));
      for (const id of ids) {
        if (id in rodada) {
          ultimo[id] = rodada[id];
          const empate = !final && rodada[id] === maior;
          mostrarSorteio(id, rodada[id],
            final ? (id === r.vencedor ? 'VENCEU!' : '') : (empate ? 'EMPATE · rola de novo' : ''),
            final && id === r.vencedor ? 'vencedor' : '');
        } else {
          mostrarSorteio(id, ultimo[id], 'fora', 'fora');
        }
      }
      await esperar(final ? PAUSA_VENCEDOR : PAUSA_RODADA);
    }
    salvarPartida();
    abrirEscolha(r.vencedor, ids);
  }

  function abrirEscolha(vencedor, ids) {
    const v = partida.jogadores[vencedor];
    const dlg = $('#escolha');
    const casa = document.querySelector('.lugar[data-jogador="' + vencedor + '"]');
    dlg.dataset.giro = casa ? casa.dataset.giro : '0';
    dlg.dataset.cor = v.cor;
    $('#escolha-titulo').textContent = '🎲 ' + v.nome + ' venceu! Quem começa?';
    const lista = $('#escolha-lista');
    lista.replaceChildren();
    const ordem = [vencedor, ...ids.filter(id => id !== vencedor)];
    for (const id of ordem) {
      const j = partida.jogadores[id];
      lista.append(el('button', {
        type: 'button', class: 'btn-escolha', 'data-cor': j.cor, 'data-escolher-jogador': String(id),
        onclick: () => escolherInicial(id)
      }, '▶ ' + j.nome, id === vencedor ? el('small', { text: 'eu mesmo' }) : null));
    }
    dlg.showModal();
    lista.querySelector('button').focus();
  }

  function escolherInicial(id) {
    P.definirInicial(partida, id);
    salvarPartida();
    $('#escolha').close();
    limparSorteio();
    desenharMesa();
    const n = partida.jogadores.length;
    const dicas = [];
    if (n === 2) dicas.push('quem começa não compra no 1º turno (103.8a)');
    if (n > 2 || partida.formato === 'brawl') dicas.push('o 1º mulligan é grátis (103.5c)');
    mostrarAviso('▶ ' + partida.jogadores[id].nome + ' começa', dicas.join(' · '), 4500);
  }

  // ---------- Tirar dúvidas ----------
  function abrirDuvidas() {
    fecharMenu();
    $('#duvidas').showModal();
    $('#duvidas-fechar').focus();
  }

  // ---------- Menu da partida ----------
  function abrirMenu() {
    $('#btn-desfazer').disabled = pilhaDesfazer.length === 0;
    $('#menu').showModal();
    $('#menu-fechar').focus();
  }
  function fecharMenu() { if ($('#menu').open) $('#menu').close(); }

  // ---------- Diálogo de confirmação ----------
  function confirmar(titulo, texto, rotuloSim) {
    const dlg = $('#dialogo');
    $('#dialogo-titulo').textContent = titulo;
    $('#dialogo-texto').textContent = texto;
    dlg.querySelector('[data-resposta="sim"]').textContent = rotuloSim || 'Confirmar';
    return new Promise(resolve => {
      function responder(e) {
        const b = e.target.closest('[data-resposta]');
        if (!b) return;
        fechar(b.dataset.resposta === 'sim');
      }
      function fechar(sim) {
        dlg.removeEventListener('click', responder);
        dlg.removeEventListener('cancel', cancelar);
        dlg.close();
        resolve(sim);
      }
      function cancelar(e) { e.preventDefault(); fechar(false); }
      dlg.addEventListener('click', responder);
      dlg.addEventListener('cancel', cancelar); // tecla Esc
      dlg.showModal();
      dlg.querySelector('[data-resposta="nao"]').focus();
    });
  }

  // ---------- Começar, reiniciar, voltar ----------
  function emAndamento() { return !!partida; }

  async function comecar() {
    if (emAndamento()) {
      const ok = await confirmar('Começar nova partida?',
        'A partida em andamento será substituída.', 'Nova partida');
      if (!ok) return;
    }
    partida = P.criarPartida({
      formato: config.formato,
      jogadores: config.lugares.slice(0, config.qtd).map(l => ({ nome: l.nome, cor: l.cor }))
    });
    iniciarMesa();
  }

  function iniciarMesa() {
    limparSorteio();
    pilhaDesfazer = [];
    deltas.clear();
    $('#btn-desfazer').disabled = true;
    salvarPartida();
    montarMesa();
    mostrarTela('mesa');
  }

  async function reiniciar() {
    const vida = P.vidaInicial(partida.formato, partida.jogadores.length);
    const ok = await confirmar('Reiniciar a partida?',
      'Todos voltam a ' + vida + ' de vida e os marcadores são zerados. Os jogadores continuam os mesmos.', 'Reiniciar');
    if (!ok) return;
    partida = P.reiniciar(partida);
    iniciarMesa();
  }

  function desenharRodapeConfig() {
    $('#btn-continuar').hidden = !emAndamento();
  }

  // ---------- Tela sempre acesa durante a partida (quando o aparelho deixa) ----------
  let travaTela = null;
  async function manterTelaAcesa(ligar) {
    try {
      if (ligar && 'wakeLock' in navigator && !travaTela) {
        travaTela = await navigator.wakeLock.request('screen');
        travaTela.addEventListener('release', () => { travaTela = null; });
      } else if (!ligar && travaTela) {
        await travaTela.release();
        travaTela = null;
      }
    } catch (e) { /* sem permissão ou sem suporte: segue normal */ }
  }
  // O sistema solta a trava quando o app sai da frente; pedimos de novo ao voltar.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && document.body.dataset.tela === 'mesa') manterTelaAcesa(true);
  });

  // ===========================================================
  // 4. INÍCIO
  // ===========================================================
  function iniciar() {
    $('#versao').textContent = VERSAO;
    $('#btn-comecar').addEventListener('click', comecar);
    $('#btn-continuar').addEventListener('click', () => mostrarTela('mesa'));
    $('#btn-menu').addEventListener('click', abrirMenu);
    $('#btn-sortear').addEventListener('click', quemComeca);
    $('#btn-duvidas').addEventListener('click', abrirDuvidas);
    $('#duvidas-fechar').addEventListener('click', () => $('#duvidas').close());
    // a escolha é obrigatória: Esc não fecha (o vencedor precisa decidir)
    $('#escolha').addEventListener('cancel', e => e.preventDefault());
    $('#menu-fechar').addEventListener('click', fecharMenu);
    // Desfazer deixa o menu aberto (dá para desfazer várias vezes seguidas)
    $('#btn-desfazer').addEventListener('click', desfazer);
    $('#btn-voltar').addEventListener('click', () => { fecharMenu(); desenharConfig(); mostrarTela('config'); });
    $('#btn-reiniciar').addEventListener('click', () => { fecharMenu(); reiniciar(); });
    $('#btn-planar').addEventListener('click', () => { fecharMenu(); rolarPlanar(); });
    $('#painel-fechar').addEventListener('click', fecharPainel);
    $('#painel').addEventListener('close', () => { painelDe = null; });
    desenharConfig();

    // Partida em andamento? Volta direto para a mesa.
    const salva = ler(CHAVE_PARTIDA);
    if (salva && P.FORMATOS[salva.formato] && Array.isArray(salva.jogadores)) {
      partida = salva;
      montarMesa();
      mostrarTela('mesa');
    } else {
      mostrarTela('config');
    }
  }

  // ===========================================================
  // PWA: modo offline e botão "Instalar" (igual ao Rolador de Dados)
  // ===========================================================
  function iniciarPwa() {
    // O service worker só funciona via http(s), não abrindo o arquivo direto (file://)
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* sem offline, o resto funciona */ });
    }
    // Chrome/Edge avisam quando o app pode ser instalado; guardamos o aviso
    // e mostramos o nosso botão (mais visível que o menu do navegador).
    let pedidoInstalar = null;
    const btn = $('#btn-instalar');
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      pedidoInstalar = e;
      btn.hidden = false;
    });
    btn.addEventListener('click', async () => {
      if (!pedidoInstalar) return;
      pedidoInstalar.prompt();
      await pedidoInstalar.userChoice;
      pedidoInstalar = null;
      btn.hidden = true;
    });
    window.addEventListener('appinstalled', () => { btn.hidden = true; });
  }

  // Gancho para os testes (Playwright)
  window.__contador = { VERSAO, arranjo, get config() { return config; }, get partida() { return partida; } };

  iniciar();
  iniciarPwa();
})();
