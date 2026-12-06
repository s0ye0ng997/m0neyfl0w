// 보안: 다른 사이트가 이 화면을 몰래 iframe에 넣어 클릭을 가로채지 못하게(클릭재킹 방지) 화면을 숨기고 원래 주소로 빠져나가요.
(() => { if (window.top === window.self) return; let same = false; try { same = window.top.location.origin === location.origin; } catch {} if (!same) { document.documentElement.style.display = 'none'; try { window.top.location.replace(location.href); } catch {} } })();
  const SUPABASE_URL = 'https://xinlvvuohkhszokaolvc.supabase.co', SUPABASE_KEY = 'sb_publishable_VjRfgnb-pUjfFYjBLfsc0w_28rvF1Ke';
  const PAGE = 50;
  const $ = id => document.getElementById(id);
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  let me = null, page = 0, totalUsers = 0, current = null, searchTimer = null;

  // ---------- 공통 ----------
  const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); } for (const c of kids) if (c != null) n.append(c); return n; };
  const num = n => Number(n || 0).toLocaleString('ko-KR');
  const bytes = b => { b = Number(b || 0); if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(1) + ' KB'; return (b / 1048576).toFixed(2) + ' MB'; };
  const fmtDate = (s, withTime = true) => { if (!s) return '—'; const d = new Date(s); if (isNaN(d)) return '—'; if (d.getFullYear() > 9000) return '영구'; return d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: '2-digit', month: '2-digit', day: '2-digit', ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}) }); };
  const ago = s => { if (!s) return '—'; const m = (Date.now() - new Date(s)) / 60000; if (m < 1) return '방금'; if (m < 60) return Math.floor(m) + '분 전'; if (m < 1440) return Math.floor(m / 60) + '시간 전'; if (m < 43200) return Math.floor(m / 1440) + '일 전'; return fmtDate(s, false); };
  const toast = msg => { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); };
  const show = id => { for (const s of ['gateLoading', 'gateLogin', 'gateDenied', 'gateSetup', 'app']) $(s).hidden = s !== id; };
  const isMissingFn = e => e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(e.message || ''));
  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) { if (error.code === '42501') { show('gateDenied'); } throw error; }
    return data;
  }
  const nameOf = u => u.nickname || (u.email ? u.email.split('@')[0] : '이름 없음');
  function avatar(u) {
    const a = el('div', { class: 'avatar' });
    if (u.avatar_url && /^https:\/\//.test(u.avatar_url)) { const img = el('img', { alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }); img.src = u.avatar_url.replace(/^http:/, 'https:'); img.onerror = () => { img.remove(); a.textContent = nameOf(u).slice(0, 1); }; a.append(img); }
    else a.textContent = nameOf(u).slice(0, 1);
    return a;
  }
  const userCell = u => el('div', { class: 'user' }, avatar(u), el('div', {}, el('b', { text: nameOf(u) }), el('span', { text: u.email || u.id.slice(0, 8) + '…' })));
  const isBanned = u => u.banned_until && new Date(u.banned_until) > new Date();

  // ---------- 로그인 ----------
  async function boot() {
    show('gateLoading');
    const startView = /^#[a-z]+$/.test(location.hash) ? location.hash.slice(1) : '';
    const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
    const oauthErr = params.get('error_description') || params.get('error');
    const { data } = await sb.auth.getSession();
    if (location.search || location.hash) history.replaceState(null, '', location.pathname);
    const session = data && data.session;
    if (!session) { show('gateLogin'); $('logout').hidden = true; if (oauthErr) { $('loginError').textContent = '로그인 실패: ' + oauthErr; $('loginError').hidden = false; } return; }
    me = session.user;
    const meta = me.user_metadata || {};
    $('who').textContent = (meta.name || meta.full_name || meta.nickname || me.email || '') + ' 님';
    $('logout').hidden = false;
    $('grantSql').textContent = `insert into public.admins(user_id) values ('${me.id}') on conflict do nothing;`;
    const { data: ok, error } = await sb.rpc('is_admin');
    if (error) { show('gateSetup'); if (!isMissingFn(error)) { $('setupError').textContent = error.message; $('setupError').hidden = false; } return; }
    if (!ok) {
      const { data: claimed } = await sb.rpc('claim_first_admin');
      if (!claimed) { show('gateDenied'); return; }
      toast('첫 관리자로 등록됐어요');
    }
    show('app');
    showView(startView || 'overview');
    loadAll();
  }
  $('kakaoLogin').addEventListener('click', async () => {
    $('kakaoLogin').disabled = true;
    try { localStorage.setItem('money-flow-admin-return', String(Date.now())); } catch {}
    const { error } = await sb.auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo: location.origin + '/' } });
    if (error) { $('kakaoLogin').disabled = false; $('loginError').textContent = error.message; $('loginError').hidden = false; }
  });
  $('logout').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });
  $('retry').addEventListener('click', () => location.reload());
  $('retry2').addEventListener('click', () => location.reload());
  $('copySql').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('grantSql').textContent); toast('복사했어요'); } catch { toast('직접 선택해서 복사하세요'); } });

  // ---------- 대시보드 ----------
  async function loadAll() { await Promise.allSettled([loadOverview(), loadDaily(), loadTraffic(), loadSync(), loadErrors(), loadFeedback(), loadUsers(), loadAudit(), loadBackup()]); $('updatedAt').textContent = '마지막 갱신 ' + fmtDate(new Date().toISOString()); }
  $('refresh').addEventListener('click', loadAll);

  async function loadOverview() {
    const o = await rpc('admin_overview');
    const tiles = [
      ['전체 가입자', num(o.total_users), `오늘 +${num(o.new_today)}`],
      ['최근 7일 신규', num(o.new_7d), `30일 ${num(o.new_30d)}명`],
      ['7일 내 로그인', num(o.active_7d), o.total_users ? `전체의 ${Math.round(o.active_7d / o.total_users * 100)}%` : '—'],
      ['동기화 사용자', num(o.users_with_vault), `저장 공간 ${num(o.total_vaults)}개 · 7일 내 저장 ${num(o.saved_7d)}명`],
      ['저장 용량', bytes(o.total_bytes), `가장 큰 공간 ${bytes(o.max_bytes)}`],
      ['정지 계정', num(o.banned), `관리자 ${num(o.admins)}명`],
    ];
    $('metrics').replaceChildren(...tiles.map(([l, v, n]) => el('div', { class: 'metric' }, el('div', { class: 'label', text: l }), el('div', { class: 'value', text: v }), el('div', { class: 'note', text: n }))));
  }

  async function loadDaily() {
    const rows = await rpc('admin_daily', { p_days: Number($('days').value) });
    drawBars($('chartSignups'), rows.map(r => ({ day: r.day, v: Number(r.signups) })), '명');
    drawBars($('chartSaved'), rows.map(r => ({ day: r.day, v: Number(r.saved) })), '명');
  }
  $('days').addEventListener('change', loadDaily);

  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  function niceMax(m) { if (m <= 4) return 4; const p = Math.pow(10, Math.floor(Math.log10(m))); for (const s of [1, 2, 2.5, 5, 10]) if (s * p >= m) return s * p; return 10 * p; }
  function drawBars(host, data, unit) {
    const W = 600, H = 200, L = 30, R = 6, T = 8, B = 22, total = data.reduce((a, d) => a + d.v, 0);
    const max = niceMax(Math.max(...data.map(d => d.v), 0)), slot = (W - L - R) / data.length, gap = 2, bw = Math.max(slot - gap, 1);
    const y = v => T + (H - T - B) * (1 - v / max);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': `일별 ${unit} 막대 차트, 합계 ${total}` });
    for (let i = 0; i <= 4; i++) { const v = max / 4 * i, yy = y(v); svg.append(svgEl('line', { class: 'grid', x1: L, x2: W - R, y1: yy, y2: yy })); const t = svgEl('text', { class: 'axis', x: L - 6, y: yy + 4, 'text-anchor': 'end' }); t.textContent = Number.isInteger(v) ? v : v.toFixed(1); svg.append(t); }
    const every = Math.ceil(data.length / 7);
    data.forEach((d, i) => {
      const x = L + i * slot + gap / 2, top = y(d.v), h = H - B - top, r = Math.min(4, bw / 2, h);
      const hit = svgEl('rect', { class: 'hit', x: L + i * slot, y: T, width: slot, height: H - T - B, tabindex: 0 });
      const label = `${d.day.slice(5).replace('-', '/')} · ${d.v}${unit}`;
      hit.setAttribute('aria-label', label);
      const enter = ev => { const tip = $('tip'); tip.replaceChildren(el('strong', { text: num(d.v) + unit }), document.createTextNode(d.day)); tip.hidden = false; const b = (ev.type === 'focus' ? hit : null)?.getBoundingClientRect(); const px = b ? b.left + b.width / 2 : ev.clientX, py = b ? b.top + 20 : ev.clientY; tip.style.left = Math.min(px + 12, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (py - tip.offsetHeight - 12) + 'px'; };
      hit.addEventListener('pointermove', enter); hit.addEventListener('focus', enter);
      hit.addEventListener('pointerleave', () => $('tip').hidden = true); hit.addEventListener('blur', () => $('tip').hidden = true);
      svg.append(hit);
      if (d.v > 0) svg.append(svgEl('path', { class: 'bar', d: `M${x},${H - B}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${H - B}Z` }));
      if (i % every === 0 || i === data.length - 1) { const t = svgEl('text', { class: 'axis', x: x + bw / 2, y: H - 6, 'text-anchor': 'middle' }); t.textContent = d.day.slice(5).replace('-', '/'); svg.append(t); }
    });
    const head = el('div', { class: 'total' }, '기간 합계 ', el('strong', { text: num(total) + unit }));
    host.replaceChildren(head, svg);
  }

  // ---------- 방문 통계 ----------
  const SRC = { direct: '직접 입력·즐겨찾기', kakao: '카카오톡', instagram: '인스타그램', naver: '네이버', google: '구글', daum: '다음', facebook: '페이스북', youtube: '유튜브', threads: '스레드', x: 'X(트위터)', band: '밴드', other: '기타 사이트' };
  const DEV = { mobile: '📱 휴대폰', tablet: '📲 태블릿', pc: '🖥️ PC', other: '기타' };
  const OS = { ios: 'iOS (아이폰·아이패드)', android: '안드로이드', windows: '윈도우', mac: '맥', other: '기타' };
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
  function hbRows(host, rows, total, emptyText) {
    const max = Math.max(...rows.filter(r => !r.sub).map(r => r.v), 0);
    host.replaceChildren(...(rows.length && max ? rows.map(r => r.sub ? el('p', { class: 'hb-sub', text: r.sub }) : el('div', { class: 'hb-row' + (r.indent ? ' indent' : '') },
      el('span', { text: r.label }),
      el('div', { class: 'hb-track' }, el('div', { class: 'hb-fill' + (r.soft ? ' soft' : ''), style: `width:${max ? Math.max(r.v ? 2 : 0, r.v / max * 100) : 0}%` })),
      el('span', { class: 'hb-val' }, num(r.v), el('small', { text: total ? pct(r.v, total) : '' }))))
      : [el('div', { class: 'empty', text: emptyText || '아직 모인 기록이 없어요' })]));
  }
  const sortObj = (o, names) => Object.entries(o || {}).map(([k, v]) => ({ label: names[k] || k, v: Number(v) })).sort((a, b) => b.v - a.v);
  async function loadTraffic() {
    let o;
    try { o = await rpc('admin_analytics', { p_days: Number($('trDays').value) }); }
    catch (e) { $('trMetrics').replaceChildren(el('div', { class: 'error', style: 'grid-column:1/-1', text: isMissingFn(e) ? '방문 통계 기능이 아직 설치되지 않았어요. Supabase SQL Editor에서 supabase/analytics.sql 을 실행해 주세요.' : '불러오지 못했어요: ' + e.message })); throw e; }
    const daily = o.daily || [], f = o.funnel || {}, n = k => Number(f[k] || 0);
    const visits = daily.reduce((a, d) => a + Number(d.visits), 0), fresh = daily.reduce((a, d) => a + Number(d.new_visits), 0);
    const gate = n('gate'), started = n('signup_kakao') + n('signup_local') + n('login_kakao') + n('login_local'), signups = n('signup_kakao') + n('signup_local');
    const period = { 7: '최근 7일', 30: '최근 30일', 90: '최근 90일' }[o.days] || `최근 ${o.days}일`;
    $('trSince').textContent = o.first_day ? `(${o.first_day.replace(/-/g, '.')}부터 세고 있어요)` : '(아직 모인 기록이 없어요)';
    const tiles = [
      ['방문', num(visits), `${period} · 하루 평균 ${num(Math.round(visits / Math.max(daily.length, 1)))}`],
      ['처음 온 기기', num(fresh), `방문의 ${pct(fresh, visits)} · 다시 온 기기 ${num(visits - fresh)}`],
      ['시작 전환율', pct(signups, gate), `첫 화면 ${num(gate)} → 새로 시작 ${num(signups)}`],
      ['앱으로 연 방문', num(Number(o.pwa || 0)), `방문의 ${pct(Number(o.pwa || 0), visits)} · 홈 화면에 설치해서 연 경우`],
    ];
    $('trMetrics').replaceChildren(...tiles.map(([l, v, t]) => el('div', { class: 'metric' }, el('div', { class: 'label', text: l }), el('div', { class: 'value', text: v }), el('div', { class: 'note', text: t }))));
    drawBars($('chartVisits'), daily.map(d => ({ day: d.day, v: Number(d.visits) })), '대');
    hbRows($('trFunnel'), [
      { label: '첫 화면을 봄', v: gate },
      { label: '카카오로 로그인 누름', v: n('kakao_click'), indent: true, soft: true },
      { label: '이 기기에서만 쓰기 누름', v: n('local_click'), indent: true, soft: true },
      { label: '새로 시작', v: signups },
      { label: '카카오', v: n('signup_kakao'), indent: true, soft: true },
      { label: '이 기기에서만', v: n('signup_local'), indent: true, soft: true },
      { label: '기존 내역 열기', v: n('login_kakao') + n('login_local') },
    ], gate, '아직 첫 화면 기록이 없어요');
    hbRows($('trSrc'), sortObj(o.src, SRC), visits);
    const dev = sortObj(o.device, DEV), os = sortObj(o.os, OS);
    hbRows($('trDevice'), dev.length ? [{ sub: '기기 종류' }, ...dev, { sub: '운영체제' }, ...os.map(r => ({ ...r, soft: true }))] : [], visits);
  }
  $('trDays').addEventListener('change', loadTraffic);

  // ---------- 오류·동기화 현황 ----------
  const KINDS = { sync_fail: '서버 동기화 실패', load_fail: '불러오기 실패', too_big: '용량 초과', local_fail: '기기 저장 실패', save_fail: '저장 처리 오류' };
  const kindName = k => KINDS[k] || k;
  for (const [k, v] of Object.entries(KINDS)) $('errKind').append(el('option', { value: k, text: v }));
  function device(ua) {
    if (!ua) return '—';
    const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '기타';
    const br = /KAKAOTALK/i.test(ua) ? '카카오톡' : /NAVER/.test(ua) ? '네이버앱' : /SamsungBrowser/.test(ua) ? '삼성 인터넷' : /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : '';
    return br ? `${os} · ${br}` : os;
  }
  async function loadSync() {
    let o;
    try { o = await rpc('admin_sync_overview', { p_days: Number($('syncDays').value) }); }
    catch (e) { $('syncMetrics').replaceChildren(el('div', { class: 'error', style: 'grid-column:1/-1', text: isMissingFn(e) ? '오류 기록 기능이 아직 설치되지 않았어요. Supabase SQL Editor에서 supabase/admin.sql 을 다시 실행해 주세요.' : '불러오지 못했어요: ' + e.message })); throw e; }
    setCount('navSync', Number(o.users_failing));
    const period = { 1: '오늘', 7: '최근 7일', 30: '최근 30일' }[o.days] || `최근 ${o.days}일`;
    const tiles = [
      ['지금 동기화 실패 중', num(o.users_failing) + '명', '마지막 오류 이후 아직 정상 저장이 없는 사용자', o.users_failing > 0],
      [`오류 건수 (${period})`, num(o.errors) + '건', o.last_error_at ? `마지막 오류 ${ago(o.last_error_at)}` : '기록된 오류 없음'],
      [`오류 발생 사용자 (${period})`, num(o.users_affected) + '명', `같은 기간 정상 저장 ${num(o.synced_users)}명`],
      ['마지막 정상 저장', o.last_ok_at ? ago(o.last_ok_at) : '—', o.last_ok_at ? fmtDate(o.last_ok_at) : '저장 기록 없음'],
    ];
    $('syncMetrics').replaceChildren(...tiles.map(([l, v, n, alert]) => el('div', { class: 'metric' + (alert ? ' alert' : '') }, el('div', { class: 'label', text: l }), el('div', { class: 'value', text: v }), el('div', { class: 'note', text: n }))));
    drawBars($('chartErrors'), (o.daily || []).map(d => ({ day: d.day, v: Number(d.errors) })), '건');
    const kinds = o.by_kind || [];
    $('kinds').replaceChildren(...(kinds.length ? kinds.map(k => el('tr', {}, el('td', { text: kindName(k.kind) }), el('td', { text: num(k.errors) + '건' }), el('td', { text: num(k.users) + '명' }), el('td', { text: ago(k.last_at), title: fmtDate(k.last_at) })))
      : [el('tr', {}, el('td', { colspan: 4, class: 'empty', text: '이 기간에 기록된 오류가 없어요 👍' }))]));
  }
  $('syncDays').addEventListener('change', loadSync);

  let errPage = 0;
  const errRow = e => el('tr', {},
    el('td', { text: fmtDate(e.occurred_at) }),
    el('td', {}, el('div', { class: 'user' }, el('div', {}, el('b', { text: e.nickname || (e.email ? e.email.split('@')[0] : '이름 없음') }), el('span', { text: e.email || e.user_id.slice(0, 8) + '…' })))),
    el('td', {}, el('span', { class: 'badge warn', text: kindName(e.kind) })),
    el('td', {}, el('div', { class: 'msg', text: e.message || '—', title: e.message || '' })),
    el('td', { text: device(e.user_agent), title: e.user_agent || '' }),
    el('td', {}, el('span', { class: 'badge ' + (e.resolved ? 'ok' : 'banned'), text: e.resolved ? '이후 정상 저장됨' : '아직 미해결' })));
  async function loadErrors() {
    const rows = await rpc('admin_sync_errors', { p_kind: $('errKind').value || null, p_limit: PAGE, p_offset: errPage * PAGE });
    const total = rows.length ? Number(rows[0].total_count) : 0;
    $('errCount').textContent = `${num(total)}건`;
    $('errors').replaceChildren(...(rows.length ? rows.map(errRow) : [el('tr', {}, el('td', { colspan: 6, class: 'empty', text: '기록된 오류가 없어요' }))]));
    const from = total ? errPage * PAGE + 1 : 0, to = Math.min((errPage + 1) * PAGE, total);
    $('errPageInfo').textContent = `${num(from)}–${num(to)} / ${num(total)}`;
    $('errPrev').disabled = errPage === 0; $('errNext').disabled = to >= total;
  }
  $('errKind').addEventListener('change', () => { errPage = 0; loadErrors(); });
  $('errPrev').addEventListener('click', () => { if (errPage > 0) { errPage--; loadErrors(); } });
  $('errNext').addEventListener('click', () => { errPage++; loadErrors(); });

  // ---------- 탭 ----------
  function showView(name) {
    if (!document.querySelector(`.view[data-view="${name}"]`)) name = 'overview';
    document.querySelectorAll('.nav button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === name)));
    document.querySelectorAll('.view').forEach(v => v.hidden = v.dataset.view !== name);
    if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
    if (name === 'banner') setTimeout(() => window.onBannerView && window.onBannerView());
  }
  document.querySelectorAll('.nav button').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
  // ---------- 배너 ----------
  // 배너는 여러 개 둘 수 있고, 앱에서는 5초마다 다음 배너로 넘어가요.
  // 사진은 브라우저에서 WebP로 줄인 뒤 공개 저장소(site)에 올리고, 목록은 admin_set_banner 로 저장해요.
  // 저장 형식: { slides: [{pc, mobile, alt}, …], interval: 5, ...첫 배너(pc·mobile·alt) } — 첫 배너를 맨 위에도 두어 예전 형식과 호환돼요.
  const BN_ALT = 'M0NEY FL0W · 내 돈의 흐름을 한번에 — MZ들의 수기형 가계부';
  const BN_DEFAULT_SLIDE = () => ({ pc: { url: '../top-banner.webp', url1000: '../top-banner-1000.webp', w: 2000, h: 400, builtin: true }, mobile: null, alt: BN_ALT });
  const BN_DEV = { pc: { w: 1440, label: '웹(PC) 1440px' }, tablet: { w: 1024, label: '태블릿 1024px' }, mobile: { w: 390, label: '모바일 390px' } };
  let bnSaved = { slides: [BN_DEFAULT_SLIDE()], isDefault: true }, bnDraft = null, bnSel = 0, bnDev = 'pc', bnLoaded = false, bnRollTimer = null, bnRollIdx = 0;
  const bnSlides = () => bnDraft || bnSaved.slides;
  // 링크: http(s) 주소나 사이트 안 경로(/…)만 받아요. 'naver.com'처럼 적으면 https:// 를 붙여요.
  const bnNormLink = v => { v = (v || '').trim(); if (!v) return ''; if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && !v.startsWith('/')) v = 'https://' + v; return v; };
  const bnLinkOk = v => { if (!v) return true; if (v.startsWith('/') && !v.startsWith('//')) return true; try { const u = new URL(v); return /^https?:$/.test(u.protocol) && !!u.hostname.includes('.'); } catch { return false; } };
  const bnSrc = slot => slot && (slot.preview || slot.url);
  const bnEdit = fn => { if (!bnDraft) bnDraft = bnSaved.slides.map(sl => ({ ...sl })); fn(bnDraft); bnRender(); };
  function bnLoadImage(file) {
    return new Promise((ok, no) => { const url = URL.createObjectURL(file), im = new Image(); im.onload = () => ok({ im, url }); im.onerror = () => { URL.revokeObjectURL(url); no(new Error('사진을 열 수 없어요')); }; im.src = url; });
  }
  const bnToBlob = (im, maxW) => new Promise((ok, no) => {
    const sc = Math.min(1, maxW / im.naturalWidth), cv = document.createElement('canvas');
    cv.width = Math.round(im.naturalWidth * sc); cv.height = Math.round(im.naturalHeight * sc);
    cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
    cv.toBlob(b => b ? ok({ blob: b, w: cv.width, h: cv.height }) : no(new Error('변환 실패')), 'image/webp', .86);
  });
  async function bnPick(kind, file) {
    if (!file) return;
    if (file.size > 15 * 1048576) { toast('15MB보다 작은 사진을 골라 주세요'); return; }
    try {
      const { im, url } = await bnLoadImage(file);
      const main = await bnToBlob(im, kind === 'pc' ? 2000 : 1200), small = kind === 'pc' && main.w > 1000 ? await bnToBlob(im, 1000) : null;
      const slot = { preview: url, blob: main.blob, small: small && small.blob, w: main.w, h: main.h, size: main.blob.size };
      bnEdit(d => { d[bnSel] = { ...d[bnSel], [kind]: slot }; });
      if (kind === 'mobile') bnSetDev('mobile');
    } catch (e) { toast(e.message || '사진을 열 수 없어요'); }
  }
  function bnMeta(slot, kind) {
    if (!slot) return kind === 'mobile' ? '웹 배너를 함께 써요' : '<span class="warn">⚠ 사진을 골라 주세요</span>';
    const r = slot.w && slot.h ? slot.w / slot.h : 0, parts = [];
    if (slot.builtin) parts.push('기본 배너');
    if (slot.w) parts.push(`${Number(slot.w) || 0}×${Number(slot.h) || 0}px`);
    if (slot.size) parts.push(`${(slot.size / 1024).toFixed(0)} KB`);
    if (slot.preview) parts.push('새로 고른 사진 · 아직 저장 안 됨');
    let warn = '';
    const first = bnSlides()[0], fr = first && first.pc && first.pc.w ? first.pc.w / first.pc.h : 0;
    if (kind === 'pc' && r && (r < 3.5 || r > 7)) warn = `비율이 ${r.toFixed(1)}:1이에요. 5:1에 가까울수록 좋아요`;
    else if (kind === 'pc' && bnSel > 0 && fr && r && Math.abs(r - fr) / fr > .08) warn = `첫 배너(${fr.toFixed(1)}:1)와 비율이 달라 위아래나 양옆이 잘려 보여요`;
    if (kind === 'pc' && slot.w && slot.w < 1400) warn = warn || '가로가 작아 PC에서 흐릿할 수 있어요 (2000px 권장)';
    return parts.join(' · ') + (warn ? `<br><span class="warn">⚠ ${warn}</span>` : '');
  }
  function bnThumb(id, slot, empty) {
    const box = $(id); box.textContent = '';
    if (bnSrc(slot)) box.append(el('img', { src: bnSrc(slot), alt: '' })); else box.textContent = empty;
  }
  function bnRenderList() {
    const list = $('bnList'), slides = bnSlides(); list.textContent = '';
    slides.forEach((sl, i) => {
      const img = el('div', { class: 'bn-item-img' }); if (bnSrc(sl.pc)) img.append(el('img', { src: bnSrc(sl.pc), alt: '' })); else img.textContent = '사진 없음';
      const note = !sl.pc ? el('small', { class: 'warn', text: '⚠ 사진을 골라 주세요' }) : !bnLinkOk(bnNormLink(sl.link)) ? el('small', { class: 'warn', text: '⚠ 링크 주소 확인' }) : !sl.pc ? el('small', { class: 'warn', text: '⚠ 사진을 골라 주세요' }) : el('small', { text: [sl.link ? '🔗 링크' : '', sl.mobile ? '모바일 배너 있음' : '모바일은 웹 배너 사용', (sl.pc && sl.pc.preview) || (sl.mobile && sl.mobile.preview) ? '저장 전' : ''].filter(Boolean).join(' · ') });
      list.append(el('button', { type: 'button', class: 'bn-item', 'aria-current': String(i === bnSel), onclick: () => { bnSel = i; bnRollIdx = i; bnRender(); } }, img, el('b', { text: `${i + 1}번째 배너` }), note));
    });
    $('bnListInfo').textContent = slides.length > 1 ? `${slides.length}개 · 앱에서 5초마다 다음 배너로 넘어가요` : '1개 · 배너를 더 넣으면 5초마다 넘어가요';
  }
  function bnRender() {
    const slides = bnSlides(); bnSel = Math.min(bnSel, slides.length - 1); const c = slides[bnSel];
    bnRenderList();
    $('bnEditTitle').textContent = slides.length > 1 ? `${bnSel + 1}번째 배너 고치기` : '배너 고치기';
    $('bnUp').disabled = bnSel === 0; $('bnDown').disabled = bnSel >= slides.length - 1; $('bnDel').disabled = slides.length <= 1;
    bnThumb('bnPcThumb', c.pc, '사진 없음'); bnThumb('bnMThumb', c.mobile, '웹 배너를 함께 써요');
    $('bnPcMeta').innerHTML = bnMeta(c.pc, 'pc'); $('bnMMeta').innerHTML = bnMeta(c.mobile, 'mobile');
    $('bnMClear').disabled = !c.mobile;
    if (document.activeElement !== $('bnAlt')) $('bnAlt').value = c.alt || '';
    if (document.activeElement !== $('bnLink')) $('bnLink').value = c.link || '';
    const lk = bnNormLink(c.link), lkOk = bnLinkOk(lk);
    $('bnLinkMsg').className = 'bn-link-msg' + (lkOk ? '' : ' warn');
    $('bnLinkMsg').textContent = !lk ? '' : !lkOk ? '⚠ 주소가 올바르지 않아요 (예: https://www.m0neyfl0w.com)' : lk !== (c.link || '').trim() ? `→ ${lk} 로 저장돼요` : '';
    const missing = slides.some(sl => !sl.pc), badLink = slides.some(sl => !bnLinkOk(bnNormLink(sl.link)));
    $('bnSave').disabled = !bnDraft || missing || badLink; $('bnSave').title = missing ? '사진이 없는 배너가 있어요' : badLink ? '링크 주소가 올바르지 않은 배너가 있어요' : '';
    $('bnRevert').disabled = !bnDraft; $('bnReset').disabled = bnSaved.isDefault && !bnDraft;
    $('bnRoll').disabled = slides.length < 2; if (slides.length < 2) bnRoll(false);
    bnPreview();
  }
  function bnPreview() {
    const slides = bnSlides(), dev = bnDev, d = BN_DEV[dev], device = $('bnDevice'), track = $('bnDevTrack'), dots = $('bnDevDots');
    const pick = sl => sl && (dev === 'mobile' && sl.mobile ? sl.mobile : sl.pc);
    device.className = 'bn-device ' + (dev === 'pc' ? '' : dev === 'tablet' ? 'tablet' : 'tablet mobile');
    device.style.width = d.w + 'px';
    const first = pick(slides[0]); $('bnDevBanner').style.aspectRatio = first && first.w ? `${first.w} / ${first.h}` : '5 / 1';
    track.textContent = ''; dots.textContent = '';
    slides.forEach((sl, i) => { track.append(el('img', { src: bnSrc(pick(sl)) || '', alt: sl.alt || '' })); dots.append(el('i', {})); });
    dots.hidden = slides.length < 2;
    const show = bnRollTimer ? bnRollIdx % slides.length : bnSel;
    track.style.transition = 'none'; track.style.transform = `translateX(${-show * 100}%)`; [...dots.children].forEach((x, i) => x.classList.toggle('on', i === show));
    const cur = pick(slides[bnSel]);
    $('bnDevSize').textContent = d.label + (dev === 'mobile' ? (slides[bnSel].mobile ? ' · 모바일 배너' : ' · 웹 배너를 줄여서 보여줌') : '') + (slides.length > 1 ? ` · ${show + 1}/${slides.length}` : '');
    bnFit();
  }
  function bnRoll(on) {
    clearInterval(bnRollTimer); bnRollTimer = null; $('bnRoll').setAttribute('aria-pressed', String(!!on)); $('bnRoll').textContent = on ? '⏸ 롤링 멈춤' : '▶ 롤링 보기';
    if (!on) return;
    bnRollIdx = bnSel;
    bnRollTimer = setInterval(() => {
      const slides = bnSlides(), track = $('bnDevTrack'), dots = $('bnDevDots'); if (slides.length < 2) return bnRoll(false);
      bnRollIdx = (bnRollIdx + 1) % slides.length;
      track.style.transition = ''; track.style.transform = `translateX(${-bnRollIdx * 100}%)`;
      [...dots.children].forEach((x, i) => x.classList.toggle('on', i === bnRollIdx));
      $('bnDevSize').textContent = $('bnDevSize').textContent.replace(/ · \d+\/\d+$/, '') + ` · ${bnRollIdx + 1}/${slides.length}`;
    }, 5000);
  }
  $('bnRoll').onclick = () => bnRoll(!bnRollTimer);
  function bnFit() {
    const stage = $('bnStage'), device = $('bnDevice'); if (stage.offsetParent === null) return;
    const avail = stage.clientWidth - 2 * parseFloat(getComputedStyle(stage).paddingLeft), w = BN_DEV[bnDev].w, sc = Math.min(1, avail / w);
    device.style.transform = `scale(${sc})`; device.style.marginBottom = `${-(1 - sc) * device.offsetHeight}px`; device.style.marginRight = `${-(1 - sc) * w}px`;
  }
  new ResizeObserver(() => bnFit()).observe($('bnStage'));
  function bnSetDev(dev) { bnDev = dev; document.querySelectorAll('[data-dev]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dev === dev))); bnPreview(); }
  document.querySelectorAll('[data-dev]').forEach(b => b.addEventListener('click', () => bnSetDev(b.dataset.dev)));
  $('bnPcPick').onclick = () => $('bnPcFile').click(); $('bnMPick').onclick = () => $('bnMFile').click();
  $('bnPcFile').onchange = e => { bnPick('pc', e.target.files[0]); e.target.value = ''; };
  $('bnMFile').onchange = e => { bnPick('mobile', e.target.files[0]); e.target.value = ''; };
  $('bnMClear').onclick = () => bnEdit(d => { d[bnSel] = { ...d[bnSel], mobile: null }; });
  $('bnLink').oninput = () => { const v = $('bnLink').value; if (v !== (bnSlides()[bnSel].link || '')) bnEdit(d => { d[bnSel] = { ...d[bnSel], link: v }; }); };
  // 칸을 벗어날 때 https:// 를 붙여 정리해요. 목록을 다시 그리지 않아야 바로 다른 배너를 누른 클릭이 사라지지 않아요.
  $('bnLink').onblur = () => { const v = bnNormLink($('bnLink').value); if (bnDraft && bnLinkOk(v) && v !== (bnDraft[bnSel].link || '')) { bnDraft[bnSel] = { ...bnDraft[bnSel], link: v }; $('bnLink').value = v; $('bnLinkMsg').textContent = ''; } };
  $('bnAlt').oninput = () => { const v = $('bnAlt').value; if (v !== (bnSlides()[bnSel].alt || '')) bnEdit(d => { d[bnSel] = { ...d[bnSel], alt: v }; }); };
  $('bnAdd').onclick = () => { bnEdit(d => { d.push({ pc: null, mobile: null, alt: '' }); bnSel = d.length - 1; }); bnSetDev('pc'); $('bnPcFile').click(); };
  $('bnUp').onclick = () => bnEdit(d => { if (bnSel > 0) { [d[bnSel - 1], d[bnSel]] = [d[bnSel], d[bnSel - 1]]; bnSel--; } });
  $('bnDown').onclick = () => bnEdit(d => { if (bnSel < d.length - 1) { [d[bnSel + 1], d[bnSel]] = [d[bnSel], d[bnSel + 1]]; bnSel++; } });
  $('bnDel').onclick = () => { if (bnSlides().length > 1) bnEdit(d => { d.splice(bnSel, 1); bnSel = Math.max(0, bnSel - 1); }); };
  $('bnRevert').onclick = () => { bnDraft = null; bnSel = 0; bnRender(); };
  function bnApplySaved(cfg) {
    const list = cfg && Array.isArray(cfg.slides) ? cfg.slides : cfg && cfg.pc ? [{ pc: cfg.pc, mobile: cfg.mobile || null, alt: cfg.alt || '', link: cfg.link || '' }] : [];
    const slides = list.filter(sl => sl && sl.pc && sl.pc.url).map(sl => ({ pc: sl.pc, mobile: sl.mobile || null, alt: sl.alt || '', link: sl.link || '' }));
    bnSaved = slides.length ? { slides, updated_at: cfg.updated_at } : { slides: [BN_DEFAULT_SLIDE()], isDefault: true };
    bnDraft = null; bnSel = 0;
    $('bnStatus').textContent = bnSaved.isDefault ? '지금: 기본 배너' : `지금: 배너 ${slides.length}개 · ${fmtDate(bnSaved.updated_at)} 저장`;
    bnRender();
  }
  async function loadBanner() {
    try { bnApplySaved(await rpc('get_site_banner')); bnLoaded = true; }
    catch (e) { if (isMissingFn(e)) $('bnStatus').textContent = '⚠ 서버 설정(supabase/admin.sql 의 배너 부분)이 아직 적용되지 않았어요'; else toast('배너 정보를 불러오지 못했어요'); bnApplySaved(null); }
  }
  async function bnUpload(blob, name) {
    const path = `banners/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${name}.webp`;
    const { error } = await sb.storage.from('site').upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
    if (error) throw error;
    return sb.storage.from('site').getPublicUrl(path).data.publicUrl;
  }
  $('bnSave').onclick = async () => {
    if (!bnDraft) return; const btn = $('bnSave'); btn.disabled = true; btn.textContent = '올리는 중…';
    try {
      let builtin = null; // 기본 배너를 목록에 남겨 두면 저장소에 한 번만 올려요
      const getBuiltin = async () => builtin || (builtin = {
        url: await bnUpload(await (await fetch('../top-banner.webp')).blob(), 'pc'),
        url1000: await bnUpload(await (await fetch('../top-banner-1000.webp')).blob(), 'pc-1000'), w: 2000, h: 400 });
      const out = [];
      for (const [i, sl] of bnDraft.entries()) {
        btn.textContent = `올리는 중… ${i + 1}/${bnDraft.length}`;
        let pc;
        if (sl.pc.blob) pc = { url: await bnUpload(sl.pc.blob, 'pc'), url1000: sl.pc.small ? await bnUpload(sl.pc.small, 'pc-1000') : null, w: sl.pc.w, h: sl.pc.h };
        else if (sl.pc.builtin) pc = await getBuiltin();
        else pc = { url: sl.pc.url, url1000: sl.pc.url1000 || null, w: sl.pc.w, h: sl.pc.h };
        const mobile = !sl.mobile ? null : sl.mobile.blob ? { url: await bnUpload(sl.mobile.blob, 'mobile'), w: sl.mobile.w, h: sl.mobile.h } : { url: sl.mobile.url, w: sl.mobile.w, h: sl.mobile.h };
        const link = bnNormLink(sl.link);
        out.push({ pc, mobile, alt: (sl.alt || '').trim() || BN_ALT, ...(link && bnLinkOk(link) ? { link } : {}) });
      }
      bnApplySaved(await rpc('admin_set_banner', { p_banner: { ...out[0], slides: out, interval: 5 } }));
      toast(out.length > 1 ? `배너 ${out.length}개를 저장했어요. 앱에서 5초마다 넘어가요` : '배너를 저장했어요. 사용자 화면에 바로 적용돼요');
    } catch (e) { toast('저장하지 못했어요: ' + (e.message || e)); }
    finally { btn.textContent = '저장하고 적용'; bnRender(); }
  };
  $('bnReset').onclick = async () => {
    if (!confirm('배너를 모두 지우고 기본 배너로 되돌릴까요? 모든 사용자에게 바로 적용돼요.')) return;
    try { await rpc('admin_set_banner', { p_banner: null }); bnApplySaved(null); toast('기본 배너로 되돌렸어요'); }
    catch (e) { toast('되돌리지 못했어요: ' + (e.message || e)); }
  };
  window.onBannerView = () => { if (!bnLoaded) loadBanner(); if (!ogLoaded) loadOg(); requestAnimationFrame(bnFit); };
  // ---------- 링크 미리보기 이미지(og:image) ----------
  // 사이트의 og:image 는 공개 저장소(site)의 고정 주소 og/og-image.jpg 를 가리켜요. 같은 주소에 덮어써서 바꿔요.
  // 사진은 브라우저에서 1200×600(2:1) JPG 로 맞춰요(가운데 기준으로 잘라요). 아직 올린 적 없으면 사이트 기본 이미지(/og-image.jpg)를 보여 줘요.
  const OG_PATH = 'og/og-image.jpg', OG_W = 1200, OG_H = 600;
  let ogLoaded = false, ogBlob = null, ogCurSrc = '';
  const ogPublic = () => sb.storage.from('site').getPublicUrl(OG_PATH).data.publicUrl;
  function ogSetPreview(src, tag) { $('ogPrev').src = src; $('ogPrevTag').textContent = tag || ''; }
  function loadOg() {
    ogLoaded = true;
    const base = ogPublic(), u = /^https?:/.test(base) ? base + '?t=' + Date.now() : base, probe = new Image();
    probe.onload = () => { ogCurSrc = u; $('ogCur').src = u; if (!ogBlob) ogSetPreview(u); $('ogStatus').textContent = '지금: 관리자 페이지에서 올린 이미지'; };
    probe.onerror = () => { ogCurSrc = '../og-image.jpg'; $('ogCur').src = ogCurSrc; if (!ogBlob) ogSetPreview(ogCurSrc); $('ogStatus').textContent = '지금: 기본 이미지'; };
    probe.src = u;
  }
  const ogCrop = im => new Promise((ok, no) => {
    const iw = im.naturalWidth, ih = im.naturalHeight, t = OG_W / OG_H;
    let sw = iw, sh = ih, sx = 0, sy = 0;
    if (iw / ih > t) { sw = Math.round(ih * t); sx = Math.round((iw - sw) / 2); } else { sh = Math.round(iw / t); sy = Math.round((ih - sh) / 2); }
    const cv = document.createElement('canvas'); cv.width = OG_W; cv.height = OG_H;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, OG_W, OG_H); g.imageSmoothingQuality = 'high'; g.drawImage(im, sx, sy, sw, sh, 0, 0, OG_W, OG_H);
    cv.toBlob(b => b ? ok({ blob: b, cut: Math.abs(iw / ih - t) > 0.02 }) : no(new Error('변환 실패')), 'image/jpeg', .88);
  });
  $('ogPick').onclick = () => $('ogFile').click();
  $('ogFile').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    if (file.size > 15 * 1048576) { toast('15MB보다 작은 사진을 골라 주세요'); return; }
    try {
      const { im, url } = await bnLoadImage(file), { blob, cut } = await ogCrop(im); URL.revokeObjectURL(url);
      ogBlob = blob; ogSetPreview(URL.createObjectURL(blob), '(저장 전)');
      const small = im.naturalWidth < OG_W ? '<br><span class="warn">⚠ 가로가 1200px보다 작아 흐릿할 수 있어요</span>' : '';
      $('ogMeta').innerHTML = `원본 ${im.naturalWidth}×${im.naturalHeight}px → ${OG_W}×${OG_H}px JPG · ${Math.round(blob.size / 1024)}KB` + (cut ? ' · 비율이 달라 가운데를 기준으로 잘랐어요' : '') + small;
      $('ogSave').disabled = false; $('ogRevert').disabled = false;
    } catch (err) { toast(err.message || '사진을 열 수 없어요'); }
  };
  $('ogRevert').onclick = () => { ogBlob = null; ogSetPreview(ogCurSrc); $('ogMeta').textContent = ''; $('ogSave').disabled = true; $('ogRevert').disabled = true; };
  $('ogSave').onclick = async () => {
    if (!ogBlob) return; const btn = $('ogSave'); btn.disabled = true; btn.textContent = '올리는 중…';
    const put = upsert => sb.storage.from('site').upload(OG_PATH, ogBlob, { contentType: 'image/jpeg', cacheControl: '300', upsert });
    try {
      let { error } = await put(false);
      if (error && /exist|duplicate|409/i.test((error.message || '') + (error.statusCode || ''))) ({ error } = await put(true));
      if (error) throw error;
      ogBlob = null; $('ogMeta').textContent = ''; $('ogRevert').disabled = true; loadOg();
      toast('링크 미리보기 이미지를 바꿨어요 · 카카오톡은 캐시 초기화 후 보여요');
    } catch (e) {
      btn.disabled = false;
      toast(/row-level|policy|403|Unauthorized/i.test((e && e.message) || '') ? '바꾸지 못했어요: 서버 설정(supabase/unlock-key.sql)을 먼저 실행해 주세요' : '올리지 못했어요: ' + ((e && e.message) || e));
    } finally { btn.textContent = '저장하고 적용'; }
  };

  const setCount = (id, n) => { $(id).textContent = n > 99 ? '99+' : n; $(id).hidden = !n; };

  // ---------- 의견·버그 제보함 ----------
  const FB_STATUS = { new: '접수', checking: '확인 중', done: '완료' };
  let fbPage = 0, fbStatus = 'new';
  async function loadFeedback() {
    const [c, rows] = await Promise.all([
      rpc('admin_feedback_counts'),
      rpc('admin_feedback_list', { p_status: fbStatus || null, p_kind: $('fbKind').value || null, p_limit: 20, p_offset: fbPage * 20 })
    ]).catch(e => { $('fbList').replaceChildren(el('div', { class: 'error', text: isMissingFn(e) ? '제보함 기능이 아직 설치되지 않았어요. Supabase SQL Editor에서 supabase/admin.sql 을 다시 실행해 주세요.' : '불러오지 못했어요: ' + e.message })); throw e; });
    setCount('navFeedback', Number(c.new));
    const tiles = [['새로 접수', num(c.new) + '건', '아직 확인하지 않은 제보', c.new > 0], ['확인 중', num(c.checking) + '건', '처리하고 있는 제보'], ['완료', num(c.done) + '건', `전체 ${num(c.total)}건`], ['최근 7일', num(c.last_7d) + '건', `💡 의견 ${num(c.idea)} · 🐞 오류 ${num(c.bug)}`]];
    $('fbMetrics').replaceChildren(...tiles.map(([l, v, n, alert]) => el('div', { class: 'metric' + (alert ? ' alert' : '') }, el('div', { class: 'label', text: l }), el('div', { class: 'value', text: v }), el('div', { class: 'note', text: n }))));
    const total = rows.length ? Number(rows[0].total_count) : 0;
    $('fbList').replaceChildren(...(rows.length ? rows.map(fbCard) : [el('div', { class: 'empty', text: fbStatus === 'new' ? '새로 들어온 제보가 없어요 👍' : '해당하는 제보가 없어요' })]));
    const from = total ? fbPage * 20 + 1 : 0, to = Math.min((fbPage + 1) * 20, total);
    $('fbPageInfo').textContent = `${num(from)}–${num(to)} / ${num(total)}`;
    $('fbPrev').disabled = fbPage === 0; $('fbNext').disabled = to >= total;
  }
  function fbCard(f) {
    const ctx = f.context || {};
    const who = f.user_id ? el('span', { class: 'fb-who' }, el('b', { text: f.nickname || (f.email ? f.email.split('@')[0] : '이름 없음') }), f.email ? ` · ${f.email}` : '') : el('span', { class: 'fb-who', text: '로그인하지 않은 사용자' });
    const sel = el('select', { 'aria-label': '처리 상태' }, ...Object.entries(FB_STATUS).map(([v, t]) => { const o = el('option', { value: v, text: t }); if (v === f.status) o.selected = true; return o; }));
    const note = el('input', { class: 'fb-note-in', type: 'text', maxlength: 2000, placeholder: '관리자 메모 (사용자에게 보이지 않아요)' }); note.value = f.admin_note || '';
    const saveBtn = el('button', { class: 'btn primary', text: '저장' });
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      try { await rpc('admin_feedback_update', { p_id: f.id, p_status: sel.value, p_note: note.value }); toast('저장했어요'); loadFeedback(); loadAudit(); }
      catch (e) { toast('실패: ' + e.message); saveBtn.disabled = false; }
    });
    const meta = [fmtDate(f.created_at), device(ctx.ua), ctx.login ? { kakao: '카카오 로그인', local: '기기 저장 모드', none: '로그인 전' }[ctx.login] || ctx.login : '', ctx.sync ? `동기화: ${{ ok: '정상', fail: '실패', big: '용량 초과', local: '기기에만', saving: '저장 중' }[ctx.sync] || ctx.sync}` : '', ctx.sync_error ? `오류: ${ctx.sync_error}` : '', ctx.tab ? `보던 화면: ${ctx.tab}` : '', ctx.screen ? `화면 ${ctx.screen}` : ''].filter(Boolean);
    return el('article', { class: 'fb' + (f.status === 'new' ? ' new' : '') },
      el('div', { class: 'fb-head' }, el('div', {}, el('span', { class: 'badge ' + f.kind, text: f.kind === 'bug' ? '🐞 오류 제보' : '💡 개선 의견' }), el('span', { class: 'badge st-' + f.status, text: FB_STATUS[f.status] }), ' ', who),
        f.contact ? el('span', { class: 'fb-who' }, '연락처 ', el('b', { text: f.contact })) : null),
      el('div', { class: 'fb-msg', text: f.message }),
      el('div', { class: 'fb-meta' }, ...meta.map(m => el('span', { text: m }))),
      el('div', { class: 'fb-actions' }, sel, note, saveBtn));
  }
  $('fbStatus').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fbStatus = b.dataset.v; fbPage = 0; $('fbStatus').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); loadFeedback(); });
  $('fbKind').addEventListener('change', () => { fbPage = 0; loadFeedback(); });
  $('fbPrev').addEventListener('click', () => { if (fbPage > 0) { fbPage--; loadFeedback(); } });
  $('fbNext').addEventListener('click', () => { fbPage++; loadFeedback(); });

  // ---------- 관리 작업 기록 ----------
  const ACTIONS = {
    ban: ['이용 정지', 'act-danger'], unban: ['정지 해제', 'act-ok'], delete_user: ['계정 삭제', 'act-danger'], delete_vault: ['저장 공간 삭제', 'act-danger'],
    admin_grant: ['관리자 지정', 'act-admin'], admin_revoke: ['관리자 해제', 'act-warn'], admin_claim: ['첫 관리자 등록', 'act-admin'],
    feedback_status: ['제보 상태 변경', 'act-plain'], feedback_note: ['제보 메모', 'act-plain'],
    backup_run: ['수동 백업', 'act-ok'], restore_vault: ['저장 공간 복구', 'act-admin'],
    banner_set: ['배너 변경', 'act-admin'], banner_reset: ['기본 배너로', 'act-warn'],
  };
  function auditText(a) {
    const d = a.detail || {};
    switch (a.action) {
      case 'delete_user': return `가입 ${fmtDate(d.joined, false)} · 저장 공간 ${num(d.vaults)}개 함께 삭제${d.email ? ' · ' + d.email : ''}`;
      case 'delete_vault': return `저장 공간 ${String(d.name_id || '').slice(0, 10)}… · ${bytes(d.bytes)} · 마지막 저장 ${fmtDate(d.last_saved)}`;
      case 'feedback_status': return `제보 #${d.feedback_id} ${FB_STATUS[d.from] || d.from} → ${FB_STATUS[d.to] || d.to} · “${d.message || ''}”`;
      case 'feedback_note': return `제보 #${d.feedback_id} 메모: ${d.note ? '“' + d.note + '”' : '(지움)'}`;
      case 'ban': return '로그인·동기화가 막힘';
      case 'unban': return '다시 이용 가능';
      case 'banner_set': return '배너 바꿈';
      case 'banner_reset': return '기본 배너로 되돌림';
      case 'backup_run': return `새로 복사 ${num(d.copied)}개 · 정리 ${num(d.removed)}개`;
      case 'restore_vault': return `${BK_REASON[d.from] || d.from} 백업(${fmtDate(d.backup_of)} 기준)으로 복구${d.moved ? ` · ${d.original_user || '이전 계정'}의 내역을 이 계정으로 옮김` : ''}`;
      default: return '';
    }
  }
  let auditPage = 0;
  const auditBadge = a => { const [t, c] = ACTIONS[a.action] || [a.action, 'act-plain']; return el('span', { class: 'badge ' + c, text: t }); };
  async function loadAudit() {
    let rows;
    try { rows = await rpc('admin_audit_list', { p_action: $('auditAction').value || null, p_limit: PAGE, p_offset: auditPage * PAGE }); }
    catch (e) { $('audit').replaceChildren(el('tr', {}, el('td', { colspan: 5 }, el('div', { class: 'error', text: isMissingFn(e) ? '작업 기록 기능이 아직 설치되지 않았어요. Supabase SQL Editor에서 supabase/admin.sql 을 다시 실행해 주세요.' : '불러오지 못했어요: ' + e.message })))); throw e; }
    const total = rows.length ? Number(rows[0].total_count) : 0;
    $('auditCount').textContent = `${num(total)}건`;
    $('audit').replaceChildren(...(rows.length ? rows.map(a => el('tr', {},
      el('td', { text: fmtDate(a.created_at) }),
      el('td', {}, el('b', { text: a.actor_name || '—' })),
      el('td', {}, auditBadge(a)),
      el('td', { text: a.target_name || (a.target_id ? a.target_id.slice(0, 8) + '…' : '—') }),
      el('td', {}, el('div', { class: 'audit-detail', text: auditText(a) || '—' }))))
      : [el('tr', {}, el('td', { colspan: 5, class: 'empty', text: '아직 기록된 작업이 없어요' }))]));
    const from = total ? auditPage * PAGE + 1 : 0, to = Math.min((auditPage + 1) * PAGE, total);
    $('auditPageInfo').textContent = `${num(from)}–${num(to)} / ${num(total)}`;
    $('auditPrev').disabled = auditPage === 0; $('auditNext').disabled = to >= total;
  }
  $('auditAction').addEventListener('change', () => { auditPage = 0; loadAudit(); });
  $('auditPrev').addEventListener('click', () => { if (auditPage > 0) { auditPage--; loadAudit(); } });
  $('auditNext').addEventListener('click', () => { auditPage++; loadAudit(); });

  // ---------- 확인 창 (위험한 작업 전에 백업 상태를 함께 보여줌) ----------
  function confirmBox({ title, body, okText, word, backup, safe }) {
    return new Promise(resolve => {
      $('cfmTitle').textContent = title; $('cfmOk').textContent = okText; $('cfmOk').className = safe ? 'btn primary' : 'btn danger solid';
      $('cfmBody').replaceChildren(...[].concat(body).map(t => el('p', { text: t })));
      $('cfmBackup').replaceChildren(...(backup ? [backup] : []));
      $('cfmTypeBox').hidden = !word; $('cfmWord').textContent = word || ''; $('cfmInput').value = '';
      $('cfmOk').disabled = !!word;
      $('cfmInput').oninput = () => { $('cfmOk').disabled = $('cfmInput').value.trim() !== word; };
      const done = v => { $('cfm').close(); resolve(v); };
      $('cfmOk').onclick = () => done(true); $('cfmCancel').onclick = () => done(false); $('cfmX').onclick = () => done(false);
      $('cfm').oncancel = () => resolve(false);
      $('cfm').showModal(); (word ? $('cfmInput') : $('cfmCancel')).focus();
    });
  }
  const backupPanel = (vaults, note) => {
    const allOk = vaults.every(v => v.backed_up);
    return el('div', { class: 'bk-panel' + (allOk ? '' : ' warn') },
      el('b', { text: '🛟 삭제해도 30일 동안 되살릴 수 있어요' }),
      note,
      ...vaults.map(v => el('div', { class: 'bk-line' }, el('code', { text: v.name_id.slice(0, 12) + '…' }),
        el('span', { text: v.backed_up ? `✅ 최신 상태 백업됨 (${fmtDate(v.last_backup_at)})` : v.last_backup_at ? `마지막 정기 백업 ${fmtDate(v.last_backup_at)} · 이후 변경분은 삭제 직전에 보관` : '정기 백업 없음 · 삭제 직전에 보관' }))));
  };

  // ---------- 백업·복구 ----------
  const BK_REASON = { daily: '매일 자동', manual: '수동', before_delete: '삭제 전 보관', before_restore: '복구 전 보관' };
  let bkPage = 0, bkTrash = false;
  async function loadBackup() {
    let o;
    try { o = await rpc('admin_backup_status'); }
    catch (e) { $('bkMetrics').replaceChildren(el('div', { class: 'error', style: 'grid-column:1/-1', text: isMissingFn(e) ? '백업 기능이 아직 설치되지 않았어요. Supabase SQL Editor에서 supabase/admin.sql 을 다시 실행해 주세요.' : '불러오지 못했어요: ' + e.message })); throw e; }
    const stale = !o.last_ok_at || Date.now() - new Date(o.last_ok_at) > 36 * 3600e3;
    const problem = !o.cron_enabled || o.last_run_ok === false || stale;
    $('navBackup').hidden = !problem;
    const tiles = [
      ['자동 백업', o.cron_enabled ? '켜짐' : '꺼짐', o.cron_enabled ? `다음 백업 ${fmtDate(o.next_run_at)}` : '예약이 안 돼 있어요 · "지금 백업하기"로 수동 백업', !o.cron_enabled],
      ['마지막 백업', o.last_ok_at ? ago(o.last_ok_at) : '없음', o.last_run_ok === false ? `⚠️ 최근 실행 실패: ${o.last_run_error || ''}` : o.last_ok_at ? `${fmtDate(o.last_ok_at)} · 새로 복사 ${num(o.last_copied)}개` : '아직 백업한 적이 없어요', o.last_run_ok === false || stale],
      ['최신 상태까지 백업됨', `${num(o.covered)} / ${num(o.vaults)}`, o.vaults ? `나머지 ${num(o.vaults - o.covered)}개는 마지막 백업 이후 바뀜 · 다음 백업 때 복사` : '저장 공간이 없어요'],
      ['보관 중인 백업', num(o.snapshots) + '개', `${bytes(o.bytes)} · 휴지통 ${num(o.trash)}개`],
    ];
    $('bkMetrics').replaceChildren(...tiles.map(([l, v, n, alert]) => el('div', { class: 'metric' + (alert ? ' alert' : '') }, el('div', { class: 'label', text: l }), el('div', { class: 'value', text: v }), el('div', { class: 'note', text: n }))));
    const [rows, runs] = await Promise.all([rpc('admin_snapshots', { p_deleted: bkTrash, p_limit: PAGE, p_offset: bkPage * PAGE }), rpc('admin_backup_runs', { p_limit: 10 })]);
    const total = rows.length ? Number(rows[0].total_count) : 0;
    $('snaps').replaceChildren(...(rows.length ? rows.map(snapRow) : [el('tr', {}, el('td', { colspan: 9, class: 'empty', text: bkTrash ? '휴지통이 비어 있어요' : '아직 백업이 없어요' }))]));
    const from = total ? bkPage * PAGE + 1 : 0, to = Math.min((bkPage + 1) * PAGE, total);
    $('bkPageInfo').textContent = `${num(from)}–${num(to)} / ${num(total)}`;
    $('bkPrev').disabled = bkPage === 0; $('bkNext').disabled = to >= total;
    $('bkRuns').replaceChildren(...(runs.length ? runs.map(r => el('tr', {}, el('td', { text: fmtDate(r.started_at) }), el('td', { text: BK_REASON[r.kind] || r.kind }),
      el('td', {}, el('span', { class: 'badge ' + (r.ok ? 'ok' : r.ok === false ? 'banned' : 'plain'), text: r.ok ? '성공' : r.ok === false ? '실패' : '진행 중' }), r.error ? el('span', { class: 'muted', text: ' ' + r.error }) : null),
      el('td', { text: r.copied == null ? '—' : num(r.copied) + '개' }), el('td', { text: r.removed == null ? '—' : num(r.removed) + '개' })))
      : [el('tr', {}, el('td', { colspan: 5, class: 'empty', text: '아직 실행 기록이 없어요' }))]));
  }
  function snapRow(sn) {
    const state = !sn.vault_exists ? ['삭제됨', 'banned'] : sn.is_current ? ['현재와 같음', 'ok'] : ['이전 버전', 'plain'];
    const btn = el('button', { class: 'btn', text: '복구' });
    if (sn.is_current) btn.disabled = true;
    btn.addEventListener('click', () => restoreSnap(sn));
    return el('tr', {},
      el('td', { text: fmtDate(sn.created_at) }),
      el('td', {}, el('b', { text: sn.user_label || sn.user_id.slice(0, 8) }), sn.user_exists ? null : el('div', { class: 'muted', text: '계정 삭제됨' })),
      el('td', {}, el('code', { text: sn.name_id.slice(0, 12) + '…', title: sn.name_id })),
      el('td', { text: BK_REASON[sn.reason] || sn.reason }),
      el('td', { text: fmtDate(sn.vault_updated_at) }),
      el('td', { text: bytes(sn.bytes) }),
      el('td', { text: fmtDate(sn.expires_at, false) }),
      el('td', {}, el('span', { class: 'badge ' + state[1], text: state[0] })),
      el('td', {}, btn));
  }
  async function restoreSnap(sn) {
    let target = null;
    const body = [`'${sn.user_label || '사용자'}' 님의 저장 공간을 ${fmtDate(sn.vault_updated_at)} 기준 내용으로 되돌립니다.`];
    if (sn.vault_exists) body.push('지금 서버에 있는 내용은 복구 직전에 따로 보관되니, 잘못 복구해도 다시 되돌릴 수 있어요.');
    if (!sn.user_exists) {
      body.push('원래 계정은 삭제됐어요. 사용자가 카카오로 다시 로그인한 뒤, 사용자 탭에서 그 새 계정의 ID를 복사해 아래에 넣어 주세요. 같은 이름·비밀번호로 내역을 열 수 있어요.');
      target = prompt('복구할 계정의 사용자 ID를 넣어 주세요');
      if (!target) return;
      target = target.trim();
    }
    if (!await confirmBox({ title: '저장 공간 복구', body, okText: '복구하기', safe: true })) return;
    try { await rpc('admin_restore_snapshot', { p_id: sn.id, p_target: target }); toast('복구했어요. 사용자가 앱을 다시 열면 반영돼요'); loadBackup(); loadAudit(); loadUsers(); }
    catch (e) { toast('실패: ' + e.message); }
  }
  $('bkFilter').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; bkTrash = b.dataset.v === 'trash'; bkPage = 0; $('bkFilter').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); loadBackup(); });
  $('bkPrev').addEventListener('click', () => { if (bkPage > 0) { bkPage--; loadBackup(); } });
  $('bkNext').addEventListener('click', () => { bkPage++; loadBackup(); });
  $('backupNow').addEventListener('click', async () => {
    $('backupNow').disabled = true;
    try { const r = await rpc('admin_backup_run_now'); toast(`백업했어요 · 새로 복사 ${r.copied}개`); loadBackup(); loadAudit(); }
    catch (e) { toast('실패: ' + e.message); } finally { $('backupNow').disabled = false; }
  });

  // ---------- 사용자 목록 ----------
  async function loadUsers() {
    const rows = await rpc('admin_users', { p_search: $('search').value, p_limit: PAGE, p_offset: page * PAGE, p_sort: $('sort').value });
    totalUsers = rows.length ? Number(rows[0].total_count) : 0;
    $('userCount').textContent = `${num(totalUsers)}명`;
    const body = $('users');
    if (!rows.length) { body.replaceChildren(el('tr', {}, el('td', { colspan: 8, class: 'empty', text: $('search').value ? '검색 결과가 없어요' : '아직 가입한 사용자가 없어요' }))); }
    else body.replaceChildren(...rows.map(u => {
      const status = el('td', {});
      if (u.is_admin) status.append(el('span', { class: 'badge admin', text: '관리자' }));
      if (isBanned(u)) status.append(el('span', { class: 'badge banned', text: '정지' }));
      const failing = u.last_error_at && (!u.last_saved_at || new Date(u.last_error_at) > new Date(u.last_saved_at));
      if (failing) status.append(el('span', { class: 'badge warn', text: '동기화 오류', title: `마지막 오류 ${fmtDate(u.last_error_at)}` }));
      if (!u.is_admin && !isBanned(u) && !failing) status.append(el('span', { class: 'muted', text: '정상' }));
      return el('tr', {},
        el('td', {}, userCell(u)),
        el('td', {}, el('span', { class: 'badge ' + (u.provider === 'kakao' ? 'kakao' : 'plain'), text: u.provider === 'kakao' ? '카카오' : u.provider })),
        el('td', { text: fmtDate(u.created_at, false), title: fmtDate(u.created_at) }),
        el('td', { text: ago(u.last_sign_in_at), title: fmtDate(u.last_sign_in_at) }),
        el('td', { text: u.vault_count ? `${u.vault_count}개 · ${bytes(u.vault_bytes)}` : '—' }),
        el('td', { text: ago(u.last_saved_at), title: fmtDate(u.last_saved_at) }),
        status,
        el('td', {}, el('button', { class: 'btn', text: '관리', onclick: () => openUser(u) })));
    }));
    const from = totalUsers ? page * PAGE + 1 : 0, to = Math.min((page + 1) * PAGE, totalUsers);
    $('pageInfo').textContent = `${num(from)}–${num(to)} / ${num(totalUsers)}`;
    $('prev').disabled = page === 0; $('next').disabled = to >= totalUsers;
  }
  $('search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { page = 0; loadUsers(); }, 300); });
  $('sort').addEventListener('change', () => { page = 0; loadUsers(); });
  $('prev').addEventListener('click', () => { if (page > 0) { page--; loadUsers(); } });
  $('next').addEventListener('click', () => { page++; loadUsers(); });

  // ---------- 사용자 상세 ----------
  async function openUser(u) {
    current = u;
    $('dlgUser').replaceChildren(...userCell(u).childNodes);
    const info = [['사용자 ID', u.id], ['이메일', u.email || '—'], ['로그인 방식', u.provider], ['가입', fmtDate(u.created_at)], ['최근 로그인', fmtDate(u.last_sign_in_at)], ['마지막 저장', fmtDate(u.last_saved_at)], ['마지막 오류', fmtDate(u.last_error_at)], ['상태', [isBanned(u) ? '정지됨' : '정상', u.last_error_at && (!u.last_saved_at || new Date(u.last_error_at) > new Date(u.last_saved_at)) ? '동기화 오류 미해결' : ''].filter(Boolean).join(' · ')]];
    $('dlgInfo').replaceChildren(...info.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
    const self = me && u.id === me.id;
    $('actBan').textContent = isBanned(u) ? '정지 해제' : '이용 정지'; $('actBan').className = 'btn' + (isBanned(u) ? '' : ' danger'); $('actBan').disabled = self;
    $('actAdmin').textContent = u.is_admin ? '관리자 해제' : '관리자로 지정'; $('actAdmin').disabled = self;
    $('actDelete').disabled = self;
    $('dlgVaults').replaceChildren(el('p', { class: 'muted', text: '불러오는 중…' }));
    $('dlgErrors').replaceChildren(el('p', { class: 'muted', text: '불러오는 중…' }));
    $('dlgAudit').replaceChildren(el('p', { class: 'muted', text: '불러오는 중…' }));
    rpc('admin_audit_list', { p_target: u.id, p_limit: 10 }).then(rows => {
      $('dlgAudit').replaceChildren(...(rows.length ? rows.map(a => el('div', { class: 'vault' },
        el('div', {}, auditBadge(a), ' ', el('span', { class: 'muted', text: `${fmtDate(a.created_at)} · ${a.actor_name || '—'}` }), auditText(a) ? el('div', { class: 'muted', text: auditText(a) }) : null)))
        : [el('p', { class: 'muted', text: '관리 기록이 없어요.' })]));
    }).catch(e => $('dlgAudit').replaceChildren(el('div', { class: 'error', text: e.message })));
    if (!$('dlg').open) $('dlg').showModal();
    rpc('admin_sync_errors', { p_user: u.id, p_limit: 10 }).then(errs => {
      $('dlgErrors').replaceChildren(...(errs.length ? errs.map(e => el('div', { class: 'err-item' },
        el('b', { text: kindName(e.kind) }), ' ', el('span', { class: 'badge ' + (e.resolved ? 'ok' : 'banned'), text: e.resolved ? '해결됨' : '미해결' }),
        el('div', { class: 'muted', text: `${fmtDate(e.occurred_at)} · ${device(e.user_agent)}${e.message ? ' · ' + e.message : ''}` })))
        : [el('p', { class: 'muted', text: '기록된 오류가 없어요.' })]));
    }).catch(e => $('dlgErrors').replaceChildren(el('div', { class: 'error', text: e.message })));
    try {
      const vaults = await rpc('admin_user_vaults', { p_user: u.id });
      $('dlgVaults').replaceChildren(...(vaults.length ? vaults.map(v => el('div', { class: 'vault' },
        el('div', {}, el('code', { text: v.name_id }), el('div', { class: 'muted', text: `${bytes(v.bytes)} · ${fmtDate(v.updated_at)} 저장` }),
          el('div', { class: 'muted', text: v.backed_up ? `🛟 최신 상태 백업됨 · ${fmtDate(v.last_backup_at)}` : v.last_backup_at ? `🛟 마지막 백업 ${fmtDate(v.last_backup_at)} (이후 바뀐 내용은 다음 백업 때 복사)` : '🛟 아직 백업 전' })),
        el('button', { class: 'btn danger', text: '내역 삭제', onclick: async () => {
          const ok = await confirmBox({ title: '저장 공간 삭제', okText: '삭제하기', backup: backupPanel([v], '삭제 직전 상태가 휴지통에 보관되고, 백업·복구 탭에서 되살릴 수 있어요.'),
            body: [`'${nameOf(u)}' 님의 저장 공간 하나를 서버에서 삭제합니다.`, '사용자 기기에 남은 사본이 있으면 다음 저장 때 다시 올라올 수 있어요.'] });
          if (!ok) return;
          try { await rpc('admin_delete_vault', { p_user: u.id, p_name_id: v.name_id }); toast('삭제했어요 · 휴지통에 30일 보관'); openUser(u); loadOverview(); loadUsers(); loadAudit(); loadBackup(); } catch (e) { toast('실패: ' + e.message); }
        } }))) : [el('p', { class: 'muted', text: '서버에 저장된 내역이 없어요.' })]));
    } catch (e) { $('dlgVaults').replaceChildren(el('div', { class: 'error', text: e.message })); }
  }
  $('dlgClose').addEventListener('click', () => $('dlg').close());
  $('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close(); });
  async function act(fn, args, msg) { try { await rpc(fn, args); toast(msg); $('dlg').close(); loadOverview(); loadSync(); loadErrors(); loadUsers(); loadAudit(); } catch (e) { toast('실패: ' + e.message); } }
  $('actBan').addEventListener('click', () => { const ban = !isBanned(current); if (ban && !confirm(`'${nameOf(current)}' 님을 이용 정지할까요? 로그인과 동기화가 막힙니다.`)) return; act('admin_set_banned', { p_user: current.id, p_banned: ban }, ban ? '정지했어요' : '정지를 해제했어요'); });
  $('actAdmin').addEventListener('click', () => { const on = !current.is_admin; if (!confirm(on ? `'${nameOf(current)}' 님에게 관리자 권한을 줄까요?` : `'${nameOf(current)}' 님의 관리자 권한을 해제할까요?`)) return; act('admin_set_admin', { p_user: current.id, p_on: on }, on ? '관리자로 지정했어요' : '관리자 권한을 해제했어요'); });
  $('actDelete').addEventListener('click', async () => {
    const u = current; let vaults = [];
    try { vaults = await rpc('admin_user_vaults', { p_user: u.id }); } catch {}
    const ok = await confirmBox({ title: '계정 삭제', okText: '계정 삭제', word: '삭제',
      body: [`'${nameOf(u)}' 님의 로그인 계정과 서버에 저장된 내역(${vaults.length}개)을 삭제합니다.`, '로그인 계정은 되살릴 수 없어요. 사용자가 다시 카카오로 로그인하면 새 계정이 만들어져요.'],
      backup: vaults.length ? backupPanel(vaults, '내역은 삭제 직전 상태가 휴지통에 보관돼요. 사용자가 다시 로그인하면 백업·복구 탭에서 새 계정으로 되살릴 수 있어요.') : null });
    if (ok) { await act('admin_delete_user', { p_user: u.id }, '계정을 삭제했어요 · 내역은 휴지통에 30일 보관'); loadBackup(); }
  });

  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') { me = null; show('gateLogin'); $('logout').hidden = true; } });
  boot();
