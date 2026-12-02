/*
 * partida.js — MOTOR DA PARTIDA
 * -------------------------------------------------------------
 * Só regras e contas: não mexe na tela (HTML).
 * Funciona no navegador (window.Partida) e no Node (require), e por
 * isso os testes rodam sem abrir navegador (mesmo padrão do Rolador).
 *
 * A partida é um objeto simples (só números, textos e listas), então
 * pode ser salva no aparelho com JSON e copiada para o "desfazer".
 *
 * Regras conferidas nas Comprehensive Rules oficiais de 2026-11-06.
 */
(function (raiz) {
  'use strict';

  // ===========================================================
  // 1. SORTEIO (cópia do motor do Rolador de Dados)
  // ===========================================================

  // Inteiro de 1 a n com crypto.getRandomValues, sem viés: descarta os
  // valores da "sobra" final, que fariam as primeiras faces saírem mais.
  function sortearCripto(n) {
    const limite = Math.floor(0x100000000 / n) * n;
    const buf = new Uint32Array(1);
    let x;
    do {
      raiz.crypto.getRandomValues(buf);
      x = buf[0];
    } while (x >= limite);
    return (x % n) + 1;
  }

  let sortear = sortearCripto;
  // Nos testes trocamos o gerador por uma sequência conhecida.
  function definirGerador(fn) { sortear = fn || sortearCripto; }

  // ===========================================================
  // 2. CONSTANTES E FORMATOS
  // ===========================================================

  const MIN_JOGADORES = 2;
  const MAX_JOGADORES = 8;
  const LIMITE_VENENO = 10;      // 104.3d
  const LIMITE_COMANDANTE = 21;  // 903.10a
  const IMPOSTO_POR_VEZ = 2;     // 903.8

  // Ordem = ordem de sugestão para os jogadores 1..8 (design_system.md)
  const CORES = ['azul', 'vermelho', 'verde', 'roxo', 'laranja', 'rosa', 'turquesa', 'grafite'];

  // vida: número fixo ou função do número de jogadores
  const FORMATOS = {
    padrao: {
      nome: 'Padrão',
      descricao: 'Standard, Pioneer, Modern, Legacy, Vintage, Pauper',
      vida: () => 20,                        // 103.4
      danoComandante: false, imposto: false, planar: false
    },
    commander: {
      nome: 'Commander',
      descricao: '100 cartas, 1 comandante, multijogador',
      vida: () => 40,                        // 103.4c, 903.7
      danoComandante: true, imposto: true, planar: false
    },
    brawl: {
      nome: 'Brawl',
      descricao: '60 cartas, 1 comandante',
      vida: n => (n === 2 ? 25 : 30),        // 103.4d, 903.12f
      danoComandante: false,                 // 903.12h: Brawl não usa dano de comandante
      imposto: true, planar: false
    },
    planechase: {
      nome: 'Planechase',
      descricao: 'Com o deck de planos e o dado planar',
      vida: () => 20,                        // 103.4 (variante não muda a vida)
      danoComandante: false, imposto: false, planar: true
    }
  };

  // Marcadores numéricos de cada jogador (nunca ficam negativos)
  const MARCADORES = ['veneno', 'energia', 'experiencia'];

  // ===========================================================
  // 3. CRIAR E REINICIAR
  // ===========================================================

  function formatoDe(chave) {
    const f = FORMATOS[chave];
    if (!f) throw new Error('Formato desconhecido: ' + chave);
    return f;
  }

  function vidaInicial(chave, n) { return formatoDe(chave).vida(n); }

  // Monta a lista de jogadores: completa nomes vazios e garante cores
  // diferentes (se duas pessoas pedirem a mesma cor, a 2ª ganha a próxima livre).
  function prepararJogadores(lista) {
    if (!Array.isArray(lista)) throw new Error('Lista de jogadores inválida');
    const n = lista.length;
    if (n < MIN_JOGADORES || n > MAX_JOGADORES) {
      throw new Error('A partida precisa de ' + MIN_JOGADORES + ' a ' + MAX_JOGADORES + ' jogadores');
    }
    const usadas = new Set();
    return lista.map((j, i) => {
      const nome = String((j && j.nome) || '').trim().slice(0, 20) || 'Jogador ' + (i + 1);
      let cor = j && j.cor;
      if (!CORES.includes(cor) || usadas.has(cor)) cor = CORES.find(c => !usadas.has(c));
      usadas.add(cor);
      return { id: i, nome, cor };
    });
  }

  function jogadorZerado(base, vida, n) {
    const danoCmd = [];
    for (let i = 0; i < n; i++) danoCmd.push(0);
    return {
      id: base.id, nome: base.nome, cor: base.cor,
      vida, veneno: 0, energia: 0, experiencia: 0,
      conjuracoes: 0,   // vezes que o comandante saiu da zona de comando (imposto)
      danoCmd           // danoCmd[k] = dano recebido do comandante do jogador k
    };
  }

  function criarPartida(opcoes) {
    const formato = (opcoes && opcoes.formato) || 'padrao';
    formatoDe(formato);
    const bases = prepararJogadores(opcoes && opcoes.jogadores);
    const vida = vidaInicial(formato, bases.length);
    return {
      formato,
      jogadores: bases.map(b => jogadorZerado(b, vida, bases.length)),
      monarca: null,      // id do jogador ou null
      iniciativa: null,   // id do jogador ou null
      inicial: null,      // id de quem começou (depois do sorteio)
      sorteio: null       // último resultado de sortearInicio
    };
  }

  // Mesmos jogadores e formato, tudo zerado
  function reiniciar(p) {
    return criarPartida({ formato: p.formato, jogadores: p.jogadores.map(j => ({ nome: j.nome, cor: j.cor })) });
  }

  // ===========================================================
  // 4. ALTERAR VALORES
  // ===========================================================

  function jogador(p, id) {
    const j = p.jogadores[id];
    if (!j) throw new Error('Jogador inexistente: ' + id);
    return j;
  }

  function inteiro(delta) {
    const d = Number(delta);
    if (!Number.isInteger(d)) throw new Error('Valor inválido: ' + delta);
    return d;
  }

  // Vida pode ficar negativa (acontece no jogo e importa para curas).
  function alterarVida(p, id, delta) {
    const j = jogador(p, id);
    j.vida += inteiro(delta);
    return j.vida;
  }

  function alterarMarcador(p, id, nome, delta) {
    if (!MARCADORES.includes(nome)) throw new Error('Marcador desconhecido: ' + nome);
    const j = jogador(p, id);
    j[nome] = Math.max(0, j[nome] + inteiro(delta));
    return j[nome];
  }

  // Dano de comandante é dano de verdade: conta para os 21 E tira vida.
  // Tirar dano (delta negativo) devolve a vida, para corrigir toque errado.
  function alterarDanoComandante(p, alvo, origem, delta) {
    if (!formatoDe(p.formato).danoComandante) throw new Error('Este formato não usa dano de comandante');
    if (alvo === origem) throw new Error('O próprio comandante não conta (só dano de outro jogador)');
    const j = jogador(p, alvo);
    jogador(p, origem);
    const antes = j.danoCmd[origem];
    const depois = Math.max(0, antes + inteiro(delta));
    j.danoCmd[origem] = depois;
    j.vida -= depois - antes;
    return depois;
  }

  function alterarConjuracoes(p, id, delta) {
    if (!formatoDe(p.formato).imposto) throw new Error('Este formato não usa imposto de comandante');
    const j = jogador(p, id);
    j.conjuracoes = Math.max(0, j.conjuracoes + inteiro(delta));
    return j.conjuracoes;
  }

  function imposto(j) { return j.conjuracoes * IMPOSTO_POR_VEZ; }

  // Monarca e Iniciativa: um jogador por vez. id null = ninguém.
  // Tocar em quem já tem tira o título (alternar).
  function alternarTitulo(p, titulo, id) {
    if (titulo !== 'monarca' && titulo !== 'iniciativa') throw new Error('Título desconhecido: ' + titulo);
    if (id !== null) jogador(p, id);
    p[titulo] = (id === null || p[titulo] === id) ? null : id;
    return p[titulo];
  }

  // ===========================================================
  // 5. DERROTA (calculada, nunca gravada: corrigir o valor "revive")
  // ===========================================================

  // Devolve null ou { motivo, texto }
  function derrota(p, id) {
    const j = jogador(p, id);
    if (j.vida <= 0) return { motivo: 'vida', texto: 'Vida chegou a ' + j.vida };                       // 104.3b
    if (j.veneno >= LIMITE_VENENO) return { motivo: 'veneno', texto: j.veneno + ' marcadores de veneno' }; // 104.3d
    if (formatoDe(p.formato).danoComandante) {
      for (let k = 0; k < j.danoCmd.length; k++) {
        if (j.danoCmd[k] >= LIMITE_COMANDANTE) {                                                            // 903.10a
          return { motivo: 'comandante', texto: j.danoCmd[k] + ' de dano do comandante de ' + p.jogadores[k].nome, origem: k };
        }
      }
    }
    return null;
  }

  function vivos(p) { return p.jogadores.filter(j => !derrota(p, j.id)).map(j => j.id); }

  // ===========================================================
  // 6. QUEM COMEÇA (103.1: o vencedor ESCOLHE quem começa)
  // ===========================================================

  // Cada jogador rola um d20; os empatados no maior valor rolam de novo.
  // Devolve { rodadas: [ {id: valor, ...}, ... ], vencedor }
  function sortearInicio(p, ids) {
    let disputando = (ids || p.jogadores.map(j => j.id)).slice();
    if (disputando.length === 0) throw new Error('Ninguém para sortear');
    const rodadas = [];
    for (let volta = 0; volta < 100; volta++) {
      const rodada = {};
      for (const id of disputando) rodada[id] = sortear(20);
      rodadas.push(rodada);
      const maior = Math.max(...Object.values(rodada));
      disputando = disputando.filter(id => rodada[id] === maior);
      if (disputando.length === 1) {
        const r = { rodadas, vencedor: disputando[0] };
        p.sorteio = r;
        return r;
      }
    }
    throw new Error('Empate demais no sorteio');
  }

  // O vencedor escolheu: guarda quem começa.
  function definirInicial(p, id) {
    if (id !== null) jogador(p, id);
    p.inicial = id;
    return id;
  }

  // ===========================================================
  // 7. DADOS DE APOIO (copiados do Rolador)
  // ===========================================================

  function rolarDado(lados) { return sortear(lados); }

  function jogarMoeda() { return sortear(2) === 1 ? 'Cara' : 'Coroa'; }

  // Dado planar: 1 face Planeswalk, 1 face Caos, 4 faces em branco
  function rolarPlanar() {
    const v = sortear(6);
    return v === 1 ? 'Planeswalk' : v === 2 ? 'Caos' : 'Em branco';
  }

  // ===========================================================
  const Partida = {
    definirGerador,
    MIN_JOGADORES, MAX_JOGADORES, LIMITE_VENENO, LIMITE_COMANDANTE, IMPOSTO_POR_VEZ,
    CORES, FORMATOS, MARCADORES,
    vidaInicial,
    criarPartida, reiniciar,
    alterarVida, alterarMarcador, alterarDanoComandante, alterarConjuracoes, imposto, alternarTitulo,
    derrota, vivos,
    sortearInicio, definirInicial,
    rolarDado, jogarMoeda, rolarPlanar
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Partida;
  else raiz.Partida = Partida;
})(typeof globalThis !== 'undefined' ? globalThis : this);
