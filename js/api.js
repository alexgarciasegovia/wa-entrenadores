/* Capa de datos: Supabase (real) o Demo (localStorage). Misma interfaz. */
(function () {
  const cfg = window.APP_CONFIG || {};
  const t5 = (t) => (t || '').slice(0, 5);
  const normSlot = (r) => r && Object.assign({}, r, { start_time: t5(r.start_time), end_time: t5(r.end_time) });

  // ---------------------------------------------------------------- SUPABASE
  function supabaseApi() {
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);
    const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
    const rpc = async (fn, args) => ok(await sb.rpc(fn, args || {}));

    async function profilesWithCenters(filter) {
      let q = sb.from('profiles').select('*, profile_centers(center_id)').order('name');
      if (filter) q = filter(q);
      return ok(await q).map((p) => Object.assign(p, { centers: (p.profile_centers || []).map((c) => c.center_id) }));
    }

    return {
      demo: false,
      loginProfiles: () => rpc('login_profiles'),
      async signIn(profileId, pin) {
        const email = await rpc('login_email', { p_profile: profileId, p_pin: pin });
        if (!email) throw new Error('Contraseña / PIN incorrecto');
        const { error } = await sb.auth.signInWithPassword({ email, password: pin });
        if (error) throw new Error('No se pudo iniciar sesión: ' + error.message);
      },
      async inviteCheck(code) { const r = await rpc('invite_check', { p_code: code }); return r[0] || null; },
      async firstAccess(code, email, pin) {
        const chk = await this.inviteCheck(code);
        if (!chk) throw new Error('Código de invitación no válido');
        let { data, error } = await sb.auth.signUp({ email, password: pin });
        if (error && /registered|already/i.test(error.message)) {
          ({ data, error } = await sb.auth.signInWithPassword({ email, password: pin }));
          if (error) throw new Error('Ese email ya tiene una cuenta con otra contraseña');
        } else if (error) throw new Error(error.message);
        if (!data.session) throw new Error('Falta desactivar "Confirm email" en Supabase (mira la guía)');
        const r = await sb.rpc('claim_invite', { p_code: code, p_pin: pin });
        if (r.error) { await sb.auth.signOut(); throw new Error(r.error.message); }
      },
      async signOut() { await sb.auth.signOut(); },
      async currentProfile() {
        const { data } = await sb.auth.getSession();
        if (!data.session) return null;
        const list = await profilesWithCenters((q) => q.eq('user_id', data.session.user.id).eq('active', true));
        if (!list[0]) { await sb.auth.signOut(); return null; }
        return list[0];
      },
      async centers() { return ok(await sb.from('centers').select('*').order('sort')); },
      profiles: () => profilesWithCenters(),
      async createProfile(p) {
        const row = ok(await sb.from('profiles').insert({ name: p.name, color: p.color, role: p.role }).select().single());
        await this.setProfileCenters(row.id, p.centers);
        return row;
      },
      async updateProfile(id, patch) { ok(await sb.from('profiles').update(patch).eq('id', id)); },
      async setProfileCenters(id, centers) {
        ok(await sb.from('profile_centers').delete().eq('profile_id', id));
        if (centers.length) ok(await sb.from('profile_centers').insert(centers.map((c) => ({ profile_id: id, center_id: c }))));
      },
      async inviteCodes() {
        const r = await rpc('admin_invite_codes'); const m = {};
        r.forEach((x) => (m[x.profile_id] = x.invite_code)); return m;
      },
      resetAccess: (id) => rpc('admin_reset_access', { p_profile: id }),
      updateMyProfile: (p) => rpc('update_my_profile', { p_color: p.color, p_photo_url: p.photo_url || null }),
      async changePin(pin) {
        const { error } = await sb.auth.updateUser({ password: pin });
        if (error) throw new Error(error.message);
        await rpc('set_my_pin', { p_pin: pin });
      },
      async classTypes(center) { return ok(await sb.from('class_types').select('*').eq('center_id', center).order('sort').order('name')); },
      async saveClassType(t) {
        if (t.id) ok(await sb.from('class_types').update({ name: t.name, color: t.color, active: t.active }).eq('id', t.id));
        else ok(await sb.from('class_types').insert({ center_id: t.center_id, name: t.name, color: t.color, sort: t.sort || 99 }));
      },
      async template(center) {
        return ok(await sb.from('schedule_template').select('*').eq('center_id', center).order('weekday').order('start_time')).map(normSlot);
      },
      async addTemplateSlot(s) { ok(await sb.from('schedule_template').insert(s)); },
      async deleteTemplateSlot(id) { ok(await sb.from('schedule_template').delete().eq('id', id)); },
      async assignments({ center, from, to }) {
        let q = sb.from('assignments').select('*').gte('date', from).lte('date', to);
        if (center) q = q.eq('center_id', center);
        return ok(await q).map(normSlot);
      },
      async upsertAssignments(rows) {
        if (!rows.length) return;
        ok(await sb.from('assignments').upsert(rows, { onConflict: 'center_id,date,start_time' }));
      },
      async workouts(center, from, to) {
        return ok(await sb.from('workouts').select('*').eq('center_id', center).gte('date', from).lte('date', to));
      },
      async saveWorkout(w) {
        const row = { center_id: w.center_id, date: w.date, class_type_id: w.class_type_id, content: w.content,
          published: w.published, published_at: w.published ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(), updated_by: w.updated_by };
        ok(await sb.from('workouts').upsert(row, { onConflict: 'center_id,date,class_type_id' }));
      },
      // ----- fase 2
      async deleteAssignment(center, date, start) {
        ok(await sb.from('assignments').delete().eq('center_id', center).eq('date', date).eq('start_time', start));
      },
      async deleteAssignmentsOfDay(center, date) { ok(await sb.from('assignments').delete().eq('center_id', center).eq('date', date)); },
      async specialDays({ center, from, to }) {
        let q = sb.from('special_days').select('*').gte('date', from).lte('date', to);
        if (center) q = q.eq('center_id', center);
        return ok(await q);
      },
      async setSpecialDay(d) { ok(await sb.from('special_days').upsert(d, { onConflict: 'center_id,date' })); },
      async clearSpecialDay(center, date) { ok(await sb.from('special_days').delete().eq('center_id', center).eq('date', date)); },
      async comments(workoutId) {
        return ok(await sb.from('workout_comments').select('*').eq('workout_id', workoutId).order('created_at'));
      },
      async addComment(workoutId, authorId, body) { ok(await sb.from('workout_comments').insert({ workout_id: workoutId, author_id: authorId, body })); },
      async updateComment(id, body) { ok(await sb.from('workout_comments').update({ body, updated_at: new Date().toISOString() }).eq('id', id)); },
      async deleteComment(id) { ok(await sb.from('workout_comments').delete().eq('id', id)); },
      async incidents(center) {
        return ok(await sb.from('incidents').select('*').eq('center_id', center).order('created_at', { ascending: false }));
      },
      async createIncident(inc, photo) {
        let photo_path = null;
        if (photo) {
          photo_path = `${inc.center_id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
          const up = await sb.storage.from('incidencias').upload(photo_path, photo, { contentType: 'image/jpeg' });
          if (up.error) throw new Error('No se pudo subir la foto: ' + up.error.message);
        }
        ok(await sb.from('incidents').insert(Object.assign({}, inc, { photo_path })));
      },
      async updateIncident(id, patch) { ok(await sb.from('incidents').update(patch).eq('id', id)); },
      async photoUrl(path) {
        const r = await sb.storage.from('incidencias').createSignedUrl(path, 3600);
        return r.error ? null : r.data.signedUrl;
      },
    };
  }

  // ---------------------------------------------------------------- DEMO
  function demoApi() {
    const KEY = 'wa_demo_v2';
    const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    let db;
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db) db = seed();
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
    save();
    let session = null;
    try { session = sessionStorage.getItem('wa_demo_session'); } catch (e) {}
    const setSession = (id) => { session = id; try { id ? sessionStorage.setItem('wa_demo_session', id) : sessionStorage.removeItem('wa_demo_session'); } catch (e) {} };
    const clone = (x) => JSON.parse(JSON.stringify(x));
    const me = () => db.profiles.find((p) => p.id === session && p.active);
    const isAdmin = () => me() && me().role === 'admin';
    const needAdmin = () => { if (!isAdmin()) throw new Error('Solo admins'); };
    const hasCenter = (c) => isAdmin() || (me() && me().centers.includes(c));
    const wait = (x) => new Promise((r) => setTimeout(() => r(clone(x)), 60));

    function seed() {
      const P = (name, color, role, centers, pin, code) => ({ id: uid(), name, color, role, active: true, centers,
        email: pin ? name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') + '@demo.es' : null, photo_url: null,
        has_account: !!pin, pin, invite_code: code || null });
      const profiles = [
        P('Yosua', '#E53935', 'admin', ['wa', 'wla'], '123456'),
        P('Álex', '#1E88E5', 'admin', ['wa', 'wla'], '123456'),
        P('Marta', '#8E24AA', 'coach', ['wa'], '123456'),
        P('Dani', '#43A047', 'coach', ['wa', 'wla'], '123456'),
        P('Lucía', '#FB8C00', 'coach', ['wla'], '123456'),
        P('Nuevo', '#00ACC1', 'coach', ['wa'], null, 'DEMO1234'),
      ];
      const types = [];
      const T = (c, n, col, s) => { const t = { id: uid(), center_id: c, name: n, color: col, sort: s, active: true }; types.push(t); return t; };
      const wa = {};
      [['Endurance', '#D9822B'], ['Full Body', '#A24BCF'], ['Functional', '#6BA539'], ['Hybrid', '#2E9BD6'], ['Open Gym', '#6B7280'],
        ['Especial WOD', '#E53935'], ['Team Funcional', '#9CCC3C']].forEach(([n, c], i) => (wa[n] = T('wa', n, c, i + 1)));
      const wla = {};
      [['HALTEROFILIA', '#C9A227'], ['SNATCH', '#F59E0B'], ['CLEAN', '#3B82F6'], ['JERK', '#EF4444'], ['SORPRESA', '#A855F7'], ['OPEN', '#6B7280'], ['LEGACY', '#14B8A6']]
        .forEach(([n, c], i) => (wla[n] = T('wla', n, c, i)));
      const FB = 'Full Body', FU = 'Functional', HY = 'Hybrid', EN = 'Endurance', OG = 'Open Gym';
      const rows = [
        ['07:00', '08:00', [FB, FU, HY, EN, HY]], ['08:10', '09:10', [HY, EN, FU, FB, FU]], ['09:20', '10:20', [EN, HY, FB, FU, HY]],
        ['10:30', '12:00', [OG, OG, OG, OG, OG]], ['12:00', '13:00', [HY, FU, HY, FB, EN]], ['13:00', '14:00', [OG, OG, OG, OG, OG]],
        ['14:00', '15:00', [FU, HY, EN, FU, FB]], ['15:00', '16:00', [OG, OG, OG, OG, OG]], ['16:00', '17:00', [FB, FU, HY, FU, EN]],
        ['17:10', '18:10', [HY, FB, EN, HY, FU]], ['18:20', '19:20', [FU, HY, FB, EN, HY]], ['19:30', '20:30', [HY, EN, FU, FB, OG]],
        ['20:30', '21:30', [EN, FB, FU, HY, null]],
      ];
      const template = [];
      rows.forEach(([st, en, days]) => days.forEach((n, i) => n && template.push({ id: uid(), center_id: 'wa', weekday: i + 1, start_time: st, end_time: en, class_type_id: wa[n].id })));
      template.push({ id: uid(), center_id: 'wa', weekday: 6, start_time: '09:30', end_time: '11:00', class_type_id: wa['Team Funcional'].id });
      template.push({ id: uid(), center_id: 'wa', weekday: 6, start_time: '11:30', end_time: '13:00', class_type_id: wa['Team Funcional'].id });
      const W = [['08:15', '09:15', 'OPEN'], ['09:30', '10:30'], ['10:45', '11:45'], ['12:00', '13:00'], ['13:15', '14:15'], ['15:15', '16:15', 'OPEN'],
        ['16:30', '17:30'], ['17:45', '18:45'], ['19:00', '20:00'], ['20:15', '21:15']];
      for (let d = 1; d <= 5; d++) W.forEach(([st, en, n]) => template.push({ id: uid(), center_id: 'wla', weekday: d, start_time: st, end_time: en, class_type_id: wla[n || 'HALTEROFILIA'].id }));
      template.push({ id: uid(), center_id: 'wla', weekday: 6, start_time: '10:00', end_time: '12:00', class_type_id: wla.LEGACY.id });
      return {
        centers: [{ id: 'wa', name: 'WA Training Center', accent: '#0040A8', sort: 1 }, { id: 'wla', name: 'Weightlifting Academy', accent: '#C9A227', sort: 2 }],
        profiles, class_types: types, template, assignments: [], workouts: [],
      };
    }

    const pub = (p) => { const { pin, invite_code, ...rest } = p; return rest; };

    return {
      demo: true,
      loginProfiles: () => wait(db.profiles.filter((p) => p.active)
        .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'admin' ? -1 : 1))
        .map((p) => ({ id: p.id, name: p.name, color: p.color, photo_url: p.photo_url, has_account: p.has_account, role: p.role }))),
      async signIn(id, pin) {
        const p = db.profiles.find((x) => x.id === id && x.active);
        if (!p || !p.has_account || p.pin !== pin) throw new Error('Contraseña / PIN incorrecto');
        setSession(id);
      },
      async inviteCheck(code) {
        const p = db.profiles.find((x) => x.invite_code && x.invite_code === code.trim().toUpperCase() && x.active && !x.has_account);
        return p ? { id: p.id, name: p.name } : null;
      },
      async firstAccess(code, email, pin) {
        const p = db.profiles.find((x) => x.invite_code && x.invite_code === code.trim().toUpperCase() && x.active && !x.has_account);
        if (!p) throw new Error('Código de invitación no válido');
        Object.assign(p, { has_account: true, pin, email, invite_code: null }); save(); setSession(p.id);
      },
      async signOut() { setSession(null); },
      currentProfile: () => wait(me() ? pub(me()) : null),
      centers: () => wait(db.centers),
      profiles: () => wait(db.profiles.map(pub).sort((a, b) => a.name.localeCompare(b.name))),
      async createProfile(p) {
        needAdmin();
        const row = { id: uid(), name: p.name, color: p.color, role: p.role, active: true, centers: p.centers, email: null,
          photo_url: null, has_account: false, pin: null, invite_code: Math.random().toString(16).slice(2, 10).toUpperCase() };
        db.profiles.push(row); save(); return pub(row);
      },
      async updateProfile(id, patch) { needAdmin(); Object.assign(db.profiles.find((p) => p.id === id), patch); save(); },
      async setProfileCenters(id, centers) { needAdmin(); db.profiles.find((p) => p.id === id).centers = centers; save(); },
      async inviteCodes() { needAdmin(); const m = {}; db.profiles.forEach((p) => (m[p.id] = p.invite_code)); return m; },
      async resetAccess(id) {
        needAdmin(); if (id === session) throw new Error('No puedes restablecer tu propio acceso');
        const p = db.profiles.find((x) => x.id === id);
        Object.assign(p, { has_account: false, pin: null, email: null, invite_code: Math.random().toString(16).slice(2, 10).toUpperCase() });
        save(); return p.invite_code;
      },
      async updateMyProfile(patch) { Object.assign(me(), { color: patch.color || me().color, photo_url: patch.photo_url || null }); save(); },
      async changePin(pin) { me().pin = pin; save(); },
      classTypes: (c) => wait(hasCenter(c) ? db.class_types.filter((t) => t.center_id === c).sort((a, b) => a.sort - b.sort) : []),
      async saveClassType(t) {
        needAdmin();
        if (t.id) Object.assign(db.class_types.find((x) => x.id === t.id), { name: t.name, color: t.color, active: t.active });
        else db.class_types.push({ id: uid(), center_id: t.center_id, name: t.name, color: t.color, sort: 99, active: true });
        save();
      },
      template: (c) => wait(hasCenter(c) ? db.template.filter((s) => s.center_id === c) : []),
      async addTemplateSlot(s) {
        needAdmin();
        if (db.template.some((x) => x.center_id === s.center_id && x.weekday === s.weekday && x.start_time === s.start_time)) throw new Error('Ya hay una clase a esa hora');
        db.template.push(Object.assign({ id: uid() }, s)); save();
      },
      async deleteTemplateSlot(id) { needAdmin(); db.template = db.template.filter((s) => s.id !== id); save(); },
      assignments: ({ center, from, to }) => wait(db.assignments.filter((a) => (!center || a.center_id === center) && hasCenter(a.center_id) && a.date >= from && a.date <= to)),
      async upsertAssignments(rows) {
        needAdmin();
        rows.forEach((r) => {
          const ex = db.assignments.find((a) => a.center_id === r.center_id && a.date === r.date && a.start_time === r.start_time);
          if (ex) Object.assign(ex, r); else db.assignments.push(Object.assign({ id: uid() }, r));
        });
        save();
      },
      workouts: (c, from, to) => wait(db.workouts.filter((w) => w.center_id === c && hasCenter(c) && w.date >= from && w.date <= to && (w.published || isAdmin()))),
      async saveWorkout(w) {
        needAdmin();
        const ex = db.workouts.find((x) => x.center_id === w.center_id && x.date === w.date && x.class_type_id === w.class_type_id);
        const row = Object.assign({}, w, { published_at: w.published ? new Date().toISOString() : null, updated_at: new Date().toISOString() });
        if (ex) Object.assign(ex, row); else db.workouts.push(Object.assign({ id: uid() }, row));
        save();
      },
      // ----- fase 2
      async deleteAssignment(c, d, st) { needAdmin(); db.assignments = db.assignments.filter((a) => !(a.center_id === c && a.date === d && a.start_time === st)); save(); },
      async deleteAssignmentsOfDay(c, d) { needAdmin(); db.assignments = db.assignments.filter((a) => !(a.center_id === c && a.date === d)); save(); },
      specialDays: ({ center, from, to }) => wait((db.special_days || []).filter((x) => (!center || x.center_id === center) && hasCenter(x.center_id) && x.date >= from && x.date <= to)),
      async setSpecialDay(d) {
        needAdmin(); db.special_days = (db.special_days || []).filter((x) => !(x.center_id === d.center_id && x.date === d.date));
        db.special_days.push(Object.assign({ created_at: new Date().toISOString() }, d)); save();
      },
      async clearSpecialDay(c, d) { needAdmin(); db.special_days = (db.special_days || []).filter((x) => !(x.center_id === c && x.date === d)); save(); },
      comments: (wid) => wait((db.comments || []).filter((c) => c.workout_id === wid).sort((a, b) => a.created_at.localeCompare(b.created_at))),
      async addComment(wid, author, body) { (db.comments = db.comments || []).push({ id: uid(), workout_id: wid, author_id: author, body, created_at: new Date().toISOString() }); save(); },
      async updateComment(id, body) { const c = db.comments.find((x) => x.id === id); if (c.author_id !== session) throw new Error('Solo puedes editar tus comentarios'); Object.assign(c, { body, updated_at: new Date().toISOString() }); save(); },
      async deleteComment(id) { const c = db.comments.find((x) => x.id === id); if (c.author_id !== session) throw new Error('Solo puedes borrar tus comentarios'); db.comments = db.comments.filter((x) => x.id !== id); save(); },
      incidents: (c) => wait((db.incidents || []).filter((i) => i.center_id === c && hasCenter(c)).sort((a, b) => b.created_at.localeCompare(a.created_at))),
      async createIncident(inc, photo) {
        let photo_path = null;
        if (photo) photo_path = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(photo); });
        (db.incidents = db.incidents || []).push(Object.assign({ id: uid(), created_at: new Date().toISOString(), status: 'open' }, inc, { photo_path })); save();
      },
      async updateIncident(id, patch) { needAdmin(); Object.assign(db.incidents.find((i) => i.id === id), patch); save(); },
      photoUrl: async (p) => p,
      resetDemo() { localStorage.removeItem(KEY); setSession(null); },
    };
  }

  window.API = cfg.SUPABASE_URL && cfg.SUPABASE_KEY && window.supabase ? supabaseApi() : demoApi();
})();
