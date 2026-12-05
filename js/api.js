/* Capa de datos: Supabase (real) o Demo (localStorage). Misma interfaz. */
(function () {
  const cfg = window.APP_CONFIG || {};
  const t5 = (t) => (t || '').slice(0, 5);
  const normSlot = (r) => r && Object.assign({}, r, { start_time: t5(r.start_time), end_time: t5(r.end_time) });

  // Forma común de una competición: tandas con sus participantes
  function shapeComp(c, groups, entries) {
    const gs = groups.map((g) => ({ id: g.id, name: g.name, date: g.date || null, weigh_in: t5(g.weigh_in) || null, start_time: t5(g.start_time) || null,
      athletes: entries.filter((e) => e.group_id === g.id).map((e) => e.profile_id) }))
      .sort((a, b) => ((a.date || c.date) + (a.start_time || '99')).localeCompare((b.date || c.date) + (b.start_time || '99')) || a.name.localeCompare(b.name));
    const groupOf = {}; entries.forEach((e) => (groupOf[e.profile_id] = e.group_id || null));
    const out = Object.assign({}, c, { season: c.season || +String(c.date).slice(0, 4), groups: gs, athletes: entries.map((e) => e.profile_id), groupOf });
    delete out.competition_groups; delete out.competition_athletes; delete out.entries;
    return out;
  }

  // ---------------------------------------------------------------- SUPABASE
  function supabaseApi() {
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);
    const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
    const rpc = async (fn, args) => ok(await sb.rpc(fn, args || {}));

    // Columnas visibles de los perfiles (el email de los demás no se puede leer)
    const PCOLS = 'id, name, color, role, active, user_id, photo_url, created_at, sex, category';
    async function profilesWithCenters(filter) {
      let q = sb.from('profiles').select(PCOLS + ', profile_centers(center_id)').order('name');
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
        return Object.assign(list[0], { email: data.session.user.email });
      },
      async centers() { return ok(await sb.from('centers').select('*').order('sort')); },
      profiles: () => profilesWithCenters(),
      async createProfile(p) {
        const row = ok(await sb.from('profiles').insert({ name: p.name, color: p.color, role: p.role }).select(PCOLS).single());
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
      editMyIncident: (id, x) => rpc('edit_my_incident', { p_id: id, p_title: x.title, p_description: x.description, p_priority: x.priority, p_category: x.category, p_private: x.private }),
      async deleteIncident(i) {
        ok(await sb.from('incidents').delete().eq('id', i.id));
        if (i.photo_path) await sb.storage.from('incidencias').remove([i.photo_path]);
      },
      async photoUrl(path) {
        const r = await sb.storage.from('incidencias').createSignedUrl(path, 3600);
        return r.error ? null : r.data.signedUrl;
      },

      // ----- fase 3
      updateMyAthlete: (a) => rpc('update_my_athlete', { p_sex: a.sex || null, p_category: a.category || null }),
      async athleteStats(profileId) {
        let q = sb.from('athlete_stats').select('*');
        if (profileId) q = q.eq('profile_id', profileId);
        return ok(await q);
      },
      async saveAthleteStats(profileId, st) {
        ok(await sb.from('athlete_stats').upsert({ profile_id: profileId, bodyweight: st.bodyweight, snatch_rm: st.snatch_rm, cj_rm: st.cj_rm, updated_at: new Date().toISOString() }, { onConflict: 'profile_id' }));
      },
      async athleteLog(profileId) { return ok(await sb.from('athlete_log').select('*').eq('profile_id', profileId).order('created_at', { ascending: false })); },
      async deleteAthleteLog(id) { ok(await sb.from('athlete_log').delete().eq('id', id)); },
      async clubDays(from, to) { return ok(await sb.from('club_days').select('*').gte('date', from).lte('date', to)); },
      async saveClubDay(d) {
        ok(await sb.from('club_days').upsert({ date: d.date, extra: d.extra, notes: d.notes, published: d.published,
          published_at: d.published ? new Date().toISOString() : null, updated_at: new Date().toISOString(), updated_by: d.updated_by }, { onConflict: 'date' }));
      },
      async clubComments(date) { return ok(await sb.from('club_comments').select('*').eq('date', date).order('created_at')); },
      async addClubComment(date, authorId, body, visibility) { ok(await sb.from('club_comments').insert({ date, author_id: authorId, body, visibility })); },
      async updateClubComment(id, body) { ok(await sb.from('club_comments').update({ body, updated_at: new Date().toISOString() }).eq('id', id)); },
      async deleteClubComment(id) { ok(await sb.from('club_comments').delete().eq('id', id)); },
      async competitions() {
        return ok(await sb.from('competitions').select('*, competition_groups(*), competition_athletes(profile_id, group_id)').order('date'))
          .map((c) => shapeComp(c, c.competition_groups || [], c.competition_athletes || []));
      },
      async saveCompetition(c) {
        const row = { date: c.date, season: c.season, name: c.name, kind: c.kind || null, location: c.location || null, notes: c.notes || null };
        let id = c.id;
        if (id) ok(await sb.from('competitions').update(row).eq('id', id));
        else id = ok(await sb.from('competitions').insert(Object.assign(row, { created_by: c.created_by })).select('id').single()).id;
        return id;
      },
      async saveGroup(g, athletes) {
        const row = { competition_id: g.competition_id, name: g.name, date: g.date || null, weigh_in: g.weigh_in || null, start_time: g.start_time || null };
        let id = g.id;
        if (id) ok(await sb.from('competition_groups').update(row).eq('id', id));
        else id = ok(await sb.from('competition_groups').insert(row).select('id').single()).id;
        ok(await sb.from('competition_athletes').delete().eq('group_id', id));
        if (athletes.length) {
          ok(await sb.from('competition_athletes').delete().eq('competition_id', g.competition_id).is('group_id', null).in('profile_id', athletes));
          ok(await sb.from('competition_athletes').insert(athletes.map((p) => ({ competition_id: g.competition_id, profile_id: p, group_id: id }))));
        }
        return id;
      },
      async deleteGroup(id) { ok(await sb.from('competition_groups').delete().eq('id', id)); },
      async deleteCompetition(id) { ok(await sb.from('competitions').delete().eq('id', id)); },
      async results(profileId) {
        let q = sb.from('competition_results').select('*');
        if (profileId) q = q.eq('profile_id', profileId);
        return ok(await q);
      },
      async saveResult(compId, profileId, attempts) {
        ok(await sb.from('competition_results').upsert({ competition_id: compId, profile_id: profileId, attempts, updated_at: new Date().toISOString() }, { onConflict: 'competition_id,profile_id' }));
      },
      async notifications() { return ok(await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(100)); },
      async unreadCount() {
        const [r, a] = await Promise.all([sb.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null), sb.rpc('my_announcements')]);
        return (r.error ? 0 : r.count || 0) + (a.error ? 0 : (a.data || []).filter((x) => x.unread).length);
      },
      async markAllRead() {
        ok(await sb.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null));
        await rpc('mark_announcements', { p_ids: null, p_dismiss: false });
      },
      async markRead(id) { ok(await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id)); },
      async deleteAllNotifications() {
        ok(await sb.from('notifications').delete().not('id', 'is', null));
        await rpc('mark_announcements', { p_ids: null, p_dismiss: true });
      },
      // ----- avisos del club
      myAnnouncements: () => rpc('my_announcements'),
      markAnnouncements: (ids, dismiss) => rpc('mark_announcements', { p_ids: ids, p_dismiss: !!dismiss }),
      async announcements() {
        const l = ok(await sb.from('announcements').select('*, announcement_recipients(profile_id, read_at, dismissed_at)').order('created_at', { ascending: false }));
        return l.map((a) => Object.assign(a, { recipients: a.announcement_recipients || [] }));
      },
      async saveAnnouncement(a, ids) {
        let id = a.id;
        const row = { title: a.title, body: a.body || null, to_all: !!a.to_all };
        if (id) ok(await sb.from('announcements').update(row).eq('id', id));
        else id = ok(await sb.from('announcements').insert(Object.assign(row, { duration: a.duration, created_by: a.created_by })).select('id').single()).id;
        const cur = a.id ? ok(await sb.from('announcement_recipients').select('profile_id').eq('announcement_id', id)).map((r) => r.profile_id) : [];
        const add = ids.filter((x) => !cur.includes(x)), del = cur.filter((x) => !ids.includes(x));
        if (add.length) ok(await sb.from('announcement_recipients').insert(add.map((p) => ({ announcement_id: id, profile_id: p }))));
        if (del.length) ok(await sb.from('announcement_recipients').delete().eq('announcement_id', id).in('profile_id', del));
      },
      async closeAnnouncement(id, by) { ok(await sb.from('announcements').update({ closed_at: by ? new Date().toISOString() : null, closed_by: by || null }).eq('id', id)); },
      async deleteAnnouncement(id) { ok(await sb.from('announcements').delete().eq('id', id)); },
      // ----- eliminar un perfil desactivado (admins)
      async deleteProfile(id) {
        const photos = await rpc('admin_delete_profile', { p_profile: id });
        try { if (photos && photos.length) await sb.storage.from('incidencias').remove(photos); } catch (e) { /* ya no se ve */ }
        try { const l = await sb.storage.from('avatares').list(id); if (l.data && l.data.length) await sb.storage.from('avatares').remove(l.data.map((f) => `${id}/${f.name}`)); } catch (e) { /* nada */ }
      },
      // ----- ficha pública de los entrenadores (admins)
      coachProfiles: async () => ok(await sb.from('coach_profiles').select('*')),
      async saveCoachProfile(c) { ok(await sb.from('coach_profiles').upsert(Object.assign({}, c, { updated_at: new Date().toISOString() }))); },
      // ----- elogios
      async complimentsEnabled() { const r = ok(await sb.from('app_settings').select('compliments_enabled').eq('id', 1).maybeSingle()); return r ? r.compliments_enabled : false; },
      async setComplimentsEnabled(on) { ok(await sb.from('app_settings').update({ compliments_enabled: !!on }).eq('id', 1)); },
      async compliments() { return ok(await sb.from('compliments').select('*').order('sort').order('created_at')); },
      async saveCompliment(c) {
        const row = { text: c.text.trim(), text_f: (c.text_f || '').trim() || null, sort: c.sort || 0 };
        if (c.id) ok(await sb.from('compliments').update(row).eq('id', c.id)); else ok(await sb.from('compliments').insert(row));
      },
      async deleteCompliment(id) { ok(await sb.from('compliments').delete().eq('id', id)); },
      async mySentToday() {
        const since = new Date(Date.now() - 24 * 3600e3).toISOString();
        return ok(await sb.from('compliment_sends').select('to_id').gt('created_at', since)).map((r) => r.to_id);
      },
      sendCompliment: (to, id) => rpc('send_compliment', { p_to: to, p_compliment: id }),
      // ----- foto y nombre
      async uploadAvatar(profileId, blob) {
        const path = `${profileId}/${Date.now()}.jpg`;
        const up = await sb.storage.from('avatares').upload(path, blob, { contentType: 'image/jpeg' });
        if (up.error) throw new Error('No se pudo subir la foto: ' + up.error.message);
        return sb.storage.from('avatares').getPublicUrl(path).data.publicUrl;
      },
      updateMyName: (name) => rpc('update_my_name', { p_name: name }),
      async deleteAvatar(url) {
        const m = /\/avatares\/(.+)$/.exec(url || '');
        if (m) await sb.storage.from('avatares').remove([decodeURIComponent(m[1])]);
      },
    };
  }

  // ---------------------------------------------------------------- DEMO
  function demoApi() {
    const KEY = 'wa_demo_v4';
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
    const canSee = (c) => hasCenter(c) || (c === 'wla' && hasCenter('club'));
    const nowIso = () => new Date().toISOString();
    const notifyAdmins = (n) => { db.notifications = db.notifications || []; db.profiles.filter((p) => p.role === 'admin' && p.active && p.id !== n.actor_id).forEach((p) => db.notifications.push(Object.assign({ id: uid(), profile_id: p.id, kind: 'comment', private: false, created_at: nowIso(), read_at: null }, n))); };
    const compData = () => {
      if (!db.comp) db.comp = { enabled: true, sends: [], list: [
        { id: uid(), text: 'Estás más fuerte que la radio de un sordo.', text_f: null, sort: 1, created_at: nowIso() },
        { id: uid(), text: '¡Qué bonito lo haces, amigo!', text_f: '¡Qué bonito lo haces, amiga!', sort: 2, created_at: nowIso() }] };
      return db.comp;
    };
    const annList = () => (db.ann = db.ann || []);
    const annActive = (a) => !a.closed_at && (!a.expires_at || a.expires_at > nowIso());
    const myAnn = () => annList().map((a) => { const r = a.recipients.find((x) => x.profile_id === session && !x.dismissed_at); if (!r) return null;
      const active = annActive(a); return { id: a.id, title: a.title, body: a.body, duration: a.duration, expires_at: a.expires_at, created_by: a.created_by, created_at: a.created_at, closed_at: a.closed_at, read_at: r.read_at, active, unread: (a.duration !== 'normal' && active) || !r.read_at }; })
      .filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const markAnn = (ids, dismiss) => annList().forEach((a) => { if (ids && !ids.includes(a.id)) return; const r = a.recipients.find((x) => x.profile_id === session); if (!r) return;
      if (dismiss && a.duration !== 'normal' && annActive(a)) return; r.read_at = r.read_at || nowIso(); if (dismiss) r.dismissed_at = nowIso(); });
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
        Object.assign(P('Carla', '#D81B60', 'athlete', ['club'], '123456'), { sex: 'F', category: '61' }),
        Object.assign(P('Iván', '#3949AB', 'athlete', ['club'], '123456'), { sex: 'M', category: '75' }),
        P('Sara', '#00897B', 'athlete', ['club'], null, 'DEMO5678'),
      ];
      const carla = profiles[6], ivan = profiles[7];
      const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
      const athlete_stats = [
        { profile_id: carla.id, bodyweight: 60.4, snatch_rm: 62, cj_rm: 78, updated_at: ago(3) },
        { profile_id: ivan.id, bodyweight: 74.1, snatch_rm: 105, cj_rm: 130, updated_at: ago(10) },
      ];
      const athlete_log = [
        { id: uid(), profile_id: carla.id, field: 'snatch_rm', old_value: 60, new_value: 62, created_at: ago(3) },
        { id: uid(), profile_id: carla.id, field: 'bodyweight', old_value: 61.2, new_value: 60.4, created_at: ago(12) },
        { id: uid(), profile_id: ivan.id, field: 'cj_rm', old_value: 127, new_value: 130, created_at: ago(10) },
      ];
      const dd = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
      const competitions = [
        { id: uid(), date: dd(-20), name: 'Open de Madrid', kind: 'Autonómico', location: 'Madrid', notes: '', created_at: ago(40) },
        { id: uid(), date: dd(24), name: 'Campeonato de España Sub-23', kind: 'Nacional', location: 'Gijón', notes: 'Traed el DNI', created_at: ago(5) },
      ];
      competitions.forEach((c) => (c.season = +c.date.slice(0, 4)));
      const g1 = uid(), g2 = uid(), g3 = uid();
      competitions[0].groups = [{ id: g1, name: 'Tanda 1 chicas', date: null, weigh_in: '08:00', start_time: '10:00' }, { id: g2, name: 'Tanda 2 chicos', date: null, weigh_in: '10:00', start_time: '12:00' }];
      competitions[0].entries = [{ profile_id: carla.id, group_id: g1 }, { profile_id: ivan.id, group_id: g2 }];
      competitions[1].groups = [{ id: g3, name: 'Tanda B chicos -75', date: null, weigh_in: '07:30', start_time: '09:30' }];
      competitions[1].entries = [{ profile_id: ivan.id, group_id: g3 }];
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
        centers: [{ id: 'wa', name: 'WA Training Center', accent: '#0040A8', sort: 1 }, { id: 'wla', name: 'Weightlifting Academy', accent: '#C9A227', sort: 2 },
          { id: 'club', name: 'Club competición Weightlifting Academy', accent: '#00676A', sort: 3 }],
        profiles, class_types: types, template, assignments: [], workouts: [],
        athlete_stats, athlete_log, competitions, results: [], club_days: [], club_comments: [], notifications: [],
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
      async updateMyProfile(patch) { Object.assign(me(), { color: patch.color || me().color, photo_url: patch.photo_url || null }); try { save(); } catch (e) {} },
      async changePin(pin) { me().pin = pin; save(); },
      classTypes: (c) => wait(canSee(c) ? db.class_types.filter((t) => t.center_id === c).sort((a, b) => a.sort - b.sort) : []),
      async saveClassType(t) {
        needAdmin();
        if (t.id) Object.assign(db.class_types.find((x) => x.id === t.id), { name: t.name, color: t.color, active: t.active });
        else db.class_types.push({ id: uid(), center_id: t.center_id, name: t.name, color: t.color, sort: 99, active: true });
        save();
      },
      template: (c) => wait(canSee(c) ? db.template.filter((s) => s.center_id === c) : []),
      async addTemplateSlot(s) {
        needAdmin();
        if (db.template.some((x) => x.center_id === s.center_id && x.weekday === s.weekday && x.start_time === s.start_time)) throw new Error('Ya hay una clase a esa hora');
        db.template.push(Object.assign({ id: uid() }, s)); save();
      },
      async deleteTemplateSlot(id) { needAdmin(); db.template = db.template.filter((s) => s.id !== id); save(); },
      assignments: ({ center, from, to }) => wait(db.assignments.filter((a) => (!center || a.center_id === center) && canSee(a.center_id) && a.date >= from && a.date <= to)),
      async upsertAssignments(rows) {
        needAdmin();
        rows.forEach((r) => {
          const ex = db.assignments.find((a) => a.center_id === r.center_id && a.date === r.date && a.start_time === r.start_time);
          if (ex) Object.assign(ex, r); else db.assignments.push(Object.assign({ id: uid() }, r));
        });
        save();
      },
      workouts: (c, from, to) => wait(db.workouts.filter((w) => w.center_id === c && canSee(c) && w.date >= from && w.date <= to && (w.published || isAdmin()))),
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
      specialDays: ({ center, from, to }) => wait((db.special_days || []).filter((x) => (!center || x.center_id === center) && canSee(x.center_id) && x.date >= from && x.date <= to)),
      async setSpecialDay(d) {
        needAdmin(); db.special_days = (db.special_days || []).filter((x) => !(x.center_id === d.center_id && x.date === d.date));
        db.special_days.push(Object.assign({ created_at: new Date().toISOString() }, d)); save();
      },
      async clearSpecialDay(c, d) { needAdmin(); db.special_days = (db.special_days || []).filter((x) => !(x.center_id === c && x.date === d)); save(); },
      comments: (wid) => wait((db.comments || []).filter((c) => c.workout_id === wid).sort((a, b) => a.created_at.localeCompare(b.created_at))),
      async addComment(wid, author, body) {
        const w = db.workouts.find((x) => x.id === wid);
        if (!w || !hasCenter(w.center_id)) throw new Error('No puedes comentar este entreno');
        (db.comments = db.comments || []).push({ id: uid(), workout_id: wid, author_id: author, body, created_at: nowIso() });
        const t = db.class_types.find((x) => x.id === w.class_type_id);
        notifyAdmins({ actor_id: author, label: t ? t.name : '', body, center_id: w.center_id, date: w.date, ref: w.class_type_id });
        save();
      },
      async updateComment(id, body) { const c = db.comments.find((x) => x.id === id); if (c.author_id !== session) throw new Error('Solo puedes editar tus comentarios'); Object.assign(c, { body, updated_at: new Date().toISOString() }); save(); },
      async deleteComment(id) { const c = db.comments.find((x) => x.id === id); if (c.author_id !== session) throw new Error('Solo puedes borrar tus comentarios'); db.comments = db.comments.filter((x) => x.id !== id); save(); },
      incidents: (c) => wait((db.incidents || []).filter((i) => i.center_id === c && hasCenter(c) && (!i.private || i.created_by === session || isAdmin())).sort((a, b) => b.created_at.localeCompare(a.created_at))),
      async createIncident(inc, photo) {
        let photo_path = null;
        if (photo) photo_path = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(photo); });
        const row = Object.assign({ id: uid(), created_at: new Date().toISOString(), status: 'open' }, inc, { photo_path });
        (db.incidents = db.incidents || []).push(row);
        if (row.center_id === 'club') notifyAdmins({ kind: 'message', actor_id: row.created_by, label: row.title, body: row.description, center_id: 'club', ref: row.id, private: !!row.private });
        save();
      },
      async updateIncident(id, patch) { needAdmin(); Object.assign(db.incidents.find((i) => i.id === id), patch); save(); },
      async editMyIncident(id, x) {
        const i = db.incidents.find((y) => y.id === id);
        if (!i || i.created_by !== session) throw new Error('Solo puedes editar tus mensajes');
        if (i.status !== 'open') throw new Error('Este mensaje ya está cerrado');
        if (!(x.title || '').trim()) throw new Error('Escribe un título');
        Object.assign(i, { title: x.title.trim(), description: (x.description || '').trim() || null, priority: x.priority, edited_at: nowIso() });
        if (i.center_id === 'club') Object.assign(i, { category: x.category, private: !!x.private });
        db.notifications.filter((n) => n.kind === 'message' && n.ref === id).forEach((n) => Object.assign(n, { label: i.title, body: i.description, private: !!i.private }));
        save();
      },
      async deleteIncident(i) { needAdmin(); db.incidents = db.incidents.filter((x) => x.id !== i.id); db.notifications = db.notifications.filter((n) => !(n.kind === 'message' && n.ref === i.id)); save(); },
      photoUrl: async (p) => p,
      // ----- fase 3
      async updateMyAthlete(a) { Object.assign(me(), { sex: a.sex || null, category: a.category || null }); save(); },
      athleteStats: (pid) => wait(db.athlete_stats.filter((x) => (!pid || x.profile_id === pid) && (isAdmin() || x.profile_id === session))),
      async saveAthleteStats(pid, st) {
        if (!isAdmin() && pid !== session) throw new Error('No permitido');
        let ex = db.athlete_stats.find((x) => x.profile_id === pid);
        const o = ex ? Object.assign({}, ex) : {};
        if (!ex) db.athlete_stats.push((ex = { profile_id: pid }));
        Object.assign(ex, { bodyweight: st.bodyweight, snatch_rm: st.snatch_rm, cj_rm: st.cj_rm, updated_at: nowIso() });
        ['bodyweight', 'snatch_rm', 'cj_rm'].forEach((f) => { if (ex[f] != null && ex[f] !== o[f]) db.athlete_log.push({ id: uid(), profile_id: pid, field: f, old_value: o[f] == null ? null : o[f], new_value: ex[f], changed_by: session, created_at: nowIso() }); });
        save();
      },
      athleteLog: (pid) => wait(db.athlete_log.filter((x) => x.profile_id === pid && (isAdmin() || pid === session)).sort((a, b) => b.created_at.localeCompare(a.created_at))),
      async deleteAthleteLog(id) { db.athlete_log = db.athlete_log.filter((x) => !(x.id === id && (isAdmin() || x.profile_id === session))); save(); },
      clubDays: (from, to) => wait(db.club_days.filter((d) => d.date >= from && d.date <= to && (isAdmin() || (d.published && hasCenter('club'))))),
      async saveClubDay(d) {
        needAdmin(); const ex = db.club_days.find((x) => x.date === d.date);
        const row = { date: d.date, extra: d.extra, notes: d.notes, published: d.published, published_at: d.published ? nowIso() : null, updated_at: nowIso(), updated_by: d.updated_by };
        if (ex) Object.assign(ex, row); else db.club_days.push(row); save();
      },
      clubComments: (date) => wait(db.club_comments.filter((c) => c.date === date && (isAdmin() || c.author_id === session || (c.visibility === 'public' && hasCenter('club')))).sort((a, b) => a.created_at.localeCompare(b.created_at))),
      async addClubComment(date, author, body, visibility) {
        if (!hasCenter('club')) throw new Error('No permitido');
        db.club_comments.push({ id: uid(), date, author_id: author, body, visibility, created_at: nowIso() });
        notifyAdmins({ actor_id: author, label: 'Entreno del club', body, center_id: 'club', date, private: visibility === 'private' });
        save();
      },
      async updateClubComment(id, body) { const c = db.club_comments.find((x) => x.id === id); if (c.author_id !== session) throw new Error('Solo puedes editar tus comentarios'); Object.assign(c, { body, updated_at: nowIso() }); save(); },
      async deleteClubComment(id) { const c = db.club_comments.find((x) => x.id === id); if (c.author_id !== session) throw new Error('Solo puedes borrar tus comentarios'); db.club_comments = db.club_comments.filter((x) => x.id !== id); save(); },
      competitions: () => wait(hasCenter('club') ? db.competitions.slice().sort((a, b) => a.date.localeCompare(b.date)).map((c) => shapeComp(c, c.groups || [], c.entries || [])) : []),
      async saveCompetition(c) {
        needAdmin();
        const row = { date: c.date, season: c.season, name: c.name, kind: c.kind || null, location: c.location || null, notes: c.notes || null };
        if (c.id) { Object.assign(db.competitions.find((x) => x.id === c.id), row); save(); return c.id; }
        const id = uid(); db.competitions.push(Object.assign({ id, created_by: c.created_by, created_at: nowIso(), groups: [], entries: [] }, row)); save(); return id;
      },
      async saveGroup(g, athletes) {
        needAdmin();
        const c = db.competitions.find((x) => x.id === g.competition_id);
        const row = { name: g.name, date: g.date || null, weigh_in: g.weigh_in || null, start_time: g.start_time || null };
        let id = g.id;
        if (id) Object.assign(c.groups.find((x) => x.id === id), row); else { id = uid(); c.groups.push(Object.assign({ id }, row)); }
        const others = c.entries.filter((e) => e.group_id && e.group_id !== id && athletes.includes(e.profile_id));
        if (others.length) throw new Error('Un atleta ya está en otra tanda de esta competición');
        c.entries = c.entries.filter((e) => e.group_id !== id && !athletes.includes(e.profile_id)).concat(athletes.map((p) => ({ profile_id: p, group_id: id })));
        save(); return id;
      },
      async deleteGroup(id) {
        needAdmin(); const c = db.competitions.find((x) => (x.groups || []).some((g) => g.id === id));
        c.groups = c.groups.filter((g) => g.id !== id); c.entries = c.entries.filter((e) => e.group_id !== id); save();
      },
      async deleteCompetition(id) { needAdmin(); db.competitions = db.competitions.filter((x) => x.id !== id); db.results = db.results.filter((r) => r.competition_id !== id); save(); },
      results: (pid) => wait(db.results.filter((r) => (!pid || r.profile_id === pid) && (isAdmin() || r.profile_id === session))),
      async saveResult(cid, pid, attempts) {
        const c = db.competitions.find((x) => x.id === cid);
        const e = c && (c.entries || []).find((x) => x.profile_id === pid); const g = e && (c.groups || []).find((x) => x.id === e.group_id);
        const t = new Date(); const td = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
        if (!isAdmin() && !(pid === session && e && ((g && g.date) || c.date) <= td)) throw new Error('Todavía no puedes poner resultados de esta competición');
        const ex = db.results.find((r) => r.competition_id === cid && r.profile_id === pid);
        if (ex) Object.assign(ex, { attempts, updated_at: nowIso() }); else db.results.push({ competition_id: cid, profile_id: pid, attempts, updated_at: nowIso() });
        save();
      },
      notifications: () => wait(db.notifications.filter((n) => n.profile_id === session).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100)),
      unreadCount: async () => db.notifications.filter((n) => n.profile_id === session && !n.read_at).length + myAnn().filter((a) => a.unread).length,
      async markAllRead() { db.notifications.forEach((n) => { if (n.profile_id === session && !n.read_at) n.read_at = nowIso(); }); markAnn(null, false); save(); },
      async markRead(id) { const n = db.notifications.find((x) => x.id === id && x.profile_id === session); if (n) n.read_at = nowIso(); save(); },
      async deleteAllNotifications() { db.notifications = db.notifications.filter((n) => n.profile_id !== session); markAnn(null, true); save(); },
      // ----- avisos del club
      myAnnouncements: () => wait(myAnn()),
      async markAnnouncements(ids, dismiss) { markAnn(ids, dismiss); save(); },
      announcements: () => { needAdmin(); return wait(annList().slice().sort((a, b) => b.created_at.localeCompare(a.created_at))); },
      async saveAnnouncement(a, ids) {
        needAdmin(); let x = a.id && annList().find((y) => y.id === a.id);
        if (!x) {
          const c = nowIso(); const add = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 }[a.duration];
          x = { id: uid(), duration: a.duration, created_by: a.created_by, created_at: c, expires_at: add ? new Date(Date.now() + add).toISOString() : null, closed_at: null, closed_by: null, recipients: [] };
          annList().push(x);
        }
        Object.assign(x, { title: a.title, body: a.body || null, to_all: !!a.to_all });
        x.recipients = x.recipients.filter((r) => ids.includes(r.profile_id));
        ids.forEach((p) => { if (!x.recipients.some((r) => r.profile_id === p)) x.recipients.push({ profile_id: p, read_at: null, dismissed_at: null }); });
        save();
      },
      async closeAnnouncement(id, by) { needAdmin(); Object.assign(annList().find((y) => y.id === id), { closed_at: by ? nowIso() : null, closed_by: by || null }); save(); },
      async deleteAnnouncement(id) { needAdmin(); db.ann = annList().filter((y) => y.id !== id); save(); },
      // ----- eliminar un perfil desactivado (admins)
      async deleteProfile(id) {
        needAdmin(); const p = db.profiles.find((x) => x.id === id);
        if (!p) throw new Error('Ese perfil no existe'); if (p.role === 'admin') throw new Error('No se puede eliminar a un admin'); if (p.active) throw new Error('Primero hay que desactivarlo');
        db.profiles = db.profiles.filter((x) => x.id !== id);
        ['athlete_stats', 'athlete_log', 'results', 'notifications'].forEach((k) => { db[k] = (db[k] || []).filter((x) => x.profile_id !== id && x.actor_id !== id); });
        db.club_comments = (db.club_comments || []).filter((x) => x.author_id !== id);
        db.incidents = (db.incidents || []).filter((x) => x.created_by !== id);
        (db.competitions || []).forEach((c) => { c.entries = (c.entries || []).filter((e) => e.profile_id !== id); if (c.athletes) c.athletes = c.athletes.filter((x) => x !== id); });
        db.assignments.forEach((a) => { if (a.coach_id === id) a.coach_id = null; });
        save();
      },
      // ----- ficha pública de los entrenadores (admins)
      coachProfiles: () => wait(db.coach_profiles || []),
      async saveCoachProfile(c) {
        needAdmin(); if (c.profile_id !== session) throw new Error('Solo tu ficha');
        db.coach_profiles = (db.coach_profiles || []).filter((x) => x.profile_id !== session).concat([Object.assign({}, c, { updated_at: nowIso() })]); save();
      },
      // ----- elogios
      complimentsEnabled: async () => compData().enabled,
      async setComplimentsEnabled(on) { needAdmin(); compData().enabled = !!on; save(); },
      compliments: () => wait(compData().list.slice().sort((a, b) => a.sort - b.sort)),
      async saveCompliment(c) {
        needAdmin(); const d = compData();
        const row = { text: c.text.trim(), text_f: (c.text_f || '').trim() || null, sort: c.sort || 0 };
        if (!row.text) throw new Error('Escribe el elogio');
        if (c.id) Object.assign(d.list.find((x) => x.id === c.id), row);
        else d.list.push(Object.assign({ id: uid(), created_at: nowIso() }, row));
        save();
      },
      async deleteCompliment(id) { needAdmin(); const d = compData(); d.list = d.list.filter((x) => x.id !== id); save(); },
      mySentToday: async () => compData().sends.filter((x) => x.from_id === session && Date.now() - new Date(x.created_at) < 24 * 3600e3).map((x) => x.to_id),
      async sendCompliment(to, id) {
        const d = compData(); const m = me();
        const clubAth = (p) => p && p.active && p.role !== 'admin' && (p.role === 'athlete' || (p.centers || []).includes('club'));
        if (!d.enabled) throw new Error('Los elogios están desactivados');
        if (!(isAdmin() || clubAth(m))) throw new Error('Solo atletas del club y admins');
        const t = db.profiles.find((p) => p.id === to);
        if (to === session || !(clubAth(t) || (t && t.active && t.role === 'admin'))) throw new Error('No se puede enviar a esta persona');
        if (d.sends.some((x) => x.from_id === session && x.to_id === to && Date.now() - new Date(x.created_at) < 24 * 3600e3)) throw new Error('Solo puedes enviar un elogio cada 24 h a cada atleta');
        const c = d.list.find((x) => x.id === id); if (!c) throw new Error('Ese elogio ya no existe');
        const msg = t.sex === 'F' && (c.text_f || '').trim() ? c.text_f : c.text;
        d.sends.push({ from_id: session, to_id: to, text: msg, created_at: nowIso() });
        db.notifications.push({ id: uid(), profile_id: to, kind: 'compliment', actor_id: session, label: 'Elogio', body: msg, center_id: 'club', private: false, created_at: nowIso(), read_at: null });
        save();
      },
      uploadAvatar: (pid, blob) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }),
      deleteAvatar: async () => {},
      async updateMyName(name) { const n = (name || '').trim(); if (!n || n.length > 40) throw new Error('El nombre debe tener entre 1 y 40 caracteres'); me().name = n; save(); },
      resetDemo() { localStorage.removeItem(KEY); setSession(null); },
    };
  }

  window.API = cfg.SUPABASE_URL && cfg.SUPABASE_KEY && window.supabase ? supabaseApi() : demoApi();
})();
