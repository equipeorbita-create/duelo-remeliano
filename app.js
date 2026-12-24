/* Duelo Remeliano: estado, regras e telas. JavaScript puro, sem dependências. */
(() => {
  'use strict';

  /* ================= Configuração ================= */
  const MAX_DUELS = 5;
  const KEY = 'duelo-remeliano:v1';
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
  const newJudge = () => ({ name: '', cards: [newCard(), newCard()], confirmed: false, sealed: false, pick: null, draft: false });
  // confirmed: voto aberto para todos; sealed: voto deste aparelho já salvo, esperando o outro jurado
  const newDuel = () => ({
    id: newId(),
    players: [{ name: '', pos: 'Ala Esquerdo' }, { name: '', pos: 'Ala Direito' }],
    judges: [newJudge(), newJudge(), newJudge()],
    voted: [false, false, false], // quem já votou, mesmo com o voto ainda em segredo
  });
  const newState = () => ({ id: newId(), date: new Date().toISOString(), duels: [], tab: 0, judge: 0 });

  // Remonta o que veio do banco ou do aparelho campo a campo: dado corrompido nunca quebra a tela.
  function sanitize(raw) {
    if (!raw || !Array.isArray(raw.duels)) return null;
    const text = v => (typeof v === 'string' ? v.slice(0, 18) : '');
    const num = (v, min, max, def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
    const duels = raw.duels.slice(0, MAX_DUELS).map(rd => {
      const d = newDuel();
      if (typeof rd?.id === 'string') d.id = rd.id;
      d.players.forEach((p, i) => {
        const rp = rd?.players?.[i];
        p.name = text(rp?.name);
        if (POSITIONS.includes(rp?.pos)) p.pos = rp.pos;
      });
      d.judges.forEach((j, i) => {
        let rj = rd?.judges?.[i];
        if (typeof rj === 'string') { try { rj = JSON.parse(rj); } catch { rj = null; } }
        j.name = text(rd?.jurados?.[i]) || text(rj?.name);
        j.confirmed = rj?.confirmed === true;
        j.draft = rj?.draft === true;
        j.sealed = rj?.sealed === true;
        d.voted[i] = j.confirmed || (rd?.votou?.[i] ?? rd?.voted?.[i]) === true;
        j.pick = rj?.pick === 0 || rj?.pick === 1 ? rj.pick : null;
        j.cards.forEach((c, k) => {
          const rc = rj?.cards?.[k];
          COUNTERS.forEach(({ id }) => { c.counters[id] = Math.round(num(rc?.counters?.[id], 0, 99, 0)); });
          SKILLS.forEach(({ id }) => { c.skills[id] = Math.round(num(rc?.skills?.[id], 0, 10, 5) * 2) / 2; });
          c.tags = TAGS.map(t => t[0]).filter(t => Array.isArray(rc?.tags) && rc.tags.includes(t));
        });
      });
      return d;
    });
    const tab = raw.tab === 'resumo' ? 'resumo' : Math.round(num(raw.tab, 0, Math.max(0, duels.length - 1), 0));
    const date = Number.isNaN(Date.parse(raw.date)) ? new Date().toISOString() : raw.date;
    return { id: typeof raw.id === 'string' ? raw.id : newId(), date, duels, tab, judge: Math.round(num(raw.judge, 0, 2, 0)) };
  }

  function load() {
    try { return sanitize(JSON.parse(localStorage.getItem(KEY))); } catch { return null; }
  }
  let saveWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch {
      if (!saveWarned) toast('Este navegador não está salvando os dados. Copie o resultado antes de fechar.');
      saveWarned = true;
    }
  }

  let state = load() || newState();
  let history = [];
  let openPast = null; // id do racha antigo aberto na tela
  let busy = false;    // gravando
  const past = () => history.find(h => h.id === openPast);
  const isAdmin = () => Online.isAdmin;
  const slot = (duel, i) => `${duel.id}_${i}`;
  const canVote = (duel, i) => Online.hasCode(slot(duel, i)); // este aparelho tem o código desse jurado?

  /* ================= Online ================= */
  const rachaPath = id => `publico/rachas/${id}`;
  const duelPath = duel => `${rachaPath(state.id)}/duels/${duel.id}`;
  const fromRemote = (id, r) => sanitize({ id, date: r?.date, duels: Object.keys(r?.duels || {}).sort().map(k => ({ ...r.duels[k], id: k })) });
  const votePath = (duel, i) => `votos/${state.id}/${duel.id}${i === undefined ? '' : `/${i}`}`;

  // Junta o que está no banco com o rascunho do voto deste aparelho.
  function sync() {
    const remote = Online.data.publico;
    const next = remote?.atual && remote.rachas?.[remote.atual] ? fromRemote(remote.atual, remote.rachas[remote.atual]) : null;
    if (!next) return;
    const same = next.id === state.id;
    if (same) next.duels.forEach(d => {
      const mine = state.duels.find(x => x.id === d.id);
      if (mine) d.judges.forEach((j, i) => {
        const m = mine.judges[i];
        if (!canVote(d, i) || m.confirmed || (j.confirmed && !m.draft)) return;
        if (m.draft || !d.voted[i] || m.sealed) d.judges[i] = { ...m, name: j.name, sealed: m.sealed && d.voted[i] };
      });
    });
    const at = same ? next.duels.findIndex(d => d.id === state.duels[state.tab]?.id) : -1;
    next.tab = state.tab === 'resumo' ? 'resumo' : Math.max(0, at);
    next.judge = at >= 0 ? state.judge : myJudge(next.duels[0]);
    state = next;
    history = Object.keys(remote.rachas).filter(id => id !== remote.atual)
      .map(id => fromRemote(id, remote.rachas[id])).filter(h => h?.duels.length)
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    if (openPast && !past()) openPast = null;
    state.duels.forEach(d => {
      [0, 1, 2].forEach(i => { if (canVote(d, i) && d.voted[i] && !d.judges[i].confirmed && !d.judges[i].sealed && !d.judges[i].draft) recoverVote(d, i); });
      if (d.voted[0] && d.voted[1] && !(d.judges[0].confirmed && d.judges[1].confirmed)) openVotes(d);
    });
  }

  // Traz de volta o voto lacrado deste jurado (troca de aba, edição cancelada, memória limpa).
  const working = new Set();
  async function recoverVote({ id }, i) {
    const key = `voto ${id} ${i}`;
    if (working.has(key)) return;
    working.add(key);
    try {
      const raw = JSON.parse(await Online.readOwnVote(state.id, id, i));
      const at = state.duels.findIndex(d => d.id === id);
      const judge = state.duels[at]?.judges[i];
      if (judge && raw && !judge.confirmed && !judge.draft) {
        const clean = sanitize({ duels: [{ judges: { [i]: raw } }] }).duels[0].judges[i];
        Object.assign(judge, { cards: clean.cards, pick: clean.pick, sealed: true });
        render();
      }
    } catch { /* sem internet: tenta de novo na próxima atualização */ }
    working.delete(key);
  }

  // Os dois votaram, mas o placar não abriu (caiu a internet de quem votou por último): qualquer aparelho abre.
  function openVotes({ id }) {
    const key = `abrir ${id}`;
    if (working.has(key) || busy || !Online.loaded.publico) return;
    working.add(key);
    setTimeout(async () => {
      const d = state.duels.find(x => x.id === id);
      try { if (d && !(d.judges[0].confirmed && d.judges[1].confirmed) && await Online.reveal(state.id, id)) onRemote(true); } catch { /* outro aparelho tenta */ }
      working.delete(key);
    }, 2500);
  }

  // Primeiro acesso do administrador nesta versão: traz os duelos do formato antigo ou começa um racha.
  let preparing = false;
  async function prepare() {
    if (preparing || !isAdmin() || !Online.loaded.publico || Online.data.publico?.atual) return;
    preparing = true;
    try {
      const [atual, rachas] = await Promise.all([Online.readAsAdmin('atual'), Online.readAsAdmin('rachas')]);
      const first = newState();
      await send(atual && rachas?.[atual]
        ? { 'publico/atual': atual, 'publico/rachas': rachas }
        : { 'publico/atual': first.id, [rachaPath(first.id)]: { date: first.date } });
    } catch (e) { toast(e.message); }
    preparing = false;
  }

  /* ---------- Convites dos jurados ---------- */
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem I, O, 0 e 1, que confundem
  const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(n => LETTERS[n % 32]).join('');
  const inviteCode = (duel, i) => Online.data.privado?.convites?.[slot(duel, i)] || null;
  // Caminhos que criam (ou trocam) o código de um jurado e cancelam o anterior.
  function invitePaths(duel, i, create = true) {
    const old = inviteCode(duel, i);
    const paths = old ? { [`codigos/${old}`]: null, [`privado/convites/${slot(duel, i)}`]: null } : {};
    if (create) {
      const code = newCode();
      paths[`privado/convites/${slot(duel, i)}`] = code;
      paths[`codigos/${code}`] = { slot: slot(duel, i), racha: state.id, duel: duel.id, judge: i };
    }
    return paths;
  }
  const cancelInvites = duels => Object.assign({}, ...duels.flatMap(d => [0, 1, 2].map(i => invitePaths(d, i, false))));

  function inviteText(duel, i) {
    const n = state.duels.findIndex(d => d.id === duel.id) + 1;
    const code = inviteCode(duel, i);
    return ['⚖️ *Você é jurado do Duelo Remeliano!* 🐱', '',
      `*Duelo ${n}:* ${plain(playerName(duel, 0))} x ${plain(playerName(duel, 1))}`,
      ...(i === 2 ? ['Deu empate, e o seu voto decide!'] : []), '',
      `Abra para votar: ${location.origin}${location.pathname}?codigo=${code}`,
      `Código: *${code}*`, '', '_O código é só seu, não repasse._'].join('\n');
  }

  function invitesBox(duel, r) {
    if (!isAdmin()) return '';
    const row = i => {
      const code = inviteCode(duel, i);
      const voted = duel.voted[i];
      const named = duel.judges[i].name.trim();
      const button = voted ? '' : code ? `<button class="btn" type="button" data-act="copy-invite" data-i="${i}">Copiar convite</button>`
        : named ? `<button class="btn" type="button" data-act="new-invite" data-i="${i}">Gerar código</button>`
          : '<button class="btn" type="button" data-act="edit-duel">Escolher jurado</button>';
      return `<li><div><b>${esc(judgeName(duel, i))}</b><span class="hint">${voted ? '✓ Já votou' : code ? `Código ${code}` : 'Sem código'}</span></div>${button}</li>`;
    };
    const rows = [0, 1, ...(r.needsThird && duel.judges[2].name ? [2] : [])];
    return `<section class="invites"><h2>Convites dos jurados</h2><p class="hint">Mande a cada jurado o convite dele. Só você vê os códigos.</p><ul>${rows.map(row).join('')}</ul></section>`;
  }

  // Lista para escolher alguém do cadastro. Um nome antigo, fora do cadastro, continua aparecendo no próprio duelo.
  function personSelect(name, label, current = '', except = []) {
    const people = roster().map(p => p.name).filter(n => !except.includes(n.toLowerCase()));
    if (current && !people.includes(current)) people.unshift(current);
    return `<select name="${name}" aria-label="${label}" required><option value="">Escolher...</option>${people.map(n => `<option value="${esc(n)}"${n === current ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  }

  const clearVote = (duel, i) => ({ [`${duelPath(duel)}/judges/${i}`]: null, [`${duelPath(duel)}/votou/${i}`]: null, [votePath(duel, i)]: null });

  // Criar ou editar um duelo: jogadores e os 2 jurados, todos vindos do cadastro.
  function duelDialog(duel) {
    const dlg = $('#dialog');
    const missing = 4 - roster().length;
    if (!duel && missing > 0) {
      return ask('Cadastre os jogadores primeiro', `O duelo é montado com quem está na aba Jogadores: 2 jogadores e 2 jurados. ${missing > 1 ? `Faltam ${missing} pessoas` : 'Falta 1 pessoa'} no cadastro.`, 'Ir para Jogadores', () => openSection('jogadores'));
    }
    const player = p => `<fieldset class="${cls(p)}"><legend>Jogador ${p ? 'B' : 'A'}</legend>
      ${personSelect(`p${p}`, `Jogador ${p ? 'B' : 'A'}`, duel?.players[p].name)}
      <select name="pos${p}" aria-label="Posição do jogador ${p ? 'B' : 'A'}">${POSITIONS.map(x => `<option${x === (duel ? duel.players[p].pos : POSITIONS[p + 2]) ? ' selected' : ''}>${x}</option>`).join('')}</select></fieldset>`;
    const judge = i => `<label class="field"><span>Jurado ${i + 1}</span>${personSelect(`j${i}`, `Jurado ${i + 1}`, duel?.judges[i].name)}</label>`;
    dlg.innerHTML = `<form class="duel-form"><h2>${duel ? 'Editar duelo' : 'Novo duelo'}</h2><p class="error" role="status"></p>
      ${player(0)}${player(1)}${judge(0)}${judge(1)}
      <p class="hint">${duel ? 'Trocar um jurado apaga o voto dele e o desempate, e gera um código novo.' : 'Depois de salvar, você recebe um código para mandar a cada jurado.'}</p>
      <div class="actions"><button class="btn primary" type="submit">${duel ? 'Salvar' : 'Criar duelo'}</button><button class="btn quiet" type="button">Cancelar</button></div></form>`;
    const form = $('form', dlg);
    const picks = ['p0', 'p1', 'j0', 'j1'].map(n => form.elements[n]);
    // Quem já foi escolhido num campo fica indisponível nos outros.
    const lockTaken = () => picks.forEach(sel => [...sel.options].forEach(o => {
      o.disabled = Boolean(o.value) && picks.some(x => x !== sel && x.value === o.value);
    }));
    form.onchange = e => {
      const p = ['p0', 'p1'].indexOf(e.target.name);
      if (p >= 0 && roster().find(x => x.name === e.target.value)?.keeper) form.elements[`pos${p}`].value = 'Goleiro';
      lockTaken();
    };
    lockTaken();
    form.onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
      const people = [f.p0, f.p1, f.j0, f.j1];
      const note = t => { $('.error', dlg).textContent = t; dlg.scrollTop = 0; };
      if (people.some(x => !x)) return note('Preencha os 2 jogadores e os 2 jurados.');
      if (new Set(people.map(x => x.toLowerCase())).size < 4) return note('Cada pessoa só pode aparecer uma vez no duelo.');
      const target = duel || newDuel();
      const base = duelPath(target);
      const paths = { [`${base}/created`]: true, [`${base}/players`]: [0, 1].map(p => ({ name: f[`p${p}`], pos: f[`pos${p}`] })) };
      [0, 1].forEach(i => {
        const old = duel?.judges[i];
        const other = 1 - i;
        const name = f[`j${i}`];
        paths[`${base}/jurados/${i}`] = name;
        const swapped = old?.name && old.name !== name;
        if (swapped) {
          Object.assign(paths, clearVote(target, i), clearVote(target, 2), { [`${base}/jurados/2`]: null }, invitePaths(target, 2, false));
          // o voto do outro jurado volta a ficar lacrado até o novo votar
          if (duel.judges[other].confirmed && !(duel.judges[other].name && duel.judges[other].name !== f[`j${other}`])) {
            const { cards, pick } = duel.judges[other];
            Object.assign(paths, { [`${base}/judges/${other}`]: null, [`${base}/votou/${other}`]: true, [votePath(target, other)]: JSON.stringify({ cards, pick, confirmed: true }) });
          }
        }
        if (swapped || (!target.voted[i] && !inviteCode(target, i))) Object.assign(paths, invitePaths(target, i));
      });
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      const ok = await send(paths, duel ? 'Duelo salvo.' : 'Duelo criado! Agora mande os convites.');
      btn.disabled = false;
      if (!ok) return note('Não salvou. Confira a internet e tente de novo.');
      dlg.close();
      if (duel) return;
      goTo(state.duels.findIndex(d => d.id === target.id));
      $('.invites')?.scrollIntoView({ behavior: smooth(), block: 'center' });
    };
    dlg.onclick = e => { if (e.target.closest('button[type=button]')) dlg.close(); };
    dlg.showModal();
    dlg.scrollTop = 0;
  }

  function thirdDialog() {
    const dlg = $('#dialog');
    const duel = duelNow();
    const taken = [playerName(duel, 0), playerName(duel, 1), judgeName(duel, 0), judgeName(duel, 1)].map(x => x.toLowerCase());
    if (!roster().some(p => !taken.includes(p.name.toLowerCase()))) {
      return ask('Ninguém disponível', 'Cadastre mais alguém na aba Jogadores para ser o 3º jurado.', 'Ir para Jogadores', () => openSection('jogadores'));
    }
    dlg.innerHTML = `<form class="duel-form"><h2>3º jurado</h2><p>Quem vai desempatar ${esc(playerName(duel, 0))} x ${esc(playerName(duel, 1))}?</p><p class="error" role="status"></p>
      <label class="field"><span>Do cadastro de jogadores</span>${personSelect('name', '3º jurado', '', taken)}</label>
      <div class="actions"><button class="btn primary" type="submit">Escolher</button><button class="btn quiet" type="button">Cancelar</button></div></form>`;
    $('form', dlg).onsubmit = async e => {
      e.preventDefault();
      const name = $('[name=name]', dlg).value.trim();
      if (!name || taken.includes(name.toLowerCase())) { $('.error', dlg).textContent = name ? 'Essa pessoa já está no duelo.' : 'Escreva o nome.'; return; }
      const btn = $('[type=submit]', dlg);
      btn.disabled = true;
      const ok = await send({ [`${duelPath(duel)}/jurados/2`]: name, ...clearVote(duel, 2), ...invitePaths(duel, 2) }, 'Pronto! Mande o convite para o 3º jurado.');
      btn.disabled = false;
      if (!ok) { $('.error', dlg).textContent = 'Não salvou. Tente de novo.'; return; }
      dlg.close();
      $('.invites')?.scrollIntoView({ behavior: smooth(), block: 'center' });
    };
    dlg.onclick = e => { if (e.target.closest('button[type=button]')) dlg.close(); };
    dlg.showModal();
  }

  async function send(job, message, after) {
    if (busy) return false;
    busy = true;
    document.body.classList.add('saving');
    try {
      const result = await (typeof job === 'function' ? job() : Online.write(job));
      after?.(result);
      sync();
      render();
      if (message) toast(typeof message === 'function' ? message(result) : message);
      return true;
    } catch (e) {
      toast(e.message);
      renderStatus();
      return false;
    } finally {
      busy = false;
      document.body.classList.remove('saving');
    }
  }

  // Não recria a tela no meio de um toque, arraste ou digitação.
  let touching = false;
  let pending = false;
  const typing = () => document.activeElement?.matches('#view input:not([type=range])');
  function onRemote(changed) {
    renderStatus();
    if (!changed) return;
    if (touching || busy || typing()) { pending = true; return; }
    pending = false;
    sync();
    render();
    prepare();
    useLink();
  }
  const flush = () => setTimeout(() => { if (pending) onRemote(true); }, 350);
  document.addEventListener('pointerdown', () => { touching = true; });
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => { touching = false; flush(); }));
  document.addEventListener('focusout', flush);

  function renderStatus() {
    const text = { online: 'Ao vivo', connecting: 'Conectando...', offline: 'Sem conexão, última versão salva' }[Online.status];
    $('#status').innerHTML = `<span class="dot ${Online.status}">${text}</span>
      <button type="button" data-act="${isAdmin() ? 'logout' : 'login'}">${isAdmin() ? 'Administrador, sair' : Online.codeCount ? 'Usar outro código' : 'Entrar'}</button>`;
  }

  // Quem recebeu código entra como jurado; a senha é só do administrador.
  function loginDialog(asAdmin = false) {
    const dlg = $('#dialog');
    dlg.innerHTML = `<form><h2>${asAdmin ? 'Administrador' : 'Entrar como jurado'}</h2>
      <p>${asAdmin ? 'Cadastra jogadores, sorteia os times e cria os duelos.' : 'Digite o código que você recebeu para votar no duelo.'}</p>
      <label class="field"><span>${asAdmin ? 'Senha' : 'Código'}</span>${asAdmin
    ? '<input type="password" autocomplete="current-password" required>'
    : '<input class="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" required>'}</label>
      <p class="error" role="alert"></p>
      <div class="actions"><button class="btn primary" type="submit">Entrar</button>
        <button class="btn quiet" type="button" value="swap">${asAdmin ? 'Tenho um código de jurado' : 'Sou o administrador'}</button>
        <button class="btn quiet" type="button" value="close">Cancelar</button></div></form>`;
    dlg.onclick = e => {
      const b = e.target.closest('button[type=button]');
      if (b?.value === 'swap') loginDialog(!asAdmin);
      else if (b) dlg.close();
    };
    $('form', dlg).onsubmit = async e => {
      e.preventDefault();
      const btn = $('[type=submit]', dlg);
      const value = $('input', dlg).value;
      btn.disabled = true;
      try {
        if (asAdmin) await Online.login(value); else await enterCode(value);
        dlg.close();
        dlg.innerHTML = '';
        if (!asAdmin) return;
        render();
        toast('Você entrou como administrador.');
        prepare();
      } catch (err) { $('.error', dlg).textContent = err.message; btn.disabled = false; }
    };
    if (!dlg.open) dlg.showModal();
    $('input', dlg).focus();
  }

  async function enterCode(code) {
    const invite = await Online.redeem(code);
    sync();
    const at = state.duels.findIndex(d => d.id === invite.duel);
    if (at < 0) throw new Error('Esse duelo já foi encerrado.');
    section = 'duelos';
    goTo(at);
    state.judge = invite.judge;
    render();
    toast(`Você é o ${invite.judge === 2 ? '3º jurado' : `jurado ${invite.judge + 1}`}. Pode votar!`);
    showJudges();
  }

  // Convite aberto pelo link: ...?codigo=ABC123
  let linkUsed = false;
  async function useLink() {
    const code = new URLSearchParams(location.search).get('codigo');
    if (!code || linkUsed || !Online.loaded.publico) return;
    linkUsed = true;
    window.history.replaceState(null, '', location.pathname);
    try { await enterCode(code); } catch (e) { toast(e.message); }
  }

  // Ao abrir um duelo, cai direto no voto de quem está usando o aparelho.
  const myJudge = duel => (duel ? Math.max(0, [0, 1, 2].findIndex(i => canVote(duel, i) && (i < 2 || evaluate(duel).needsThird))) : 0);

  const hasContent = racha => racha.duels.length > 0;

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
  const roster = () => Object.entries(Online.data.privado?.elenco || {}).map(([id, p]) => cleanPlayer(id, p))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  // O administrador vê o sorteio completo; o resto do grupo, só nomes e médias.
  function lastDraw() {
    const open = Online.data.publico?.sorteio;
    if (!open?.teams) return null;
    const full = isAdmin() && Online.data.privado?.sorteio?.date === open.date ? Online.data.privado.sorteio : null;
    const teams = full
      ? list(full.teams).map(t => list(t).map(p => cleanPlayer(p?.id, p))).map(players => ({ average: Sorteio.average(players), players }))
      : list(open.teams).map(t => ({ average: Number(t?.media) || 0, players: list(t?.nomes).map(name => ({ name: String(name).slice(0, 18) })) }));
    return { date: open.date, full: Boolean(full), teams, keepers: list(open.keepers).map(String), relay: list(open.fila).map(String) };
  }
  // O que vai para o banco: completo para o administrador, nomes e médias para o grupo.
  function drawPaths(date, teams, keepers, relay) {
    const open = teams.map(t => ({ media: Math.round(Sorteio.average(t) * 10) / 10, nomes: t.map(p => p.name) }));
    return { 'publico/sorteio': { date, teams: open, keepers, fila: relay }, 'privado/sorteio': { date, teams, keepers } };
  }

  // Ajuste manual: toca em dois jogadores de times diferentes e eles trocam de lugar.
  let adjust = null; // { date, teams, picked: [time, posição] | null, changed }

  const starsHtml = n => `<span class="stars" role="img" aria-label="${n} ${n > 1 ? 'estrelas' : 'estrela'}">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  function traitsHtml(p) {
    const group = good => Sorteio.TRAITS.filter(t => t.good === good && p.traits.includes(t.id)).map(t => t.label).join(', ');
    const [good, bad] = [group(true), group(false)];
    return `${good ? `<span class="good">+ ${good}</span>` : ''}${bad ? `<span class="bad">− ${bad}</span>` : ''}${p.traits.includes('remela') ? '<span class="bond">🐱 Remela de Gato</span>' : ''}`;
  }

  function teamCard({ average, players }, i, moving) {
    const missing = Sorteio.SIZE - players.length;
    return `<article class="team t${i % 5}"><header><h3>Time ${i + 1}</h3><span>Média ${br(average, 1)} ★</span></header>
      ${missing > 0 ? `<p class="hint">${missing > 1 ? `Faltam ${missing}` : 'Falta 1'}: completa revezando com jogadores dos outros times.</p>` : ''}
      <ul>${players.map((p, k) => {
        const body = `<b>${esc(p.name)}</b>${p.stars ? `${starsHtml(p.stars)}<small>${traitsHtml(p)}</small>` : ''}`;
        const on = moving && adjust.picked?.[0] === i && adjust.picked[1] === k;
        return moving ? `<li><button type="button" class="player" data-act="swap-pick" data-t="${i}" data-k="${k}" aria-pressed="${on}">${body}</button></li>` : `<li>${body}</li>`;
      }).join('')}</ul></article>`;
  }

  function relayBox({ teams, relay }) {
    if (!relay.length) return '';
    const last = teams.length;
    const missing = Sorteio.SIZE - teams[last - 1].players.length;
    const team = name => teams.findIndex(t => t.players.some(p => p.name === name));
    return `<div class="relay"><h3>Revezamento do Time ${last}</h3>
      <p class="hint">${missing > 1 ? `Chame os ${missing} primeiros da fila que não estejam` : 'Chame o primeiro da fila que não esteja'} no time adversário. Quem completou vai para o fim da fila.</p>
      <ol>${relay.map(n => `<li class="t${team(n) % 5}"><b>${esc(n)}</b> <small>Time ${team(n) + 1}</small></li>`).join('')}</ol></div>`;
  }

  // O que dá para sortear com quem está marcado.
  function drawStatus(line) {
    const n = line.length, size = Sorteio.SIZE;
    if (n < size * 2) return `${n} na linha. Marque mais ${size * 2 - n} para fechar 2 times de 5.`;
    const rest = n % size;
    return `${n} na linha: ${Math.floor(n / size)} times completos${rest ? `, e ${rest > 1 ? `os ${rest} que sobram formam` : 'quem sobra forma'} o Time ${Math.floor(n / size) + 1}, que reveza com os outros` : ''}.`;
  }

  function drawView() {
    const draw = lastDraw();
    const players = roster();
    const here = players.filter(p => !absent.has(p.id));
    const line = here.filter(p => !p.keeper);
    const ok = line.length >= Sorteio.SIZE * 2;
    if (adjust && (!isAdmin() || adjust.date !== draw?.date)) adjust = null;
    if (adjust) {
      const picked = adjust.picked && adjust.teams[adjust.picked[0]][adjust.picked[1]];
      return `<section id="teams"><h2>Trocar jogadores</h2>
        <p class="hint" role="status">${picked ? `Agora toque em quem entra no lugar de ${esc(picked.name)}.` : 'Toque num jogador e depois em outro de outro time. A média muda na hora.'}</p>
        <div class="teams">${adjust.teams.map((players, i) => teamCard({ average: Sorteio.average(players), players }, i, true)).join('')}</div>
        <div class="actions swap-bar"><button class="btn primary" type="button" data-act="swap-save" ${adjust.changed ? '' : 'disabled'}>Salvar times</button>
        <button class="btn quiet" type="button" data-act="swap-cancel">Cancelar</button></div></section>`;
    }
    const result = draw ? `<section id="teams"><h2>Times sorteados</h2>
        <p class="hint">${new Date(draw.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
        <div class="teams">${draw.teams.map((t, i) => teamCard(t, i)).join('')}</div>
        ${relayBox(draw)}
        ${draw.keepers.length ? `<p class="keepers"><b>${draw.keepers.length > 1 ? 'Goleiros fixos' : 'Goleiro fixo'}:</b> ${draw.keepers.map(esc).join(' e ')}</p>` : ''}
        <div class="actions"><button class="btn primary" type="button" data-act="teams-image">Imagem para o WhatsApp</button>
        <button class="btn" type="button" data-act="copy-teams">Copiar como texto</button>
        ${draw.full ? '<button class="btn" type="button" data-act="swap-start">Trocar jogadores</button>' : ''}</div></section>` : '';
    if (!isAdmin()) {
      return result || '<section class="empty"><h2>Sorteio de times</h2><p>Os times aparecem aqui assim que o administrador fizer o sorteio.</p></section>';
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
        <details><summary>Como o sorteio funciona?</summary><p>O app mistura todo mundo e busca a divisão em que a média de estrelas dos times fica mais parecida. Qualidades e defeitos valem bem menos: só entram para desempatar divisões com a mesma média. Quem tem a marca Remela de Gato ganha uma chance maior de cair no mesmo time, sem garantia e sem desequilibrar as estrelas.</p></details>
      </section>`;
  }

  function rosterView() {
    const players = roster();
    const row = p => {
      const body = `<b>${esc(p.name)}</b>${p.keeper ? '<span class="gk">Goleiro</span>' : starsHtml(p.stars)}<small>${traitsHtml(p)}</small>`;
      return isAdmin() ? `<button type="button" class="player" data-act="edit-player" data-id="${esc(p.id)}">${body}</button>` : `<div class="player">${body}</div>`;
    };
    const line = players.filter(p => !p.keeper).sort((a, b) => b.stars - a.stars);
    const keepers = players.filter(p => p.keeper);
    const add = isAdmin() ? '<button class="btn primary" type="button" data-act="new-player">Adicionar jogador</button>' : '';
    if (!players.length) return `<section class="empty"><h2>Jogadores</h2><p>${isAdmin() ? 'Cadastre o pessoal do racha com estrelas de 1 a 5.' : 'Ninguém cadastrado ainda.'}</p>${add}</section>`;
    return `<section><h2>Jogadores</h2><p class="hint">${line.length} na linha${keepers.length ? `, ${keepers.length} no gol` : ''}${isAdmin() ? '. Toque num nome para editar.' : ''}</p>${add}
      <div class="players">${line.map(row).join('')}</div>
      ${keepers.length ? `<h3 class="sub">Goleiros fixos</h3><div class="players">${keepers.map(row).join('')}</div>` : ''}</section>`;
  }

  function playerDialog(id) {
    const dlg = $('#dialog');
    const player = id ? roster().find(p => p.id === id) : null;
    if (id && !player) return;
    const traits = kind => Sorteio.TRAITS.filter(t => (kind === 'bond' ? t.bond : t.good === kind)).map(t =>
      `<label class="chip ${kind === false ? 'bad' : 'good'}"><input type="checkbox" name="trait" value="${t.id}" ${player?.traits.includes(t.id) ? 'checked' : ''}><span>${t.label}</span></label>`).join('');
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
        <fieldset><legend>Critério especial</legend><div class="chips">${traits('bond')}</div>
          <p class="hint">Quem tem essa marca tem mais chance de cair junto, mas não é garantido.</p></fieldset>
        <p class="hint">Tudo isso só desempata o sorteio, as estrelas vêm primeiro. Só você vê estas informações.</p></div>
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
      const ok = await send({ [`privado/elenco/${id || newId()}`]: { name, keeper, stars: +f.get('stars'), traits: keeper ? [] : f.getAll('trait') } });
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
      if (b.value === 'delete') ask(`Excluir ${player.name}?`, 'Sai da lista de jogadores. Times já sorteados não mudam.', 'Excluir jogador', () => send({ [`privado/elenco/${id}`]: null }, 'Jogador excluído.'));
    };
    dlg.showModal();
    dlg.scrollTop = 0;
  }

  function teamsText() {
    const d = lastDraw();
    const out = ['⚽ *SORTEIO DOS TIMES* 🐱', `*Remela de Gato* | ${new Date(d.date).toLocaleDateString('pt-BR')}`, ''];
    d.teams.forEach((t, i) => {
      const missing = Sorteio.SIZE - t.players.length;
      out.push(`${['🟢', '🔵', '🟠', '🟣', '⚪'][i % 5]} *Time ${i + 1}* (média ${br(t.average, 1)} ⭐)`, ...t.players.map(p => `• ${plain(p.name)}`));
      if (missing > 0) out.push(`_${missing > 1 ? `Faltam ${missing}` : 'Falta 1'}, reveza com os outros times_`);
      out.push('');
    });
    if (d.relay.length) out.push(`🔄 *Fila para completar o Time ${d.teams.length}:*`, d.relay.map((n, i) => `${i + 1}. ${plain(n)}`).join('\n'), '');
    if (d.keepers.length) out.push(`🧤 *${d.keepers.length > 1 ? 'Goleiros' : 'Goleiro'}:* ${d.keepers.map(plain).join(' e ')}`);
    return out.join('\n').trim();
  }

  /* ---------- Imagens para o WhatsApp (1080 px de largura) ---------- */
  const INK = { bg: '#0c100e', card: '#151b18', line: '#2e3a34', text: '#f1f6f3', muted: '#a3b2aa', a: '#1fe58d', b: '#74bcff', gold: '#f5c64f', alert: '#ff8a4c', dark: '#06120c' };
  const loadFonts = () => Promise.all(['800 60px "Saira Condensed"', '600 60px "Saira Condensed"'].map(f => document.fonts.load(f)));
  function newCanvas(W, H) {
    const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const c = cv.getContext('2d');
    const font = (size, weight = 800) => { c.font = `${weight} ${size}px "Saira Condensed", "Arial Narrow", sans-serif`; };
    const fit = (text, max) => { let t = text; while (c.measureText(t).width > max && t.length > 1) t = `${t.slice(0, -2).trimEnd()}…`; return t; };
    const box = (x, y, w, h, radii) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, radii); else c.rect(x, y, w, h); c.fill(); };
    const text = (t, x, y, color, align = 'left', max = 0) => { c.fillStyle = color; c.textAlign = align; c.fillText(max ? fit(t, max) : t, x, y); c.textAlign = 'left'; };
    c.fillStyle = INK.bg;
    c.fillRect(0, 0, W, H);
    return { cv, c, font, fit, box, text };
  }
  // Topo com a foto do grupo, título e data.
  function photoHeader({ c, font, text }, W, HEAD, title, subtitle) {
    const photo = $('#bannerPhoto');
    if (photo.complete && photo.naturalWidth) {
      const k = Math.max(W / photo.naturalWidth, HEAD / photo.naturalHeight);
      const sw = W / k;
      c.drawImage(photo, (photo.naturalWidth - sw) / 2, 0, sw, HEAD / k, 0, 0, W, HEAD);
    }
    const fade = c.createLinearGradient(0, HEAD * .5, 0, HEAD);
    fade.addColorStop(0, '#0c100e00');
    fade.addColorStop(.72, '#0c100ee6');
    fade.addColorStop(1, INK.bg);
    c.fillStyle = fade;
    c.fillRect(0, 0, W, HEAD + 1);
    font(96);
    text(title, 48, HEAD - 78, INK.text);
    font(42, 600);
    text(subtitle, 48, HEAD - 24, INK.a);
  }

  // Mostra a imagem pronta, com envio direto quando o celular permite.
  async function imageDialog(title, name, draw) {
    let blob;
    // toDataURL sai na hora; toBlob espera o navegador ficar ocioso e às vezes demora muitos segundos
    try {
      const raw = atob((await draw()).toDataURL('image/png').split(',')[1]);
      blob = new Blob([Uint8Array.from(raw, ch => ch.charCodeAt(0))], { type: 'image/png' });
    }
    catch { return toast('Não consegui montar a imagem. Copie como texto.'); }
    const file = new File([blob], `${name}.png`, { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    const canShare = Boolean(navigator.canShare?.({ files: [file] }));
    const dlg = $('#dialog');
    dlg.innerHTML = `<h2>${title}</h2><img class="preview" src="${url}" alt="${title}">
      <div class="actions">${canShare ? '<button class="btn primary" type="button" value="share">Enviar no WhatsApp</button>' : ''}
        <a class="btn ${canShare ? '' : 'primary'}" href="${url}" download="${file.name}">Baixar imagem</a>
        <button class="btn quiet" type="button">Fechar</button></div>`;
    dlg.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.value !== 'share') return dlg.close();
      try { await navigator.share({ files: [file] }); dlg.close(); }
      catch (err) { if (err.name !== 'AbortError') { dlg.close(); toast('Não abriu o compartilhamento. Baixe a imagem e envie.'); } }
    };
    dlg.addEventListener('close', () => setTimeout(() => URL.revokeObjectURL(url), 10000), { once: true });
    dlg.showModal();
    dlg.scrollTop = 0;
  }
  const fileDate = iso => new Date(iso).toLocaleDateString('pt-BR').replace(/\//g, '-');

  // Resultado completo de um duelo: placar, radar e todas as notas de cada jurado.
  async function drawDuelCanvas(duel, number, date) {
    await loadFonts();
    const r = evaluate(duel);
    const judges = r.counted.map(j => ({ card: j.cards, name: judgeName(duel, duel.judges.indexOf(j)), vote: vote(j) ?? (j === duel.judges[2] ? j.pick : null) }));
    const names = [0, 1].map(p => playerName(duel, p));
    const ink = [INK.a, INK.b];
    const tags = [0, 1].map(p => TAGS.filter(t => judges.some(j => j.card[p].tags.includes(t[0]))).map(t => t[2]).join(', '));
    const W = 1080, PAD = 48, HEAD = 580, ROW = 60, LABEL = 290;
    const rows = [
      ...COUNTERS.map(k => ({ label: k.label, value: card => String(card.counters[k.id]) })),
      ...SKILLS.map(k => ({ label: k.label, value: card => half(card.skills[k.id]) })),
    ];
    const tableH = 150 + ROW * (rows.length + 2) + 24;
    const tagsH = tags.some(Boolean) ? 70 + tags.filter(Boolean).length * 54 : 0;
    const H = HEAD + 338 + 124 + 500 + tableH + tagsH + 48;
    const g = newCanvas(W, H);
    const { cv, c, font, box, text } = g;
    photoHeader(g, W, HEAD, `Duelo ${number}`, `Remela de Gato, ${new Date(date).toLocaleDateString('pt-BR')}`);

    // placar
    let y = HEAD + 10;
    [0, 1].forEach(p => {
      const x = p ? W * .77 : W * .23;
      font(70);
      text(names[p], x, y + 66, INK.text, 'center', 400);
      font(34, 600);
      text(duel.players[p].pos, x, y + 112, INK.muted, 'center');
      font(150);
      text(grade2(r.averages[p]), x, y + 246, r.winner === p ? INK.gold : ink[p], 'center');
      font(32, 600);
      text('nota média', x, y + 302, INK.muted, 'center');
    });
    font(64);
    text('VS', W / 2, y + 100, INK.text, 'center');
    font(56);
    text(`${r.score[0]} x ${r.score[1]}`, W / 2, y + 196, INK.text, 'center');
    font(32, 600);
    text('votos', W / 2, y + 236, INK.muted, 'center');
    y += 338;

    c.fillStyle = r.winner === null ? INK.alert : INK.gold;
    box(PAD, y, W - PAD * 2, 96, 22);
    font(56);
    text(r.winner === null ? 'Empate: falta o voto do 3º jurado' : `Vencedor: ${names[r.winner]}`, W / 2, y + 68, INK.dark, 'center', W - PAD * 2 - 40);
    y += 124;

    // radar com a média dos votos
    const cx = W / 2, cy = y + 262, R = 165;
    const means = [0, 1].map(p => SKILLS.map(k => judges.reduce((t, j) => t + j.card[p].skills[k.id], 0) / judges.length));
    const pt = (i, v) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / SKILLS.length; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
    const shape = vals => { c.beginPath(); vals.forEach((v, i) => c[i ? 'lineTo' : 'moveTo'](...pt(i, v))); c.closePath(); };
    c.lineWidth = 2;
    c.strokeStyle = INK.line;
    [.2, .4, .6, .8, 1].forEach(k => { shape(SKILLS.map(() => k)); c.stroke(); });
    SKILLS.forEach((_, i) => { c.beginPath(); c.moveTo(cx, cy); c.lineTo(...pt(i, 1)); c.stroke(); });
    [0, 1].forEach(p => {
      shape(means[p].map(v => v / 10));
      c.globalAlpha = .22;
      c.fillStyle = ink[p];
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = ink[p];
      c.lineWidth = 5;
      c.stroke();
    });
    font(38, 600);
    SKILLS.forEach((k, i) => {
      const [x, ly] = pt(i, 1.13);
      const align = Math.abs(x - cx) < 5 ? 'center' : x > cx ? 'left' : 'right';
      text(k.label, x, i === 0 ? ly - 4 : i === 2 || i === 3 ? ly + 30 : ly + 8, INK.text, align);
    });
    y += 500;

    // tabela: uma linha por critério, duas colunas (A e B) por jurado
    c.fillStyle = INK.card;
    box(PAD, y, W - PAD * 2, tableH, 24);
    const colW = (W - PAD * 2 - LABEL) / judges.length;
    const at = (j, p) => PAD + LABEL + colW * j + colW * (p ? .72 : .28);
    judges.forEach((j, n) => {
      const mid = PAD + LABEL + colW * (n + .5);
      font(42);
      text(j.name, mid, y + 62, INK.text, 'center', colW - 20);
      font(30, 600);
      [0, 1].forEach(p => text(names[p], at(n, p), y + 112, ink[p], 'center', colW * .42));
      c.fillStyle = INK.line;
      c.fillRect(PAD + LABEL + colW * n, y + 26, 2, tableH - 52);
    });
    font(42);
    text('Notas', PAD + 26, y + 62, INK.text);
    let ty = y + 134;
    const line = (label, cell, strong) => {
      c.fillStyle = INK.line;
      c.fillRect(PAD + 26, ty, W - PAD * 2 - 52, 2);
      font(strong ? 40 : 36, strong ? 800 : 600);
      text(label, PAD + 26, ty + 42, strong ? INK.text : INK.muted, 'left', LABEL - 36);
      judges.forEach((j, n) => cell(j, n, ty + 43));
      ty += ROW;
    };
    rows.forEach(k => line(k.label, (j, n, by) => { font(40, 600); [0, 1].forEach(p => text(k.value(j.card[p]), at(n, p), by, INK.text, 'center')); }));
    line('Nota final', (j, n, by) => { font(46); [0, 1].forEach(p => text(grade1(tenths(j.card[p])), at(n, p), by, ink[p], 'center')); }, true);
    line('Voto', (j, n, by) => { font(40); text(j.vote === null ? 'Empate' : names[j.vote], PAD + LABEL + colW * (n + .5), by, j.vote === null ? INK.muted : INK.gold, 'center', colW - 20); }, true);
    y += tableH;

    if (tagsH) {
      font(46);
      text('Zoeira', PAD, y + 64, INK.text);
      let zy = y + 118;
      [0, 1].filter(p => tags[p]).forEach(p => {
        font(38);
        const who = `${names[p]}: `;
        text(who, PAD, zy, ink[p]);
        const w = c.measureText(who).width;
        font(38, 600);
        text(tags[p], PAD + w, zy, INK.muted, 'left', W - PAD * 2 - w);
        zy += 54;
      });
    }
    return cv;
  }
  const duelImage = (racha, i) => imageDialog(`Resultado do Duelo ${i + 1}`, `duelo-${i + 1}-${fileDate(racha.date)}`, () => drawDuelCanvas(racha.duels[i], i + 1, racha.date));

  // Times do sorteio.
  async function drawTeamsCanvas(d) {
    await loadFonts();
    const W = 1080, PAD = 48, GAP = 28, HEAD = 610, ROW = 62, BAR = 88;
    const colors = ['#1fe58d', '#74bcff', '#ffb066', '#cda2ff', '#e8eeea'];
    const colW = (W - PAD * 2 - GAP) / 2;
    const rows = [];
    for (let i = 0; i < d.teams.length; i += 2) rows.push(d.teams.slice(i, i + 2));
    const lines = t => t.players.length + (t.players.length < Sorteio.SIZE ? 1 : 0);
    const boxH = pair => BAR + 28 + Math.max(...pair.map(lines)) * ROW + 12;
    const measure = document.createElement('canvas').getContext('2d');
    measure.font = '600 38px "Saira Condensed", "Arial Narrow", sans-serif';
    const queue = []; // fila do revezamento, quebrada em linhas
    d.relay.forEach((n, i) => {
      const item = `${i + 1}. ${n}`;
      const line = queue.length ? `${queue[queue.length - 1]}   ${item}` : '';
      if (line && measure.measureText(line).width <= W - PAD * 2) queue[queue.length - 1] = line; else queue.push(item);
    });
    const relayH = queue.length ? 74 + queue.length * 52 + 20 : 0;
    const H = HEAD + relayH + rows.reduce((h, p) => h + boxH(p) + GAP, 0) + (d.keepers.length ? 84 : 0) + 40;
    const g = newCanvas(W, H);
    const { cv, c, font, fit, box } = g;
    photoHeader(g, W, HEAD, 'Times do racha', `Remela de Gato, ${new Date(d.date).toLocaleDateString('pt-BR')}`);
    let y = HEAD + 12;
    rows.forEach((pair, n) => {
      const h = boxH(pair);
      pair.forEach((t, k) => {
        const i = n * 2 + k;
        const w = pair.length === 1 ? W - PAD * 2 : colW;
        const x = PAD + k * (colW + GAP);
        c.fillStyle = '#151b18';
        box(x, y, w, h, 24);
        c.fillStyle = colors[i % 5];
        box(x, y, w, BAR, [24, 24, 0, 0]);
        c.fillStyle = '#06120c';
        font(54);
        c.fillText(`Time ${i + 1}`, x + 26, y + 62);
        font(38);
        c.textAlign = 'right';
        c.fillText(`Média ${br(t.average, 1)} ★`, x + w - 26, y + 58);
        c.textAlign = 'left';
        c.fillStyle = '#f1f6f3';
        font(48, 600);
        t.players.forEach((p, j) => c.fillText(fit(p.name, w - 52), x + 26, y + BAR + 28 + ROW * j + 44));
        if (t.players.length < Sorteio.SIZE) {
          c.fillStyle = '#a3b2aa';
          font(36, 600);
          c.fillText(fit(`${Sorteio.SIZE - t.players.length > 1 ? `Faltam ${Sorteio.SIZE - t.players.length}` : 'Falta 1'}, reveza com os outros`, w - 52), x + 26, y + BAR + 28 + ROW * t.players.length + 42);
        }
      });
      y += h + GAP;
    });
    if (queue.length) {
      c.fillStyle = '#f1f6f3';
      font(46);
      c.fillText(`Fila para completar o Time ${d.teams.length}`, PAD, y + 46);
      c.fillStyle = '#a3b2aa';
      font(38, 600);
      queue.forEach((line, i) => c.fillText(line, PAD, y + 74 + 52 * i + 36));
      y += relayH;
    }
    if (d.keepers.length) {
      c.fillStyle = '#f5c64f';
      font(46);
      c.fillText(fit(`${d.keepers.length > 1 ? 'Goleiros' : 'Goleiro'}: ${d.keepers.join(' e ')}`, W - PAD * 2), PAD, y + 46);
    }
    return cv;
  }

  function teamsImage() {
    const d = lastDraw();
    return imageDialog('Times sorteados', `times-${fileDate(d.date)}`, () => drawTeamsCanvas(d));
  }

  function openSection(name) {
    adjust = null;
    section = name;
    keep(SECTION_KEY, name);
    render();
    toTop();
  }

  /* ================= Telas ================= */
  function radar(duel, r) {
    const live = !r.counted.length;
    if (live && !canVote(duel, state.judge)) return '<h2>Raio-X do duelo</h2><p class="hint">Aparece quando os dois jurados votarem.</p>';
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
    const caption = live ? 'Prévia do seu voto, só você está vendo' : n === 1 ? 'Notas do voto já salvo' : `Média dos ${n} votos salvos`;
    return `<h2>Raio-X do duelo</h2><p class="hint">${caption}</p>
      <svg viewBox="0 0 360 292" role="img" aria-label="Radar comparando os fundamentos de ${esc(playerName(duel, 0))} e ${esc(playerName(duel, 1))}">
        ${rings}${spokes}${shape(0, '#1fe58d')}${shape(1, '#74bcff')}${labels}
      </svg>
      <p class="legend"><span class="a">${esc(playerName(duel, 0))}</span><span class="b">${esc(playerName(duel, 1))}</span></p>`;
  }

  function resultBox(duel, r) {
    if (r.status === 'tie') {
      const split = r.score[0] === 1;
      const third = duel.judges[2].name.trim();
      const next = third ? `Falta o voto de ${esc(third)}, o 3º jurado.` : isAdmin() ? 'Escolha o 3º jurado para decidir o duelo.' : 'O 3º jurado vai decidir o duelo.';
      const button = canVote(duel, 2) ? '<button class="btn alert" type="button" data-act="third">Dar o voto de desempate</button>'
        : isAdmin() ? `<button class="btn alert" type="button" data-act="choose-third">${third ? 'Trocar 3º jurado' : 'Escolher 3º jurado'}</button>` : '';
      return `<section class="result tie" role="alert">
        <h2>${split ? 'Empate: 1 x 1!' : 'Empate na média!'}</h2>
        <p>${split ? 'Cada jurado escolheu um jogador.' : 'Os dois jogadores ficaram com a mesma nota.'} ${next}</p>${button}
      </section>`;
    }
    if (r.status === 'done') {
      return `<section class="result win">
        <p>Vencedor do duelo</p>
        <h2>${esc(playerName(duel, r.winner))}</h2>
        <p>${r.needsThird ? `Desempate: ${esc(judgeName(duel, 2))}. ` : ''}Nota ${grade2(r.averages[r.winner])}</p>
      </section>`;
    }
    return '';
  }

  function versus(duel, r) {
    const side = p => `<div class="side ${cls(p)} ${r.winner === p ? 'winner' : ''}">
        <p class="who">${esc(playerName(duel, p))}</p><p class="pos">${duel.players[p].pos}</p>
        <strong class="grade">${grade2(r.averages[p])}</strong><span class="hint">nota média</span>
      </div>`;
    return `<section class="versus" aria-label="Placar do duelo">${side(0)}
      <div class="vs"><b>VS</b><strong>${r.score[0]} x ${r.score[1]}</strong><span class="hint">votos</span></div>
      ${side(1)}</section>`;
  }

  function judgePanel(duel, r) {
    const ji = state.judge;
    const judge = duel.judges[ji];
    const grades = judge.cards.map(tenths);
    const names = [0, 1].map(p => esc(playerName(duel, p)));

    const tabs = [0, 1, 2].map(i => {
      const locked = i === 2 && !r.needsThird;
      const needed = i === 2 && r.status === 'tie';
      const sub = locked ? '🔒 Bloqueado' : duel.voted[i] ? '✓ Votou' : canVote(duel, i) ? 'Seu voto' : needed && !duel.judges[2].name ? 'A escolher' : 'Falta votar';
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

    const tags = [0, 1].map(p => `<div class="tags ${cls(p)}"><p>${names[p]}</p><div>${TAGS.map(([id, emoji, label]) =>
      `<button type="button" data-act="tag" data-p="${p}" data-id="${id}" aria-pressed="${judge.cards[p].tags.includes(id)}">${emoji} ${label}</button>`).join('')}</div></div>`).join('');

    const head = `<div class="judge-tabs" role="tablist" id="judgeTabs">${tabs}</div>`;
    const mine = canVote(duel, ji);
    const saved = judge.confirmed || judge.sealed;
    if (!mine && !judge.confirmed) {
      return `<section aria-label="Jurados">${head}<div class="voted"><p>${judge.name.trim() ? `<b>${esc(judge.name)}</b>` : ji === 2 ? 'O 3º jurado' : `O jurado ${ji + 1}`} ${duel.voted[ji] ? 'já votou. O voto fica em segredo até o outro jurado votar.' : 'ainda não votou.'}</p></div></section>`;
    }
    return `<section aria-label="Jurados">${head}
      <div class="live"><span>${names[0]}</span><b class="a" id="live0">${grade1(grades[0])}</b><i>x</i><b class="b" id="live1">${grade1(grades[1])}</b><span>${names[1]}</span></div>
      ${saved ? `<div class="voted"><p>Voto salvo: <b>${esc(judgeName(duel, ji))}</b></p>${judge.sealed ? '<p class="hint">Em segredo até o outro jurado votar.</p>' : ''}
        ${mine ? '<button class="btn" type="button" data-act="reopen">Editar voto</button>' : ''}</div>` : `<div class="voted"><p>Você vota como <b>${esc(judgeName(duel, ji))}</b></p><p class="hint">Ninguém vê seu voto até os dois jurados votarem.</p></div>`}
      <fieldset ${saved ? 'disabled' : ''}>
        <div class="group"><h3>Lances do jogo</h3>${counters}</div>
        <div class="group"><h3>Fundamentos</h3><p class="hint">De 0 a 10, arraste para o lado</p>${skills}</div>
        <div class="group"><h3>Zoeira</h3><p class="hint">Não mexe na nota, só na reputação</p>${tags}</div>
        <div id="minerva">${minerva(duel)}</div>
      </fieldset>
      ${saved ? '' : `<button class="btn primary confirm" id="confirmBtn" type="button" data-act="confirm" ${canConfirm(judge) ? '' : 'disabled'}>Salvar voto</button>
        ${duel.voted[ji] ? '<button class="btn quiet" type="button" data-act="cancel-edit">Cancelar edição</button>' : ''}`}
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
    return `${versus(duel, r)}${resultBox(duel, r)}${invitesBox(duel, r)}
      <section class="radar" id="radar">${radar(duel, r)}</section>
      ${judgePanel(duel, r)}
      <section class="actions">
        ${r.counted.length > 1 ? '<button class="btn primary" type="button" data-act="duel-image">Imagem do resultado</button>' : ''}
        <button class="btn" type="button" data-act="copy-duel">Copiar como texto</button>
        ${isAdmin() ? `<button class="btn" type="button" data-act="edit-duel">Editar duelo</button>
        <button class="btn quiet" type="button" data-act="delete">Excluir Duelo ${state.tab + 1}</button>` : ''}
      </section>`;
  }

  const emptyDuels = () => `<section class="empty"><h2>Nenhum duelo ainda</h2><p>${isAdmin() ? 'Escolha os 2 jogadores e os 2 jurados entre os cadastrados.' : 'Os duelos aparecem aqui quando o administrador criar.'}</p>
    ${isAdmin() ? '<button class="btn primary" type="button" data-act="add">Criar duelo</button>' : ''}</section>`;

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
    return detailed ? `<div class="duel-row">${body}${r.counted.length > 1 ? `<button class="btn row-btn" type="button" data-act="past-image" data-i="${i}">Imagem do resultado</button>` : ''}</div>` : `<button class="duel-row" type="button" data-act="tab" data-i="${i}">${body}</button>`;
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
      <section><h2>Duelos da noite</h2>${state.duels.map((d, i) => duelRow(d, i)).join('') || '<p class="hint">Nenhum duelo criado ainda.</p>'}</section>
      <section class="actions">
        <button class="btn primary" type="button" data-act="copy-all">Copiar para WhatsApp</button>
        ${isAdmin() ? `<button class="btn" type="button" data-act="archive">Encerrar racha e começar outro</button>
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
        ${isAdmin() ? `<button class="btn" type="button" data-act="edit-past">Editar este racha</button>
        <button class="btn quiet" type="button" data-act="delete-past">Excluir do histórico</button>` : ''}
      </section>`;
  }

  function renderTabs() {
    const open = visibleSection();
    $('#tabbar').innerHTML = SECTIONS.filter(x => x[0] !== 'jogadores' || isAdmin()).map(([id, label]) => `<button type="button" data-act="section" data-i="${id}" ${open === id ? 'aria-current="page"' : ''}><b>${label}</b></button>`).join('');
    $('#dueltabs').hidden = open !== 'duelos';
    const old = $('.tabscroll');
    const left = old ? old.scrollLeft : 0;
    const short = { open: 'Em aberto', tie: 'Empate: 3º jurado', done: 'Finalizado' };
    $('#dueltabs').innerHTML = `<div class="tabscroll">${state.duels.map((d, i) => {
      const st = evaluate(d).status;
      return `<button type="button" data-act="tab" data-i="${i}" ${state.tab === i ? 'aria-current="page"' : ''}><b>Duelo ${i + 1}</b><small class="st-${st}">${short[st]}</small></button>`;
    }).join('')}${isAdmin() && state.duels.length < MAX_DUELS ? '<button type="button" class="add" data-act="add"><b>+ Novo Duelo</b></button>' : ''}</div>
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

  // A aba Jogadores (estrelas, qualidades e defeitos) é só do administrador.
  const visibleSection = () => (section === 'jogadores' && !isAdmin() ? 'sorteio' : section);

  function render() {
    const open = visibleSection();
    $('#view').innerHTML = open === 'sorteio' ? drawView() : open === 'jogadores' ? rosterView()
      : state.tab !== 'resumo' ? (duelNow() ? duelView() : emptyDuels()) : openPast === null ? summaryView() : pastView();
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
    state.tab = tab === 'resumo' ? tab : Math.max(0, tab);
    state.judge = myJudge(duelNow());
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

  async function copy(text, message = 'Copiado! Agora é só colar no grupo.') {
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
    if (ok) return toast(message);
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
      const date = new Date().toISOString();
      if (await send(drawPaths(date, teams, keepers, Sorteio.relay(teams).map(p => p.name)), 'Times sorteados!')) $('#teams').scrollIntoView({ behavior: smooth(), block: 'start' });
    },
    'swap-start'() {
      const d = lastDraw();
      adjust = { date: d.date, teams: d.teams.map(t => [...t.players]), picked: null, changed: false };
      render();
      $('#teams').scrollIntoView({ block: 'start' });
    },
    'swap-pick'(el) {
      const here = [+el.dataset.t, +el.dataset.k];
      const from = adjust.picked;
      if (!from) adjust.picked = here;
      else if (from[0] === here[0]) adjust.picked = from[1] === here[1] ? null : here; // mesmo time: só muda a escolha
      else {
        const t = adjust.teams;
        [t[from[0]][from[1]], t[here[0]][here[1]]] = [t[here[0]][here[1]], t[from[0]][from[1]]];
        Object.assign(adjust, { picked: null, changed: true });
      }
      render();
    },
    'swap-cancel'() { adjust = null; render(); },
    async 'swap-save'() {
      const { date, teams } = adjust;
      const { keepers, relay } = lastDraw();
      // quem saiu dos times fechados dá a vez, na mesma posição da fila, a quem entrou
      const inFull = teams.filter(t => t.length === Sorteio.SIZE).flat().map(p => p.name);
      const entered = inFull.filter(n => !relay.includes(n));
      const queue = relay.map(n => (inFull.includes(n) ? n : entered.shift())).filter(Boolean);
      await send(drawPaths(date, teams, keepers, queue), 'Times atualizados!', () => { adjust = null; });
    },
    'teams-image': teamsImage,
    'duel-image': () => duelImage(state, state.tab),
    'past-image': el => duelImage(past(), +el.dataset.i),
    'copy-teams': () => copy(teamsText()),
    photo: photoMenu,
    tab: el => goTo(el.dataset.i === 'resumo' ? 'resumo' : +el.dataset.i),
    login: () => loginDialog(),
    logout() {
      ask('Sair como administrador?', 'Para voltar, você vai precisar da senha.', 'Sair', () => { Online.logout(); render(); });
    },
    add() { if (state.duels.length < MAX_DUELS) duelDialog(); },
    'edit-duel': () => duelDialog(duelNow()),
    'choose-third': thirdDialog,
    'copy-invite': el => copy(inviteText(duelNow(), +el.dataset.i), 'Convite copiado! Mande só para esse jurado.'),
    'new-invite': el => send(invitePaths(duelNow(), +el.dataset.i), 'Código gerado.'),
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
      const { cards, pick } = judge;
      const vote = JSON.stringify({ cards, pick, confirmed: true });
      const ok = await send(() => Online.saveVote(state.id, duel.id, at, vote),
        open => (open ? 'Voto salvo!' : 'Voto salvo em segredo!'),
        open => {
          const now = state.duels.find(d => d.id === duel.id);
          if (now) Object.assign(now.judges[at], { draft: false, sealed: !open });
        });
      if (!ok || state.tab === 'resumo' || !duelNow()) return;
      if (evaluate(duelNow()).status === 'open') return showJudges();
      $('.result').scrollIntoView({ behavior: smooth(), block: 'center' });
    },
    reopen() { Object.assign(duelNow().judges[state.judge], { confirmed: false, sealed: false, draft: true }); render(); },
    'cancel-edit'() { duelNow().judges[state.judge].draft = false; sync(); render(); },
    'copy-duel': () => copy(duelText(duelNow(), state.tab)),
    'copy-all': () => copy(summaryText()),
    delete() {
      const i = state.tab;
      ask(`Excluir o Duelo ${i + 1}?`, 'As notas e os votos deste duelo serão apagados.', 'Excluir duelo', () => {
        const next = Math.min(i, state.duels.length - 2);
        send({ [duelPath(state.duels[i])]: null, [votePath(state.duels[i])]: null, ...cancelInvites([state.duels[i]]) }, 'Duelo excluído.').then(ok => ok && goTo(next));
      });
    },
    archive() {
      if (!hasContent(state)) return toast('Ainda não tem nada para salvar neste racha.');
      const open = state.duels.filter(d => evaluate(d).status !== 'done').length;
      ask('Encerrar e começar outro?', `Este racha vai para "Rachas salvos", os códigos dos jurados param de valer e você começa um novo em branco.${open ? ` Atenção: ${open} ${open > 1 ? 'duelos ainda não foram finalizados' : 'duelo ainda não foi finalizado'}.` : ''}`, 'Encerrar racha', () => {
        const next = newState();
        send({ 'publico/atual': next.id, [rachaPath(next.id)]: { date: next.date }, ...cancelInvites(state.duels) }, 'Racha guardado! Ele está no Resumo.').then(ok => ok && goTo(0));
      });
    },
    reset() {
      ask('Apagar este racha?', 'Os duelos e votos deste racha serão apagados para todo mundo, sem ir para o histórico. Os rachas já salvos continuam lá.', 'Apagar', () => {
        const next = newState();
        send({ 'publico/atual': next.id, [rachaPath(next.id)]: { date: next.date }, [rachaPath(state.id)]: null, [`votos/${state.id}`]: null, ...cancelInvites(state.duels) }, 'Racha novo, bora pro jogo!').then(ok => ok && goTo(0));
      });
    },
    'open-past'(el) { openPast = el.dataset.i; render(); toTop(); },
    'close-past': () => goTo('resumo'),
    'copy-past': () => copy(summaryText(past())),
    'edit-past'() {
      const keep = hasContent(state);
      ask('Editar este racha?', `Ele volta para as abas de duelo.${keep ? ' O racha atual fica guardado em "Rachas salvos".' : ''}`, 'Editar racha', () => {
        const paths = { 'publico/atual': openPast, ...cancelInvites(state.duels) };
        if (!keep) Object.assign(paths, { [rachaPath(state.id)]: null, [`votos/${state.id}`]: null });
        send(paths).then(ok => ok && goTo(0));
      });
    },
    'delete-past'() {
      ask('Excluir do histórico?', `O racha de ${dateBr(past())} será apagado para todo mundo e não dá para recuperar.`, 'Excluir racha', () => {
        send({ [rachaPath(openPast)]: null, [`votos/${openPast}`]: null }, 'Racha excluído.').then(ok => ok && goTo('resumo'));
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
    }
  });

  document.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'photoInput') {
      if (el.files[0]) loadPhoto(el.files[0]);
      el.value = '';
    }
  });

  navigator.storage?.persist?.().catch(() => {}); // pede ao navegador para não descartar os dados
  applyPhoto();
  sync();
  render();
  Online.start(onRemote);
})();
