/* Duelo Remeliano: estado, regras e telas. JavaScript puro, sem dependências. */
(() => {
  'use strict';

  /* ================= Configuração ================= */
  const MAX_DUELS = 5;
  const KEY = 'duelo-remeliano:v1';
  const HISTORY_KEY = 'duelo-remeliano:historico';
  const PHOTO_KEY = 'duelo-remeliano:foto';
  const OFFICIAL_PHOTO = './remela.jpg';

  const POSITIONS = ['Goleiro', 'Fixo/Zagueiro', 'Ala Esquerdo', 'Ala Direito', 'Meia/Armador', 'Pivô/Atacante'];

  // peso em décimos de ponto, para a conta ser exata (sem erro de arredondamento)
  const COUNTERS = [
    { id: 'gols', label: 'Gols', weight: 5 },
    { id: 'assist', label: 'Assistências', weight: 3 },
    { id: 'defesas', label: 'Boas Jogadas', weight: 3 }, // id antigo mantido para não perder votos já salvos
    { id: 'erros', label: 'Erros/Vacilos', weight: -3 },
  ];
  const SKILLS = [
    { id: 'finalizacao', label: 'Finalização' },
    { id: 'passe', label: 'Passe' },
    { id: 'marcacao', label: 'Marcação' },
    { id: 'fisico', label: 'Físico/Raça' },
    { id: 'visao', label: 'Visão de Jogo' },
  ];
  const TAGS = [
    ['fominha', '🍽️', 'Fominha'],
    ['paredao', '🧱', 'Paredão'],
    ['cansou', '🥵', 'Cansou em 5 min'],
    ['liso', '🧼', 'Liso'],
    ['pratras', '↩️', 'Só toca pra trás'],
    ['decisivo', '🎯', 'Decisivo'],
    ['caneleiro', '🦵', 'Caneleiro'],
    ['garcom', '🤵', 'Garçom'],
    ['reclamao', '🗣️', 'Reclamão'],
  ];
  const STATUS = { open: 'Em aberto', tie: 'Empate — 3º Jurado', done: 'Finalizado' };

  /* ================= Estado ================= */
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const newCard = () => ({
    counters: Object.fromEntries(COUNTERS.map(c => [c.id, 0])),
    skills: Object.fromEntries(SKILLS.map(s => [s.id, 5])),
    tags: [],
  });
  const newJudge = () => ({ name: '', cards: [newCard(), newCard()], confirmed: false, pick: null, draft: false });
  const newDuel = () => ({
    id: newId(),
    draft: false, // tem edição de jogadores ainda não salva
    players: [{ name: '', pos: 'Ala Esquerdo' }, { name: '', pos: 'Ala Direito' }],
    judges: [newJudge(), newJudge(), newJudge()],
    locked: false, // jogadores salvos: só mudam depois de tocar em Editar
  });
  const newState = duel => ({ id: newId(), date: new Date().toISOString(), duels: [duel || newDuel()], tab: 0, judge: 0 });

  function exampleDuel() {
    const card = (counters, skills, tags) => ({
      counters: Object.fromEntries(COUNTERS.map((c, i) => [c.id, counters[i]])),
      skills: Object.fromEntries(SKILLS.map((s, i) => [s.id, skills[i]])),
      tags,
    });
    const d = newDuel();
    d.players = [{ name: 'Canelinha', pos: 'Pivô/Atacante' }, { name: 'Bigode', pos: 'Fixo/Zagueiro' }];
    d.locked = true;
    d.judges[0] = { name: 'Tonhão', confirmed: true, pick: null, cards: [
      card([2, 1, 0, 1], [8.5, 6.5, 5, 7, 6.5], ['fominha', 'decisivo']),
      card([0, 1, 3, 1], [4.5, 6.5, 8, 7.5, 6], ['pratras']),
    ] };
    d.judges[1] = { name: 'Zé do Apito', confirmed: true, pick: null, cards: [
      card([2, 0, 0, 2], [8, 5.5, 4, 5.5, 6], ['fominha', 'cansou']),
      card([0, 1, 4, 0], [4.5, 7, 9, 8, 6.5], ['paredao']),
    ] };
    return d;
  }

  // Remonta o que veio do localStorage campo a campo: dado corrompido nunca quebra a tela.
  function sanitize(raw) {
    if (!raw || !Array.isArray(raw.duels) || !raw.duels.length) return null;
    const text = v => (typeof v === 'string' ? v.slice(0, 18) : '');
    const num = (v, min, max, def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
    const duels = raw.duels.slice(0, MAX_DUELS).map(rd => {
      const d = newDuel();
      if (typeof rd?.id === 'string') d.id = rd.id;
      d.draft = rd?.draft === true;
      d.players.forEach((p, i) => {
        const rp = rd?.players?.[i];
        p.name = text(rp?.name);
        if (POSITIONS.includes(rp?.pos)) p.pos = rp.pos;
      });
      d.judges.forEach((j, i) => {
        const rj = rd?.judges?.[i];
        j.name = text(rj?.name);
        j.confirmed = rj?.confirmed === true;
        j.draft = rj?.draft === true;
        j.pick = rj?.pick === 0 || rj?.pick === 1 ? rj.pick : null;
        j.cards.forEach((c, k) => {
          const rc = rj?.cards?.[k];
          COUNTERS.forEach(({ id }) => { c.counters[id] = Math.round(num(rc?.counters?.[id], 0, 99, 0)); });
          SKILLS.forEach(({ id }) => { c.skills[id] = Math.round(num(rc?.skills?.[id], 0, 10, 5) * 2) / 2; });
          c.tags = TAGS.map(t => t[0]).filter(t => Array.isArray(rc?.tags) && rc.tags.includes(t));
        });
      });
      d.locked = typeof rd?.locked === 'boolean' ? rd.locked : d.players.every(p => p.name);
      return d;
    });
    const tab = raw.tab === 'resumo' ? 'resumo' : num(raw.tab, 0, duels.length - 1, 0);
    const date = Number.isNaN(Date.parse(raw.date)) ? new Date().toISOString() : raw.date;
    return { id: typeof raw.id === 'string' ? raw.id : newId(), date, duels, tab, judge: Math.round(num(raw.judge, 0, 2, 0)) };
  }

  function load() {
    try { return sanitize(JSON.parse(localStorage.getItem(KEY))); } catch { return null; }
  }
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)).map(sanitize).filter(Boolean); } catch { return []; }
  }
  let saveWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch {
      if (!saveWarned) toast('Este navegador não está salvando os dados. Copie o resultado antes de fechar.');
      saveWarned = true;
    }
  }

  let state = load() || newState(exampleDuel());
  let history = loadHistory();
  let openPast = null; // id do racha antigo aberto na tela
  const past = () => history.find(h => h.id === openPast);
  const canEdit = () => Online.isJudge;

  /* ================= Online ================= */
  // Só o que foi salvo vai para o banco. Rascunho fica no aparelho de quem está editando.
  const remoteJudge = ({ name, cards, pick }) => ({ name, cards, pick, confirmed: true });
  const remoteDuel = d => ({
    created: true,
    players: d.players,
    locked: d.locked,
    judges: Object.fromEntries(d.judges.map((j, i) => [i, j.confirmed ? remoteJudge(j) : null])),
  });
  const remoteRacha = racha => ({ date: racha.date, duels: Object.fromEntries(racha.duels.map(d => [d.id, remoteDuel(d)])) });
  const fromRemote = (id, r) => sanitize({ id, date: r?.date, duels: Object.keys(r?.duels || {}).sort().map(k => ({ ...r.duels[k], id: k })) });
  const duelPath = duel => `rachas/${state.id}/duels/${duel.id}`;
  const savedOnline = (duel, i) => Online.data?.rachas?.[state.id]?.duels?.[duel.id]?.judges?.[i]?.confirmed === true;

  // Junta o que está no banco com os rascunhos deste aparelho.
  function sync() {
    const remote = Online.data;
    const next = remote?.atual && remote.rachas?.[remote.atual] ? fromRemote(remote.atual, remote.rachas[remote.atual]) : null;
    if (!next) return;
    if (next.id === state.id) {
      if (canEdit()) next.duels.forEach(d => {
        const mine = state.duels.find(x => x.id === d.id);
        if (!mine) return;
        d.judges.forEach((j, i) => {
          const m = mine.judges[i];
          if (!m.confirmed && (m.draft || !j.confirmed)) d.judges[i] = m;
        });
        if (!mine.locked && (mine.draft || !d.locked)) Object.assign(d, { players: mine.players, locked: false, draft: mine.draft });
      });
      const at = next.duels.findIndex(d => d.id === state.duels[state.tab]?.id);
      next.tab = state.tab === 'resumo' ? 'resumo' : Math.max(0, at);
      next.judge = at >= 0 ? state.judge : 0;
    } else {
      next.tab = state.tab === 'resumo' ? 'resumo' : 0;
      next.judge = 0;
    }
    state = next;
    history = Object.keys(remote.rachas).filter(id => id !== remote.atual)
      .map(id => fromRemote(id, remote.rachas[id])).filter(Boolean)
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    if (openPast && !past()) openPast = null;
  }

  // Banco vazio: o primeiro jurado que entra sobe o que já tinha no aparelho.
  let seeding = false;
  async function seed() {
    if (seeding || !Online.loaded || Online.data?.atual || !canEdit()) return;
    seeding = true;
    const all = [state, ...history];
    await send({ atual: state.id, ...Object.fromEntries(all.map(x => [`rachas/${x.id}`, remoteRacha(x)])) });
    seeding = false;
  }

  let busy = false;
  async function send(paths, message, after) {
    if (busy) return false;
    busy = true;
    document.body.classList.add('saving');
    try {
      await Online.write(paths);
      after?.();
      sync();
      render();
      if (message) toast(message);
      return true;
    } catch (e) {
      toast(e.message);
      if (!canEdit()) { sync(); render(); }
      return false;
    } finally {
      busy = false;
      document.body.classList.remove('saving');
    }
  }

  // Não recria a tela no meio de um toque, arraste ou digitação.
  let touching = false;
  let pending = false;
  const typing = () => document.activeElement?.matches('#view input:not([type=range]), #view select');
  function onRemote(changed) {
    renderStatus();
    if (!changed) return;
    if (touching || busy || typing()) { pending = true; return; }
    pending = false;
    sync();
    render();
    seed();
  }
  const flush = () => setTimeout(() => { if (pending) onRemote(true); }, 350);
  document.addEventListener('pointerdown', () => { touching = true; });
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => { touching = false; flush(); }));
  document.addEventListener('focusout', flush);

  function renderStatus() {
    const text = { online: 'Ao vivo', connecting: 'Conectando...', offline: 'Sem conexão, última versão salva' }[Online.status];
    $('#status').innerHTML = `<span class="dot ${Online.status}">${text}</span>
      <button type="button" data-act="${canEdit() ? 'logout' : 'login'}">${canEdit() ? 'Jurado, sair' : 'Entrar como jurado'}</button>`;
  }

  function loginDialog() {
    const dlg = $('#dialog');
    dlg.innerHTML = `<form><h2>Entrar como jurado</h2><p>Com a senha do racha você sorteia os times, vota e edita os duelos.</p>
      <label class="field"><span>Senha do racha</span><input type="password" autocomplete="current-password" required></label>
      <p class="error" role="alert"></p>
      <div class="actions"><button class="btn primary" type="submit">Entrar</button><button class="btn quiet" type="button">Cancelar</button></div></form>`;
    dlg.onclick = e => { if (e.target.closest('button[type=button]')) dlg.close(); };
    $('form', dlg).onsubmit = async e => {
      e.preventDefault();
      const btn = $('[type=submit]', dlg);
      btn.disabled = true;
      try {
        await Online.login($('input', dlg).value);
        dlg.close();
        dlg.innerHTML = '';
        sync();
        render();
        toast('Pronto, você entrou como jurado.');
        seed();
      } catch (err) { $('.error', dlg).textContent = err.message; btn.disabled = false; }
    };
    dlg.showModal();
  }

  const hasContent = racha => racha.duels.some(d => d.judges.some(j => j.confirmed) || d.players.some(p => p.name.trim()));

  /* ================= Regras ================= */
  // Nota em décimos (0 a 100): média dos fundamentos + bônus dos contadores.
  function tenths(card) {
    const base = SKILLS.reduce((t, s) => t + card.skills[s.id], 0) * 2;
    const bonus = COUNTERS.reduce((t, c) => t + card.counters[c.id] * c.weight, 0);
    return Math.min(100, Math.max(0, Math.round(base + bonus)));
  }

  // 0 = jogador A, 1 = jogador B, null = nota igual
  function vote(judge) {
    const [a, b] = judge.cards.map(tenths);
    return a === b ? null : a > b ? 0 : 1;
  }

  function evaluate(duel) {
    const [j1, j2, j3] = duel.judges;
    const main = [j1, j2].filter(j => j.confirmed);
    const votes = main.map(vote);
    const sum = list => [0, 1].map(p => list.reduce((t, j) => t + tenths(j.cards[p]), 0));
    const total = sum(main);

    let needsThird = false;
    let winner = null;
    if (main.length === 2) {
      const split = votes[0] !== null && votes[1] !== null && votes[0] !== votes[1];
      needsThird = split || total[0] === total[1];
      if (!needsThird) winner = total[0] > total[1] ? 0 : 1;
    }

    const counted = [...main];
    if (needsThird && j3.confirmed) {
      const v = vote(j3) ?? j3.pick;
      if (v !== null) { winner = v; votes.push(v); counted.push(j3); }
    }

    const totals = sum(counted);
    return {
      status: winner !== null ? 'done' : needsThird ? 'tie' : 'open',
      needsThird,
      winner,
      counted,
      score: [0, 1].map(p => votes.filter(v => v === p).length),
      averages: totals.map(t => (counted.length ? t / counted.length / 10 : null)),
    };
  }

  // Maior nota entre os duelos finalizados. Empatou na nota? Quem venceu o duelo leva.
  function findMvp(racha = state) {
    const all = [];
    racha.duels.forEach((duel, i) => {
      const r = evaluate(duel);
      if (r.status !== 'done') return;
      [0, 1].forEach(p => all.push({ name: playerName(duel, p), grade: r.averages[p], duel: i, won: r.winner === p }));
    });
    if (!all.length) return null;
    const best = Math.max(...all.map(x => x.grade));
    let top = all.filter(x => Math.abs(x.grade - best) < 1e-9);
    if (top.some(x => x.won)) top = top.filter(x => x.won);
    return { names: [...new Set(top.map(x => x.name))], grade: best, duels: [...new Set(top.map(x => x.duel + 1))] };
  }

  /* ================= Utilidades ================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const br = (n, digits) => n.toFixed(digits).replace('.', ',');
  const grade1 = t => br(t / 10, 1);
  const grade2 = n => (n === null ? '–' : br(n, 2));
  const half = n => String(n).replace('.', ',');
  const playerName = (d, p) => d.players[p].name.trim() || `Jogador ${p ? 'B' : 'A'}`;
  const judgeName = (d, j) => d.judges[j].name.trim() || (j === 2 ? '3º Jurado' : `Jurado ${j + 1}`);
  const cls = p => (p ? 'b' : 'a');
  const duelNow = () => state.duels[state.tab];
  const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function ask(title, text, confirmLabel, onConfirm) {
    const dlg = $('#dialog');
    dlg.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p>
      <div class="actions">
        <button class="btn primary" type="button" value="ok">${esc(confirmLabel)}</button>
        <button class="btn quiet" type="button" value="no">Cancelar</button>
      </div>`;
    dlg.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      dlg.close();
      if (b.value === 'ok') onConfirm();
    };
    dlg.showModal();
  }

  /* ================= Jogadores e sorteio de times ================= */
  const SECTIONS = [['sorteio', 'Sorteio'], ['jogadores', 'Jogadores'], ['duelos', 'Duelos']];
  const SECTION_KEY = 'duelo-remeliano:aba';
  const ABSENT_KEY = 'duelo-remeliano:ausentes';
  const local = (key, def) => { try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; } };
  const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem espaço */ } };
  let section = SECTIONS.some(x => x[0] === local(SECTION_KEY)) ? local(SECTION_KEY) : 'sorteio';
  let absent = new Set([local(ABSENT_KEY, [])].flat()); // quem não vai jogar hoje (só neste aparelho)

  const cleanPlayer = (id, p) => ({
    id,
    name: String(p?.name || '').slice(0, 18),
    stars: Math.min(5, Math.max(1, Math.round(p?.stars) || 3)),
    keeper: p?.keeper === true,
    traits: Sorteio.TRAITS.map(t => t.id).filter(t => Array.isArray(p?.traits) && p.traits.includes(t)),
  });
  const list = x => (x && typeof x === 'object' ? Object.values(x) : []);
  const roster = () => Object.entries(Online.data?.elenco || {}).map(([id, p]) => cleanPlayer(id, p))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  function lastDraw() {
    const d = Online.data?.sorteio;
    if (!d?.teams) return null;
    return { date: d.date, teams: list(d.teams).map(t => list(t).map(p => cleanPlayer(p?.id, p))), keepers: list(d.keepers).map(String) };
  }

  const starsHtml = n => `<span class="stars" role="img" aria-label="${n} ${n > 1 ? 'estrelas' : 'estrela'}">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  function traitsHtml(p) {
    const group = good => Sorteio.TRAITS.filter(t => t.good === good && p.traits.includes(t.id)).map(t => t.label).join(', ');
    const [good, bad] = [group(true), group(false)];
    return `${good ? `<span class="good">+ ${good}</span>` : ''}${bad ? `<span class="bad">− ${bad}</span>` : ''}`;
  }

  function teamCard(team, i) {
    const total = Sorteio.stars(team);
    const missing = Sorteio.SIZE - team.length;
    return `<article class="team t${i % 5}"><header><h3>Time ${i + 1}</h3><span>${total} ★ <small>média ${br(total / team.length, 1)}</small></span></header>
      ${missing ? `<p class="hint">Faltam ${missing}: completa com jogadores do time que perder.</p>` : ''}
      <ul>${team.map(p => `<li><b>${esc(p.name)}</b>${starsHtml(p.stars)}<small>${traitsHtml(p)}</small></li>`).join('')}</ul></article>`;
  }

  // O que dá para sortear com quem está marcado.
  function drawStatus(line) {
    const n = line.length, size = Sorteio.SIZE;
    if (n < size * 2) return `${n} na linha. Marque mais ${size * 2 - n} para fechar 2 times de 5.`;
    const rest = n % size;
    return `${n} na linha: ${Math.floor(n / size)} times completos${rest ? ` e 1 time com ${rest}` : ''}.`;
  }

  function drawView() {
    const draw = lastDraw();
    const players = roster();
    const here = players.filter(p => !absent.has(p.id));
    const line = here.filter(p => !p.keeper);
    const ok = line.length >= Sorteio.SIZE * 2;
    const result = draw ? `<section id="teams"><h2>Times sorteados</h2>
        <p class="hint">${new Date(draw.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
        <div class="teams">${draw.teams.map(teamCard).join('')}</div>
        ${draw.keepers.length ? `<p class="keepers"><b>${draw.keepers.length > 1 ? 'Goleiros fixos' : 'Goleiro fixo'}:</b> ${draw.keepers.map(esc).join(' e ')}</p>` : ''}
        <button class="btn" type="button" data-act="copy-teams">Copiar para WhatsApp</button></section>` : '';
    if (!canEdit()) {
      return result || '<section class="empty"><h2>Sorteio de times</h2><p>Os times aparecem aqui assim que um jurado fizer o sorteio.</p></section>';
    }
    if (!players.length) {
      return `${result}<section class="empty"><h2>Sorteio de times</h2><p>Primeiro cadastre os jogadores com as estrelas de cada um.</p>
        <button class="btn primary" type="button" data-act="new-player">Adicionar jogador</button></section>`;
    }
    const chips = arr => arr.map(p => `<button type="button" data-act="present" data-id="${esc(p.id)}" aria-pressed="${!absent.has(p.id)}">${esc(p.name)}${p.keeper ? '' : ` <small>${p.stars}★</small>`}</button>`).join('');
    const keepers = players.filter(p => p.keeper);
    const all = here.length === players.length;
    return `${result}<section><div class="row"><h2>Quem vai jogar?</h2><button type="button" class="link" data-act="present-all">${all ? 'Desmarcar todos' : 'Marcar todos'}</button></div>
        <div class="chips">${chips(players.filter(p => !p.keeper))}</div>
        ${keepers.length ? `<h3 class="sub">Goleiros fixos</h3><p class="hint">Ficam no gol e não entram no sorteio.</p><div class="chips">${chips(keepers)}</div>` : ''}
        <p class="count-line">${drawStatus(line)}</p>
        <button class="btn primary" type="button" data-act="draw" ${ok ? '' : 'disabled'}>${draw ? 'Sortear de novo' : 'Sortear times'}</button>
        <details><summary>Como o sorteio funciona?</summary><p>O app mistura todo mundo e busca a divisão com a soma de estrelas mais parecida entre os times. Entre divisões iguais em estrelas, escolhe a que melhor espalha as qualidades e os defeitos.</p></details>
      </section>`;
  }

  function rosterView() {
    const players = roster();
    const row = p => {
      const body = `<b>${esc(p.name)}</b>${p.keeper ? '<span class="gk">Goleiro</span>' : starsHtml(p.stars)}<small>${traitsHtml(p)}</small>`;
      return canEdit() ? `<button type="button" class="player" data-act="edit-player" data-id="${esc(p.id)}">${body}</button>` : `<div class="player">${body}</div>`;
    };
    const line = players.filter(p => !p.keeper).sort((a, b) => b.stars - a.stars);
    const keepers = players.filter(p => p.keeper);
    const add = canEdit() ? '<button class="btn primary" type="button" data-act="new-player">Adicionar jogador</button>' : '';
    if (!players.length) return `<section class="empty"><h2>Jogadores</h2><p>${canEdit() ? 'Cadastre o pessoal do racha com estrelas de 1 a 5.' : 'Ninguém cadastrado ainda.'}</p>${add}</section>`;
    return `<section><h2>Jogadores</h2><p class="hint">${line.length} na linha${keepers.length ? `, ${keepers.length} no gol` : ''}${canEdit() ? '. Toque num nome para editar.' : ''}</p>${add}
      <div class="players">${line.map(row).join('')}</div>
      ${keepers.length ? `<h3 class="sub">Goleiros fixos</h3><div class="players">${keepers.map(row).join('')}</div>` : ''}</section>`;
  }

  function playerDialog(id) {
    const dlg = $('#dialog');
    const player = id ? roster().find(p => p.id === id) : null;
    if (id && !player) return;
    const traits = good => Sorteio.TRAITS.filter(t => t.good === good).map(t =>
      `<label class="chip ${good ? 'good' : 'bad'}"><input type="checkbox" name="trait" value="${t.id}" ${player?.traits.includes(t.id) ? 'checked' : ''}><span>${t.label}</span></label>`).join('');
    dlg.innerHTML = `<form class="player-form"><h2>${player ? 'Editar jogador' : 'Novo jogador'}</h2>
      <p class="error" role="status"></p>
      <label class="field"><span>Nome</span><input name="name" value="${esc(player?.name || '')}" maxlength="18" autocomplete="off" required></label>
      <fieldset class="seg"><legend>Posição</legend>
        <label><input type="radio" name="kind" value="line" ${player?.keeper ? '' : 'checked'}><span>Linha</span></label>
        <label><input type="radio" name="kind" value="keeper" ${player?.keeper ? 'checked' : ''}><span>Goleiro fixo</span></label></fieldset>
      <div class="line-only">
        <fieldset class="star-pick"><legend>Estrelas</legend><div>${[5, 4, 3, 2, 1].map(n =>
    `<input type="radio" name="stars" id="st${n}" value="${n}" ${(player?.stars || 3) === n ? 'checked' : ''}><label for="st${n}" aria-label="${n} ${n > 1 ? 'estrelas' : 'estrela'}">★</label>`).join('')}</div></fieldset>
        <fieldset><legend>Qualidades</legend><div class="chips">${traits(true)}</div></fieldset>
        <fieldset><legend>Defeitos</legend><div class="chips">${traits(false)}</div></fieldset>
        <p class="hint">Qualidades e defeitos só desempatam o sorteio.</p></div>
      <div class="actions"><button class="btn primary" type="submit">Salvar</button>
        ${player ? '<button class="btn quiet" type="button" value="delete">Excluir jogador</button>' : ''}
        <button class="btn quiet" type="button" value="close">${player ? 'Cancelar' : 'Fechar'}</button></div></form>`;
    const form = $('form', dlg);
    const note = (text, ok) => { dlg.scrollTop = 0; $('.error', dlg).textContent = text; $('.error', dlg).classList.toggle('ok', Boolean(ok)); };
    form.onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(form);
      const name = f.get('name').trim();
      if (!name) return note('Escreva o nome do jogador.');
      if (roster().some(p => p.id !== id && p.name.trim().toLowerCase() === name.toLowerCase())) return note('Já existe um jogador com esse nome.');
      const keeper = f.get('kind') === 'keeper';
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      const ok = await send({ [`elenco/${id || newId()}`]: { name, keeper, stars: +f.get('stars'), traits: keeper ? [] : f.getAll('trait') } });
      btn.disabled = false;
      if (!ok) return note('Não salvou. Confira a internet e tente de novo.');
      if (player) { dlg.close(); return toast('Jogador salvo.'); }
      form.reset();
      note(`${name} salvo. Pode adicionar o próximo.`, true);
      dlg.scrollTop = 0;
      form.elements.name.focus();
    };
    dlg.onclick = e => {
      const b = e.target.closest('button[type=button]');
      if (!b) return;
      dlg.close();
      if (b.value === 'delete') ask(`Excluir ${player.name}?`, 'Sai da lista de jogadores para todo mundo. Times já sorteados não mudam.', 'Excluir jogador', () => send({ [`elenco/${id}`]: null }, 'Jogador excluído.'));
    };
    dlg.showModal();
    dlg.scrollTop = 0;
  }

  function teamsText() {
    const d = lastDraw();
    const out = ['⚽ *SORTEIO DOS TIMES* 🐱', `*Remela de Gato* | ${new Date(d.date).toLocaleDateString('pt-BR')}`, ''];
    d.teams.forEach((t, i) => {
      const missing = Sorteio.SIZE - t.length;
      out.push(`${['🟢', '🔵', '🟠', '🟣', '⚪'][i % 5]} *Time ${i + 1}* (${Sorteio.stars(t)} ⭐)`, ...t.map(p => `• ${plain(p.name)}`));
      if (missing) out.push(`_Faltam ${missing}, completa com quem perder_`);
      out.push('');
    });
    if (d.keepers.length) out.push(`🧤 *${d.keepers.length > 1 ? 'Goleiros' : 'Goleiro'}:* ${d.keepers.map(plain).join(' e ')}`);
    return out.join('\n').trim();
  }

  function openSection(name) {
    section = name;
    keep(SECTION_KEY, name);
    render();
    toTop();
  }

  /* ================= Telas ================= */
  function radar(duel, r) {
    const live = !r.counted.length;
    const judges = live ? [duel.judges[state.judge]] : r.counted;
    const values = [0, 1].map(p => SKILLS.map(s => judges.reduce((t, j) => t + j.cards[p].skills[s.id], 0) / judges.length));
    const cx = 180, cy = 148, R = 98;
    const pt = (i, v) => {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / SKILLS.length;
      return [cx + Math.cos(ang) * R * v, cy + Math.sin(ang) * R * v];
    };
    const poly = vals => vals.map((v, i) => pt(i, v).map(n => n.toFixed(1)).join()).join(' ');
    const rings = [.2, .4, .6, .8, 1].map(k => `<polygon points="${poly(SKILLS.map(() => k))}" fill="none" stroke="#2e3a34"/>`).join('');
    const spokes = SKILLS.map((_, i) => { const [x, y] = pt(i, 1); return `<path d="M${cx} ${cy}L${x} ${y}" stroke="#2e3a34"/>`; }).join('');
    const f = v => half(Math.round(v * 10) / 10);
    const labels = SKILLS.map((s, i) => {
      const [x, y] = pt(i, 1.14);
      const anchor = Math.abs(x - cx) < 5 ? 'middle' : x > cx ? 'start' : 'end';
      const top = i === 0 ? y - 17 : i === 2 || i === 3 ? y + 6 : y - 4;
      return `<text x="${x}" y="${top}" text-anchor="${anchor}">${s.label}<tspan x="${x}" dy="17" class="va">${f(values[0][i])}</tspan><tspan fill="#a3b2aa"> × </tspan><tspan class="vb">${f(values[1][i])}</tspan></text>`;
    }).join('');
    const shape = (p, color) => `<polygon points="${poly(values[p].map(v => v / 10))}" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
    const n = r.counted.length;
    const caption = live ? (canEdit() ? 'Prévia do jurado que está avaliando' : 'Ainda sem votos salvos') : n === 1 ? 'Notas do voto já salvo' : `Média dos ${n} votos salvos`;
    return `<h2>Raio-X do duelo</h2><p class="hint">${caption}</p>
      <svg viewBox="0 0 360 292" role="img" aria-label="Radar comparando os fundamentos de ${esc(playerName(duel, 0))} e ${esc(playerName(duel, 1))}">
        ${rings}${spokes}${shape(0, '#1fe58d')}${shape(1, '#74bcff')}${labels}
      </svg>
      <p class="legend"><span class="a">${esc(playerName(duel, 0))}</span><span class="b">${esc(playerName(duel, 1))}</span></p>`;
  }

  function resultBox(duel, r) {
    if (r.status === 'tie') {
      const split = r.score[0] === 1;
      return `<section class="result tie" role="alert">
        <h2>${split ? 'Empate: 1 x 1!' : 'Empate na média!'}</h2>
        <p>${split ? 'Cada jurado escolheu um jogador.' : 'Os dois jogadores ficaram com a mesma nota.'} O 3º jurado foi liberado para decidir o duelo.</p>
        ${canEdit() ? '<button class="btn alert" type="button" data-act="third">Abrir voto de desempate</button>' : ''}
      </section>`;
    }
    if (r.status === 'done') {
      return `<section class="result win">
        <p>Vencedor do duelo</p>
        <h2 data-name="${r.winner}">${esc(playerName(duel, r.winner))}</h2>
        <p>${r.needsThird ? `Desempate: ${esc(judgeName(duel, 2))}. ` : ''}Nota ${grade2(r.averages[r.winner])}</p>
      </section>`;
    }
    return '';
  }

  function versus(duel, r) {
    const side = p => {
      const letter = p ? 'B' : 'A';
      const who = duel.locked || !canEdit()
        ? `<p class="who">${esc(playerName(duel, p))}</p><p class="pos">${duel.players[p].pos}</p>`
        : `<input data-player="${p}" value="${esc(duel.players[p].name)}" placeholder="Jogador ${letter}" maxlength="18" autocomplete="off" enterkeyhint="done" aria-label="Nome do jogador ${letter}">
          <select data-pos="${p}" aria-label="Posição do jogador ${letter}">${POSITIONS.map(x => `<option${x === duel.players[p].pos ? ' selected' : ''}>${x}</option>`).join('')}</select>`;
      return `<div class="side ${cls(p)} ${r.winner === p ? 'winner' : ''}">${who}
        <strong class="grade">${grade2(r.averages[p])}</strong><span class="hint">nota média</span>
      </div>`;
    };
    return `<section class="versus" aria-label="Placar do duelo">${side(0)}
      <div class="vs"><b>VS</b><strong>${r.score[0]} x ${r.score[1]}</strong><span class="hint">votos</span></div>
      ${side(1)}
      ${canEdit() ? `<button class="btn ${duel.locked ? 'quiet' : 'primary'} players-btn" type="button" data-act="${duel.locked ? 'edit-players' : 'save-players'}">${duel.locked ? 'Editar jogadores' : 'Salvar jogadores'}</button>` : ''}</section>`;
  }

  function judgePanel(duel, r) {
    const ji = state.judge;
    const judge = duel.judges[ji];
    const grades = judge.cards.map(tenths);
    const names = [0, 1].map(p => esc(playerName(duel, p)));

    const tabs = [0, 1, 2].map(i => {
      const locked = i === 2 && !r.needsThird;
      const needed = i === 2 && r.status === 'tie';
      const sub = locked ? '🔒 Bloqueado' : duel.judges[i].confirmed ? '✓ Salvo' : needed ? 'Liberado!' : canEdit() ? 'Não salvo' : 'Falta votar';
      return `<button type="button" role="tab" data-act="judge" data-i="${i}" aria-selected="${i === ji}" aria-disabled="${locked}" class="${locked ? 'locked' : ''} ${needed ? 'needed' : ''}">
        <b>${i === 2 ? '3º Jurado' : `Jurado ${i + 1}`}</b><small>${sub}</small></button>`;
    }).join('');

    const counters = COUNTERS.map(c => `<div class="count">
        <p>${c.label} <small>(${c.weight > 0 ? '+' : '−'}${grade1(Math.abs(c.weight))})</small></p>
        <div>${[0, 1].map(p => `<div class="stepper ${cls(p)}">
          <button type="button" data-act="count" data-p="${p}" data-id="${c.id}" data-d="-1" aria-label="Menos ${c.label}, ${names[p]}">−</button>
          <output id="c-${c.id}-${p}">${judge.cards[p].counters[c.id]}</output>
          <button type="button" data-act="count" data-p="${p}" data-id="${c.id}" data-d="1" aria-label="Mais ${c.label}, ${names[p]}">+</button>
        </div>`).join('')}</div></div>`).join('');

    const skills = SKILLS.map(s => `<div class="skill"><p>${s.label}</p>${[0, 1].map(p => {
      const v = judge.cards[p].skills[s.id];
      return `<label class="${cls(p)}"><input type="range" min="0" max="10" step="0.5" value="${v}" style="--p:${v * 10}%" data-skill="${s.id}" data-p="${p}" aria-label="${s.label}, ${names[p]}"><output>${half(v)}</output></label>`;
    }).join('')}</div>`).join('');

    const tags = [0, 1].map(p => `<div class="tags ${cls(p)}"><p data-name="${p}">${names[p]}</p><div>${TAGS.map(([id, emoji, label]) =>
      `<button type="button" data-act="tag" data-p="${p}" data-id="${id}" aria-pressed="${judge.cards[p].tags.includes(id)}">${emoji} ${label}</button>`).join('')}</div></div>`).join('');

    const head = `<div class="judge-tabs" role="tablist" id="judgeTabs">${tabs}</div>`;
    if (!canEdit() && !judge.confirmed) {
      return `<section aria-label="Jurados">${head}<div class="voted"><p>${ji === 2 ? 'O 3º jurado' : `O jurado ${ji + 1}`} ainda não salvou o voto.</p></div></section>`;
    }
    return `<section aria-label="Jurados">${head}
      <div class="live"><span data-name="0">${names[0]}</span><b class="a" id="live0">${grade1(grades[0])}</b><i>x</i><b class="b" id="live1">${grade1(grades[1])}</b><span data-name="1">${names[1]}</span></div>
      ${judge.confirmed ? `<div class="voted"><p>Voto salvo: <b>${esc(judgeName(duel, ji))}</b></p>
        ${canEdit() ? '<button class="btn" type="button" data-act="reopen">Editar voto</button>' : ''}</div>` : ''}
      <fieldset ${judge.confirmed ? 'disabled' : ''}>
        <label class="field"><span>Nome do ${ji === 2 ? '3º jurado' : `jurado ${ji + 1}`}</span>
          <input data-judge-name value="${esc(judge.name)}" placeholder="Quem está avaliando?" maxlength="18" autocomplete="off" enterkeyhint="done"></label>
        <div class="group"><h3>Lances do jogo</h3>${counters}</div>
        <div class="group"><h3>Fundamentos</h3><p class="hint">De 0 a 10, arraste para o lado</p>${skills}</div>
        <div class="group"><h3>Zoeira</h3><p class="hint">Não mexe na nota, só na reputação</p>${tags}</div>
        <div id="minerva">${minerva(duel)}</div>
      </fieldset>
      ${judge.confirmed ? '' : `<button class="btn primary confirm" id="confirmBtn" type="button" data-act="confirm" ${canConfirm(judge) ? '' : 'disabled'}>Salvar voto</button>
        ${savedOnline(duel, ji) ? '<button class="btn quiet" type="button" data-act="cancel-edit">Cancelar edição</button>' : ''}`}
      <details><summary>Como a nota é calculada?</summary>
        <p>Média dos 5 fundamentos, mais 0,5 por gol, 0,3 por assistência e 0,3 por boa jogada, menos 0,3 por erro. A nota fica sempre entre 0 e 10. Quem tem a maior nota leva o voto do jurado.</p></details>
    </section>`;
  }

  // O 3º jurado não pode empatar: com notas iguais, ele escolhe no dedo.
  const mustPick = judge => state.judge === 2 && vote(judge) === null;
  const canConfirm = judge => !mustPick(judge) || judge.pick !== null;
  function minerva(duel) {
    const judge = duel.judges[state.judge];
    if (!mustPick(judge)) return '';
    return `<div class="minerva"><h3>Notas iguais: escolha o vencedor</h3><p class="hint">O 3º jurado não pode empatar.</p>
      <div>${[0, 1].map(p => `<button class="btn ${cls(p)}" type="button" data-act="pick" data-p="${p}" aria-pressed="${judge.pick === p}">${esc(playerName(duel, p))}</button>`).join('')}</div></div>`;
  }

  function duelView() {
    const duel = duelNow();
    const r = evaluate(duel);
    if (state.judge === 2 && !r.needsThird) state.judge = 0;
    return `${versus(duel, r)}${resultBox(duel, r)}
      <section class="radar" id="radar">${radar(duel, r)}</section>
      ${judgePanel(duel, r)}
      <section class="actions">
        <button class="btn" type="button" data-act="copy-duel">Copiar para WhatsApp</button>
        ${canEdit() && state.duels.length > 1 ? `<button class="btn quiet" type="button" data-act="delete">Excluir Duelo ${state.tab + 1}</button>` : ''}
      </section>`;
  }

  const mvpCard = mvp => `<section class="mvp ${mvp ? '' : 'empty'}">${mvp
    ? `<h2>MVP da Noite</h2><strong>${mvp.names.map(esc).join(' e ')}</strong><b>${grade2(mvp.grade)}</b><p>${mvp.duels.length > 1 ? 'Duelos' : 'Duelo'} ${mvp.duels.join(' e ')}</p>`
    : '<h2>MVP da Noite</h2><p>Aparece aqui quando o primeiro duelo for finalizado.</p>'}</section>`;

  function duelRow(d, i, detailed) {
    const r = evaluate(d);
    const votes = detailed ? r.counted.map(j => {
      const g = j.cards.map(c => grade1(tenths(c)));
      return `<p class="hint">${esc(judgeName(d, d.judges.indexOf(j)))}: ${g[0]} x ${g[1]}</p>`;
    }).join('') : '';
    const body = `<header><span>Duelo ${i + 1}</span><span class="st-${r.status}">${STATUS[r.status]}${r.status === 'done' ? `, ${r.score[0]} x ${r.score[1]}` : ''}</span></header>
      ${[0, 1].map(p => `<div class="line ${r.winner === p ? 'win' : ''}"><span>${r.winner === p ? '🏆 ' : ''}${esc(playerName(d, p))}</span><span>${grade2(r.averages[p])}</span></div>`).join('')}${votes}`;
    return detailed ? `<div class="duel-row">${body}</div>` : `<button class="duel-row" type="button" data-act="tab" data-i="${i}">${body}</button>`;
  }

  function historyList() {
    if (!history.length) return '<p class="hint">Quando você encerrar um racha, ele fica guardado aqui com todos os duelos e votos.</p>';
    return history.map(h => {
      const mvp = findMvp(h);
      const n = h.duels.length;
      return `<button class="duel-row" type="button" data-act="open-past" data-i="${esc(h.id)}">
        <header><span>${n} ${n > 1 ? 'duelos' : 'duelo'}</span><span class="st-done">Abrir</span></header>
        <div class="line"><span>Racha de ${dateBr(h)}</span></div>
        <p class="hint">${mvp ? `MVP: ${mvp.names.map(esc).join(' e ')} (${grade2(mvp.grade)})` : 'Sem duelo finalizado'}</p></button>`;
    }).join('');
  }

  function summaryView() {
    return `${mvpCard(findMvp())}
      <section><h2>Duelos da noite</h2>${state.duels.map((d, i) => duelRow(d, i)).join('')}</section>
      <section class="actions">
        <button class="btn primary" type="button" data-act="copy-all">Copiar para WhatsApp</button>
        ${canEdit() ? `<button class="btn" type="button" data-act="archive">Encerrar racha e começar outro</button>
        <button class="btn quiet" type="button" data-act="reset">Apagar este racha</button>` : ''}
      </section>
      <section><h2>Rachas salvos</h2>${historyList()}</section>`;
  }

  function pastView() {
    const h = past();
    return `<section class="past-head"><button class="btn quiet" type="button" data-act="close-past">← Voltar</button><h2>Racha de ${dateBr(h)}</h2></section>
      ${mvpCard(findMvp(h))}
      <section><h2>Duelos</h2>${h.duels.map((d, i) => duelRow(d, i, true)).join('')}</section>
      <section class="actions">
        <button class="btn primary" type="button" data-act="copy-past">Copiar para WhatsApp</button>
        ${canEdit() ? `<button class="btn" type="button" data-act="edit-past">Editar este racha</button>
        <button class="btn quiet" type="button" data-act="delete-past">Excluir do histórico</button>` : ''}
      </section>`;
  }

  function renderTabs() {
    $('#tabbar').innerHTML = SECTIONS.map(([id, label]) => `<button type="button" data-act="section" data-i="${id}" ${section === id ? 'aria-current="page"' : ''}><b>${label}</b></button>`).join('');
    $('#dueltabs').hidden = section !== 'duelos';
    const old = $('.tabscroll');
    const left = old ? old.scrollLeft : 0;
    const short = { open: 'Em aberto', tie: 'Empate: 3º jurado', done: 'Finalizado' };
    $('#dueltabs').innerHTML = `<div class="tabscroll">${state.duels.map((d, i) => {
      const st = evaluate(d).status;
      return `<button type="button" data-act="tab" data-i="${i}" ${state.tab === i ? 'aria-current="page"' : ''}><b>Duelo ${i + 1}</b><small class="st-${st}">${short[st]}</small></button>`;
    }).join('')}${canEdit() && state.duels.length < MAX_DUELS ? '<button type="button" class="add" data-act="add"><b>+ Novo Duelo</b></button>' : ''}</div>
      <button type="button" class="summary" data-act="tab" data-i="resumo" ${state.tab === 'resumo' ? 'aria-current="page"' : ''}><b>Resumo</b><small>Geral e MVP</small></button>`;
    const bar = $('.tabscroll');
    bar.scrollLeft = left;
    const act = $('[aria-current]', bar); // mantém a aba ativa inteira à vista
    if (act) {
      const a = act.getBoundingClientRect(), b = bar.getBoundingClientRect();
      if (a.right > b.right) bar.scrollLeft += a.right - b.right;
      if (a.left < b.left) bar.scrollLeft -= b.left - a.left;
    }
  }

  function render() {
    $('#view').innerHTML = section === 'sorteio' ? drawView() : section === 'jogadores' ? rosterView()
      : state.tab !== 'resumo' ? duelView() : openPast === null ? summaryView() : pastView();
    renderTabs();
    renderStatus();
    save();
  }

  // Atualização leve durante o arraste do slider, sem recriar a tela.
  function refreshLive() {
    const duel = duelNow();
    const judge = duel.judges[state.judge];
    judge.cards.forEach((c, p) => { $(`#live${p}`).textContent = grade1(tenths(c)); });
    const r = evaluate(duel);
    if (!r.counted.length) $('#radar').innerHTML = radar(duel, r);
    $('#minerva').innerHTML = minerva(duel);
    const btn = $('#confirmBtn');
    if (btn) btn.disabled = !canConfirm(judge);
    save();
  }

  function goTo(tab) {
    openPast = null;
    state.tab = tab;
    state.judge = 0;
    render();
    toTop();
  }
  function toTop() {
    const top = $('#banner').offsetHeight - 60;
    if (scrollY > top) scrollTo(0, top);
  }
  const showJudges = () => $('#judgeTabs').scrollIntoView({ behavior: smooth(), block: 'start' });

  /* ================= WhatsApp ================= */
  const plain = s => s.replace(/[*_~`]/g, ''); // não deixa um nome quebrar o negrito
  const dateBr = (racha = state) => new Date(racha.date).toLocaleDateString('pt-BR');

  function duelText(duel, i) {
    const r = evaluate(duel);
    const n = [0, 1].map(p => plain(playerName(duel, p)));
    const out = ['⚽ *DUELO REMELIANO* 🐱', `*Duelo ${i + 1}* | ${dateBr()}`, ''];
    [0, 1].forEach(p => out.push(`${p ? '🔵' : '🟢'} *${n[p]}* (${duel.players[p].pos})${r.averages[p] === null ? '' : `: nota ${grade2(r.averages[p])}`}`));
    if (r.counted.length) {
      out.push('', '👨‍⚖️ *Votos*');
      r.counted.forEach(j => {
        const v = vote(j) ?? (j === duel.judges[2] ? j.pick : null);
        const g = j.cards.map(c => grade1(tenths(c)));
        out.push(`• ${plain(judgeName(duel, duel.judges.indexOf(j)))}: ${v === null ? 'empate' : n[v]} (${g[0]} x ${g[1]})`);
      });
    }
    const tagLines = [0, 1].map(p => {
      const ids = new Set(r.counted.flatMap(j => j.cards[p].tags));
      const t = TAGS.filter(x => ids.has(x[0])).map(x => `${x[2]} ${x[1]}`);
      return t.length ? `• ${n[p]}: ${t.join(', ')}` : '';
    }).filter(Boolean);
    if (tagLines.length) out.push('', '😂 *Zoeira*', ...tagLines);
    out.push('');
    if (r.status === 'done') out.push(`🏆 *Vencedor: ${n[r.winner]}* (${r.score[0]} x ${r.score[1]} nos votos)`);
    else if (r.status === 'tie') out.push('⚠️ *EMPATE!* Falta o voto do 3º jurado.');
    else out.push('⏳ Duelo em aberto.');
    return out.join('\n');
  }

  function summaryText(racha = state) {
    const mvp = findMvp(racha);
    const out = ['⚽ *DUELO REMELIANO* 🐱', `*Resumo do racha* | ${dateBr(racha)}`, ''];
    if (mvp) out.push(`👑 *MVP da Noite: ${mvp.names.map(plain).join(' e ')}* (nota ${grade2(mvp.grade)})`, '');
    racha.duels.forEach((d, i) => {
      const r = evaluate(d);
      const n = [0, 1].map(p => plain(playerName(d, p)));
      const g = r.averages[0] === null ? '' : ` (${grade2(r.averages[0])} x ${grade2(r.averages[1])})`;
      out.push(`*Duelo ${i + 1}:* ${n[0]} x ${n[1]}${g}`);
      out.push(r.status === 'done' ? `🏆 ${n[r.winner]}, ${Math.max(...r.score)} x ${Math.min(...r.score)} nos votos` : r.status === 'tie' ? '⚠️ Empate, falta o 3º jurado' : '⏳ Em aberto', '');
    });
    return out.join('\n').trim();
  }

  async function copy(text) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { /* tenta o modo antigo */ }
    if (!ok) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:0;opacity:0';
      document.body.append(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    if (ok) return toast('Copiado! Agora é só colar no grupo.');
    const dlg = $('#dialog');
    dlg.innerHTML = '<h2>Copie o texto</h2><textarea readonly></textarea><button class="btn primary" type="button">Fechar</button>';
    $('textarea', dlg).value = text;
    dlg.onclick = e => { if (e.target.closest('button')) dlg.close(); };
    dlg.showModal();
    $('textarea', dlg).select();
  }

  /* ================= Foto ================= */
  const readPhoto = () => { try { return localStorage.getItem(PHOTO_KEY); } catch { return null; } };
  function applyPhoto(custom = readPhoto()) {
    const img = $('#bannerPhoto');
    const crest = $('#crestPhoto');
    $('#banner').classList.remove('no-photo');
    img.onerror = () => $('#banner').classList.add('no-photo');
    img.src = crest.src = custom || OFFICIAL_PHOTO;
    crest.classList.toggle('official', !custom);
  }

  async function loadPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k);
      cv.height = Math.round(img.naturalHeight * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      const data = cv.toDataURL('image/jpeg', .82);
      applyPhoto(data);
      try { localStorage.setItem(PHOTO_KEY, data); toast('Foto trocada neste aparelho.'); }
      catch { toast('Foto trocada, mas não coube na memória. Ela some ao fechar.'); }
    } catch { toast('Não consegui abrir essa imagem. Tente outra em JPG ou PNG.'); }
    finally { URL.revokeObjectURL(url); }
  }

  function photoMenu() {
    if (!readPhoto()) return $('#photoInput').click();
    const dlg = $('#dialog');
    dlg.innerHTML = `<h2>Foto do grupo</h2><p>A troca vale só neste aparelho.</p><div class="actions">
      <button class="btn primary" type="button" value="new">Escolher outra foto</button>
      <button class="btn" type="button" value="official">Voltar para a foto oficial</button>
      <button class="btn quiet" type="button">Cancelar</button></div>`;
    dlg.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      dlg.close();
      if (b.value === 'new') $('#photoInput').click();
      if (b.value === 'official') { try { localStorage.removeItem(PHOTO_KEY); } catch { /* nada a apagar */ } applyPhoto(null); }
    };
    dlg.showModal();
  }

  /* ================= Eventos ================= */
  const actions = {
    section: el => openSection(el.dataset.i),
    'new-player': () => playerDialog(),
    'edit-player': el => playerDialog(el.dataset.id),
    present(el) {
      const { id } = el.dataset;
      if (!absent.delete(id)) absent.add(id);
      keep(ABSENT_KEY, [...absent]);
      render();
    },
    'present-all'() {
      const ids = roster().map(p => p.id);
      absent = new Set(ids.some(id => absent.has(id)) ? [] : ids);
      keep(ABSENT_KEY, [...absent]);
      render();
    },
    async draw() {
      const here = roster().filter(p => !absent.has(p.id));
      const teams = Sorteio.draw(here.filter(p => !p.keeper));
      if (!teams) return;
      const keepers = here.filter(p => p.keeper).map(p => p.name);
      if (await send({ sorteio: { date: new Date().toISOString(), teams, keepers } }, 'Times sorteados!')) $('#teams').scrollIntoView({ behavior: smooth(), block: 'start' });
    },
    'copy-teams': () => copy(teamsText()),
    photo: photoMenu,
    tab: el => goTo(el.dataset.i === 'resumo' ? 'resumo' : +el.dataset.i),
    login: loginDialog,
    logout() {
      ask('Sair do modo jurado?', 'Você continua vendo o placar. Votos que ainda não salvou serão descartados.', 'Sair', () => { Online.logout(); sync(); render(); });
    },
    async add() {
      if (state.duels.length >= MAX_DUELS) return;
      const duel = newDuel();
      if (await send({ [duelPath(duel)]: remoteDuel(duel) })) goTo(state.duels.findIndex(d => d.id === duel.id));
    },
    judge(el) {
      const i = +el.dataset.i;
      if (i === 2 && !evaluate(duelNow()).needsThird) return toast('O 3º jurado só entra se os dois primeiros empatarem.');
      state.judge = i;
      render();
    },
    third() { state.judge = 2; render(); showJudges(); },
    count(el) {
      const { p, id, d } = el.dataset;
      const c = duelNow().judges[state.judge].cards[p].counters;
      duelNow().judges[state.judge].draft = true;
      c[id] = Math.min(99, Math.max(0, c[id] + +d));
      $(`#c-${id}-${p}`).textContent = c[id];
      refreshLive();
    },
    tag(el) {
      const judge = duelNow().judges[state.judge];
      const card = judge.cards[el.dataset.p];
      judge.draft = true;
      const on = !card.tags.includes(el.dataset.id);
      card.tags = on ? [...card.tags, el.dataset.id] : card.tags.filter(t => t !== el.dataset.id);
      el.setAttribute('aria-pressed', on);
      save();
    },
    pick(el) { Object.assign(duelNow().judges[2], { pick: +el.dataset.p, draft: true }); refreshLive(); },
    async confirm() {
      const duel = duelNow();
      const at = state.judge;
      const judge = duel.judges[at];
      if (!canConfirm(judge)) return;
      const base = duelPath(duel);
      const paths = { [`${base}/judges/${at}`]: remoteJudge(judge) };
      if (!duel.locked) Object.assign(paths, { [`${base}/players`]: duel.players, [`${base}/locked`]: true });
      const ok = await send(paths, `Voto salvo: ${judgeName(duel, at)}`, () => {
        const now = state.duels.find(d => d.id === duel.id);
        if (now) { now.judges[at].confirmed = true; now.judges[at].draft = false; now.locked = true; now.draft = false; }
      });
      if (!ok || state.tab === 'resumo') return;
      const now = duelNow();
      if (evaluate(now).status === 'open') {
        state.judge = now.judges[0].confirmed ? 1 : 0;
        render();
        return showJudges();
      }
      $('.result').scrollIntoView({ behavior: smooth(), block: 'center' });
    },
    'save-players'() {
      const duel = duelNow();
      send({ [`${duelPath(duel)}/players`]: duel.players, [`${duelPath(duel)}/locked`]: true }, 'Jogadores salvos.', () => {
        const now = state.duels.find(d => d.id === duel.id);
        if (now) { now.locked = true; now.draft = false; }
      });
    },
    'edit-players'() { Object.assign(duelNow(), { locked: false, draft: true }); render(); $('[data-player="0"]').focus({ preventScroll: true }); },
    reopen() { Object.assign(duelNow().judges[state.judge], { confirmed: false, draft: true }); render(); },
    'cancel-edit'() { duelNow().judges[state.judge].draft = false; sync(); render(); },
    'copy-duel': () => copy(duelText(duelNow(), state.tab)),
    'copy-all': () => copy(summaryText()),
    delete() {
      const i = state.tab;
      ask(`Excluir o Duelo ${i + 1}?`, 'As notas e os votos deste duelo serão apagados.', 'Excluir duelo', () => {
        const next = Math.min(i, state.duels.length - 2);
        send({ [duelPath(state.duels[i])]: null }, 'Duelo excluído.').then(ok => ok && goTo(next));
      });
    },
    archive() {
      if (!hasContent(state)) return toast('Ainda não tem nada para salvar neste racha.');
      const open = state.duels.filter(d => evaluate(d).status !== 'done').length;
      ask('Encerrar e começar outro?', `Este racha vai para "Rachas salvos" e você começa um novo em branco.${open ? ` Atenção: ${open} ${open > 1 ? 'duelos ainda não foram finalizados' : 'duelo ainda não foi finalizado'}.` : ''}`, 'Encerrar racha', () => {
        const next = newState();
        send({ atual: next.id, [`rachas/${next.id}`]: remoteRacha(next) }, 'Racha guardado! Ele está no Resumo.').then(ok => ok && goTo(0));
      });
    },
    reset() {
      ask('Apagar este racha?', 'Os duelos e votos deste racha serão apagados para todo mundo, sem ir para o histórico. Os rachas já salvos continuam lá.', 'Apagar', () => {
        const next = newState();
        send({ atual: next.id, [`rachas/${next.id}`]: remoteRacha(next), [`rachas/${state.id}`]: null }, 'Racha novo, bora pro jogo!').then(ok => ok && goTo(0));
      });
    },
    'open-past'(el) { openPast = el.dataset.i; render(); toTop(); },
    'close-past': () => goTo('resumo'),
    'copy-past': () => copy(summaryText(past())),
    'edit-past'() {
      const keep = hasContent(state);
      ask('Editar este racha?', `Ele volta para as abas de duelo.${keep ? ' O racha atual fica guardado em "Rachas salvos".' : ''}`, 'Editar racha', () => {
        const paths = { atual: openPast };
        if (!keep) paths[`rachas/${state.id}`] = null;
        send(paths).then(ok => ok && goTo(0));
      });
    },
    'delete-past'() {
      ask('Excluir do histórico?', `O racha de ${dateBr(past())} será apagado para todo mundo e não dá para recuperar.`, 'Excluir racha', () => {
        send({ [`rachas/${openPast}`]: null }, 'Racha excluído.').then(ok => ok && goTo('resumo'));
      });
    },
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && !el.disabled) actions[el.dataset.act](el);
  });

  document.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset.skill) {
      const judge = duelNow().judges[state.judge];
      judge.draft = true;
      judge.cards[el.dataset.p].skills[el.dataset.skill] = +el.value;
      el.style.setProperty('--p', `${el.value * 10}%`);
      el.nextElementSibling.textContent = half(+el.value);
      refreshLive();
    } else if (el.dataset.player) {
      // troca o nome só onde ele aparece, para não perder o foco nem um arraste em andamento
      const duel = duelNow();
      const p = +el.dataset.player;
      duel.players[p].name = el.value;
      duel.draft = true;
      document.querySelectorAll(`[data-name="${p}"]`).forEach(n => { n.textContent = playerName(duel, p); });
      $('#radar').innerHTML = radar(duel, evaluate(duel));
      $('#minerva').innerHTML = minerva(duel);
      save();
    } else if ('judgeName' in el.dataset) {
      Object.assign(duelNow().judges[state.judge], { name: el.value, draft: true });
      save();
    }
  });

  document.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'photoInput') {
      if (el.files[0]) loadPhoto(el.files[0]);
      el.value = '';
    } else if (el.dataset.pos) {
      duelNow().players[el.dataset.pos].pos = el.value;
      duelNow().draft = true;
      save();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('#view input:not([type=range])')) e.target.blur();
  });

  navigator.storage?.persist?.().catch(() => {}); // pede ao navegador para não descartar os dados
  applyPhoto();
  sync();
  render();
  Online.start(onRemote);
})();
