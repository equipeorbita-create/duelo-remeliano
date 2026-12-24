/* Sorteio de times equilibrados pela média de estrelas; qualidades e defeitos só desempatam. */
const Sorteio = (() => {
  'use strict';
  const SIZE = 5;      // jogadores de linha por time (o goleiro é fixo e fica fora)
  const BOND_CHANCE = .6; // em quantos sorteios a marca "Remela de Gato" pesa no desempate
  const BOND_WEIGHT = 5;  // força dela por dupla que fica junta
  const ATTEMPTS = 60; // sorteios comparados a cada toque no botão

  const TRAITS = [
    { id: 'passe', label: 'Bom passe', good: true },
    { id: 'finaliza', label: 'Finaliza bem', good: true },
    { id: 'marca', label: 'Marca bem', good: true },
    { id: 'rapido', label: 'Rápido', good: true },
    { id: 'dribla', label: 'Dribla bem', good: true },
    { id: 'folego', label: 'Tem fôlego', good: true },
    { id: 'saijogando', label: 'Sai jogando atrás', good: true, weight: 2 }, // vale o dobro no desempate
    { id: 'cansa', label: 'Cansa rápido', good: false },
    { id: 'naovolta', label: 'Não volta pra marcar', good: false },
    { id: 'fominha', label: 'Fominha', good: false },
    { id: 'errapasse', label: 'Erra passe', good: false },
    { id: 'perdegol', label: 'Perde gol', good: false },
    { id: 'lento', label: 'Lento', good: false },
    { id: 'remela', label: 'Remela de Gato', bond: true }, // não é qualidade nem defeito: puxa para o mesmo time
  ];

  const VALUE = Object.fromEntries(TRAITS.map(t => [t.id, t.bond ? 0 : (t.good ? 1 : -1) * (t.weight || 1)]));
  const stars = team => team.reduce((t, p) => t + p.stars, 0);

  function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const average = team => (team.length ? stars(team) / team.length : 0);

  // Diferença entre as médias de estrelas: [entre os times completos, do time incompleto contra eles].
  function starCost(teams) {
    const full = teams.filter(t => t.length === SIZE).map(average);
    const mean = full.reduce((a, b) => a + b, 0) / full.length;
    const rest = teams.find(t => t.length < SIZE);
    return [full.reduce((t, a) => t + (a - mean) ** 2, 0), rest ? Math.abs(average(rest) - mean) : 0];
  }

  // Desempate: saldo de qualidades menos defeitos parecido, sem juntar a mesma característica num time só.
  function traitCost(teams) {
    const size = t => t.length / SIZE;
    const net = teams.map(t => t.reduce((n, p) => n + p.traits.reduce((s, id) => s + VALUE[id], 0), 0));
    const perSize = net.reduce((a, b) => a + b, 0) / teams.reduce((n, t) => n + size(t), 0);
    const balance = net.reduce((t, n, i) => t + (n - perSize * size(teams[i])) ** 2, 0);
    const repeated = TRAITS.filter(t => !t.bond).reduce((sum, { id, weight = 1 }) => sum + weight * teams.reduce((t, team) => t + team.filter(p => p.traits.includes(id)).length ** 2, 0), 0);
    return balance * 2 + repeated;
  }

  // Quantas duplas "Remela de Gato" caíram no mesmo time.
  const bonds = teams => teams.reduce((t, team) => {
    const n = team.filter(p => p.traits.includes('remela')).length;
    return t + (n * (n - 1)) / 2;
  }, 0);

  const EPS = 1e-9;
  const less = (a, b) => a[0] < b[0] - EPS || (Math.abs(a[0] - b[0]) <= EPS && a[1] < b[1] - EPS);

  // Troca jogadores entre times enquanto isso melhorar o equilíbrio das médias.
  function improve(teams) {
    let cost = starCost(teams);
    for (let again = true; again;) {
      again = false;
      for (let a = 0; a < teams.length; a++) for (let b = a + 1; b < teams.length; b++) {
        for (let i = 0; i < teams[a].length; i++) for (let j = 0; j < teams[b].length; j++) {
          if (teams[a][i].stars === teams[b][j].stars) continue;
          [teams[a][i], teams[b][j]] = [teams[b][j], teams[a][i]];
          const next = starCost(teams);
          if (less(next, cost)) { cost = next; again = true; }
          else [teams[a][i], teams[b][j]] = [teams[b][j], teams[a][i]];
        }
      }
    }
    return cost;
  }

  // Devolve os times completos primeiro e, se sobrar gente, um time incompleto no fim.
  function draw(players) {
    if (players.length < SIZE * 2) return null;
    let best = null;
    const pull = Math.random() < BOND_CHANCE ? BOND_WEIGHT : 0; // é chance, não certeza
    for (let n = 0; n < ATTEMPTS; n++) {
      const order = shuffle(players);
      const teams = [];
      while (order.length) teams.push(order.splice(0, SIZE));
      const cost = improve(teams);
      const tie = traitCost(teams) - pull * bonds(teams);
      if (!best || less(cost, best.cost) || (!less(best.cost, cost) && tie < best.tie - EPS)) best = { teams, cost, tie };
    }
    return best.teams.map(shuffle);
  }

  // Ordem de quem completa o time incompleto: alterna os times fechados e cada um só repete depois de todos.
  function relay(teams) {
    const full = shuffle(teams.filter(t => t.length === SIZE).map(shuffle));
    if (full.length === teams.length) return [];
    return Array.from({ length: SIZE }, (_, k) => full.map(t => t[k])).flat();
  }

  return { SIZE, TRAITS, draw, relay, average, starCost, traitCost, bonds };
})();
