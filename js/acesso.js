// Conta, liberação e painel. Quem decide o acesso é o banco; aqui só se mostra a resposta.
{
  const $ = id => document.getElementById(id);
  const TELAS = ['inicio', 'cadastro', 'entrar', 'recuperar', 'nova', 'completar', 'espera', 'area', 'painel'];
  const { url, chave, google } = window.ADUELA || {};
  const sb = url && chave && window.supabase
    ? window.supabase.createClient(url, chave, { auth: { detectSessionInUrl: false } }) : null;
  const FORA = 'O cadastro ainda não está ligado. Tente mais tarde.';
  const REDE = 'Não foi possível falar com o servidor. Verifique a internet e tente de novo.';
  const data = v => new Date(v).toLocaleDateString('pt-BR');
  let trocando = false;
  let volta = 0, cadastros = [], filtro = 'todos';

  const erro = e => {
    const c = e?.code || '', m = e?.message || '';
    if (c === 'invalid_credentials') return 'E-mail ou senha incorretos.';
    if (c === 'user_already_exists' || c === 'email_exists') return 'Este e-mail já tem conta. Use Entrar.';
    if (c === 'weak_password') return 'Senha fraca. Use pelo menos 8 caracteres e evite senhas comuns.';
    if (c === 'email_address_invalid' || c === 'validation_failed') return 'Confira o e-mail digitado.';
    if (c === 'email_not_confirmed') return 'Falta confirmar o cadastro. Abra o e-mail que enviamos e clique no link.';
    if (c === 'same_password') return 'Escolha uma senha diferente da atual.';
    if (c === 'email_address_not_authorized') return 'O envio para este e-mail ainda não está ligado. Fale com quem convidou você.';
    if (/rate_limit/.test(c) || e?.status === 429) return 'Muitas tentativas seguidas. Espere alguns minutos.';
    if (/Acesso negado/.test(m)) return 'Esta conta não tem acesso ao painel.';
    return REDE;
  };
  const acesso = async () => {
    const { data: d, error } = await sb.rpc('meu_acesso');
    if (error) throw error;
    return d[0] || { situacao: 'pendente', admin: false, nome: '' };
  };
  const destino = a => a.admin ? 'painel' : a.situacao === 'bloqueado' ? 'espera' : a.incompleto ? 'completar' : a.situacao === 'liberado' ? 'area' : 'espera';
  const mostrar = k => {
    const antes = TELAS.find(t => !$(t).hidden);
    TELAS.forEach(t => { $(t).hidden = t !== k; });
    if (antes !== k) scrollTo({ top: 0, behavior: 'instant' });
  };
  const trocar = k => { if (location.hash !== '#' + k) history.replaceState(null, '', '#' + k); };

  const AVISO = {
    pendente: ['Cadastro recebido', 'Falta só a liberação', 'Seu cadastro está em análise. Depois da liberação, entre com o mesmo e-mail e senha.'],
    vencido: ['Seu prazo terminou', 'Peça a renovação', 'O período de acesso acabou. Fale com quem convidou você para liberar de novo.'],
    bloqueado: ['Acesso bloqueado', 'Esta conta está sem acesso', 'Se achar que é engano, fale com quem convidou você.']
  };
  const preencher = (k, a) => {
    if (k === 'espera') {
      const t = AVISO[a.situacao] || AVISO.pendente;
      $('wt').textContent = t[0]; $('wh').textContent = t[1]; $('wp').textContent = t[2];
    }
    if (k === 'area') {
      const n = a.nome.trim().split(/\s+/)[0];
      $('ola').textContent = n ? 'Bem-vindo, ' + n : 'Bem-vindo';
      $('atl').textContent = a.admin ? 'Seu acesso' : 'Seu acesso vale até';
      $('ate').textContent = a.admin ? 'Administrador' : data(a.valido_ate);
    }
  };

  async function rota() {
    const v = ++volta, h = location.hash.slice(1), quer = TELAS.includes(h) ? h : 'inicio';
    if (quer === 'inicio') {
      mostrar('inicio');
      if (h === 'como') $('como').scrollIntoView();
      return;
    }
    if (quer === 'recuperar') { mostrar('recuperar'); return; }
    if (quer === 'nova' && trocando) { mostrar('nova'); return; }
    if (!sb) { mostrar(quer === 'cadastro' ? 'cadastro' : 'entrar'); $('ec').textContent = $('ee').textContent = FORA; return; }
    const { data: { session } } = await sb.auth.getSession();
    if (v !== volta) return;
    if (!session) { const k = quer === 'cadastro' ? 'cadastro' : 'entrar'; trocar(k); mostrar(k); return; }
    try {
      const a = await acesso();
      if (v !== volta) return;
      const k = a.admin && quer === 'area' ? 'area' : destino(a);
      trocar(k); preencher(k, a); mostrar(k);
      if (k === 'painel') await carregar();
    } catch (e) {
      if (v !== volta) return;
      mostrar('entrar'); $('ee').textContent = erro(e);
    }
  }

  // Máscara do telefone: (11) 91234-5678 ou (11) 1234-5678, mantendo o cursor no lugar.
  const mascara = v => {
    let d = v.replace(/\D/g, '');
    if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
    d = d.slice(0, 11);
    if (d.length < 3) return d && '(' + d;
    const n = d.slice(2), corte = n.length > 8 ? 5 : 4;
    return '(' + d.slice(0, 2) + ') ' + (n.length > corte ? n.slice(0, corte) + '-' + n.slice(corte) : n);
  };
  [$('c3'), $('k1')].forEach(campo => campo.addEventListener('input', e => {
    const c = e.target, antes = c.value.slice(0, c.selectionStart).replace(/\D/g, '').length, fim = c.selectionStart === c.value.length;
    c.value = mascara(c.value);
    let p = c.value.length;
    if (!fim) { p = 0; for (let k = 0; p < c.value.length && k < antes; p++) if (/\d/.test(c.value[p])) k++; }
    c.setSelectionRange(p, p);
  }));

  const enviar = (form, aviso, acao) => form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const b = form.querySelector('button.p');
    aviso.textContent = $('ck').textContent = '';
    if (!sb) { aviso.textContent = FORA; return; }
    b.disabled = true;
    try {
      const { data: d, error } = await acao();
      if (error) throw error;
      if (!d.session) {
        if (d.user && d.user.identities && !d.user.identities.length) { aviso.textContent = 'Este e-mail já tem conta. Use Entrar.'; return; }
        form.reset();
        $('ck').textContent = 'Quase lá. Abra o e-mail que enviamos e clique no link para confirmar seu cadastro. Confira também o spam.';
        return;
      }
      form.reset();
      await rota();
    } catch (e) { aviso.textContent = erro(e); }
    finally { b.disabled = false; }
  });
  enviar($('fc'), $('ec'), () => sb.auth.signUp({
    email: $('c2').value.trim(), password: $('c5').value,
    options: { data: { nome: $('c1').value.trim(), telefone: $('c3').value.trim(), organizacao: $('c4').value.trim() } }
  }));
  enviar($('fe'), $('ee'), () => sb.auth.signInWithPassword({ email: $('e1').value.trim(), password: $('e2').value }));

  // Entrar com Google: a conta também passa pela liberação.
  document.querySelectorAll('[data-google]').forEach(g => {
    g.hidden = !(sb && google);
    g.querySelector('button').addEventListener('click', async ev => {
      const aviso = $(g.dataset.google), b = ev.currentTarget;
      b.disabled = true; aviso.textContent = '';
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
      if (error) { aviso.textContent = erro(error); b.disabled = false; }
    });
  });
  addEventListener('pageshow', () => document.querySelectorAll('[data-google] button').forEach(b => { b.disabled = false; }));
  $('ft').addEventListener('submit', async ev => {
    ev.preventDefault();
    const b = $('ft').querySelector('button.p');
    $('et2').textContent = ''; b.disabled = true;
    const { error } = await sb.rpc('completar_cadastro', { telefone: $('k1').value, organizacao: $('k2').value.trim() });
    b.disabled = false;
    if (error) { $('et2').textContent = /inválid/.test(error.message) ? 'Confira o telefone e a prefeitura ou empresa.' : erro(error); return; }
    $('ft').reset(); await rota();
  });

  // Mostrar ou esconder a senha que está sendo digitada.
  document.querySelectorAll('[data-ver]').forEach(b => b.addEventListener('click', () => {
    const c = $(b.dataset.ver), abrir = c.type === 'password';
    c.type = abrir ? 'text' : 'password';
    b.textContent = abrir ? 'Ocultar' : 'Mostrar';
    b.setAttribute('aria-pressed', abrir);
  }));

  // Esqueci a senha: pede o link e, na volta dele, grava a senha nova.
  $('fr').addEventListener('submit', async ev => {
    ev.preventDefault();
    const b = $('fr').querySelector('button');
    $('er').textContent = $('rk').textContent = '';
    if (!sb) { $('er').textContent = FORA; return; }
    b.disabled = true;
    const { error } = await sb.auth.resetPasswordForEmail($('r1').value.trim(), { redirectTo: location.origin + location.pathname });
    b.disabled = false;
    if (error) $('er').textContent = erro(error);
    else $('rk').textContent = 'Se este e-mail tiver conta, o link chega em alguns minutos. Confira também o spam.';
  });
  $('fn').addEventListener('submit', async ev => {
    ev.preventDefault();
    const b = $('fn').querySelector('button.p');
    $('en').textContent = ''; b.disabled = true;
    const { error } = await sb.auth.updateUser({ password: $('n1').value });
    b.disabled = false;
    if (error) { $('en').textContent = erro(error); return; }
    trocando = false; $('fn').reset();
    location.hash = 'espera';
  });
  async function abrir() {
    const p = new URLSearchParams(location.hash.slice(1)), b = new URLSearchParams(location.search);
    if (sb && p.get('type') === 'recovery' && p.get('access_token')) {
      trocar('nova');
      const { error } = await sb.auth.setSession({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token') || '' });
      if (!error) trocando = true;
      else { trocar('recuperar'); $('er').textContent = 'Este link não vale mais. Peça outro.'; }
    } else if (sb && p.get('access_token')) {
      // Volta do link de confirmação do cadastro ou do Google.
      trocar('espera');
      const { error } = await sb.auth.setSession({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token') || '' });
      if (error) { trocar('entrar'); $('ee').textContent = 'Este link não vale mais. Entre com seu e-mail e senha.'; }
    } else if ((p.get('error') || b.get('error')) && (p.get('error_code') || b.get('error_code')) !== 'otp_expired') {
      history.replaceState(null, '', location.pathname + '#entrar');
      $('ee').textContent = 'Não foi possível entrar com o Google. Tente de novo.';
    } else if (p.get('error_code')) {
      trocar('recuperar'); $('er').textContent = 'Este link venceu ou já foi usado. Peça um novo por aqui.';
    }
    rota();
  }

  document.querySelectorAll('[data-sair]').forEach(b => b.addEventListener('click', async () => {
    if (sb) await sb.auth.signOut({ scope: 'local' });
    cadastros = []; $('ls').replaceChildren(); $('vr').textContent = '';
    location.hash = 'inicio';
  }));
  $('ver').addEventListener('click', async () => {
    $('ver').disabled = true; $('vr').textContent = 'Verificando…';
    try {
      const a = await acesso();
      if (destino(a) === 'espera') { preencher('espera', a); $('vr').textContent = 'Nada mudou até agora.'; }
      else { $('vr').textContent = ''; await rota(); }
    } catch (e) { $('vr').textContent = erro(e); }
    finally { $('ver').disabled = false; }
  });

  // Painel
  const NOMES = { todos: 'Todos', pendente: 'Aguardando', liberado: 'Liberados', vencido: 'Vencidos', bloqueado: 'Bloqueados' };
  const el = (t, texto, attrs = {}) => {
    const e = document.createElement(t);
    if (texto != null) e.textContent = texto;
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  };
  const situacao = c => c.admin ? 'Administrador'
    : c.situacao === 'liberado' ? 'Liberado até ' + data(c.valido_ate)
    : c.situacao === 'vencido' ? 'Venceu em ' + data(c.valido_ate)
    : c.situacao === 'bloqueado' ? 'Bloqueado' : 'Aguardando';
  function desenhar() {
    $('fs').replaceChildren(...Object.keys(NOMES).map(k => {
      const b = el('button', NOMES[k], { type: 'button', 'data-f': k, 'aria-pressed': k === filtro });
      b.append(el('b', k === 'todos' ? cadastros.length : cadastros.filter(c => !c.admin && c.situacao === k).length));
      return b;
    }));
    const vis = cadastros.filter(c => filtro === 'todos' || (!c.admin && c.situacao === filtro));
    $('ls').replaceChildren(...(vis.length ? vis.map(c => {
      const li = el('li'), q = el('div'), d = el('div'), bt = el('div', null, { class: 'bt' });
      q.append(el('strong', c.nome || 'Sem nome'), el('span', c.organizacao));
      d.append(el('span', c.email), el('span', c.telefone), el('span', 'Cadastro em ' + data(c.criado_em)));
      if (!c.admin) {
        const acoes = [[7, 'Liberar 7 dias'], [30, '30 dias']];
        if (c.situacao !== 'bloqueado') acoes.push([0, 'Bloquear']);
        acoes.forEach(([dias, t]) => bt.append(el('button', t, { type: 'button', 'data-id': c.id, 'data-d': dias, 'aria-label': (dias ? 'Liberar ' + dias + ' dias: ' : 'Bloquear: ') + (c.nome || c.email) })));
      }
      li.append(q, d, el('div', situacao(c), { class: 'st', 'data-s': c.admin ? 'admin' : c.situacao }), bt);
      return li;
    }) : [el('li', filtro === 'todos' ? 'Nenhum cadastro ainda.' : 'Nenhum cadastro nesta situação.')]));
  }
  async function carregar() {
    const { data: d, error } = await sb.rpc('listar_cadastros');
    if (error) { $('ep').textContent = erro(error); return; }
    $('ep').textContent = ''; cadastros = d; desenhar();
  }
  $('fs').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) { filtro = b.dataset.f; desenhar(); }
  });
  $('ls').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const dias = +b.dataset.d, c = cadastros.find(x => x.id === b.dataset.id);
    $('ls').querySelectorAll('button').forEach(x => { x.disabled = true; });
    $('sp').textContent = '';
    const { error } = dias
      ? await sb.rpc('liberar_acesso', { usuario: c.id, dias })
      : await sb.rpc('bloquear_acesso', { usuario: c.id });
    await carregar(); desenhar();
    if (error) $('ep').textContent = erro(error);
    else $('sp').textContent = (c.nome || c.email) + (dias ? ': liberado por ' + dias + ' dias.' : ': bloqueado.');
  });

  // Bloqueio e prazo vencido tiram a pessoa da área sem precisar recarregar.
  const conferir = () => { if (sb && !document.hidden && !$('area').hidden) rota(); };
  setInterval(conferir, 60000);
  document.addEventListener('visibilitychange', conferir);
  addEventListener('hashchange', rota);
  abrir();
}
