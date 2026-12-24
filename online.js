/* Conexão com o Firebase.
   publico  -> todo mundo lê (duelos, votos, times com média)
   privado  -> só o administrador (jogadores, estrelas, convites)
   votos    -> voto lacrado; o banco só abre um duelo quando os 2 jurados votaram
   codigos  -> um registro por convite; só abre para quem sabe o código
   acessos  -> liga um aparelho ao convite que ele usou
   Quem garante isso são as regras do banco (database.rules.json), não esta página. */
const Online = (() => {
  'use strict';

  const DB = 'https://duelo-remeliano-default-rtdb.firebaseio.com';
  const API_KEY = 'AIzaSyClNoGhY9bkoKcuWpmlhRUcRXrbwF4_9jo'; // pública por natureza, só identifica o projeto
  const ACCOUNTS_URL = 'https://identitytoolkit.googleapis.com/v1/accounts';
  const REFRESH_URL = 'https://securetoken.googleapis.com/v1/token';
  const ADMIN_EMAIL = 'jurado@remela.com';
  const ADMIN_KEY = 'duelo-remeliano:jurado';
  const DEVICE_KEY = 'duelo-remeliano:aparelho';
  const CODES_KEY = 'duelo-remeliano:codigos';
  const CACHE = { publico: 'duelo-remeliano:publico', privado: 'duelo-remeliano:privado' };

  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const store = (key, value) => {
    try { value ? localStorage.setItem(key, JSON.stringify(value)) : localStorage.removeItem(key); } catch { /* sem espaço */ }
  };

  let admin = read(ADMIN_KEY);          // sessão do administrador
  let device = read(DEVICE_KEY);        // identidade anônima deste aparelho, para votar com código
  let codes = read(CODES_KEY) || {};    // { "duelo_jurado": "CÓDIGO" }
  const data = { publico: read(CACHE.publico), privado: admin ? read(CACHE.privado) : null };
  const loaded = { publico: false, privado: false };
  let status = 'connecting'; // connecting | online | offline
  let notify = () => {};

  // Aplica um valor num caminho, como o Firebase faz; null apaga.
  function setPath(path, value) {
    const keys = path.split('/').filter(Boolean);
    if (!(keys[0] in data)) return;
    let node = data;
    keys.slice(0, -1).forEach(k => {
      if (!node[k] || typeof node[k] !== 'object') node[k] = {};
      node = node[k];
    });
    const last = keys[keys.length - 1];
    if (value === null && keys.length > 1) delete node[last]; else node[last] = value;
  }

  /* ---------- Leitura ao vivo ---------- */
  function liveStream(root, getToken) {
    let source = null;
    let retry = null;
    let failures = 0;
    async function connect() {
      clearTimeout(retry);
      source?.close();
      source = null;
      let query = '';
      if (getToken) {
        try { query = `?auth=${encodeURIComponent(await getToken(failures > 1))}`; }
        catch { if (admin) retry = setTimeout(connect, 5000); return; }
      }
      source?.close();
      const es = source = new EventSource(`${DB}/${root}.json${query}`);
      const receive = merge => e => {
        if (es !== source) return;
        const msg = JSON.parse(e.data);
        const before = JSON.stringify(data[root]);
        if (merge) Object.entries(msg.data || {}).forEach(([k, v]) => setPath(`${root}/${msg.path}/${k}`, v));
        else setPath(`${root}/${msg.path}`, msg.data);
        const first = !loaded[root];
        loaded[root] = true;
        failures = 0;
        if (root === 'publico') status = 'online';
        store(CACHE[root], data[root]);
        notify(first || before !== JSON.stringify(data[root]));
      };
      es.addEventListener('put', receive(false));
      es.addEventListener('patch', receive(true));
      es.onerror = () => {
        if (es !== source) return;
        es.close();
        failures += 1;
        if (root === 'publico' && status !== 'offline') { status = 'offline'; notify(false); }
        clearTimeout(retry);
        retry = setTimeout(connect, 5000);
      };
    }
    return { connect, close() { clearTimeout(retry); source?.close(); source = null; } };
  }
  const publicStream = liveStream('publico');
  const privateStream = liveStream('privado', force => adminToken(force));

  // O celular derruba a conexão com a tela apagada; reconecta ao voltar.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (status === 'online' && Date.now() - hiddenAt < 10000) return;
    publicStream.connect();
    if (admin) privateStream.connect();
  });

  /* ---------- Login ---------- */
  async function post(url, body, type = 'application/json') {
    let res;
    try { res = await fetch(`${url}?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': type }, body }); }
    catch { throw new Error('Sem internet. Tente de novo.'); }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error('Falha ao entrar. Tente de novo.'), { code: json.error?.message || String(res.status) });
    return json;
  }
  const session = r => ({ token: r.idToken || r.id_token, refresh: r.refreshToken || r.refresh_token, uid: r.localId || r.user_id, until: Date.now() + (r.expiresIn || r.expires_in) * 1000 });
  const refresh = async s => session(await post(REFRESH_URL, `grant_type=refresh_token&refresh_token=${encodeURIComponent(s.refresh)}`, 'application/x-www-form-urlencoded'));
  const fresh = (s, force) => !force && Date.now() < s.until - 60000;

  async function login(password) {
    try {
      admin = session(await post(`${ACCOUNTS_URL}:signInWithPassword`, JSON.stringify({ email: ADMIN_EMAIL, password, returnSecureToken: true })));
      store(ADMIN_KEY, admin);
    } catch (e) {
      if (/PASSWORD|CREDENTIAL|EMAIL_NOT/.test(e.code)) throw new Error('Senha errada.');
      if (/TOO_MANY/.test(e.code)) throw new Error('Muitas tentativas. Espere alguns minutos.');
      throw e;
    }
    privateStream.connect();
  }

  function logout() {
    admin = null;
    data.privado = null;
    loaded.privado = false;
    store(ADMIN_KEY, null);
    store(CACHE.privado, null);
    privateStream.close();
  }

  async function adminToken(force) {
    if (!admin) throw new Error('Só o administrador pode fazer isso.');
    if (fresh(admin, force)) return admin.token;
    try {
      admin = await refresh(admin);
      store(ADMIN_KEY, admin);
      return admin.token;
    } catch (e) {
      if (!e.code) throw e;
      logout();
      notify(true);
      throw new Error('Seu acesso expirou. Entre de novo como administrador.');
    }
  }

  async function deviceToken(force) {
    if (device && fresh(device, force)) return device.token;
    if (device) {
      try {
        device = await refresh(device);
        store(DEVICE_KEY, device);
        return device.token;
      } catch (e) {
        if (!e.code) throw e;
        device = null; // identidade perdida: os códigos precisam ser usados de novo
      }
    }
    device = session(await post(`${ACCOUNTS_URL}:signUp`, '{"returnSecureToken":true}'));
    store(DEVICE_KEY, device);
    if (Object.keys(codes).length) await patch(Object.fromEntries(Object.entries(codes).map(([slot, c]) => [`acessos/${device.uid}/${slot}`, c])), deviceToken);
    return device.token;
  }

  /* ---------- Gravação ---------- */
  // Grava vários caminhos de uma vez: ou salva tudo, ou nada.
  async function patch(paths, getToken) {
    const body = JSON.stringify(paths);
    const send = async force => {
      const query = getToken ? `?auth=${encodeURIComponent(await getToken(force))}` : '';
      try { return await fetch(`${DB}/.json${query}`, { method: 'PATCH', body }); }
      catch { throw new Error('Sem internet: não salvou. Tente de novo.'); }
    };
    let res = await send(false);
    if (res.status === 401 && getToken) res = await send(true);
    if (res.status === 401) throw Object.assign(new Error('Você não tem permissão para isso.'), { denied: true });
    if (!res.ok) throw new Error('O servidor recusou. Não salvou, tente de novo.');
    Object.entries(JSON.parse(body)).forEach(([k, v]) => setPath(k, v));
    Object.keys(CACHE).forEach(root => store(CACHE[root], data[root]));
  }

  async function get(path, token) {
    let res;
    try { res = await fetch(`${DB}/${path}.json${token ? `?auth=${encodeURIComponent(token)}` : ''}`); }
    catch { throw new Error('Sem internet. Tente de novo.'); }
    if (!res.ok) throw Object.assign(new Error('O servidor recusou. Tente de novo.'), { denied: res.status === 401 });
    return res.json();
  }

  // Usa um código de jurado neste aparelho. Devolve { racha, duel, judge }.
  async function redeem(raw) {
    const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const invalid = new Error('Código não encontrado. Confira com o administrador.');
    if (code.length !== 6) throw invalid;
    const invite = await get(`codigos/${code}`);
    if (!invite?.slot) throw invalid;
    const t = await deviceToken();
    await patch({ [`acessos/${device.uid}/${invite.slot}`]: code }, async force => (force ? deviceToken(true) : t));
    codes = { ...codes, [invite.slot]: code };
    store(CODES_KEY, codes);
    return invite;
  }

  const duelRoot = (racha, duel) => `publico/rachas/${racha}/duels/${duel}`;

  // Guarda o voto lacrado. Devolve true se os dois jurados já votaram e o placar abriu.
  async function saveVote(racha, duel, judge, vote) {
    try {
      await patch({ [`votos/${racha}/${duel}/${judge}`]: vote, [`${duelRoot(racha, duel)}/votou/${judge}`]: true }, deviceToken);
    } catch (e) { throw e.denied ? new Error('Seu código não vale mais neste duelo. Peça outro ao administrador.') : e; }
    try { return await reveal(racha, duel); }
    catch { throw new Error('Voto guardado, mas o placar não atualizou. Toque em salvar de novo.'); }
  }

  // Copia os votos para a área pública. O banco só aceita se os dois existirem e a cópia for idêntica.
  async function reveal(racha, duel) {
    let votes;
    try { votes = await get(`votos/${racha}/${duel}`); }
    catch (e) { if (e.denied) return false; throw e; }
    await patch(Object.fromEntries(Object.entries(votes).filter(([, v]) => typeof v === 'string').map(([i, v]) => [`${duelRoot(racha, duel)}/judges/${i}`, v])), null);
    return true;
  }

  const readOwnVote = async (racha, duel, judge) => get(`votos/${racha}/${duel}/${judge}`, await deviceToken());

  ['duelo-remeliano:online', 'duelo-remeliano:historico'].forEach(k => store(k, null)); // sobras da versão anterior

  return {
    start(callback) { notify = callback; publicStream.connect(); if (admin) privateStream.connect(); },
    login, logout, redeem, saveVote, reveal, readOwnVote,
    write: paths => patch(paths, adminToken),
    readAsAdmin: async path => get(path, await adminToken()),
    hasCode: slot => Boolean(codes[slot]),
    get codeCount() { return Object.keys(codes).length; },
    get data() { return data; },
    get loaded() { return loaded; },
    get status() { return status; },
    get isAdmin() { return Boolean(admin); },
  };
})();
