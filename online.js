/* Conexão com o Firebase: leitura ao vivo para todos, gravação só com a senha do racha. */
const Online = (() => {
  'use strict';

  // Dados públicos do projeto. Quem protege o banco são as regras do Firebase, não esta chave.
  const DB = 'https://duelo-remeliano-default-rtdb.firebaseio.com';
  const API_KEY = 'AIzaSyClNoGhY9bkoKcuWpmlhRUcRXrbwF4_9jo';
  const LOGIN_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword';
  const REFRESH_URL = 'https://securetoken.googleapis.com/v1/token';
  const JUDGE_EMAIL = 'jurados@duelo-remeliano.web.app';
  const CACHE_KEY = 'duelo-remeliano:online';
  const AUTH_KEY = 'duelo-remeliano:jurado';

  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const store = (key, value) => {
    try { value ? localStorage.setItem(key, JSON.stringify(value)) : localStorage.removeItem(key); } catch { /* sem espaço */ }
  };

  let data = read(CACHE_KEY);
  let auth = read(AUTH_KEY);
  let status = 'connecting'; // connecting | online | offline
  let loaded = false;        // já recebeu os dados do servidor nesta visita
  let source = null;
  let retry = null;
  let notify = () => {};

  // Aplica um valor num caminho ("rachas/x/duels/y"), como o Firebase faz; null apaga.
  function setPath(path, value) {
    const keys = path.split('/').filter(Boolean);
    if (!keys.length) { data = value; return; }
    if (!data || typeof data !== 'object') data = {};
    let node = data;
    keys.slice(0, -1).forEach(k => {
      if (!node[k] || typeof node[k] !== 'object') node[k] = {};
      node = node[k];
    });
    const last = keys[keys.length - 1];
    if (value === null) delete node[last]; else node[last] = value;
  }

  function setStatus(next) {
    if (status === next) return;
    status = next;
    notify(false);
  }

  function connect() {
    clearTimeout(retry);
    source?.close();
    const es = source = new EventSource(`${DB}/.json`);
    const receive = merge => e => {
      if (es !== source) return;
      const msg = JSON.parse(e.data);
      const before = JSON.stringify(data);
      if (merge) Object.entries(msg.data || {}).forEach(([k, v]) => setPath(`${msg.path}/${k}`, v));
      else setPath(msg.path, msg.data);
      const first = !loaded;
      loaded = true;
      status = 'online';
      store(CACHE_KEY, data);
      notify(first || before !== JSON.stringify(data));
    };
    es.addEventListener('put', receive(false));
    es.addEventListener('patch', receive(true));
    es.onerror = () => {
      if (es !== source) return;
      setStatus('offline');
      clearTimeout(retry);
      retry = setTimeout(connect, 5000);
    };
  }

  async function post(url, body, type) {
    let res;
    try { res = await fetch(`${url}?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': type }, body }); }
    catch { throw new Error('Sem internet. Tente de novo.'); }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error('Falha no login.'), { code: json.error?.message || '' });
    return json;
  }

  async function login(password) {
    try {
      const r = await post(LOGIN_URL, JSON.stringify({ email: JUDGE_EMAIL, password, returnSecureToken: true }), 'application/json');
      auth = { token: r.idToken, refresh: r.refreshToken, until: Date.now() + r.expiresIn * 1000 };
      store(AUTH_KEY, auth);
    } catch (e) {
      if (/PASSWORD|CREDENTIAL|EMAIL_NOT/.test(e.code)) throw new Error('Senha errada. Confira com quem organiza o racha.');
      if (/TOO_MANY/.test(e.code)) throw new Error('Muitas tentativas. Espere alguns minutos.');
      throw e;
    }
  }

  function logout() { auth = null; store(AUTH_KEY, null); }

  async function token(force) {
    if (!auth) throw new Error('Entre com a senha do racha.');
    if (!force && Date.now() < auth.until - 60000) return auth.token;
    try {
      const r = await post(REFRESH_URL, `grant_type=refresh_token&refresh_token=${encodeURIComponent(auth.refresh)}`, 'application/x-www-form-urlencoded');
      auth = { token: r.id_token, refresh: r.refresh_token, until: Date.now() + r.expires_in * 1000 };
      store(AUTH_KEY, auth);
      return auth.token;
    } catch (e) {
      if (!e.code) throw e;
      logout();
      throw new Error('Seu acesso expirou. Entre de novo com a senha do racha.');
    }
  }

  // Grava vários caminhos de uma vez: ou salva tudo, ou nada.
  async function write(paths) {
    const body = JSON.stringify(paths);
    const send = async force => {
      const t = await token(force);
      try { return await fetch(`${DB}/.json?auth=${encodeURIComponent(t)}`, { method: 'PATCH', body }); }
      catch { throw new Error('Sem internet: não salvou. Tente de novo.'); }
    };
    let res = await send(false);
    if (res.status === 401) res = await send(true);
    if (!res.ok) throw new Error('O servidor recusou. Não salvou, tente de novo.');
    Object.entries(JSON.parse(body)).forEach(([k, v]) => setPath(k, v));
    store(CACHE_KEY, data);
  }

  // O celular derruba a conexão com a tela apagada; reconecta ao voltar.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (source && (status !== 'online' || Date.now() - hiddenAt > 10000)) connect();
  });

  return {
    start(callback) { notify = callback; connect(); },
    login, logout, write,
    get data() { return data; },
    get loaded() { return loaded; },
    get status() { return status; },
    get isJudge() { return Boolean(auth); },
  };
})();
