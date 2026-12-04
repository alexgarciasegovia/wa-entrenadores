/* App Entrenadores WA · Fase 1 */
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
  const LOGO = { wa: 'assets/logo-wa.png', wla: 'assets/logo-wla.png' };

  function toast(msg, err) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = 'toast'), 2600);
  }
  const fail = (e) => { console.error(e); toast(e.message || String(e), true); };

  function sheet(html, mount) {
    $sheet.innerHTML = `<div class="overlay"><div class="sheet">
      <div class="sheet-head"><button class="sheet-back" type="button">‹ Atrás</button><span class="grab"></span><button class="sheet-x" type="button" aria-label="Cerrar">✕</button></div>
      <div class="sheet-body">${html}</div></div></div>`;
    const ov = $sheet.firstChild, sh = ov.querySelector('.sheet'), head = ov.querySelector('.sheet-head');
    ov.addEventListener('click', (e) => { if (e.target === ov) closeSheet(); });
    head.querySelector('.sheet-back').onclick = closeSheet;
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

  async function logout() { await API.signOut(); S.me = null; document.body.className = ''; location.hash = ''; closeSheet(); renderLogin(); }

  // ---------------------------------------------------------------- LOGIN
  async function renderLogin() {
    document.body.className = '';
    let profiles = [];
    try { profiles = await API.loginProfiles(); } catch (e) { fail(e); }
    $app.innerHTML = `<div class="login">
      <div class="logos"><img src="${LOGO.wa}" alt="WA Training Center"><img src="${LOGO.wla}" alt="Weightlifting Academy"></div>
      ${API.demo ? `<div class="demo-banner"><b>Modo demo.</b> Los datos solo se guardan en este navegador. PIN de prueba: <b>123456</b> · código de invitación: <b>DEMO1234</b></div>` : ''}
      <h1>¿Quién eres?</h1><p class="sub">Toca tu perfil para entrar</p>
      <div class="profiles">${profiles.map((p) => `
        <button class="profile-tile" data-id="${p.id}">${avatar(p)}<div class="name">${esc(p.name)}</div>
        ${!p.has_account ? '<span class="badge warn">Primer acceso</span>' : p.role === 'admin' ? '<span class="badge accent" style="background:#fff;color:#000">Admin</span>' : '<span class="badge">Entrenador</span>'}</button>`).join('')}
      </div>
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
    document.body.className = '';
    const mine = myCenters();
    $app.innerHTML = `<div class="login">
      <h1>Hola, ${esc(firstName(S.me.name))}</h1><p class="sub">Elige el centro</p>
      <div class="centers">${mine.map((c) => `
        <button class="center-card ${c.id}" data-id="${c.id}"><img src="${LOGO[c.id]}" alt=""><div><h2>${esc(c.name)}</h2>
        <div class="muted small">${c.id === 'wa' ? 'CrossFit · Hyrox · Endurance' : 'Halterofilia'}</div></div></button>`).join('')}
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
      [S.profiles, S.types, S.template] = await Promise.all([API.profiles(), API.classTypes(id), API.template(id)]);
    } catch (e) { return fail(e); }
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
  window.addEventListener('hashchange', () => { if (S.me && S.center) route(); });

  function shell(tab, inner) {
    const c = S.centers.find((x) => x.id === S.center);
    const multi = myCenters().length > 1;
    $app.innerHTML = `
      <header class="topbar">
        <button class="brand grow" id="brand"><img src="${LOGO[S.center]}" alt=""><div style="min-width:0"><b>${esc(c.name)}</b>${multi ? '<div class="swap">Cambiar de centro ⇄</div>' : ''}</div></button>
        ${API.demo ? '<span class="badge warn">DEMO</span>' : ''}
        <a href="#/perfil" class="me-btn ${tab === 'perfil' ? 'on' : ''}" title="Mi perfil">${avatar(S.me)}</a>
      </header>
      <main class="main" id="main">${inner}</main>
      <nav class="tabbar">${TABS.filter((t) => !t.admin || isAdmin()).map((t) => `<a href="#/${t.id}" class="${t.id === tab ? 'on' : ''}"><span class="ic">${t.ic}</span>${t.label}</a>`).join('')}</nav>`;
    if (multi) document.getElementById('brand').onclick = () => { sessionStorage.removeItem('wa_center_chosen'); location.hash = ''; renderCenterPicker(); };
    return document.getElementById('main');
  }

  async function route() {
    closeSheet();
    const tab = (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'hoy';
    try {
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
  function daySlots(date, assigns) {
    const wd = weekday(date);
    const sp = specialOf(date);
    if (sp && sp.kind === 'closed') return [];
    if (sp && sp.kind === 'special') {
      return assigns.filter((a) => a.date === date && a.center_id === S.center && a.class_type_id)
        .map((a) => ({ date, start_time: a.start_time, end_time: a.end_time, class_type_id: a.class_type_id, coach_id: a.coach_id, extra: true }))
        .sort((a, b) => a.start_time.localeCompare(b.start_time));
    }
    const list = S.template.filter((t) => t.weekday === wd).map((t) => {
      const a = assigns.find((x) => x.date === date && x.start_time === t.start_time && x.center_id === S.center);
      return { date, start_time: t.start_time, end_time: a ? a.end_time : t.end_time, class_type_id: (a && a.class_type_id) || t.class_type_id, coach_id: a ? a.coach_id : null };
    });
    assigns.filter((a) => a.date === date && a.center_id === S.center && a.class_type_id && !list.some((s) => s.start_time === a.start_time))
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
    if (sp && sp.kind === 'special') return `<div class="special-banner"><b>★ Horario especial</b>${sp.reason ? `<span>${esc(sp.reason)}</span>` : ''}${btn}</div>`;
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
      body = dayChips(mon) + dayBanner(S.date) + (ts.length ? `<div class="pills">${ts.map((t) => typePill(t, wk(S.date, t.id), S.date)).join('')}</div>` : '<div class="empty-state">Sin clases este día.</div>');
    } else {
      body = dates.map((d) => { const ts = typesOf(d); const sp = specialOf(d);
        if (sp && sp.kind === 'closed') return `<div class="dayblock"><h3>${fmtLong(d)}</h3><div class="closed-banner"><b>🔒 Cerrado</b><span>${esc(sp.reason)}</span></div></div>`;
        return ts.length ? `<div class="dayblock"><h3 class="${d === today() ? 'today' : ''}">${fmtLong(d)}</h3><div class="pills">${ts.map((t) => typePill(t, wk(d, t.id), d)).join('')}</div></div>` : ''; }).join('');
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
    const fn = { clases: viewClasses, hoy: viewToday }[tab];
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
    const d = today();
    const assigns = await loadRange(d, addDays(d, 30));
    const mine = assigns.filter((a) => a.coach_id === S.me.id && !isClosed(a.date, a.center_id)).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
    const centersTxt = myCenters().map((c) => c.name).join(' · ');
    const [y, m] = getYM();
    const [hrows, incs] = await Promise.all([monthRows(y, m), API.incidents(S.center)]);
    const myRows = hrows.filter((r) => r.coach_id === S.me.id);
    const myIncs = incs.filter((i) => i.created_by === S.me.id);
    const main = shell('perfil', `
      <div class="card row" style="gap:14px">${avatar(S.me, 'lg')}<div class="grow"><h2>${esc(S.me.name)}</h2>
        <div class="muted small">${S.me.role === 'admin' ? 'Administrador' : 'Entrenador'} · ${esc(centersTxt)}</div>
        ${S.me.email ? `<div class="muted small">${esc(S.me.email)}</div>` : ''}</div></div>
      <div class="section-title">Mis próximos turnos</div>
      ${mine.length ? `<div class="list">${mine.slice(0, 12).map((a) => { const t = S.types.find((x) => x.id === a.class_type_id); return `<div class="card"><b>${fmtLong(a.date)}</b> · ${a.start_time}–${a.end_time}<div class="muted small">${esc(S.centers.find((c) => c.id === a.center_id).name)}${t ? ' · ' + esc(t.name) : ''}</div></div>`; }).join('')}</div>` : '<div class="card muted">No tienes turnos en los próximos 30 días.</div>'}
      <div class="section-title">Mis horas</div>
      ${monthPicker(y, m)}
      <button class="card row" id="myhours" style="width:100%;text-align:left"><div class="grow"><b>${MONTHS_L[m]} ${y}</b><div class="muted small">${myRows.length} clases · ver detalle y PDF</div></div><b style="font-size:22px">${hfmt(myRows.reduce((n, r) => n + r.minutes, 0))}</b><span class="muted">›</span></button>
      <div class="section-title">Mis incidencias (este centro)</div>
      ${myIncs.length ? `<div class="list">${myIncs.slice(0, 10).map((i) => `<button class="slot" data-myinc="${i.id}"><span class="typebar" style="background:${PRIO[i.priority][1]}"></span><div class="grow"><b>${esc(i.title)}</b><div class="muted small">${i.status === 'open' ? 'Abierta' : 'Cerrada'} · ${fmtWhen(i.created_at)}</div></div><span class="muted">›</span></button>`).join('')}</div>` : '<div class="card muted">No has creado incidencias en este centro.</div>'}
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
    on(main, '[data-myinc]', 'click', (el) => incidentSheet(myIncs.find((i) => i.id === el.dataset.myinc)));
    on(main, '[data-col]', 'click', async (el) => {
      try { await API.updateMyProfile({ color: el.dataset.col, photo_url: S.me.photo_url }); S.me.color = el.dataset.col; const p = profById(S.me.id); if (p) p.color = el.dataset.col; toast('Color guardado'); viewProfile(); } catch (e) { fail(e); }
    });
    main.querySelector('#pin').onclick = changePinSheet;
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
    const sub = location.hash.split('/')[2] || 'horas';
    const tabs = `<div class="toolbar"><div class="seg scroll">${[['horas', 'Horas'], ['equipo', 'Equipo'], ['tipos', 'Tipos'], ['horario', 'Horario base']].map(([k, l]) => `<button data-sub="${k}" class="${k === sub ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
    if (sub === 'horas') return adminHours(tabs);
    if (sub === 'tipos') return adminTypes(tabs);
    if (sub === 'horario') return adminTemplate(tabs);
    return adminTeam(tabs);
  }
  const bindSub = (main) => on(main, '[data-sub]', 'click', (el) => (location.hash = '#/gestion/' + el.dataset.sub));

  async function adminTeam(tabs) {
    [S.profiles] = await Promise.all([API.profiles()]);
    const codes = await API.inviteCodes();
    const cname = (id) => (id === 'wa' ? 'WA' : 'WLA');
    const row = (p) => `<button class="slot" data-p="${p.id}" style="${p.active ? '' : 'opacity:.5'}">${avatar(p)}<div class="grow"><b>${esc(p.name)}</b> ${p.role === 'admin' ? '<span class="badge accent">Admin</span>' : ''}
      <div class="small muted">${p.role === 'admin' ? 'Los dos centros' : p.centers.map(cname).join(' + ') || 'Sin centro'} · ${!p.active ? 'Desactivado' : p.user_id || p.has_account ? 'Cuenta activa' : 'Pendiente · código ' + esc(codes[p.id] || '')}</div></div><span class="muted">›</span></button>`;
    const act = S.profiles.filter((p) => p.active), inact = S.profiles.filter((p) => !p.active);
    const main = shell('gestion', `${tabs}
      <button class="btn primary block" id="new">＋ Nuevo entrenador</button>
      <div class="section-title">Activos (${act.length})</div><div class="list">${act.map(row).join('')}</div>
      ${inact.length ? `<div class="section-title">Desactivados</div><div class="list">${inact.map(row).join('')}</div>` : ''}`);
    bindSub(main);
    main.querySelector('#new').onclick = () => profileSheet(null, codes);
    on(main, '[data-p]', 'click', (el) => profileSheet(S.profiles.find((p) => p.id === el.dataset.p), codes));
  }

  function shareCodeHtml(p, code) {
    const url = location.href.split('#')[0];
    const msg = `Hola ${p.name}! Entra en la app de entrenadores WA: ${url}\nToca tu perfil (${p.name}) y usa este código de invitación: ${code}`;
    return `<div class="section-title">Código de invitación</div><div class="code">${esc(code)}</div>
      <div class="row" style="margin-top:8px"><a class="btn sm grow" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Enviar por WhatsApp</a><button type="button" class="btn sm grow" data-copycode="${esc(msg)}">Copiar mensaje</button></div>`;
  }

  function profileSheet(p, codes) {
    const isNew = !p;
    const v = p ? Object.assign({}, p) : { name: '', color: COLORS[Math.floor(Math.random() * COLORS.length)], role: 'coach', centers: [S.center], active: true };
    const hasAcc = p && (p.user_id || p.has_account);
    sheet(`<h2>${isNew ? 'Nuevo entrenador' : esc(p.name)}</h2>
      <form id="f" style="margin-top:12px">
        <label class="field"><span>Nombre</span><input type="text" id="name" value="${esc(v.name)}" required></label>
        <div class="field"><span class="muted small">Color</span><div class="colors" id="colors" style="margin-top:6px">${COLORS.map((c) => `<button type="button" data-col="${c}" class="${c.toLowerCase() === v.color.toLowerCase() ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div></div>
        <label class="field" style="margin-top:12px"><span>Rol</span><select id="role"><option value="coach" ${v.role === 'coach' ? 'selected' : ''}>Entrenador</option><option value="admin" ${v.role === 'admin' ? 'selected' : ''}>Admin (todos los permisos)</option></select></label>
        <div class="field checks"><span class="muted small">Acceso a centros</span>
          ${S.centers.map((c) => `<label><input type="checkbox" value="${c.id}" ${v.centers.includes(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div>
        <button class="btn primary block">${isNew ? 'Crear y ver código' : 'Guardar cambios'}</button>
      </form>
      ${!isNew && !hasAcc && codes[p.id] ? shareCodeHtml(p, codes[p.id]) : ''}
      ${!isNew && p.id !== S.me.id ? `<div class="section-title">Otras acciones</div><div class="list">
        ${hasAcc ? '<button class="btn block" id="reset">🔑 Restablecer acceso (nuevo código)</button>' : ''}
        <button class="btn ${p.active ? 'danger' : ''} block" id="toggle">${p.active ? 'Desactivar (se conserva su histórico)' : 'Reactivar'}</button></div>` : ''}`, (s) => {
      let color = v.color;
      on(s, '[data-col]', 'click', (el) => { color = el.dataset.col; s.querySelectorAll('[data-col]').forEach((b) => b.classList.toggle('on', b === el)); });
      on(s, '[data-copycode]', 'click', (el) => copyText(el.dataset.copycode));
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
          try { await API.saveClassType({ id: t && t.id, center_id: S.center, name: s.querySelector('#name').value.trim(), color, active: t ? s.querySelector('#active').checked : true }); closeSheet(); toast('Guardado'); adminTypes(tabs); } catch (err) { fail(err); }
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
      <p class="muted small">El horario que se repite cada semana en <b>${esc(S.centers.find((c) => c.id === S.center).name)}</b>. Los cambios de un día concreto se hacen desde Entrenadores.</p>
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
      html += `<div class="special-banner" style="margin-top:12px"><b>★ Horario especial</b>${sp.reason ? `<span>${esc(sp.reason)}</span>` : ''}</div>
        <div class="list">${slots.map((x) => { const t = typeById(x.class_type_id); return `<div class="slot"><span class="typebar" style="background:${t ? esc(t.color) : '#444'}"></span><div class="time">${x.start_time}<small>${x.end_time}</small></div><div class="grow"><b>${t ? esc(t.name) : ''}</b></div><button class="icon-btn" data-rm="${x.start_time}">🗑</button></div>`; }).join('') || '<p class="muted">Todavía no hay clases. Añade la primera abajo.</p>'}</div>
        ${addForm('Añadir clase al horario especial')}
        <button class="btn ghost block" style="margin-top:12px" id="normal">Volver al horario normal</button>`;
    } else {
      html += `<p class="muted">Elige qué hacer con este día:</p>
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
        if (special && !(await confirmSheet('Volver al horario normal', 'Se borran las clases del horario especial de ese día.', 'Volver', true))) return;
        try { if (special) await API.deleteAssignmentsOfDay(S.center, date); await API.clearSpecialDay(S.center, date); done('Horario normal'); } catch (e) { fail(e); }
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
  async function viewIncidents() {
    const f = S.view.incStatus || 'open', pf = S.view.incPrio || 'all';
    const all = await API.incidents(S.center);
    const list = all.filter((i) => (f === 'all' || i.status === f) && (pf === 'all' || i.priority === pf))
      .sort((a, b) => (a.status === b.status ? 0 : a.status === 'open' ? -1 : 1) || Object.keys(PRIO).indexOf(a.priority) - Object.keys(PRIO).indexOf(b.priority) || b.created_at.localeCompare(a.created_at));
    const nOpen = all.filter((i) => i.status === 'open').length;
    const main = shell('incidencias', `
      <button class="btn primary block" id="new">＋ Nueva incidencia</button>
      <div class="toolbar" style="margin-top:12px"><div class="seg" id="st">${[['open', `Abiertas (${nOpen})`], ['closed', 'Cerradas'], ['all', 'Todas']].map(([k, l]) => `<button data-s="${k}" class="${k === f ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="pills" style="margin-bottom:12px">${[['all', 'Todas', '#333']].concat(Object.entries(PRIO).map(([k, v]) => [k, v[0], v[1]])).map(([k, l, c]) => `<button class="chip ${k === pf ? 'on' : ''}" data-p="${k}" ${k !== 'all' ? `style="--c:${c}"` : ''}>${l}</button>`).join('')}</div>
      <div class="list">${list.map((i) => { const a = profById(i.created_by); return `
        <button class="slot inc ${i.status}" data-i="${i.id}"><span class="typebar" style="background:${PRIO[i.priority][1]}"></span>
          <div class="grow"><div class="row" style="flex-wrap:wrap">${prioTag(i.priority)}${i.status === 'closed' ? '<span class="badge">Cerrada</span>' : ''}${i.photo_path ? '<span class="muted small">📷</span>' : ''}</div>
          <b style="display:block;margin-top:4px">${esc(i.title)}</b>${i.description ? `<div class="muted small clamp">${esc(i.description)}</div>` : ''}
          <div class="muted small">${esc(a ? a.name : '')} · ${fmtWhen(i.created_at)}</div></div><span class="muted">›</span></button>`; }).join('') || '<div class="empty-state">No hay incidencias con este filtro. 🎉</div>'}</div>`);
    main.querySelector('#new').onclick = newIncidentSheet;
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

  function newIncidentSheet() {
    let prio = 'media', photo = null;
    sheet(`<h2>Nueva incidencia</h2><form id="f" style="margin-top:12px">
      <label class="field"><span>Título</span><input type="text" id="title" required placeholder="p. ej. Remo nº 3 no funciona"></label>
      <label class="field"><span>Descripción</span><textarea id="desc" style="min-height:90px" placeholder="Explica qué pasa"></textarea></label>
      <div class="field"><span class="muted small">Prioridad</span><div class="pills" id="prio" style="margin-top:6px">${Object.entries(PRIO).map(([k, v]) => `<button type="button" class="chip ${k === prio ? 'on' : ''}" data-p="${k}" style="--c:${v[1]}">${v[0]}</button>`).join('')}</div></div>
      <div class="field"><span class="muted small">Foto (opcional)</span>
        <label class="btn block ghost" style="margin-top:6px">📷 Hacer foto o elegir de la galería<input type="file" id="photo" accept="image/*" hidden></label>
        <img id="prev" class="inc-photo hidden" alt=""></div>
      <button class="btn primary block" id="go">Crear incidencia</button></form>`, (s) => {
      on(s, '#prio [data-p]', 'click', (el) => { prio = el.dataset.p; s.querySelectorAll('#prio .chip').forEach((b) => b.classList.toggle('on', b === el)); });
      s.querySelector('#photo').onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        try { photo = await compressImage(file); const pv = s.querySelector('#prev'); pv.src = URL.createObjectURL(photo); pv.classList.remove('hidden'); } catch (err) { toast('No se pudo leer la foto', true); }
      };
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault(); const b = s.querySelector('#go'); b.disabled = true; b.textContent = 'Guardando…';
        try {
          await API.createIncident({ center_id: S.center, title: s.querySelector('#title').value.trim(), description: s.querySelector('#desc').value.trim() || null, priority: prio, created_by: S.me.id }, photo);
          toast('Incidencia creada'); closeSheet(); if (location.hash.startsWith('#/incidencias')) route(); else location.hash = '#/incidencias';
        } catch (err) { fail(err); b.disabled = false; b.textContent = 'Crear incidencia'; }
      };
    });
  }

  function incidentSheet(i) {
    const a = profById(i.created_by), cb = profById(i.closed_by);
    sheet(`<div class="row" style="flex-wrap:wrap">${prioTag(i.priority)}<span class="badge ${i.status === 'open' ? 'warn' : ''}">${i.status === 'open' ? 'Abierta' : 'Cerrada'}</span></div>
      <h2 style="margin-top:8px">${esc(i.title)}</h2><p class="muted small">${esc(a ? a.name : '')} · ${fmtWhen(i.created_at)}</p>
      ${i.description ? `<div class="workout-text" style="min-height:0">${esc(i.description)}</div>` : ''}
      ${i.photo_path ? '<img id="ph" class="inc-photo" alt="Foto de la incidencia">' : ''}
      ${i.status === 'closed' ? `<div class="section-title">Resolución</div><div class="card"><div>${esc(i.resolution || '')}</div><div class="muted small" style="margin-top:6px">${esc(cb ? cb.name : '')} · ${i.closed_at ? fmtWhen(i.closed_at) : ''}</div></div>` : ''}
      ${isAdmin() && i.status === 'open' ? `<div class="section-title">Cerrar incidencia</div><label class="field"><textarea id="res" style="min-height:80px" placeholder="¿Cómo se ha resuelto? (obligatorio)"></textarea></label><button class="btn primary block" id="close">Cerrar incidencia</button>` : ''}
      ${isAdmin() && i.status === 'closed' ? '<button class="btn ghost block" style="margin-top:12px" id="reopen">Reabrir</button>' : ''}`, async (s) => {
      if (i.photo_path) { const u = await API.photoUrl(i.photo_path); if (u) s.querySelector('#ph').src = u; }
      const c = s.querySelector('#close');
      if (c) c.onclick = async () => {
        const r = s.querySelector('#res').value.trim(); if (!r) return toast('Escribe la resolución', true);
        try { await API.updateIncident(i.id, { status: 'closed', resolution: r, closed_by: S.me.id, closed_at: new Date().toISOString() }); toast('Incidencia cerrada'); closeSheet(); route(); } catch (e) { fail(e); }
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
    const people = S.profiles.filter((p) => by[p.id] || p.active).sort((a, b) => ((by[b.id] || {}).total || 0) - ((by[a.id] || {}).total || 0));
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

  // ---------------------------------------------------------------- PWA
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

  boot();
})();
