/* App WA · Entrenadores y Club de competición */
(function () {
  const API = window.API;
  const $app = document.getElementById('app');
  const $sheet = document.getElementById('sheet-root');

  // ---------------------------------------------------------------- utilidades
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const weekday = (s) => ((parse(s).getDay() + 6) % 7) + 1; // 1 = lunes
  const monday = (s) => addDays(s, 1 - weekday(s));
  const today = () => iso(new Date());
  const DAYS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const DAYS_S = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fmtShort = (s) => { const d = parse(s); return d.getDate() + ' ' + MONTHS[d.getMonth()]; };
  const fmtLong = (s) => DAYS[weekday(s)] + ' ' + fmtShort(s);
  const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const hfmt = (m) => { const h = m / 60; return (Math.round(h * 10) / 10).toString().replace('.', ',') + 'h'; };
  const initials = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const avatar = (p, cls) => p && p.photo_url
    ? `<div class="avatar ${cls || ''}" style="background-image:url('${esc(p.photo_url)}')"></div>`
    : `<div class="avatar ${cls || ''}" style="background:${esc(p ? p.color : '#333')}">${esc(p ? initials(p.name) : '?')}</div>`;
  const COLORS = ['#E53935', '#D81B60', '#8E24AA', '#5E35B1', '#3949AB', '#1E88E5', '#039BE5', '#00ACC1', '#00897B', '#43A047', '#7CB342', '#C0CA33', '#FDD835', '#FFB300', '#FB8C00', '#F4511E', '#6D4C41', '#757575'];
  const LOGO = { wa: 'assets/logo-wa.png', wla: 'assets/logo-wla.png', club: 'assets/logo-club.png' };

  function toast(msg, err) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = 'toast'), 2600);
  }
  const fail = (e) => { console.error(e); toast(e.message || String(e), true); };

  function sheet(html, mount) {
    $sheet.innerHTML = `<div class="overlay"><div class="sheet">
      <div class="sheet-head"><span class="grab"></span><button class="sheet-x" type="button" aria-label="Cerrar">✕</button></div>
      <div class="sheet-body">${html}</div></div></div>`;
    const ov = $sheet.firstChild, sh = ov.querySelector('.sheet'), head = ov.querySelector('.sheet-head');
    ov.addEventListener('click', (e) => { if (e.target === ov) closeSheet(); });
    head.querySelector('.sheet-x').onclick = closeSheet;
    // Deslizar hacia abajo desde la cabecera para cerrar
    let y0 = null, dy = 0;
    head.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; dy = 0; sh.style.transition = 'none'; }, { passive: true });
    head.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sh.style.transform = `translateY(${dy}px)`; }, { passive: true });
    head.addEventListener('touchend', () => { if (y0 == null) return; y0 = null; sh.style.transition = ''; if (dy > 90) closeSheet(); else sh.style.transform = ''; });
    const body = ov.querySelector('.sheet-body');
    if (mount) mount(body);
    return body;
  }
  function closeSheet() { $sheet.innerHTML = ''; }
  function confirmSheet(title, text, okLabel, danger) {
    return new Promise((res) => {
      sheet(`<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>
        <div class="actions"><button class="btn" data-no>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></div>`, (s) => {
        s.querySelector('[data-no]').onclick = () => { closeSheet(); res(false); };
        s.querySelector('[data-ok]').onclick = () => { closeSheet(); res(true); };
      });
    });
  }
  const on = (root, sel, ev, fn) => root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));

  // ---------------------------------------------------------------- estado
  const S = {
    me: null, centers: [], center: null, profiles: [], types: [], template: [], specials: [],
    date: today(), view: { coaches: 'week', classesMode: 'grid', classesRange: 'day' },
  };
  try { Object.assign(S.view, JSON.parse(localStorage.getItem('wa_view') || '{}')); } catch (e) {}
  const saveView = () => { try { localStorage.setItem('wa_view', JSON.stringify(S.view)); } catch (e) {} };
  const isAdmin = () => S.me && S.me.role === 'admin';
  // Atleta del club: rol Atleta, o un entrenador que además tiene acceso al club (compite)
  const isClubAthlete = (p) => !!p && p.role !== 'admin' && (p.role === 'athlete' || (p.centers || []).includes('club'));
  const myCenters = () => S.centers.filter((c) => isAdmin() || S.me.centers.includes(c.id));
  const typeById = (id) => S.types.find((t) => t.id === id);
  const profById = (id) => S.profiles.find((p) => p.id === id);
  const firstName = (n) => n.split(' ')[0];

  // ---------------------------------------------------------------- arranque
  async function boot() {
    try {
      S.me = await API.currentProfile();
      if (!S.me) return renderLogin();
      S.centers = await API.centers();
      const mine = myCenters();
      if (!mine.length) { $app.innerHTML = `<div class="login"><h1>Sin centro asignado</h1><p class="sub">Pide a un admin que te dé acceso a un centro.</p><button class="btn block" id="out">Cerrar sesión</button></div>`; document.getElementById('out').onclick = logout; return; }
      let saved = null; try { saved = localStorage.getItem('wa_center'); } catch (e) {}
      if (mine.length === 1) return enterCenter(mine[0].id);
      if (saved && mine.some((c) => c.id === saved) && sessionStorage.getItem('wa_center_chosen')) return enterCenter(saved);
      renderCenterPicker();
    } catch (e) { fail(e); renderLogin(); }
  }

  async function logout() { await API.signOut(); S.me = null; bellAt = 0; bellN = 0; allTypes = {}; document.body.className = ''; location.hash = ''; closeSheet(); renderLogin(); }

  // ---------------------------------------------------------------- LOGIN
  async function renderLogin() {
    document.body.className = '';
    let profiles = [];
    try { profiles = await API.loginProfiles(); } catch (e) { fail(e); }
    $app.innerHTML = `<div class="login">
      <div class="logos"><img src="${LOGO.wa}" alt="WA Training Center"><img src="${LOGO.wla}" alt="Weightlifting Academy"><img src="${LOGO.club}" alt="Club competición"></div>
      ${API.demo ? `<div class="demo-banner"><b>Modo demo.</b> Los datos solo se guardan en este navegador. PIN de prueba: <b>123456</b> · código de invitación: <b>DEMO1234</b></div>` : ''}
      <h1>¿Quién eres?</h1><p class="sub">Toca tu perfil para entrar</p>
      ${[profiles.filter((p) => p.role !== 'athlete'), profiles.filter((p) => p.role === 'athlete')].map((grp, gi) => grp.length ? `
      ${gi ? '<div class="section-title" style="text-align:center">Atletas · Club competición</div>' : ''}
      <div class="profiles">${grp.map((p) => `
        <button class="profile-tile" data-id="${p.id}">${avatar(p)}<div class="name">${esc(p.name)}</div>
        ${!p.has_account ? '<span class="badge warn">Primer acceso</span>' : p.role === 'admin' ? '<span class="badge accent" style="background:#fff;color:#000">Admin</span>' : p.role === 'athlete' ? '<span class="badge">Atleta</span>' : '<span class="badge">Entrenador</span>'}</button>`).join('')}
      </div>` : '').join('')}
      ${!profiles.length ? '<p class="empty-state">No hay perfiles todavía. Revisa la configuración de Supabase.</p>' : ''}
    </div>`;
    on($app, '.profile-tile', 'click', (el) => {
      const p = profiles.find((x) => x.id === el.dataset.id);
      p.has_account ? pinSheet(p) : firstAccessSheet(p);
    });
  }

  function pinSheet(p) {
    sheet(`<div style="text-align:center"><div style="display:flex;justify-content:center;margin-bottom:10px">${avatar(p, 'lg')}</div>
      <h2>Hola, ${esc(p.name)}</h2><p class="muted">Introduce tu contraseña o PIN</p></div>
      <form id="f"><label class="field"><input type="password" id="pin" autocomplete="current-password" required autofocus></label>
      <button class="btn primary block white" id="go">Entrar</button></form>
      <p class="muted small" style="text-align:center;margin-top:14px">¿La has olvidado? Pide a un admin que te restablezca el acceso.</p>`, (s) => {
      const pin = s.querySelector('#pin'); setTimeout(() => pin.focus(), 50);
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault(); const b = s.querySelector('#go'); b.disabled = true; b.textContent = 'Entrando…';
        try { await API.signIn(p.id, pin.value); closeSheet(); boot(); }
        catch (err) { fail(err); b.disabled = false; b.textContent = 'Entrar'; pin.select(); }
      };
    });
  }

  function firstAccessSheet(p) {
    sheet(`<h2>Primer acceso · ${esc(p.name)}</h2>
      <p class="muted">Usa el código que te ha dado el admin y crea tu contraseña o PIN (mínimo 6 caracteres).</p>
      <form id="f">
        <label class="field"><span>Código de invitación</span><input type="text" id="code" autocapitalize="characters" required></label>
        <label class="field"><span>Tu email</span><input type="email" id="email" autocomplete="email" required></label>
        <label class="field"><span>Contraseña o PIN</span><input type="password" id="pin" minlength="6" autocomplete="new-password" required></label>
        <label class="field"><span>Repite la contraseña o PIN</span><input type="password" id="pin2" minlength="6" autocomplete="new-password" required></label>
        <button class="btn block white" id="go">Crear mi acceso</button>
      </form>`, (s) => {
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const code = s.querySelector('#code').value.trim(), email = s.querySelector('#email').value.trim(), pin = s.querySelector('#pin').value;
        if (pin !== s.querySelector('#pin2').value) return toast('Las contraseñas no coinciden', true);
        const b = s.querySelector('#go'); b.disabled = true;
        try {
          const chk = await API.inviteCheck(code);
          if (!chk) throw new Error('Código de invitación no válido');
          if (chk.id !== p.id) throw new Error('Ese código es del perfil de ' + chk.name);
          await API.firstAccess(code, email, pin); closeSheet(); toast('¡Bienvenido/a!'); boot();
        } catch (err) { fail(err); b.disabled = false; }
      };
    });
  }

  // ---------------------------------------------------------------- CENTROS
  function renderCenterPicker() {
    S.center = null; // evita que el cambio de dirección vuelva a pintar el centro anterior
    document.body.className = '';
    const mine = myCenters();
    $app.innerHTML = `<div class="login">
      <h1>Hola, ${esc(firstName(S.me.name))}</h1><p class="sub">Elige el centro</p>
      <div class="centers">${mine.map((c) => `
        <button class="center-card ${c.id}" data-id="${c.id}"><img src="${LOGO[c.id]}" alt=""><div><div class="role-tag">${c.id === 'club' ? 'Atleta' : 'Entrenador'}</div><h2>${esc(c.name)}</h2>
        <div class="muted small">${c.id === 'wa' ? 'CrossFit · Hyrox · Endurance' : c.id === 'wla' ? 'Halterofilia' : 'Entreno, competiciones y equipo'}</div></div></button>`).join('')}
      </div>
      <button class="btn ghost block" style="margin-top:24px" id="out">Cerrar sesión</button></div>`;
    on($app, '.center-card', 'click', (el) => { sessionStorage.setItem('wa_center_chosen', '1'); enterCenter(el.dataset.id); });
    document.getElementById('out').onclick = logout;
  }

  async function enterCenter(id) {
    S.center = id;
    try { localStorage.setItem('wa_center', id); } catch (e) {}
    document.body.className = 'c-' + id;
    $app.innerHTML = '<div class="splash"><img src="' + LOGO[id] + '" alt=""></div>';
    try {
      if (id === 'club') { S.wla = null; S.types = []; S.template = []; [S.profiles] = await Promise.all([API.profiles(), loadWla()]); }
      else [S.profiles, S.types, S.template] = await Promise.all([API.profiles(), API.classTypes(id), API.template(id)]);
    } catch (e) { return fail(e); }
    if (id === 'club' && !isAdmin()) setTimeout(checkAthleteOnboarding, 400);
    if (!location.hash || location.hash === '#') location.hash = '#/hoy';
    else route();
  }

  // ---------------------------------------------------------------- RUTAS
  const TABS = [
    { id: 'hoy', label: 'Mi día', ic: '🏠' },
    { id: 'entrenadores', label: 'Entrenadores', ic: '🗓️' },
    { id: 'clases', label: 'Clases', ic: '🏋️' },
    { id: 'incidencias', label: 'Incidencias', ic: '⚠️' },
    { id: 'gestion', label: 'Gestión', ic: '⚙️', admin: true },
  ];
  const TABS_CLUB = [
    { id: 'entreno', label: 'Entreno', ic: '🏋️' },
    { id: 'competiciones', label: 'Competiciones', ic: '🏆' },
    { id: 'equipo', label: 'Equipo', ic: '👥' },
    { id: 'incidencias', label: 'Mensajes', ic: '💬' },
    { id: 'gestion', label: 'Gestión', ic: '⚙️', admin: true },
  ];
  window.addEventListener('hashchange', () => { if (S.me && S.center) route(); });

  function shell(tab, inner) {
    const c = S.centers.find((x) => x.id === S.center);
    const multi = myCenters().length > 1;
    $app.innerHTML = `
      <header class="topbar">
        <button class="brand grow" id="brand"><img src="${LOGO[S.center]}" alt=""><div style="min-width:0"><b>${esc(c.id === 'club' ? 'Club competición' : c.name)}</b>${multi ? '<div class="swap">Cambiar de centro ⇄</div>' : ''}</div></button>
        ${API.demo ? '<span class="badge warn">DEMO</span>' : ''}
        <button class="bell" id="bell" title="Avisos">🔔<span class="bell-n hidden" id="belln"></span></button>
        <a href="#/perfil" class="me-btn ${tab === 'perfil' ? 'on' : ''}" title="Mi perfil">${avatar(S.me)}</a>
      </header>
      <main class="main" id="main">${inner}</main>
      <nav class="tabbar">${(S.center === 'club' ? TABS_CLUB : TABS).filter((t) => !t.admin || isAdmin()).map((t) => `<a href="#/${t.id}" class="${t.id === tab ? 'on' : ''}"><span class="ic">${t.ic}</span>${t.label}</a>`).join('')}</nav>`;
    document.getElementById('bell').onclick = bellSheet;
    refreshBell();
    if (multi) document.getElementById('brand').onclick = () => { sessionStorage.removeItem('wa_center_chosen'); location.hash = ''; renderCenterPicker(); };
    return document.getElementById('main');
  }

  async function route() {
    closeSheet();
    const tab = (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'hoy';
    try {
      if (S.center === 'club') {
        if (tab === 'competiciones') return await viewComps();
        if (tab === 'equipo') return await viewTeam();
        if (tab === 'incidencias') return await viewIncidents();
        if (tab === 'perfil') return await viewProfile();
        if (tab === 'gestion' && isAdmin()) return await viewAdmin();
        return await viewClub();
      }
      if (tab === 'entrenadores') return await viewCoaches();
      if (tab === 'clases') return await viewClasses();
      if (tab === 'gestion' && isAdmin()) return await viewAdmin();
      if (tab === 'incidencias') return await viewIncidents();
      if (tab === 'perfil') return await viewProfile();
      return await viewToday();
    } catch (e) { fail(e); }
  }

  // ---------------------------------------------------------------- DATOS DEL HORARIO
  // Franjas efectivas de un día = horario base + cambios guardados en "assignments"
  const specialOf = (date, center) => S.specials.find((x) => x.date === date && x.center_id === (center || S.center));
  const isClosed = (date, center) => { const sp = specialOf(date, center); return !!(sp && sp.kind === 'closed'); };
  // Carga asignaciones (todas o de un centro) + días especiales (todos los centros) de un rango
  async function loadRange(from, to, center) {
    const [assigns, specials] = await Promise.all([API.assignments({ center, from, to }), API.specialDays({ from, to })]);
    S.specials = specials;
    return assigns;
  }
  function daySlots(date, assigns, ctr, tpl) {
    const C = ctr || S.center, T = tpl || S.template;
    const wd = weekday(date);
    const sp = specialOf(date, C);
    if (sp && sp.kind === 'closed') return [];
    if (sp && sp.kind === 'special') {
      return assigns.filter((a) => a.date === date && a.center_id === C && a.class_type_id)
        .map((a) => ({ date, start_time: a.start_time, end_time: a.end_time, class_type_id: a.class_type_id, coach_id: a.coach_id, extra: true }))
        .sort((a, b) => a.start_time.localeCompare(b.start_time));
    }
    const list = T.filter((t) => t.weekday === wd).map((t) => {
      const a = assigns.find((x) => x.date === date && x.start_time === t.start_time && x.center_id === C);
      return { date, start_time: t.start_time, end_time: a ? a.end_time : t.end_time, class_type_id: (a && a.class_type_id) || t.class_type_id, coach_id: a ? a.coach_id : null };
    });
    assigns.filter((a) => a.date === date && a.center_id === C && a.class_type_id && !list.some((s) => s.start_time === a.start_time))
      .forEach((a) => list.push({ date, start_time: a.start_time, end_time: a.end_time, class_type_id: a.class_type_id, coach_id: a.coach_id, extra: true }));
    return list.sort((a, b) => a.start_time.localeCompare(b.start_time));
  }
  function weekDates(mon) {
    const hasSunday = S.template.some((t) => t.weekday === 7);
    return Array.from({ length: hasSunday ? 7 : 6 }, (_, i) => addDays(mon, i));
  }

  function weekNav(range) {
    const mon = monday(S.date);
    const label = range === 'day' ? fmtLong(S.date) : `${fmtShort(mon)} – ${fmtShort(addDays(mon, 5))}`;
    return `<div class="weeknav"><button class="icon-btn" data-nav="-1">‹</button><span class="label">${label}</span><button class="icon-btn" data-nav="1">›</button>
      <button class="btn sm ghost" data-nav="0">Hoy</button></div>`;
  }
  function bindWeekNav(root, range, rerender) {
    on(root, '[data-nav]', 'click', (el) => {
      const n = +el.dataset.nav;
      S.date = n === 0 ? today() : addDays(S.date, n * (range === 'day' ? 1 : 7));
      rerender();
    });
    on(root, '[data-day]', 'click', (el) => { S.date = el.dataset.day; rerender(); });
  }
  function dayBanner(date) {
    const sp = specialOf(date);
    const btn = isAdmin() ? `<button class="btn sm ghost" data-dayopt="${date}">⋯ Opciones del día</button>` : '';
    if (sp && sp.kind === 'closed') return `<div class="closed-banner"><b>🔒 Cerrado</b><span>${esc(sp.reason)}</span>${btn}</div>`;
    if (sp && sp.kind === 'special') return `<div class="special-banner"><b>★ ${sp.reason === 'Horario cambiado' ? 'Día con cambios' : 'Horario especial'}</b>${sp.reason && sp.reason !== 'Horario cambiado' ? `<span>${esc(sp.reason)}</span>` : ''}${btn}</div>`;
    return btn ? `<div class="row" style="justify-content:flex-end;margin-bottom:10px">${btn}</div>` : '';
  }
  function dayChips(mon) {
    return `<div class="daychips">${weekDates(mon).map((d) => `<button data-day="${d}" class="${d === S.date ? 'on' : ''} ${d === today() ? 'today' : ''}"><small>${DAYS_S[weekday(d)]}</small>${parse(d).getDate()}</button>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- MI DÍA
  async function viewToday() {
    const d = today();
    const [assigns, works] = await Promise.all([loadRange(d, addDays(d, 13)), API.workouts(S.center, d, d)]);
    const slots = daySlots(d, assigns);
    const mineToday = slots.filter((s) => s.coach_id === S.me.id);
    const upcoming = assigns.filter((a) => a.coach_id === S.me.id && a.date > d && !isClosed(a.date, a.center_id)).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time)).slice(0, 5);
    const types = [...new Set(slots.map((s) => s.class_type_id))].map(typeById).filter(Boolean).sort((a, b) => a.sort - b.sort);
    const now = new Date(); const greet = now.getHours() < 14 ? 'Buenos días' : now.getHours() < 21 ? 'Buenas tardes' : 'Buenas noches';
    const main = shell('hoy', `
      <div class="hello"><h1>${greet}, ${esc(firstName(S.me.name))}</h1><p>${fmtLong(d)}</p></div>
      ${isClosed(d) ? `<div class="closed-banner" style="margin-top:14px"><b>🔒 Hoy está cerrado</b><span>${esc(specialOf(d).reason)}</span></div>` : ''}
      <div class="section-title">Tus clases de hoy aquí</div>
      ${mineToday.length ? `<div class="list">${mineToday.map((s) => slotRow(s, true)).join('')}</div>` : '<div class="card muted">Hoy no tienes clases en este centro.</div>'}
      <div class="section-title">Entrenos de hoy</div>
      ${types.length ? `<div class="pills">${types.map((t) => typePill(t, works.find((w) => w.class_type_id === t.id), d)).join('')}</div>` : '<div class="card muted">Hoy no hay clases.</div>'}
      ${upcoming.length ? `<div class="section-title">Próximos turnos</div><div class="list">${upcoming.map((a) => `<div class="card row"><div class="grow"><b>${fmtLong(a.date)}</b> · ${a.start_time}–${a.end_time}<div class="muted small">${esc(S.centers.find((c) => c.id === a.center_id).name)}${typeById(a.class_type_id) ? ' · ' + esc(typeById(a.class_type_id).name) : ''}</div></div></div>`).join('')}</div>` : ''}
    `);
    on(main, '[data-workout]', 'click', (el) => openWorkout(el.dataset.date, el.dataset.workout));
  }

  function slotRow(s, mineHighlight) {
    const t = typeById(s.class_type_id); const c = profById(s.coach_id);
    return `<button class="slot ${mineHighlight && s.coach_id === S.me.id ? 'mine' : ''}" data-slot="${s.date}|${s.start_time}">
      <span class="typebar" style="background:${t ? esc(t.color) : '#444'}"></span>
      <div class="time">${s.start_time}<small>${s.end_time}</small></div>
      <div class="grow"><b>${t ? esc(t.name) : 'Clase'}</b>
        <div class="who" style="margin-top:4px">${c ? avatar(c) + `<span>${esc(c.name)}</span>` : '<span class="muted small">Sin entrenador</span>'}</div></div>
      ${isAdmin() ? '<span class="muted">›</span>' : ''}</button>`;
  }
  function typePill(t, w, date) {
    const st = w ? (w.published ? '✓' : 'borrador') : (isAdmin() ? 'pendiente' : '');
    return `<button class="typepill" style="background:${esc(t.color)}" data-workout="${t.id}" data-date="${date}">${esc(t.name)}${st ? `<span class="st">${st}</span>` : ''}</button>`;
  }

  // ---------------------------------------------------------------- ENTRENADORES
  async function viewCoaches() {
    const range = S.view.coaches;
    const mon = monday(S.date);
    const dates = weekDates(mon);
    const assigns = await loadRange(mon, dates[dates.length - 1], S.center);
    let body;
    if (range === 'day') {
      const slots = daySlots(S.date, assigns);
      body = dayChips(mon) + dayBanner(S.date) + (slots.length ? `<div class="list">${slots.map((s) => slotRow(s, true)).join('')}</div>` : '<div class="empty-state">Sin clases este día.</div>');
    } else {
      body = weekGrid(dates, assigns, (s) => {
        const c = profById(s.coach_id); const t = typeById(s.class_type_id);
        return c
          ? `<button class="cell ${c.id === S.me.id ? 'mine' : ''}" style="background:${esc(c.color)}" data-slot="${s.date}|${s.start_time}"><span class="n">${esc(firstName(c.name))}</span><span class="c">${t ? esc(t.name) : ''}</span></button>`
          : `<button class="cell free" data-slot="${s.date}|${s.start_time}"><span class="n">${isAdmin() ? '+' : '—'}</span><span class="c" style="color:var(--muted)">${t ? esc(t.name) : ''}</span></button>`;
      });
    }
    const main = shell('entrenadores', `
      <div class="toolbar"><div class="seg" id="rng"><button data-r="day" class="${range === 'day' ? 'on' : ''}">Día</button><button data-r="week" class="${range === 'week' ? 'on' : ''}">Semana</button></div>
        ${isAdmin() && range === 'week' ? '<button class="btn sm ghost" id="copy">⧉ Copiar semana anterior</button>' : ''}</div>
      <div class="toolbar">${weekNav(range)}</div>
      ${body}
      ${isAdmin() ? `<p class="muted small" style="margin-top:12px">Toca una franja para asignar o cambiar el entrenador.${range === 'week' ? ' Toca el nombre de un día para cerrarlo, ponerle horario especial o añadir una clase suelta.' : ''}</p>` : ''}`);
    on(main, '#rng button', 'click', (el) => { S.view.coaches = el.dataset.r; saveView(); viewCoaches(); });
    bindWeekNav(main, range, viewCoaches);
    if (isAdmin()) {
      on(main, '[data-slot]', 'click', (el) => { const [d, st] = el.dataset.slot.split('|'); assignSheet(daySlots(d, assigns).find((s) => s.start_time === st)); });
      const cp = main.querySelector('#copy'); if (cp) cp.onclick = () => copyWeek(mon);
      on(main, '[data-dayopt]', 'click', (el) => daySheet(el.dataset.dayopt, assigns));
    }
  }

  function weekGrid(dates, assigns, cellFn) {
    const perDay = dates.map((d) => daySlots(d, assigns));
    const times = [...new Set(perDay.flat().map((s) => s.start_time))].sort();
    let html = `<div class="wgrid-wrap"><div class="wgrid" style="grid-template-columns:38px repeat(${dates.length}, minmax(48px,1fr))"><div></div>`;
    html += dates.map((d) => { const sp = specialOf(d); return `<div class="h ${d === today() ? 'today' : ''} ${isAdmin() ? 'tap' : ''}" ${isAdmin() ? `data-dayopt="${d}"` : ''}>${DAYS_S[weekday(d)]}<br>${parse(d).getDate()}${sp ? `<span class="hs ${sp.kind}">${sp.kind === 'closed' ? 'Cerrado' : 'Especial'}</span>` : ''}</div>`; }).join('');
    times.forEach((tm) => {
      html += `<div class="t">${tm}</div>`;
      perDay.forEach((slots, i) => { const s = slots.find((x) => x.start_time === tm); html += s ? cellFn(s) : `<div class="cell empty ${isClosed(dates[i]) ? 'closed' : ''}"></div>`; });
    });
    return html + '</div></div>';
  }

  async function assignSheet(slot) {
    if (!slot) return;
    const mon = monday(slot.date); const m0 = slot.date.slice(0, 8) + '01';
    const mEnd = iso(new Date(parse(slot.date).getFullYear(), parse(slot.date).getMonth() + 1, 0));
    const from = mon < m0 ? mon : m0, to = addDays(mon, 6) > mEnd ? addDays(mon, 6) : mEnd;
    let all;
    try { all = await loadRange(from, to); } catch (e) { return fail(e); }
    const sum = (id, f) => all.filter((a) => a.coach_id === id && !isClosed(a.date, a.center_id) && f(a)).reduce((n, a) => n + mins(a.end_time) - mins(a.start_time), 0);
    const coaches = S.profiles.filter((p) => p.active && (p.role === 'admin' || p.centers.includes(S.center)));
    const t0 = typeById(slot.class_type_id);
    const draw = (s) => {
      s.innerHTML = `<h2>${fmtLong(slot.date)} · ${slot.start_time}–${slot.end_time}</h2>
        <label class="field" style="margin-top:12px"><span>Clase</span><select id="type">${S.types.filter((x) => x.active || x.id === slot.class_type_id).map((x) => `<option value="${x.id}" ${x.id === slot.class_type_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <div class="row hidden" id="typeapply" style="margin:-4px 0 12px"><button class="btn sm grow" id="onlyone">Solo esta clase</button><button class="btn sm primary grow" id="allday">Todas las de ${t0 ? esc(t0.name) : 'este tipo'} del día</button></div>
        <div class="row" style="justify-content:space-between;margin:6px 0 8px"><b>Entrenador</b><span class="muted small">Horas: día · semana · mes</span></div>
        <div class="list">
          ${coaches.map((p) => `<button class="coach-opt ${p.id === slot.coach_id ? 'on' : ''}" data-c="${p.id}">${avatar(p)}<div class="grow"><b>${esc(p.name)}</b>${p.id === slot.coach_id ? '<div class="small" style="color:var(--accent-text)">Asignado</div>' : ''}</div>
            <div class="hours"><span><b>${hfmt(sum(p.id, (a) => a.date === slot.date))}</b>día</span><span><b>${hfmt(sum(p.id, (a) => a.date >= mon && a.date <= addDays(mon, 6)))}</b>sem</span><span><b>${hfmt(sum(p.id, (a) => a.date >= m0 && a.date <= mEnd))}</b>mes</span></div></button>`).join('')}
          <button class="coach-opt ${!slot.coach_id ? 'on' : ''}" data-c=""><div class="avatar" style="background:#333">—</div><div class="grow"><b>Sin asignar</b></div></button>
        </div>
        ${slot.extra ? '<button class="btn danger block" style="margin-top:14px" id="rmslot">Quitar esta clase</button>' : ''}`;
      if (s.querySelector('#rmslot')) s.querySelector('#rmslot').onclick = async () => {
        try { await API.deleteAssignment(S.center, slot.date, slot.start_time); toast('Clase quitada'); closeSheet(); route(); } catch (e) { fail(e); }
      };
      on(s, '[data-c]', 'click', (el) => save(el.dataset.c || null, s.querySelector('#type').value));
      s.querySelector('#type').onchange = (e) => s.querySelector('#typeapply').classList.toggle('hidden', e.target.value === slot.class_type_id);
      s.querySelector('#onlyone').onclick = () => save(slot.coach_id, s.querySelector('#type').value);
      s.querySelector('#allday').onclick = async () => {
        const newType = s.querySelector('#type').value;
        const rows = daySlots(slot.date, all).filter((x) => x.class_type_id === slot.class_type_id)
          .map((x) => ({ center_id: S.center, date: x.date, start_time: x.start_time, end_time: x.end_time, class_type_id: newType, coach_id: x.coach_id, updated_by: S.me.id }));
        try { await API.upsertAssignments(rows); toast(rows.length + ' clases cambiadas a ' + typeById(newType).name); closeSheet(); route(); } catch (e) { fail(e); }
      };
    };
    const save = async (coachId, typeId, keepOpen) => {
      try {
        await API.upsertAssignments([{ center_id: S.center, date: slot.date, start_time: slot.start_time, end_time: slot.end_time, class_type_id: typeId, coach_id: coachId, updated_by: S.me.id }]);
        toast(keepOpen ? 'Clase cambiada' : coachId ? 'Asignado a ' + profById(coachId).name : 'Franja sin entrenador');
        if (!keepOpen) { closeSheet(); route(); } else { slot.class_type_id = typeId; route().then(() => assignSheet(slot)); }
      } catch (e) { fail(e); }
    };
    sheet('', draw);
  }

  async function copyWeek(mon) {
    const prev = addDays(mon, -7);
    const ok = await confirmSheet('Copiar semana anterior', `Se copiarán los entrenadores de la semana del ${fmtShort(prev)} a esta semana (${fmtShort(mon)}). Las franjas que ya tengan entrenador se sobrescriben.`, 'Copiar');
    if (!ok) return;
    try {
      const src = await API.assignments({ center: S.center, from: prev, to: addDays(prev, 6) });
      const rows = src.filter((a) => a.coach_id || a.class_type_id).map((a) => ({ center_id: S.center, date: addDays(a.date, 7), start_time: a.start_time, end_time: a.end_time, class_type_id: a.class_type_id, coach_id: a.coach_id, updated_by: S.me.id }));
      if (!rows.length) return toast('La semana anterior no tiene asignaciones', true);
      await API.upsertAssignments(rows); toast(`Copiadas ${rows.length} franjas`); route();
    } catch (e) { fail(e); }
  }

  // ---------------------------------------------------------------- CLASES
  async function viewClasses() {
    const mode = S.view.classesMode, range = S.view.classesRange;
    const mon = monday(S.date); const dates = weekDates(mon);
    const [assigns, works] = await Promise.all([
      loadRange(mon, dates[dates.length - 1], S.center),
      API.workouts(S.center, mon, dates[dates.length - 1]),
    ]);
    const wk = (d, tid) => works.find((w) => w.date === d && w.class_type_id === tid);
    const typesOf = (d) => [...new Set(daySlots(d, assigns).map((s) => s.class_type_id))].map(typeById).filter(Boolean).sort((a, b) => a.sort - b.sort);
    let body;
    if (mode === 'grid' && range === 'day') {
      const slots = daySlots(S.date, assigns);
      body = dayChips(mon) + dayBanner(S.date) + (slots.length ? `<div class="list">${slots.map((s) => {
        const t = typeById(s.class_type_id); const w = t && wk(s.date, t.id);
        return `<button class="slot" data-workout="${s.class_type_id}" data-date="${s.date}"><span class="typebar" style="background:${t ? esc(t.color) : '#444'}"></span>
          <div class="time">${s.start_time}<small>${s.end_time}</small></div><div class="grow"><b>${t ? esc(t.name) : ''}</b>
          <div class="small muted">${w && w.published ? '✓ Entreno publicado' : isAdmin() ? (w ? 'Borrador' : 'Sin entreno') : 'Entreno pendiente'}</div></div><span class="muted">›</span></button>`;
      }).join('')}</div>` : '<div class="empty-state">Sin clases este día.</div>');
    } else if (mode === 'grid') {
      body = weekGrid(dates, assigns, (s) => { const t = typeById(s.class_type_id); return `<button class="cell" style="background:${t ? esc(t.color) : '#333'}" data-workout="${s.class_type_id}" data-date="${s.date}"><span class="n">${t ? esc(t.name) : ''}</span></button>`; });
    } else if (range === 'day') {
      const ts = typesOf(S.date);
      body = dayChips(mon) + dayBanner(S.date) + (ts.length ? `<div class="pills stack">${ts.map((t) => typePill(t, wk(S.date, t.id), S.date)).join('')}</div>` : '<div class="empty-state">Sin clases este día.</div>');
    } else {
      // Semana: una columna por día, con los tipos de clase siempre en el mismo orden
      const cols = dates.filter((d, i) => i < 5 || typesOf(d).length || specialOf(d));
      const mark = (w) => (w ? (w.published ? '✓' : '✎') : isAdmin() ? '·' : '');
      body = `<div class="pweek" style="grid-template-columns:repeat(${cols.length}, minmax(0,1fr))">${cols.map((d) => { const sp = specialOf(d); return `<div class="h ${d === today() ? 'today' : ''} ${isAdmin() ? 'tap' : ''}" ${isAdmin() ? `data-dayopt="${d}"` : ''}>${DAYS_S[weekday(d)]}<br>${parse(d).getDate()}${sp ? `<span class="hs ${sp.kind}">${sp.kind === 'closed' ? 'Cerrado' : 'Cambios'}</span>` : ''}</div>`; }).join('')}
        ${cols.map((d) => `<div class="pcol">${isClosed(d) ? '<div class="cell closed" style="min-height:80px"></div>' : typesOf(d).map((t) => { const w = wk(d, t.id); return `<button class="ptype" style="background:${esc(t.color)}" data-workout="${t.id}" data-date="${d}"><span class="n">${esc(t.name)}</span>${mark(w) ? `<span class="m">${mark(w)}</span>` : ''}</button>`; }).join('')}</div>`).join('')}</div>
        <p class="muted small" style="margin-top:10px">✓ entreno publicado${isAdmin() ? ' · ✎ borrador · · sin entreno' : ''}. Toca una clase para abrir su entreno.</p>`;
    }
    const main = shell('clases', `
      <div class="toolbar"><div class="seg" id="mode"><button data-m="grid" class="${mode === 'grid' ? 'on' : ''}">Horario</button><button data-m="pills" class="${mode === 'pills' ? 'on' : ''}">Clases</button></div>
        <div class="seg" id="rng"><button data-r="day" class="${range === 'day' ? 'on' : ''}">Día</button><button data-r="week" class="${range === 'week' ? 'on' : ''}">Semana</button></div></div>
      <div class="toolbar">${weekNav(range)}</div>${body}`);
    on(main, '#mode button', 'click', (el) => { S.view.classesMode = el.dataset.m; saveView(); viewClasses(); });
    on(main, '#rng button', 'click', (el) => { S.view.classesRange = el.dataset.r; saveView(); viewClasses(); });
    bindWeekNav(main, range, viewClasses);
    on(main, '[data-workout]', 'click', (el) => openWorkout(el.dataset.date, el.dataset.workout));
    on(main, '[data-dayopt]', 'click', (el) => daySheet(el.dataset.dayopt, assigns));
  }

  async function openWorkout(date, typeId) {
    const t = typeById(typeId); if (!t) return;
    let w;
    const reload = async () => { w = (await API.workouts(S.center, date, date)).find((x) => x.class_type_id === typeId); };
    try { await reload(); } catch (e) { return fail(e); }
    const draw = (s, editing) => {
      const published = w && w.published;
      s.innerHTML = `
        <div class="row" style="margin-bottom:12px"><span class="pill" style="background:${esc(t.color)};color:#fff">${esc(t.name)}</span><span class="grow muted">${fmtLong(date)}</span>
          ${isAdmin() && !editing ? '<button class="icon-btn" id="edit" title="Editar">✏️</button>' : ''}</div>
        ${editing ? `<textarea id="txt" placeholder="Escribe aquí el entreno…">${esc(w ? w.content : '')}</textarea>
            <div class="actions"><button class="btn" id="draft">Guardar borrador</button><button class="btn primary" id="pub">Publicar</button></div>
            <button class="btn ghost block" style="margin-top:8px" id="cancel">Cancelar</button>`
          : published || (isAdmin() && w && w.content)
            ? `${!published ? '<p class="badge warn" style="display:inline-block;margin:0 0 8px">Borrador · solo lo ven los admins</p>' : ''}<div class="workout-text">${esc(w.content)}</div>
               ${published ? '<button class="btn white block" style="margin-top:12px" id="copy">⧉ Copiar entreno</button>' : ''}
               ${isAdmin() && published ? '<button class="btn ghost block sm" style="margin-top:8px" id="unpub">Despublicar</button>' : ''}
               ${published && w.id ? '<div class="section-title">Comentarios</div><div id="comments"><p class="muted small">Cargando…</p></div>' : ''}`
            : `<div class="empty-state">${isAdmin() ? 'Todavía no hay entreno. Pulsa ✏️ para escribirlo.' : 'El entreno aún no está publicado.'}</div>`}`;
      const $ = (id) => s.querySelector('#' + id);
      if ($('edit')) $('edit').onclick = () => draw(s, true);
      if ($('cancel')) $('cancel').onclick = () => draw(s, false);
      if ($('copy')) $('copy').onclick = () => copyText(w.content);
      const persist = async (pub, content) => {
        try {
          await API.saveWorkout({ center_id: S.center, date, class_type_id: typeId, content, published: pub, updated_by: S.me.id });
          await reload();
          toast(pub ? 'Entreno publicado' : 'Guardado como borrador'); draw(s, false); refreshBehind();
        } catch (e) { fail(e); }
      };
      if ($('draft')) $('draft').onclick = () => persist(false, $('txt').value);
      if ($('pub')) $('pub').onclick = () => { if (!$('txt').value.trim()) return toast('El entreno está vacío', true); persist(true, $('txt').value); };
      if ($('unpub')) $('unpub').onclick = () => persist(false, w.content);
      if (editing) setTimeout(() => $('txt') && $('txt').focus(), 50);
      if ($('comments')) renderComments($('comments'), w.id);
    };
    sheet('', (s) => draw(s, false));
  }
  // Repinta la pantalla de fondo sin cerrar la hoja abierta
  function refreshBehind() {
    const tab = (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'hoy';
    const fn = S.center === 'club' ? (tab === 'entreno' || tab === 'hoy' ? viewClub : null) : { clases: viewClasses, hoy: viewToday }[tab];
    if (fn) fn().catch(() => {});
  }
  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); toast('Entreno copiado'); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('Entreno copiado'); } catch (e2) { toast('No se pudo copiar', true); }
      ta.remove();
    }
  }

  // ---------------------------------------------------------------- PERFIL
  async function viewProfile() {
    if (S.me.role === 'athlete' || (S.center === 'club' && !isAdmin())) return viewAthleteProfile();
    const d = today();
    const assigns = await loadRange(d, addDays(d, 30));
    const mine = assigns.filter((a) => a.coach_id === S.me.id && !isClosed(a.date, a.center_id)).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
    const centersTxt = myCenters().map((c) => c.name).join(' · ');
    const [y, m] = getYM();
    const [hrows, incs, cps] = await Promise.all([monthRows(y, m), API.incidents(S.center), isAdmin() ? API.coachProfiles().catch(() => []) : []]);
    const myCoach = cps.find((x) => x.profile_id === S.me.id);
    const myRows = hrows.filter((r) => r.coach_id === S.me.id);
    const myIncs = incs.filter((i) => i.created_by === S.me.id);
    const main = shell('perfil', `
      <div class="card row" style="gap:14px">${avatar(S.me, 'lg')}<div class="grow"><h2>${esc(S.me.name)}</h2>
        <div class="muted small">${S.me.role === 'admin' ? 'Administrador' : 'Entrenador'} · ${esc(centersTxt)}</div>
        ${S.me.email ? `<div class="muted small">${esc(S.me.email)}</div>` : ''}</div></div>
      <button class="btn block" style="margin-top:10px" id="editme">📷 Cambiar foto o nombre</button>
      ${isAdmin() ? `<div class="section-title">Mi ficha de entrenador <span class="muted small" style="text-transform:none;letter-spacing:0">(la ve el club)</span></div>
        <button class="card row" id="coachme" style="width:100%;text-align:left"><div class="grow">${myCoach && (myCoach.bio || myCoach.specialty || myCoach.phone || myCoach.since_year || myCoach.snatch_rm || myCoach.cj_rm)
          ? `<b>${esc(myCoach.specialty || 'Entrenador')}</b><div class="muted small">${[myCoach.phone ? '📞 ' + esc(myCoach.phone) : '', myCoach.since_year ? 'Desde ' + myCoach.since_year : '', myCoach.snatch_rm ? 'Arr ' + kg(myCoach.snatch_rm) : '', myCoach.cj_rm ? '2T ' + kg(myCoach.cj_rm) : ''].filter(Boolean).join(' · ') || 'Sin datos'}</div>`
          : '<b>Rellena tu ficha</b><div class="muted small">Presentación, especialidad, teléfono y tus RMs</div>'}</div><span class="muted">✏️</span></button>` : ''}
      <div class="section-title">Mis próximos turnos</div>
      ${mine.length ? `<div class="list">${mine.slice(0, 12).map((a) => { const t = S.types.find((x) => x.id === a.class_type_id); return `<div class="card"><b>${fmtLong(a.date)}</b> · ${a.start_time}–${a.end_time}<div class="muted small">${esc(S.centers.find((c) => c.id === a.center_id).name)}${t ? ' · ' + esc(t.name) : ''}</div></div>`; }).join('')}</div>` : '<div class="card muted">No tienes turnos en los próximos 30 días.</div>'}
      <div class="section-title">Mis horas</div>
      ${monthPicker(y, m)}
      <button class="card row" id="myhours" style="width:100%;text-align:left"><div class="grow"><b>${MONTHS_L[m]} ${y}</b><div class="muted small">${myRows.length} clases · ver detalle y PDF</div></div><b style="font-size:22px">${hfmt(myRows.reduce((n, r) => n + r.minutes, 0))}</b><span class="muted">›</span></button>
      <div class="section-title">${isFB() ? 'Mis mensajes' : 'Mis incidencias (este centro)'}</div>
      ${myIncs.length ? `<div class="list">${myIncs.slice(0, 10).map((i) => `<button class="slot" data-myinc="${i.id}"><span class="typebar" style="background:${PRIO[i.priority][1]}"></span><div class="grow"><b>${esc(i.title)}</b><div class="muted small">${i.status === 'open' ? 'Abierta' : 'Cerrada'} · ${fmtWhen(i.created_at)}</div></div><span class="muted">›</span></button>`).join('')}</div>` : `<div class="card muted">${isFB() ? 'No has enviado mensajes.' : 'No has creado incidencias en este centro.'}</div>`}
      <div class="section-title">Mi color</div>
      <div class="colors" id="colors">${COLORS.map((c) => `<button data-col="${c}" class="${c.toLowerCase() === (S.me.color || '').toLowerCase() ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>
      <div class="section-title">Cuenta</div>
      <div class="list"><button class="btn block" id="pin">🔑 Cambiar contraseña / PIN</button>
      ${myCenters().length > 1 ? '<button class="btn block" id="center">⇄ Cambiar de centro</button>' : ''}
      <button class="btn danger block" id="out">Cerrar sesión</button>
      ${API.demo ? '<button class="btn ghost block sm" id="resetdemo">Borrar datos de la demo</button>' : ''}</div>
      `);
    bindMonthPicker(main, viewProfile);
    main.querySelector('#myhours').onclick = () => hoursSheet(S.me, y, m, myRows);
    if (main.querySelector('#coachme')) main.querySelector('#coachme').onclick = () => coachEditSheet(myCoach, viewProfile);
    on(main, '[data-myinc]', 'click', (el) => incidentSheet(myIncs.find((i) => i.id === el.dataset.myinc)));
    on(main, '[data-col]', 'click', async (el) => {
      try { await API.updateMyProfile({ color: el.dataset.col, photo_url: S.me.photo_url }); S.me.color = el.dataset.col; const p = profById(S.me.id); if (p) p.color = el.dataset.col; toast('Color guardado'); viewProfile(); } catch (e) { fail(e); }
    });
    main.querySelector('#pin').onclick = changePinSheet;
    main.querySelector('#editme').onclick = editMeSheet;
    main.querySelector('#out').onclick = logout;
    if (main.querySelector('#center')) main.querySelector('#center').onclick = () => { sessionStorage.removeItem('wa_center_chosen'); location.hash = ''; renderCenterPicker(); };
    if (main.querySelector('#resetdemo')) main.querySelector('#resetdemo').onclick = () => { API.resetDemo(); location.hash = ''; location.reload(); };
  }

  function changePinSheet() {
    sheet(`<h2>Cambiar contraseña / PIN</h2><form id="f" style="margin-top:12px">
      <label class="field"><span>Nueva contraseña o PIN (mín. 6)</span><input type="password" id="p1" minlength="6" required autocomplete="new-password"></label>
      <label class="field"><span>Repítela</span><input type="password" id="p2" minlength="6" required autocomplete="new-password"></label>
      <button class="btn primary block">Guardar</button></form>`, (s) => {
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const a = s.querySelector('#p1').value; if (a !== s.querySelector('#p2').value) return toast('No coinciden', true);
        try { await API.changePin(a); closeSheet(); toast('Contraseña cambiada'); } catch (err) { fail(err); }
      };
    });
  }

  // ---------------------------------------------------------------- GESTIÓN (admins)
  async function viewAdmin() {
    const club = S.center === 'club';
    let sub = location.hash.split('/')[2] || (club ? 'equipo' : 'horas');
    if (club && sub !== 'elogios') sub = 'equipo';
    if (!club && sub === 'elogios') sub = 'horas';
    const tabs = `<div class="toolbar"><div class="seg scroll">${(club ? [['equipo', 'Equipo'], ['elogios', 'Elogios']] : [['horas', 'Horas'], ['equipo', 'Equipo'], ['tipos', 'Tipos'], ['horario', 'Horario base']]).map(([k, l]) => `<button data-sub="${k}" class="${k === sub ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
    if (sub === 'horas') return adminHours(tabs);
    if (sub === 'tipos') return adminTypes(tabs);
    if (sub === 'horario') return adminTemplate(tabs);
    if (sub === 'elogios') return adminCompliments(tabs);
    return adminTeam(tabs);
  }
  const bindSub = (main) => on(main, '[data-sub]', 'click', (el) => (location.hash = '#/gestion/' + el.dataset.sub));

  async function adminTeam(tabs) {
    [S.profiles] = await Promise.all([API.profiles()]);
    const codes = await API.inviteCodes();
    const cname = (id) => ({ wa: 'WA', wla: 'WLA', club: 'Club' }[id] || id);
    const row = (p) => `<button class="slot" data-p="${p.id}" style="${p.active ? '' : 'opacity:.5'}">${avatar(p)}<div class="grow"><b>${esc(p.name)}</b> ${p.role === 'admin' ? '<span class="badge accent">Admin</span>' : p.role === 'athlete' ? '<span class="badge">Atleta</span>' : ''}
      <div class="small muted">${p.role === 'admin' ? 'Todos los sectores' : p.centers.map(cname).join(' + ') || 'Sin centro'} · ${!p.active ? 'Desactivado' : p.user_id || p.has_account ? 'Cuenta activa' : 'Pendiente · código ' + esc(codes[p.id] || '')}</div></div><span class="muted">›</span></button>`;
    const act = S.profiles.filter((p) => p.active), inact = S.profiles.filter((p) => !p.active);
    const staff = act.filter((p) => p.role !== 'athlete'), aths = act.filter(isClubAthlete);
    const club = S.center === 'club';
    const sec = (t, l) => `<div class="section-title">${t} (${l.length})</div><div class="list">${l.map(row).join('') || '<div class="card muted">Nadie todavía.</div>'}</div>`;
    const main = shell('gestion', `${tabs}
      <button class="btn primary block" id="new">＋ ${club ? 'Nuevo atleta o admin' : 'Nuevo entrenador o admin'}</button>
      ${club ? sec('Atletas', aths) + sec('Admins y entrenadores', staff) : sec('Admins y entrenadores', staff) + sec('Atletas', aths)}
      ${inact.length ? `<div class="section-title">Desactivados</div><div class="list">${inact.map(row).join('')}</div>` : ''}`);
    bindSub(main);
    main.querySelector('#new').onclick = () => profileSheet(null, codes);
    on(main, '[data-p]', 'click', (el) => profileSheet(S.profiles.find((p) => p.id === el.dataset.p), codes));
  }

  function shareCodeHtml(p, code) {
    const url = location.href.split('#')[0];
    const msg = `Hola ${p.name}! Entra en la app de WA: ${url}\nToca tu perfil (${p.name}) y usa este código de invitación: ${code}`;
    return `<div class="section-title">Código de invitación</div><div class="code">${esc(code)}</div>
      <div class="row" style="margin-top:8px"><a class="btn sm grow" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Enviar por WhatsApp</a><button type="button" class="btn sm grow" data-copycode="${esc(msg)}">Copiar mensaje</button></div>`;
  }

  function deleteProfileSheet(p, codes) {
    const ath = isClubAthlete(p), coach = p.role === 'coach';
    sheet(`<h2>Eliminar a ${esc(p.name)}</h2>
      <div class="card" style="border-color:#b91c1c;margin-top:10px"><b>⚠️ Esto no se puede deshacer.</b>
        <p class="small" style="margin:6px 0 0">Se borra para siempre su perfil, su cuenta de acceso, su foto${ath ? ', su ficha, su historial de peso y RMs, sus competiciones y resultados' : ''}, sus comentarios, mensajes y elogios.</p>
        ${coach ? '<p class="small" style="margin:6px 0 0"><b>También es entrenador:</b> sus turnos asignados se quedarán sin entrenador y sus horas dejarán de salir en el registro de horas.</p>' : ''}</div>
      ${ath ? '<p class="muted small" style="margin-top:12px">Antes de eliminarlo, descarga su histórico en PDF por si lo necesitas en el futuro.</p><button class="btn block" id="pdf2">📄 Descargar histórico (PDF)</button>' : ''}
      <label class="field" style="margin-top:14px"><span>Para confirmar, escribe su nombre: <b>${esc(p.name)}</b></span><input type="text" id="conf" autocomplete="off"></label>
      <button class="btn danger block" id="go" disabled>Eliminar definitivamente</button>
      <button class="btn ghost block" style="margin-top:8px" id="back">Cancelar</button>`, (s) => {
      const go = s.querySelector('#go'), inp = s.querySelector('#conf');
      inp.oninput = () => { go.disabled = inp.value.trim().toLowerCase() !== p.name.trim().toLowerCase(); };
      if (s.querySelector('#pdf2')) s.querySelector('#pdf2').onclick = () => athletePdf(p);
      s.querySelector('#back').onclick = () => profileSheet(p, codes);
      go.onclick = async () => {
        go.disabled = true;
        try { await API.deleteProfile(p.id); toast(p.name + ' eliminado'); closeSheet(); route(); } catch (e) { go.disabled = false; fail(e); }
      };
    });
  }
  function profileSheet(p, codes) {
    const isNew = !p;
    const v = p ? Object.assign({}, p) : { name: '', color: COLORS[Math.floor(Math.random() * COLORS.length)], role: S.center === 'club' ? 'athlete' : 'coach', centers: [S.center], active: true };
    const hasAcc = p && (p.user_id || p.has_account);
    sheet(`<h2>${isNew ? 'Nuevo perfil' : esc(p.name)}</h2>
      <form id="f" style="margin-top:12px">
        <label class="field"><span>Nombre</span><input type="text" id="name" value="${esc(v.name)}" required></label>
        <div class="field"><span class="muted small">Color</span><div class="colors" id="colors" style="margin-top:6px">${COLORS.map((c) => `<button type="button" data-col="${c}" class="${c.toLowerCase() === v.color.toLowerCase() ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div></div>
        <label class="field" style="margin-top:12px"><span>Rol</span><select id="role"><option value="coach" ${v.role === 'coach' ? 'selected' : ''}>Entrenador</option><option value="athlete" ${v.role === 'athlete' ? 'selected' : ''}>Atleta (club de competición)</option><option value="admin" ${v.role === 'admin' ? 'selected' : ''}>Admin (todos los permisos)</option></select></label>
        <div class="field checks"><span class="muted small">Acceso a sectores</span>
          ${S.centers.map((c) => `<label><input type="checkbox" value="${c.id}" ${v.centers.includes(c.id) ? 'checked' : ''}> ${esc(c.name)}${c.id === 'club' ? ' <span class="muted small">(como atleta)</span>' : ''}</label>`).join('')}
          <p class="muted small" style="margin:4px 0 0">Un entrenador que también compite: rol Entrenador y marca sus centros + el Club. Entra con la misma cuenta.</p></div>
        <button class="btn primary block">${isNew ? 'Crear y ver código' : 'Guardar cambios'}</button>
      </form>
      ${!isNew && !hasAcc && codes[p.id] ? shareCodeHtml(p, codes[p.id]) : ''}
      ${!isNew && p.id !== S.me.id ? `<div class="section-title">Otras acciones</div><div class="list">
        ${hasAcc ? '<button class="btn block" id="reset">🔑 Restablecer acceso (nuevo código)</button>' : ''}
        ${isClubAthlete(p) ? '<button class="btn block" id="pdf">📄 Descargar histórico (PDF)</button>' : ''}
        <button class="btn ${p.active ? 'danger' : ''} block" id="toggle">${p.active ? 'Desactivar (se conserva su histórico)' : 'Reactivar'}</button>
        ${!p.active && p.role !== 'admin' ? '<button class="btn danger block" id="delprof">🗑 Eliminar definitivamente</button>' : ''}</div>` : ''}`, (s) => {
      const pb = s.querySelector('#pdf'); if (pb) pb.onclick = () => athletePdf(p);
      const dp = s.querySelector('#delprof'); if (dp) dp.onclick = () => deleteProfileSheet(p, codes);
      let color = v.color;
      on(s, '[data-col]', 'click', (el) => { color = el.dataset.col; s.querySelectorAll('[data-col]').forEach((b) => b.classList.toggle('on', b === el)); });
      on(s, '[data-copycode]', 'click', (el) => copyText(el.dataset.copycode));
      const roleSel = s.querySelector('#role');
      const syncRole = () => {
        const ath = roleSel.value === 'athlete';
        s.querySelectorAll('.checks input').forEach((i) => { if (ath) i.checked = i.value === 'club'; i.disabled = ath; });
      };
      roleSel.onchange = syncRole; syncRole();
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const data = { name: s.querySelector('#name').value.trim(), color, role: s.querySelector('#role').value, centers: [...s.querySelectorAll('.checks input:checked')].map((i) => i.value) };
        if (!data.name) return;
        try {
          if (isNew) {
            const row = await API.createProfile(data);
            const c = await API.inviteCodes(); S.profiles = await API.profiles();
            sheet(`<h2>${esc(row.name)} creado</h2><p class="muted">Pásale este código. En la pantalla de inicio tocará su perfil y pondrá el código, su email y su contraseña.</p>${shareCodeHtml(row, c[row.id])}
              <button class="btn block" style="margin-top:14px" id="done">Hecho</button>`, (s2) => {
              on(s2, '[data-copycode]', 'click', (el) => copyText(el.dataset.copycode));
              s2.querySelector('#done').onclick = () => { closeSheet(); route(); };
            });
          } else {
            await API.updateProfile(p.id, { name: data.name, color: data.color, role: data.role });
            await API.setProfileCenters(p.id, data.centers);
            if (p.id === S.me.id) Object.assign(S.me, data);
            toast('Guardado'); closeSheet(); route();
          }
        } catch (err) { fail(err); }
      };
      const r = s.querySelector('#reset');
      if (r) r.onclick = async () => {
        if (!(await confirmSheet('Restablecer acceso', `${p.name} tendrá que volver a hacer el primer acceso con un código nuevo (por ejemplo si olvidó su contraseña).`, 'Restablecer', true))) return;
        try { const code = await API.resetAccess(p.id); sheet(`<h2>Nuevo código para ${esc(p.name)}</h2>${shareCodeHtml(p, code)}<button class="btn block" style="margin-top:14px" id="done">Hecho</button>`, (s2) => { on(s2, '[data-copycode]', 'click', (el) => copyText(el.dataset.copycode)); s2.querySelector('#done').onclick = () => { closeSheet(); route(); }; }); } catch (e) { fail(e); }
      };
      const tg = s.querySelector('#toggle');
      if (tg) tg.onclick = async () => {
        if (p.active && !(await confirmSheet('Desactivar', `${p.name} ya no podrá entrar ni aparecerá para asignar. Sus horas pasadas se conservan.`, 'Desactivar', true))) return;
        try { await API.updateProfile(p.id, { active: !p.active }); toast(p.active ? 'Desactivado' : 'Reactivado'); closeSheet(); route(); } catch (e) { fail(e); }
      };
    });
  }

  async function adminTypes(tabs) {
    S.types = await API.classTypes(S.center);
    const main = shell('gestion', `${tabs}
      <p class="muted small">Tipos de clase de <b>${esc(S.centers.find((c) => c.id === S.center).name)}</b>. Cambia de centro arriba para ver los del otro.</p>
      <button class="btn primary block" id="new">＋ Nuevo tipo de clase</button>
      <div class="list" style="margin-top:12px">${S.types.map((t) => `<button class="slot" data-t="${t.id}" style="${t.active ? '' : 'opacity:.5'}"><span class="typebar" style="background:${esc(t.color)}"></span><div class="grow"><b>${esc(t.name)}</b>${t.active ? '' : ' <span class="badge">Oculto</span>'}</div><span class="muted">›</span></button>`).join('')}</div>`);
    bindSub(main);
    const edit = (t) => {
      const v = t || { name: '', color: COLORS[5], active: true };
      sheet(`<h2>${t ? 'Editar tipo' : 'Nuevo tipo de clase'}</h2><form id="f" style="margin-top:12px">
        <label class="field"><span>Nombre</span><input type="text" id="name" value="${esc(v.name)}" required></label>
        <div class="colors">${COLORS.map((c) => `<button type="button" data-col="${c}" class="${c.toLowerCase() === v.color.toLowerCase() ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>
        ${t ? `<div class="checks" style="margin-top:12px"><label><input type="checkbox" id="active" ${v.active ? 'checked' : ''}> Visible al elegir clase</label></div>` : ''}
        <button class="btn primary block" style="margin-top:14px">Guardar</button></form>`, (s) => {
        let color = v.color;
        on(s, '[data-col]', 'click', (el) => { color = el.dataset.col; s.querySelectorAll('[data-col]').forEach((b) => b.classList.toggle('on', b === el)); });
        s.querySelector('#f').onsubmit = async (e) => {
          e.preventDefault();
          try { await API.saveClassType({ id: t && t.id, center_id: S.center, name: s.querySelector('#name').value.trim(), color, active: t ? s.querySelector('#active').checked : true }); allTypes = {}; closeSheet(); toast('Guardado'); adminTypes(tabs); } catch (err) { fail(err); }
        };
      });
    };
    main.querySelector('#new').onclick = () => edit(null);
    on(main, '[data-t]', 'click', (el) => edit(S.types.find((t) => t.id === el.dataset.t)));
  }

  async function adminTemplate(tabs) {
    S.template = await API.template(S.center);
    const wd = +(sessionStorage.getItem('wa_tpl_day') || 1);
    const slots = S.template.filter((t) => t.weekday === wd).sort((a, b) => a.start_time.localeCompare(b.start_time));
    const main = shell('gestion', `${tabs}
      <p class="muted small">El horario que se repite cada semana en <b>${esc(S.centers.find((c) => c.id === S.center).name)}</b>. Para cambiar un día concreto (cerrarlo, quitar o cambiar clases, cerrar antes…) ve a <b>Clases</b>, elige el día y toca <b>«⋯ Opciones del día»</b>.</p>
      <div class="daychips">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<button data-wd="${d}" class="${d === wd ? 'on' : ''}"><small>${DAYS_S[d]}</small>${S.template.filter((t) => t.weekday === d).length}</button>`).join('')}</div>
      <div class="list">${slots.map((s) => { const t = typeById(s.class_type_id); return `<div class="slot"><span class="typebar" style="background:${t ? esc(t.color) : '#444'}"></span><div class="time">${s.start_time}<small>${s.end_time}</small></div><div class="grow"><b>${t ? esc(t.name) : '?'}</b></div><button class="icon-btn" data-del="${s.id}">🗑</button></div>`; }).join('') || '<div class="empty-state">Sin clases este día.</div>'}</div>
      <form id="add" class="card" style="margin-top:14px"><b>Añadir clase el ${DAYS[wd].toLowerCase()}</b>
        <div class="row" style="margin-top:10px"><label class="field grow"><span>Inicio</span><input type="time" id="st" required></label><label class="field grow"><span>Fin</span><input type="time" id="en" required></label></div>
        <label class="field"><span>Tipo</span><select id="ty">${S.types.filter((t) => t.active).map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
        <button class="btn primary block">Añadir</button></form>`);
    bindSub(main);
    on(main, '[data-wd]', 'click', (el) => { sessionStorage.setItem('wa_tpl_day', el.dataset.wd); adminTemplate(tabs); });
    on(main, '[data-del]', 'click', async (el) => {
      if (!(await confirmSheet('Quitar clase', 'Se quita del horario base (no borra asignaciones ya hechas).', 'Quitar', true))) return;
      try { await API.deleteTemplateSlot(el.dataset.del); toast('Quitada'); adminTemplate(tabs); } catch (e) { fail(e); }
    });
    main.querySelector('#add').onsubmit = async (e) => {
      e.preventDefault();
      const st = main.querySelector('#st').value, en = main.querySelector('#en').value;
      if (en <= st) return toast('La hora de fin debe ser posterior', true);
      try { await API.addTemplateSlot({ center_id: S.center, weekday: wd, start_time: st, end_time: en, class_type_id: main.querySelector('#ty').value }); toast('Añadida'); adminTemplate(tabs); } catch (err) { fail(err); }
    };
  }

  // ---------------------------------------------------------------- DÍAS ESPECIALES (admins)
  function daySheet(date, assigns) {
    assigns = assigns || [];
    const sp = specialOf(date);
    const typeOpts = S.types.filter((t) => t.active).map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
    const addForm = (label) => `<form id="addcls" class="card" style="margin-top:12px"><b>${label}</b>
        <div class="row" style="margin-top:10px"><label class="field grow"><span>Inicio</span><input type="time" id="st" required></label><label class="field grow"><span>Fin</span><input type="time" id="en" required></label></div>
        <label class="field"><span>Tipo</span><select id="ty">${typeOpts}</select></label><button class="btn primary block">Añadir</button></form>`;
    let html = `<h2>${fmtLong(date)}</h2>`;
    if (sp && sp.kind === 'closed') {
      html += `<div class="closed-banner" style="margin-top:12px"><b>🔒 Cerrado</b><span>${esc(sp.reason)}</span></div>
        <p class="muted small">Ese día no hay clases, no pide entreno y no cuenta horas.</p>
        <button class="btn primary block" id="normal">Volver al horario normal</button>`;
    } else if (sp && sp.kind === 'special') {
      const slots = daySlots(date, assigns);
      html += `<div class="special-banner" style="margin-top:12px"><b>★ ${sp.reason === 'Horario cambiado' ? 'Día con cambios' : 'Horario especial'}</b>${sp.reason && sp.reason !== 'Horario cambiado' ? `<span>${esc(sp.reason)}</span>` : ''}</div>
        <p class="muted small">Cambia el tipo o la hora de fin de cada clase, o quítala con 🗑. Solo afecta a este día.</p>
        <div class="list">${slots.map((x) => { const t = typeById(x.class_type_id); const co = profById(x.coach_id); return `<div class="slot sp-row" data-st="${x.start_time}"><span class="typebar" style="background:${t ? esc(t.color) : '#444'}"></span>
          <div class="grow" style="min-width:0"><div class="row" style="gap:6px"><b>${x.start_time}</b><span class="muted">–</span><input type="time" class="sp-en" value="${x.end_time}" style="width:auto;flex:1;min-width:0"></div>
          <select class="sp-ty" style="margin-top:6px">${S.types.filter((y) => y.active || y.id === x.class_type_id).map((y) => `<option value="${y.id}" ${y.id === x.class_type_id ? 'selected' : ''}>${esc(y.name)}</option>`).join('')}</select>
          ${co ? `<div class="muted small" style="margin-top:4px">${esc(co.name)}</div>` : ''}</div><button class="icon-btn" data-rm="${x.start_time}" title="Quitar">🗑</button></div>`; }).join('') || '<p class="muted">Todavía no hay clases. Añade la primera abajo.</p>'}</div>
        ${addForm('Añadir clase al horario especial')}
        <button class="btn ghost block" style="margin-top:12px" id="normal">Volver al horario normal</button>`;
    } else {
      html += `<p class="muted">Elige qué hacer con este día:</p>
        <div class="card" style="margin-top:8px"><b>✏️ Cambiar las clases de este día</b><p class="muted small" style="margin:4px 0 8px">Parte del horario normal de este día: quita clases (p. ej. cerrar antes), cambia el tipo o la hora. El horario base no cambia y puedes volver al normal cuando quieras.</p>
          <button class="btn primary block" id="modify">Editar este día</button></div>
        <div class="card" style="margin-top:8px"><b>🔒 Cerrado / Festivo</b><p class="muted small" style="margin:4px 0 8px">Aparece cerrado en todos los horarios. No cuenta horas.</p>
          <label class="field"><span>Motivo (obligatorio)</span><input type="text" id="reason" placeholder="p. ej. Navidad"></label><button class="btn danger block" id="close">Cerrar este día</button></div>
        <div class="card" style="margin-top:10px"><b>★ Horario especial</b><p class="muted small" style="margin:4px 0 8px">Sustituye el horario normal de ese día. Después añades las clases que quieras.</p>
          <label class="field"><span>Nota (opcional)</span><input type="text" id="sreason" placeholder="p. ej. Horario de verano"></label><button class="btn block" id="special">Poner horario especial</button></div>
        ${addForm('➕ Añadir una clase suelta (además del horario normal)')}`;
    }
    sheet(html, (s) => {
      const $ = (id) => s.querySelector('#' + id);
      const done = (msg) => { toast(msg); closeSheet(); route(); };
      if ($('close')) $('close').onclick = async () => {
        const r = $('reason').value.trim(); if (!r) return toast('Escribe el motivo', true);
        try { await API.setSpecialDay({ center_id: S.center, date, kind: 'closed', reason: r, created_by: S.me.id }); done('Día cerrado'); } catch (e) { fail(e); }
      };
      if ($('modify')) $('modify').onclick = async () => {
        try {
          const cur = daySlots(date, assigns);
          await API.upsertAssignments(cur.map((x) => ({ center_id: S.center, date, start_time: x.start_time, end_time: x.end_time, class_type_id: x.class_type_id, coach_id: x.coach_id || null, updated_by: S.me.id })));
          await API.setSpecialDay({ center_id: S.center, date, kind: 'special', reason: 'Horario cambiado', created_by: S.me.id });
          const a = await loadRange(date, date, S.center);
          route().then(() => daySheet(date, a));
        } catch (e) { fail(e); }
      };
      on(s, '.sp-row .sp-ty, .sp-row .sp-en', 'change', async (el) => {
        const row = el.closest('.sp-row'); const st = row.dataset.st; const x = daySlots(date, assigns).find((y) => y.start_time === st); if (!x) return;
        const en = row.querySelector('.sp-en').value; if (!en || en <= st) return toast('La hora de fin debe ser posterior', true);
        try {
          await API.upsertAssignments([{ center_id: S.center, date, start_time: st, end_time: en, class_type_id: row.querySelector('.sp-ty').value, coach_id: x.coach_id || null, updated_by: S.me.id }]);
          toast('Guardado'); const a = await loadRange(date, date, S.center); assigns = a; route().then(() => daySheet(date, a));
        } catch (e) { fail(e); }
      });
      if ($('special')) $('special').onclick = async () => {
        if (!(await confirmSheet('Horario especial', 'Se quitarán las asignaciones de ese día y empezarás con el día vacío para añadir las clases.', 'Continuar'))) return;
        try {
          await API.deleteAssignmentsOfDay(S.center, date);
          await API.setSpecialDay({ center_id: S.center, date, kind: 'special', reason: $('sreason') ? $('sreason').value.trim() || null : null, created_by: S.me.id });
          S.specials.push({ center_id: S.center, date, kind: 'special' });
          daySheet(date, []); route().then(() => daySheet(date, []));
        } catch (e) { fail(e); }
      };
      if ($('normal')) $('normal').onclick = async () => {
        const special = sp && sp.kind === 'special';
        if (special && !(await confirmSheet('Volver al horario normal', 'Ese día vuelve a tener las clases del horario base. Se mantienen los entrenadores de las clases que coinciden.', 'Volver'))) return;
        try {
          if (special) {
            const base = S.template.filter((t) => t.weekday === weekday(date));
            const mine = assigns.filter((a) => a.date === date && a.center_id === S.center);
            await API.deleteAssignmentsOfDay(S.center, date);
            const keep = mine.filter((a) => a.coach_id && base.some((t) => t.start_time === a.start_time))
              .map((a) => { const t = base.find((y) => y.start_time === a.start_time); return { center_id: S.center, date, start_time: t.start_time, end_time: t.end_time, class_type_id: null, coach_id: a.coach_id, updated_by: S.me.id }; });
            await API.upsertAssignments(keep);
          }
          await API.clearSpecialDay(S.center, date); done('Horario normal');
        } catch (e) { fail(e); }
      };
      on(s, '[data-rm]', 'click', async (el) => {
        try { await API.deleteAssignment(S.center, date, el.dataset.rm); const a = await loadRange(date, date, S.center); route().then(() => daySheet(date, a)); } catch (e) { fail(e); }
      });
      if ($('addcls')) $('addcls').onsubmit = async (e) => {
        e.preventDefault();
        const st = $('st').value, en = $('en').value;
        if (en <= st) return toast('La hora de fin debe ser posterior', true);
        if (daySlots(date, assigns).some((x) => x.start_time === st)) return toast('Ya hay una clase a esa hora', true);
        try {
          await API.upsertAssignments([{ center_id: S.center, date, start_time: st, end_time: en, class_type_id: $('ty').value, coach_id: null, updated_by: S.me.id }]);
          toast('Clase añadida');
          const a = await loadRange(date, date, S.center);
          if (sp && sp.kind === 'special') route().then(() => daySheet(date, a)); else { closeSheet(); route(); }
        } catch (err) { fail(err); }
      };
    });
  }

  // ---------------------------------------------------------------- COMENTARIOS
  const fmtWhen = (ts) => { const d = new Date(ts); return fmtShort(iso(d)) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  async function renderComments(box, workoutId) {
    let list;
    try { list = await API.comments(workoutId); } catch (e) { box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
    box.innerHTML = `<div class="list">${list.map((c) => { const a = profById(c.author_id); const mine = c.author_id === S.me.id; return `
        <div class="comment" data-cid="${c.id}">${avatar(a)}<div class="grow"><div class="row"><b>${esc(a ? a.name : '¿?')}</b><span class="muted small">${fmtWhen(c.created_at)}${c.updated_at ? ' · editado' : ''}</span></div>
          <div class="cbody">${esc(c.body)}</div>
          ${mine ? `<div class="row" style="margin-top:4px"><button class="linkbtn" data-ced="${c.id}">Editar</button><button class="linkbtn danger" data-cdel="${c.id}">Borrar</button></div>` : ''}</div></div>`; }).join('') || '<p class="muted small">Aún no hay comentarios.</p>'}</div>
      <form id="cform" class="row" style="margin-top:10px;align-items:flex-end"><textarea id="ctext" class="grow" rows="2" placeholder="Escribe un comentario (cambios, apuntes…)" style="min-height:46px"></textarea><button class="btn primary">Enviar</button></form>`;
    box.querySelector('#cform').onsubmit = async (e) => {
      e.preventDefault(); const t = box.querySelector('#ctext').value.trim(); if (!t) return;
      try { await API.addComment(workoutId, S.me.id, t); renderComments(box, workoutId); } catch (err) { fail(err); }
    };
    on(box, '[data-cdel]', 'click', async (el) => { try { await API.deleteComment(el.dataset.cdel); renderComments(box, workoutId); } catch (e) { fail(e); } });
    on(box, '[data-ced]', 'click', (el) => {
      const c = list.find((x) => x.id === el.dataset.ced); const wrap = box.querySelector(`[data-cid="${c.id}"] .cbody`);
      wrap.innerHTML = `<textarea style="min-height:60px">${esc(c.body)}</textarea><div class="row" style="margin-top:6px"><button class="btn sm" data-x>Cancelar</button><button class="btn sm primary" data-ok>Guardar</button></div>`;
      wrap.querySelector('[data-x]').onclick = () => renderComments(box, workoutId);
      wrap.querySelector('[data-ok]').onclick = async () => { const t = wrap.querySelector('textarea').value.trim(); if (!t) return; try { await API.updateComment(c.id, t); renderComments(box, workoutId); } catch (e) { fail(e); } };
    });
  }

  // ---------------------------------------------------------------- INCIDENCIAS
  const PRIO = { muy_alta: ['Muy alta', '#EF4444'], alta: ['Alta', '#F97316'], media: ['Media', '#EAB308'], baja: ['Baja', '#64748B'] };
  const prioTag = (p) => `<span class="prio" style="background:${PRIO[p][1]}">${PRIO[p][0]}</span>`;
  // En el club las incidencias se llaman «Mensajes» (buzón: categoría App/Club, pueden ser privados); los admins tienen además «Avisos»
  const isFB = () => S.center === 'club';
  let incMine = false; // filtro «Mis mensajes» (no se guarda entre sesiones)
  const CAT = { app: '📱 App', club: '🏋️ Club' };
  const incTags = (i) => `${i.category ? `<span class="badge">${CAT[i.category]}</span>` : ''}${i.private ? '<span class="badge warn">🔒 Solo entrenadores</span>' : ''}`;
  async function viewIncidents() {
    const fb = isFB();
    const sub = fb && isAdmin() && location.hash.split('/')[2] === 'avisos' ? 'avisos' : 'buzon';
    const subTabs = fb && isAdmin() ? `<div class="toolbar"><div class="seg scroll">${[['buzon', 'Buzón'], ['avisos', 'Avisos']].map(([k, l]) => `<button data-sub="${k}" class="${k === sub ? 'on' : ''}">${l}</button>`).join('')}</div></div>` : '';
    if (sub === 'avisos') return viewAnnouncements(subTabs);
    const f = S.view.incStatus || 'open', pf = S.view.incPrio || 'all', mineOnly = fb && incMine;
    const all = await API.incidents(S.center);
    const list = all.filter((i) => (f === 'all' || i.status === f) && (pf === 'all' || i.priority === pf) && (!mineOnly || i.created_by === S.me.id))
      .sort((a, b) => (a.status === b.status ? 0 : a.status === 'open' ? -1 : 1) || Object.keys(PRIO).indexOf(a.priority) - Object.keys(PRIO).indexOf(b.priority) || b.created_at.localeCompare(a.created_at));
    const nOpen = all.filter((i) => i.status === 'open').length;
    const main = shell('incidencias', `${subTabs}
      <button class="btn primary block" id="new">${fb ? '＋ Nuevo mensaje' : '＋ Nueva incidencia'}</button>
      ${fb ? `<div class="seg vis" id="mine" style="margin-top:12px"><button data-m="0" class="${mineOnly ? '' : 'on'}">Todos</button><button data-m="1" class="${mineOnly ? 'on' : ''}">Mis mensajes</button></div>` : ''}
      <div class="toolbar" style="margin-top:${fb ? 8 : 12}px"><div class="seg" id="st">${[['open', `Abiertas (${nOpen})`], ['closed', 'Cerradas'], ['all', 'Todas']].map(([k, l]) => `<button data-s="${k}" class="${k === f ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="pills" style="margin-bottom:12px">${[['all', 'Todas', '#333']].concat(Object.entries(PRIO).map(([k, v]) => [k, v[0], v[1]])).map(([k, l, c]) => `<button class="chip ${k === pf ? 'on' : ''}" data-p="${k}" ${k !== 'all' ? `style="--c:${c}"` : ''}>${l}</button>`).join('')}</div>
      <div class="list">${list.map((i) => { const a = profById(i.created_by); return `
        <button class="slot inc ${i.status}" data-i="${i.id}"><span class="typebar" style="background:${PRIO[i.priority][1]}"></span>
          <div class="grow"><div class="row" style="flex-wrap:wrap">${prioTag(i.priority)}${incTags(i)}${i.status === 'closed' ? '<span class="badge">Cerrada</span>' : ''}${i.photo_path ? '<span class="muted small">📷</span>' : ''}</div>
          <b style="display:block;margin-top:4px">${esc(i.title)}</b>${i.description ? `<div class="muted small clamp">${esc(i.description)}</div>` : ''}
          <div class="muted small">${esc(a ? a.name : '')} · ${fmtWhen(i.created_at)}${i.edited_at ? ' · <i>Editado</i>' : ''}</div></div><span class="muted">›</span></button>`; }).join('') || `<div class="empty-state">${fb ? (mineOnly ? 'No has enviado mensajes con este filtro.' : 'No hay mensajes con este filtro.') : 'No hay incidencias con este filtro. 🎉'}</div>`}</div>`);
    main.querySelector('#new').onclick = () => newIncidentSheet();
    on(main, '[data-sub]', 'click', (el) => (location.hash = '#/incidencias/' + el.dataset.sub));
    on(main, '[data-m]', 'click', (el) => { incMine = el.dataset.m === '1'; viewIncidents(); });
    on(main, '[data-s]', 'click', (el) => { S.view.incStatus = el.dataset.s; saveView(); viewIncidents(); });
    on(main, '[data-p]', 'click', (el) => { S.view.incPrio = el.dataset.p; saveView(); viewIncidents(); });
    on(main, '[data-i]', 'click', (el) => incidentSheet(all.find((i) => i.id === el.dataset.i)));
  }

  async function compressImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const k = Math.min(1, 1400 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.8));
    } finally { URL.revokeObjectURL(url); }
  }

  function newIncidentSheet(ed) {
    const fb = isFB();
    let prio = ed ? ed.priority : 'media', photo = null, cat = ed ? ed.category || 'club' : 'club', priv = ed ? !!ed.private : false;
    sheet(`<h2>${ed ? (fb ? 'Editar mensaje' : 'Editar incidencia') : fb ? 'Nuevo mensaje' : 'Nueva incidencia'}</h2><form id="f" style="margin-top:12px">
      ${fb ? `<div class="field"><span class="muted small">¿Sobre qué es?</span><div class="seg vis" id="cat" style="margin-top:6px"><button type="button" data-c="app" class="${cat === 'app' ? 'on' : ''}">📱 La app</button><button type="button" data-c="club" class="${cat === 'club' ? 'on' : ''}">🏋️ El club</button></div></div>
      <div class="field"><span class="muted small">¿Quién lo puede ver?</span><div class="seg vis" id="vis" style="margin-top:6px"><button type="button" data-v="0" class="${priv ? '' : 'on'}">👥 Público</button><button type="button" data-v="1" class="${priv ? 'on' : ''}">🔒 Solo entrenadores</button></div>
        <p class="muted small" id="vhint" style="margin:6px 0 12px">${priv ? 'Solo lo ves tú y los entrenadores (admins).' : 'Lo ve todo el club.'}</p></div>` : ''}
      <label class="field"><span>Título</span><input type="text" id="title" required value="${esc(ed ? ed.title : '')}" placeholder="${fb ? 'p. ej. Más técnica de arrancada' : 'p. ej. Remo nº 3 no funciona'}"></label>
      <label class="field"><span>${fb ? 'Mensaje' : 'Descripción'}</span><textarea id="desc" style="min-height:90px" placeholder="${fb ? 'Cuéntanos qué piensas' : 'Explica qué pasa'}">${esc(ed ? ed.description || '' : '')}</textarea></label>
      <div class="field"><span class="muted small">Prioridad</span><div class="pills" id="prio" style="margin-top:6px">${Object.entries(PRIO).map(([k, v]) => `<button type="button" class="chip ${k === prio ? 'on' : ''}" data-p="${k}" style="--c:${v[1]}">${v[0]}</button>`).join('')}</div></div>
      ${ed ? '<p class="muted small">Se marcará como «Editado».</p>' : `<div class="field"><span class="muted small">Foto (opcional)</span>
        <label class="btn block ghost" style="margin-top:6px">📷 Hacer foto o elegir de la galería<input type="file" id="photo" accept="image/*" hidden></label>
        <img id="prev" class="inc-photo hidden" alt=""></div>`}
      <button class="btn primary block" id="go">${ed ? 'Guardar cambios' : fb ? 'Enviar mensaje' : 'Crear incidencia'}</button></form>`, (s) => {
      on(s, '#cat [data-c]', 'click', (el) => { cat = el.dataset.c; s.querySelectorAll('#cat button').forEach((b) => b.classList.toggle('on', b === el)); });
      on(s, '#vis [data-v]', 'click', (el) => { priv = el.dataset.v === '1'; s.querySelectorAll('#vis button').forEach((b) => b.classList.toggle('on', b === el)); s.querySelector('#vhint').textContent = priv ? 'Solo lo ves tú y los entrenadores (admins).' : 'Lo ve todo el club.'; });
      on(s, '#prio [data-p]', 'click', (el) => { prio = el.dataset.p; s.querySelectorAll('#prio .chip').forEach((b) => b.classList.toggle('on', b === el)); });
      if (s.querySelector('#photo')) s.querySelector('#photo').onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        try { photo = await compressImage(file); const pv = s.querySelector('#prev'); pv.src = URL.createObjectURL(photo); pv.classList.remove('hidden'); } catch (err) { toast('No se pudo leer la foto', true); }
      };
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault(); const b = s.querySelector('#go'); b.disabled = true; b.textContent = 'Guardando…';
        if (ed) {
          try {
            await API.editMyIncident(ed.id, { title: s.querySelector('#title').value.trim(), description: s.querySelector('#desc').value.trim(), priority: prio, category: fb ? cat : null, private: fb ? priv : false });
            toast('Cambios guardados'); closeSheet(); route();
          } catch (err) { fail(err); b.disabled = false; b.textContent = 'Guardar cambios'; }
          return;
        }
        try {
          const inc = { center_id: S.center, title: s.querySelector('#title').value.trim(), description: s.querySelector('#desc').value.trim() || null, priority: prio, created_by: S.me.id };
          if (fb) Object.assign(inc, { category: cat, private: priv });
          await API.createIncident(inc, photo);
          toast(fb ? 'Mensaje enviado' : 'Incidencia creada'); closeSheet(); if (location.hash.startsWith('#/incidencias')) route(); else location.hash = '#/incidencias';
        } catch (err) { fail(err); b.disabled = false; b.textContent = fb ? 'Enviar mensaje' : 'Crear incidencia'; }
      };
    });
  }

  function incidentSheet(i) {
    const a = profById(i.created_by), cb = profById(i.closed_by);
    const fb = isFB();
    sheet(`<div class="row" style="flex-wrap:wrap">${prioTag(i.priority)}${incTags(i)}<span class="badge ${i.status === 'open' ? 'warn' : ''}">${i.status === 'open' ? 'Abierta' : 'Cerrada'}</span></div>
      <h2 style="margin-top:8px">${esc(i.title)}</h2><p class="muted small">${esc(a ? a.name : '')} · ${fmtWhen(i.created_at)}${i.edited_at ? ` · <i>Editado ${fmtWhen(i.edited_at)}</i>` : ''}</p>
      ${i.created_by === S.me.id && i.status === 'open' ? `<button class="btn sm block" id="editinc" style="margin-bottom:10px">✏️ Editar ${fb ? 'mi mensaje' : 'mi incidencia'}</button>` : ''}
      ${i.description ? `<div class="workout-text" style="min-height:0">${esc(i.description)}</div>` : ''}
      ${i.photo_path ? '<img id="ph" class="inc-photo" alt="Foto de la incidencia">' : ''}
      ${i.status === 'closed' ? `<div class="section-title">${fb ? 'Respuesta' : 'Resolución'}</div><div class="card"><div>${esc(i.resolution || '')}</div><div class="muted small" style="margin-top:6px">${esc(cb ? cb.name : '')} · ${i.closed_at ? fmtWhen(i.closed_at) : ''}</div></div>` : ''}
      ${isAdmin() && i.status === 'open' ? `<div class="section-title">${fb ? 'Responder y cerrar' : 'Cerrar incidencia'}</div><label class="field"><textarea id="res" style="min-height:80px" placeholder="${fb ? 'Tu respuesta (obligatoria)' : '¿Cómo se ha resuelto? (obligatorio)'}"></textarea></label><button class="btn primary block" id="close">${fb ? 'Responder y cerrar' : 'Cerrar incidencia'}</button>` : ''}
      ${isAdmin() && i.status === 'closed' ? '<button class="btn ghost block" style="margin-top:12px" id="reopen">Reabrir</button>' : ''}
      ${isAdmin() ? `<button class="btn danger block" style="margin-top:8px" id="delinc">🗑 Eliminar ${fb ? 'mensaje' : 'incidencia'} definitivamente</button>` : ''}`, async (s) => {
      const ei = s.querySelector('#editinc'); if (ei) ei.onclick = () => newIncidentSheet(i);
      const di = s.querySelector('#delinc');
      if (di) di.onclick = async () => {
        if (!(await confirmSheet(fb ? 'Eliminar mensaje' : 'Eliminar incidencia', 'Se borra para siempre, con su foto y su respuesta. No se puede deshacer.', 'Eliminar', true))) return incidentSheet(i);
        try { await API.deleteIncident(i); toast(fb ? 'Mensaje eliminado' : 'Incidencia eliminada'); route(); } catch (e) { fail(e); }
      };
      if (i.photo_path) { const u = await API.photoUrl(i.photo_path); if (u) s.querySelector('#ph').src = u; }
      const c = s.querySelector('#close');
      if (c) c.onclick = async () => {
        const r = s.querySelector('#res').value.trim(); if (!r) return toast(fb ? 'Escribe la respuesta' : 'Escribe la resolución', true);
        try { await API.updateIncident(i.id, { status: 'closed', resolution: r, closed_by: S.me.id, closed_at: new Date().toISOString() }); toast(fb ? 'Mensaje respondido' : 'Incidencia cerrada'); closeSheet(); route(); } catch (e) { fail(e); }
      };
      const ro = s.querySelector('#reopen');
      if (ro) ro.onclick = async () => { try { await API.updateIncident(i.id, { status: 'open', resolution: null, closed_by: null, closed_at: null }); toast('Reabierta'); closeSheet(); route(); } catch (e) { fail(e); } };
    });
  }

  // ---------------------------------------------------------------- REGISTRO DE HORAS + PDF
  const MONTHS_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const monthRange = (y, m) => [`${y}-${pad(m + 1)}-01`, iso(new Date(y, m + 1, 0))];
  // Filas de horas (solo franjas con entrenador, sin días cerrados) de un mes, todos los centros visibles
  async function monthRows(y, m) {
    const [from, to] = monthRange(y, m);
    const all = await loadRange(from, to);
    return all.filter((a) => a.coach_id && !isClosed(a.date, a.center_id))
      .map((a) => Object.assign({}, a, { minutes: mins(a.end_time) - mins(a.start_time) }))
      .sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  }
  function monthPicker(y, m) {
    const ys = []; for (let k = today().slice(0, 4) - 2; k <= +today().slice(0, 4) + 1; k++) ys.push(k);
    return `<div class="row" style="margin-bottom:12px"><select id="hm" class="grow">${MONTHS_L.map((n, i) => `<option value="${i}" ${i === m ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <select id="hy" style="width:110px">${ys.map((k) => `<option ${k === y ? 'selected' : ''}>${k}</option>`).join('')}</select></div>`;
  }
  const getYM = () => { const d = parse(today()); return [S.view.hy || d.getFullYear(), S.view.hm != null ? S.view.hm : d.getMonth()]; };
  function bindMonthPicker(root, rerender) {
    root.querySelector('#hm').onchange = (e) => { S.view.hm = +e.target.value; saveView(); rerender(); };
    root.querySelector('#hy').onchange = (e) => { S.view.hy = +e.target.value; saveView(); rerender(); };
  }
  const cShort = (id) => (id === 'wa' ? 'WA' : 'WLA');

  async function adminHours(tabs) {
    const [y, m] = getYM();
    const rows = await monthRows(y, m);
    const by = {};
    rows.forEach((r) => { const o = (by[r.coach_id] = by[r.coach_id] || { total: 0, n: 0, wa: 0, wla: 0 }); o.total += r.minutes; o.n++; o[r.center_id] += r.minutes; });
    const people = S.profiles.filter((p) => by[p.id] || (p.active && p.role !== 'athlete')).sort((a, b) => ((by[b.id] || {}).total || 0) - ((by[a.id] || {}).total || 0));
    const grand = rows.reduce((n, r) => n + r.minutes, 0);
    const main = shell('gestion', `${tabs}${monthPicker(y, m)}
      <div class="card row" style="margin-bottom:12px"><div class="grow"><b>Total ${MONTHS_L[m]} ${y}</b><div class="muted small">${rows.length} clases asignadas</div></div><b style="font-size:22px">${hfmt(grand)}</b></div>
      <div class="list">${people.map((p) => { const o = by[p.id] || { total: 0, n: 0, wa: 0, wla: 0 }; return `
        <button class="slot" data-h="${p.id}">${avatar(p)}<div class="grow"><b>${esc(p.name)}</b><div class="muted small">${o.n} clases${o.wa && o.wla ? ` · WA ${hfmt(o.wa)} · WLA ${hfmt(o.wla)}` : ''}</div></div><b>${hfmt(o.total)}</b><span class="muted">›</span></button>`; }).join('')}</div>`);
    bindSub(main); bindMonthPicker(main, () => adminHours(tabs));
    on(main, '[data-h]', 'click', (el) => hoursSheet(profById(el.dataset.h), y, m, rows.filter((r) => r.coach_id === el.dataset.h)));
  }

  function hoursDetailHtml(rows) {
    const days = {};
    rows.forEach((r) => (days[r.date] = days[r.date] || []).push(r));
    return Object.keys(days).sort().map((d) => `<div class="dayblock"><div class="row"><h3 class="grow">${fmtLong(d)}</h3><span class="muted small">${hfmt(days[d].reduce((n, r) => n + r.minutes, 0))}</span></div>
      <div class="list">${days[d].map((r) => { const t = S.types.find((x) => x.id === r.class_type_id) || allTypes[r.class_type_id]; return `<div class="hrow"><span>${r.start_time}–${r.end_time}</span><span class="grow">${t ? esc(t.name) : ''}</span><span class="badge">${cShort(r.center_id)}</span></div>`; }).join('')}</div></div>`).join('') || '<div class="empty-state">Sin horas este mes.</div>';
  }
  let allTypes = {};
  async function ensureAllTypes() {
    if (Object.keys(allTypes).length) return;
    for (const c of myCenters()) (await API.classTypes(c.id)).forEach((t) => (allTypes[t.id] = t));
  }

  async function hoursSheet(p, y, m, rows) {
    await ensureAllTypes();
    const total = rows.reduce((n, r) => n + r.minutes, 0);
    sheet(`<div class="row">${avatar(p)}<div class="grow"><h2>${esc(p.name)}</h2><div class="muted small">${MONTHS_L[m]} ${y} · ${rows.length} clases</div></div><b style="font-size:20px">${hfmt(total)}</b></div>
      <button class="btn white block" style="margin:14px 0" id="pdf">⬇ Descargar PDF</button>${hoursDetailHtml(rows)}`, (s) => {
      s.querySelector('#pdf').onclick = () => hoursPdf(p, y, m, rows).catch(fail);
    });
  }

  function loadScript(src) {
    return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error('No se pudo cargar el generador de PDF (¿sin conexión?)')); document.head.appendChild(sc); });
  }
  async function imgData(src) {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
    return { data: c.toDataURL('image/png'), w: img.width, h: img.height };
  }
  async function hoursPdf(p, y, m, rows) {
    await ensureAllTypes();
    if (!window.jspdf) await loadScript('vendor/jspdf.umd.min.js');
    const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const centersUsed = [...new Set(rows.map((r) => r.center_id))]; if (!centersUsed.length) centersUsed.push(S.center);
    const W = 210, M = 15;
    const header = async () => {
      doc.setFillColor(0, 0, 0); doc.rect(0, 0, W, 34, 'F');
      let x = M;
      for (const c of centersUsed) { const im = await imgData(LOGO[c]); const h = 22, w = (im.w / im.h) * h; doc.addImage(im.data, 'PNG', x, 6, w, h); x += w + 6; }
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Registro de horas', W - M, 15, { align: 'right' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text(`${MONTHS_L[m]} ${y}`, W - M, 23, { align: 'right' });
      doc.setTextColor(0, 0, 0);
    };
    await header();
    const total = rows.reduce((n, r) => n + r.minutes, 0);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(p.name, M, 46);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    doc.text(`Centros: ${centersUsed.map((c) => S.centers.find((x) => x.id === c).name).join(' · ')}`, M, 52);
    doc.text(`Clases: ${rows.length}    Total: ${hfmt(total)}`, M, 58);
    const cols = [M, M + 38, M + 70, M + 120, W - M];
    const head = (yy) => { doc.setFillColor(235, 235, 235); doc.rect(M, yy - 5, W - 2 * M, 8, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
      ['Fecha', 'Horario', 'Clase', 'Centro', 'Horas'].forEach((t, i) => doc.text(t, i === 4 ? cols[4] - 2 : cols[i] + 2, yy, i === 4 ? { align: 'right' } : undefined)); doc.setFont('helvetica', 'normal'); };
    let yy = 70; head(yy); yy += 8;
    rows.forEach((r, idx) => {
      if (yy > 280) { doc.addPage(); yy = 20; head(yy); yy += 8; }
      if (idx % 2) { doc.setFillColor(248, 248, 248); doc.rect(M, yy - 5, W - 2 * M, 7, 'F'); }
      const t = allTypes[r.class_type_id];
      doc.text(`${DAYS_S[weekday(r.date)]} ${parse(r.date).getDate()}/${pad(m + 1)}/${y}`, cols[0] + 2, yy);
      doc.text(`${r.start_time} - ${r.end_time}`, cols[1] + 2, yy);
      doc.text(t ? t.name : '', cols[2] + 2, yy);
      doc.text(S.centers.find((c) => c.id === r.center_id).name, cols[3] + 2, yy);
      doc.text(hfmt(r.minutes), cols[4] - 2, yy, { align: 'right' });
      yy += 7;
    });
    if (yy > 270) { doc.addPage(); yy = 20; }
    doc.setDrawColor(0); doc.line(M, yy - 3, W - M, yy - 3);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('TOTAL', cols[0] + 2, yy + 4); doc.text(hfmt(total), cols[4] - 2, yy + 4, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120);
    doc.text(`Generado el ${fmtWhen(new Date().toISOString())} · App WA Entrenadores`, M, 290);
    const fname = `horas_${p.name.normalize('NFD').replace(/[^\w]/g, '')}_${y}-${pad(m + 1)}.pdf`;
    doc.save(fname); toast('PDF descargado');
  }

  // =====================================================================
  //  FASE 3 · CLUB DE COMPETICIÓN
  // =====================================================================
  const CATS = { M: ['60', '65', '70', '75', '85', '95', '110', '+110'], F: ['49', '53', '57', '61', '69', '77', '86', '+86'] };
  const catLabel = (c) => (c ? (c[0] === '+' ? c : '-' + c) + ' kg' : 'Sin categoría');
  const sexLabel = (x) => (x === 'M' ? 'Masculino' : x === 'F' ? 'Femenino' : '');
  const catFor = (sex, bw) => { const l = CATS[sex]; if (!l || !bw) return ''; return l.find((c) => c[0] !== '+' && bw <= +c) || l[l.length - 1]; };
  const kg = (n) => (n == null || n === '' ? '—' : String(Math.round(n * 10) / 10).replace('.', ',') + ' kg');
  const num = (v) => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) && x > 0 ? Math.round(x * 10) / 10 : null; };
  const total = (st) => (st && st.snatch_rm && st.cj_rm ? +st.snatch_rm + +st.cj_rm : null);
  const FIELD = { bodyweight: 'Peso corporal', snatch_rm: 'RM arrancada', cj_rm: 'RM dos tiempos' };
  const athletes = () => S.profiles.filter((p) => isClubAthlete(p) && p.active).sort((a, b) => a.name.localeCompare(b.name));
  const fmtDateY = (s) => fmtLong(s) + ' ' + s.slice(0, 4);

  async function loadWla() {
    if (S.wla) return S.wla;
    const [types, template] = await Promise.all([API.classTypes('wla'), API.template('wla')]);
    return (S.wla = { types, template });
  }
  // Clase del día del club = la clase de halterofilia de ese día en Weightlifting Academy
  function clubClass(date, assigns) {
    const sp = specialOf(date, 'wla');
    if (sp && sp.kind === 'closed') return { closed: sp.reason };
    const slots = daySlots(date, assigns, 'wla', S.wla.template);
    const tt = (id) => S.wla.types.find((t) => t.id === id);
    const count = {};
    slots.forEach((x) => { const t = tt(x.class_type_id); if (t && t.name.toUpperCase() !== 'OPEN') count[t.id] = (count[t.id] || 0) + 1; });
    const ids = Object.keys(count).sort((a, b) => (tt(a).name.toUpperCase() === 'HALTEROFILIA') - (tt(b).name.toUpperCase() === 'HALTEROFILIA') || count[b] - count[a]);
    const type = ids.length ? tt(ids[0]) : null;
    return { type, times: type ? slots.filter((x) => x.class_type_id === type.id).map((x) => x.start_time) : [] };
  }
  const clubDates = (mon) => [0, 1, 2, 3, 4].map((i) => addDays(mon, i));

  async function viewClub() {
    // Solo de lunes a viernes: si caemos en fin de semana, saltamos según la dirección
    if (weekday(S.date) > 5) S.date = S.lastClub && S.date < S.lastClub ? addDays(monday(S.date), 4) : addDays(monday(S.date), 7);
    S.lastClub = S.date;
    await loadWla();
    const range = S.view.clubRange || 'day';
    const mon = monday(S.date), dates = clubDates(mon), fri = dates[4];
    const [assigns, works, cdays] = await Promise.all([loadRange(mon, fri, 'wla'), API.workouts('wla', mon, fri), API.clubDays(mon, fri)]);
    const wOf = (d, t) => t && works.find((w) => w.date === d && w.class_type_id === t.id);
    const cOf = (d) => cdays.find((x) => x.date === d);
    const pill = (t) => (t ? `<span class="pill" style="background:${esc(t.color)};color:#fff">${esc(t.name)}</span>` : '<span class="pill" style="background:#333">Clase sin definir</span>');
    let body;
    if (range === 'day') {
      body = `<div class="daychips">${dates.map((d) => `<button data-day="${d}" class="${d === S.date ? 'on' : ''} ${d === today() ? 'today' : ''}"><small>${DAYS_S[weekday(d)]}</small>${parse(d).getDate()}</button>`).join('')}</div><div id="clubday"></div>`;
    } else {
      body = `<div class="list">${dates.map((d) => {
        const cc = clubClass(d, assigns), w = wOf(d, cc.type), c = cOf(d);
        return `<button class="slot" data-open="${d}"><div class="grow"><b class="${d === today() ? 'today' : ''}">${fmtLong(d)}</b>
          <div class="row" style="margin-top:6px;flex-wrap:wrap">${cc.closed ? `<span class="badge">🔒 Cerrado</span>` : pill(cc.type)}
          ${!cc.closed ? `<span class="muted small">${w && w.published ? '✓ Entreno' : 'Entreno pendiente'}${c && (c.published || isAdmin()) && (c.extra || c.notes) ? ' · ' + (c.published ? '✓ Extra' : 'Extra en borrador') : ''}</span>` : ''}</div></div><span class="muted">›</span></button>`;
      }).join('')}</div>`;
    }
    const main = shell('entreno', `
      <div class="toolbar"><div class="seg" id="rng"><button data-r="day" class="${range === 'day' ? 'on' : ''}">Día</button><button data-r="week" class="${range === 'week' ? 'on' : ''}">Semana</button></div></div>
      <div class="toolbar">${weekNav(range).replace(fmtShort(addDays(mon, 5)), fmtShort(fri))}</div>${body}`);
    on(main, '#rng button', 'click', (el) => { S.view.clubRange = el.dataset.r; saveView(); viewClub(); });
    bindWeekNav(main, range, viewClub);
    on(main, '[data-open]', 'click', (el) => { S.date = el.dataset.open; S.view.clubRange = 'day'; saveView(); viewClub(); });
    if (range === 'day') renderClubDay(main.querySelector('#clubday'), S.date, clubClass(S.date, assigns), wOf(S.date, clubClass(S.date, assigns).type), cOf(S.date));
  }

  function renderClubDay(box, date, cc, w, cd) {
    const t = cc.type;
    const pub = w && w.published;
    const hasExtra = cd && (cd.extra || cd.notes);
    box.innerHTML = `<h2 style="margin:4px 0 10px">${fmtLong(date)}</h2>
      ${cc.closed ? `<div class="closed-banner"><b>🔒 Cerrado</b><span>${esc(cc.closed)}</span></div>` : `
      <div class="card">
        <div class="row" style="flex-wrap:wrap">${t ? `<span class="pill" style="background:${esc(t.color)};color:#fff">${esc(t.name)}</span>` : '<span class="pill" style="background:#333">Clase sin definir</span>'}
          <span class="muted small grow">Clase del día de Weightlifting Academy</span></div>
        ${cc.times.length ? `<div class="muted small" style="margin-top:8px">🕒 Horarios: ${cc.times.join(' · ')}</div>` : ''}
        ${pub || (isAdmin() && w && w.content) ? `${!pub ? '<p class="badge warn" style="display:inline-block;margin:10px 0 0">Borrador · solo lo ven los admins</p>' : ''}<div class="workout-text" style="margin-top:10px">${esc(w.content)}</div>
          ${pub ? '<button class="btn white block sm" style="margin-top:10px" id="copyw">⧉ Copiar entreno</button>' : ''}`
          : `<p class="muted" style="margin:10px 0 0">El entreno de la clase aún no está publicado.${isAdmin() ? ' Se escribe en Weightlifting Academy › Clases.' : ''}</p>`}
      </div>
      <div class="section-title row"><span class="grow">💪 Extra competición</span>${isAdmin() ? '<button class="icon-btn" id="editx" title="Editar">✏️</button>' : ''}</div>
      <div id="extra">${hasExtra && (cd.published || isAdmin()) ? `${!cd.published ? '<p class="badge warn" style="display:inline-block;margin:0 0 8px">Borrador · solo lo ven los admins</p>' : ''}
          ${cd.extra ? `<div class="workout-text extra">${esc(cd.extra)}</div>` : ''}
          ${cd.notes ? `<div class="card notes" style="margin-top:8px"><b class="small">🗒️ Explicaciones</b><div style="white-space:pre-wrap;margin-top:4px">${esc(cd.notes)}</div></div>` : ''}
          ${isAdmin() && cd.published ? '<button class="btn ghost block sm" style="margin-top:8px" id="unpubx">Despublicar extra</button>' : ''}`
        : `<div class="card muted">${isAdmin() ? 'Sin extra para este día. Pulsa ✏️ para escribirlo.' : 'Hoy no hay extra publicado.'}</div>`}</div>
      <div class="section-title">Comentarios</div><div id="ccom"><p class="muted small">Cargando…</p></div>`}`;
    const $ = (id) => box.querySelector('#' + id);
    if ($('copyw')) $('copyw').onclick = () => copyText(w.content);
    if ($('editx')) $('editx').onclick = () => clubExtraSheet(date, cd);
    if ($('unpubx')) $('unpubx').onclick = async () => { try { await API.saveClubDay(Object.assign({}, cd, { published: false, updated_by: S.me.id })); toast('Extra despublicado'); viewClub(); } catch (e) { fail(e); } };
    if ($('ccom')) renderClubComments($('ccom'), date);
  }

  function clubExtraSheet(date, cd) {
    sheet(`<h2>Extra competición</h2><p class="muted small">${fmtLong(date)} · solo lo ven los atletas del club cuando lo publicas.</p>
      <label class="field" style="margin-top:12px"><span>Extra (fuerza, cargas…)</span><textarea id="ex" style="min-height:180px" placeholder="p. ej. Sentadilla trasera 5x3 al 80%">${esc(cd ? cd.extra : '')}</textarea></label>
      <label class="field"><span>Explicaciones / notas para los atletas</span><textarea id="no" style="min-height:110px" placeholder="Comentarios sobre las cargas, técnica…">${esc(cd ? cd.notes : '')}</textarea></label>
      <div class="actions"><button class="btn" id="draft">Guardar borrador</button><button class="btn primary" id="pub">Publicar</button></div>`, (s) => {
      const save = async (pub) => {
        const extra = s.querySelector('#ex').value, notes = s.querySelector('#no').value;
        if (pub && !extra.trim() && !notes.trim()) return toast('Está vacío', true);
        try { await API.saveClubDay({ date, extra, notes, published: pub, updated_by: S.me.id }); toast(pub ? 'Extra publicado' : 'Guardado como borrador'); closeSheet(); viewClub(); } catch (e) { fail(e); }
      };
      s.querySelector('#draft').onclick = () => save(false);
      s.querySelector('#pub').onclick = () => save(true);
      setTimeout(() => s.querySelector('#ex').focus(), 50);
    });
  }

  async function renderClubComments(box, date) {
    let list;
    try { list = await API.clubComments(date); } catch (e) { box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
    let vis = 'public';
    box.innerHTML = `<div class="list">${list.map((c) => { const a = profById(c.author_id); const mine = c.author_id === S.me.id; return `
        <div class="comment ${c.visibility === 'private' ? 'private' : ''}" data-cid="${c.id}">${avatar(a)}<div class="grow"><div class="row" style="flex-wrap:wrap"><b>${esc(a ? a.name : '¿?')}</b>${c.visibility === 'private' ? '<span class="badge warn">🔒 Solo entrenadores</span>' : ''}<span class="muted small">${fmtWhen(c.created_at)}${c.updated_at ? ' · editado' : ''}</span></div>
          <div class="cbody">${esc(c.body)}</div>
          ${mine ? `<div class="row" style="margin-top:4px"><button class="linkbtn" data-ced="${c.id}">Editar</button><button class="linkbtn danger" data-cdel="${c.id}">Borrar</button></div>` : ''}</div></div>`; }).join('') || '<p class="muted small">Aún no hay comentarios.</p>'}</div>
      <form id="cform" style="margin-top:10px">
        <div class="field" style="margin-bottom:8px"><span class="muted small">¿Quién lo puede ver?</span>
          <div class="seg vis" id="vis" style="margin-top:6px"><button type="button" data-v="public" class="on">👥 Público</button><button type="button" data-v="private">🔒 Solo entrenadores</button></div>
          <div class="muted small" id="vishint" style="margin-top:4px">Lo ve todo el equipo.</div></div>
        <div class="row" style="align-items:flex-end"><textarea id="ctext" class="grow" rows="2" placeholder="¿Cómo te ha ido? Cargas, sensaciones…" style="min-height:46px"></textarea><button class="btn primary">Enviar</button></div></form>`;
    on(box, '#vis [data-v]', 'click', (el) => { vis = el.dataset.v; box.querySelectorAll('#vis button').forEach((b) => b.classList.toggle('on', b === el)); box.querySelector('#vishint').textContent = vis === 'private' ? 'Solo lo ven los entrenadores del club, no el resto del equipo.' : 'Lo ve todo el equipo.'; });
    box.querySelector('#cform').onsubmit = async (e) => {
      e.preventDefault(); const t = box.querySelector('#ctext').value.trim(); if (!t) return;
      try { await API.addClubComment(date, S.me.id, t, vis); toast(vis === 'private' ? 'Enviado solo a los entrenadores' : 'Comentario publicado'); renderClubComments(box, date); } catch (err) { fail(err); }
    };
    on(box, '[data-cdel]', 'click', async (el) => { try { await API.deleteClubComment(el.dataset.cdel); renderClubComments(box, date); } catch (e) { fail(e); } });
    on(box, '[data-ced]', 'click', (el) => {
      const c = list.find((x) => x.id === el.dataset.ced); const wrap = box.querySelector(`[data-cid="${c.id}"] .cbody`);
      wrap.innerHTML = `<textarea style="min-height:60px">${esc(c.body)}</textarea><div class="row" style="margin-top:6px"><button class="btn sm" data-x>Cancelar</button><button class="btn sm primary" data-ok>Guardar</button></div>`;
      wrap.querySelector('[data-x]').onclick = () => renderClubComments(box, date);
      wrap.querySelector('[data-ok]').onclick = async () => { const t = wrap.querySelector('textarea').value.trim(); if (!t) return; try { await API.updateClubComment(c.id, t); renderClubComments(box, date); } catch (e) { fail(e); } };
    });
  }

  // ---------------------------------------------------------------- COMPETICIONES
  const resSummary = (att) => {
    const best = (l) => Math.max(0, ...(l || []).filter((x) => x && x.ok && x.kg).map((x) => +x.kg));
    const sn = best(att && att.sn), cj = best(att && att.cj);
    return { sn, cj, total: sn && cj ? sn + cj : 0 };
  };
  const attemptsHtml = (att) => {
    const row = (l) => [0, 1, 2].map((i) => { const x = (l || [])[i]; return x && x.kg ? `<span class="att ${x.ok ? 'ok' : x.ok === false ? 'ko' : ''}">${String(x.kg).replace('.', ',')}</span>` : '<span class="att">—</span>'; }).join('');
    const r = resSummary(att);
    return `<div class="atts"><div><span class="muted small">Arrancada</span>${row(att && att.sn)}<b>${r.sn ? kg(r.sn) : '—'}</b></div>
      <div><span class="muted small">Dos tiempos</span>${row(att && att.cj)}<b>${r.cj ? kg(r.cj) : '—'}</b></div>
      <div class="tot"><span>Total</span><b>${r.total ? kg(r.total) : '—'}</b></div></div>`;
  };
  const compDateBox = (c, d0) => { const d = parse(d0 || c.date); return `<div class="datebox"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small></div>`; };
  const gDate = (c, g) => (g && g.date) || c.date;
  const lastDate = (c) => c.groups.reduce((m, g) => (gDate(c, g) > m ? gDate(c, g) : m), c.date);
  const groupOfP = (c, pid) => c.groups.find((g) => g.id === c.groupOf[pid]) || null;
  const myDate = (c, pid) => gDate(c, groupOfP(c, pid));
  const groupInfo = (c, g, withDay) => g ? [esc(g.name), withDay || (g.date && g.date !== c.date) ? fmtLong(gDate(c, g)) : '', g.weigh_in ? '⚖️ Pesaje ' + g.weigh_in : '', g.start_time ? '🏁 Inicio ' + g.start_time : ''].filter(Boolean).join(' · ') : 'Sin tanda';
  const seasonsOf = (list) => { const y = +today().slice(0, 4); return [...new Set(list.map((c) => c.season).concat([y]))].sort((a, b) => b - a); };
  async function reopenComp(id) { const all = await API.competitions(); const c = all.find((x) => x.id === id); if (c) compSheet(c); }

  async function viewComps() {
    const f = S.view.compF || 'next', sf = S.view.compS || 'all';
    const all = await API.competitions();
    const td = today();
    const list = all.filter((c) => (f === 'all' || (f === 'next' ? lastDate(c) >= td : lastDate(c) < td)) && (sf === 'all' || c.season === +sf));
    if (f !== 'next') list.reverse();
    const main = shell('competiciones', `
      ${isAdmin() ? '<button class="btn primary block" id="new">＋ Nueva competición</button>' : ''}
      <div class="toolbar" style="margin-top:12px"><div class="seg" id="cf">${[['next', 'Próximas'], ['past', 'Pasadas'], ['all', 'Todas']].map(([k, l]) => `<button data-f="${k}" class="${k === f ? 'on' : ''}">${l}</button>`).join('')}</div>
        <select id="season" class="sel-sm"><option value="all">Todas las temporadas</option>${seasonsOf(all).map((y) => `<option value="${y}" ${String(y) === String(sf) ? 'selected' : ''}>Temporada ${y}</option>`).join('')}</select></div>
      <div class="list">${list.map((c) => { const mine = c.athletes.includes(S.me.id); const g = groupOfP(c, S.me.id); return `
        <button class="slot comp ${lastDate(c) < td ? 'past' : ''}" data-c="${c.id}">${compDateBox(c)}<div class="grow"><b>${esc(c.name)}</b>
          <div class="muted small">Temporada ${c.season}${c.kind ? ' · ' + esc(c.kind) : ''}${c.location ? ' · ' + esc(c.location) : ''}</div>
          <div class="muted small">${c.groups.length} ${c.groups.length === 1 ? 'tanda' : 'tandas'} · ${c.athletes.length} ${c.athletes.length === 1 ? 'participante' : 'participantes'}</div>
          ${mine ? `<span class="badge accent" style="margin-top:6px;display:inline-block">Participas${g ? ' · ' + esc(g.name) : ''}</span>` : ''}</div><span class="muted">›</span></button>`; }).join('') || `<div class="empty-state">${f === 'next' ? 'No hay competiciones próximas.' : 'No hay competiciones.'}</div>`}</div>`);
    if (main.querySelector('#new')) main.querySelector('#new').onclick = () => compEditSheet(null);
    on(main, '[data-f]', 'click', (el) => { S.view.compF = el.dataset.f; saveView(); viewComps(); });
    main.querySelector('#season').onchange = (e) => { S.view.compS = e.target.value; saveView(); viewComps(); };
    on(main, '[data-c]', 'click', (el) => compSheet(all.find((c) => c.id === el.dataset.c)));
  }

  async function compSheet(c) {
    const td = today();
    let res = [];
    try { res = await API.results(isAdmin() ? null : S.me.id); } catch (e) { /* sin resultados */ }
    const mine = c.athletes.includes(S.me.id);
    const rOf = (pid) => res.find((r) => r.competition_id === c.id && r.profile_id === pid);
    const people = (ids) => ids.map(profById).filter(Boolean).map((p) => `<div class="ath-line"><div class="row">${avatar(p, 'sm')}<div class="grow"><b>${esc(p.name)}</b><div class="muted small">${sexLabel(p.sex)}${p.category ? ' · ' + catLabel(p.category) : ''}</div></div></div>
        ${(isAdmin() || p.id === S.me.id) && rOf(p.id) ? attemptsHtml(rOf(p.id).attempts) : ''}</div>`).join('') || '<p class="muted small" style="margin:6px 0 0">Sin participantes todavía.</p>';
    const loose = c.athletes.filter((pid) => !c.groupOf[pid]);
    sheet(`<div class="row">${compDateBox(c)}<div class="grow"><h2>${esc(c.name)}</h2><div class="muted small">Temporada ${c.season} · ${fmtDateY(c.date)}</div></div></div>
      <div class="card" style="margin-top:12px">${c.kind ? `<div><span class="muted small">Tipo</span><div>${esc(c.kind)}</div></div>` : ''}
        ${c.location ? `<div style="margin-top:8px"><span class="muted small">Lugar</span><div>📍 ${esc(c.location)}</div></div>` : ''}
        ${c.notes ? `<div style="margin-top:8px"><span class="muted small">Información</span><div style="white-space:pre-wrap">${esc(c.notes)}</div></div>` : ''}
        ${!c.kind && !c.location && !c.notes ? '<span class="muted">Sin más información.</span>' : ''}
        ${isAdmin() ? '<button class="btn sm ghost block" style="margin-top:10px" id="edit">✏️ Editar información</button>' : ''}</div>
      <div class="section-title">Tandas (${c.groups.length})</div>
      <div class="list">${c.groups.map((g) => `<div class="card tanda ${c.groupOf[S.me.id] === g.id ? 'mine' : ''}">
          <div class="row"><div class="grow"><b>${esc(g.name)}</b><div class="muted small">${[fmtLong(gDate(c, g)), g.weigh_in ? '⚖️ Pesaje ' + g.weigh_in : '', g.start_time ? '🏁 Inicio ' + g.start_time : ''].filter(Boolean).join(' · ')}</div></div>
          ${isAdmin() ? `<button class="icon-btn" data-g="${g.id}" title="Editar tanda">✏️</button>` : ''}</div>
          ${people(g.athletes)}</div>`).join('') || `<div class="card muted">${isAdmin() ? 'Añade la primera tanda con sus participantes.' : 'Todavía no hay tandas.'}</div>`}
        ${loose.length ? `<div class="card tanda"><b>Sin tanda</b>${people(loose)}</div>` : ''}</div>
      ${isAdmin() ? '<button class="btn primary block" style="margin-top:12px" id="addg">＋ Añadir tanda</button>' : ''}
      ${mine && myDate(c, S.me.id) <= td ? `<button class="btn primary block" style="margin-top:14px" id="myres">${rOf(S.me.id) ? '✏️ Editar mis resultados' : '📝 Poner mis resultados'}</button>` : ''}
      ${mine && myDate(c, S.me.id) > td ? '<p class="muted small" style="margin-top:12px">El día de tu tanda podrás poner aquí (o en tu perfil) tus resultados.</p>' : ''}
      ${isAdmin() ? '<button class="btn danger block" style="margin-top:18px" id="del">Borrar competición</button>' : ''}`, (s) => {
      const $ = (id) => s.querySelector('#' + id);
      if ($('myres')) $('myres').onclick = () => resultSheet(c, rOf(S.me.id), () => reopenComp(c.id));
      if ($('edit')) $('edit').onclick = () => compEditSheet(c);
      if ($('addg')) $('addg').onclick = () => groupEditSheet(c, null);
      on(s, '[data-g]', 'click', (el) => groupEditSheet(c, c.groups.find((g) => g.id === el.dataset.g)));
      if ($('del')) $('del').onclick = async () => {
        if (!(await confirmSheet('Borrar competición', `Se borra "${c.name}" con sus tandas y los resultados que hayan puesto los atletas.`, 'Borrar', true))) return compSheet(c);
        try { await API.deleteCompetition(c.id); toast('Competición borrada'); closeSheet(); route(); } catch (e) { fail(e); }
      };
    });
  }

  function compEditSheet(c) {
    const v = c || { date: today(), season: +today().slice(0, 4), name: '', kind: '', location: '', notes: '' };
    const y0 = +today().slice(0, 4); const years = []; for (let y = y0 - 2; y <= y0 + 2; y++) years.push(y);
    if (!years.includes(v.season)) years.push(v.season);
    sheet(`<h2>${c ? 'Editar competición' : 'Nueva competición'}</h2><p class="muted small">Después de guardarla añades las tandas con sus participantes.</p><form id="f" style="margin-top:12px">
      <label class="field"><span>Nombre</span><input type="text" id="name" value="${esc(v.name)}" required placeholder="p. ej. Campeonato de España"></label>
      <label class="field"><span>Temporada</span><select id="season">${years.sort().map((y) => `<option value="${y}" ${y === v.season ? 'selected' : ''}>Temporada ${y}</option>`).join('')}</select></label>
      <label class="field"><span>Fecha (primer día)</span><input type="date" id="date" value="${esc(v.date)}" required></label>
      <label class="field"><span>Tipo</span><input type="text" id="kind" list="kinds" value="${esc(v.kind || '')}" placeholder="Autonómico, Nacional, Liga…"><datalist id="kinds"><option>Autonómico</option><option>Nacional</option><option>Internacional</option><option>Liga</option><option>Copa</option><option>Máster</option><option>Sub-15 / Sub-17</option><option>Sub-20 / Sub-23</option></datalist></label>
      <label class="field"><span>Lugar</span><input type="text" id="loc" value="${esc(v.location || '')}" placeholder="Ciudad, pabellón…"></label>
      <label class="field"><span>Información (opcional)</span><textarea id="notes" style="min-height:80px" placeholder="Qué llevar, cómo llegar…">${esc(v.notes || '')}</textarea></label>
      <button class="btn primary block">${c ? 'Guardar' : 'Crear y añadir tandas'}</button></form>`, (s) => {
      const $ = (id) => s.querySelector('#' + id).value.trim();
      s.querySelector('#date').onchange = (e) => { if (!c && e.target.value) s.querySelector('#season').value = e.target.value.slice(0, 4); };
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const data = { id: c && c.id, date: $('date'), season: +$('season'), name: $('name'), kind: $('kind'), location: $('loc'), notes: $('notes'), created_by: S.me.id };
        if (!data.name || !data.date) return toast('Pon nombre y fecha', true);
        try { const id = await API.saveCompetition(data); toast('Competición guardada'); route(); reopenComp(id); } catch (err) { fail(err); }
      };
    });
  }

  function groupEditSheet(c, g) {
    const v = g || { name: '', date: null, weigh_in: '', start_time: '', athletes: [] };
    const aths = athletes();
    const otherGroup = (pid) => { const gid = c.groupOf[pid]; return gid && (!g || gid !== g.id) ? c.groups.find((x) => x.id === gid) : null; };
    sheet(`<h2>${g ? 'Editar tanda' : 'Nueva tanda'}</h2><p class="muted small">${esc(c.name)}</p><form id="f" style="margin-top:12px">
      <label class="field"><span>Nombre de la tanda</span><input type="text" id="name" value="${esc(v.name)}" required placeholder="p. ej. Tanda 2 chicas"></label>
      <label class="field"><span>Día</span><input type="date" id="date" value="${esc(v.date || c.date)}"></label>
      <div class="grid2"><label class="field"><span>Hora de pesaje</span><input type="time" id="wi" value="${esc(v.weigh_in || '')}"></label>
        <label class="field"><span>Hora de inicio</span><input type="time" id="st" value="${esc(v.start_time || '')}"></label></div>
      <div class="field"><span class="muted small">Participantes de esta tanda</span>
        <div class="list checks" id="aths" style="margin-top:6px">${aths.map((p) => { const og = otherGroup(p.id); return `<label class="ath-opt ${og ? 'off' : ''}"><input type="checkbox" value="${p.id}" ${v.athletes.includes(p.id) ? 'checked' : ''} ${og ? 'disabled' : ''}>${avatar(p, 'xs')}<span class="grow">${esc(p.name)}${og ? `<br><small class="muted">Ya está en ${esc(og.name)}</small>` : ''}</span><span class="muted small">${p.sex || ''} ${p.category ? catLabel(p.category) : ''}</span></label>`; }).join('') || '<p class="muted small">Todavía no hay atletas.</p>'}</div></div>
      <button class="btn primary block" style="margin-top:12px">Guardar tanda</button>
      ${g ? '<button type="button" class="btn danger block" style="margin-top:8px" id="delg">Borrar tanda</button>' : ''}</form>`, (s) => {
      const $ = (id) => s.querySelector('#' + id);
      $('f').onsubmit = async (e) => {
        e.preventDefault();
        const data = { id: g && g.id, competition_id: c.id, name: $('name').value.trim(), date: $('date').value && $('date').value !== c.date ? $('date').value : null, weigh_in: $('wi').value, start_time: $('st').value };
        if (!data.name) return toast('Pon el nombre de la tanda', true);
        try { await API.saveGroup(data, [...s.querySelectorAll('#aths input:checked')].map((i) => i.value)); toast('Tanda guardada'); reopenComp(c.id); refreshBehindComps(); } catch (err) { fail(err); }
      };
      if ($('delg')) $('delg').onclick = async () => {
        if (!(await confirmSheet('Borrar tanda', `Se borra "${g.name}" y sus participantes quedan fuera de la competición.`, 'Borrar', true))) return groupEditSheet(c, g);
        try { await API.deleteGroup(g.id); toast('Tanda borrada'); reopenComp(c.id); refreshBehindComps(); } catch (err) { fail(err); }
      };
    });
  }
  const refreshBehindComps = () => { if ((location.hash || '').startsWith('#/competiciones')) viewComps().catch(() => {}); };

  function resultSheet(c, r, after, pid) {
    const who = pid || S.me.id;
    const att = JSON.parse(JSON.stringify((r && r.attempts) || {}));
    ['sn', 'cj'].forEach((k) => { att[k] = [0, 1, 2].map((i) => (att[k] || [])[i] || { kg: null, ok: null }); });
    const block = (k, title) => `<div class="section-title">${title}</div>${att[k].map((x, i) => `
      <div class="row att-row" data-k="${k}" data-i="${i}"><span class="muted" style="width:62px">${i + 1}º intento</span>
        <input type="text" inputmode="decimal" class="grow" placeholder="kg" value="${x.kg != null ? String(x.kg).replace('.', ',') : ''}">
        <div class="seg"><button type="button" data-ok="1" class="${x.ok === true ? 'on okb' : ''}">✓ Válido</button><button type="button" data-ok="0" class="${x.ok === false ? 'on kob' : ''}">✗ Nulo</button></div></div>`).join('')}`;
    const g = groupOfP(c, who);
    sheet(`<h2>${who === S.me.id ? 'Mis resultados' : 'Resultados de ' + esc((profById(who) || {}).name || '')}</h2><p class="muted small"><b>${esc(c.name)}</b> · ${fmtDateY(myDate(c, who))}${c.location ? ' · ' + esc(c.location) : ''}<br>${groupInfo(c, g)}<br>Solo los ves tú y los admins.</p>
      ${block('sn', 'Arrancada')}${block('cj', 'Dos tiempos')}
      <div class="card row" style="margin-top:14px"><div class="grow"><b>Total</b><div class="muted small" id="best"></div></div><b id="tot" style="font-size:22px">—</b></div>
      <button class="btn primary block" style="margin-top:12px" id="save">Guardar resultados</button>`, (s) => {
      const read = () => { s.querySelectorAll('.att-row').forEach((row) => { att[row.dataset.k][+row.dataset.i].kg = num(row.querySelector('input').value); }); };
      const upd = () => { read(); const x = resSummary(att); s.querySelector('#tot').textContent = x.total ? kg(x.total) : '—'; s.querySelector('#best').textContent = `Mejor arrancada ${x.sn ? kg(x.sn) : '—'} · mejor dos tiempos ${x.cj ? kg(x.cj) : '—'}`; };
      on(s, '.att-row input', 'input', upd);
      on(s, '.att-row [data-ok]', 'click', (el) => {
        const row = el.closest('.att-row'); const a = att[row.dataset.k][+row.dataset.i]; const v = el.dataset.ok === '1';
        a.ok = a.ok === v ? null : v;
        row.querySelectorAll('[data-ok]').forEach((b) => { const bv = b.dataset.ok === '1'; b.className = a.ok === bv ? 'on ' + (bv ? 'okb' : 'kob') : ''; });
        upd();
      });
      upd();
      s.querySelector('#save').onclick = async () => {
        read();
        try { await API.saveResult(c.id, who, att); toast('Resultados guardados'); closeSheet(); if (after) after(); else route(); } catch (e) { fail(e); }
      };
    });
  }

  // ---------------------------------------------------------------- EQUIPO (club)
  let teamF = { sex: 'all', cat: 'all' }; // filtros de Equipo (no se guardan)
  async function viewTeam() {
    let coachInfo = [];
    [S.profiles, coachInfo] = await Promise.all([API.profiles(), API.coachProfiles().catch(() => [])]);
    const list = athletes();
    const coaches = S.profiles.filter((p) => p.active && p.role === 'admin').sort((a, b) => a.name.localeCompare(b.name));
    const ci = (id) => coachInfo.find((x) => x.profile_id === id) || {};
    const coachSec = coaches.length ? `<div class="section-title">Entrenadores (${coaches.length})</div><div class="list">${coaches.map((p) => `
      <button class="slot" data-co="${p.id}">${avatar(p)}<div class="grow"><b>${esc(p.name)}</b> <span class="badge accent">Entrenador</span><div class="muted small">${esc(ci(p.id).specialty || 'Club de competición')}</div></div><span class="muted">›</span></button>`).join('')}</div>` : '';
    const stats = isAdmin() ? await API.athleteStats() : [];
    const stOf = (id) => stats.find((x) => x.profile_id === id);
    const catIdx = (p) => { const i = (CATS[p.sex] || []).indexOf(p.category); return i < 0 ? 99 : i; };
    const filtered = list.filter((p) => (teamF.sex === 'all' || p.sex === teamF.sex) && (teamF.cat === 'all' || p.category === teamF.cat))
      .sort((a, b) => catIdx(a) - catIdx(b) || a.name.localeCompare(b.name));
    const anyF = teamF.sex !== 'all' || teamF.cat !== 'all';
    const filters = list.length ? `<div class="seg vis" id="tsex" style="margin-top:4px">${[['all', 'Todos'], ['M', 'Masculino'], ['F', 'Femenino']].map(([k, l]) => `<button data-sx="${k}" class="${teamF.sex === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${teamF.sex !== 'all' ? `<div class="pills" id="tcat" style="margin-top:8px">${[['all', 'Todas']].concat(CATS[teamF.sex].map((c) => [c, catLabel(c)])).map(([k, l]) => `<button class="chip ${teamF.cat === k ? 'on' : ''}" data-ct="${k}">${l}</button>`).join('')}</div>` : '<p class="muted small" style="margin:6px 0 0">Elige Masculino o Femenino para filtrar por categoría.</p>'}` : '';
    const group = (sex, title) => { const l = filtered.filter((p) => (p.sex || '') === sex); return l.length ? `<div class="section-title">${title} (${l.length})</div><div class="list">${l.map((p) => { const st = stOf(p.id); return `
      <button class="slot" data-a="${p.id}">${avatar(p)}<div class="grow"><b>${esc(p.name)}</b><div class="muted small">${sexLabel(p.sex) || 'Sin datos'}${p.category ? ' · ' + catLabel(p.category) : ''}</div>
        ${isAdmin() ? `<div class="small" style="margin-top:2px">${st ? `⚖️ ${kg(st.bodyweight)} · Arr ${kg(st.snatch_rm)} · 2T ${kg(st.cj_rm)}` : '<span class="muted">Sin ficha</span>'}</div>` : ''}</div>
        ${isAdmin() && total(st) ? `<div class="totbox"><small>Total</small><b>${String(total(st)).replace('.', ',')}</b></div>` : ''}<span class="muted">›</span></button>`; }).join('')}</div>` : ''; };
    const main = shell('equipo', `<p class="muted small">Entrenadores y atletas del club de competición${isAdmin() ? '. Los pesos y RMs solo los veis los admins y cada atleta.' : '.'}</p>
      ${anyF ? '' : coachSec}${filters}${group('F', 'Femenino')}${group('M', 'Masculino')}${group('', 'Sin datos todavía')}
      ${!list.length ? '<div class="empty-state">Todavía no hay atletas.</div>' : !filtered.length ? '<div class="empty-state">Ningún atleta con este filtro.</div>' : ''}`);
    on(main, '[data-sx]', 'click', (el) => { teamF = { sex: el.dataset.sx, cat: 'all' }; viewTeam(); });
    on(main, '[data-ct]', 'click', (el) => { teamF.cat = el.dataset.ct; viewTeam(); });
    on(main, '[data-co]', 'click', (el) => { const p = profById(el.dataset.co); if (p.id === S.me.id) location.hash = '#/perfil'; else coachSheet(p, ci(p.id)); });
    on(main, '[data-a]', 'click', (el) => { const p = profById(el.dataset.a); if (isAdmin()) athleteSheet(p); else if (p.id === S.me.id) location.hash = '#/perfil'; else teammateSheet(p); });
  }

  async function athleteSheet(p) {
    let st, log, res, comps;
    try { [[st], log, res, comps] = await Promise.all([API.athleteStats(p.id), API.athleteLog(p.id), API.results(p.id), API.competitions()]); } catch (e) { return fail(e); }
    const mine = comps.filter((c) => c.athletes.includes(p.id));
    const pill = await complimentPill(p);
    sheet(`${athHead(p, '', pill)}
      ${statsCard(st)}
      <div class="row" style="margin-top:10px"><button class="btn grow" id="edit">✏️ Editar ficha</button><button class="btn grow" id="pdf">📄 PDF histórico</button></div>
      <div class="section-title">Competiciones</div>${compResultsHtml(mine, res, p.id)}
      <div class="section-title">Historial</div>${logHtml(log, true)}`, (s) => {
      bindPill(s, p, () => athleteSheet(profById(p.id) || p));
      s.querySelector('#edit').onclick = () => fichaSheet(p, st, false, () => athleteSheet(profById(p.id) || p));
      s.querySelector('#pdf').onclick = () => athletePdf(p);
      bindLog(s, () => athleteSheet(p));
      on(s, '[data-res]', 'click', (el) => resultSheet(mine.find((c) => c.id === el.dataset.res), res.find((r) => r.competition_id === el.dataset.res), () => athleteSheet(p), p.id));
    });
  }

  const athHead = (p, extra, pill) => `<div class="ath-head"><div class="ph">${avatar(p, 'xl')}${pill || ''}</div><h2>${esc(p.name)}</h2><div class="muted">${sexLabel(p.sex) || 'Sin sexo'} · ${catLabel(p.category)}</div>${extra || ''}</div>`;
  const statsCard = (st) => `<div class="stats">
      <div><small>RM arrancada</small><b>${kg(st && st.snatch_rm)}</b></div>
      <div><small>RM dos tiempos</small><b>${kg(st && st.cj_rm)}</b></div>
      <div class="wide"><small>Peso corporal actual</small><b>${kg(st && st.bodyweight)}</b></div>
      <div class="tot"><small>Total olímpico</small><b>${kg(total(st))}</b></div></div>`;

  const logHtml = (log, canDel) => (log.length ? `<div class="list">${log.map((l) => `<div class="hrow logrow"><span class="grow"><b>${FIELD[l.field]}</b>: ${l.old_value != null ? `de ${kg(l.old_value)} a <b>${kg(l.new_value)}</b>` : `<b>${kg(l.new_value)}</b> (primer registro)`}<div class="muted small">${fmtDateY(iso(new Date(l.created_at)))}</div></span>${canDel ? `<button class="icon-btn" data-dellog="${l.id}" title="Borrar">🗑</button>` : ''}</div>`).join('')}</div>` : '<div class="card muted">Sin cambios registrados todavía.</div>');
  const bindLog = (root, after) => on(root, '[data-dellog]', 'click', async (el) => {
    if (!(await confirmSheet('Borrar del historial', 'Se quita esta línea del historial (no cambia tu ficha actual).', 'Borrar', true))) return after();
    try { await API.deleteAthleteLog(el.dataset.dellog); toast('Borrado del historial'); after(); } catch (e) { fail(e); }
  });
  // Competiciones de un atleta agrupadas por temporada, con su tanda y hora
  function compResultsHtml(list, res, pid) {
    const td = today();
    if (!list.length) return '<div class="card muted">No está inscrito en ninguna competición.</div>';
    const seasons = [...new Set(list.map((c) => c.season))].sort((a, b) => b - a);
    return seasons.map((y) => `<div class="season-title">Temporada ${y}</div><div class="list">${list.filter((c) => c.season === y).sort((a, b) => myDate(b, pid).localeCompare(myDate(a, pid))).map((c) => {
      const r = res.find((x) => x.competition_id === c.id && x.profile_id === pid); const d = myDate(c, pid); const can = d <= td; const g = groupOfP(c, pid); return `
      <div class="card"><div class="row">${compDateBox(c, d)}<div class="grow"><b>${esc(c.name)}</b>${!can ? ' <span class="badge accent">Próxima</span>' : ''}
        <div class="muted small">${[c.kind, c.location].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="small" style="margin-top:2px">${groupInfo(c, g)}</div></div></div>
        ${r ? attemptsHtml(r.attempts) : ''}
        ${can ? `<button class="btn sm ${r ? 'ghost' : 'primary'} block" style="margin-top:8px" data-res="${c.id}">${r ? '✏️ Editar resultados' : '📝 Poner resultados'}</button>` : ''}</div>`; }).join('')}</div>`).join('');
  }

  // Ficha: sexo, categoría, peso y RMs (cada cambio queda en el historial)
  function fichaSheet(p, st, onboarding, after) {
    const self = p.id === S.me.id;
    let sex = p.sex || '';
    sheet(`<h2>${onboarding ? '¡Bienvenido/a al club! Completa tu ficha' : self ? 'Mi ficha de atleta' : 'Ficha de ' + esc(p.name)}</h2>
      <p class="muted small">El equipo solo ve tu nombre, sexo y categoría. El peso y los RMs solo los ves tú y los admins.</p>
      <form id="f" style="margin-top:12px">
        <div class="field"><span class="muted small">Sexo</span><div class="seg" id="sex" style="margin-top:6px;display:flex"><button type="button" data-s="F" class="grow ${sex === 'F' ? 'on' : ''}">Femenino</button><button type="button" data-s="M" class="grow ${sex === 'M' ? 'on' : ''}">Masculino</button></div></div>
        <label class="field" style="margin-top:12px"><span>Peso corporal actual (kg)</span><input type="text" inputmode="decimal" id="bw" value="${st && st.bodyweight != null ? String(st.bodyweight).replace('.', ',') : ''}" placeholder="p. ej. 62,5"></label>
        <label class="field"><span>Categoría de peso (IWF)</span><select id="cat"></select><small class="muted" id="hint"></small></label>
        <div class="row"><label class="field grow"><span>RM arrancada (kg)</span><input type="text" inputmode="decimal" id="sn" value="${st && st.snatch_rm != null ? String(st.snatch_rm).replace('.', ',') : ''}"></label>
          <label class="field grow"><span>RM dos tiempos (kg)</span><input type="text" inputmode="decimal" id="cj" value="${st && st.cj_rm != null ? String(st.cj_rm).replace('.', ',') : ''}"></label></div>
        <div class="card row"><b class="grow">Total olímpico</b><b id="tot" style="font-size:22px">—</b></div>
        <button class="btn primary block" style="margin-top:12px">Guardar</button>
        ${onboarding ? '<button type="button" class="btn ghost block" style="margin-top:8px" id="later">Más tarde</button>' : ''}</form>`, (s) => {
      const $ = (id) => s.querySelector('#' + id);
      let cat = p.category || '';
      const fillCats = () => {
        const l = CATS[sex] || [];
        if (cat && !l.includes(cat)) cat = '';
        $('cat').innerHTML = `<option value="">${sex ? 'Elige tu categoría' : 'Primero elige el sexo'}</option>` + l.map((c) => `<option value="${c}" ${c === cat ? 'selected' : ''}>${catLabel(c)}</option>`).join('');
        const sug = catFor(sex, num($('bw').value));
        $('hint').textContent = sug ? `Según tu peso te corresponde ${catLabel(sug)}` : '';
        if (!cat && sug) { cat = sug; $('cat').value = sug; }
      };
      const upd = () => { const t = (num($('sn').value) || 0) + (num($('cj').value) || 0); $('tot').textContent = num($('sn').value) && num($('cj').value) ? kg(t) : '—'; };
      on(s, '#sex [data-s]', 'click', (el) => { sex = el.dataset.s; s.querySelectorAll('#sex button').forEach((b) => b.classList.toggle('on', b === el)); fillCats(); });
      $('cat').onchange = (e) => (cat = e.target.value);
      $('bw').oninput = fillCats; $('sn').oninput = upd; $('cj').oninput = upd;
      fillCats(); upd();
      if ($('later')) $('later').onclick = () => { try { sessionStorage.setItem('wa_onb_later', '1'); } catch (e) {} closeSheet(); };
      $('f').onsubmit = async (e) => {
        e.preventDefault();
        if (!sex) return toast('Elige el sexo', true);
        const nst = { bodyweight: num($('bw').value), snatch_rm: num($('sn').value), cj_rm: num($('cj').value) };
        try {
          if (self) await API.updateMyAthlete({ sex, category: cat }); else await API.updateProfile(p.id, { sex, category: cat || null });
          const changed = !st || ['bodyweight', 'snatch_rm', 'cj_rm'].some((k) => (st[k] == null ? null : +st[k]) !== nst[k]);
          if (changed) await API.saveAthleteStats(p.id, nst);
          Object.assign(p, { sex, category: cat || null }); if (self) Object.assign(S.me, { sex, category: cat || null });
          S.profiles = await API.profiles();
          toast('Ficha guardada'); closeSheet(); if (after) after(); else route();
        } catch (err) { fail(err); }
      };
    });
  }

  async function checkAthleteOnboarding() {
    try { if (sessionStorage.getItem('wa_onb_later')) return; } catch (e) {}
    try {
      const [st] = await API.athleteStats(S.me.id);
      if (!S.me.sex || !st) fichaSheet(S.me, st, true);
    } catch (e) { /* nada */ }
  }

  async function viewAthleteProfile() {
    const [[st], log, res, comps, incs] = await Promise.all([API.athleteStats(S.me.id), API.athleteLog(S.me.id), API.results(S.me.id), API.competitions(), API.incidents(S.center)]);
    const mine = comps.filter((c) => c.athletes.includes(S.me.id));
    const td = today();
    const done = mine.filter((c) => myDate(c, S.me.id) <= td);
    const myIncs = incs.filter((i) => i.created_by === S.me.id);
    const pending = done.filter((c) => !res.some((r) => r.competition_id === c.id));
    const main = shell('perfil', `
      ${athHead(S.me, S.me.email ? `<div class="muted small">${esc(S.me.email)}</div>` : '')}
      <button class="btn block" style="margin-top:10px" id="editme">📷 Cambiar foto o nombre</button>
      ${pending.length ? pending.map((c) => `<button class="card row pending" data-res="${c.id}" style="width:100%;text-align:left;margin-top:12px"><span style="font-size:26px">📝</span><div class="grow"><b>Pon tus resultados</b><div class="muted small">${esc(c.name)} · ${fmtShort(myDate(c, S.me.id))} · ${groupInfo(c, groupOfP(c, S.me.id))}</div></div><span class="muted">›</span></button>`).join('') : ''}
      <div class="section-title">Mi ficha</div>${statsCard(st)}
      <button class="btn primary block" style="margin-top:10px" id="edit">✏️ Actualizar peso / RMs</button>
      <div class="section-title">Mis competiciones</div>
      ${mine.length ? compResultsHtml(mine, res, S.me.id) : '<div class="card muted">Todavía no estás inscrito en ninguna competición.</div>'}
      <div class="section-title">Mi historial</div>${logHtml(log, true)}
      <button class="btn block" style="margin-top:10px" id="mypdf">📄 Descargar mi histórico (PDF)</button>
      <div class="section-title">Mis mensajes</div>
      ${myIncs.length ? `<div class="list">${myIncs.slice(0, 10).map((i) => `<button class="slot" data-myinc="${i.id}"><span class="typebar" style="background:${PRIO[i.priority][1]}"></span><div class="grow"><b>${esc(i.title)}</b><div class="muted small">${i.status === 'open' ? 'Abierta' : 'Cerrada'} · ${fmtWhen(i.created_at)}</div></div><span class="muted">›</span></button>`).join('')}</div>` : '<div class="card muted">No has enviado mensajes.</div>'}
      <div class="section-title">Mi color</div>
      <div class="colors" id="colors">${COLORS.map((c) => `<button data-col="${c}" class="${c.toLowerCase() === (S.me.color || '').toLowerCase() ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>
      <div class="section-title">Cuenta</div>
      <div class="list"><button class="btn block" id="pin">🔑 Cambiar contraseña / PIN</button>
      ${myCenters().length > 1 ? '<button class="btn block" id="center">⇄ Cambiar de centro</button>' : ''}
      <button class="btn danger block" id="out">Cerrar sesión</button>
      ${API.demo ? '<button class="btn ghost block sm" id="resetdemo">Borrar datos de la demo</button>' : ''}</div>`);
    main.querySelector('#edit').onclick = () => fichaSheet(S.me, st, false, viewProfile);
    main.querySelector('#mypdf').onclick = () => athletePdf(S.me);
    bindLog(main, viewProfile);
    on(main, '[data-res]', 'click', (el) => resultSheet(mine.find((c) => c.id === el.dataset.res), res.find((r) => r.competition_id === el.dataset.res), viewProfile));
    on(main, '[data-myinc]', 'click', (el) => incidentSheet(myIncs.find((i) => i.id === el.dataset.myinc)));
    on(main, '[data-col]', 'click', async (el) => {
      try { await API.updateMyProfile({ color: el.dataset.col, photo_url: S.me.photo_url }); S.me.color = el.dataset.col; const p = profById(S.me.id); if (p) p.color = el.dataset.col; toast('Color guardado'); viewProfile(); } catch (e) { fail(e); }
    });
    main.querySelector('#pin').onclick = changePinSheet;
    main.querySelector('#editme').onclick = editMeSheet;
    main.querySelector('#out').onclick = logout;
    if (main.querySelector('#center')) main.querySelector('#center').onclick = () => { sessionStorage.removeItem('wa_center_chosen'); location.hash = ''; renderCenterPicker(); };
    if (main.querySelector('#resetdemo')) main.querySelector('#resetdemo').onclick = () => { API.resetDemo(); location.hash = ''; location.reload(); };
  }




  // ---------------------------------------------------------------- PDF DEL HISTÓRICO DE UN ATLETA
  async function athletePdf(p) {
    toast('Preparando el PDF…');
    let st, log, res, comps;
    try { [[st], log, res, comps] = await Promise.all([API.athleteStats(p.id), API.athleteLog(p.id), API.results(p.id), API.competitions()]); } catch (e) { return fail(e); }
    if (!window.jspdf) { try { await loadScript('vendor/jspdf.umd.min.js'); } catch (e) { return fail(e); } }
    const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 15; let y = 0;
    const kgT = (v) => (v == null || v === '' || !+v ? '—' : String(+v).replace('.', ',') + ' kg');
    const dateT = (d) => { const x = parse(d); return `${pad(x.getDate())}/${pad(x.getMonth() + 1)}/${x.getFullYear()}`; };
    const need = (h) => { if (y + h > 282) { doc.addPage(); y = 18; } };
    const title = (t) => { need(14); y += 4; doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(0, 103, 106); doc.text(t, M, y); doc.setDrawColor(0, 103, 106); doc.line(M, y + 1.5, W - M, y + 1.5); doc.setTextColor(0); y += 8; };
    const line = (label, value) => { need(7); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(110); doc.text(label, M, y); doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.text(String(value), M + 55, y); y += 6; };
    // Cabecera
    doc.setFillColor(0, 0, 0); doc.rect(0, 0, W, 34, 'F');
    try { const im = await imgData(LOGO.club); const h = 22; doc.addImage(im.data, 'PNG', M, 6, (im.w / im.h) * h, h); } catch (e) { /* sin logo */ }
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Histórico del atleta', W - M, 15, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text('Club competición Weightlifting Academy', W - M, 22, { align: 'right' });
    doc.setTextColor(0); y = 48;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text(p.name, M, y); y += 8;
    title('Datos');
    line('Sexo', sexLabel(p.sex) || '—');
    line('Categoría', p.category ? catLabel(p.category) : '—');
    line('Estado', p.active ? 'Activo' : 'Desactivado');
    title('Ficha actual');
    line('Peso corporal', kgT(st && st.bodyweight));
    line('RM arrancada', kgT(st && st.snatch_rm));
    line('RM dos tiempos', kgT(st && st.cj_rm));
    line('Total olímpico', kgT(total(st)));
    // Competiciones
    const mine = comps.filter((c) => c.athletes.includes(p.id)).sort((a, b) => myDate(b, p.id).localeCompare(myDate(a, p.id)));
    title(`Competiciones (${mine.length})`);
    if (!mine.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text('No ha participado en ninguna competición.', M, y); y += 6; }
    let season = null;
    mine.forEach((c) => {
      if (c.season !== season) { season = c.season; need(10); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(110); doc.text(`TEMPORADA ${season}`, M, y); doc.setTextColor(0); y += 6; }
      const r = res.find((x) => x.competition_id === c.id && x.profile_id === p.id); const g = groupOfP(c, p.id);
      need(r ? 30 : 16);
      doc.setFillColor(245, 245, 245); doc.rect(M, y - 4.5, W - 2 * M, r ? 27 : 13, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(c.name, M + 2, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(dateT(myDate(c, p.id)), W - M - 2, y, { align: 'right' });
      y += 5; doc.setTextColor(90);
      doc.text([c.kind, c.location, g ? `Tanda: ${g.name}${g.weigh_in ? ' · pesaje ' + g.weigh_in : ''}${g.start_time ? ' · inicio ' + g.start_time : ''}` : 'Sin tanda'].filter(Boolean).join(' · '), M + 2, y);
      doc.setTextColor(0); y += 5;
      if (r) {
        const a = r.attempts || {}; const sm = resSummary(a);
        const row = (lbl, l, best) => {
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(lbl, M + 2, y);
          [0, 1, 2].forEach((i) => { const x = (l || [])[i]; const t = x && x.kg ? `${String(x.kg).replace('.', ',')} ${x.ok ? 'OK' : x.ok === false ? 'X' : ''}` : '—';
            if (x && x.ok === false) doc.setTextColor(185, 28, 28); else if (x && x.ok) doc.setTextColor(21, 128, 61);
            doc.text(t, M + 40 + i * 28, y); doc.setTextColor(0); });
          doc.setFont('helvetica', 'bold'); doc.text(best ? kgT(best) : '—', W - M - 2, y, { align: 'right' }); y += 5;
        };
        row('Arrancada', a.sn, sm.sn); row('Dos tiempos', a.cj, sm.cj);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Total', M + 2, y); doc.text(sm.total ? kgT(sm.total) : '—', W - M - 2, y, { align: 'right' }); y += 7;
      } else { doc.setFontSize(9); doc.setTextColor(120); doc.text('Sin resultados', M + 2, y); doc.setTextColor(0); y += 6; }
      y += 2;
    });
    // Historial de cambios
    title(`Historial de peso y RMs (${log.length})`);
    if (!log.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text('Sin cambios registrados.', M, y); y += 6; }
    log.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).forEach((l, i) => {
      need(7); if (i % 2) { doc.setFillColor(248, 248, 248); doc.rect(M, y - 4.5, W - 2 * M, 6.5, 'F'); }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(dateT(iso(new Date(l.created_at))), M + 2, y); doc.text(FIELD[l.field] || l.field, M + 30, y);
      doc.text(l.old_value != null ? `${kgT(l.old_value)}  ->  ${kgT(l.new_value)}` : `${kgT(l.new_value)} (primer registro)`, M + 75, y); y += 6.5;
    });
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Generado el ${fmtWhen(new Date().toISOString())} · App WA Entrenadores · ${i}/${n}`, M, 291); }
    doc.save(`historico_${p.name.normalize('NFD').replace(/[^\w]/g, '')}_${today()}.pdf`); toast('PDF descargado');
  }

  // ---------------------------------------------------------------- FICHA DE ENTRENADOR (la ve todo el club)
  const coachHtml = (p, c, pill) => `<div class="ath-head"><div class="ph">${avatar(p, 'xl')}${pill || ''}</div><h2>${esc(p.name)}</h2><span class="badge accent">Entrenador</span>
      ${c.bio ? `<p class="coach-bio">“${esc(c.bio)}”</p>` : ''}</div>
    <div class="list" style="margin-top:12px">
      ${c.specialty ? `<div class="hrow"><span>🎯</span><span class="grow"><span class="muted small">Especialidad</span><br>${esc(c.specialty)}</span></div>` : ''}
      ${c.since_year ? `<div class="hrow"><span>📅</span><span class="grow"><span class="muted small">Entrena en el club desde</span><br>${c.since_year}</span></div>` : ''}
      ${c.phone ? `<a class="hrow" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}"><span>📞</span><span class="grow"><span class="muted small">Teléfono</span><br>${esc(c.phone)}</span><span class="muted">Llamar ›</span></a>` : ''}
    </div>
    ${c.snatch_rm || c.cj_rm ? `<div class="stats" style="margin-top:12px"><div><small>RM arrancada</small><b>${kg(c.snatch_rm)}</b></div><div><small>RM dos tiempos</small><b>${kg(c.cj_rm)}</b></div></div>` : ''}`;
  async function coachSheet(p, c) {
    const pill = await complimentPill(p);
    sheet(coachHtml(p, c || {}, pill), (s) => bindPill(s, p, () => coachSheet(p, c)));
  }
  async function coachEditSheet(c, after) {
    const v = Object.assign({ bio: '', specialty: '', since_year: '', phone: '', snatch_rm: '', cj_rm: '' }, c || {});
    const n = (x) => (x == null ? '' : String(x).replace('.', ','));
    sheet(`<h2>Mi ficha de entrenador</h2><p class="muted small">La ve todo el club en Equipo. Todo es opcional.</p>
      <form id="f" style="margin-top:12px">
        <label class="field"><span>Frase de presentación</span><input type="text" id="bio" maxlength="200" value="${esc(v.bio || '')}" placeholder="p. ej. ¡A por esos PRs!"></label>
        <label class="field"><span>Especialidad</span><input type="text" id="spec" maxlength="80" value="${esc(v.specialty || '')}" placeholder="p. ej. Técnica de arrancada"></label>
        <label class="field"><span>Entrena en el club desde (año)</span><input type="text" inputmode="numeric" id="since" maxlength="4" value="${esc(v.since_year || '')}" placeholder="p. ej. 2019"></label>
        <label class="field"><span>Teléfono de contacto</span><input type="tel" id="phone" maxlength="30" value="${esc(v.phone || '')}" placeholder="p. ej. 600 123 456"></label>
        <div class="grid2"><label class="field"><span>RM arrancada (kg)</span><input type="text" inputmode="decimal" id="sn" value="${n(v.snatch_rm)}"></label>
        <label class="field"><span>RM dos tiempos (kg)</span><input type="text" inputmode="decimal" id="cj" value="${n(v.cj_rm)}"></label></div>
        <button class="btn primary block">Guardar</button></form>`, (s) => {
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const val = (id) => s.querySelector(id).value.trim();
        const dec = (id) => { const x = val(id).replace(',', '.'); return x === '' ? null : Number(x); };
        const yr = val('#since') ? parseInt(val('#since'), 10) : null;
        const sn = dec('#sn'), cj = dec('#cj');
        if (yr != null && !(yr >= 1950 && yr <= new Date().getFullYear())) return toast('Revisa el año', true);
        if ([sn, cj].some((x) => x != null && !(x >= 0 && x <= 400))) return toast('Revisa los kilos', true);
        try {
          await API.saveCoachProfile({ profile_id: S.me.id, bio: val('#bio') || null, specialty: val('#spec') || null, since_year: yr, phone: val('#phone') || null, snatch_rm: sn, cj_rm: cj });
          toast('Ficha guardada'); closeSheet(); after();
        } catch (err) { fail(err); }
      };
    });
  }

  // ---------------------------------------------------------------- ELOGIOS
  // Perfil de un compañero (sin datos privados) para los atletas
  async function teammateSheet(p) {
    const pill = await complimentPill(p);
    sheet(`${athHead(p, '', pill)}<p class="muted small" style="text-align:center;margin-top:10px">Atleta del club de competición.</p>`, (s) => bindPill(s, p, () => teammateSheet(p)));
  }
  const complimentFor = (c, p) => (p && p.sex === 'F' && (c.text_f || '').trim() ? c.text_f : c.text);
  // Devuelve la pastilla "Dile algo bonito" si se puede enviar un elogio a esta persona
  async function complimentPill(p) {
    if (!p || p.id === S.me.id || !(isClubAthlete(p) || p.role === 'admin') || !(isAdmin() || isClubAthlete(S.me))) return '';
    try {
      const [on, list, sent] = await Promise.all([API.complimentsEnabled(), API.compliments(), API.mySentToday()]);
      if (!on || !list.length || sent.includes(p.id)) return '';
      complimentPill.list = list;
      return '<button type="button" class="pill-say" id="say">💬 Dile algo bonito</button>';
    } catch (e) { return ''; }
  }
  function bindPill(root, p, after) {
    const b = root.querySelector('#say');
    if (b) b.onclick = () => complimentDialog(p, complimentPill.list || [], after);
  }
  function complimentDialog(p, list, after) {
    const d = document.createElement('div');
    d.className = 'modal-ov';
    d.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <div class="row"><h2 class="grow">Elogio para ${esc(p.name)}</h2><button class="sheet-x" type="button" aria-label="Cerrar">✕</button></div>
      <div class="cmp-list">${list.map((c) => `<button type="button" class="cmp" data-c="${c.id}">${esc(complimentFor(c, p))}</button>`).join('')}</div>
      <button class="btn primary block" id="send" disabled>Enviar</button>
      <p class="muted small" style="text-align:center;margin:8px 0 0">Solo puedes enviar un elogio cada 24 h</p></div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.addEventListener('click', (e) => { if (e.target === d) close(); });
    d.querySelector('.sheet-x').onclick = close;
    let pick = null;
    on(d, '[data-c]', 'click', (el) => { pick = el.dataset.c; d.querySelectorAll('.cmp').forEach((x) => x.classList.toggle('on', x === el)); d.querySelector('#send').disabled = false; });
    d.querySelector('#send').onclick = async (e) => {
      e.target.disabled = true;
      try { await API.sendCompliment(p.id, pick); close(); toast('💛 Elogio enviado a ' + p.name); after(); } catch (err) { e.target.disabled = false; fail(err); }
    };
  }

  // Gestión > Elogios (admins)
  async function adminCompliments(tabs) {
    let on_, list;
    try { [on_, list] = await Promise.all([API.complimentsEnabled(), API.compliments()]); } catch (e) { return fail(e); }
    const main = shell('gestion', `${tabs}
      <div class="card row"><div class="grow"><b>Elogios entre atletas</b><div class="muted small">${on_ ? 'Activados: los atletas pueden enviarse elogios.' : 'Desactivados: nadie ve el botón «Dile algo bonito».'}</div></div>
        <label class="switch"><input type="checkbox" id="onoff" ${on_ ? 'checked' : ''}><span></span></label></div>
      <button class="btn primary block" id="new" style="margin-top:12px">＋ Nuevo elogio</button>
      <div class="section-title">Elogios (${list.length})</div>
      <div class="list">${list.map((c) => `<button class="slot" data-cm="${c.id}"><div class="grow" style="text-align:left">${(c.text_f || '').trim()
        ? `<div>👦 ${esc(c.text)}</div><div style="margin-top:4px">👧 ${esc(c.text_f)}</div>`
        : `<div>${esc(c.text)}</div><div class="muted small">Mixto</div>`}</div><span class="muted">›</span></button>`).join('') || '<div class="card muted">No hay elogios. Crea el primero.</div>'}</div>`);
    bindSub(main);
    main.querySelector('#onoff').onchange = async (e) => { try { await API.setComplimentsEnabled(e.target.checked); toast(e.target.checked ? 'Elogios activados' : 'Elogios desactivados'); route(); } catch (err) { fail(err); route(); } };
    main.querySelector('#new').onclick = () => complimentEditSheet(null, list);
    on(main, '[data-cm]', 'click', (el) => complimentEditSheet(list.find((c) => c.id === el.dataset.cm), list));
  }
  function complimentEditSheet(c, list) {
    const v = c ? Object.assign({}, c) : { text: '', text_f: '', sort: list.reduce((m, x) => Math.max(m, x.sort || 0), 0) + 1 };
    let mixed = !(v.text_f || '').trim();
    sheet(`<h2>${c ? 'Editar elogio' : 'Nuevo elogio'}</h2>
      <form id="f" style="margin-top:12px">
        <div class="seg vis" style="margin-bottom:12px"><button type="button" data-mx="1">Mixto</button><button type="button" data-mx="0">Chico / chica</button></div>
        <label class="field"><span id="l1">Elogio</span><textarea id="t1" class="short" rows="2" maxlength="200" required>${esc(v.text)}</textarea></label>
        <label class="field" id="ff"><span>Para chica</span><textarea id="t2" class="short" rows="2" maxlength="200">${esc(v.text_f || '')}</textarea></label>
        <p class="muted small" id="hint"></p>
        <button class="btn primary block">${c ? 'Guardar' : 'Crear elogio'}</button>
        ${c ? '<button type="button" class="btn danger block" id="del" style="margin-top:8px">Borrar elogio</button>' : ''}
      </form>`, (s) => {
      const paint = () => {
        s.querySelectorAll('[data-mx]').forEach((b) => b.classList.toggle('on', (b.dataset.mx === '1') === mixed));
        s.querySelector('#ff').classList.toggle('hidden', mixed); s.querySelector('#t2').required = !mixed;
        s.querySelector('#l1').textContent = mixed ? 'Elogio' : 'Para chico';
        s.querySelector('#hint').textContent = mixed ? 'La misma frase para todos.' : 'Cada atleta recibe la frase según su sexo (si no lo tiene puesto, la de chico).';
      };
      on(s, '[data-mx]', 'click', (el) => { mixed = el.dataset.mx === '1'; paint(); });
      paint();
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const text = s.querySelector('#t1').value.trim(), tf = mixed ? '' : s.querySelector('#t2').value.trim();
        if (!text) return toast('Escribe el elogio', true);
        try { await API.saveCompliment({ id: c && c.id, text, text_f: tf, sort: v.sort }); closeSheet(); toast('Elogio guardado'); route(); } catch (err) { fail(err); }
      };
      if (c) s.querySelector('#del').onclick = async () => {
        if (!(await confirmSheet('Borrar elogio', 'Este elogio deja de salir para enviar. Los que ya se enviaron siguen en las campanas.', 'Borrar', true))) return complimentEditSheet(c, list);
        try { await API.deleteCompliment(c.id); toast('Elogio borrado'); route(); } catch (err) { fail(err); }
      };
    });
  }


  // ---------------------------------------------------------------- AVISOS (club, admins)
  const DUR = { normal: 'Normal', '24h': '24 h', '7d': '1 semana', '30d': '1 mes', permanent: 'Permanente' };
  const DUR_HINT = { normal: 'Se envía una vez: el atleta lo lee y lo puede quitar.', '24h': 'Se queda marcado en rojo en su campana 24 horas.', '7d': 'Se queda marcado en rojo en su campana una semana.', '30d': 'Se queda marcado en rojo en su campana un mes.', permanent: 'Se queda marcado en rojo hasta que un admin lo cierre.' };
  const annActive = (a) => !a.closed_at && (!a.expires_at || new Date(a.expires_at) > new Date());
  const annState = (a) => (a.closed_at ? '<span class="badge">Cerrado</span>' : annActive(a) ? '<span class="badge accent">Activo</span>' : '<span class="badge">Caducado</span>');
  const annUntil = (a) => (a.duration === 'permanent' ? 'Hasta que se cierre' : a.expires_at ? 'Hasta ' + fmtWhen(a.expires_at) : 'Normal (una vez)');
  let annF = 'active';
  async function viewAnnouncements(tabs) {
    let list;
    try { [list, S.profiles] = await Promise.all([API.announcements(), API.profiles()]); } catch (e) { return fail(e); }
    const nAct = list.filter(annActive).length;
    const shown = list.filter((a) => annF === 'all' || (annF === 'active') === annActive(a));
    const names = (a) => { const ids = a.recipients.map((r) => r.profile_id); if (a.to_all) return `Todos los atletas (${ids.length})`; const n = ids.map((i) => (profById(i) || {}).name).filter(Boolean); return n.length > 3 ? n.slice(0, 3).join(', ') + ` y ${n.length - 3} más` : n.join(', ') || 'Nadie'; };
    const main = shell('incidencias', `${tabs}
      <button class="btn primary block" id="new">＋ Nuevo aviso 🔔</button>
      <div class="toolbar" style="margin-top:12px"><div class="seg">${[['active', `Activos (${nAct})`], ['past', 'Pasados'], ['all', 'Todos']].map(([k, l]) => `<button data-f="${k}" class="${k === annF ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="list">${shown.map((a) => { const by = profById(a.created_by); const rd = a.recipients.filter((r) => r.read_at).length; return `
        <button class="slot" data-an="${a.id}"><span class="typebar" style="background:var(--accent-text)"></span><div class="grow">
          <div class="row" style="flex-wrap:wrap">${annState(a)}<span class="badge">⏱ ${DUR[a.duration]}</span></div>
          <b style="display:block;margin-top:4px">🔔 ${esc(a.title)}</b>${a.body ? `<div class="muted small clamp">${esc(a.body)}</div>` : ''}
          <div class="small" style="margin-top:3px">Para: ${esc(names(a))} · 👁 ${rd}/${a.recipients.length}</div>
          <div class="muted small">Por ${esc(by ? by.name : '')} · ${fmtWhen(a.created_at)}</div></div><span class="muted">›</span></button>`; }).join('') || '<div class="empty-state">No hay avisos con este filtro.</div>'}</div>`);
    on(main, '[data-sub]', 'click', (el) => (location.hash = '#/incidencias/' + el.dataset.sub));
    on(main, '[data-f]', 'click', (el) => { annF = el.dataset.f; viewIncidents(); });
    main.querySelector('#new').onclick = () => annEditSheet(null);
    on(main, '[data-an]', 'click', (el) => annDetailSheet(list.find((a) => a.id === el.dataset.an)));
  }
  function annDetailSheet(a) {
    const by = profById(a.created_by), cb = profById(a.closed_by), act = annActive(a);
    const rec = a.recipients.map((r) => ({ r, p: profById(r.profile_id) })).filter((x) => x.p).sort((x, y) => x.p.name.localeCompare(y.p.name));
    sheet(`<div class="row" style="flex-wrap:wrap">${annState(a)}<span class="badge">⏱ ${DUR[a.duration]}</span></div>
      <h2 style="margin-top:8px">🔔 ${esc(a.title)}</h2><p class="muted small">Por ${esc(by ? by.name : '')} · ${fmtWhen(a.created_at)} · ${annUntil(a)}${a.closed_at ? `<br>Cerrado por ${esc(cb ? cb.name : '')} · ${fmtWhen(a.closed_at)}` : ''}</p>
      ${a.body ? `<div class="workout-text" style="min-height:0">${esc(a.body)}</div>` : ''}
      <div class="section-title">Enviado a (${rec.length})${a.to_all ? ' · todos' : ''}</div>
      <div class="list">${rec.map(({ r, p }) => `<div class="hrow">${avatar(p)}<span class="grow">${esc(p.name)}</span><span class="small ${r.read_at ? '' : 'muted'}">${r.dismissed_at ? 'Lo ha quitado' : r.read_at ? '👁 Leído' : 'Sin leer'}</span></div>`).join('') || '<div class="card muted">Nadie.</div>'}</div>
      ${act ? '<button class="btn block" style="margin-top:12px" id="edit">✏️ Editar o cambiar destinatarios</button><button class="btn primary block" style="margin-top:8px" id="close">Cerrar aviso</button>' : ''}
      ${a.closed_at && (!a.expires_at || new Date(a.expires_at) > new Date()) ? '<button class="btn ghost block" style="margin-top:12px" id="reopen">Reabrir</button>' : ''}
      <button class="btn danger block" style="margin-top:8px" id="del">🗑 Eliminar aviso definitivamente</button>`, (s) => {
      const e = s.querySelector('#edit'); if (e) e.onclick = () => annEditSheet(a);
      const c = s.querySelector('#close'); if (c) c.onclick = async () => { try { await API.closeAnnouncement(a.id, S.me.id); toast('Aviso cerrado'); route(); } catch (err) { fail(err); } };
      const ro = s.querySelector('#reopen'); if (ro) ro.onclick = async () => { try { await API.closeAnnouncement(a.id, null); toast('Aviso reabierto'); route(); } catch (err) { fail(err); } };
      s.querySelector('#del').onclick = async () => {
        if (!(await confirmSheet('Eliminar aviso', 'Se borra para siempre y desaparece de la campana de todos. No se puede deshacer.', 'Eliminar', true))) return annDetailSheet(a);
        try { await API.deleteAnnouncement(a.id); toast('Aviso eliminado'); route(); } catch (err) { fail(err); }
      };
    });
  }
  function annEditSheet(a) {
    const list = athletes();
    let toAll = a ? a.to_all : true, dur = a ? a.duration : 'normal';
    const sel = new Set(a ? a.recipients.map((r) => r.profile_id) : []);
    sheet(`<h2>${a ? 'Editar aviso' : 'Nuevo aviso 🔔'}</h2><form id="f" style="margin-top:12px">
      <div class="field"><span class="muted small">¿Para quién?</span><div class="seg vis" id="who" style="margin-top:6px"><button type="button" data-w="1">👥 Todos</button><button type="button" data-w="0">Un atleta o atletas</button></div></div>
      <div id="pick" class="field"><button type="button" class="btn block" id="pickbtn"></button>
        <div class="list hidden" id="plist" style="margin-top:8px">${list.map((p) => `<label class="hrow pickrow"><input type="checkbox" value="${p.id}" ${sel.has(p.id) ? 'checked' : ''}>${avatar(p)}<span class="grow">${esc(p.name)}</span></label>`).join('') || '<div class="card muted">No hay atletas.</div>'}</div></div>
      <label class="field"><span>Título</span><input type="text" id="title" required maxlength="120" value="${esc(a ? a.title : '')}" placeholder="p. ej. Pagar la licencia"></label>
      <label class="field"><span>Mensaje</span><textarea id="body" style="min-height:110px" placeholder="Escribe el aviso">${esc(a ? a.body || '' : '')}</textarea></label>
      ${a ? `<p class="muted small">Duración: <b>${DUR[a.duration]}</b> · ${annUntil(a)}</p>` : `<div class="field"><span class="muted small">Duración en la campana</span><div class="pills" id="dur" style="margin-top:6px">${Object.entries(DUR).map(([k, l]) => `<button type="button" class="chip" data-d="${k}">${l}</button>`).join('')}</div><p class="muted small" id="dhint" style="margin:6px 0 0"></p></div>`}
      <button class="btn primary block" id="go" style="margin-top:12px">${a ? 'Guardar cambios' : 'Enviar aviso'}</button></form>`, (s) => {
      const paint = () => {
        s.querySelectorAll('[data-w]').forEach((b) => b.classList.toggle('on', (b.dataset.w === '1') === toAll));
        s.querySelector('#pick').classList.toggle('hidden', toAll);
        s.querySelector('#pickbtn').textContent = sel.size ? `✔️ ${sel.size} atleta${sel.size > 1 ? 's' : ''} elegido${sel.size > 1 ? 's' : ''} · cambiar` : 'Elegir atletas';
        s.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('on', b.dataset.d === dur));
        const h = s.querySelector('#dhint'); if (h) h.textContent = DUR_HINT[dur];
      };
      on(s, '[data-w]', 'click', (el) => { toAll = el.dataset.w === '1'; if (!toAll) s.querySelector('#plist').classList.remove('hidden'); paint(); });
      s.querySelector('#pickbtn').onclick = () => s.querySelector('#plist').classList.toggle('hidden');
      on(s, '#plist input', 'change', (el) => { el.checked ? sel.add(el.value) : sel.delete(el.value); paint(); });
      on(s, '[data-d]', 'click', (el) => { dur = el.dataset.d; paint(); });
      paint();
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const ids = toAll ? list.map((p) => p.id) : [...sel];
        if (!ids.length) return toast('Elige al menos un atleta', true);
        const b = s.querySelector('#go'); b.disabled = true;
        try {
          await API.saveAnnouncement({ id: a && a.id, title: s.querySelector('#title').value.trim(), body: s.querySelector('#body').value.trim(), to_all: toAll, duration: dur, created_by: S.me.id }, ids);
          toast(a ? 'Aviso guardado' : '🔔 Aviso enviado'); closeSheet(); route();
        } catch (err) { b.disabled = false; fail(err); }
      };
    });
  }
  // Un aviso visto por el atleta (desde la campana)
  async function annViewSheet(a) {
    const by = profById(a.created_by), sticky = a.duration !== 'normal' && a.active;
    try { if (!a.read_at) await API.markAnnouncements([a.id], false); } catch (e) { /* nada */ }
    bellAt = 0; refreshBell(true);
    sheet(`<div class="row" style="flex-wrap:wrap"><span class="badge accent">🔔 Aviso</span>${sticky ? `<span class="badge">${annUntil(a)}</span>` : ''}</div>
      <h2 style="margin-top:8px">${esc(a.title)}</h2><p class="muted small">${esc(by ? by.name : 'Club')} · ${fmtWhen(a.created_at)}</p>
      ${a.body ? `<div class="workout-text" style="min-height:0">${esc(a.body)}</div>` : ''}
      ${sticky ? '<p class="muted small" style="margin-top:12px">Este aviso se queda marcado en tu campana mientras esté activo.</p>' : '<button class="btn block" style="margin-top:14px" id="dis">Quitar de mi campana</button>'}
      <button class="btn ghost block" style="margin-top:8px" id="back">‹ Volver a los avisos</button>`, (s) => {
      const d = s.querySelector('#dis'); if (d) d.onclick = async () => { try { await API.markAnnouncements([a.id], true); toast('Aviso quitado'); bellSheet(); } catch (e) { fail(e); } };
      s.querySelector('#back').onclick = bellSheet;
    });
  }

  // ---------------------------------------------------------------- CAMPANA (avisos)
  // El contador de la campana se consulta como mucho cada 30 s al cambiar de pantalla
  let bellAt = 0, bellN = 0;
  async function refreshBell(force) {
    const paint = () => { const b = document.getElementById('belln'); if (b) { b.textContent = bellN > 99 ? '99+' : bellN; b.classList.toggle('hidden', !bellN); } };
    if (!force && Date.now() - bellAt < 30000) return paint();
    bellAt = Date.now();
    try {
      bellN = await API.unreadCount(); paint();
    } catch (e) { bellAt = 0; /* sin avisos: se reintenta en la siguiente pantalla */ }
  }
  async function bellSheet() {
    let list, anns = [];
    try { [list, anns] = await Promise.all([API.notifications(), API.myAnnouncements().catch(() => [])]); } catch (e) { return fail(e); }
    bellN = list.filter((n) => !n.read_at).length + anns.filter((a) => a.unread).length; bellAt = Date.now(); refreshBell();
    const annHtml = anns.map((a) => { const by = profById(a.created_by); return `
        <button class="notif ann ${a.unread ? 'unread' : ''}" data-ann="${a.id}"><span class="ann-ic">🔔</span><div class="grow" style="text-align:left">
          <div><b>${esc(a.title)}</b></div><div class="muted small">Aviso de ${esc(by ? by.name : 'el club')} · ${fmtWhen(a.created_at)}${a.duration !== 'normal' && a.active ? ' · 📌 activo' : ''}</div>
          ${a.body ? `<div class="nbody">${esc(a.body)}</div>` : ''}</div>${a.unread ? '<span class="udot"></span>' : ''}</button>`; }).join('');
    const cName = (id) => { const c = S.centers.find((x) => x.id === id); return c ? c.name : ''; };
    sheet(`<div class="row"><h2 class="grow">Avisos</h2></div>
      ${list.length || anns.length ? `<div class="row" style="margin:10px 0"><button class="btn sm grow" id="readall">✓ Marcar todas como leídas</button><button class="btn sm danger grow" id="delall">Borrar todas</button></div>` : ''}
      <div class="list">${annHtml}${list.map((n) => { const a = profById(n.actor_id); return `
        <button class="notif ${n.read_at ? '' : 'unread'}" data-n="${n.id}">${avatar(a)}<div class="grow" style="text-align:left">
          ${n.kind === 'message'
            ? `<div>💬 <b>${esc(a ? a.name : 'Alguien')}</b> ha enviado un mensaje: <b>${esc(n.label || '')}</b>${n.private ? ' <span class="badge warn">🔒 Solo entrenadores</span>' : ''}</div><div class="muted small">Buzón del club · ${fmtWhen(n.created_at)}</div>${n.body ? `<div class="nbody">“${esc(n.body)}”</div>` : ''}`
            : n.kind === 'compliment'
            ? `<div>💛 <b>${esc(a ? a.name : 'Alguien')}</b> te ha enviado un elogio</div><div class="muted small">${fmtWhen(n.created_at)}</div><div class="nbody cmp-body">${esc(n.body)}</div>`
            : `<div><b>${esc(a ? a.name : 'Alguien')}</b> ha comentado en <b>${esc(n.label || 'un entreno')}</b>${n.private ? ' <span class="badge warn">🔒 Solo entrenadores</span>' : ''}</div>
          <div class="muted small">${esc(cName(n.center_id))}${n.date ? ' · ' + fmtLong(n.date) : ''} · ${fmtWhen(n.created_at)}</div>
          ${n.body ? `<div class="nbody">“${esc(n.body)}”</div>` : ''}`}</div>${n.read_at ? '' : '<span class="udot"></span>'}</button>`; }).join('') || (annHtml ? '' : '<div class="empty-state">No tienes avisos. 🔕</div>')}</div>`, (s) => {
      on(s, '[data-ann]', 'click', (el) => annViewSheet(anns.find((x) => x.id === el.dataset.ann)));
      s.closest('.sheet').classList.add('tall');
      if (s.querySelector('#readall')) s.querySelector('#readall').onclick = async () => { try { await API.markAllRead(); refreshBell(true); bellSheet(); } catch (e) { fail(e); } };
      if (s.querySelector('#delall')) s.querySelector('#delall').onclick = async () => {
        if (!(await confirmSheet('Borrar todos los avisos', anns.some((a) => a.duration !== 'normal' && a.active) ? 'Se borran tus avisos de la campana, menos los avisos del club que siguen activos.' : 'Se borran todos tus avisos de la campana.', 'Borrar todas', true))) return bellSheet();
        try { await API.deleteAllNotifications(); refreshBell(true); toast('Avisos borrados'); } catch (e) { fail(e); }
      };
      on(s, '[data-n]', 'click', async (el) => {
        const n = list.find((x) => x.id === el.dataset.n);
        try { if (!n.read_at) { await API.markRead(n.id); bellAt = 0; } } catch (e) { /* nada */ }
        closeSheet(); goToNotification(n);
      });
    });
  }
  async function goToNotification(n) {
    if (n.kind === 'message') {
      if (!myCenters().some((c) => c.id === 'club')) return toast('No tienes acceso al club', true);
      if (S.center !== 'club') { sessionStorage.setItem('wa_center_chosen', '1'); history.replaceState(null, '', '#/incidencias'); await enterCenter('club'); }
      else if (location.hash !== '#/incidencias') { location.hash = '#/incidencias'; await new Promise((r) => setTimeout(r, 300)); }
      else refreshBell(true);
      try { const i = (await API.incidents('club')).find((x) => x.id === n.ref); if (i) incidentSheet(i); else toast('Ese mensaje ya no existe', true); } catch (e) { fail(e); }
      return;
    }
    if (!n.center_id || !n.date) return refreshBell(true);
    if (!myCenters().some((c) => c.id === n.center_id)) return toast('No tienes acceso a ese sector', true);
    S.date = n.date;
    if (n.center_id === 'club') {
      S.view.clubRange = 'day'; saveView();
      if (S.center !== 'club') { sessionStorage.setItem('wa_center_chosen', '1'); history.replaceState(null, '', '#/entreno'); await enterCenter('club'); }
      else if (location.hash !== '#/entreno') location.hash = '#/entreno'; else await viewClub();
      setTimeout(() => { const c = document.getElementById('ccom'); if (c) c.scrollIntoView({ behavior: 'smooth' }); }, 700);
      return;
    }
    if (S.center !== n.center_id) {
      sessionStorage.setItem('wa_center_chosen', '1'); history.replaceState(null, '', '#/clases');
      await enterCenter(n.center_id);
      await new Promise((r) => setTimeout(r, 300));
    } else refreshBell(true);
    openWorkout(n.date, n.ref);
  }


  // ---------------------------------------------------------------- FOTO Y NOMBRE
  async function squareImage(file, size) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const side = Math.min(img.width, img.height);
      const c = document.createElement('canvas'); c.width = c.height = size;
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      return await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    } finally { URL.revokeObjectURL(url); }
  }
  function editMeSheet() {
    let photo = S.me.photo_url || null, blob = null;
    sheet(`<h2>Foto y nombre</h2>
      <div style="display:flex;justify-content:center;margin:14px 0" id="pv">${avatar(S.me, 'xl')}</div>
      <div class="row"><label class="btn grow">📷 Hacer foto o elegir<input type="file" id="ph" accept="image/*" hidden></label>
        <button class="btn danger" id="rm" ${photo ? '' : 'disabled'}>Quitar foto</button></div>
      <label class="field" style="margin-top:14px"><span>Nombre</span><input type="text" id="nm" maxlength="40" value="${esc(S.me.name)}"></label>
      <button class="btn primary block" id="save">Guardar</button>`, (s) => {
      const pv = () => { s.querySelector('#pv').innerHTML = avatar(Object.assign({}, S.me, { photo_url: blob ? URL.createObjectURL(blob) : photo }), 'xl'); s.querySelector('#rm').disabled = !(blob || photo); };
      s.querySelector('#ph').onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { blob = await squareImage(f, 400); pv(); } catch (err) { toast('No se pudo leer la foto', true); }
      };
      s.querySelector('#rm').onclick = () => { blob = null; photo = null; pv(); };
      s.querySelector('#save').onclick = async () => {
        const name = s.querySelector('#nm').value.trim(); if (!name) return toast('Escribe tu nombre', true);
        const b = s.querySelector('#save'); b.disabled = true; b.textContent = 'Guardando…';
        try {
          if (blob) photo = await API.uploadAvatar(S.me.id, blob);
          const old = S.me.photo_url || null;
          if (photo !== old) {
            await API.updateMyProfile({ color: S.me.color, photo_url: photo });
            if (old) API.deleteAvatar(old).catch(() => {}); // la foto anterior ya no se usa
          }
          if (name !== S.me.name) await API.updateMyName(name);
          Object.assign(S.me, { name, photo_url: photo }); const p = profById(S.me.id); if (p) Object.assign(p, { name, photo_url: photo });
          toast('Perfil actualizado'); closeSheet(); route();
        } catch (err) { fail(err); b.disabled = false; b.textContent = 'Guardar'; }
      };
    });
  }

  // ---------------------------------------------------------------- PWA
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

  boot();
})();
