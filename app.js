// 보안: 다른 사이트가 이 화면을 몰래 iframe에 넣어 클릭을 가로채지 못하게(클릭재킹 방지) 화면을 숨기고 원래 주소로 빠져나가요.
(() => { if (window.top === window.self) return; let same = false; try { same = window.top.location.origin === location.origin; } catch {} if (!same) { document.documentElement.style.display = 'none'; try { window.top.location.replace(location.href); } catch {} } })();
  const now = new Date();
  let year = now.getFullYear(), month = now.getMonth();
  // 맨 위 제목: 사람마다 바꿀 수 있어요(비우면 기본 제목으로 돌아가요).
  const DEFAULT_TITLE = 'Wonce 하세요🧚‍♀️🩷';
  function openTitleEdit(on) {
    const h = document.querySelector('.intro-title'), f = document.getElementById('titleForm'), inp = document.getElementById('titleInput');
    h.hidden = on; f.hidden = !on;
    if (on) { inp.value = (data && data.title) || DEFAULT_TITLE; inp.focus(); inp.select(); } else document.getElementById('titleEdit').focus();
  }
  document.getElementById('titleEdit').addEventListener('click', () => openTitleEdit(true));
  document.getElementById('titleCancel').addEventListener('click', () => openTitleEdit(false));
  document.getElementById('titleInput').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); openTitleEdit(false); } });
  document.getElementById('titleForm').addEventListener('submit', e => {
    e.preventDefault(); if (!data) return;
    const v = document.getElementById('titleInput').value.trim().slice(0, 30);
    if (v && v !== DEFAULT_TITLE) data.title = v; else delete data.title;
    save(); openTitleEdit(false); render();
  });
  const INCOME_CATS = ['급여','상여금','부수입','용돈','이자·배당','환급','기타 수입'];
  const defaultCategories = ['급여','대출이자','대출상환','식사','편의점','카페','교통','택시','통신','쇼핑','문화','생활용품','구독','기타'];
  // 대출 분류: ‘대출이자’는 이자만 낸 것, ‘대출상환’은 원금+이자를 같이 낸 것(그중 이자는 item.interest). 잔액은 상환의 원금 부분만 줄여요.
  const isLoanCat = c => c === '대출이자' || c === '대출상환';
  const interestOf = it => it.category === '대출이자' ? Number(it.amount) || 0 : it.category === '대출상환' ? Math.min(Number(it.interest) || 0, Number(it.amount) || 0) : 0;
  const principalOf = it => it.category === '대출상환' ? Math.max(0, (Number(it.amount) || 0) - interestOf(it)) : 0;
  const legacyKey = 'money-calendar-v1', vaultKey = 'money-flow-vault-v1', lockoutKey = 'money-flow-lockout';
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del: k => { try { localStorage.removeItem(k); } catch {} } };
  const normalize = stored => {
    const ok = stored && Array.isArray(stored.entries) && stored.cardAmounts && typeof stored.cardAmounts === 'object';
    const result = ok ? stored : { entries: [], cardAmounts: {} };
    if (!Array.isArray(result.categories)) result.categories = [...defaultCategories];
    if (!result.loanCategoryAdded) { if (!result.categories.includes('대출이자')) result.categories.push('대출이자'); result.loanCategoryAdded = true; }
    if (!result.loanRepayAdded) { const i = result.categories.indexOf('대출이자'); if (!result.categories.includes('대출상환')) result.categories.splice(i >= 0 ? i + 1 : result.categories.length, 0, '대출상환'); result.loanRepayAdded = true; }
    if (!result.loan || typeof result.loan !== 'object') result.loan = {};
    // 대출이자·대출상환은 기본으로 지출 합계에서 빼요. 직접 끈 사람(false)만 그대로 포함.
    if (typeof result.loan.exclude !== 'boolean') result.loan.exclude = true;
    if (!result.savings || typeof result.savings !== 'object') result.savings = { auto: false, amount: null, day: 25, start: null, exclude: false };
    if (!Array.isArray(result.recurring)) result.recurring = [];
    if (!result.manualSpend || typeof result.manualSpend !== 'object') result.manualSpend = {};
    // 목표 금액이 하나(saveTarget)였던 예전 데이터는 목표 목록의 첫 목표(비율 100%)로 옮겨요.
    if (!Array.isArray(result.saveTargets)) { result.saveTargets = []; const g = result.saveTarget; if (g && Number(g.amount) > 0) result.saveTargets.push({ id: 'st1', pct: 100, ...g }); }
    delete result.saveTarget; // 직접 입력한 달별 총 지출 { 'YYYY-MM': 원 }
    // 적금·대출 여러 개: 예전에 하나로 저장하던 값은 ‘적금 1’·‘대출 1’로 옮기고, 기존 내역을 거기에 연결해요.
    if (!Array.isArray(result.savingAccts)) {
      result.savingAccts = []; const sv = result.savings;
      if ((sv.auto && sv.amount) || sv.maturity) { result.savingAccts.push({ id: 's1', name: '적금 1', auto: !!sv.auto, amount: sv.amount || null, day: Number(sv.day) || 25, start: sv.start || null, maturity: sv.maturity || null }); result.entries.forEach(e => { if (e.kind === 'saving' && !e.acct) e.acct = 's1'; }); }
    }
    if (!Array.isArray(result.loans)) {
      result.loans = [];
      if (result.loan.principal != null || result.loan.maturity) { result.loans.push({ id: 'l1', name: '대출 1', principal: result.loan.principal ?? null, maturity: result.loan.maturity || null }); [...result.entries, ...result.recurring].forEach(e => { if (e.kind === 'expense' && e.category === '대출이자' && !e.loan) e.loan = 'l1'; }); }
    }
    // 대출 계산 방식이 바뀐 걸(이자는 잔액을 줄이지 않음) 기존 대출 이용자에게 한 번 알려요.
    if (result.loanCalcNotice == null && !result.loans.length) result.loanCalcNotice = 1;
    if (!result.plan || typeof result.plan !== 'object') result.plan = {};
    if (!result.settings || typeof result.settings !== 'object') result.settings = {};
    if (!result.settings.ranges || typeof result.settings.ranges !== 'object') result.settings.ranges = {};
    return result;
  };
  let data = null, categories = [], key = null, vaultSalt = null, saveChain = Promise.resolve();
  const te = new TextEncoder(), td = new TextDecoder();
  const toB64 = buf => { const bytes = new Uint8Array(buf); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  // ── 암호화 키 만들기 ──
  // 비밀번호(이름+비밀번호)를 PBKDF2로 늘려 키를 만들어요. 새로 만들거나 바꾼 금고는 60만 번(OWASP 권장), 예전 금고는 31만 번.
  // 카카오 로그인 사용자는 ‘서버 잠금키’를 더해요: 서버가 로그인한 본인에게만, 시도 횟수를 제한하며 비밀 값(HMAC)을 돌려줘요.
  // 그래서 암호화된 데이터가 새어 나가도 서버 비밀 값 없이는 비밀번호를 대입해 풀 수 없어요.
  const KDF_OLD = 310000, KDF_NEW = 600000;
  let keyMeta = { it: KDF_OLD, sk: 0 }, pinStrong = false, currentNameKey = null;
  const toHex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  const fromHex = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16));
  const joinBytes = (a, b) => { const out = new Uint8Array(a.length + b.length); out.set(a); out.set(b, a.length); return out; };
  const metaOf = vault => ({ it: Number(vault && vault.it) || KDF_OLD, sk: vault && vault.sk ? 1 : 0, ...(vault && vault.sk && vault.rw && vault.rw.ct ? { rw: vault.rw } : {}) });
  // 숫자 6자리, 또는 영문과 숫자를 섞은 8자 이상
  const pinOk = p => /^\d{6}$/.test(p) || (p.length >= 8 && p.length <= 64 && /[A-Za-z]/.test(p) && /\d/.test(p));
  // '이 기기에서만 쓰기'는 서버 잠금키·시도 제한이 없어서, 기기를 가진 사람이 숫자 6자리는 금방 풀 수 있어요. 그래서 새로 정할 때는 영문+숫자만 받아요.
  const pinStrongOk = p => pinOk(p) && !/^\d{6}$/.test(p);
  const LOCAL_PIN_MSG = '이 기기에서만 쓸 때는 영문+숫자 8자 이상으로 정해 주세요.\n숫자 6자리는 기기를 가진 사람이 쉽게 풀 수 있어요.';
  let fetchServerMac = async proofHex => {
    if (!sb || !kakaoUser) throw Object.assign(new Error('offline'), { server: true });
    const { data, error } = await withTimeout(sb.rpc('unlock_key', { p_proof: proofHex }), 12000, { error: { message: 'timeout' } });
    if (error) throw Object.assign(new Error(error.message || 'server'), { server: true, busy: /too_many/.test(error.message || '') });
    if (!/^[0-9a-f]{64}$/.test(data || '')) throw Object.assign(new Error('bad'), { server: true });
    return data;
  };
  async function deriveKey(name, pin, salt, meta = { it: KDF_OLD, sk: 0 }) {
    const base = await crypto.subtle.importKey('raw', te.encode(`${name}\n${pin}`), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    const pb = { name: 'PBKDF2', salt, iterations: meta.it || KDF_OLD, hash: 'SHA-256' };
    if (!meta.sk) return crypto.subtle.deriveKey(pb, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    return keyFromBits(new Uint8Array(await crypto.subtle.deriveBits(pb, base, 256)), salt);
  }
  // 서버 잠금키 방식: (이름+비밀번호로 만든 값) + 서버 HMAC → 암호화 키. 카카오 복구용으로 그 값을 키 옆에 기억해 둬요(메모리에만).
  const keyBits = new WeakMap();
  async function keyFromBits(bits, salt) {
    const proof = toHex(await crypto.subtle.digest('SHA-256', joinBytes(te.encode('m0neyfl0w-proof:'), bits)));
    const mac = fromHex(await fetchServerMac(proof));
    const ikm = await crypto.subtle.importKey('raw', joinBytes(bits, mac), 'HKDF', false, ['deriveKey']);
    const k = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode('m0neyfl0w-vault-v3') }, ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    keyBits.set(k, bits); return k;
  }
  // 카카오 계정으로 비밀번호 다시 정하기: 위의 값을 ‘복구 열쇠’로 잠가(rw) 금고에 함께 저장해요.
  // 복구 열쇠는 서버 비밀 값 + 카카오 계정 + 이름으로만 만들어져서, 같은 카카오 계정으로 로그인한 본인만 받을 수 있어요.
  let fetchRecoveryMac = async nameKey => {
    if (!sb || !kakaoUser) throw Object.assign(new Error('offline'), { server: true });
    const { data, error } = await withTimeout(sb.rpc('recovery_key', { p_name_id: nameKey }), 12000, { error: { message: 'timeout' } });
    if (error) throw Object.assign(new Error(error.message || 'server'), { server: true, busy: /too_many/.test(error.message || '') });
    if (!/^[0-9a-f]{64}$/.test(data || '')) throw Object.assign(new Error('bad'), { server: true });
    return data;
  };
  async function recoveryKey(nameKey) {
    const ikm = await crypto.subtle.importKey('raw', fromHex(await fetchRecoveryMac(nameKey)), 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode(nameKey), info: te.encode('m0neyfl0w-recovery-v1') }, ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function makeRw(k, nameKey) {
    const bits = keyBits.get(k); if (!bits) return null;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(nameKey) }, await recoveryKey(nameKey), bits);
    return { iv: toB64(iv), ct: toB64(ct) };
  }
  async function openRw(vault, nameKey) {
    const bits = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(vault.rw.iv), additionalData: te.encode(nameKey) }, await recoveryKey(nameKey), fromB64(vault.rw.ct)));
    return keyFromBits(bits, fromB64(vault.salt));
  }
  // 새 키를 만들 때 복구 열쇠(rw)도 함께 만들어 붙여요. 서버에 닿지 않으면 붙이지 않고, 다음 로그인 때 다시 시도해요.
  async function withRw(k, meta) {
    if (!meta.sk || !kakaoUser || !currentNameKey) return meta;
    try { const rw = await makeRw(k, currentNameKey); if (rw) return { ...meta, rw }; } catch {}
    return { ...meta };
  }
  // 내역은 압축 → 암호화한 뒤, Claude 저장소(모든 기기 공용)와 이 기기에 함께 저장합니다.
  const streamBytes = (bytes, transform) => new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer().then(b => new Uint8Array(b));
  async function seal(k, salt, text, meta = keyMeta) {
    let bytes = te.encode(text), z = 0;
    if (window.CompressionStream) { bytes = await streamBytes(bytes, new CompressionStream('deflate-raw')); z = 1; }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, bytes);
    return { v: 2, z, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct), at: Date.now(), ...(meta.it !== KDF_OLD ? { it: meta.it } : {}), ...(meta.sk ? { sk: 1 } : {}), ...(meta.sk && meta.rw ? { rw: meta.rw } : {}) };
  }
  async function unseal(k, vault) {
    let bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(vault.iv) }, k, fromB64(vault.ct)));
    if (vault.z) bytes = await streamBytes(bytes, new DecompressionStream('deflate-raw'));
    return td.decode(bytes);
  }
  const readLocal = k => { try { const v = JSON.parse(store.get(k) || 'null'); return v && v.ct ? v : null; } catch { return null; } };
  const withTimeout = (promise, ms, fallback) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(fallback), ms))]);
  // 이름마다 따로 저장합니다. 저장 위치 이름은 이름을 해시한 값이라 이름 자체는 저장되지 않습니다.
  let adoptedCount = 0, lastSyncError = '', remoteCol = null, remoteRef = null, localKey = null, remoteOk = false, lastRemoteCt = null, unsubscribe = null, lastSyncState = '';
  // 카카오 로그인(Supabase)으로 기기 간 동기화. 내역은 비밀번호로 암호화한 상태로만 서버에 저장됩니다.
  const SUPABASE_URL = 'https://xinlvvuohkhszokaolvc.supabase.co', SUPABASE_KEY = 'sb_publishable_VjRfgnb-pUjfFYjBLfsc0w_28rvF1Ke';
  const modeKey = 'money-flow-login-mode', lastNameKey = 'money-flow-last-name';
  let sb = null, kakaoUser = null, oauthError = '';
  try {
    const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
    oauthError = params.get('error_description') || params.get('error') || '';
    if (window.supabase) sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  } catch {}
  // 방문 통계: 쿠키 없이, 기기마다 하루 한 번씩만 "어떤 일이 있었는지"(방문·첫 화면·버튼·시작)를 세요.
  // 이름·계정·내역은 보내지 않고, 유입 경로·기기는 몇 가지 종류로만 나눠 보내요. 브라우저의 '추적 안 함' 설정을 따르고, 개발용 주소에서는 보내지 않아요.
  const statKey = 'money-flow-stats', firstKey = 'money-flow-first-visit';
  const statOff = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  const statDev = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  let statSend = (name, props) => {
    if (statDev) { (window.__stats = window.__stats || []).push([name, props]); return; }
    fetch(`${SUPABASE_URL}/rest/v1/rpc/track_event`, { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_name: name, p_props: props }) }).catch(() => {});
  };
  function stat(name, props = {}) {
    if (statOff) return;
    try {
      const t = new Date(), day = `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`, id = name + (props.mode ? ':' + props.mode : '');
      let st = JSON.parse(store.get(statKey) || 'null'); if (!st || st.day !== day) st = { day, sent: [] };
      if (st.sent.includes(id)) return;
      st.sent.push(id); store.set(statKey, JSON.stringify(st));
      statSend(name, props);
    } catch {}
  }
  (() => {
    const ua = navigator.userAgent, q = new URLSearchParams(location.search), utm = (q.get('utm_source') || '').toLowerCase();
    const pick = text => /kakao/.test(text) ? 'kakao' : /insta/.test(text) ? 'instagram' : /naver/.test(text) ? 'naver' : /google/.test(text) ? 'google' : /daum/.test(text) ? 'daum'
      : /facebook|^fb$/.test(text) ? 'facebook' : /youtu/.test(text) ? 'youtube' : /threads/.test(text) ? 'threads' : /twitter|^x$|^t\.co$/.test(text) ? 'x' : /band/.test(text) ? 'band' : '';
    let ref = ''; try { ref = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ''; } catch {}
    // 카카오 로그인에서 돌아온 경우(?code=)는 카카오에서 온 방문으로 세지 않아요.
    const oauthBack = q.has('code') || /access_token|error_description/.test(location.hash);
    const src = utm ? (pick(utm) || 'other') : /KAKAOTALK/i.test(ua) ? 'kakao' : /Instagram/.test(ua) ? 'instagram' : /FBAN|FBAV/.test(ua) ? 'facebook' : /NAVER\(/.test(ua) ? 'naver'
      : oauthBack || !ref || ref === location.hostname ? 'direct' : pick(ref) || 'other';
    const ipad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    const device = ipad || /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'tablet' : /Mobi|iPhone|Android/.test(ua) ? 'mobile' : 'pc';
    const os = /iPhone|iPad/.test(ua) || ipad ? 'ios' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Mac OS/.test(ua) ? 'mac' : 'other';
    const pwa = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true ? '1' : '0';
    const isNew = !store.get(firstKey); if (isNew) store.set(firstKey, new Date().toISOString().slice(0, 10));
    stat('visit', { new: isNew ? '1' : '0', src, device, os, pwa });
  })();
  // 맨 위 배너: 관리자 화면에서 바꾼 배너가 있으면 그걸 쓰고, 없으면 기본 배너(top-banner.webp)를 써요.
  const BANNER_KEY = 'money-flow-banner';
  // 배너가 여러 개면 5초마다 오른쪽 배너로 넘어가요(마지막 다음은 처음으로). 손가락으로 밀거나 아래 점을 눌러도 넘어가요.
  const DEFAULT_BANNER = { pc: { url: 'top-banner.webp', url1000: 'top-banner-1000.webp', w: 2000, h: 400 }, mobile: null, alt: '₩once · 내 돈의 흐름을 한번에 — MZ들의 수기형 가계부' };
  const okUrl = u => /^https:\/\//.test(u || '');
  const bannerSlides = cfg => {
    const list = cfg && Array.isArray(cfg.slides) ? cfg.slides : cfg && cfg.pc ? [cfg] : [];
    const good = list.filter(sl => sl && sl.pc && okUrl(sl.pc.url)).map(sl => ({ ...sl, mobile: sl.mobile && okUrl(sl.mobile.url) ? sl.mobile : null }));
    return good.length ? good : [DEFAULT_BANNER];
  };
  function bannerPicture(sl, i) {
    const pic = document.createElement('picture'), img = document.createElement('img'), pc = sl.pc;
    if (sl.mobile) { const src = document.createElement('source'); src.media = '(max-width:700px)'; src.srcset = sl.mobile.url; pic.append(src); }
    if (okUrl(pc.url1000) || pc.url1000 === DEFAULT_BANNER.pc.url1000) { img.srcset = `${pc.url1000} 1000w, ${pc.url} ${Number(pc.w) || 2000}w`; img.sizes = '(max-width:1640px) 100vw, 1548px'; }
    img.src = pc.url; if (pc.w && pc.h) { img.width = pc.w; img.height = pc.h; }
    img.alt = sl.alt || '₩once 배너'; img.decoding = 'async'; if (i > 0) img.loading = 'lazy';
    if (i === 0) img.id = 'topBannerImg';
    pic.append(img); img.draggable = false;
    const href = bannerLink(sl.link); if (!href) return pic;
    const a = document.createElement('a'); a.className = 'tb-link'; a.href = href; a.draggable = false;
    if (new URL(href).origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    a.append(pic); return a;
  }
  // 배너 링크: http(s) 주소나 사이트 안 경로만 열어요(그 밖의 주소는 무시).
  const bannerLink = u => { if (!u || typeof u !== 'string') return null; try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  let bannerTimer = null, bannerKey = '';
  function applyBanner(cfg) {
    const box = document.getElementById('topBanner'); if (!box) return;
    const slides = bannerSlides(cfg), key = JSON.stringify(slides); if (key === bannerKey) return; bannerKey = key;
    clearInterval(bannerTimer); bannerTimer = null;
    const first = slides[0], ar = (o, f) => o && o.w && o.h ? `${o.w} / ${o.h}` : f;
    box.style.setProperty('--bn-ar', ar(first.pc, '5 / 1')); box.style.setProperty('--bn-ar-m', ar(first.mobile, ar(first.pc, '5 / 1')));
    box.textContent = ''; box.classList.toggle('rolling', slides.length > 1);
    if (slides.length === 1) { box.append(bannerPicture(first, 0)); return; }
    const n = slides.length, track = document.createElement('div'), dots = document.createElement('div');
    track.className = 'tb-track'; dots.className = 'tb-dots';
    slides.forEach((sl, i) => track.append(bannerPicture(sl, i)));
    const clone = bannerPicture(first, 1); clone.setAttribute('aria-hidden', 'true'); if (clone.tagName === 'A') clone.tabIndex = -1;
    track.append(clone); // 마지막 → 처음으로 자연스럽게 이어지게 첫 배너를 한 번 더 붙여요
    slides.forEach((sl, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', `${i + 1}번째 배너`); b.onclick = () => { go(i); restart(); }; dots.append(b); });
    box.append(track, dots);
    let idx = 0;
    const paint = anim => { track.style.transition = anim ? '' : 'none'; track.style.transform = `translateX(${-idx * 100}%)`; [...dots.children].forEach((d, i) => d.setAttribute('aria-current', String(i === idx % n))); };
    const go = to => {
      if (to < 0) { idx = n; paint(false); void track.offsetWidth; to = n - 1; } // 처음에서 왼쪽으로: 복사본으로 순간이동 후 이동
      idx = to; paint(true);
    };
    track.addEventListener('transitionend', () => { if (idx >= n) { idx = 0; paint(false); } });
    // 5초는 배너가 실제로 화면에 보인 시간만 세요. 잠금 화면을 풀고 돌아오면 1번째 배너부터 다시 보여줘요.
    let shown = 0, wasLocked = true, mouseOver = false;
    box.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') mouseOver = true; });
    box.addEventListener('pointerleave', () => { mouseOver = false; });
    const tick = () => {
      if (box.offsetParent === null) { wasLocked = true; return; } // 잠금·로그인 화면
      if (wasLocked) { wasLocked = false; shown = 0; if (idx !== 0) { idx = 0; paint(false); } return; }
      if (document.hidden || mouseOver) return;
      shown += 250; if (shown < 5000) return; shown = 0;
      if (idx >= n) { idx = 0; paint(false); void track.offsetWidth; } go(idx + 1);
    };
    const restart = () => { shown = 0; if (!bannerTimer) bannerTimer = setInterval(tick, 250); };
    let sx = null, sy = 0, swiped = false;
    box.addEventListener('click', e => { if (swiped) { e.preventDefault(); swiped = false; } }, true); // 밀어서 넘길 때는 링크로 이동하지 않아요
    box.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
    box.addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx, dy = e.clientY - sy; sx = null; swiped = Math.abs(dx) > 8; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { if (idx >= n) { idx = 0; paint(false); void track.offsetWidth; } go(idx + (dx < 0 ? 1 : -1)); restart(); } });
    box.addEventListener('pointercancel', () => { sx = null; });
    paint(false); restart();
  }
  try { applyBanner(JSON.parse(store.get(BANNER_KEY) || 'null')); } catch {}
  fetch(`${SUPABASE_URL}/rest/v1/rpc/get_site_banner`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: '{}' })
    .then(r => r.ok ? r.json() : Promise.reject(r.status))
    .then(cfg => { if (cfg && cfg.pc) store.set(BANNER_KEY, JSON.stringify(cfg)); else store.del(BANNER_KEY); applyBanner(cfg); })
    .catch(() => {});
  function supabaseDoc(uid, nameKey) {
    const read = () => sb.from('vaults').select('vault').eq('name_id', nameKey).maybeSingle();
    const snap = row => ({ exists: !!row, data: () => (row ? row.vault : undefined), metadata: { hasPendingWrites: false, fromCache: false } });
    return {
      async get() { const { data, error } = await read(); if (error) throw error; return snap(data); },
      async set(vault) {
        const { error } = await withTimeout(sb.from('vaults').upsert({ user_id: uid, name_id: nameKey, vault, updated_at: new Date().toISOString() }), 15000, { error: { message: 'timeout' } });
        if (error) throw { code: /large|payload|413/i.test(error.message || '') ? 'invalid_argument' : 'unavailable', message: error.message };
      },
      async delete() { const { error } = await sb.from('vaults').delete().eq('name_id', nameKey); if (error) throw error; },
      onSnapshot(next) {
        const refresh = async () => { try { const { data, error } = await read(); if (!error) next(snap(data)); } catch {} };
        const channel = sb.channel('vault-' + nameKey).on('postgres_changes', { event: '*', schema: 'public', table: 'vaults', filter: `name_id=eq.${nameKey}` }, refresh).subscribe();
        const timer = setInterval(refresh, 30000);
        const onShow = () => { if (!document.hidden) refresh(); };
        document.addEventListener('visibilitychange', onShow); window.addEventListener('focus', onShow);
        return () => { clearInterval(timer); sb.removeChannel(channel); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('focus', onShow); };
      }
    };
  }
  const remoteReady = (async () => {
    try {
      if (!sb) return;
      const { data } = await withTimeout(sb.auth.getSession(), 10000, { data: {} });
      const session = data && data.session;
      if (location.search || location.hash) history.replaceState(null, '', location.pathname);
      const adminReturn = Number(store.get('money-flow-admin-return') || 0);
      if (adminReturn) { store.del('money-flow-admin-return'); if (session && Date.now() - adminReturn < 600000) { location.replace('/admin/'); return; } }
      if (!session) return;
      kakaoUser = session.user;
      const uid = session.user.id;
      remoteCol = { doc: nameKey => supabaseDoc(uid, nameKey) };
      adoptedCount = await withTimeout(adoptLocalVaults(), 10000, 0);
    } catch {}
  })();
  // 로그인 없이 쓰다가 카카오로 연결하면: 이 기기에만 있던 내역(이름별)을 암호화된 그대로 카카오 계정에 올려요.
  // 서버에 같은 이름의 내역이 이미 있으면 올리지 않고, 그 이름으로 로그인할 때 합쳐요(비밀번호가 같을 때).
  async function adoptLocalVaults() {
    let n = 0; const ids = [];
    try { for (let i = 0; i < localStorage.length; i++) { const m = /^money-flow-vault-v1-([0-9a-f]{32})$/.exec(localStorage.key(i) || ''); if (m) ids.push(m[1]); } } catch {}
    for (const id of ids) {
      const lk = vaultKey + '-' + id, v = readLocal(lk);
      if (!v || v.synced === true) continue;
      const ref = remoteCol.doc('v-' + id), remote = await fetchDoc(ref);
      if (remote !== null) continue;
      const { synced, ...vault } = v;
      try { await ref.set(vault); store.set(lk, JSON.stringify({ ...vault, synced: true })); n++; } catch {}
    }
    return n;
  }
  // 결과: 저장된 금고 객체, null(없음), undefined(연결 불가)
  async function fetchDoc(ref) {
    if (!ref) return undefined;
    try {
      const snap = await withTimeout(ref.get(), 10000, 'timeout');
      if (snap === 'timeout') { lastSyncError = 'timeout'; return undefined; }
      return snap.exists ? snap.data() : null;
    } catch (e) { lastSyncError = (e && (e.message || e.code)) || 'error'; return undefined; }
  }
  async function nameId(name) {
    const hash = await crypto.subtle.digest('SHA-256', te.encode('money-flow:' + name.normalize('NFC')));
    return Array.from(new Uint8Array(hash).slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
  }
  async function tryOpen(name, pin, vault) {
    const meta = metaOf(vault); let k;
    try { k = await deriveKey(name, pin, fromB64(vault.salt), meta); }
    catch (e) { if (e && e.server) return { serverError: true, busy: !!e.busy }; return null; }
    try { return { k, salt: fromB64(vault.salt), meta, data: normalize(JSON.parse(await unseal(k, vault))) }; }
    catch { return null; }
  }
  function setSync(state) {
    const el = document.getElementById('syncStatus'); if (!el) return;
    if (state === 'fail' && navigator.onLine === false) state = 'offline';
    const text = { ok: '저장됨 · 카카오 계정으로 모든 기기에 동기화됨', saving: '저장 중…', offline: '오프라인 · 이 기기에 저장해 뒀어요. 인터넷이 연결되면 자동으로 동기화해요', local: '이 기기(브라우저)에만 저장됨 · 설정에서 카카오를 연결하면 모든 기기에 저장돼요', fail: '동기화 실패 · 이 기기에는 저장됐어요', big: '데이터가 너무 커서 동기화하지 못했어요 · 이 기기에는 저장됨' }[state];
    el.innerHTML = escapeHtml(text || '') + (state === 'fail' && lastSyncError ? ` <small>(${escapeHtml(lastSyncError)})</small>` : '') + (state === 'fail' || state === 'big' ? ' <button type="button" class="sync-retry">다시 시도</button>' : ''); el.dataset.state = state;
    // 저장이 끝나면 설정 탭의 보안 상태(서버 잠금키·카카오 복구)도 새로 고쳐요.
    if (state !== 'saving') { try { renderSettings(); } catch {} }
  }
  // 저장·동기화 실패를 관리자 화면에서 볼 수 있게 서버에 기록합니다(오류 종류·메시지만 보내고 내역은 보내지 않음).
  // 인터넷이 끊겨 보내지 못하면 이 기기에 모아뒀다가 다음에 연결될 때 보냅니다.
  const reportKey = 'money-flow-sync-reports', reportedAt = {};
  let sendingReports = false;
  function reportSync(kind, message) {
    if (!sb || !kakaoUser) return;
    const t = Date.now(); if (reportedAt[kind] && t - reportedAt[kind] < 300000) return; reportedAt[kind] = t;
    let q = []; try { q = JSON.parse(store.get(reportKey) || '[]'); } catch {}
    q.push({ uid: kakaoUser.id, kind, message: String(message || '').slice(0, 300), at: new Date(t).toISOString() });
    store.set(reportKey, JSON.stringify(q.slice(-20)));
    sendReports();
  }
  async function sendReports() {
    if (!sb || !kakaoUser || sendingReports) return; sendingReports = true;
    try {
      let q = []; try { q = JSON.parse(store.get(reportKey) || '[]'); } catch {}
      q = q.filter(r => r && r.uid === kakaoUser.id);
      while (q.length) {
        const r = q[0];
        const { error } = await withTimeout(sb.rpc('report_sync_error', { p_kind: r.kind, p_message: r.message, p_user_agent: navigator.userAgent.slice(0, 300), p_occurred_at: r.at }), 8000, { error: { message: 'timeout' } });
        if (error && error.code !== 'PGRST202') break;
        q.shift();
      }
      if (q.length) store.set(reportKey, JSON.stringify(q)); else store.del(reportKey);
    } catch {} finally { sendingReports = false; }
  }
  let pending = null, saveTimer = null;
  const save = () => {
    if (!key || !data) return;
    dataVer++;
    pending = { k: key, salt: vaultSalt, meta: keyMeta, text: JSON.stringify(data), ref: remoteRef, ok: remoteOk, lk: localKey };
    setSync('saving');
    clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500);
  };
  function flush() {
    clearTimeout(saveTimer);
    const job = pending; pending = null;
    if (!job) return saveChain;
    saveChain = saveChain.then(async () => {
      const vault = await seal(job.k, job.salt, job.text, job.meta);
      let state = 'local', synced = false;
      if (job.ref && job.ok) {
        try { lastRemoteCt = vault.ct; await job.ref.set(vault); synced = true; state = 'ok'; }
        catch (error) {
          // 인터넷이 끊긴 경우는 실패로 보고하지 않고, 다시 연결되면 자동으로 올려요.
          if (navigator.onLine === false) state = 'offline';
          else { lastSyncError = (error && (error.message || error.code)) || 'error'; state = error && error.code === 'invalid_argument' && JSON.stringify(vault).length > 240000 ? 'big' : 'fail'; reportSync(state === 'big' ? 'too_big' : 'sync_fail', lastSyncError); }
        }
      } else if (job.ref) state = 'fail';
      if (job.lk && !store.set(job.lk, JSON.stringify({ ...vault, synced }))) reportSync('local_fail', 'localStorage write failed');
      lastSyncState = state;
      if (state === 'ok') sendReports();
      if (!pending) setSync(state);
    }).catch(e => { setSync('fail'); reportSync('save_fail', (e && (e.message || e.name)) || 'error'); });
    return saveChain;
  }
  // 동기화 다시 시도: ‘다시 시도’ 버튼, 또는 인터넷이 다시 연결됐을 때 지금 내용을 한 번 더 올려요.
  document.getElementById('syncStatus').addEventListener('click', e => { if (e.target.closest('.sync-retry') && key && data) save(); });
  addEventListener('online', () => { const st = document.getElementById('syncStatus').dataset.state; if (key && data && remoteRef && (st === 'offline' || st === 'fail')) save(); });
  addEventListener('offline', () => { if (key && data && remoteRef) setSync('offline'); });
  const mergeData = (base, extra) => {
    const ids = new Set(base.entries.map(item => item.id));
    extra.entries.forEach(item => { if (!ids.has(item.id)) base.entries.push(item); });
    Object.entries(extra.cardAmounts).forEach(([month, amount]) => { if (!(month in base.cardAmounts)) base.cardAmounts[month] = amount; });
    Object.entries(extra.manualSpend || {}).forEach(([month, amount]) => { if (!(month in base.manualSpend)) base.manualSpend[month] = amount; });
    const removed = new Set([...(base.removedCategories || []), ...(extra.removedCategories || [])]); base.removedCategories = [...removed];
    extra.categories.forEach(name => { if (!base.categories.includes(name) && !removed.has(name)) base.categories.push(name); });
    if (base.loan.principal == null && extra.loan && extra.loan.principal != null) base.loan.principal = extra.loan.principal;
    if (!base.loan.maturity && extra.loan && extra.loan.maturity) base.loan.maturity = extra.loan.maturity;
    if (base.savings.amount == null && extra.savings && extra.savings.amount != null) base.savings = { ...extra.savings };
    if (extra.lvSeen && !(Number(base.lvSeen) >= Number(extra.lvSeen))) base.lvSeen = extra.lvSeen; // 본 최고 레벨은 큰 쪽으로
    for (const k of ['savingAccts', 'loans', 'saveTargets']) { const ids = new Set(base[k].map(x => x.id)); (extra[k] || []).forEach(x => { if (!ids.has(x.id)) base[k].push(x); }); }
    const recIds = new Set(base.recurring.map(r => r.id)); (extra.recurring || []).forEach(r => { if (!recIds.has(r.id)) base.recurring.push(r); });
    if (extra.plan) Object.entries(extra.plan).forEach(([k, v]) => { if (base.plan[k] == null) base.plan[k] = v; });
    return base;
  };
  const pad = n => String(n).padStart(2, '0');
  const $d = id => document.getElementById(id);
  const money = value => `${Number(value || 0).toLocaleString('ko-KR')}원`;
  const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const monthKey = () => `${year}-${pad(month + 1)}`;
  const weeksEl = document.getElementById('weeks');
  const dialog = document.getElementById('entryDialog');
  const form = document.getElementById('entryForm');
  let editingId = null, editingDate = null;
  // 구분(지출/수입)에 맞는 분류 목록을 채워요. 수입은 급여·상여금 같은 고정 목록이에요.
  function renderCategoryOptions(pick) {
    const kind = document.getElementById('entryKind').value, sel = document.getElementById('entryCategory'), keep = pick !== undefined ? pick : sel.value, list = kind === 'income' ? INCOME_CATS : categories;
    sel.innerHTML = '<option value="" disabled>분류를 선택하세요</option>' + list.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    sel.value = list.includes(keep) ? keep : '';
    document.getElementById('categoryLabel').textContent = kind === 'income' ? '수입 분류' : '소비분류';
    document.getElementById('entryMemo').placeholder = kind === 'income' ? '예: 월급' : '예: 점심 식사';
    document.getElementById('categoryField').hidden = kind === 'saving';
  }
  const entryLabel = item => item.memo || (item.kind === 'saving' ? '적금' : item.category) || '수입';
  const entrySign = item => item.kind === 'income' ? '+' : item.kind === 'saving' ? '' : '−';
  // 작은 칸용 축약: 1만 이상은 ‘만’, 1억 이상은 ‘억’(소수 한 자리), 1조 이상은 ‘조’
  const shortMoney = n => n >= 1e12 ? `${Math.round(n / 1e11) / 10}조` : n >= 1e8 ? `${Math.round(n / 1e7) / 10}억` : n >= 10000 ? `${Math.round(n / 1000) / 10}만` : n.toLocaleString('ko-KR');
  // 적금: 직접 기록한 ‘적금’ 내역 + (자동이체면) 매달 이체일에 자동으로 생기는 내역
  const todayKey = () => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
  // 적금 자동이체: 적금마다 매달 이체일에 생기는 내역(만기일 이후로는 생기지 않아요)
  function autoSavingsFor(ym) {
    const out = [];
    for (const a of (data && data.savingAccts) || []) {
      if (!a.auto || !a.amount || !a.start || ym < a.start) continue;
      const d = `${ym}-${pad(Math.min(Number(a.day) || 1, lastDayOf(ym)))}`; if (a.maturity && d > a.maturity) continue;
      out.push({ id: `auto-${a.id}-${ym}`, date: d, kind: 'saving', category: '', amount: a.amount, memo: `${a.name} 자동이체`, auto: true, acct: a.id });
    }
    return out;
  }
  // 어느 적금·대출인지 안 정한 내역은 첫 번째 적금·대출로 봐요.
  const savAcctOf = it => it.acct && data.savingAccts.some(a => a.id === it.acct) ? it.acct : (data.savingAccts[0] || {}).id || null;
  const loanOf = it => it.loan && data.loans.some(l => l.id === it.loan) ? it.loan : (data.loans[0] || {}).id || null;
  function savedSoFar(id) {
    const t = todayKey(); let total = 0;
    data.entries.forEach(e => { if (e.kind === 'saving' && e.date <= t && (id == null || savAcctOf(e) === id)) total += Number(e.amount); });
    for (const a of data.savingAccts) {
      if ((id != null && a.id !== id) || !a.auto || !a.amount || !a.start) continue;
      for (let ym = a.start, i = 0; i < 1200; ym = addMonths(ym, 1), i++) { const d = `${ym}-${pad(Math.min(Number(a.day) || 1, lastDayOf(ym)))}`; if (d > t || (a.maturity && d > a.maturity)) break; total += Number(a.amount); }
    }
    return total;
  }
  // ── 자금 계획 엔진 ──────────────────────────────────────────────
  // 내역을 달별로 묶어 두고(캐시), 반복 내역·적금 자동이체·가상 지출을 함께 펼쳐서 계산해요.
  let dataVer = 0, ixCache = null, simExtra = [];
  const ymOf = d => d.slice(0, 7);
  const lastDayOf = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  const keyToUTC = k => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  const addDays = (k, n) => { const d = new Date(keyToUTC(k) + n * 86400000); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  const daysBetween = (a, b) => Math.round((keyToUTC(b) - keyToUTC(a)) / 86400000);
  function ix() {
    if (ixCache && ixCache.data === data && ixCache.ver === dataVer) return ixCache;
    const byYm = new Map(), over = new Set();
    let first = null;
    data.entries.forEach(e => { const k = ymOf(e.date); if (!byYm.has(k)) byYm.set(k, []); byYm.get(k).push(e); if (e.rec) over.add(e.rec + '|' + e.recYm); if (!first || k < first) first = k; });
    data.recurring.forEach(r => { if (r.start && (!first || r.start < first)) first = r.start; });
    data.savingAccts.forEach(a => { if (a.auto && a.amount && a.start && (!first || a.start < first)) first = a.start; });
    return (ixCache = { data, ver: dataVer, byYm, over, first, carry: new Map() });
  }
  // 카드 할부: 반복 규칙에 inst {total, months, paid, card}를 붙여 둬요. start는 ‘이미 낸 회차’ 다음 회차의 결제 월이에요.
  // 회차 금액은 총액 ÷ 개월(원 미만 버림)이고, 나누고 남은 돈은 1회차에 더해요(카드사 방식).
  const monthGap = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  const instBase = ii => Math.floor(Number(ii.total) / Number(ii.months));
  const instAmt = (ii, k) => k === 1 ? Number(ii.total) - instBase(ii) * (Number(ii.months) - 1) : instBase(ii);
  const instPay = (r, ym) => { const k = (Number(r.inst.paid) || 0) + monthGap(r.start, ym) + 1; return { k, amount: instAmt(r.inst, k) }; };
  // 반복 내역(고정지출·월급 등): 규칙에서 그달 내역을 만들어요. 그달만 고친 내역이 있거나 건너뛴 달이면 만들지 않아요.
  function recurFor(ym) {
    const out = [], over = ix().over;
    for (const r of data.recurring) {
      if (!r.start || ym < r.start || (r.end && ym > r.end) || (r.skips && r.skips.includes(ym)) || over.has(r.id + '|' + ym)) continue;
      const ins = r.inst ? instPay(r, ym) : null;
      out.push({ id: `rec-${r.id}-${ym}`, date: `${ym}-${pad(Math.min(Number(r.day) || 1, lastDayOf(ym)))}`, kind: r.kind, category: r.kind === 'saving' ? '' : r.category || '', amount: ins ? ins.amount : r.amount, memo: ins ? `${r.memo || '할부'} (${ins.k}/${r.inst.months})` : r.memo || '', ...(ins ? { inst: true } : {}), rec: r.id, recYm: ym, virtual: true, ...(r.loan ? { loan: r.loan } : {}), ...(r.interest ? { interest: r.interest } : {}), ...(r.noSum && r.kind === 'expense' ? { noSum: true } : {}) });
    }
    return out;
  }
  const monthItems = ym => {
    const list = ix().byYm.get(ym) || [], a = autoSavingsFor(ym), extra = simExtra.length ? simExtra.filter(it => it.date.startsWith(ym + '-')) : [];
    return [...list, ...a, ...recurFor(ym), ...extra];
  };
  function itemsBetween(from, to) {
    if (from > to) return [];
    const out = []; for (let ym = ymOf(from), i = 0; ym <= ymOf(to) && i < 1200; ym = addMonths(ym, 1), i++) for (const it of monthItems(ym)) if (it.date >= from && it.date <= to) out.push(it);
    return out;
  }
  // 내역 한 건이 잔액에 주는 영향: 수입 +, 지출 −(‘대출이자 제외’면 0), 적금은 ‘월 잔액에서 빼기’를 켰을 때만 −
  const netOf = it => it.kind === 'income' ? Number(it.amount) : it.kind === 'expense' ? (data.loan.exclude && isLoanCat(it.category) ? 0 : -Number(it.amount)) : it.kind === 'saving' && data.savings.exclude ? -Number(it.amount) : 0;
  const netSum = list => list.reduce((t, it) => t + netOf(it), 0);
  // 한 달(관리 주기): 월급일이 1일이면 달력 한 달, 아니면 ‘지난달 월급일 ~ 이번 달 월급일 전날’
  const payday = () => Math.min(31, Math.max(1, Number(data && data.plan && data.plan.payday) || 1));
  // 한 달의 범위: 시작일 s가 1이면 1일~말일, 아니면 ‘지난달 s일 ~ 이번 달 s일 전날’ (설정 탭에서 항목마다 고를 수 있어요)
  function rangeOf(ym, s) {
    if (s <= 1) return { from: `${ym}-01`, to: `${ym}-${pad(lastDayOf(ym))}` };
    const prev = addMonths(ym, -1);
    return { from: `${prev}-${pad(Math.min(s, lastDayOf(prev)))}`, to: addDays(`${ym}-${pad(Math.min(s, lastDayOf(ym)))}`, -1) };
  }
  const cycleRange = ym => rangeOf(ym, payday());
  const RANGE_ITEMS = [['expense', '월 누적 사용액', '대시보드 금액 카드 · 소비분류 도넛'], ['income', '월 누적 수입', '대시보드 금액 카드'], ['net', '월 잔액', '수입 − 지출 + 지난달 이월'], ['budget', '월 목표 사용금액', '자금 계획 탭 · 알림창'], ['saveGoal', '월 목표 저축 금액', '자금 계획 탭 · 축하 알림'], ['annual', '월별 총 사용금액', '월별 총 사용금액 탭'], ['plan', '잔액 부족 알림 (월급일)', '자금 계획 탭 · 달력 예상 잔액']];
  const startOf = k => k === 'plan' ? payday() : Math.min(31, Math.max(1, Number(data && data.settings && data.settings.ranges && data.settings.ranges[k]) || 1));
  const spanOf = (pm, s) => ({ from: rangeOf(pm[0], s).from, to: rangeOf(pm[pm.length - 1], s).to });
  const curYmOf = s => { const t = todayKey(), ym = ymOf(t); return t > rangeOf(ym, s).to ? addMonths(ym, 1) : ym; };
  const rangeTxt = r => `${shortDate(r.from)}~${shortDate(r.to)}`;
  const cycleOf = d => { const ym = ymOf(d); return d > cycleRange(ym).to ? addMonths(ym, 1) : ym; };
  const shortDate = k => `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}`;
  const cycleText = ym => { const r = cycleRange(ym); return `${shortDate(r.from)}~${shortDate(r.to)}`; };
  // 월 잔액: 그 주기의 수입 − 지출(− 적금) + 지난 주기에 남은 돈(남았을 때만 이월)
  const monthNetOf = ym => { const r = cycleRange(ym); return netSum(itemsBetween(r.from, r.to)); };
  function carryInto(ym) {
    const c = ix(); if (c.carry.has(ym)) return c.carry.get(ym);
    let cur = c.first && c.first < ym ? c.first : ym, carry = 0;
    for (let i = 0; i < 600 && cur < ym; i++) { if (c.carry.has(cur)) carry = c.carry.get(cur); else c.carry.set(cur, carry); carry = Math.max(0, monthNetOf(cur) + carry); cur = addMonths(cur, 1); }
    c.carry.set(ym, carry); return carry;
  }
  // 대시보드 ‘월 잔액’용 이월: 설정한 한 달 단위(기본 1일~말일)로 남은 돈만 다음 달로 넘겨요.
  function calCarryInto(ym, s = 1) {
    const c = ix(); if (!c.calCarry) c.calCarry = new Map(); const K = m => s + '|' + m; if (c.calCarry.has(K(ym))) return c.calCarry.get(K(ym));
    let cur = c.first && c.first < ym ? c.first : ym, carry = 0;
    for (let i = 0; i < 600 && cur < ym; i++) { if (c.calCarry.has(K(cur))) carry = c.calCarry.get(K(cur)); else c.calCarry.set(K(cur), carry); const r = rangeOf(cur, s); carry = Math.max(0, netSum(itemsBetween(r.from, r.to)) + carry); cur = addMonths(cur, 1); }
    c.calCarry.set(K(ym), carry); return carry;
  }
  // 실제 잔액 맞추기: 사용자가 적은 ‘그날까지 반영된 실제 잔액’이 있으면 그 뒤로는 거기서부터 더하고 빼요.
  const anchorOf = () => { const a = data && data.plan && data.plan.anchor; return a && /^\d{4}-\d{2}-\d{2}$/.test(a.date) && Number.isFinite(a.amount) ? a : null; };
  // 잔액을 맞춘 날의 내역은 이미 반영된 것으로 보되, 맞춘 뒤에 적은 내역(작성 시각 at)과 가상 지출은 더해요.
  const afterAnchor = (it, a) => it.sim || (it.at && a.at && it.at > a.at);
  const anchorDayNet = a => netSum(itemsBetween(a.date, a.date).filter(it => afterAnchor(it, a)));
  function balanceAt(d) {
    const a = anchorOf();
    if (a && d >= a.date) return a.amount + anchorDayNet(a) + netSum(itemsBetween(addDays(a.date, 1), d));
    const ym = cycleOf(d); return carryInto(ym) + netSum(itemsBetween(cycleRange(ym).from, d));
  }
  // 날짜별 하루 마감 잔액(예상)
  function balancesBetween(from, to) {
    const out = new Map(); if (from > to) return out;
    const byDate = new Map(); itemsBetween(from, to).forEach(it => byDate.set(it.date, (byDate.get(it.date) || 0) + netOf(it)));
    const a = anchorOf(); let bal = balanceAt(addDays(from, -1));
    for (let d = from, i = 0; d <= to && i < 1200; d = addDays(d, 1), i++) {
      if (a && d === a.date) bal = a.amount + anchorDayNet(a);
      else if ((!a || d < a.date) && d === cycleRange(cycleOf(d)).from) bal = carryInto(cycleOf(d)) + (byDate.get(d) || 0);
      else bal += byDate.get(d) || 0;
      out.set(d, bal);
    }
    return out;
  }
  // 예상 잔액을 믿을 만한지: 실제 잔액을 맞췄거나 수입을 하나라도 기록했을 때
  const hasBasis = () => !!anchorOf() || data.entries.some(e => e.kind === 'income') || data.recurring.some(r => r.kind === 'income');
  const signedMoney = v => (v < 0 ? '−' : '') + money(Math.abs(v));
  const signedShort = v => { const n = Math.abs(v); return (v < 0 ? '−' : '') + (n >= 1000000 && n < 1e8 ? `${Math.round(n / 10000)}만` : shortMoney(n)); };
  // 보는 기간: 1·3·6·12개월(위에서 고른 달까지) 또는 직접 입력. 모든 탭이 같은 기간을 따라요.
  const PERIOD_KEY = 'money-flow-period', ymRe = /^\d{4}-\d{2}$/;
  let period = { mode: '1', from: '', to: '' };
  try { const v = JSON.parse(localStorage.getItem(PERIOD_KEY) || 'null'); if (v && ['1', '3', '6', '12', 'custom'].includes(v.mode)) period = { mode: v.mode, from: v.from || '', to: v.to || '' }; } catch {}
  const addMonths = (ym, n) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  function periodMonths() {
    let from, to;
    if (period.mode === 'custom' && ymRe.test(period.from) && ymRe.test(period.to)) { from = period.from; to = period.to; if (from > to) [from, to] = [to, from]; }
    else { to = `${year}-${pad(month + 1)}`; from = addMonths(to, -((Number(period.mode) || 1) - 1)); }
    const list = []; for (let ym = from; ym <= to && list.length < 120; ym = addMonths(ym, 1)) list.push(ym);
    return list;
  }
  const ymText = ym => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
  function periodText(pm) {
    const a = pm[0], b = pm[pm.length - 1];
    if (pm.length === 1) return ymText(a);
    return a.slice(0, 4) === b.slice(0, 4) ? `${ymText(a)} ~ ${Number(b.slice(5, 7))}월` : `${ymText(a)} ~ ${ymText(b)}`;
  }
  function periodShort(pm) {
    const a = pm[0], b = pm[pm.length - 1];
    if (pm.length === 1) return `${Number(a.slice(5, 7))}월`;
    return a.slice(0, 4) === b.slice(0, 4) ? `${Number(a.slice(5, 7))}~${Number(b.slice(5, 7))}월` : `${a.slice(2, 4)}.${a.slice(5, 7)}~${b.slice(2, 4)}.${b.slice(5, 7)}`;
  }
  const rowLabel = (pm, i) => pm[0].slice(0, 4) === pm[pm.length - 1].slice(0, 4) ? `${pm[i].slice(5, 7)}월` : `${pm[i].slice(2, 4)}.${pm[i].slice(5, 7)}`;
  const periodBar = document.getElementById('periodBar');
  function syncPeriodUI() {
    periodBar.querySelectorAll('[data-period]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.period === period.mode)));
    document.getElementById('periodCustom').hidden = period.mode !== 'custom';
    document.getElementById('periodFrom').value = period.from; document.getElementById('periodTo').value = period.to;
  }
  function savePeriod() { try { localStorage.setItem(PERIOD_KEY, JSON.stringify(period)); } catch {} syncPeriodUI(); render(); }
  periodBar.addEventListener('click', event => {
    const b = event.target.closest('[data-period]'); if (!b) return;
    if (b.dataset.period === 'custom' && !(ymRe.test(period.from) && ymRe.test(period.to))) { const cur = periodMonths(); period.from = cur[0]; period.to = cur[cur.length - 1]; }
    period.mode = b.dataset.period; savePeriod();
  });
  ['periodFrom', 'periodTo'].forEach(id => document.getElementById(id).addEventListener('change', event => { if (!ymRe.test(event.target.value)) return; period[id === 'periodFrom' ? 'from' : 'to'] = event.target.value; savePeriod(); }));
  syncPeriodUI();
  const BAL_KEY = 'money-flow-show-bal';
  // 화면 한 부분이 오류가 나도 나머지는 그려지게 하고, 오류 종류·위치만 서버에 남겨요(내역·금액은 보내지 않음).
  function errText(e) { const st = String((e && e.stack) || '').split('\n').find(l => /app\.js/.test(l)) || ''; return `${(e && e.name) || 'Error'}: ${String((e && e.message) || e).slice(0, 120)} @ ${(st.match(/:(\d+):(\d+)/) || []).slice(1).join(':')}`; }
  function safe(tag, fn) { try { return fn(); } catch (e) { console.error(tag, e); try { reportSync('save_fail', '[화면 ' + tag + '] ' + errText(e)); } catch {} } }
  function render() {
    if (!data) return;
    schedulePushSync();
    document.getElementById('introTitle').textContent = data.title || DEFAULT_TITLE;
    dataVer++;
    const key = monthKey(), current = monthItems(key);
    const showBal = store.get(BAL_KEY) !== '0' && hasBasis(), bals = showBal ? balancesBetween(`${key}-01`, `${key}-${pad(lastDayOf(key))}`) : null, tKey = todayKey();
    document.getElementById('balToggle').hidden = !hasBasis(); document.getElementById('balToggle').setAttribute('aria-pressed', String(showBal));
    document.getElementById('monthTitle').textContent = `${year}년 ${month + 1}월`;
    document.getElementById('calendarHeading').innerHTML = `<span class="ch-m">${month + 1}월 </span>지출 일정`;
    document.getElementById('annualHeading').textContent = `${periodText(periodMonths())} 총 사용금액`;
    // 사용액·수입·잔액은 설정 탭에서 고른 기간 기준(기본 1일~말일)으로 셉니다.
    const pm = periodMonths(), multi = pm.length > 1, sum = items => items.reduce((total, item) => total + Number(item.amount), 0);
    const sE = startOf('expense'), sI = startOf('income'), sN = startOf('net'), rE = spanOf(pm, sE), rI = spanOf(pm, sI), rN = spanOf(pm, sN);
    const spendOf = list => { const ex = list.filter(item => item.kind === 'expense' && !item.noSum); return data.loan.exclude ? ex.filter(item => !isLoanCat(item.category)) : ex; };
    const rangedE = itemsBetween(rE.from, rE.to), expenses = rangedE.filter(item => item.kind === 'expense' && !item.noSum), counted = spendOf(rangedE);
    document.getElementById('periodLabel').textContent = periodText(pm);
    document.getElementById('expenseLabel').textContent = multi ? '기간 누적 사용액' : '월 누적 사용액';
    document.getElementById('incomeLabel').textContent = multi ? '기간 누적 수입' : '월 누적 수입';
    document.getElementById('netLabel').textContent = multi ? '기간 잔액' : '월 잔액';
    const interestThisMonth = sum(expenses.filter(item => isLoanCat(item.category)));
    document.getElementById('totalExpense').textContent = money(sum(counted));
    // 이번 달처럼 오늘 이후 예정 지출이 섞여 있으면 '오늘까지 · 예정'으로 나눠 보여 줍니다.
    const doneE = sum(counted.filter(item => item.date <= tKey)), planE = sum(counted) - doneE, noteE = document.getElementById('expenseNote');
    if (planE > 0 && doneE > 0) { document.getElementById('totalExpense').textContent = money(doneE); noteE.textContent = `+ 예정 ${money(planE)}`; }
    else noteE.textContent = (sE > 1 ? rangeTxt(rE) + ' ' : '') + (data.loan.exclude && interestThisMonth ? (multi ? '기간 지출' : '전체 지출') + ' · 대출 납부 제외' : sE > 1 ? '지출' : multi ? `${periodShort(pm)} 전체 지출` : '이달의 전체 지출');
    document.getElementById('savingSum').textContent = money(savedSoFar());
    const incomeTotal = sum(itemsBetween(rI.from, rI.to).filter(item => item.kind === 'income'));
    document.getElementById('totalIncome').textContent = money(incomeTotal);
    document.getElementById('incomeNote').textContent = sI > 1 ? `${rangeTxt(rI)} 수입` : multi ? `${periodShort(pm)} 수입` : '이달의 수입';
    const rangedN = itemsBetween(rN.from, rN.to), savingOut = data.savings.exclude ? sum(rangedN.filter(item => item.kind === 'saving')) : 0;
    const carry = calCarryInto(pm[0], sN), net = sum(rangedN.filter(item => item.kind === 'income')) - savingOut - sum(spendOf(rangedN)) + carry;
    document.getElementById('netNote').textContent = (sN > 1 ? rangeTxt(rN) + ' ' : '') + (savingOut ? '수입 − 지출 − 적금' : '수입 − 지출') + (carry ? (multi ? ' + 이전 달 이월' : ' + 지난달 이월') : '');
    document.getElementById('monthNet').textContent = (net > 0 ? '+' : net < 0 ? '−' : '') + money(Math.abs(net));
    const start = new Date(year, month, 1).getDay(), days = new Date(year, month + 1, 0).getDate(), count = Math.ceil((start + days) / 7);
    let html = '';
    for (let w = 0; w < count; w++) {
      html += '<div class="week">';
      let weekExpense = 0;
      for (let d = 0; d < 7; d++) {
        const date = w * 7 + d - start + 1, valid = date >= 1 && date <= days;
        const dateKey = `${key}-${pad(date)}`, items = valid ? current.filter(item => item.date === dateKey) : [];
        const dayExpense = sum(items.filter(item => item.kind === 'expense' && !item.noSum)), dayNoSum = sum(items.filter(item => item.kind === 'expense' && item.noSum)), toneExpense = dayExpense + sum(items.filter(item => item.kind === 'expense' && item.noSum && isLoanCat(item.category))), dayIncome = sum(items.filter(item => item.kind === 'income'));
        weekExpense += dayExpense;
        const today = valid && year === now.getFullYear() && month === now.getMonth() && date === now.getDate();
        const daySaving = sum(items.filter(item => item.kind === 'saving'));
        const tone = daySaving ? 'saving' : toneExpense > dayIncome ? 'spend' : dayIncome > toneExpense ? 'earn' : '';
        const toneLabel = tone === 'saving' ? ', 적금 넣은 날' : tone === 'spend' ? ', 지출이 더 많은 날' : tone === 'earn' ? ', 수입이 더 많은 날' : '';
        const anc = anchorOf(), bal = valid && bals && !(anc && dateKey < anc.date) ? bals.get(dateKey) : null, short = bal != null && bal < 0 && dateKey >= tKey;
        const isPay = valid && payday() > 1 && date === Math.min(payday(), days);
        html += `<div class="day ${valid ? '' : 'outside'} ${today ? 'today' : ''} ${tone}${short ? ' short' : ''}" ${valid ? `data-day="${dateKey}" tabindex="0" role="button" aria-label="${year}년 ${month + 1}월 ${date}일 상세 보기${toneLabel}${isPay ? ', 월급일' : ''}"` : ''}><span class="date">${valid ? date : ''}</span>${isPay ? '<span class="pay-badge" title="월급일 · 새 주기 시작">💰<span>월급일</span></span>' : ''}${valid ? [...data.savingAccts.filter(a => a.maturity === dateKey).map(a => `<span class="mature-badge" title="${escapeHtml(a.name)} 만기일">🎉<span>${escapeHtml(a.name)} 만기</span></span>`), ...data.loans.filter(l => l.maturity === dateKey).map(l => `<span class="mature-badge loan" title="${escapeHtml(l.name)} 만기일">🏁<span>${escapeHtml(l.name)} 만기</span></span>`)].join('') : ''}`;
        if (valid) html += `<span class="mini" aria-hidden="true">${dayExpense ? `<i class="amt-in mx">−${shortMoney(dayExpense)}</i>` : ''}${dayNoSum ? `<i class="amt-in mxn">−${shortMoney(dayNoSum)}</i>` : ''}${dayIncome ? `<i class="amt-in mi">+${shortMoney(dayIncome)}</i>` : ''}${daySaving ? `<i class="amt-in ms">적${shortMoney(daySaving)}</i>` : ''}${bal != null ? `<i class="amt-in mb"><span class="mbp">잔</span>${signedShort(bal)}</i>` : ''}</span>`;
        if (valid) {
          html += `<div class="entries">${items.map(item => `<button type="button" class="entry-item ${item.kind === 'expense' ? '' : escapeHtml(item.kind)}${item.rec ? ' rec' : ''}${item.noSum ? ' nosum' : ''}" data-id="${escapeHtml(item.id)}" title="${escapeHtml(entryLabel(item))}${item.rec ? (item.inst ? ' (카드 할부)' : ' (매달 반복)') : ''}">${item.rec ? (item.inst ? '<i class="rec-mark" aria-label="할부">💳</i>' : '<i class="rec-mark" aria-label="반복">↻</i>') : ''}<span class="amt-in">${entrySign(item)}${escapeHtml(money(item.amount))}</span> ${escapeHtml(entryLabel(item))}</button>`).join('')}</div><button type="button" class="add-entry" data-date="${dateKey}" aria-label="${month + 1}월 ${date}일 내역 추가">+ 내역 추가</button><span class="day-total"><span>지출 합계</span><b class="amt" tabindex="0" role="button">${dayExpense ? escapeHtml(money(dayExpense)) : '—'}</b></span>${bal != null ? `<span class="day-bal"><span>${dateKey > tKey ? '예상 잔액' : '잔액'}</span><b class="amt" tabindex="0" role="button">${escapeHtml(signedMoney(bal))}</b></span>` : ''}`;
        }
        html += '</div>';
      }
      html += `<div class="week-total"><span>주간 지출 합계</span><b class="amt" tabindex="0" role="button">${weekExpense ? escapeHtml(money(weekExpense)) : '—'}</b></div></div>`;
    }
    weeksEl.innerHTML = html;
    document.getElementById('categories').innerHTML = categories.map(name => {
      return `<div class="category" data-cat="${escapeHtml(name)}"><span class="name"><button type="button" class="cat-handle" aria-label="${escapeHtml(name)} 순서 바꾸기 (위·아래 화살표)" title="끌어서 순서 바꾸기"><i></i><i></i><i></i></button><i class="swatch" aria-hidden="true"></i><span class="cat-nm">${escapeHtml(name)}</span></span>${isLoanCat(name) ? `<button type="button" class="cat-del cat-lock" data-cat="${escapeHtml(name)}" data-lock="1" aria-label="${escapeHtml(name)} 삭제 (대출 계산에 쓰는 분류)" title="대출 계산에 쓰는 분류라 지울 수 없어요">🔒</button>` : `<button type="button" class="cat-del" data-cat="${escapeHtml(name)}" aria-label="${escapeHtml(name)} 분류 삭제" title="분류 삭제">×</button>`}</div>`;
    }).join('');
    safe('donut', () => renderDonut(data.loan.exclude ? expenses.filter(it => !isLoanCat(it.category)) : expenses, pm)); safe('cuttips', () => renderCutTips(expenses, pm));
    safe('dash', () => { renderDash(); applyDashBg(); }); safe('today', renderToday); safe('cap', renderCap);
    // 월별 총 사용금액: 월간 일정표의 지출을 달마다 자동으로 더해요(대출이자는 '제외하기'를 켰을 때만 빼요).
    const cardByMonth = pm.map(monthSpend);
    const cardTop = Math.max(...cardByMonth, 1), cardYear = cardByMonth.reduce((a, b) => a + b, 0);
    document.getElementById('annualList').innerHTML = cardByMonth.map((v, i) => `<div class="annual-row loan-row"><b>${rowLabel(pm, i)}</b><div class="bar" aria-hidden="true"><i style="width:${v ? Math.max(4, v / cardTop * 100) : 0}%"></i></div><span class="value${v ? '' : ' zero'}"><span class="amt" tabindex="0" role="button">${v ? escapeHtml(money(v)) : '—'}</span>${manualOf(pm[i]) != null ? '<span class="man" title="직접 입력한 금액">✍️</span>' : ''}</span></div>`).join('')
      + `<div class="annual-row loan-row"><b>합계</b><div></div><span class="value amt" tabindex="0" role="button">${escapeHtml(money(cardYear))}</span></div>`;
    document.getElementById('yearTotal').textContent = money(cardYear);
    safe('manual', renderManual);
    safe('noti', renderNotiDot); safe('level', renderLvBtn); safe('levelup', () => checkLevelUp());
    safe('theme', () => { const want = (data.settings && data.settings.theme) || DEFAULT_THEME; if (document.documentElement.dataset.theme !== want) applyTheme(want); renderThemeSw(); });
    safe('loan', renderLoan); safe('saving', renderSaving); safe('inst', renderInst); safe('plan', renderPlan); safe('budget', checkBudget); safe('savegoal', checkSaveGoal); safe('savetarget', checkSaveTarget);
    if (dayDialog.open) renderDay();
    { const ct = document.getElementById('calToday'), n = new Date(), cur = year === n.getFullYear() && month === n.getMonth(); if (ct) { ct.textContent = `${year}년 ${month + 1}월`; ct.title = cur ? '이번 달' : '눌러서 이번 달로'; ct.setAttribute('aria-label', cur ? `${year}년 ${month + 1}월 (이번 달)` : `${year}년 ${month + 1}월 · 눌러서 이번 달로 이동`); if (cur) ct.setAttribute('aria-current', 'date'); else ct.removeAttribute('aria-current'); } }
  }
  // 달별 총 사용금액: 직접 입력한 금액이 있으면 그 금액, 없으면 기록한 지출 합계(설정 탭 ‘월별 총 사용금액’ 기간 기준)
  const manualOf = ym => data.manualSpend && Number.isSafeInteger(data.manualSpend[ym]) ? data.manualSpend[ym] : null;
  function monthSpend(ym) {
    const m = manualOf(ym); if (m != null) return m;
    const r = rangeOf(ym, startOf('annual'));
    return itemsBetween(r.from, r.to).filter(item => item.kind === 'expense' && !item.noSum && !item.sim && !(data.loan.exclude && isLoanCat(item.category))).reduce((t, item) => t + Number(item.amount), 0);
  }
  function renderManual() {
    const cur = curYmOf(startOf('annual')), last = addMonths(cur, -1), ymEl = $d('manualYm');
    ymEl.max = last; if (!ymEl.value || ymEl.value > last) ymEl.value = last;
    const list = Object.entries(data.manualSpend || {}).filter(([, v]) => Number.isSafeInteger(v)).sort((a, b) => b[0].localeCompare(a[0]));
    $d('manualList').innerHTML = list.map(([ym, v]) => `<div class="manual-row"><span>${escapeHtml(ymText(ym))}</span><b class="amt" tabindex="0" role="button">${escapeHtml(money(v))}</b><button type="button" data-man-del="${escapeHtml(ym)}">지우기</button></div>`).join('');
  }
  bindMoneyInput($d('manualAmt'), false);
  $d('manualSave').addEventListener('click', () => {
    if (!data) return;
    const ymEl = $d('manualYm'), amtEl = $d('manualAmt'), ym = ymEl.value, v = Number((amtEl.value || '').replace(/\D/g, ''));
    const bad = (el, msg) => { el.setCustomValidity(msg); el.reportValidity(); el.setCustomValidity(''); };
    if (!/^\d{4}-\d{2}$/.test(ym) || ym > ymEl.max) return bad(ymEl, '지난 달 중에서 골라 주세요.');
    if (!amtEl.value.trim() || !Number.isSafeInteger(v)) return bad(amtEl, '그 달 총 지출을 적어 주세요.');
    data.manualSpend = { ...(data.manualSpend || {}), [ym]: v }; amtEl.value = '';
    save(); render(); toast(`${ymText(ym)} 지출을 ${money(v)}으로 적었어요`);
  });
  $d('manualAmt').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $d('manualSave').click(); } });
  $d('manualList').addEventListener('click', e => {
    const b = e.target.closest('[data-man-del]'); if (!b || !data) return;
    const ym = b.dataset.manDel, old = data.manualSpend[ym]; delete data.manualSpend[ym]; save(); render();
    toast(`${ymText(ym)} 직접 입력을 지웠어요`, '되돌리기', () => { if (!data) return; data.manualSpend[ym] = old; save(); render(); });
  });
  // 월급날 리포트: 월급날부터 일주일 동안 ‘지난달이 그 전달보다 얼마나 덜(더) 썼는지’를 알림에 띄워요.
  function paydayReport() {
    const t = todayKey(), p = payday(), sA = startOf('annual'), pd = ym => `${ym}-${pad(Math.min(p, lastDayOf(ym)))}`;
    const D = [ymOf(t), addMonths(ymOf(t), -1)].map(pd).find(d => d <= t && daysBetween(d, t) <= 6); if (!D) return null;
    const cur = D > rangeOf(ymOf(D), sA).to ? addMonths(ymOf(D), 1) : ymOf(D), last = addMonths(cur, -1), prev = addMonths(cur, -2);
    const a = monthSpend(last), b = monthSpend(prev); if (!a || !b) return null;
    return { D, last, prev, a, b, diff: a - b };
  }
  function renderSaving() {
    if (!data) return;
    const s = data.savings, t = todayKey();
    const pm = periodMonths(), months = pm.map(ym => { const items = monthItems(ym).filter(item => item.kind === 'saving'); const done = items.filter(item => item.date <= t).reduce((a, item) => a + Number(item.amount), 0), plan = items.reduce((a, item) => a + Number(item.amount), 0); return { done, plan }; });
    const top = Math.max(...months.map(m => m.plan), 1);
    document.getElementById('savingHeading').textContent = `${periodText(pm)} 적금`;
    document.getElementById('savingList').innerHTML = months.map((m, i) => { const planned = !m.done && m.plan; const v = m.done || m.plan; return `<div class="annual-row loan-row"><b>${rowLabel(pm, i)}</b><div class="bar" aria-hidden="true"><i class="${planned ? 'planned' : ''}" style="width:${v ? Math.max(4, v / top * 100) : 0}%"></i></div><span class="value amt${v ? '' : ' zero'}${planned ? ' planned' : ''}" tabindex="0" role="button">${v ? escapeHtml(money(v)) + (planned ? ' 예정' : '') : '—'}</span></div>`; }).join('')
      + `<div class="annual-row loan-row"><b>합계</b><div></div><span class="value amt" tabindex="0" role="button">${escapeHtml(money(months.reduce((a, m) => a + m.done, 0)))}</span></div>`;
    document.getElementById('savingExclude').checked = !!s.exclude;
    renderAccts('saving');
    document.getElementById('savingTotal').textContent = money(savedSoFar());
  }
  // 내 대출 잔액: 남은 원금(기준일) − 기준일 다음 날부터 오늘까지 ‘대출상환’으로 갚은 원금. 이자는 잔액을 줄이지 않아요.
  function renderLoan() {
    if (!data) return;
    const isLoan = item => item.kind === 'expense' && isLoanCat(item.category);
    const pm = periodMonths(), byMonth = pm.map(ym => monthItems(ym).filter(isLoan).reduce((t, item) => t + interestOf(item), 0));
    const top = Math.max(...byMonth, 1);
    document.getElementById('loanHeading').textContent = `${periodText(pm)} 대출이자`;
    document.getElementById('loanList').innerHTML = byMonth.map((v, i) => `<div class="annual-row loan-row"><b>${rowLabel(pm, i)}</b><div class="bar" aria-hidden="true"><i style="width:${v ? Math.max(4, v / top * 100) : 0}%"></i></div><span class="value amt${v ? '' : ' zero'}" tabindex="0" role="button">${v ? escapeHtml(money(v)) : '—'}</span></div>`).join('')
      + `<div class="annual-row loan-row"><b>합계</b><div></div><span class="value amt" tabindex="0" role="button">${escapeHtml(money(byMonth.reduce((a, b) => a + b, 0)))}</span></div>`;
    const sums = loanSums(null), withP = data.loans.filter(l => l.principal != null);
    document.getElementById('loanPaid').textContent = money(sums.interest);
    document.getElementById('loanRepaid').textContent = money(sums.repaid);
    document.getElementById('loanExclude').checked = !!data.loan.exclude;
    document.getElementById('loanBalance').textContent = !data.loans.length ? '대출을 추가하세요' : withP.length ? money(withP.reduce((t, l) => t + loanLeft(l), 0)) : '남은 원금을 입력하세요';
    $d('loanNotice').hidden = !data.loans.length || !!data.loanCalcNotice;
    renderAccts('loan');
  }
  // 오늘까지의 대출 기록(직접 적은 것 + 지난 고정 납부)에서 낸 이자 합계와 갚은 원금 합계 (id를 주면 그 대출만)
  function loanSums(id) {
    const t = todayKey(), mine = it => it.kind === 'expense' && isLoanCat(it.category) && it.date <= t && (id == null || loanOf(it) === id);
    const rec = data.recurring.some(r => r.kind === 'expense' && isLoanCat(r.category)) && ix().first ? itemsBetween(ix().first + '-01', t).filter(it => it.virtual && mine(it)) : [];
    const list = [...data.entries.filter(mine), ...rec], loan = id == null ? null : data.loans.find(l => l.id === id);
    return { interest: list.reduce((a, it) => a + interestOf(it), 0), repaid: list.filter(it => id == null ? true : !(loan && loan.asOf && it.date <= loan.asOf)).reduce((a, it) => a + principalOf(it), 0) };
  }
  const loanLeft = l => l.principal == null ? null : Number(l.principal) - loanSums(l.id).repaid;
  // ── 적금·대출 목록: 하나씩 카드로 보여 주고, ‘수정’을 누르면 그 카드에서 바로 고쳐요 ──
  const ymdRe = /^\d{4}-\d{2}-\d{2}$/;
  const acctEdit = { saving: null, loan: null };
  const newAcctId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).slice(0, 13);
  function ddayHtml(m) {
    if (!m || !ymdRe.test(m)) return '';
    const left = daysBetween(todayKey(), m), d = new Date(m + 'T00:00'), when = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]})`, mo = Math.floor(left / 30.44);
    return `<p class="mature-dday${left === 0 ? ' today' : left < 0 ? ' past' : ''}">${left > 0 ? `<b>D-${left}</b> 만기까지 ${mo >= 1 ? `약 ${mo}개월 ` : ''}남았어요 · ${when}` : left === 0 ? '<b>오늘이 만기예요!</b> 🎉' : `만기일이 ${-left}일 지났어요 · ${when}`}</p>`;
  }
  const dayOptions = sel => Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}"${i + 1 === sel ? ' selected' : ''}>${i + 1}일</option>`).join('');
  function acctFormHtml(k, a) {
    const nm = `<label class="loan-input"><span>이름</span><input name="name" type="text" maxlength="20" autocomplete="off" placeholder="${k === 'saving' ? '예: 청년도약계좌' : '예: 전세대출'}" value="${escapeHtml(a.name || '')}"></label>`;
    const mat = `<label class="loan-input"><span>만기일</span><input name="maturity" type="date" value="${escapeHtml(a.maturity || '')}"></label>`;
    const acts = `<div class="acct-actions">${a.id ? '<button type="button" class="loan-btn ghost del" data-act="del">삭제</button>' : ''}<span></span><button type="button" class="loan-btn ghost" data-act="cancel">취소</button><button type="button" class="loan-btn solid" data-act="save">저장</button></div>`;
    if (k === 'loan') return nm + `<div class="saving-two"><label class="loan-input"><span>남은 원금</span><input name="principal" type="text" inputmode="numeric" autocomplete="off" placeholder="예: 150,000,000" value="${a.principal != null ? Number(a.principal).toLocaleString('ko-KR') : ''}"></label><label class="loan-input"><span>기준일</span><input name="asOf" type="date" value="${escapeHtml(a.asOf || (a.id ? '' : todayKey()))}"></label></div><p class="acct-hint">은행 앱에 나오는 ‘대출 잔액(남은 원금)’과 그 날짜를 적어 주세요. 그 다음 날부터 ‘대출상환’으로 적은 원금만큼 줄어요. 기준일을 비우면 지금까지의 모든 상환을 빼요.</p>` + mat + acts;
    const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
    return nm + `<div class="loan-input"><span>납입 방식</span><div class="seg" role="radiogroup" aria-label="납입 방식"><button type="button" role="radio" data-auto="1" aria-checked="${!!a.auto}">매달 자동이체</button><button type="button" role="radio" data-auto="0" aria-checked="${!a.auto}">직접 입력</button></div></div>
      <div class="acct-auto"${a.auto ? '' : ' hidden'}><label class="loan-input"><span>월 납입액</span><input name="amount" type="text" inputmode="numeric" autocomplete="off" placeholder="예: 300,000" value="${a.amount ? Number(a.amount).toLocaleString('ko-KR') : ''}"></label>
      <div class="saving-two"><label class="loan-input"><span>이체일</span><select name="day">${dayOptions(Number(a.day) || 25)}</select></label><label class="loan-input"><span>시작 월</span><input name="start" type="month" value="${escapeHtml(a.start || ym)}"></label></div></div>`
      + `<p class="acct-hint"${a.auto ? ' hidden' : ''}>직접 입력이면 월간 일정표에서 구분을 ‘적금’으로 기록한 금액이 쌓여요.</p>` + mat + acts;
  }
  function acctViewHtml(k, a) {
    if (k === 'loan') {
      const s = loanSums(a.id), p = a.principal, asOf = ymdRe.test(a.asOf || '') ? `${Number(a.asOf.slice(5, 7))}/${Number(a.asOf.slice(8, 10))} 기준 ` : '';
      return `<div class="acct-top"><b>${escapeHtml(a.name)}</b><button type="button" class="loan-btn ghost sm" data-act="edit">수정</button></div>
        <div class="acct-line"><span>${asOf}남은 원금</span><b class="amt" tabindex="0" role="button">${p == null ? '—' : escapeHtml(money(p))}</b></div>
        <div class="acct-line"><span>갚은 원금${asOf ? ' (그 뒤)' : ''}</span><b class="amt" tabindex="0" role="button">${s.repaid ? '−' + escapeHtml(money(s.repaid)) : '0원'}</b></div>
        <div class="acct-line"><span>낸 이자 합계</span><b class="amt" tabindex="0" role="button">${escapeHtml(money(s.interest))}</b></div>
        <div class="acct-line strong"><span>지금 잔액</span><b class="amt" tabindex="0" role="button">${p == null ? '남은 원금을 입력하세요' : escapeHtml(money(loanLeft(a)))}</b></div>${ddayHtml(a.maturity)}`;
    }
    return `<div class="acct-top"><b>${escapeHtml(a.name)}</b><button type="button" class="loan-btn ghost sm" data-act="edit">수정</button></div>
      <div class="acct-meta">${a.auto && a.amount ? `매달 ${Number(a.day)}일 자동이체 · <span class="amt-in">${escapeHtml(money(a.amount))}</span>` : '직접 입력'}</div>
      <div class="acct-line strong"><span>쌓인 금액</span><b class="amt" tabindex="0" role="button">${escapeHtml(money(savedSoFar(a.id)))}</b></div>${ddayHtml(a.maturity)}`;
  }
  function renderAccts(k) {
    const box = $d(k === 'saving' ? 'savingAccts' : 'loanAccts'), list = k === 'saving' ? data.savingAccts : data.loans, ed = acctEdit[k];
    // 고치던 칸의 값은 다시 그려도 지켜요(다른 기기에서 동기화돼 화면이 새로 그려질 때 등).
    const open = box.querySelector('.acct.editing'), draft = open ? Object.fromEntries([...open.querySelectorAll('[name]')].map(el => [el.name, el.value])) : null, draftAuto = open && open.querySelector('[data-auto][aria-checked=true]');
    let shown = list;
    if (k === 'loan') {
      // 정렬: 만기 임박순(만기 없음은 뒤) · 잔액 적은/많은 순(대출금 없음은 뒤). 선택은 기기 간에 같이 저장돼요.
      const how = data.loanSort || '', left = loanLeft;
      const last = (x, y, cmp) => x == null ? (y == null ? 0 : 1) : y == null ? -1 : cmp(x, y);
      if (how === 'dday') shown = [...list].sort((a, b) => last(a.maturity || null, b.maturity || null, (x, y) => x.localeCompare(y)));
      else if (how === 'low') shown = [...list].sort((a, b) => last(left(a), left(b), (x, y) => x - y));
      else if (how === 'high') shown = [...list].sort((a, b) => last(left(a), left(b), (x, y) => y - x));
      $d('loanSort').hidden = list.length < 2; $d('loanSort').value = how;
    }
    const cards = shown.map(a => `<div class="acct${ed === a.id ? ' editing' : ''}" data-id="${escapeHtml(a.id)}">${ed === a.id ? acctFormHtml(k, a) : acctViewHtml(k, a)}</div>`);
    if (ed === 'new') cards.push(`<div class="acct editing" data-id="new"><p class="acct-new">${k === 'saving' ? '새 적금' : '새 대출'}</p>${acctFormHtml(k, k === 'saving' ? { auto: true, day: 25 } : {})}</div>`);
    box.innerHTML = cards.join('') || `<p class="acct-empty">${k === 'saving' ? '아직 등록한 적금이 없어요. 적금마다 이름·납입액·만기일을 따로 적어 둘 수 있어요.' : '아직 등록한 대출이 없어요. 대출마다 이름·대출금·만기일을 따로 적어 둘 수 있어요.'}</p>`;
    const now2 = box.querySelector('.acct.editing');
    if (draft && now2 && open.dataset.id === now2.dataset.id) { Object.entries(draft).forEach(([n, v]) => { const el = now2.querySelector(`[name="${n}"]`); if (el) el.value = v; }); if (draftAuto) setAcctAuto(now2, draftAuto.dataset.auto === '1'); }
    $d(k === 'saving' ? 'savingAdd' : 'loanAdd').hidden = !!ed;
  }
  // ── 내 할부: 카드 할부를 하나씩 카드로 보여 주고, 매달 결제일에 회차와 함께 달력에 들어가요 ──
  let instEdit = null;
  const instRules = () => data.recurring.filter(r => r.inst && r.kind === 'expense');
  const instEnd = r => addMonths(r.start, Number(r.inst.months) - (Number(r.inst.paid) || 0) - 1);
  // 그 할부의 달력 내역(그달만 고친 것 포함)
  const instItems = r => itemsBetween(`${r.start}-01`, `${instEnd(r)}-${pad(lastDayOf(instEnd(r)))}`).filter(it => it.rec === r.id);
  function instStat(r) {
    const t = todayKey(), items = instItems(r), done = items.filter(it => it.date <= t);
    return { k: (Number(r.inst.paid) || 0) + done.length, left: items.filter(it => it.date > t).reduce((a, it) => a + Number(it.amount), 0), next: items.find(it => it.date > t) || null };
  }
  function instFormHtml(r) {
    const ii = r.inst || {}, n = Number(ii.months) || 3, ym = ymOf(todayKey());
    const cats = categories.filter(c => !isLoanCat(c)), cat = r.category && cats.includes(r.category) ? r.category : cats.includes('쇼핑') ? '쇼핑' : cats[0] || '';
    const mOpts = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 36].map(m => `<option value="${m}"${m === n ? ' selected' : ''}>${m}개월</option>`).join('');
    const pOpts = Array.from({ length: n }, (_, i) => `<option value="${i}"${i === (Number(ii.paid) || 0) ? ' selected' : ''}>${i ? `${i}회차까지 냈어요` : '아직 안 냈어요'}</option>`).join('');
    return `<label class="loan-input"><span>무엇을 샀나요</span><input name="name" type="text" maxlength="20" autocomplete="off" placeholder="예: 노트북" value="${escapeHtml(r.memo || '')}"></label>
      <div class="saving-two"><label class="loan-input"><span>카드 (선택)</span><input name="card" type="text" maxlength="12" autocomplete="off" placeholder="예: 신한카드" value="${escapeHtml(ii.card || '')}"></label><label class="loan-input"><span>소비분류</span><select name="category">${cats.map(c => `<option${c === cat ? ' selected' : ''}>${escapeHtml(c)}</option>`).join('')}</select></label></div>
      <div class="saving-two"><label class="loan-input"><span>총 결제 금액</span><input name="total" type="text" inputmode="numeric" autocomplete="off" placeholder="예: 1,200,000" value="${ii.total ? Number(ii.total).toLocaleString('ko-KR') : ''}"></label><label class="loan-input"><span>할부 개월</span><select name="months">${mOpts}</select></label></div>
      <div class="saving-two"><label class="loan-input"><span>결제일</span><select name="day">${dayOptions(Number(r.day) || 14)}</select></label><label class="loan-input"><span>이미 낸 회차</span><select name="paid">${pOpts}</select></label></div>
      <label class="loan-input"><span>다음 결제 월</span><input name="start" type="month" value="${escapeHtml(r.start || ym)}"></label>
      <p class="acct-hint inst-preview" aria-live="polite"></p>
      <div class="acct-actions">${r.id ? '<button type="button" class="loan-btn ghost del" data-act="del">삭제</button>' : ''}<span></span><button type="button" class="loan-btn ghost" data-act="cancel">취소</button><button type="button" class="loan-btn solid" data-act="save">저장</button></div>`;
  }
  // 입력하는 동안 ‘매달 얼마 × 몇 회 · 언제 끝나는지’를 바로 보여 줘요.
  function instPreview(card) {
    const val = n => (card.querySelector(`[name="${n}"]`) || {}).value || '', total = Number(val('total').replace(/\D/g, '')), months = Number(val('months')) || 0, paid = Number(val('paid')) || 0, start = /^\d{4}-\d{2}$/.test(val('start')) ? val('start') : null;
    const pSel = card.querySelector('[name="paid"]');
    if (pSel && pSel.options.length !== months) { const keep = Math.min(paid, months - 1); pSel.innerHTML = Array.from({ length: months }, (_, i) => `<option value="${i}"${i === keep ? ' selected' : ''}>${i ? `${i}회차까지 냈어요` : '아직 안 냈어요'}</option>`).join(''); }
    const el = card.querySelector('.inst-preview'); if (!el) return;
    if (!total || !months || !start) { el.textContent = '총 결제 금액과 개월 수를 적으면 매달 낼 금액을 보여 드려요. 할부 수수료(이자)는 계산하지 않아요.'; return; }
    const ii = { total, months }, p = Math.min(Number(card.querySelector('[name="paid"]').value) || 0, months - 1), left = months - p, end = addMonths(start, left - 1);
    const first = instAmt(ii, 1) !== instBase(ii) && p === 0 ? ` (1회차는 ${money(instAmt(ii, 1))})` : '';
    el.textContent = `매달 ${money(instBase(ii))}${first} · 남은 ${left}회 · ${ymText(start)}부터 ${ymText(end)}까지 달력에 들어가요. 할부 수수료(이자)는 계산하지 않아요.`;
  }
  function instViewHtml(r) {
    const ii = r.inst, st = instStat(r), n = Number(ii.months), doneAll = st.k >= n, pct = Math.round(Math.min(st.k, n) / n * 100);
    return `<div class="acct-top"><b>${escapeHtml(r.memo || '할부')}</b><button type="button" class="loan-btn ghost sm" data-act="edit">수정</button></div>
      <div class="acct-meta">${ii.card ? escapeHtml(ii.card) + ' · ' : ''}${n}개월 할부 · 매달 ${recDayText(r.day)} · ${escapeHtml(r.category || '')}</div>
      <div class="inst-prog" role="img" aria-label="${n}회 중 ${Math.min(st.k, n)}회 냈어요"><i style="width:${pct}%"></i></div>
      <div class="acct-line"><span>총 결제 금액</span><b class="amt" tabindex="0" role="button">${escapeHtml(money(ii.total))}</b></div>
      <div class="acct-line"><span>매달 할부금</span><b class="amt" tabindex="0" role="button">${escapeHtml(money(instBase(ii)))}</b></div>
      <div class="acct-line"><span>낸 회차</span><b>${Math.min(st.k, n)} / ${n}회</b></div>
      <div class="acct-line strong"><span>${doneAll ? '다 갚았어요 🎉' : '남은 할부금'}</span><b class="amt" tabindex="0" role="button">${doneAll ? escapeHtml(ymText(instEnd(r))) + ' 완납' : escapeHtml(money(st.left))}</b></div>
      ${!doneAll && st.next ? `<p class="mature-dday">다음 결제 <b>${Number(st.next.date.slice(5, 7))}/${Number(st.next.date.slice(8, 10))}</b> · ${escapeHtml(money(st.next.amount))} · ${escapeHtml(ymText(instEnd(r)))}에 끝나요</p>` : ''}`;
  }
  function renderInst() {
    if (!data) return;
    const t = todayKey(), rules = instRules(), pm = periodMonths();
    const months = pm.map(ym => { const items = monthItems(ym).filter(it => it.kind === 'expense' && it.inst || (it.rec && rules.some(r => r.id === it.rec))); return { done: items.filter(it => it.date <= t).reduce((a, it) => a + Number(it.amount), 0), plan: items.reduce((a, it) => a + Number(it.amount), 0) }; });
    const top = Math.max(...months.map(m => m.plan), 1);
    $d('instHeading').textContent = `${periodText(pm)} 할부금`;
    $d('instList').innerHTML = months.map((m, i) => { const v = m.plan, planned = v && !m.done; return `<div class="annual-row loan-row"><b>${rowLabel(pm, i)}</b><div class="bar" aria-hidden="true"><i class="${planned ? 'planned' : ''}" style="width:${v ? Math.max(4, v / top * 100) : 0}%"></i></div><span class="value amt${v ? '' : ' zero'}${planned ? ' planned' : ''}" tabindex="0" role="button">${v ? escapeHtml(money(v)) + (planned ? ' 예정' : '') : '—'}</span></div>`; }).join('')
      + `<div class="annual-row loan-row"><b>합계</b><div></div><span class="value amt" tabindex="0" role="button">${escapeHtml(money(months.reduce((a, m) => a + m.plan, 0)))}</span></div>`;
    const box = $d('instAccts'), open = box.querySelector('.acct.editing'), draft = open ? Object.fromEntries([...open.querySelectorAll('[name]')].map(el => [el.name, el.value])) : null;
    const stats = new Map(rules.map(r => [r.id, instStat(r)])), active = r => stats.get(r.id).k < Number(r.inst.months);
    const shown = [...rules].sort((a, b) => (active(b) - active(a)) || instEnd(a).localeCompare(instEnd(b)));
    const cards = shown.map(r => `<div class="acct${instEdit === r.id ? ' editing' : ''}${active(r) ? '' : ' inst-done'}" data-id="${escapeHtml(r.id)}">${instEdit === r.id ? instFormHtml(r) : instViewHtml(r)}</div>`);
    if (instEdit === 'new') cards.push(`<div class="acct editing" data-id="new"><p class="acct-new">새 할부</p>${instFormHtml({})}</div>`);
    box.innerHTML = cards.join('') || '<p class="acct-empty">아직 등록한 할부가 없어요. 카드로 할부 결제한 걸 적어 두면 매달 결제일에 회차와 함께 달력에 들어가요.</p>';
    const now2 = box.querySelector('.acct.editing');
    if (draft && now2 && open.dataset.id === now2.dataset.id) Object.entries(draft).forEach(([n, v]) => { const el = now2.querySelector(`[name="${n}"]`); if (el) el.value = v; });
    if (now2) instPreview(now2);
    $d('instAdd').hidden = !!instEdit;
    const ym = ymOf(t), cur = monthItems(ym).filter(it => it.inst || (it.rec && rules.some(r => r.id === it.rec)));
    $d('instMonth').textContent = money(cur.reduce((a, it) => a + Number(it.amount), 0));
    $d('instLeft').textContent = money([...stats.values()].reduce((a, s) => a + s.left, 0));
  }
  function saveInst(card) {
    const id = card.dataset.id, val = n => (card.querySelector(`[name="${n}"]`) || {}).value || '', bad = (n, msg) => { const el = card.querySelector(`[name="${n}"]`); el.setCustomValidity(msg); el.reportValidity(); el.setCustomValidity(''); };
    const name = val('name').trim(), totalS = val('total').replace(/\D/g, ''), total = Number(totalS), months = Number(val('months')), paid = Number(val('paid')) || 0, start = val('start');
    if (!name) return bad('name', '무엇을 샀는지 적어 주세요.');
    if (!totalS || !Number.isSafeInteger(total) || total < months) return bad('total', '총 결제 금액을 적어 주세요.');
    if (!/^\d{4}-\d{2}$/.test(start)) return bad('start', '다음 결제 월을 골라 주세요.');
    if (!(months >= 2 && months <= 36) || paid < 0 || paid >= months) return bad('paid', '이미 낸 회차를 다시 골라 주세요.');
    const rec = { kind: 'expense', category: val('category') || '', amount: Math.floor(total / months), memo: name, day: Number(val('day')) || 1, start, end: addMonths(start, months - paid - 1), inst: { total, months, paid, ...(val('card').trim() ? { card: val('card').trim() } : {}) } };
    if (id === 'new') data.recurring.push({ id: newAcctId(), skips: [], ...rec });
    else { const r = data.recurring.find(x => x.id === id); if (!r) return; Object.assign(r, rec); r.skips = (r.skips || []).filter(x => x >= r.start && x <= r.end); }
    instEdit = null; save(); render();
  }
  $d('instAdd').addEventListener('click', () => { if (!data) return; instEdit = 'new'; render(); const f = $d('instAccts').querySelector('.acct.editing input'); if (f) f.focus(); });
  $d('instAccts').addEventListener('click', e => {
    const card = e.target.closest('.acct'); if (!card || !data) return;
    const act = e.target.closest('[data-act]'); if (!act) return;
    if (act.dataset.act === 'edit') { instEdit = card.dataset.id; render(); const f = $d('instAccts').querySelector('.acct.editing input'); if (f) f.focus(); }
    else if (act.dataset.act === 'cancel') { instEdit = null; render(); }
    else if (act.dataset.act === 'save') saveInst(card);
    else if (act.dataset.act === 'del') {
      const r = data.recurring.find(x => x.id === card.dataset.id); if (!r) return;
      if (!confirm(`‘${r.memo || '할부'}’ 할부를 지울까요?\n달력에 들어간 이 할부의 회차도 모두 사라져요.`)) return;
      data.recurring = data.recurring.filter(x => x !== r); data.entries = data.entries.filter(x => x.rec !== r.id);
      instEdit = null; save(); render();
    }
  });
  $d('instAccts').addEventListener('input', e => { if (e.target.name === 'total') formatMoneyField(e.target, false); const c = e.target.closest('.acct.editing'); if (c) instPreview(c); });
  $d('instAccts').addEventListener('change', e => { const c = e.target.closest('.acct.editing'); if (c) instPreview(c); });
  const openInst = id => { instEdit = id || null; render(); openTab('tab-inst', id ? $d('instAccts').querySelector(`.acct[data-id="${CSS.escape(id)}"]`) : null); };
  $d('loanSort').addEventListener('change', e => { if (!data) return; if (e.target.value) data.loanSort = e.target.value; else delete data.loanSort; save(); renderAccts('loan'); });
  function setAcctAuto(card, on) {
    card.querySelectorAll('[data-auto]').forEach(b => b.setAttribute('aria-checked', String((b.dataset.auto === '1') === on)));
    const auto = card.querySelector('.acct-auto'); if (auto) auto.hidden = !on;
    const hint = card.querySelector('.acct-hint'); if (hint) hint.hidden = on;
  }
  function saveAcct(k, card) {
    const id = card.dataset.id, val = n => (card.querySelector(`[name="${n}"]`) || {}).value || '', name = val('name').trim(), num = n => { const d = val(n).replace(/\D/g, ''); return d && Number.isSafeInteger(Number(d)) ? Number(d) : null; };
    const nameEl = card.querySelector('[name="name"]'), list = k === 'saving' ? data.savingAccts : data.loans;
    if (!name) { nameEl.setCustomValidity('이름을 적어 주세요.'); nameEl.reportValidity(); nameEl.setCustomValidity(''); return; }
    const maturity = ymdRe.test(val('maturity')) ? val('maturity') : null;
    let rec;
    if (k === 'saving') {
      const auto = card.querySelector('[data-auto="1"]').getAttribute('aria-checked') === 'true', amount = num('amount');
      if (auto && !amount) { const el = card.querySelector('[name="amount"]'); el.setCustomValidity('월 납입액을 적어 주세요.'); el.reportValidity(); el.setCustomValidity(''); return; }
      rec = { name, auto, amount, day: Number(val('day')) || 25, start: /^\d{4}-\d{2}$/.test(val('start')) ? val('start') : `${now.getFullYear()}-${pad(now.getMonth() + 1)}`, maturity };
    } else rec = { name, principal: num('principal'), asOf: ymdRe.test(val('asOf')) ? val('asOf') : null, maturity };
    if (id === 'new') list.push({ id: newAcctId(), ...rec }); else Object.assign(list.find(a => a.id === id) || {}, rec);
    acctEdit[k] = null; save(); render();
  }
  ['saving', 'loan'].forEach(k => {
    const box = $d(k === 'saving' ? 'savingAccts' : 'loanAccts');
    box.addEventListener('click', e => {
      const card = e.target.closest('.acct'); if (!card || !data) return;
      const auto = e.target.closest('[data-auto]'); if (auto) { setAcctAuto(card, auto.dataset.auto === '1'); return; }
      const act = e.target.closest('[data-act]'); if (!act) return;
      if (act.dataset.act === 'edit') { acctEdit[k] = card.dataset.id; render(); const f = box.querySelector('.acct.editing input'); if (f) f.focus(); }
      else if (act.dataset.act === 'cancel') { acctEdit[k] = null; render(); }
      else if (act.dataset.act === 'save') saveAcct(k, card);
      else if (act.dataset.act === 'del') {
        const list = k === 'saving' ? data.savingAccts : data.loans, a = list.find(x => x.id === card.dataset.id); if (!a) return;
        if (!confirm(`‘${a.name}’을(를) 목록에서 지울까요?\n달력에 기록한 내역은 지워지지 않아요.`)) return;
        if (k === 'saving') data.savingAccts = list.filter(x => x !== a); else data.loans = list.filter(x => x !== a);
        acctEdit[k] = null; save(); render();
      }
    });
    box.addEventListener('input', e => { if (e.target.name === 'amount' || e.target.name === 'principal') formatMoneyField(e.target, false); });
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); const card = e.target.closest('.acct'); if (card) saveAcct(k, card); } else if (e.key === 'Escape') { acctEdit[k] = null; render(); } });
    $d(k === 'saving' ? 'savingAdd' : 'loanAdd').addEventListener('click', () => { if (!data) return; acctEdit[k] = 'new'; render(); const f = box.querySelector('.acct.editing input'); if (f) f.focus(); });
  });
  // ── 자금 계획 탭 ──────────────────────────────────────────────
  // 오늘부터 다음 관리 주기 끝까지, 하루 마감 잔액을 그래프와 목록으로 보여 줘요.
  const dayLabel = k => { const d = new Date(k + 'T00:00'); return `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`; };
  function planHorizon() { const t = todayKey(); return { from: t, to: cycleRange(addMonths(cycleOf(t), 1)).to }; }
  // 금액 칸: 쉼표를 넣어 보여 주고, 커서 위치를 지켜요(맨 앞 − 허용).
  function bindMoneyInput(el, allowNeg) { el.addEventListener('input', () => formatMoneyField(el, allowNeg)); }
  function formatMoneyField(el, allowNeg) {
    {
      const caret = el.selectionStart ?? el.value.length, neg = allowNeg && /^\s*[-−]/.test(el.value);
      const digitsBefore = el.value.slice(0, caret).replace(/\D/g, '').length, digits = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''), amount = Number(digits);
      if (digits && !Number.isSafeInteger(amount)) return;
      el.value = (neg ? '−' : '') + (digits ? amount.toLocaleString('ko-KR') : '');
      let pos = neg ? 1 : 0; for (let seen = 0; pos < el.value.length && seen < digitsBefore; pos++) if (/\d/.test(el.value[pos])) seen++;
      if (document.activeElement === el) el.setSelectionRange(pos, pos);
    }
  }
  const readMoney = el => { const digits = el.value.replace(/\D/g, ''); if (!digits) return null; const v = Number(digits); return Number.isSafeInteger(v) ? (/^\s*[-−]/.test(el.value) ? -v : v) : null; };
  function renderAnchor() {
    const a = anchorOf(), el = $d('anchorAmount'), t = todayKey();
    if (document.activeElement !== el) el.value = a ? (a.amount < 0 ? '−' : '') + Math.abs(a.amount).toLocaleString('ko-KR') : '';
    $d('anchorClear').hidden = !a;
    const age = a ? daysBetween(a.date, t) : 0;
    $d('anchorNote').textContent = a ? `${dayLabel(a.date)} 기준으로 맞춘 잔액이에요.${age > 14 ? ` ${age}일 지났으니 다시 맞추면 더 정확해요.` : ''}` : '아직 맞추지 않았어요. 지금은 기록한 수입·지출만으로 계산해요.';
  }
  bindMoneyInput($d('anchorAmount'), true);
  bindMoneyInput(document.getElementById('entryAmount'), false);
  bindMoneyInput(document.getElementById('entryInterest'), false);
  ['entryAmount', 'entryInterest'].forEach(id => document.getElementById(id).addEventListener('input', () => { if (!document.getElementById('interestField').hidden) syncInterestNote(); }));
  document.getElementById('loanNoticeOk').addEventListener('click', () => { if (!data) return; data.loanCalcNotice = 1; save(); render(); });
  function saveAnchor() {
    if (!data) return; const v = readMoney($d('anchorAmount'));
    if (v == null) { delete data.plan.anchor; } else data.plan.anchor = { date: todayKey(), amount: v, at: Date.now() };
    $d('anchorAmount').blur(); save(); render();
  }
  $d('anchorSave').addEventListener('click', saveAnchor);
  $d('anchorAmount').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveAnchor(); } });
  $d('anchorClear').addEventListener('click', () => { if (!data) return; delete data.plan.anchor; save(); render(); });
  $d('balToggle').addEventListener('click', () => { store.set(BAL_KEY, store.get(BAL_KEY) === '0' ? '1' : '0'); render(); });
  // 고정 지출·수입 목록
  function renderRecList() {
    const ym = ymOf(todayKey()), rules = data.recurring.filter(r => !r.end || r.end >= ym).sort((a, b) => Number(a.day) - Number(b.day) || (a.kind === 'income' ? -1 : 1));
    $d('recList').innerHTML = rules.length ? rules.map(r => `<button type="button" class="rec-row ${escapeHtml(r.kind)}" data-rec="${escapeHtml(r.id)}"><span><b>${escapeHtml(r.memo || r.category || '수입')}</b><small>매달 ${recDayText(r.day)} · ${r.kind === 'income' ? escapeHtml(r.category || '수입') : escapeHtml(r.category)}${r.noSum ? ' · 합계 제외' : ''}${r.start > ym ? ` · ${ymText(r.start)}부터` : ''}${r.end ? ` · ${ymText(r.end)}까지` : ''}</small></span><b class="amt-in">${r.kind === 'income' ? '+' : '−'}${escapeHtml(money(r.amount))}</b></button>`).join('')
      : '<p class="plan-empty small">아직 없어요. 월세·통신비·구독료·보험료·월급을 등록해 보세요.</p>';
    // 한 달 기준 합계: 목록에 보이는 규칙을 모두 더해요(다음 달부터 시작하는 것도 포함). 금액을 바꿔 이어진 규칙(이번 달까지 + 다음 달부터)은 한 번만 세요.
    const continued = r => r.start > ym && rules.some(o => o !== r && o.kind === r.kind && (o.memo || '') === (r.memo || '') && (o.category || '') === (r.category || '') && o.end === addMonths(r.start, -1));
    const tot = kind => rules.filter(r => r.kind === kind && !continued(r)).reduce((t, r) => t + Number(r.amount), 0), out = tot('expense'), inc = tot('income');
    $d('recTotal').innerHTML = rules.length ? `<span>매달 고정 지출 <b class="amt" tabindex="0" role="button">${escapeHtml(money(out))}</b></span><span>고정 수입 <b class="amt" tabindex="0" role="button">${escapeHtml(money(inc))}</b></span>` : '';
  }
  // 고정 내역은 회차가 아니라 규칙 자체를 열어요. 바꾸거나 지우면 이번 달부터 적용되고, 지난 기록은 남겨요.
  let ruleEditing = null;
  $d('recList').addEventListener('click', e => {
    const row = e.target.closest('[data-rec]'); if (!row || !data) return;
    const rule = data.recurring.find(r => r.id === row.dataset.rec); if (rule && rule.inst) { openInst(rule.id); return; } if (rule) openRule(rule);
  });
  function openRule(rule) {
    ruleEditing = rule;
    const list = rule.kind === 'income' ? INCOME_CATS : categories, cats = rule.category && !list.includes(rule.category) ? [rule.category, ...list] : list;
    $d('ruleCatLabel').textContent = rule.kind === 'income' ? '수입 분류' : '소비분류';
    $d('ruleCategory').innerHTML = (rule.kind === 'income' ? '<option value="">분류 없음</option>' : '') + cats.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
    $d('ruleCategory').value = rule.category || (rule.kind === 'income' ? '' : cats[0]);
    $d('ruleDay').innerHTML = Array.from({ length: 30 }, (_, i) => `<option value="${i + 1}">매달 ${i + 1}일</option>`).join('') + '<option value="31">매달 말일</option>';
    $d('ruleDay').value = String(Math.min(31, Number(rule.day) || 1));
    $d('ruleAmount').value = Number(rule.amount).toLocaleString('ko-KR');
    $d('ruleMemo').value = rule.memo || '';
    $d('ruleNoSumField').hidden = rule.kind !== 'expense'; $d('ruleNoSum').checked = !!rule.noSum;
    $d('ruleMemo').placeholder = rule.kind === 'income' ? '예: 월급' : '예: 월세';
    $d('ruleInfo').textContent = `↻ ${rule.kind === 'income' ? '수입' : '지출'} · ${ymText(rule.start)}부터${rule.end ? ` ${ymText(rule.end)}까지` : ''}`;
    $d('ruleDialog').showModal();
  }
  // 이번 달 회차가 이미 지났으면 실제 기록으로 굳혀서, 규칙을 바꾸거나 지워도 그대로 남게 해요.
  function pinPassedThisMonth(rule) {
    const ym = ymOf(todayKey()), t = todayKey();
    const v = recurFor(ym).find(it => it.rec === rule.id);
    if (v && v.date < t) { const { virtual, id, ...rest } = v; data.entries.push({ ...rest, id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, at: Date.now() }); }
  }
  $d('ruleForm').addEventListener('submit', e => {
    e.preventDefault(); const rule = ruleEditing; if (!rule || !data || !$d('ruleDialog').open) return;
    const amount = readMoney($d('ruleAmount'));
    if (!amount || amount <= 0) { $d('ruleAmount').setCustomValidity('1원 이상의 금액을 입력해 주세요.'); $d('ruleAmount').reportValidity(); $d('ruleAmount').setCustomValidity(''); return; }
    const next = { category: $d('ruleCategory').value || '', amount, day: Number($d('ruleDay').value) || 1, memo: $d('ruleMemo').value.trim(), noSum: rule.kind === 'expense' && $d('ruleNoSum').checked };
    if (next.category === rule.category && next.amount === Number(rule.amount) && next.day === Number(rule.day) && next.memo === (rule.memo || '') && next.noSum === !!rule.noSum) { $d('ruleDialog').close(); return; }
    const ym = ymOf(todayKey());
    pinPassedThisMonth(rule);
    if (rule.start < ym) {
      // 지난 달까지는 옛 규칙, 이번 달부터는 새 규칙이에요.
      const nr = { ...rule, ...next, id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, start: ym, skips: (rule.skips || []).filter(x => x >= ym) };
      if (!isLoanCat(nr.category)) delete nr.loan; if (nr.category !== '대출상환') delete nr.interest; if (!nr.noSum) delete nr.noSum;
      rule.end = addMonths(ym, -1); rule.skips = (rule.skips || []).filter(x => x < ym);
      data.entries.forEach(en => { if (en.rec === rule.id && en.recYm >= ym) en.rec = nr.id; });
      data.recurring.push(nr);
    } else { Object.assign(rule, next); if (!isLoanCat(rule.category)) delete rule.loan; if (rule.category !== '대출상환') delete rule.interest; if (!rule.noSum) delete rule.noSum; }
    save(); $d('ruleDialog').close(); render();
  });
  $d('ruleDelete').addEventListener('click', () => {
    const rule = ruleEditing; if (!rule || !data) return;
    if (!confirm(`‘${rule.memo || rule.category || '고정 내역'}’을 지울까요?\n이번 달부터 더 생기지 않아요. 지난 기록은 그대로 남아요.`)) return;
    const ym = ymOf(todayKey()), t = todayKey();
    pinPassedThisMonth(rule);
    // 이번 달부터의 회차: 이미 지난 건 일반 기록으로 남기고, 앞으로의 것만 지워요.
    data.entries = data.entries.filter(en => !(en.rec === rule.id && en.recYm >= ym && en.date >= t));
    data.entries.forEach(en => { if (en.rec === rule.id && en.recYm >= ym) { delete en.rec; delete en.recYm; } });
    if (rule.start >= ym) data.recurring = data.recurring.filter(r => r !== rule); else { rule.end = addMonths(ym, -1); rule.skips = (rule.skips || []).filter(x => x < ym); }
    save(); $d('ruleDialog').close(); render();
  });
  $d('ruleClose').addEventListener('click', () => $d('ruleDialog').close());
  bindMoneyInput($d('ruleAmount'), false);
  $d('recAdd').addEventListener('click', () => { if (data) openEntry(todayKey(), null, { repeat: true }); });
  // ── 잔액 부족 경고 ─────────────────────────
  const bufferOf = () => Math.max(0, Number(data.plan.buffer) || 0);
  function planAlerts() {
    if (!hasBasis()) return null;
    const hz = planHorizon(), bals = balancesBetween(hz.from, hz.to), buffer = bufferOf(), keys = [...bals.keys()];
    let neg = null, low = null;
    keys.forEach((k, i) => {
      const v = bals.get(k);
      if (v < 0 && !neg) { let worst = v, back = null; for (let j = i; j < keys.length; j++) { const w = bals.get(keys[j]); if (w >= 0) { back = keys[j]; break; } worst = Math.min(worst, w); } neg = { k, v, worst, back }; }
      if (buffer && v < buffer && !low) low = { k, v };
    });
    const cause = k => itemsBetween(k, k).filter(it => it.kind === 'expense').sort((a, b) => b.amount - a.amount)[0];
    return { hz, neg, low: neg && low && low.k >= neg.k ? null : low, cause, buffer };
  }
  function alertText(al) {
    if (al.neg) {
      const c = al.cause(al.neg.k), when = al.neg.k === todayKey() ? '지금' : `${dayLabel(al.neg.k)}${c ? ` ${entryLabel(c)} 뒤` : ''}`;
      return { tone: 'bad', title: `${when} 잔액이 부족해요`, html: `최대 <b class="amt-in">${escapeHtml(money(-al.neg.worst))}</b>이 모자라요${al.neg.back ? ` · ${dayLabel(al.neg.back)}에 다시 채워져요` : ''}` };
    }
    if (al.low) { const c = al.cause(al.low.k); return { tone: 'warn', title: `${dayLabel(al.low.k)}${c ? ` ${entryLabel(c)} 뒤` : ''} 잔액이 빠듯해요`, html: `남겨 둘 돈 <b class="amt-in">${escapeHtml(money(al.buffer))}</b>보다 적은 <b class="amt-in">${escapeHtml(signedMoney(al.low.v))}</b>까지 줄어요` }; }
    return { tone: 'ok', title: `${dayLabel(al.hz.to)}까지 잔액이 부족한 날이 없어요`, html: '예정된 지출을 모두 내도 괜찮아요' };
  }
  // ── 오늘 쓸 수 있는 돈 ─────────────────────────
  // 다음 월급날 전까지 날짜별 예상 잔액 중 가장 적은 날을 기준으로, 남겨 둘 돈(비상금)을 빼고 남은 날수로 나눠요.
  // 오늘 쓴 돈은 잔액에 이미 빠져 있으니 되돌려 더한 뒤 나누고(이중 차감 방지), ‘오늘 남은 돈 = 하루 권장 − 오늘 쓴 돈’으로 보여 줘요.
  function todayBudget() {
    if (!data || !hasBasis()) return null;
    const t = todayKey(), end = cycleRange(cycleOf(t)).to, days = daysBetween(t, end) + 1, buffer = bufferOf();
    // 오늘 나간 고정 지출(매달 반복)은 ‘오늘 쓴 돈’이 아니라 이미 정해진 돈으로 봐요: 잔액에서 빠진 채로 두고 하루 몫에서도 빼지 않아요.
    const todayEx = itemsBetween(t, t).filter(it => it.kind === 'expense' && !it.sim), outOf = list => list.reduce((a, it) => a + Math.max(0, -netOf(it)), 0);
    const spent = outOf(todayEx.filter(it => !it.rec)), fixedToday = outOf(todayEx.filter(it => it.rec));
    const bals = balancesBetween(t, end); let minK = t, min = Infinity; bals.forEach((v, k) => { if (v < min) { min = v; minK = k; } });
    const minEx = min + spent, perDay = Math.max(0, Math.floor((minEx - buffer) / days / 100) * 100);
    return { t, end, days, buffer, spent, fixedToday, minK, minEx, perDay, left: perDay - spent, start: balanceAt(addDays(t, -1)), nextPay: addDays(end, 1), paySet: !!(data.plan && data.plan.payday) };
  }
  // 목표 기준: 월 목표 사용금액에서 어제까지 쓴 돈과 남은 예정 지출(고정지출·미리 적은 지출)을 빼고 남은 날(오늘 포함)로 나눠요. 홈의 월 목표 카드와 같은 숫자예요.
  const todayMode = () => data && data.plan && data.plan.todayBasis === 'goal' ? 'goal' : 'balance';
  function goalBudget() {
    const n = data && budgetNow(); if (!n) return null;
    const t = todayKey(), sumOf = list => list.reduce((a, it) => a + Number(it.amount), 0);
    const todayEx = expensesBetween(t, t), spent = sumOf(todayEx.filter(it => !it.sim && !it.rec)), fixedToday = sumOf(todayEx.filter(it => !it.sim && it.rec)), simToday = sumOf(todayEx.filter(it => it.sim));
    const before = sumOf(expensesBetween(n.r.from, addDays(t, -1))), upcoming = (t < n.r.to ? sumOf(expensesBetween(addDays(t, 1), n.r.to)) : 0) + simToday + fixedToday, days = Math.max(1, n.daysLeft);
    const perDay = Math.max(0, Math.floor((n.goal - before - upcoming) / days / 100) * 100);
    return { t, mode: 'goal', goal: n.goal, before, upcoming, spent, fixedToday, days, perDay, left: perDay - spent, end: n.r.to, label: n.label };
  }
  const todayView = () => todayMode() === 'goal' ? goalBudget() : todayBudget();
  // 이번 달 저축할 수 있는 돈 = 이번 달 수입(예정 포함) − 오늘까지 쓴 돈(고정 지출·대출 포함) − 남은 예정 지출
  // ‘지출 합계에서 제외’한 내역과 적금 입금은 지출로 보지 않아요. 기간은 설정 탭 ‘월 잔액’ 기준을 따라요.
  function saveCap() {
    const sN = startOf('net'), cyc = curYmOf(sN), r = rangeOf(cyc, sN), t = todayKey(), items = itemsBetween(r.from, r.to).filter(it => !it.sim), sumOf = list => list.reduce((a, it) => a + Number(it.amount), 0);
    const inc = items.filter(it => it.kind === 'income'), ex = items.filter(it => it.kind === 'expense' && !it.noSum);
    const income = sumOf(inc), incomePlan = sumOf(inc.filter(it => it.date > t)), spent = sumOf(ex.filter(it => it.date <= t)), planned = sumOf(ex.filter(it => it.date > t));
    return { income, incomePlan, spent, planned, cap: income - spent - planned, label: sN > 1 ? rangeTxt(r) : `${Number(cyc.slice(5))}월` };
  }
  function renderCap() {
    const box = $d('capCard'); if (!box || !data) return;
    const c = saveCap(), am = v => `<span class="amt" tabindex="0" role="button" title="눌러서 금액 가리기/보이기">${escapeHtml(v)}</span>`;
    if (!c.income) {
      box.innerHTML = `<div class="tc-top"><p class="tc-label" id="capLabel">💰 이번 달 저축할 수 있는 돈</p><span class="tc-dday">${escapeHtml(c.label)}</span></div><p class="tc-sub" style="margin-top:8px;color:#4c6489">이번 달 수입(월급 등)을 기록하면, 쓴 돈과 남은 예정 지출을 빼고 얼마나 저축할 수 있는지 알려 드려요.</p>`;
      return;
    }
    const neg = c.cap < 0, pct = v => Math.max(0, Math.min(100, v / c.income * 100)), rate = Math.round(c.cap / c.income * 100);
    box.innerHTML = `<div class="tc-top"><p class="tc-label" id="capLabel">💰 이번 달 저축할 수 있는 돈</p><span class="tc-dday">${escapeHtml(c.label)}</span></div>
      <b class="tc-big${neg ? ' neg' : ''}">${am((neg ? '−' : '') + money(Math.abs(c.cap)))}</b>
      <p class="tc-sub">${neg ? `이대로면 수입보다 ${am(money(-c.cap))} 더 쓰게 돼요` : `수입의 <b>${rate}%</b>를 남길 수 있어요`}</p>
      <div class="cap-bar" role="img" aria-label="수입 중 쓴 돈 ${Math.round(pct(c.spent))}%, 예정 지출 ${Math.round(pct(c.planned))}%"><i class="sp" style="width:${pct(c.spent)}%"></i><i class="pl" style="width:${Math.min(pct(c.planned), 100 - pct(c.spent))}%"></i></div>
      <div class="cap-legend"><span class="sp">쓴 돈</span><span class="pl">예정 지출</span><span class="sv">저축 가능</span></div>
      <details class="tc-why"><summary>계산 근거 보기</summary><div class="tc-rows">
        <div class="tc-row"><span>이번 달 수입${c.incomePlan ? ' (들어올 돈 포함)' : ''}</span><b>${am(money(c.income))}</b></div>
        <div class="tc-row"><span>오늘까지 쓴 돈 (고정 지출 포함)</span><b>−${am(money(c.spent))}</b></div>
        <div class="tc-row"><span>남은 예정 지출</span><b>−${am(money(c.planned))}</b></div>
        <div class="tc-row eq"><span>저축할 수 있는 돈</span><b>${am((neg ? '−' : '') + money(Math.abs(c.cap)))}</b></div>
      </div><p class="tc-note">고정 지출·대출 납부·할부까지 모두 지출로 세요. ‘지출 합계에서 제외’한 내역과 적금 입금은 빼고 계산해요.</p></details>`;
  }
  function renderToday() {
    const box = $d('todayCard'); if (!box) return;
    if (todayMode() === 'goal') return renderTodayGoal(box);
    const b = todayBudget(), am = v => `<span class="amt" tabindex="0" role="button" title="눌러서 금액 가리기/보이기">${escapeHtml(v)}</span>`;
    if (!b) {
      box.className = 'today-card need';
      box.innerHTML = `<div class="tc-top"><p class="tc-label" id="todayLabel">💡 오늘 쓸 수 있는 돈</p></div><p>수입을 기록하거나 자금 계획에서 <b>‘지금 잔액 맞추기’</b>를 하면, 다음 월급날까지 하루에 얼마씩 써도 되는지 알려 드려요.</p><button type="button" class="tc-go" data-go-plan>자금 계획 열기</button>`;
      return;
    }
    const dd = daysBetween(b.t, b.nextPay), ddTxt = `${b.paySet ? '월급날까지' : `${Number(b.nextPay.slice(5, 7))}월 1일까지`} ${dd <= 0 ? 'D-DAY' : 'D-' + dd}`;
    const tight = b.perDay <= 0;
    box.className = 'today-card' + (tight ? ' tight' : '');
    const big = tight ? '0원' : money(Math.max(0, b.left));
    const sub = tight ? `${dayLabel(b.minK)}에 잔액이 가장 적어져요${b.buffer ? ' (남겨 둘 돈 포함)' : ''}` : `하루 권장 <b>${am(money(b.perDay))}</b> · 오늘 쓴 돈 <b>${am(money(b.spent))}</b>${b.fixedToday ? ` · 오늘 고정 지출 ${am(money(b.fixedToday))}은 따로 빼 뒀어요` : ''}`;
    const over = tight ? `<p class="tc-over">월급날 전까지 여유가 없어요. 꼭 필요한 지출만 해 주세요.</p>` : b.left < 0 ? `<p class="tc-over">오늘 권장액보다 ${am(money(-b.left))} 더 썼어요. 내일부터 하루 권장액이 조금 줄어요.</p>` : '';
    box.innerHTML = `<div class="tc-top"><p class="tc-label" id="todayLabel">${tight ? '🟡 ' : ''}오늘 쓸 수 있는 돈 · 잔액 기준</p><span class="tc-dday">${escapeHtml(ddTxt)}</span></div>
      <b class="tc-big">${am(big)}</b><p class="tc-sub">${sub}</p>${over}
      <div class="tc-acts"><details class="tc-why"><summary>계산 근거 보기</summary><div class="tc-rows">
        <div class="tc-row"><span>오늘 시작 잔액 (어제 마감)</span><b>${am(signedMoney(b.start))}</b></div>
        <div class="tc-row"><span>${escapeHtml(dayLabel(b.end))}까지 가장 적을 때 (${escapeHtml(dayLabel(b.minK))})</span><b>${am(signedMoney(b.minEx))}</b></div>
        <div class="tc-row"><span>남겨 둘 돈 (비상금)</span><b>−${am(money(b.buffer))}</b></div>
        <div class="tc-row"><span>남은 날 (오늘 포함)</span><b>${b.days}일</b></div>
        <div class="tc-row eq"><span>하루 권장액</span><b>${am(money(b.perDay))}</b></div>
      </div><p class="tc-note">입력한 내역으로 계산한 추정이에요. 목표 기준은 자금 계획 → 계산 기준에서 고를 수 있어요.${b.paySet ? '' : ' 월급일을 정하면 월급날 기준으로 계산해요.'}</p>${b.paySet ? '' : '<button type="button" class="tc-go" data-go-plan>월급일 정하기</button>'}</details><button type="button" class="tc-buy" data-buy>🛒 이거 사도 될까?</button></div>`;
  }
  function renderTodayGoal(box) {
    const b = goalBudget(), am = v => `<span class="amt" tabindex="0" role="button" title="눌러서 금액 가리기/보이기">${escapeHtml(v)}</span>`;
    if (!b) {
      box.className = 'today-card need';
      box.innerHTML = `<div class="tc-top"><p class="tc-label" id="todayLabel">💡 오늘 쓸 수 있는 돈 · 목표 기준</p></div><p>아래 <b>‘월 목표 사용금액’</b>을 정하면, 목표를 지키려면 하루에 얼마씩 써도 되는지 알려 드려요.</p><button type="button" class="tc-go" data-go-goal>목표 정하기</button>`;
      return;
    }
    const tight = b.perDay <= 0;
    box.className = 'today-card' + (tight ? ' tight' : '');
    const big = tight ? '0원' : money(Math.max(0, b.left));
    const sub = tight ? `이번 목표(${escapeHtml(money(b.goal))})를 이미 다 썼어요` : `하루 권장 <b>${am(money(b.perDay))}</b> · 오늘 쓴 돈 <b>${am(money(b.spent))}</b>${b.fixedToday ? ` · 오늘 고정 지출 ${am(money(b.fixedToday))}은 따로 빼 뒀어요` : ''}`;
    const over = tight ? `<p class="tc-over">목표를 넘었어요. 남은 기간은 꼭 필요한 지출만 해 주세요.</p>` : b.left < 0 ? `<p class="tc-over">오늘 권장액보다 ${am(money(-b.left))} 더 썼어요. 내일부터 하루 권장액이 조금 줄어요.</p>` : '';
    box.innerHTML = `<div class="tc-top"><p class="tc-label" id="todayLabel">${tight ? '🟡 ' : ''}오늘 쓸 수 있는 돈 · 목표 기준</p><span class="tc-dday">${escapeHtml(`${dayLabel(b.end)}까지 ${b.days}일`)}</span></div>
      <b class="tc-big">${am(big)}</b><p class="tc-sub">${sub}</p>${over}
      <div class="tc-acts"><details class="tc-why"><summary>계산 근거 보기</summary><div class="tc-rows">
        <div class="tc-row"><span>월 목표 사용금액 (${escapeHtml(b.label)})</span><b>${am(money(b.goal))}</b></div>
        <div class="tc-row"><span>어제까지 쓴 돈</span><b>−${am(money(b.before))}</b></div>
        <div class="tc-row"><span>${b.fixedToday ? '오늘 고정 지출 + ' : ''}${escapeHtml(dayLabel(b.end))}까지 예정 지출</span><b>−${am(money(b.upcoming))}</b></div>
        <div class="tc-row"><span>남은 날 (오늘 포함)</span><b>${b.days}일</b></div>
        <div class="tc-row eq"><span>하루 권장액</span><b>${am(money(b.perDay))}</b></div>
      </div><p class="tc-note">예정 지출은 고정 지출과 달력에 미리 적은 지출이에요. 통장 잔액 기준은 자금 계획 → 계산 기준에서 고를 수 있어요.</p></details><button type="button" class="tc-buy" data-buy>🛒 이거 사도 될까?</button></div>`;
  }
  function goGoal() {
    const box = $d('budgetBox'); if (!box) return;
    document.getElementById('tab-plan').click();
    box.scrollIntoView({ behavior: 'smooth', block: 'center' }); const inp = $d('budgetInput'); if (inp && !inp.closest('[hidden]')) setTimeout(() => inp.focus({ preventScroll: true }), 300);
  }
  $d('todayCard').addEventListener('click', e => { if (e.target.closest('[data-go-goal]')) goGoal(); else if (e.target.closest('[data-go-plan]')) { const t = document.getElementById('tab-plan'); t.click(); } else if (e.target.closest('[data-buy]')) openBuy(); });
  // 홈에서 여는 ‘이거 사도 될까?’: 자금 계획 탭의 같은 입력칸·결과를 시트로 잠깐 옮겨 와요(닫으면 제자리로).
  const buySheet = $d('buySheet'), simHome = $d('simResult').parentNode, simFormEl = simHome.querySelector('.sim-form');
  function openBuy() {
    if (!data) return;
    $d('buyBody').append(simFormEl, $d('simResult'));
    if (!$d('simDate').value || $d('simDate').value < todayKey()) $d('simDate').value = todayKey();
    renderSim(); buySheet.showModal(); $d('simAmount').focus();
  }
  buySheet.addEventListener('close', () => { simHome.append(simFormEl, $d('simResult')); });
  $d('buyClose').addEventListener('click', () => buySheet.close());
  buySheet.addEventListener('click', e => { if (e.target === buySheet) buySheet.close(); });
  function renderPlanToday() {
    const al = planAlerts();
    if (!al) { $d('planAlert').innerHTML = '<div class="alert-card ok"><i aria-hidden="true">💡</i><div><b>잔액 부족 미리 알림</b><p>수입을 기록하거나 ‘지금 잔액 맞추기’를 하면 앞으로 잔액이 부족해지는 날을 미리 알려 드려요.</p></div></div>'; return; }
    const a = alertText(al);
    $d('planAlert').innerHTML = `<div class="alert-card ${a.tone}"><i aria-hidden="true">${a.tone === 'ok' ? '✅' : a.tone === 'warn' ? '🟡' : '⚠️'}</i><div><b>${escapeHtml(a.title)}</b><p>${a.html}</p></div></div>`;
  }
  bindMoneyInput($d('bufferAmount'), false);
  let planSetTimer = null;
  $d('planSetSave').addEventListener('click', () => {
    if (!data) return; const v = readMoney($d('bufferAmount'));
    if (v) data.plan.buffer = v; else delete data.plan.buffer;
    const pd = Number($d('paydaySel').value) || 1; if (pd > 1) data.plan.payday = pd; else delete data.plan.payday;
    if ($d('todayBasisSel').value === 'goal') data.plan.todayBasis = 'goal'; else delete data.plan.todayBasis;
    save(); render(); $d('planSetSaved').hidden = false; clearTimeout(planSetTimer); planSetTimer = setTimeout(() => { $d('planSetSaved').hidden = true; }, 2200);
  });
  $d('bufferAmount').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $d('planSetSave').click(); } });
  // ── 목표 금액 도달 예상 (여러 목표 · 비율로 나누기) ─────────────────────────
  // data.saveTargets = [{ id, amount, name?, base?, since, pct, celebrated? }] (최대 5개). base = 지금 모아 둔 돈(직접 입력).
  // 이번 달 남는 돈 = 이번 달 수입(예정 포함) − 이번 달 지출(오늘까지 쓴 돈 + 남은 날 예상). 적금 입금·소비분류 ‘저축’·‘적금’·합계 제외 내역은 빼요.
  // 남는 돈을 목표마다 정한 비율(pct)로 나눠요. 비율 합계가 100이 아니면 합계에 맞춰 나눠요(예: 60·60 → 50%·50%).
  const ST_MAX = 5;
  const stList = () => (data && Array.isArray(data.saveTargets) ? data.saveTargets : []).filter(g => Number(g.amount) > 0);
  function savePool() {
    const t = todayKey(), ym = t.slice(0, 7), from = `${ym}-01`, end = `${ym}-${pad(lastDayOf(ym))}`;
    const isSpend = it => it.kind === 'expense' && !it.noSum && !it.sim && !isSavingItem(it);
    const outOf = list => list.filter(isSpend).reduce((a, it) => a + Math.max(0, -netOf(it)), 0);
    const income = itemsBetween(from, end).filter(it => it.kind === 'income' && !it.sim).reduce((a, it) => a + Number(it.amount), 0);
    const first = data.entries.reduce((m, e) => (!m || e.date < m ? e.date : m), null) || t;
    const pFrom = [addDays(t, -30), first].sort().pop(), n = Math.max(1, daysBetween(pFrom, t));
    const pace = outOf(itemsBetween(pFrom, addDays(t, -1))) / n, spentSoFar = outOf(itemsBetween(from, t)), todaySpent = outOf(itemsBetween(t, t));
    const spend = spentSoFar + Math.max(0, pace - todaySpent) + pace * daysBetween(t, end);
    const keptCache = new Map(), keptOf = m => { if (!keptCache.has(m)) { const list = monthItems(m); keptCache.set(m, list.filter(it => it.kind === 'income' && !it.sim).reduce((a, it) => a + Number(it.amount), 0) - outOf(list)); } return keptCache.get(m); };
    return { ym, income, spend: Math.round(spend / 1000) * 1000, monthly: Math.round((income - spend) / 1000) * 1000, keptOf };
  }
  function saveTargetsNow() {
    const list = stList(); if (!list.length) return [];
    const P = savePool(), total = list.reduce((a, g) => a + (Number(g.pct) > 0 ? Number(g.pct) : 0), 0) || list.length;
    return list.map(g => {
      const goal = Number(g.amount), share = (Number(g.pct) > 0 ? Number(g.pct) : (total === list.length ? 1 : 0)) / total;
      // 모아 둔 돈 = 입력한 금액 + 목표를 정한 달부터 지난달까지 달마다 남긴 돈 × 비율. 이번 달은 끝나야 더해요.
      const since = /^\d{4}-\d{2}$/.test(g.since || '') ? g.since : P.ym; let kept = 0;
      for (let m = since, i = 0; m < P.ym && i < 600; m = addMonths(m, 1), i++) kept += P.keptOf(m) * share;
      kept = Math.round(kept);
      const base = Number(g.base) || 0, saved = Math.max(0, base + kept), monthly = Math.round(P.monthly * share / 1000) * 1000, left = goal - saved;
      let when = null, months = 0;
      if (left > 0 && monthly > 0) { months = Math.ceil(left / monthly); when = addMonths(P.ym, months - 1); }
      return { id: g.id, g, goal, name: (g.name || '').trim(), pct: Number(g.pct) || 0, share, base, kept, since, saved, income: P.income, spend: P.spend, pool: P.monthly, monthly, left, when, months, progress: saved / goal * 100 };
    });
  }
  let stEditing = null, stTimer = null; // null · 'new' · 목표 id
  // 목표 금액을 다 모으면 입장할 때처럼 축하포를 한 번 터뜨려요(목표마다 한 번, 기기 간에도 동기화).
  function checkSaveTarget(tries = 0) {
    clearTimeout(stTimer); if (!data) return;
    const all = saveTargetsNow(); let changed = false;
    all.forEach(n => { if (!n.g.since) { n.g.since = todayKey().slice(0, 7); changed = true; } if (n.progress < 100 && n.g.celebrated) { delete n.g.celebrated; changed = true; } });
    if (changed) save();
    const n = all.find(x => x.progress >= 100 && !x.g.celebrated); if (!n) return;
    const busy = shell.hidden || !$d('guide').hidden || !$d('welcome').hidden || !$d('budgetPop').hidden || document.querySelector('dialog[open]');
    if (busy) { if (tries < 240) stTimer = setTimeout(() => checkSaveTarget(tries + 1), 500); return; }
    n.g.celebrated = true; save();
    showConfetti('🎉 목표 달성!', `${n.name ? n.name + ' ' : '목표 금액 '}${money(n.goal)}을 모두 모았어요`, 'goal-party.webp');
  }
  function renderSaveTarget() {
    if (!data) return;
    const all = saveTargetsNow(), form = $d('stForm'), listEl = $d('stList');
    const amt = v => `<b class="amt" tabindex="0" role="button">${escapeHtml(money(v))}</b>`, ymTxt = ym => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;
    $d('stHelp').hidden = !!all.length && !stEditing;
    $d('stAdd').hidden = !all.length || !!stEditing || all.length >= ST_MAX;
    // 매달 남는 돈을 어떻게 나누는지 한 줄로 보여 줘요.
    const sum = all.reduce((a, n) => a + n.pct, 0);
    $d('stSplit').hidden = all.length < 2;
    if (all.length >= 2) $d('stSplit').innerHTML = `이번 달처럼 매달 약 ${amt(all[0].pool)} 남기면 ${all.map(n => `${escapeHtml(n.name || '목표')} <b>${Math.round(n.share * 100)}%</b>`).join(' · ')}로 나눠 모아요${sum !== 100 ? ` <span class="warn">(정한 비율 합계 ${sum}% → 비율에 맞춰 나눴어요)</span>` : ''}`;
    // 고치던 칸은 다시 그려도 지켜요.
    if (form.parentNode !== $d('stBox')) $d('stBox').insertBefore(form, $d('stBox').querySelector('.sg-foot'));
    listEl.innerHTML = all.map(n => {
      const done = n.left <= 0, basis = `<span class="st-why">이번 달 수입 ${escapeHtml(money(n.income))} − 지출 예상 ${escapeHtml(money(n.spend))}${all.length > 1 ? ` · 그중 ${Math.round(n.share * 100)}%` : ''}</span>`;
      const note = done ? `<span class="done">🎉 목표 달성!</span>` + (n.saved > n.goal ? ` 목표보다 ${amt(n.saved - n.goal)} 더 모았어요` : ' 목표만큼 모았어요')
        : n.when ? (n.kept ? `${escapeHtml(n.since.replace('-', '년 '))}월부터 남긴 돈 ${amt(n.kept)} 포함 · ` : '') + `매달 약 ${amt(n.monthly)}씩 모으면 <b>${ymTxt(n.when)}</b>${n.months === 1 ? ' 말' : ''}에 목표에 닿아요 (앞으로 ${n.months}개월)<br>${basis}`
        : `이번 달은 남는 돈이 없어요 (약 ${amt(n.monthly)}). 지출을 줄이거나 수입을 기록하면 도달 시기를 알려 드려요.<br>${basis}`;
      return `<div class="st-item" data-st="${escapeHtml(n.id)}"${stEditing === n.id ? ' hidden' : ''}><div class="st-item-head"><span><b>${escapeHtml(n.name || '목표')}</b>${all.length > 1 ? `<span class="st-share">${Math.round(n.share * 100)}%</span>` : ''}</span><button type="button" class="loan-btn" data-st-edit="${escapeHtml(n.id)}">수정</button></div>
        <div class="bg-nums"><div><small>지금 모아 둔 돈 · ${Math.floor(n.progress)}%</small>${amt(n.saved)}</div><div class="bg-goal"><small>목표</small>${amt(n.goal)}</div></div>
        <div class="bg-bar sg-bar${done ? ' done' : ''}" role="img" aria-label="목표의 ${Math.floor(n.progress)}% 모음"><i style="width:${Math.min(100, n.progress)}%"></i></div><p class="bg-note">${note}</p></div>`;
    }).join('');
    const editing = stEditing || (!all.length ? 'new' : null);
    form.hidden = !editing;
    if (!editing) return;
    const cur = editing === 'new' ? null : (data.saveTargets || []).find(g => g.id === editing);
    const item = cur && listEl.querySelector(`[data-st="${CSS.escape(cur.id)}"]`);
    if (item) listEl.insertBefore(form, item.nextSibling); else $d('stBox').insertBefore(form, $d('stBox').querySelector('.sg-foot'));
    $d('stFormTitle').textContent = cur ? `‘${cur.name || '목표'}’ 고치기` : all.length ? '새 목표' : '목표 정하기';
    $d('stClear').hidden = !cur; $d('stCancel').hidden = !all.length;
    if (!form.contains(document.activeElement) && form.dataset.for !== editing) {
      form.dataset.for = editing; const g = cur || {}, others = all.filter(n => n.id !== editing).reduce((a, n) => a + n.pct, 0);
      $d('stName').value = g.name || ''; $d('stAmount').value = g.amount ? Number(g.amount).toLocaleString('ko-KR') : ''; $d('stBase').value = g.base ? Number(g.base).toLocaleString('ko-KR') : '';
      $d('stPct').value = g.pct || (others < 100 ? 100 - others : 50);
    }
    const others = all.filter(n => n.id !== editing).reduce((a, n) => a + n.pct, 0), mine = Number($d('stPct').value) || 0;
    $d('stPctNote').textContent = all.filter(n => n.id !== editing).length ? `다른 목표 ${others}% + 이 목표 ${mine}% = ${others + mine}%${others + mine !== 100 ? ' (100%가 아니면 비율에 맞춰 나눠요)' : ''}` : '목표가 하나면 남는 돈을 모두 이 목표에 써요';
  }
  bindMoneyInput($d('stAmount'), false); bindMoneyInput($d('stBase'), false);
  $d('stPct').addEventListener('input', () => renderSaveTarget());
  $d('stAdd').onclick = () => { if (!data) return; stEditing = 'new'; delete $d('stForm').dataset.for; renderSaveTarget(); $d('stName').focus(); };
  $d('stList').addEventListener('click', e => { const b = e.target.closest('[data-st-edit]'); if (!b || !data) return; stEditing = b.dataset.stEdit; delete $d('stForm').dataset.for; renderSaveTarget(); $d('stAmount').focus(); });
  $d('stCancel').onclick = () => { stEditing = null; delete $d('stForm').dataset.for; renderSaveTarget(); };
  $d('stClear').onclick = () => {
    if (!data) return; const g = (data.saveTargets || []).find(x => x.id === stEditing); if (!g || !confirm(`‘${g.name || '목표'}’ 목표를 지울까요?`)) return;
    data.saveTargets = data.saveTargets.filter(x => x !== g); stEditing = null; delete $d('stForm').dataset.for; save(); render();
  };
  $d('stForm').addEventListener('submit', e => {
    e.preventDefault(); if (!data) return;
    const v = readMoney($d('stAmount')); if (!v || v <= 0) { $d('stAmount').focus(); return; }
    const pctEl = $d('stPct'), pct = Math.round(Number(pctEl.value));
    if (!(pct >= 1 && pct <= 100)) { pctEl.setCustomValidity('1~100 사이로 적어 주세요.'); pctEl.reportValidity(); pctEl.setCustomValidity(''); return; }
    const base = readMoney($d('stBase')) || 0, name = $d('stName').value.trim().slice(0, 20);
    if (!Array.isArray(data.saveTargets)) data.saveTargets = [];
    const prev = stEditing && stEditing !== 'new' ? data.saveTargets.find(g => g.id === stEditing) : null;
    if (!prev && data.saveTargets.length >= ST_MAX) return;
    const next = { id: prev ? prev.id : newAcctId(), amount: v, since: (prev && prev.since) || todayKey().slice(0, 7), pct, ...(name ? { name } : {}), ...(base > 0 ? { base } : {}) };
    if (prev && prev.celebrated && prev.amount === v) next.celebrated = true; // 금액을 바꾸면 축하도 다시 할 수 있게 해요
    if (prev) data.saveTargets[data.saveTargets.indexOf(prev)] = next; else data.saveTargets.push(next);
    stEditing = null; delete $d('stForm').dataset.for; document.activeElement && document.activeElement.blur(); save(); render();
  });
  // ── 다음 달 1일 예상 잔액 ─────────────────────────
  // 오늘 마감 잔액 + 말일까지 예정된 수입·적금(날짜대로) − 하루 평균 지출 × 남은 날.
  // 하루 평균은 최근 30일(기록이 그보다 짧으면 첫 기록부터) 동안의 모든 지출(고정 지출·대출 포함, 합계 제외 내역만 빼요)이에요.
  // 30일에는 고정 지출이 한 번씩 들어가 있으니, 앞으로의 지출 예정은 따로 빼지 않고 평균에 맡겨요(이중 차감 방지). 아끼기는 그 평균을 10·20·30% 줄였을 때예요.
  let fcPct = 10;
  function forecast(pct) {
    if (!data || !hasBasis()) return null;
    const t = todayKey(), ym = t.slice(0, 7), end = `${ym}-${pad(lastDayOf(ym))}`;
    const first = data.entries.reduce((m, e) => (!m || e.date < m ? e.date : m), null) || t;
    const from = [addDays(t, -30), first].sort().pop(), n = Math.max(1, daysBetween(from, t));
    const spend = it => it.kind === 'expense' && !it.noSum && !it.sim;
    const out = list => list.filter(spend).reduce((a, it) => a + Math.max(0, -netOf(it)), 0);
    const pace = out(itemsBetween(from, addDays(t, -1))) / n, todaySpent = out(itemsBetween(t, t));
    const restDays = daysBetween(t, end), base = balanceAt(t) + (t < end ? netSum(itemsBetween(addDays(t, 1), end).filter(it => it.kind !== 'expense' && !it.sim)) : 0);
    const more = p => Math.max(0, pace * (1 - p / 100) - todaySpent) + pace * (1 - p / 100) * restDays;
    const round = v => Math.round(v / 1000) * 1000;
    return { end, pace: Math.round(pace / 100) * 100, savePace: Math.round(pace * (1 - pct / 100) / 100) * 100, days: n, restDays: restDays + 1,
      keep: round(base - more(0)), save: round(base - more(pct)), next: addDays(end, 1) };
  }
  function renderForecast() {
    const box = $d('fcResult'); if (!box) return;
    document.querySelectorAll('#fcBox [data-fc]').forEach(b => b.setAttribute('aria-checked', String(Number(b.dataset.fc) === fcPct)));
    const f = forecast(fcPct);
    if (!f) { box.innerHTML = '<p class="sim-need">먼저 수입을 기록하거나 ‘지금 잔액 맞추기’를 해 주세요. 그래야 남는 돈을 예상할 수 있어요.</p>'; return; }
    const when = `다음 달 ${dayLabel(f.next)} 시작 잔액`, amt = v => `<b class="amt${v < 0 ? ' neg' : ''}" tabindex="0" role="button">${v < 0 ? '−' : '약 '}${escapeHtml(money(Math.abs(v)))}</b>`;
    box.innerHTML = `<div class="fc-rows">
        <div class="fc-row"><span>이대로 쓰면<small>하루 평균 ${escapeHtml(money(f.pace))} · ${when}</small></span>${amt(f.keep)}</div>
        <div class="fc-row save"><span>${fcPct}% 아끼면<small>하루 ${escapeHtml(money(f.savePace))}씩 쓰면</small></span><div>${amt(f.save)}${f.save > f.keep ? `<small class="fc-plus">+${escapeHtml(money(f.save - f.keep))} 더 남아요</small>` : ''}</div></div>
      </div>
      <p class="fc-meta">${f.keep < 0 ? '⚠️ 이대로면 기간 끝에 잔액이 모자라요. ' : ''}하루 평균은 최근 ${f.days}일 동안 쓴 모든 지출(고정 지출·대출 포함)로 계산했어요. 말일까지 들어올 수입과 적금은 날짜에 맞춰 반영했어요. 남은 ${f.restDays}일(오늘 포함) 기준 추정이에요.</p>`;
  }
  $d('fcBox').addEventListener('click', e => { const b = e.target.closest('[data-fc]'); if (!b) return; fcPct = Number(b.dataset.fc); renderForecast(); });
  // ── 가상 지출 시뮬레이션 ─────────────────────────────────────
  // 가상의 지출을 잠깐 끼워 넣고 같은 계산을 다시 해서 전후를 비교해요. 실제 기록(data)은 바꾸지 않아요.
  function withSim(extra, fn) { const old = simExtra; simExtra = extra; dataVer++; try { return fn(); } finally { simExtra = old; dataVer++; } }
  function simItems(amount, date, n, memo) {
    const per = Math.floor(amount / n / 10) * 10, out = [];
    for (let i = 0; i < n; i++) {
      const ym = addMonths(ymOf(date), i), d = `${ym}-${pad(Math.min(Number(date.slice(8, 10)), lastDayOf(ym)))}`;
      out.push({ id: 'sim-' + i, date: d, kind: 'expense', category: '', amount: i === n - 1 ? amount - per * (n - 1) : per, memo: (memo || '가상 지출') + (n > 1 ? ` (${i + 1}/${n})` : ''), sim: true });
    }
    return out;
  }
  function simMeasure(to) {
    const t = todayKey(), end = cycleRange(cycleOf(t)).to, bals = balancesBetween(t, to);
    let minK = t; bals.forEach((v, k) => { if (v < bals.get(minK)) minK = k; });
    let neg = null; for (const [k, v] of bals) if (v < 0) { neg = { k, v }; break; }
    return { endBal: bals.get(end), min: bals.get(minK), minK, neg };
  }
  function renderSim() {
    const box = $d('simResult'), amount = readMoney($d('simAmount')), date = $d('simDate').value, n = Number($d('simPlan').value) || 1;
    if (!$d('simDate').value) $d('simDate').value = todayKey();
    $d('simDate').min = todayKey();
    if (!data || !amount || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { box.innerHTML = ''; return; }
    if (!hasBasis()) { box.innerHTML = '<p class="sim-need">먼저 수입을 기록하거나 ‘지금 잔액 맞추기’를 해 주세요. 그래야 사도 되는지 계산할 수 있어요.</p>'; return; }
    const d = date < todayKey() ? todayKey() : date, extra = simItems(amount, d, n, $d('simMemo').value.trim());
    const to = [planHorizon().to, cycleRange(cycleOf(extra[extra.length - 1].date)).to].sort().pop();
    const before = simMeasure(to), after = withSim(extra, () => simMeasure(to)), buffer = bufferOf();
    const tb = todayView() || todayBudget(), ta = withSim(extra, () => todayView() || todayBudget()), todayLeft = b => Math.max(0, b.left);
    let tone, title, why;
    if (after.neg) { tone = 'bad'; title = '지금은 사지 않는 게 좋아요'; why = `${before.neg ? '이미 부족한 잔액이 더 부족해져요' : `${dayLabel(after.neg.k)}에 잔액이 모자라게 돼요`} · 가장 적을 때 <b class="amt-in">${escapeHtml(signedMoney(after.min))}</b> (${dayLabel(after.minK)})`; }
    else if (buffer && after.min < buffer) { tone = 'warn'; title = '살 수는 있지만 빠듯해요'; why = `${dayLabel(after.minK)}에 남겨 둘 돈(<b class="amt-in">${escapeHtml(money(buffer))}</b>)보다 적은 <b class="amt-in">${escapeHtml(money(after.min))}</b>까지 줄어요`; }
    else if (tb.perDay && ta.perDay < tb.perDay / 2) { tone = 'warn'; title = '사도 되지만 한동안 아껴야 해요'; why = `남은 기간 하루 몫이 절반 아래로 줄어요`; }
    else { tone = 'ok'; title = '사도 괜찮아요!'; why = `예정된 지출을 모두 내도 가장 적을 때 <b class="amt-in">${escapeHtml(money(after.min))}</b>가 남아요`; }
    const row = (label, a, b, fmt = signedMoney) => `<div class="sim-row"><span>${label}</span><b class="amt-in">${escapeHtml(fmt(a))}</b><i aria-hidden="true">→</i><b class="amt-in${b < a ? ' down' : ''}">${escapeHtml(fmt(b))}</b></div>`;
    box.innerHTML = `<div class="alert-card ${tone}"><i aria-hidden="true">${tone === 'ok' ? '✅' : tone === 'warn' ? '🟡' : '⛔'}</i><div><b>${title}</b><p>${why}</p></div></div>
      <div class="sim-rows"><div class="sim-row head"><span></span><span>사기 전</span><i></i><span>사면</span></div>
      ${row('오늘 쓸 수 있는 돈', todayLeft(tb), todayLeft(ta), money)}${row('하루 권장액', tb.perDay, ta.perDay, money)}${row('가장 적을 때 잔액', before.min, after.min)}${row('이번 주기 마감 잔액', before.endBal, after.endBal)}</div>
      ${n > 1 ? `<p class="sim-note">매달 <b class="amt-in">${escapeHtml(money(extra[0].amount))}</b>씩 ${n}개월 (${dayLabel(extra[0].date)} ~ ${dayLabel(extra[n - 1].date)}) · 할부 수수료는 빠져 있어요</p>` : ''}
      <div class="loan-actions"><button type="button" class="loan-btn ghost" id="simClear">지우기</button><button type="button" class="loan-btn solid" id="simAdd">달력에 추가</button></div>`;
  }
  bindMoneyInput($d('simAmount'), false);
  ['simAmount', 'simDate', 'simPlan', 'simMemo'].forEach(id => $d(id).addEventListener(id === 'simPlan' || id === 'simDate' ? 'change' : 'input', renderSim));
  $d('simResult').addEventListener('click', e => {
    if (e.target.id === 'simClear') { $d('simAmount').value = ''; $d('simMemo').value = ''; $d('simPlan').value = '1'; $d('simDate').value = todayKey(); renderSim(); return; }
    if (e.target.id !== 'simAdd' || !data) return;
    const amount = readMoney($d('simAmount')), n = Number($d('simPlan').value) || 1, date = $d('simDate').value < todayKey() ? todayKey() : $d('simDate').value, memo = $d('simMemo').value.trim();
    const first = simItems(amount, date, n, memo)[0];
    if (buySheet.open) buySheet.close();
    void first; openEntry(date, null, n > 1 ? { plan: n, amount, memo } : { amount, memo });
  });
  // 월급일: 반복 수입 중 가장 큰 것의 날짜를 추천해요.
  function renderPayday() {
    const sel = $d('paydaySel'), p = payday(), cur = cycleOf(todayKey());
    if (document.activeElement !== sel) sel.value = String(p);
    $d('paydayNote').textContent = p > 1 ? `한 달을 ‘${p}일 ~ 다음 달 ${p - 1 || ''}${p - 1 ? '일' : ''}’로 묶어 봐요. 지금은 ${cycleText(cur)}이에요. 다른 항목의 기간은 ‘설정’ 탭에서 따로 정해요.` : '달력의 1일~말일을 한 달로 봐요. 월급날을 고르면 잔액 부족 알림을 월급날부터 다음 월급 전날까지로 묶어 계산해요.';
    const top = data.recurring.filter(r => r.kind === 'income' && (!r.end || r.end >= ymOf(todayKey()))).sort((a, b) => b.amount - a.amount)[0];
    const sug = $d('paydaySuggest'); sug.hidden = !top || Number(top.day) === p || Number(top.day) === 1;
    if (top) { sug.dataset.day = top.day; sug.textContent = `💡 ‘${top.memo || '수입'}’이 매달 ${recDayText(top.day)}이에요. 월급일로 맞출까요?`; }
  }
  $d('paydaySuggest').addEventListener('click', () => { $d('paydaySel').value = $d('paydaySuggest').dataset.day; $d('planSetSave').click(); });
  // ───── 월 목표 사용금액 ─────
  // data.budget = { amount, seen: { 'YYYY-MM': 마지막으로 알린 단계 } }. 달력 기준 한 달(1일~말일)로 셉니다.
  // 사용금액 = 오늘까지의 지출(합계 제외 내역 빼고, '대출이자 빼기'를 켰으면 대출이자도 빼고) — '월 누적 사용액'과 같은 기준.
  const BUDGET_STEPS = [30, 50, 60, 80, 100];
  const BUDGET_MSG = {
    30: ['🙂', '목표의 30%를 썼어요', '좋은 출발이에요. 지금 속도를 기억해 두세요.'],
    50: ['😮', '벌써 절반을 썼어요', '남은 기간 동안 쓸 수 있는 금액을 한 번 확인해 보세요.'],
    60: ['🤔', '목표의 60%를 넘었어요', '이제부터는 조금씩 아껴 써 볼까요?'],
    80: ['😰', '목표의 80%를 넘었어요', '얼마 남지 않았어요. 꼭 필요한 지출만 해 보세요.'],
    100: ['🚨', '이번 달 목표를 넘었어요', '다음 달 목표를 다시 정해 보거나 남은 기간 지출을 줄여 보세요.'],
  };
  function budgetNow() {
    const b = data && data.budget, goal = b && Number(b.amount) > 0 ? Number(b.amount) : 0; if (!goal) return null;
    const t = todayKey(), sB = startOf('budget'), cyc = curYmOf(sB), r = rangeOf(cyc, sB), label = sB > 1 ? rangeTxt(r) : `${Number(cyc.slice(5))}월`; // 설정 탭의 기간 기준(기본 1일~말일)
    const spent = expensesBetween(r.from, t).reduce((s, it) => s + Number(it.amount), 0), pct = spent / goal * 100;
    const level = BUDGET_STEPS.filter(x => pct >= x).pop() || 0;
    const daysLeft = Math.round((new Date(r.to + 'T00:00') - new Date(t + 'T00:00')) / 864e5) + 1;
    return { goal, spent, pct, level, cyc, r, label, daysLeft, left: goal - spent };
  }
  // 막대 색: 20% 이내 초록 · 60% 미만 파랑 · 80% 미만 노랑 · 100% 미만 주황 · 넘으면 빨강 (모두 파스텔)
  const budgetTone = pct => pct <= 20 ? ' lgreen' : pct < 60 ? '' : pct < 80 ? ' l60' : pct < 100 ? ' l80' : ' l100';
  const budgetMonthTxt = n => n.label;
  function markBudgetSeen(n) { // 지금 단계까지는 이미 알린 것으로 (목표를 새로 정할 때)
    const b = data.budget; b.seen = { ...(b.seen || {}), [n.cyc]: n.level };
    const keys = Object.keys(b.seen).sort(); while (keys.length > 3) delete b.seen[keys.shift()];
  }
  let budgetEditing = false;
  function renderBudget() {
    const n = budgetNow(), editing = budgetEditing || !n;
    $d('budgetView').hidden = !n || budgetEditing; $d('budgetForm').hidden = !editing; $d('budgetEdit').hidden = !n || budgetEditing;
    $d('budgetCancel').hidden = !n; $d('budgetClear').hidden = !n;
    $d('budgetHelp').hidden = !!n && !budgetEditing;
    if (editing && document.activeElement !== $d('budgetInput')) $d('budgetInput').value = n ? n.goal.toLocaleString('ko-KR') : '';
    if (!n) return;
    $d('budgetSpentLabel').textContent = `${budgetMonthTxt(n)} 오늘까지 사용 · ${Math.floor(n.pct)}%`;
    $d('budgetSpent').textContent = money(n.spent); $d('budgetGoal').textContent = money(n.goal);
    const bar = $d('budgetBar'); bar.className = 'bg-bar' + budgetTone(n.pct);
    bar.setAttribute('aria-label', `목표의 ${Math.floor(n.pct)}% 사용`);
    $d('budgetFill').style.width = Math.min(100, n.pct) + '%';
    document.querySelectorAll('#budgetBox .bg-ticks span').forEach(sp => sp.classList.toggle('on', n.pct >= parseFloat(sp.style.left)));
    $d('budgetNote').innerHTML = n.left >= 0
      ? `남은 금액 <b class="amt" tabindex="0" role="button">${escapeHtml(money(n.left))}</b> · 남은 ${n.daysLeft}일` + (n.daysLeft > 0 ? (g => (g.upcoming ? ` · 예정 지출 <b class="amt" tabindex="0" role="button">${escapeHtml(money(g.upcoming))}</b> 빼고 ` : ' · ') + `하루 <b class="amt" tabindex="0" role="button">${escapeHtml(money(g.perDay))}</b>까지 쓸 수 있어요`)(goalBudget()) : '')
      : `<span class="over">목표보다 <b class="amt over" tabindex="0" role="button">${escapeHtml(money(-n.left))}</b> 더 썼어요</span> · 남은 ${n.daysLeft}일`;
  }
  bindMoneyInput($d('budgetInput'), false);
  $d('budgetEdit').onclick = () => { budgetEditing = true; renderBudget(); $d('budgetInput').focus(); $d('budgetInput').select(); };
  $d('budgetCancel').onclick = () => { budgetEditing = false; renderBudget(); };
  $d('budgetClear').onclick = () => { if (!data || !confirm('월 목표 사용금액을 지울까요? 알림도 더 이상 뜨지 않아요.')) return; delete data.budget; budgetEditing = false; save(); render(); };
  $d('budgetForm').addEventListener('submit', e => {
    e.preventDefault(); if (!data) return;
    const v = Number(($d('budgetInput').value || '').replace(/\D/g, ''));
    if (!v) { $d('budgetInput').focus(); return; }
    data.budget = { ...(data.budget || {}), amount: v }; markBudgetSeen(budgetNow());
    budgetEditing = false; save(); render(); // 홈의 ‘오늘 쓸 수 있는 돈’도 새 목표로 바로 다시 계산해요
  });
  // 알림창: 새로 넘은 단계가 있으면 한 번만(가장 높은 단계) 띄우고, 다른 기기에서도 다시 뜨지 않게 기록해 둬요.
  let budgetTimer = null;
  function checkBudget(tries = 0) {
    clearTimeout(budgetTimer);
    const n = budgetNow(); if (!n) return;
    const seen = (data.budget.seen || {})[n.cyc] || 0;
    if (n.level <= seen) { if (n.level < seen) { markBudgetSeen(n); save(); } return; } // 내역을 지워 단계가 내려가면 다시 알릴 수 있게
    const busy = shell.hidden || !$d('guide').hidden || !$d('welcome').hidden || !$d('budgetPop').hidden || document.querySelector('dialog[open]');
    if (busy) { if (tries < 240) budgetTimer = setTimeout(() => checkBudget(tries + 1), 500); return; }
    markBudgetSeen(n); save(); showBudgetPop(n);
  }
  function showBudgetPop(n) {
    const [icon, title, tip] = BUDGET_MSG[n.level], pop = $d('budgetPop');
    pop.className = 'bpop' + budgetTone(n.pct);
    $d('bpopIcon').textContent = icon; $d('bpopTitle').textContent = title; $d('bpopPct').textContent = `목표의 ${Math.floor(n.pct)}% 사용`;
    $d('bpopBody').innerHTML = `${escapeHtml(budgetMonthTxt(n))} 목표 <b>${escapeHtml(money(n.goal))}</b> 중 <b>${escapeHtml(money(n.spent))}</b>을 썼어요. `
      + (n.left >= 0 ? `남은 ${n.daysLeft}일 동안 <b>${escapeHtml(money(n.left))}</b> 남았어요. ` : `목표보다 <b>${escapeHtml(money(-n.left))}</b> 더 썼어요. `) + escapeHtml(tip);
    $d('bpopFill').style.width = Math.min(100, n.pct) + '%';
    popTarget = 'budgetBox'; pop.hidden = false; $d('bpopOk').focus();
  }
  const closeBudgetPop = () => { $d('budgetPop').hidden = true; };
  $d('bpopOk').onclick = closeBudgetPop;
  $d('bpopPlan').onclick = () => { closeBudgetPop(); const t = document.getElementById('tab-plan'); t.click(); setTimeout(() => $d(popTarget).scrollIntoView({ behavior: 'smooth', block: 'center' }), 350); };
  $d('budgetPop').addEventListener('click', e => { if (e.target === $d('budgetPop')) closeBudgetPop(); });
  $d('budgetPop').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeBudgetPop(); } });
  let popTarget = 'budgetBox';
  // ───── 월 목표 저축 금액 ─────
  // data.saveGoal = { amount, done: { 'YYYY-MM': true } }. 달력 기준 한 달(1일~말일).
  // 저축 = ‘적금’ 내역(직접 기록·자동이체·반복) + 소비분류를 정확히 ‘저축’·‘적금’으로 고른 지출(이름은 보지 않아요: ‘OO저축은행’ 같은 이름이 섞이지 않게). 오늘까지 넣은 것만 ‘모은 금액’, 남은 날은 ‘예정’.
  const isSavingItem = it => it.kind === 'saving' || (it.kind === 'expense' && ['저축', '적금'].includes((it.category || '').trim()));
  function saveGoalNow() {
    const g = data && data.saveGoal, goal = g && Number(g.amount) > 0 ? Number(g.amount) : 0; if (!goal) return null;
    const t = todayKey(), sG = startOf('saveGoal'), cyc = curYmOf(sG), r = rangeOf(cyc, sG), label = sG > 1 ? rangeTxt(r) : `${Number(cyc.slice(5))}월`;
    let saved = 0, planned = 0;
    itemsBetween(r.from, r.to).forEach(it => { if (!isSavingItem(it)) return; if (it.date <= t) saved += Number(it.amount); else planned += Number(it.amount); });
    return { goal, saved, planned, pct: saved / goal * 100, planPct: (saved + planned) / goal * 100, cyc, label, left: goal - saved };
  }
  let sgEditing = false;
  function renderSaveGoal() {
    const n = saveGoalNow(), editing = sgEditing || !n;
    $d('sgView').hidden = !n || sgEditing; $d('sgForm').hidden = !editing; $d('sgEdit').hidden = !n || sgEditing;
    $d('sgCancel').hidden = !n; $d('sgClear').hidden = !n; $d('sgHelp').hidden = !!n && !sgEditing;
    if (editing && document.activeElement !== $d('sgInput')) $d('sgInput').value = n ? n.goal.toLocaleString('ko-KR') : '';
    if (!n) return;
    const m = n.label, done = n.pct >= 100;
    $d('sgSavedLabel').textContent = `${m} 오늘까지 저축 · ${Math.floor(n.pct)}%`;
    $d('sgSaved').textContent = money(n.saved); $d('sgGoal').textContent = money(n.goal);
    const bar = $d('sgBar'); bar.classList.toggle('done', done); bar.setAttribute('aria-label', `목표의 ${Math.floor(n.pct)}% 저축`);
    $d('sgFill').style.width = Math.min(100, n.pct) + '%'; $d('sgPlanFill').style.width = Math.min(100, n.planPct) + '%';
    const amt = v => `<b class="amt" tabindex="0" role="button">${escapeHtml(money(v))}</b>`;
    $d('sgNote').innerHTML = done
      ? `<span class="done">🎉 목표 달성!</span>` + (n.saved > n.goal ? ` 목표보다 ${amt(n.saved - n.goal)} 더 모았어요` : ' 목표만큼 모았어요')
      : `목표까지 ${amt(n.left)} 남았어요` + (n.planned ? ` · 이달 예정 저축 ${amt(n.planned)}` + (n.planPct >= 100 ? '까지 넣으면 목표 달성이에요' : `까지 넣으면 ${Math.floor(n.planPct)}%예요`) : '');
  }
  bindMoneyInput($d('sgInput'), false);
  $d('sgEdit').onclick = () => { sgEditing = true; renderSaveGoal(); $d('sgInput').focus(); $d('sgInput').select(); };
  $d('sgCancel').onclick = () => { sgEditing = false; renderSaveGoal(); };
  $d('sgClear').onclick = () => { if (!data || !confirm('월 목표 저축 금액을 지울까요?')) return; delete data.saveGoal; sgEditing = false; save(); renderSaveGoal(); };
  $d('sgForm').addEventListener('submit', e => {
    e.preventDefault(); if (!data) return;
    const v = Number(($d('sgInput').value || '').replace(/\D/g, '')); if (!v) { $d('sgInput').focus(); return; }
    data.saveGoal = { ...(data.saveGoal || {}), amount: v }; markSaveGoalDone(saveGoalNow());
    sgEditing = false; save(); renderSaveGoal();
  });
  function markSaveGoalDone(n) { // 이미 채운 달은 다시 축하하지 않아요 (목표를 새로 정할 때 포함)
    const g = data.saveGoal, d = { ...(g.done || {}) }; if (n.pct >= 100) d[n.cyc] = true; else delete d[n.cyc];
    const keys = Object.keys(d).sort(); while (keys.length > 3) delete d[keys.shift()]; g.done = d;
  }
  let sgTimer = null;
  function checkSaveGoal(tries = 0) {
    clearTimeout(sgTimer);
    const n = saveGoalNow(); if (!n) return;
    const was = !!(data.saveGoal.done || {})[n.cyc];
    if (n.pct < 100) { if (was) { markSaveGoalDone(n); save(); } return; }
    if (was) return;
    const busy = shell.hidden || !$d('guide').hidden || !$d('welcome').hidden || !$d('budgetPop').hidden || document.querySelector('dialog[open]');
    if (busy) { if (tries < 240) sgTimer = setTimeout(() => checkSaveGoal(tries + 1), 500); return; }
    markSaveGoalDone(n); save();
    const pop = $d('budgetPop'); pop.className = 'bpop sgdone';
    $d('bpopIcon').textContent = '🎉'; $d('bpopTitle').textContent = '이번 달 저축 목표를 채웠어요!'; $d('bpopPct').textContent = `목표의 ${Math.floor(n.pct)}% 저축`;
    $d('bpopBody').innerHTML = `${escapeHtml(n.label)} 목표 <b>${escapeHtml(money(n.goal))}</b> 중 <b>${escapeHtml(money(n.saved))}</b>을 모았어요. 정말 잘하고 있어요!`;
    $d('bpopFill').style.width = '100%'; popTarget = 'saveGoalBox'; pop.hidden = false; $d('bpopOk').focus();
  }
  // ───── 설정 탭 ─────
  let setSavedTimer = null;
  const flashSaved = id => { $d(id).hidden = false; clearTimeout(setSavedTimer); setSavedTimer = setTimeout(() => { $d(id).hidden = true; }, 2000); };
  function setRangeStart(k, v) {
    v = Math.min(31, Math.max(1, Number(v) || 1));
    if (k === 'plan') { if (v > 1) data.plan.payday = v; else delete data.plan.payday; }
    else { if (v > 1) data.settings.ranges[k] = v; else delete data.settings.ranges[k]; }
  }
  function renderSettings() {
    if (!data) return;
    const local = !remoteRef;
    $d('pwRule').textContent = local ? '영문+숫자 8자 이상' : '숫자 6자리 또는 영문+숫자 8자 이상 (권장)';
    $d('pwStatus').innerHTML = (pinStrong ? '<span class="good">영문+숫자 비밀번호</span>' : local ? '<span class="warn">숫자 6자리</span> · 이 기기에서만 쓸 때는 쉽게 풀릴 수 있어요. <b>영문+숫자로 바꿔 주세요</b>' : '<span class="warn">숫자 6자리</span> · 영문+숫자 8자 이상으로 바꾸면 더 안전해요')
      + ' · 서버 잠금키 ' + (keyMeta.sk ? '<span class="good">켜짐</span>' : remoteRef ? '켜는 중' : '없음(이 기기에서만 쓰기)')
      + ' · 카카오로 복구 ' + (keyMeta.rw ? '<span class="good">가능</span>' : remoteRef ? '준비 중' : '불가(카카오 연결 필요)');
    $d('setKakaoRow').hidden = !!kakaoUser;
    const box = $d('setRanges'), opts = $d('setRangeOpts').innerHTML;
    if (!box.children.length) box.innerHTML = RANGE_ITEMS.map(([k, name, where]) => `<label class="set-range" data-k="${k}"><span><b>${name}</b><small>${where}</small></span><select aria-label="${name} 기간 기준">${opts}</select><span class="set-now"></span></label>`).join('');
    box.querySelectorAll('.set-range').forEach(row => {
      const k = row.dataset.k, s = startOf(k), sel = row.querySelector('select');
      if (document.activeElement !== sel) sel.value = String(s);
      row.querySelector('.set-now').textContent = `지금: ${rangeTxt(rangeOf(curYmOf(s), s))}`;
    });
    $d('setAllPay').hidden = payday() <= 1; $d('setAllPay').textContent = `모두 월급일(${payday() === 31 ? '말일' : payday() + '일'}) 기준으로`;
    $d('setMask').checked = document.body.classList.contains('masked');
    $d('setLoanEx').checked = !!data.loan.exclude; $d('setSavingEx').checked = !!data.savings.exclude;
    if (document.activeElement !== $d('setTitle')) $d('setTitle').value = data.title || '';
    $d('setTitle').placeholder = DEFAULT_TITLE;
    renderPush(); renderBs();
  }
  $d('setRanges').addEventListener('change', e => {
    const row = e.target.closest('.set-range'); if (!row || !data) return;
    setRangeStart(row.dataset.k, e.target.value); save(); render(); flashSaved('setRangeSaved');
  });
  document.querySelector('.set-quick').addEventListener('click', e => {
    const b = e.target.closest('[data-all]'); if (!b || !data) return;
    const v = b.dataset.all === 'pay' ? payday() : 1;
    RANGE_ITEMS.forEach(([k]) => { if (k !== 'plan' || v === 1) setRangeStart(k, v); });
    save(); render(); flashSaved('setRangeSaved');
  });
  $d('setMask').addEventListener('change', e => { if (document.body.classList.contains('masked') !== e.target.checked) toggleMask(); });
  $d('setLockNow').addEventListener('click', () => lock());
  $d('setLoanEx').addEventListener('change', e => { const c = $d('loanExclude'); c.checked = e.target.checked; c.dispatchEvent(new Event('change')); });
  $d('setSavingEx').addEventListener('change', e => { const c = $d('savingExclude'); c.checked = e.target.checked; c.dispatchEvent(new Event('change')); });
  $d('setTitleForm').addEventListener('submit', e => {
    e.preventDefault(); if (!data) return; const v = $d('setTitle').value.trim().slice(0, 30);
    if (v && v !== DEFAULT_TITLE) data.title = v; else delete data.title; save(); render(); flashSaved('setTitleSaved');
  });
  $d('setTitleReset').addEventListener('click', () => { if (!data) return; delete data.title; $d('setTitle').value = ''; save(); render(); flashSaved('setTitleSaved'); });
  $d('setGuide').addEventListener('click', () => $d('guideOpen').click());
  // ── 🔔 푸시 알림: 기록 리마인더·월급날·결제일 (서버: supabase/push.sql, 보내기: supabase/functions/send-push) ──
  // 서버에는 내역을 보내지 않아요. 이 기기에서 앞으로 90일 안의 월급날·결제일 ‘날짜’만 계산해 보내고,
  // 기기마다 무작위 토큰을 만들어 이 기기에만 둬요(서버에는 해시만). 그래서 카카오 계정과 묶이지 않아요.
  const VAPID_PUBLIC = 'BO5GyLr8j9E3sziP67In46kNXeYIgAuPM_Osf2eoOpo1P_5tuzxlllFDr4Ww-Ix3_BZDIScRt6jBmGJN2NUJYTs';
  const pushKey = 'money-flow-push';
  const pushCfg = () => { try { const c = JSON.parse(store.get(pushKey) || 'null'); return c && /^[0-9a-f]{64}$/.test(c.token) ? c : null; } catch { return null; } };
  const pushIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const pushStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  const pushKeyBytes = s => { const b = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(b + '='.repeat((4 - b.length % 4) % 4)), c => c.charCodeAt(0)); };
  function isPayItem(it) { return it.kind === 'income' && (it.category === '급여' || /월급|급여/.test(it.memo || '')); }
  // 앞으로 90일 안의 월급날(급여 수입, 없으면 자금 계획의 월급일)과 결제일(지출·적금이 있는 날). 날짜만 남겨요.
  function pushDates() {
    const t = todayKey(), end = addDays(t, 90), items = itemsBetween(t, end);
    const pay = new Set(items.filter(isPayItem).map(it => it.date));
    if (!pay.size && payday() > 1) for (let ym = ymOf(t), i = 0; i < 4; ym = addMonths(ym, 1), i++) { const d = `${ym}-${pad(Math.min(payday(), lastDayOf(ym)))}`; if (d >= t && d <= end) pay.add(d); }
    const bill = new Set(items.filter(it => (it.kind === 'expense' || it.kind === 'saving') && it.date > t).map(it => it.date));
    return { pay: [...pay].sort().slice(0, 12), bill: [...bill].sort().slice(0, 60) };
  }
  const pushReg = () => withTimeout(navigator.serviceWorker.ready, 10000, null);
  // 이 기기의 알림 설정·날짜를 서버에 맞춰요. 바뀐 게 없으면 하루 한 번만 보내요.
  async function pushSync(force) {
    const cfg = pushCfg();
    if (!cfg || !data || !sb || !pushSupported() || Notification.permission !== 'granted') { if (force) throw new Error('push_not_ready'); return; }
    const reg = await pushReg(); if (!reg) throw new Error('sw');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(VAPID_PUBLIC) });
    const j = sub.toJSON(), dates = pushDates();
    const body = { p_token: cfg.token, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth,
      p_tz: (Intl.DateTimeFormat().resolvedOptions().timeZone) || 'Asia/Seoul', p_remind_on: !!cfg.remind, p_remind_at: cfg.at || '21:00',
      p_pay_on: !!cfg.pay, p_bill_on: !!cfg.bill, p_pay_dates: dates.pay, p_bill_dates: dates.bill };
    const sig = todayKey() + JSON.stringify(body);
    if (!force && cfg.sig === sig) return;
    const { error } = await withTimeout(sb.rpc('push_save', body), 12000, { error: { message: 'timeout' } });
    if (error) {
      // 이 기기의 예전 알림 구독이 남아 있으면 새로 받아요(한 번만)
      if (/endpoint_taken/.test(error.message || '') && !force?.retried) { await sub.unsubscribe().catch(() => {}); return pushSync({ retried: true }); }
      throw new Error(error.message || 'push_save');
    }
    store.set(pushKey, JSON.stringify({ ...pushCfg(), sig }));
  }
  // ── 🐾 배순이 알리미로 결제 예정일 보내기 ──
  // 이 기기에서 연결 코드를 넣은 사람만 동작해요. 내일 이후 내역의 날짜와 이름(메모·분류)만 보내고 금액은 보내지 않아요.
  // 설정 카드는 로고를 5번 누르거나 주소 끝에 #baesoon 을 붙여 한 번 연 기기, 이미 연결한 기기에서만 보여요.
  const BS_URL = 'https://alimi.baesoon.workers.dev/api/bills', bsKey = 'baesoon-link';
  const bsCfg = () => { try { const c = JSON.parse(store.get(bsKey) || 'null'); return c && /^bs-[\w-]{20,}$/.test(c.code) ? c : null; } catch { return null; } };
  function bsItems() {
    const t = todayKey();
    return itemsBetween(t, addDays(t, 60))
      .filter(it => (it.kind === 'expense' || it.kind === 'saving') && it.date > t && !String(it.id || '').startsWith('sim-')) // 내일 이후만(결제일 알림과 같은 기준)
      .map(it => ({ date: it.date, title: String(entryLabel(it) || '결제').slice(0, 60) }))
      .slice(0, 200);
  }
  async function bsSync(force) {
    const cfg = bsCfg(); if (!cfg || !data) return;
    const items = bsItems(), sig = todayKey() + JSON.stringify(items);
    if (!force && cfg.sig === sig) return;
    const r = await withTimeout(fetch(BS_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.code }, body: JSON.stringify({ items }) }), 12000, null);
    if (!r) throw new Error('인터넷 연결을 확인해 주세요.');
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || '보내지 못했어요.');
    store.set(bsKey, JSON.stringify({ ...cfg, sig, at: Date.now(), count: d.count }));
  }
  let bsTimer = null;
  function scheduleBsSync() { try { if (!bsCfg()) return; clearTimeout(bsTimer); bsTimer = setTimeout(() => bsSync().catch(() => {}), 3500); } catch {} }
  function renderBs() {
    try { if (location.hash === '#baesoon') store.set('baesoon-show', '1'); } catch {}
    const cfg = bsCfg();
    $d('bsCard').hidden = !cfg && store.get('baesoon-show') !== '1';
    $d('bsOff').hidden = !cfg;
    $d('bsGo').textContent = cfg ? '다시 보내기' : '연결';
    $d('bsCode').closest('.loan-input').hidden = !!cfg;
    $d('bsHint').textContent = cfg ? (cfg.at ? `연결됨 · 결제 예정 ${cfg.count ?? 0}건을 ${new Date(cfg.at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}에 보냈어요.` : '연결됨') : '배순이 알리미 설정에서 만든 연결 코드를 넣어 주세요.';
  }
  const bsMsg = t => { $d('bsMsg').textContent = t || ''; $d('bsMsg').hidden = !t; };
  $d('bsForm').addEventListener('submit', async e => {
    e.preventDefault(); bsMsg('');
    if (!data) { bsMsg('먼저 가계부 잠금을 풀어 주세요.'); return; }
    const code = bsCfg()?.code || $d('bsCode').value.trim();
    if (!/^bs-[\w-]{20,}$/.test(code)) { bsMsg('연결 코드 모양이 아니에요. 배순이 알리미에서 복사한 코드를 그대로 붙여 넣어 주세요.'); return; }
    const prev = store.get(bsKey);
    store.set(bsKey, JSON.stringify({ ...(bsCfg() || {}), code }));
    try { await bsSync(true); $d('bsCode').value = ''; flashSaved('bsSaved'); }
    catch (err) { if (prev) store.set(bsKey, prev); else store.del(bsKey); bsMsg(err.message); }
    renderBs();
  });
  $d('bsOff').addEventListener('click', () => { store.del(bsKey); bsMsg(''); renderBs(); });
  window.addEventListener('hashchange', renderBs);
  renderBs();

  let pushTimer = null;
  // render()가 부르므로 함수 선언으로 둬요(스크립트가 다 읽히기 전에 불려도 안전하게)
  function schedulePushSync() { try { scheduleBsSync(); } catch {} try { if (!pushCfg()) return; clearTimeout(pushTimer); pushTimer = setTimeout(() => pushSync().catch(() => {}), 3000); } catch {} }
  const pushMsg = text => { const m = $d('pushMsg'); m.textContent = text || ''; m.hidden = !text; };
  function renderPush() {
    const cfg = pushCfg(), on = !!cfg && pushSupported() && Notification.permission === 'granted';
    const btn = $d('pushToggle'), hint = $d('pushHint');
    btn.textContent = on ? '끄기' : '켜기'; btn.classList.toggle('solid', !on); btn.disabled = false;
    $d('pushOpts').disabled = !on;
    $d('pushRemind').checked = on && !!cfg.remind; $d('pushPay').checked = on && !!cfg.pay; $d('pushBill').checked = on && !!cfg.bill;
    $d('pushTime').value = (cfg && cfg.at) || '21:00'; $d('pushTime').closest('.set-row').hidden = !(on && cfg.remind);
    if (on) hint.textContent = '이 기기로 알림을 받고 있어요.';
    else if (!pushSupported() && pushIOS && !pushStandalone()) hint.textContent = '아이폰은 Safari에서 공유 → 홈 화면에 추가한 뒤, 그 앱에서 켤 수 있어요.';
    else if (!pushSupported()) hint.textContent = '이 브라우저는 알림을 지원하지 않아요. 크롬·사파리 최신 버전에서 열어 주세요.';
    else if (Notification.permission === 'denied') hint.textContent = '알림이 차단돼 있어요. 휴대폰·브라우저 설정에서 이 사이트(앱)의 알림을 허용한 뒤 켜 주세요.';
    else hint.textContent = '휴대폰 잠금 화면으로 알려 드려요.';
  }
  async function pushEnable() {
    if (!pushSupported()) { pushMsg(pushIOS && !pushStandalone() ? '아이폰은 Safari에서 공유 버튼 → ‘홈 화면에 추가’를 누른 뒤, 홈 화면의 ₩once 앱을 열어 다시 켜 주세요.' : '이 브라우저는 알림을 지원하지 않아요.'); return; }
    if (!sb) { pushMsg('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'); return; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { pushMsg(perm === 'denied' ? '알림이 차단됐어요. 휴대폰·브라우저 설정에서 이 사이트(앱)의 알림을 허용한 뒤 다시 켜 주세요.' : '알림 허용을 눌러야 받을 수 있어요.'); return; }
    if (!pushCfg()) {
      // 예전에 쓰던 구독이 남아 있으면 지우고 새로 받아요
      const reg = await pushReg(); const old = reg && await reg.pushManager.getSubscription(); if (old) await old.unsubscribe().catch(() => {});
      store.set(pushKey, JSON.stringify({ token: toHex(crypto.getRandomValues(new Uint8Array(32))), remind: true, at: '21:00', pay: true, bill: true }));
    }
    await pushSync(true);
    const reg = await pushReg();
    if (reg) reg.showNotification('알림을 켰어요 🔔', { body: '기록 리마인더·월급날·결제일에 알려 드릴게요.', icon: '/icon-192.png', badge: '/icon-192.png', tag: 'push-on', lang: 'ko' }).catch(() => {});
  }
  async function pushDisable() {
    const cfg = pushCfg();
    if (cfg && sb) { const { error } = await withTimeout(sb.rpc('push_delete', { p_token: cfg.token }), 12000, { error: { message: 'timeout' } }); if (error) throw new Error(error.message); }
    const reg = pushSupported() ? await pushReg() : null; const sub = reg && await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe().catch(() => {});
    store.del(pushKey);
  }
  $d('pushToggle').addEventListener('click', async () => {
    const btn = $d('pushToggle'), on = btn.textContent === '끄기';
    btn.disabled = true; pushMsg('');
    try { if (on) await pushDisable(); else await pushEnable(); if (!on && pushCfg()) flashSaved('pushSaved'); }
    catch (e) { pushMsg(on ? '알림을 끄지 못했어요. 잠시 후 다시 시도해 주세요.' : '알림을 켜지 못했어요. 잠시 후 다시 시도해 주세요.'); }
    renderPush();
  });
  $d('pushOpts').addEventListener('change', async () => {
    const cfg = pushCfg(); if (!cfg) return;
    const next = { ...cfg, remind: $d('pushRemind').checked, at: $d('pushTime').value || '21:00', pay: $d('pushPay').checked, bill: $d('pushBill').checked };
    pushMsg('');
    try {
      if (!next.remind && !next.pay && !next.bill) await pushDisable(); // 모두 끄면 서버 기록도 지워요
      else { store.set(pushKey, JSON.stringify(next)); await pushSync(true); }
      flashSaved('pushSaved');
    } catch (e) { pushMsg('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'); }
    renderPush();
  });
  // 로그인 없이 쓰던 중 카카오 연결: 지금 내역을 저장해 두고 카카오 로그인으로 넘어가요. 돌아오면 이 기기의 내역이 카카오 계정에 올라가요.
  $d('setKakao').addEventListener('click', async () => {
    $d('setKakao').disabled = true;
    try { await flush(); } catch {}
    store.del(modeKey); startKakaoLogin().finally(() => { $d('setKakao').disabled = false; });
  });
  // 비밀번호 바꾸기: 지금 비밀번호를 확인한 뒤, 새 비밀번호로 만든 새 키(60만 번 + 서버 잠금키)로 다시 암호화해 저장해요.
  const pwReset = () => { ['pwOld', 'pwNew', 'pwNew2'].forEach(id => { $d(id).value = ''; }); $d('pwError').hidden = true; $d('pwMeter').textContent = ''; };
  $d('pwChangeBtn').addEventListener('click', () => { pwReset(); $d('pwSaved').hidden = true; $d('pwForm').hidden = false; $d('pwOld').focus(); });
  $d('pwCancel').addEventListener('click', () => { pwReset(); $d('pwForm').hidden = true; });
  $d('pwNew').addEventListener('input', () => {
    const v = $d('pwNew').value, m = $d('pwMeter');
    m.className = 'pw-meter ' + (!v ? '' : !pinOk(v) ? 'weak' : /^\d{6}$/.test(v) ? 'ok' : 'good');
    m.textContent = !v ? '' : !pinOk(v) ? '숫자 6자리, 또는 영문+숫자 8자 이상이어야 해요' : /^\d{6}$/.test(v) ? '보통 · 숫자 6자리' : '강함 · 영문+숫자 비밀번호';
  });
  $d('pwForm').addEventListener('submit', async e => {
    e.preventDefault(); if (!data || !key) return;
    const err = t => { $d('pwError').textContent = t; $d('pwError').hidden = !t; };
    const name = ($d('userName').textContent || '').replace(/님$/, ''), oldPin = $d('pwOld').value, nw = $d('pwNew').value;
    if (!pinOk(nw)) { err('새 비밀번호는 숫자 6자리, 또는 영문+숫자 8자 이상으로 정해 주세요.'); $d('pwNew').focus(); return; }
    if (!(remoteRef && remoteOk) && !pinStrongOk(nw)) { err(LOCAL_PIN_MSG); $d('pwNew').focus(); return; }
    if (nw !== $d('pwNew2').value) { err('새 비밀번호 확인이 일치하지 않아요.'); $d('pwNew2').focus(); return; }
    if (nw === oldPin) { err('지금과 다른 비밀번호를 정해 주세요.'); return; }
    err(''); $d('pwSave').disabled = true; $d('pwSave').textContent = '확인 중…';
    try {
      // 지금 비밀번호 확인: 지금 키로 잠근 작은 묶음을 입력한 비밀번호로 열어 봐요.
      const probe = await seal(key, vaultSalt, '{}', keyMeta), check = await tryOpen(name, oldPin, probe);
      if (check && check.serverError) { err('서버 잠금키를 받지 못했어요. 인터넷 연결을 확인해 주세요.'); return; }
      if (!check) { err('지금 비밀번호가 맞지 않아요.'); $d('pwOld').value = ''; $d('pwOld').focus(); return; }
      const want = { it: KDF_NEW, sk: remoteRef && remoteOk ? 1 : 0 }, salt = crypto.getRandomValues(new Uint8Array(16));
      let k; try { k = await deriveKey(name, nw, salt, want); } catch { err('서버 잠금키를 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); return; }
      key = k; vaultSalt = salt; keyMeta = await withRw(k, want); pinStrong = !/^\d{6}$/.test(nw);
      save(); await flush(); pwReset(); $d('pwForm').hidden = true; $d('pwSaved').hidden = false; renderSettings();
    } catch { err('비밀번호를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'); }
    finally { $d('pwSave').disabled = false; $d('pwSave').textContent = '바꾸기'; }
  });
  function renderPlan() {
    if (!data) return;
    safe('payday', renderPayday);
    safe('sim', renderSim); safe('forecast', renderForecast);
    safe('anchor', renderAnchor); safe('rec', renderRecList); safe('alert', renderPlanToday); safe('budgetcard', renderBudget); safe('sgcard', renderSaveGoal); safe('stcard', renderSaveTarget); safe('settings', renderSettings);
    if (document.activeElement !== $d('todayBasisSel')) $d('todayBasisSel').value = todayMode();
    if (document.activeElement !== $d('bufferAmount')) $d('bufferAmount').value = bufferOf() ? bufferOf().toLocaleString('ko-KR') : '';
  }
  // 소비분류 도넛: 이번 달 지출을 큰 순서로 5개 + 그 외로 묶어 보여 줍니다.
  const DONUT_COLORS = ['#7fa9ee', '#f5a98a', '#c9a8ef', '#7fcfb6', '#f1c86e'], DONUT_OTHER = '#a3adbd';
  const donutSvg = document.getElementById('donutSvg'), donutLegend = document.getElementById('donutLegend'), donutTip = document.getElementById('donutTip'), donutWrap = document.getElementById('donutWrap');
  let donutParts = [], donutSum = 0, donutSorted = [], donutOtherOpen = false;
  // 한눈에 보기: 개인 배경 + 오늘/최근 7일/다가오는 지출 + 최근 7일 막대 + 최근 30일 분류 도넛 (실제 오늘 기준)
  let dashSel = 0;
  const dayKeyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  function expensesBetween(fromKey, toKey) {
    const yms = new Set(); for (let d = new Date(fromKey.slice(0, 7) + '-01T00:00'); dayKeyOf(d).slice(0, 7) <= toKey.slice(0, 7); d.setMonth(d.getMonth() + 1)) yms.add(dayKeyOf(d).slice(0, 7));
    return [...yms].flatMap(monthItems).filter(it => it.kind === 'expense' && !it.noSum && it.date >= fromKey && it.date <= toKey && !(data.loan.exclude && isLoanCat(it.category)));
  }
  function renderDash() {
    if (!data) return;
    const now = new Date(), tKey = dayKeyOf(now), back = n => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n); return d; };
    const sumOf = list => list.reduce((t, it) => t + Number(it.amount), 0), h = now.getHours();
    const who = ($d('userName').textContent || '').trim();
    $d('dashGreet').textContent = `${who ? who + ', ' : ''}${h < 5 ? '편안한 밤 보내요' : h < 12 ? '좋은 아침이에요' : h < 18 ? '오후도 힘내요' : '오늘도 수고했어요'}`;
    $d('dashDate').textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEKDAYS[now.getDay()]}요일`;
    const w0 = dayKeyOf(back(6)), wPrev0 = dayKeyOf(back(13)), wPrev1 = dayKeyOf(back(7));
    const week = sumOf(expensesBetween(w0, tKey)), prev = sumOf(expensesBetween(wPrev0, wPrev1));
    $d('dashWeek').textContent = money(week);
    const diff = week - prev;
    $d('dashWeekCmp').innerHTML = !prev && !week ? '지난 7일과 같아요' : diff === 0 ? '지난 7일과 같아요' : `<span class="cmp-l">지난 7일</span><span class="cmp-s">전주</span>보다 <span tabindex="0" role="button" title="눌러서 금액 가리기/보이기" class="amt ${diff > 0 ? 'dash-up' : 'dash-down'}">${diff > 0 ? '▲' : '▼'} ${escapeHtml(shortMoney(Math.abs(diff)))}</span>`;
    // 월급까지 D-day: 급여로 적은 수입(반복 포함) → 없으면 자금 계획의 월급일 설정을 써요.
    const pay = itemsBetween(tKey, addDays(tKey, 62)).filter(isPayItem).sort((a, b) => a.date.localeCompare(b.date))[0];
    let payKey = pay ? pay.date : null;
    if (!payKey && payday() > 1) { const ym = ymOf(tKey), at = m => `${m}-${pad(Math.min(payday(), lastDayOf(m)))}`; payKey = at(ym) >= tKey ? at(ym) : at(addMonths(ym, 1)); }
    if (payKey) {
      const dd = Math.round((new Date(payKey + 'T00:00') - new Date(tKey + 'T00:00')) / 86400000);
      $d('dashPay').textContent = dd === 0 ? 'D-DAY 🎉' : `D-${dd}`;
      $d('dashPaySub').innerHTML = escapeHtml(dayLabel(payKey)) + (pay ? ` · <span class="amt" tabindex="0" role="button" title="눌러서 금액 가리기/보이기">${escapeHtml(shortMoney(Number(pay.amount)))}</span>` : ' 월급일');
    } else { $d('dashPay').textContent = '—'; $d('dashPaySub').textContent = '수입 → 급여로 적으면 보여요'; }
    const future = itemsBetween(addDays(tKey, 1), addDays(tKey, 92)).filter(it => it.kind === 'expense').sort((a, b) => a.date.localeCompare(b.date))[0];
    if (future) {
      const fd = new Date(future.date + 'T00:00');
      $d('dashNext').textContent = entryLabel(future);
      $d('dashNextSub').innerHTML = `${fd.getMonth() + 1}/${fd.getDate()}(${WEEKDAYS[fd.getDay()]}) · <span class="amt" tabindex="0" role="button" aria-pressed="${document.body.classList.contains('masked')}" title="눌러서 금액 가리기/보이기">${escapeHtml(shortMoney(Number(future.amount)))}</span>`;
    $d('dashNext').classList.add('has-item'); } else { $d('dashNext').classList.remove('has-item'); $d('dashNext').textContent = '예정된 지출 없음'; $d('dashNextSub').textContent = '앞으로의 날짜에 지출을 적어 두세요'; }
    // 최근 7일 막대
    const days = Array.from({ length: 7 }, (_, i) => back(6 - i)), vals = days.map(d => sumOf(expensesBetween(dayKeyOf(d), dayKeyOf(d)))), top = Math.max(...vals, 1);
    $d('dashBarRange').textContent = `${days[0].getMonth() + 1}/${days[0].getDate()}(${WEEKDAYS[days[0].getDay()]}) – ${now.getMonth() + 1}/${now.getDate()}(${WEEKDAYS[now.getDay()]})`;
    $d('dashBars').innerHTML = days.map((d, i) => { const v = vals[i], today = i === 6, label = `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일 ${money(v)}`; return `<div class="bar${today ? ' today' : ''}${v ? '' : ' zero'}" tabindex="0" role="img" aria-label="${escapeHtml(label)}"><span class="v"><span class="amt" tabindex="0" role="button" title="눌러서 금액 가리기/보이기">${v ? escapeHtml(shortMoney(v)) : '-'}</span></span><span class="col" data-tip="${escapeHtml(money(v))}" style="height:${v ? Math.max(4, v / top * 100) : 2}%"></span></div>`; }).join('');
    $d('dashBarDays').innerHTML = days.map((d, i) => `<span${i === 6 ? ' class="today"' : ''}>${i === 6 ? '오늘' : WEEKDAYS[d.getDay()]}<small>${d.getDate()}</small></span>`).join('');
    // 최근 30일 분류 도넛
    const m0 = dayKeyOf(back(29)), mp0 = dayKeyOf(back(59)), mp1 = dayKeyOf(back(30));
    $d('dashDonutRange').textContent = `${back(29).getMonth() + 1}/${back(29).getDate()} – ${now.getMonth() + 1}/${now.getDate()}`;
    const byCat = new Map(), prevCat = new Map();
    expensesBetween(m0, tKey).forEach(it => { const n = it.category || '기타'; byCat.set(n, (byCat.get(n) || 0) + Number(it.amount)); });
    expensesBetween(mp0, mp1).forEach(it => { const n = it.category || '기타'; prevCat.set(n, (prevCat.get(n) || 0) + Number(it.amount)); });
    const sorted = [...byCat.entries()].sort((a, b) => b[1] - a[1]), total = sorted.reduce((t, [, v]) => t + v, 0);
    const parts = sorted.slice(0, 4).map(([name, value], i) => ({ name, value, prev: prevCat.get(name) || 0, color: DONUT_COLORS[i] }));
    if (sorted.length > 4) { const rest = sorted.slice(4); parts.push({ name: '그 외', value: rest.reduce((t, [, v]) => t + v, 0), prev: rest.reduce((t, [n]) => t + (prevCat.get(n) || 0), 0), color: DONUT_OTHER }); }
    const box = $d('dashDonutBox');
    if (!total) { box.innerHTML = '<p class="dash-empty">최근 30일 지출이 아직 없어요.</p>'; return; }
    dashSel = Math.min(dashSel, parts.length - 1);
    const R = 62, r = 40, c = 66, pt = (rad, a) => `${(c + rad * Math.cos(a)).toFixed(2)} ${(c + rad * Math.sin(a)).toFixed(2)}`;
    let ang = -Math.PI / 2;
    const paths = parts.map((p, i) => {
      if (parts.length === 1) return `<circle cx="${c}" cy="${c}" r="${(R + r) / 2}" fill="none" stroke="${p.color}" stroke-width="${R - r}"/>`;
      const sw = p.value / total * Math.PI * 2, gap = Math.min(.03, sw * .3), a0 = ang + gap / 2, a1 = ang + sw - gap / 2; ang += sw;
      const lg = a1 - a0 > Math.PI ? 1 : 0;
      return `<path data-i="${i}" class="${i === dashSel ? '' : 'dim'}" fill="${p.color}" d="M${pt(R, a0)}A${R} ${R} 0 ${lg} 1 ${pt(R, a1)}L${pt(r, a1)}A${r} ${r} 0 ${lg} 0 ${pt(r, a0)}Z"/>`;
    }).join('');
    const sel = parts[dashSel], pct = Math.round(sel.value / total * 100), d2 = sel.value - sel.prev;
    box.innerHTML = `<div class="dash-donut"><svg viewBox="0 0 132 132" role="img" aria-label="최근 30일 소비분류 비율">${paths}</svg><div><div class="dd-big">${pct}<small>%</small></div><div class="dd-name">${escapeHtml(sel.name)} · <span class="amt" tabindex="0" role="button" title="눌러서 금액 가리기/보이기">${escapeHtml(money(sel.value))}</span></div><div class="dd-cmp">이전 30일보다 ${d2 === 0 ? '변화 없음' : `<span tabindex="0" role="button" title="눌러서 금액 가리기/보이기" class="amt ${d2 > 0 ? 'dash-up' : 'dash-down'}">${d2 > 0 ? '▲' : '▼'} ${escapeHtml(shortMoney(Math.abs(d2)))}</span>`}</div><ul class="dd-list">${parts.map((p, i) => `<li data-i="${i}" class="${i === dashSel ? 'on' : ''}"><i style="background:${p.color}"></i><span>${escapeHtml(p.name)}</span><b>${Math.round(p.value / total * 100)}%</b></li>`).join('')}</ul></div><div class="dd-nav"><button type="button" data-step="-1" aria-label="이전 분류">▲</button><button type="button" data-step="1" aria-label="다음 분류">▼</button></div></div>`;
    box.dataset.n = parts.length;
  }
  $d('dashDonutBox').addEventListener('click', e => {
    const n = Number($d('dashDonutBox').dataset.n || 0); if (!n) return;
    const step = e.target.closest('[data-step]'), li = e.target.closest('[data-i]');
    if (step) dashSel = (dashSel + Number(step.dataset.step) + n) % n; else if (li) dashSel = Number(li.dataset.i); else return;
    renderDash();
  });
  // 배경 사진: 작게 줄여 암호화된 내 기록에 함께 저장 → 카카오로 연결된 다른 기기에서도 같은 배경이 보여요.
  function applyDashBg() {
    const src = data && data.dashBg, img = $d('dashBg');
    if (src) { if (img.getAttribute('src') !== src) img.src = src; img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }
    $d('dashHero').classList.toggle('custom', !!src); $d('dashBgReset').disabled = !src; $d('dashBgMove').hidden = !src;
    if (!src && bgAdj) endBgAdjust(false);
    layoutDashBg();
  }
  // 배경 위치·확대: PC(넓은 화면)와 휴대폰(좁은 화면)을 따로 저장해요. x·y는 0~100(%), z는 확대 배율.
  const bgNarrow = matchMedia('(max-width:700px)');
  const bgKey = () => bgNarrow.matches ? 'm' : 'd';
  let bgAdj = null; // 조정 중일 때 {x,y,z}
  const bgPos = () => bgAdj || (data && data.dashBgPos && data.dashBgPos[bgKey()]) || { x: 50, y: 50, z: 1 };
  function layoutDashBg() {
    const img = $d('dashBg'), hero = $d('dashHero');
    if (img.hidden || !img.naturalWidth) return;
    const W = hero.clientWidth, H = hero.clientHeight, p = bgPos();
    const sc = Math.max(W / img.naturalWidth, H / img.naturalHeight) * p.z, iw = img.naturalWidth * sc, ih = img.naturalHeight * sc;
    Object.assign(img.style, { width: iw + 'px', height: ih + 'px', left: (W - iw) * p.x / 100 + 'px', top: (H - ih) * p.y / 100 + 'px' });
    return { W, H, iw, ih };
  }
  $d('dashBg').addEventListener('load', layoutDashBg);
  new ResizeObserver(() => layoutDashBg()).observe($d('dashHero'));
  bgNarrow.addEventListener('change', () => { if (bgAdj) endBgAdjust(false); layoutDashBg(); });
  function startBgAdjust() {
    if (!data || !data.dashBg) return;
    bgAdj = { ...bgPos() }; setDashTools(false);
    $d('dashHero').classList.add('adjusting'); $d('dashAdjTip').hidden = false;
    $d('dashAdjMode').textContent = bgNarrow.matches ? '📱 휴대폰 화면 위치를 맞추는 중이에요 (PC 위치는 따로 저장돼요)' : '🖥️ PC 화면 위치를 맞추는 중이에요 (휴대폰 위치는 따로 저장돼요)';
    $d('dashAdjZoom').value = Math.round(bgAdj.z * 100); layoutDashBg();
  }
  function endBgAdjust(keep) {
    if (keep && bgAdj && data) { data.dashBgPos = { ...(data.dashBgPos || {}), [bgKey()]: { x: +bgAdj.x.toFixed(1), y: +bgAdj.y.toFixed(1), z: +bgAdj.z.toFixed(2) } }; save(); }
    bgAdj = null; $d('dashHero').classList.remove('adjusting', 'drag'); $d('dashAdjTip').hidden = true; layoutDashBg();
  }
  $d('dashBgMove').onclick = startBgAdjust;
  $d('dashAdjSave').onclick = () => endBgAdjust(true);
  $d('dashAdjCancel').onclick = () => endBgAdjust(false);
  $d('dashAdjCenter').onclick = () => { if (!bgAdj) return; bgAdj = { x: 50, y: 50, z: 1 }; $d('dashAdjZoom').value = 100; layoutDashBg(); };
  $d('dashAdjZoom').oninput = () => { if (!bgAdj) return; bgAdj.z = Number($d('dashAdjZoom').value) / 100; layoutDashBg(); };
  $d('dashHero').addEventListener('wheel', e => { if (!bgAdj) return; e.preventDefault(); bgAdj.z = Math.min(3, Math.max(1, bgAdj.z - e.deltaY * .0015)); $d('dashAdjZoom').value = Math.round(bgAdj.z * 100); layoutDashBg(); }, { passive: false });
  {
    const ptrs = new Map(); let pinch = 0;
    const hero = $d('dashHero');
    hero.addEventListener('pointerdown', e => { if (!bgAdj || e.target.closest('.dash-adj')) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); hero.setPointerCapture(e.pointerId); hero.classList.add('drag'); pinch = 0; });
    hero.addEventListener('pointermove', e => {
      if (!bgAdj || !ptrs.has(e.pointerId)) return;
      const prev = ptrs.get(e.pointerId), cur = { x: e.clientX, y: e.clientY }; ptrs.set(e.pointerId, cur);
      if (ptrs.size >= 2) { // 두 손가락: 확대·축소
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) { bgAdj.z = Math.min(3, Math.max(1, bgAdj.z * d / pinch)); $d('dashAdjZoom').value = Math.round(bgAdj.z * 100); }
        pinch = d; layoutDashBg(); return;
      }
      const g = layoutDashBg(); if (!g) return;
      const dx = cur.x - prev.x, dy = cur.y - prev.y;
      if (g.iw - g.W > .5) bgAdj.x = Math.min(100, Math.max(0, bgAdj.x - dx / (g.iw - g.W) * 100));
      if (g.ih - g.H > .5) bgAdj.y = Math.min(100, Math.max(0, bgAdj.y - dy / (g.ih - g.H) * 100));
      layoutDashBg();
    });
    const up = e => { ptrs.delete(e.pointerId); pinch = 0; if (!ptrs.size) hero.classList.remove('drag'); };
    hero.addEventListener('pointerup', up); hero.addEventListener('pointercancel', up);
  }
  $d('dashBgBtn').onclick = () => $d('dashBgInput').click();
  // 배경 설정은 평소엔 i 버튼만 보이고, 누르면 펼쳐져요.
  const setDashTools = open => { $d('dashTools').classList.toggle('open', open); $d('dashInfo').setAttribute('aria-expanded', String(open)); $d('dashInfo').setAttribute('aria-label', open ? '배경 설정 닫기' : '배경 설정 보기'); };
  $d('dashInfo').onclick = () => setDashTools(!$d('dashTools').classList.contains('open'));
  document.addEventListener('click', e => { if ($d('dashTools').classList.contains('open') && !e.target.closest('#dashTools')) setDashTools(false); });
  $d('dashBgReset').onclick = () => { if (!data) return; delete data.dashBg; delete data.dashBgPos; save(); applyDashBg(); };
  $d('dashBgInput').onchange = async () => {
    const file = $d('dashBgInput').files[0]; $d('dashBgInput').value = ''; if (!file || !data) return;
    try {
      let src; try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
      catch { src = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = URL.createObjectURL(file); }); }
      let side = 1280, url = '';
      for (let tries = 0; tries < 6; tries++) {
        const sc = Math.min(1, side / Math.max(src.width, src.height)), cv = document.createElement('canvas');
        cv.width = Math.round(src.width * sc); cv.height = Math.round(src.height * sc); cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
        url = cv.toDataURL('image/jpeg', tries < 2 ? .78 : .66); if (url.length < 120000) break; side = Math.round(side * .82);
      }
      data.dashBg = url; delete data.dashBgPos; save(); applyDashBg(); startBgAdjust();
    } catch { alert('사진을 불러오지 못했어요. 다른 사진으로 다시 시도해 주세요.'); }
  };
  // 휴대폰에서 그래프 카드 접기/펼치기(기본은 접힘, 이 기기에 기억)
  {
    const KEY = 'money-flow-dash-side', btn = document.getElementById('dashMore'), dash = document.getElementById('dash');
    const set = open => { dash.classList.toggle('side-open', open); btn.setAttribute('aria-expanded', String(open)); };
    set(store.get(KEY) === '1');
    btn.onclick = () => { const open = !dash.classList.contains('side-open'); set(open); store.set(KEY, open ? '1' : '0'); };
  }
  // 다음 달에 줄여 볼 항목: 이번 달 지출(할부·고정 지출 포함, 대출·병원비 같은 줄이기 어려운 분류 제외)을
  // 지난 3개월 평균과 비교해 많이 늘었거나 큰 분류를 최대 3개 골라요. 아낄 금액은 평균만큼(늘었을 때) 또는 20%예요.
  const HARD_CUT = /대출|병원|의료|약국|보험|세금|월세|관리비|학비|교육|경조사/;
  function renderCutTips(expenses, pm) {
    const box = $d('cutTips'); if (!box) return;
    if (pm.length !== 1) { box.hidden = true; return; }
    const sE = startOf('expense'), soft = it => !it.sim && !HARD_CUT.test(it.category || '기타'); // 할부·통신·구독 같은 고정 지출도 넣고, 줄이기 어려운 분류만 빼요
    const byCat = list => { const m = new Map(); list.forEach(it => { const n = it.category || '기타'; m.set(n, (m.get(n) || 0) + Number(it.amount)); }); return m; };
    const cur = byCat(expenses.filter(soft));
    const prev = [1, 2, 3].map(k => { const r = rangeOf(addMonths(pm[0], -k), sE); return itemsBetween(r.from, r.to).filter(it => it.kind === 'expense' && !it.noSum); }).filter(list => list.length);
    const avgOf = n => prev.length ? prev.reduce((t, list) => t + list.filter(soft).filter(it => (it.category || '기타') === n).reduce((a, it) => a + Number(it.amount), 0), 0) / prev.length : 0;
    const picks = [...cur.entries()].filter(([, v]) => v >= 10000).map(([n, v]) => { const avg = avgOf(n), up = avg > 0 && v > avg * 1.15 && v - avg >= 10000; const save = Math.floor((up ? v - avg : v * 0.2) / 1000) * 1000; return { n, v, avg, up, save, score: v + (up ? v - avg : 0) }; })
      .filter(x => x.save >= 1000).sort((a, b) => b.score - a.score).slice(0, 3);
    const subs = picks.some(x => /구독/.test(x.n)) ? 0 : expenses.filter(it => it.rec && !it.inst && /구독/.test(it.category || '')).reduce((a, it) => a + Number(it.amount), 0); // 구독이 순위에 없을 때만 따로 점검 안내
    if (!picks.length && !subs) { box.hidden = true; return; }
    const order = [...cur.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n), rankOf = n => order.indexOf(n) + 1;
    const am = v => `<span class="amt" tabindex="0" role="button">${escapeHtml(money(v))}</span>`, ICON = ['🥇', '🥈', '🥉'];
    const rows = picks.map((x, i) => `<div class="cut-row"><i aria-hidden="true">${ICON[i]}</i><span><b>${escapeHtml(x.n)}</b><small>${x.up ? `이번 달 ${am(x.v)} · 지난 ${prev.length}개월 평균보다 ${am(x.v - Math.round(x.avg))} 더 썼어요` : `이번 달 ${am(x.v)} · 줄이기 쉬운 지출 중 ${rankOf(x.n) === 1 ? '가장' : rankOf(x.n) + '번째로'} 커요`}</small></span><span class="cut-save">${x.up ? '평균만큼 쓰면' : '20% 줄이면'}<br>−${am(x.save)}</span></div>`).join('');
    const total = picks.reduce((a, x) => a + x.save, 0);
    const cutOpen = store.get('money-flow-cut-open') === '1'; // 처음엔 접혀 있고(제목만), 펼치면 이 기기에서 기억해요
    box.innerHTML = `<h3><button type="button" class="cut-toggle" aria-expanded="${cutOpen}" aria-controls="cutBody">💡 다음 달에 줄여 볼 만한 항목<span class="cut-chev" aria-hidden="true">⌄</span></button></h3><div class="cut-body" id="cutBody"${cutOpen ? '' : ' hidden'}><div class="cut-list">${rows}${subs ? `<div class="cut-row"><i aria-hidden="true">↻</i><span><b>구독</b><small>매달 나가는 구독료 ${am(subs)} · 잘 안 쓰는 구독이 있는지 확인해 보세요</small></span><span class="cut-save"></span></div>` : ''}</div>
      ${total ? `<p class="cut-sum">모두 실천하면 다음 달 약 ${am(total)} 아낄 수 있어요</p>` : ''}<p class="cut-note">대출·병원비·보험·월세 같은 줄이기 어려운 분류만 빼고, 할부·통신·구독 같은 고정 지출도 넣어서 골랐어요.</p></div>`;
    box.querySelector('.cut-toggle').onclick = e => { const b = e.currentTarget, open = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(open)); $d('cutBody').hidden = !open; store.set('money-flow-cut-open', open ? '1' : '0'); };
    box.hidden = false;
  }
  function renderDonut(expenses, pm) {
    document.getElementById('donutHeading').textContent = `${periodShort(pm)} 소비분류별 지출`;
    document.getElementById('donutCenterLabel').textContent = pm.length > 1 ? '기간 총지출' : `${periodShort(pm)} 총지출`;
    const byCat = new Map();
    expenses.forEach(item => { const name = item.category || '기타'; byCat.set(name, (byCat.get(name) || 0) + Number(item.amount)); });
    const sorted = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    donutSum = sorted.reduce((t, [, v]) => t + v, 0);
    // 좁은 화면(380px 이하)에서는 도넛 가운데에 짧은 금액(예: 180만원)을 보여 줘요.
    document.getElementById('donutTotal').innerHTML = `<span class="dn-full">${money(donutSum)}</span><span class="dn-short">${donutSum >= 10000 ? shortMoney(donutSum) + '원' : money(donutSum)}</span>`;
    donutSorted = sorted;
    donutParts = sorted.slice(0, 5).map(([name, value], i) => ({ name, value, color: DONUT_COLORS[i] }));
    if (sorted.length > 5) donutParts.push({ name: '그 외', value: sorted.slice(5).reduce((t, [, v]) => t + v, 0), color: DONUT_OTHER, note: sorted.slice(5).map(([n]) => n).join('·') });
    hideDonutTip();
    if (!donutSum) {
      donutSvg.innerHTML = '<circle cx="110" cy="110" r="72" fill="none" stroke="#e8eef7" stroke-width="28"/>';
      donutLegend.innerHTML = '<p class="dn-empty">' + (pm.length > 1 ? '이 기간' : '이번 달') + ' 지출이 아직 없어요.<br>날짜를 눌러 지출을 입력하면 분류별로 나타나요.</p>';
      return;
    }
    const R = 86, r = 58, cx = 110, cy = 110, pt = (rad, ang) => `${(cx + rad * Math.cos(ang)).toFixed(2)} ${(cy + rad * Math.sin(ang)).toFixed(2)}`;
    let angle = -Math.PI / 2;
    donutSvg.innerHTML = donutParts.map((part, i) => {
      if (donutParts.length === 1) return `<circle data-i="0" cx="110" cy="110" r="72" fill="none" stroke="${part.color}" stroke-width="28"/>`;
      const sweep = part.value / donutSum * Math.PI * 2, gap = Math.min(0.018, sweep * 0.3);
      const a0 = angle + gap / 2, a1 = angle + sweep - gap / 2; angle += sweep;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      return `<path data-i="${i}" fill="${part.color}" d="M${pt(R, a0)}A${R} ${R} 0 ${large} 1 ${pt(R, a1)}L${pt(r, a1)}A${r} ${r} 0 ${large} 0 ${pt(r, a0)}Z"/>`;
    }).join('');
    renderDonutLegend();
  }
  // 범례: 상위 5개 + ‘그 외’. ‘그 외’를 누르면 6~10위를 바로 아래에 펼치고, 그보다 아래는 ‘나머지’ 한 줄로 묶어요.
  function renderDonutLegend() {
    const pct = v => `${Math.round(v / donutSum * 100)}%`, oi = donutParts.findIndex(p => p.note);
    const row = (part, i) => {
      const other = !!part.note;
      return `<div class="dn-row${other ? ' dn-other' : ''}" data-i="${i}"${other ? ` role="button" tabindex="0" aria-expanded="${donutOtherOpen}"` : ''}><i class="dn-sw" style="background:${part.color}" aria-hidden="true"></i><span class="dn-name" title="${escapeHtml(part.note || part.name)}">${escapeHtml(part.name)}${other ? '<span class="dn-chev" aria-hidden="true">⌄</span>' : ''}</span><span class="dn-amt amt-in">${escapeHtml(money(part.value))}</span><span class="dn-pct">${pct(part.value)}</span></div>`;
    };
    let html = donutParts.map(row).join('');
    if (oi >= 0 && donutOtherOpen) {
      const subs = donutSorted.slice(5, 10).map(([name, value], k) => `<div class="dn-row dn-sub" data-i="${oi}" data-sub="${escapeHtml(name)}"><i class="dn-rank" aria-hidden="true">${k + 6}</i><span class="dn-name">${escapeHtml(name)}</span><span class="dn-amt amt-in">${escapeHtml(money(value))}</span><span class="dn-pct">${pct(value)}</span></div>`);
      const rest = donutSorted.slice(10);
      if (rest.length) subs.push(`<div class="dn-row dn-sub" data-i="${oi}" data-rest="1"><i class="dn-rank" aria-hidden="true">…</i><span class="dn-name">나머지 ${rest.length}개</span><span class="dn-amt amt-in">${escapeHtml(money(rest.reduce((t, [, v]) => t + v, 0)))}</span><span class="dn-pct">${pct(rest.reduce((t, [, v]) => t + v, 0))}</span></div>`);
      html = html.replace(/(<div class="dn-row dn-other"[\s\S]*?<\/div>)/, `$1<div class="dn-subs">${subs.join('')}</div>`);
    }
    donutLegend.innerHTML = html;
  }
  function setDonutActive(i) {
    donutSvg.querySelectorAll('[data-i]').forEach(el => el.classList.toggle('dim', i !== null && el.dataset.i !== String(i)));
    donutLegend.querySelectorAll('.dn-row:not(.dn-sub)').forEach(el => el.classList.toggle('on', el.dataset.i === String(i)));
  }
  function showDonutTip(i, x, y) {
    const part = donutParts[i]; if (!part) return;
    donutTip.innerHTML = `${escapeHtml(part.name)} · <span class="amt-in">${escapeHtml(money(part.value))}</span> · ${Math.round(part.value / donutSum * 100)}%`;
    donutTip.hidden = false;
    const box = donutWrap.getBoundingClientRect(), w = donutTip.offsetWidth;
    const left = Math.max(-box.left + 8, Math.min(x - box.left - w / 2, window.innerWidth - box.left - w - 8));
    donutTip.style.left = `${left}px`; donutTip.style.top = `${Math.max(-6, y - box.top - 52)}px`;
  }
  function hideDonutTip() { donutTip.hidden = true; setDonutActive(null); }
  const onDonutPointer = event => {
    const el = event.target.closest && event.target.closest('[data-i]');
    if (!el) { hideDonutTip(); return; }
    const i = Number(el.dataset.i); setDonutActive(i); showDonutTip(i, event.clientX, event.clientY);
  };
  donutSvg.addEventListener('pointermove', onDonutPointer);
  donutSvg.addEventListener('pointerdown', onDonutPointer);
  donutSvg.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') hideDonutTip(); });
  document.addEventListener('pointerdown', event => { if (!donutWrap.contains(event.target)) hideDonutTip(); });
  donutLegend.addEventListener('pointerover', event => { const row = event.target.closest('.dn-row'); setDonutActive(row ? Number(row.dataset.i) : null); });
  donutLegend.addEventListener('pointerleave', () => setDonutActive(null));
  donutLegend.addEventListener('keydown', event => { const row = event.target.closest('.dn-other'); if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); row.click(); } });
  // 소비분류 순서: 왼쪽 삼단 바를 끌어 옮기거나, 바를 고른 뒤 위·아래 화살표로 옮겨요. 내역 입력 창의 분류 순서도 같이 바뀌어요.
  const catListEl = document.getElementById('categories');
  let catDrag = null;
  function commitCatOrder() {
    const order = [...catListEl.querySelectorAll('.category')].map(row => row.dataset.cat);
    if (order.length !== categories.length || order.every((name, i) => name === categories[i])) return false;
    categories.splice(0, categories.length, ...order); save(); renderCategoryOptions(); render(); return true;
  }
  catListEl.addEventListener('pointerdown', event => {
    const handle = event.target.closest('.cat-handle'); if (!handle || !data) return;
    event.preventDefault();
    const row = handle.closest('.category');
    catDrag = { row, id: event.pointerId };
    try { handle.setPointerCapture(event.pointerId); } catch {}
    row.classList.add('dragging'); document.body.classList.add('cat-dragging');
  });
  catListEl.addEventListener('pointermove', event => {
    if (!catDrag || event.pointerId !== catDrag.id) return;
    event.preventDefault();
    let before = null;
    for (const r of catListEl.querySelectorAll('.category')) { if (r === catDrag.row) continue; const box = r.getBoundingClientRect(); if (event.clientY < box.top + box.height / 2) { before = r; break; } }
    if (catDrag.row.nextElementSibling !== before && before !== catDrag.row) catListEl.insertBefore(catDrag.row, before);
    if (event.clientY < 70) window.scrollBy(0, -10); else if (event.clientY > window.innerHeight - 70) window.scrollBy(0, 10);
  });
  const endCatDrag = event => {
    if (!catDrag || (event && event.pointerId !== catDrag.id)) return;
    const name = catDrag.row.dataset.cat; catDrag.row.classList.remove('dragging'); document.body.classList.remove('cat-dragging'); catDrag = null;
    if (commitCatOrder()) { const h = catListEl.querySelector(`.category[data-cat="${CSS.escape(name)}"] .cat-handle`); if (h) h.focus({ preventScroll: true }); }
  };
  catListEl.addEventListener('pointerup', endCatDrag);
  catListEl.addEventListener('pointercancel', endCatDrag);
  window.addEventListener('pointerup', endCatDrag); window.addEventListener('pointercancel', endCatDrag);
  catListEl.addEventListener('keydown', event => {
    const handle = event.target.closest('.cat-handle'); if (!handle || !data || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    const name = handle.closest('.category').dataset.cat, i = categories.indexOf(name), j = i + (event.key === 'ArrowUp' ? -1 : 1);
    if (i < 0 || j < 0 || j >= categories.length) return;
    [categories[i], categories[j]] = [categories[j], categories[i]]; save(); renderCategoryOptions(); render();
    const h = catListEl.querySelector(`.category[data-cat="${CSS.escape(name)}"] .cat-handle`); if (h) h.focus();
  });
  // 분류 삭제: 내역이 있으면 다른 분류를 골라 옮긴 뒤 지워요. ‘대출이자’·‘대출상환’은 대출 탭이 쓰고 있어서 지울 수 없어요.
  const catDelDialog = document.getElementById('catDelDialog');
  let deletingCat = null;
  document.getElementById('categories').addEventListener('click', event => {
    const btn = event.target.closest('.cat-del'); if (!btn || !data) return;
    event.stopPropagation();
    // 대출이자·대출상환은 대출 잔액·이자 계산에 쓰여요. 안내에 동의할 때만 지울 수 있어요.
    if (btn.dataset.lock && !confirm(`‘${btn.dataset.cat}’은(는) 대출 계산에 쓰는 분류라 지울 수 없어요.\n\n지우면 ‘내 대출 잔액’·대출이자 합계·‘대출 납부 제외’ 설정이 이 분류의 내역을 더 이상 계산하지 않아요. 나중에 같은 이름으로 새 항목을 추가하면 다시 계산돼요.\n\n그래도 지울까요?`)) return;
    const name = btn.dataset.cat, used = data.entries.filter(item => item.kind === 'expense' && item.category === name).length + data.recurring.filter(r => r.kind === 'expense' && r.category === name).length, others = categories.filter(n => n !== name);
    deletingCat = { name, used };
    document.getElementById('catDelTitle').textContent = `‘${name}’ 삭제`;
    document.getElementById('catDelMsg').innerHTML = used
      ? `이 분류로 기록한 지출이 <b>${used}건</b> 있어요.<br>삭제하기 전에 이 내역을 옮길 분류를 골라 주세요.`
      : '이 분류로 기록한 지출이 없어요. 목록에서 지울까요?';
    document.getElementById('catDelMoveBox').hidden = !used;
    const target = document.getElementById('catDelTarget');
    target.innerHTML = '<option value="" disabled>분류를 선택하세요</option>' + others.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
    target.value = others.includes('기타') ? '기타' : '';
    document.getElementById('catDelOk').textContent = used ? '옮기고 삭제' : '삭제';
    catDelDialog.showModal();
  }, true);
  document.getElementById('catDelForm').addEventListener('submit', event => {
    event.preventDefault(); if (!data || !deletingCat) return;
    const { name, used } = deletingCat, target = document.getElementById('catDelTarget');
    if (used) {
      if (!target.value) { target.setCustomValidity('옮길 분류를 골라 주세요.'); target.reportValidity(); target.setCustomValidity(''); return; }
      data.entries.forEach(item => { if (item.kind === 'expense' && item.category === name) item.category = target.value; });
      data.recurring.forEach(r => { if (r.kind === 'expense' && r.category === name) r.category = target.value; });
    }
    const i = categories.indexOf(name); if (i >= 0) categories.splice(i, 1);
    data.removedCategories = [...new Set([...(data.removedCategories || []), name])];
    deletingCat = null; catDelDialog.close(); save(); renderCategoryOptions(); render();
  });
  ['closeCatDel', 'catDelCancel'].forEach(id => document.getElementById(id).addEventListener('click', () => { deletingCat = null; catDelDialog.close(); }));
  // 분류별 내역: 도넛 아래 목록이나 소비분류 목록에서 분류를 누르면 이달의 그 분류 내역을 모아 보여 줘요.
  const catDialog = document.getElementById('catDialog');
  let openCat = null;
  function renderCat() {
    if (!data || !openCat) return;
    const pm = periodMonths(), items = itemsBetween(cycleRange(pm[0]).from, cycleRange(pm[pm.length - 1]).to).filter(item => item.kind === 'expense' && !item.noSum && openCat.names.includes(item.category)).sort((a, b) => a.date.localeCompare(b.date));
    document.getElementById('catMonth').textContent = periodText(pm) + (payday() > 1 ? ` (${shortDate(cycleRange(pm[0]).from)}~${shortDate(cycleRange(pm[pm.length - 1]).to)})` : '');
    document.getElementById('catTitle').textContent = openCat.label;
    document.getElementById('catTotal').textContent = money(items.reduce((t, item) => t + Number(item.amount), 0));
    document.getElementById('catCount').textContent = `${items.length}건`;
    document.getElementById('catList').innerHTML = items.length ? items.map(item => `<button type="button" class="day-row expense" data-id="${escapeHtml(item.id)}"><span>${escapeHtml(item.memo || item.category)}<small>${Number(item.date.slice(5, 7))}월 ${Number(item.date.slice(8, 10))}일 · ${escapeHtml(item.category)}</small></span><b class="amt-in">−${escapeHtml(money(item.amount))}</b></button>`).join('') : '<p class="day-empty">이달에 이 분류로 기록한 지출이 없어요.</p>';
  }
  function openCategory(label, names) { openCat = { label, names }; renderCat(); catDialog.showModal(); }
  donutLegend.addEventListener('click', event => {
    const row = event.target.closest('.dn-row'); if (!row || event.target.closest('.amt')) return;
    if (row.dataset.sub) { openCategory(row.dataset.sub, [row.dataset.sub]); return; }
    if (row.dataset.rest) { const names = donutSorted.slice(10).map(([n]) => n); openCategory(`나머지 (${names.join('·')})`, names); return; }
    const part = donutParts[Number(row.dataset.i)]; if (!part) return;
    if (part.note) { donutOtherOpen = !donutOtherOpen; renderDonutLegend(); return; }
    openCategory(part.name, [part.name]);
  });
  document.getElementById('catList').addEventListener('click', event => {
    const row = event.target.closest('[data-id]'); if (!row) return;
    const item = data && findItem(row.dataset.id); if (!item) return;
    catDialog.close(); openEntry(item.date, item);
  });
  document.getElementById('closeCat').addEventListener('click', () => catDialog.close());
  // 날짜 상세: 날짜 칸을 누르면 그날의 내역과 합계를 보여 줍니다.
  const dayDialog = document.getElementById('dayDialog');
  let openDayKey = null;
  function renderDay() {
    if (!data || !openDayKey) return;
    const items = monthItems(openDayKey.slice(0, 7)).filter(item => item.date === openDayKey);
    const total = kind => items.filter(item => item.kind === kind && !item.noSum).reduce((t, item) => t + Number(item.amount), 0);
    const spent = total('expense'), earned = total('income'), net = earned - spent;
    const d = new Date(Number(openDayKey.slice(0, 4)), Number(openDayKey.slice(5, 7)) - 1, Number(openDayKey.slice(8, 10)));
    document.getElementById('dayTitle').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일`;
    document.getElementById('dayWeekday').textContent = `${d.getFullYear()}년 · ${'일월화수목금토'[d.getDay()]}요일`;
    document.getElementById('dayExpense').textContent = money(spent);
    document.getElementById('dayIncome').textContent = money(earned);
    document.getElementById('dayNet').textContent = (net > 0 ? '+' : net < 0 ? '−' : '') + money(Math.abs(net));
    const dayBal = document.getElementById('dayBal'); dayBal.hidden = !hasBasis();
    if (hasBasis()) { const b = balanceAt(openDayKey); dayBal.className = 'day-bal-line' + (b < 0 ? ' neg' : ''); dayBal.innerHTML = `<span>${openDayKey > todayKey() ? '이날 마감 예상 잔액' : '이날 마감 잔액'}</span><b class="amt" tabindex="0" role="button">${escapeHtml(signedMoney(b))}</b>`; }
    document.getElementById('dayList').innerHTML = items.length ? items.map(item => `<button type="button" class="day-row ${escapeHtml(item.kind)}${item.noSum ? ' nosum' : ''}" data-id="${escapeHtml(item.id)}"><span>${escapeHtml(entryLabel(item))}<small>${item.kind === 'income' ? '수입' + (item.category ? ' · ' + escapeHtml(item.category) : '') : item.kind === 'saving' ? (item.auto ? '적금 · 자동이체' : '적금' + (data.savingAccts.length > 1 && savAcctOf(item) ? ' · ' + escapeHtml((data.savingAccts.find(a => a.id === savAcctOf(item)) || {}).name || '') : '')) : escapeHtml(item.category || '지출')}${item.noSum ? ' · 합계 제외' : ''}${item.rec ? ' · ↻ 매달 반복' : ''}</small></span><b class="amt-in">${entrySign(item)}${escapeHtml(money(item.amount))}</b></button>`).join('') : '<p class="day-empty">아직 입력한 내역이 없어요.</p>';
  }
  function openDay(dateKey) { openDayKey = dateKey; renderDay(); dayDialog.showModal(); }
  document.querySelector('.cal-nav').addEventListener('click', e => {
    const b = e.target.closest('[data-cal]'); if (!b || !data) return;
    if (b.dataset.cal === 'prev') document.getElementById('previous').click();
    else if (b.dataset.cal === 'next') document.getElementById('next').click();
    else { year = new Date().getFullYear(); month = new Date().getMonth(); render(); }
  });
  document.getElementById('dayList').addEventListener('click', event => {
    const row = event.target.closest('[data-id]'); if (!row) return;
    if (row.dataset.id.startsWith('auto-')) { dayDialog.close(); document.getElementById('tab-saving').click(); return; }
    const item = data && findItem(row.dataset.id); if (item) openEntry(item.date, item);
  });
  document.getElementById('dayAdd').addEventListener('click', () => { if (openDayKey) (mobileNow() ? openQuick : openEntry)(openDayKey); });
  document.getElementById('closeDay').addEventListener('click', () => dayDialog.close());
  // 반복 내역: id가 rec-<규칙>-<YYYY-MM>이면 규칙에서 그달 내역을 다시 만들어 찾아요.
  function findItem(id) {
    const real = data.entries.find(e => e.id === id); if (real) return real;
    if (!id.startsWith('rec-')) return null;
    const ym = id.slice(-7); return recurFor(ym).find(it => it.id === id) || null;
  }
  const ruleOf = item => item && item.rec ? data.recurring.find(r => r.id === item.rec) || null : null;
  let editingItem = null, recScopeVal = 'one', pendingRepeatEnd = null, repeatDayVal = 'date';
  // 반복 날짜: day 31 이상은 ‘말일’이에요(짧은 달엔 그달 마지막 날로 맞춰져요).
  const recDayText = d => Number(d) >= 31 ? '말일' : `${Number(d)}일`;
  function setRepeatDay(v) {
    repeatDayVal = v;
    document.querySelectorAll('#repeatDay [data-rday]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.rday === v)));
  }
  function syncRepeatDay() {
    const box = document.getElementById('repeatDay'), d = /^\d{4}-\d{2}-\d{2}$/.test(document.getElementById('entryDate').value) ? Number(document.getElementById('entryDate').value.slice(8, 10)) : null;
    box.hidden = document.getElementById('repeatField').hidden || !document.getElementById('entryRepeat').checked;
    box.querySelector('[data-rday=date]').textContent = d ? `매달 ${d}일` : '이 날짜';
  }
  function setRecScope(v) {
    recScopeVal = v;
    document.querySelectorAll('#recScope [data-scope]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.scope === v)));
    const del = document.getElementById('deleteEntry'); if (ruleOf(editingItem)) del.textContent = v === 'all' ? '이번 달부터 삭제' : '이번 달만 삭제';
  }
  function syncRepeatField() {
    const kind = document.getElementById('entryKind').value, rule = ruleOf(editingItem);
    document.getElementById('repeatField').hidden = !!rule || kind === 'saving';
    document.getElementById('noSumField').hidden = kind !== 'expense';
    syncRepeatDay();
    document.getElementById('acctField').hidden = !(kind === 'saving' && data.savingAccts.length > 1);
    const cat = document.getElementById('entryCategory').value;
    document.getElementById('loanField').hidden = !(kind === 'expense' && isLoanCat(cat) && data.loans.length > 1);
    document.getElementById('interestField').hidden = !(kind === 'expense' && cat === '대출상환');
    syncInterestNote();
    syncPlan();
  }
  // 결제 방식(일시불/할부): 새로 적는 지출에서만 골라요. 할부면 ‘내 할부’에 등록되고 매달 회차가 달력에 들어가요.
  function syncPlan() {
    const kind = $d('entryKind').value, cat = $d('entryCategory').value, show = kind === 'expense' && !editingItem && !isLoanCat(cat);
    $d('planField').hidden = !show;
    const n = show ? Number($d('entryPlan').value) || 1 : 1, total = Number(($d('entryAmount').value || '').replace(/\D/g, ''));
    if (n > 1 && $d('entryRepeat').checked) { $d('entryRepeat').checked = false; syncRepeatDay(); }
    $d('repeatField').hidden = $d('repeatField').hidden || n > 1;
    const d = $d('entryDate').value, ym = /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : null;
    $d('planNote').textContent = n > 1 ? (total >= n && ym ? `매달 ${money(Math.floor(total / n))} × ${n}개월 · ${ymText(ym)}부터 ${ymText(addMonths(ym, n - 1))}까지 · ‘내 할부’에 등록돼요` : '금액에는 총 결제 금액을 적어 주세요. ‘내 할부’에 등록돼요') : '';
  }
  ['entryPlan', 'entryDate'].forEach(id => $d(id).addEventListener('change', syncPlan));
  $d('recInfo').addEventListener('click', e => { if (e.target.id !== 'recInstOpen') return; const r = ruleOf(editingItem); dialog.close(); openInst(r ? r.id : null); });
  $d('entryAmount').addEventListener('input', () => { if (!$d('planField').hidden) syncPlan(); });
  // 대출상환: 총 납부액 − 그중 이자 = 갚은 원금(대출 잔액에서 빠지는 돈)
  function syncInterestNote() {
    const amt = Number(document.getElementById('entryAmount').value.replace(/\D/g, '')) || 0, it = Number(document.getElementById('entryInterest').value.replace(/\D/g, '')) || 0, el = document.getElementById('interestNote');
    el.classList.toggle('warn', it > amt && amt > 0);
    el.textContent = !amt ? '은행 앱·문자에 나오는 이자 금액을 적어요. 모르면 비워 두면 모두 원금으로 계산해요.' : it > amt ? '이자가 총 납부액보다 커요. 금액을 확인해 주세요.' : `갚은 원금 ${money(amt - it)} · 이자 ${money(it)} → 대출 잔액은 원금만큼 줄어요`;
  }
  function openEntry(date, item, opts = {}) {
    editingDate = date; editingId = item?.id || null; editingItem = item || null;
    form.reset();
    document.getElementById('dialogDate').textContent = `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
    document.getElementById('dialogTitle').textContent = item ? '내역 수정' : '내역 입력';
    document.getElementById('entryKind').value = item?.kind || 'expense';
    renderCategoryOptions(item ? item.category || '' : '');
    document.getElementById('entryDate').value = date;
    document.getElementById('entryAmount').value = item?.amount ? Number(item.amount).toLocaleString('ko-KR') : '';
    document.getElementById('entryMemo').value = item?.memo || '';
    document.getElementById('deleteEntry').hidden = !item; document.getElementById('deleteEntry').textContent = '삭제';
    const rule = ruleOf(item);
    document.getElementById('entryRepeat').checked = !!opts.repeat;
    document.getElementById('entryNoSum').checked = !!(item && item.noSum);
    setRepeatDay('date');
    document.getElementById('entryAcct').innerHTML = data.savingAccts.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join('');
    document.getElementById('entryLoan').innerHTML = data.loans.map(l => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.name)}</option>`).join('');
    if (data.savingAccts.length) document.getElementById('entryAcct').value = item && item.kind === 'saving' ? savAcctOf(item) : data.savingAccts[0].id;
    if (data.loans.length) document.getElementById('entryLoan').value = item && isLoanCat(item.category) ? loanOf(item) : data.loans[0].id;
    document.getElementById('entryInterest').value = item && item.category === '대출상환' && item.interest ? Number(item.interest).toLocaleString('ko-KR') : '';
    pendingRepeatEnd = opts.repeatEnd || null;
    document.getElementById('repeatEndNote').textContent = pendingRepeatEnd ? `${ymText(pendingRepeatEnd)}까지만 반복돼요` : '';
    if (opts.amount) document.getElementById('entryAmount').value = Number(opts.amount).toLocaleString('ko-KR');
    if (opts.memo) document.getElementById('entryMemo').value = opts.memo;
    document.getElementById('recScope').hidden = !rule;
    document.querySelector('#recScope [data-scope="all"]').hidden = !!(rule && rule.inst);
    $d('entryPlan').value = String(opts.plan || 1);
    if (rule) {
      document.getElementById('dialogTitle').textContent = rule.inst ? '할부 내역 수정' : '반복 내역 수정';
      document.getElementById('recInfo').innerHTML = rule.inst ? `<b>💳 ${Number(rule.inst.months)}개월 할부</b> · ${ymText(rule.start)}부터 ${ymText(rule.end)}까지${item.virtual ? '' : ' · 이달은 따로 고친 내역'}<br><button type="button" class="link-btn" id="recInstOpen">할부 전체 수정은 ‘내 할부’에서</button>` : `<b>↻ 매달 ${recDayText(rule.day)} 반복</b> · ${ymText(rule.start)}부터${rule.end ? ` ${ymText(rule.end)}까지` : ''}${item.virtual ? '' : ' · 이달은 따로 고친 내역'}`;
      setRecScope(rule.inst ? 'one' : opts.scope || 'one');
    }
    if (opts.repeat && !item) document.getElementById('dialogTitle').textContent = '고정 내역 추가';
    syncRepeatField();
    setReceiptStatus('');
    dialog.showModal();
    // 휴대폰에서는 키보드를 바로 띄우지 않고, 창 맨 위(영수증 자동 입력)부터 보여 줘요.
    if (window.matchMedia && matchMedia('(pointer: coarse)').matches) { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); dialog.scrollTop = 0; form.scrollTop = 0; requestAnimationFrame(() => { dialog.scrollTop = 0; }); }
    else document.getElementById('entryAmount').focus();
  }
  weeksEl.addEventListener('click', event => {
    const add = event.target.closest('[data-date]'), edit = event.target.closest('[data-id]');
    if (add) { openEntry(add.dataset.date); return; }
    if (edit) { if (edit.dataset.id.startsWith('auto-')) { document.getElementById('tab-saving').click(); return; } const item = findItem(edit.dataset.id); if (item) openEntry(item.date, item); return; }
    const day = event.target.closest('[data-day]'); if (day && !event.target.closest('.amt')) openDay(day.dataset.day);
  });
  weeksEl.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches && event.target.matches('[data-day]')) { event.preventDefault(); openDay(event.target.dataset.day); }
  });
  document.getElementById('entryKind').addEventListener('change', event => { renderCategoryOptions(event.target.value === 'income' ? (INCOME_CATS.includes(editingItem?.category) ? editingItem.category : '급여') : editingItem?.kind === 'expense' ? editingItem.category : ''); syncRepeatField(); });
  document.getElementById('entryCategory').addEventListener('change', syncRepeatField);
  document.querySelectorAll('#recScope [data-scope]').forEach(b => b.addEventListener('click', () => setRecScope(b.dataset.scope)));
  document.getElementById('closeDialog').addEventListener('click', () => dialog.close());
  // 영수증으로 자동 입력: 사진에서 금액·날짜·상호를 읽고 분류를 추천해요. 저장 전에 직접 확인해요.
  // 영수증 인식 결과(한국어 줄 + 숫자만 따로 읽은 결과)에서 금액·날짜·상호를 고르는 규칙이에요.
  function receiptLines(data) {
    const out = [];
    const joinWords = ws => ws.reduce((acc, w, i) => { if (!i) return w.text; const prev = ws[i - 1], h = Math.max(8, w.bbox.y1 - w.bbox.y0); return acc + (w.bbox.x0 - prev.bbox.x1 > h * 0.45 ? ' ' : '') + w.text; }, '');
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      const words = (l.words || []).filter(w => w.text && w.text.trim());
      if (!words.length) continue;
      const segs = []; let cur = [words[0]];
      for (let i = 1; i < words.length; i++) { const h = Math.max(8, words[i].bbox.y1 - words[i].bbox.y0); if (words[i].bbox.x0 - words[i - 1].bbox.x1 > h * 1.6) { segs.push(cur); cur = []; } cur.push(words[i]); }
      segs.push(cur);
      out.push({ text: joinWords(words), segs: segs.map(s => ({ text: joinWords(s), conf: s.reduce((t, w) => t + (w.confidence || 0), 0) / s.length })), y0: l.bbox.y0, y1: l.bbox.y1 });
    }
    return out;
  }
  function receiptNumbers(data) {
    const out = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) if (/\d/.test(w.text)) out.push({ text: w.text, y0: w.bbox.y0, y1: w.bbox.y1, h: w.bbox.y1 - w.bbox.y0 });
    return out;
  }
  function parseReceipt(lines, nums, today) {
    const STRONG = /(합\s*계|총\s*액|총\s*금\s*액|결\s*제\s*금\s*액|받\s*을\s*금\s*액|청\s*구|총\s*구\s*매|총\s*결\s*제|판\s*매\s*금\s*액|승\s*인\s*금\s*액|매\s*출|결제\s*요청|TOTAL)/i;
    const PAY = /(카\s*드|신\s*용|현\s*금|결\s*제|체\s*크|간편|페이)/;
    const SKIP = /(부\s*가|과\s*세|면\s*세|공\s*급|세\s*액|승\s*인\s*번|사\s*업\s*자|전\s*화|TEL|카\s*드\s*번|할\s*부|거\s*스\s*름|잔\s*액|포\s*인\s*트|적\s*립|주\s*소|번\s*호|No\.|영\s*수\s*번|테\s*이\s*블|POS)/i;
    const lineAt = (y0, y1) => { const c = (y0 + y1) / 2; let best = null, bd = Infinity; for (const l of lines) { const lc = (l.y0 + l.y1) / 2, tol = Math.max(10, (l.y1 - l.y0) * 0.6); if (Math.abs(lc - c) <= tol && Math.abs(lc - c) < bd) { best = l; bd = Math.abs(lc - c); } } return best; };
    const cands = new Map();
    const add = (raw, label, h, last) => {
      const formed = /^\d{1,3}(?:,\d{3})+$/.test(raw), v = Number(raw.replace(/[,.]/g, ''));
      if (!(v >= 100 && v <= 10000000) || (!formed && raw.length > 7)) return;
      if (label && SKIP.test(label)) return;
      let score = 0;
      if (label && STRONG.test(label)) score += 4; else if (label && PAY.test(label)) score += 2;
      if (formed) score += 2;
      if (last) score += 1;
      const c = cands.get(v) || { v, score: 0, n: 0, h: 0 };
      c.score = Math.max(c.score, score); c.n++; c.h = Math.max(c.h, h || 0); cands.set(v, c);
    };
    const strip = s => s.replace(/\d{2,4}[-.\/]\d{1,2}[-.\/]\d{1,2}/g, ' ').replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ').replace(/\d{2,4}-\d{3,4}-\d{4}/g, ' ');
    lines.forEach(l => { const ns = strip(l.text).match(/\d{1,3}(?:[,.]\d{3})+|\d+/g) || []; ns.forEach((raw, i) => add(raw, l.text, 0, i === ns.length - 1)); });
    nums.forEach(w => { const raw = w.text.replace(/^[^\d]+|[^\d]+$/g, ''); if (!/^\d{1,3}(?:,\d{3})+$|^\d{3,7}$/.test(raw)) return; const l = lineAt(w.y0, w.y1); add(raw, l ? l.text : '', w.h, true); });
    const formedH = [...cands.values()].filter(c => c.h).map(c => c.h).sort((a, b) => a - b), medH = formedH.length ? formedH[formedH.length >> 1] : 0;
    let amount = null;
    [...cands.values()].map(c => ({ ...c, total: c.score + (c.n - 1) * 1.5 + (medH && c.h >= medH * 1.4 ? 3 : 0) })).sort((a, b) => b.total - a.total || b.v - a.v).slice(0, 1).forEach(c => { amount = c.v; });
    // 날짜: 2026-12-03, 2026.12.3, 26/12/03, 20261203 같은 모양을 찾아요.
    let date = null;
    const t = today || new Date(), max = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1), min = new Date(t.getFullYear() - 2, t.getMonth(), t.getDate());
    const tryDate = (y, m, d) => { y = Number(y); m = Number(m); d = Number(d); if (y < 100) y += 2000; const dt = new Date(y, m - 1, d); if (dt.getMonth() !== m - 1 || dt < min || dt > max) return null; return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
    const texts = [...lines.map(l => l.text), ...nums.map(w => w.text)];
    const pats = [/(20\d{2})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/, /(?:^|\D)(\d{2})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})(?!\d)/, /(20\d{2})\s*(\d{2})\s*[.\-\/]\s*(\d{2})(?!\d)/, /(?:^|\D)(2\d)(\d{2})\s*[.\-\/]\s*(\d{2})(?!\d)/, /(?:^|\D)(20\d{2})(\d{2})(\d{2})(?!\d)/];
    outer: for (const re of pats) for (const s of texts) { const m = s.match(re); if (m && (date = tryDate(m[1], m[2], m[3]))) break outer; }
    // 상호: 위쪽 줄에서 글자가 또렷한 첫 조각
    let store = '';
    const BAD = /(영\s*수\s*증|열\s*수|고\s*객|카\s*드|판\s*매|매\s*출|전\s*표|사\s*업\s*자|대\s*표|TEL|전\s*화|주\s*소|일\s*시|번\s*호|특별시|광역시|[시군구]\s|[로길]\s*\d|\d{2,4}-\d{2,4}|\d{4}[.\-\/]\d)/i;
    outer2: for (const l of lines.slice(0, 8)) for (const seg of l.segs || [{ text: l.text, conf: 100 }]) {
      if (seg.conf < 65) continue;
      const s = seg.text.replace(/^[^가-힣A-Za-z0-9(]+|[^가-힣A-Za-z0-9)]+$/g, '').trim();
      const han = (s.match(/[가-힣]/g) || []).length, lat = (s.match(/[A-Za-z]/g) || []).length, good = (s.match(/[가-힣A-Za-z0-9 ]/g) || []).length;
      if (BAD.test(s) || (han < 2 && lat < 3) || good / Math.max(1, s.length) < 0.85) continue;
      store = s.slice(0, 40); break outer2;
    }
    return { amount, date, store, text: lines.map(l => l.text).join('\n') };
  }
  const CAT_RULES = [
    ['카페', /(스타벅스|STARBUCKS|커피|COFFEE|카페|CAFE|이디야|투썸|메가\s*MGC|메가커피|컴포즈|빽다방|폴바셋|블루보틀|할리스|파스쿠찌|공차|베이커리|파리바게뜨|뚜레쥬르|던킨|배스킨)/i],
    ['편의점', /(GS\s*25|\b[G6][S5]\s?25\b|CU|씨유|세븐일레븐|7-?ELEVEN|이마트\s*24|미니스톱|편의점)/i],
    ['택시', /(택시|TAXI|카카오\s*T|우티|UT)/i],
    ['교통', /(주유|오일|주차|고속도로|하이패스|코레일|KORAIL|SRT|철도|티머니|버스|지하철|교통)/i],
    ['쿠팡', /(쿠팡|COUPANG)/i],
    ['문화', /(CGV|메가박스|롯데시네마|영화|시네마|교보|영풍|서점|도서|문고|공연|티켓|전시|노래|PC방)/i],
    ['통신', /(SKT|SK텔레콤|KT\b|LG\s*U|유플러스|통신|알뜰폰)/i],
    ['생활용품', /(다이소|이마트|홈플러스|롯데마트|마트|생활|약국|올리브영|리브영|드럭|철물)/i],
    ['쇼핑', /(백화점|아울렛|무신사|유니클로|UNIQLO|ZARA|자라|H&M|탑텐|스파오|에이블리|지그재그|29CM|쇼핑)/i],
    ['식사', /(식당|김밥|국밥|국수|칼국수|냉면|치킨|피자|버거|맥도날드|롯데리아|버거킹|맘스터치|분식|한식|중식|일식|양식|고기|갈비|삼겹|족발|보쌈|떡볶이|샐러드|서브웨이|도시락|반점|횟집|돈까스|돈가스|스시|초밥|오마카세|사시미|이자카야|라멘|우동|쌀국수|교자|만두|BBQ|bhc|교촌|본죽|식사|짜장|짬뽕|감자탕|순대|곱창|찌개|정식|뷔페)/i],
  ];
  function suggestCategory(store, text, categories, entries) {
    const s = (store || '').replace(/\s+/g, '');
    if (s) { const prev = [...entries].reverse().find(e => e.kind === 'expense' && e.category && categories.includes(e.category) && e.memo && e.memo.replace(/\s+/g, '') === s); if (prev) return { name: prev.category, why: 'past' }; }
    for (const src of [store, text]) for (const [name, re] of CAT_RULES) if (categories.includes(name) && src && (re.test(src) || re.test(src.replace(/\s+/g, '')))) return { name, why: 'rule' };
    return null;
  }
  const receiptDateOk = ymd => { const t = new Date(), d = new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10))); return d.getMonth() === Number(ymd.slice(5, 7)) - 1 && d <= new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1) && d >= new Date(t.getFullYear() - 2, t.getMonth(), t.getDate()); };
  const receiptBtn = document.getElementById('receiptBtn'), receiptInput = document.getElementById('receiptInput'), receiptStatus = document.getElementById('receiptStatus');
  let receiptBusy = false;
  function setReceiptStatus(text, tone) { receiptStatus.textContent = text || ''; receiptStatus.dataset.tone = tone || ''; receiptStatus.hidden = !text; }
  async function receiptCanvas(file, maxSide, minSide) {
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { src = await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = URL.createObjectURL(file); }); }
    const big = Math.max(src.width, src.height), scale = big > maxSide ? maxSide / big : minSide && big < minSide ? minSide / big : 1;
    const canvas = document.createElement('canvas'); canvas.width = Math.round(src.width * scale); canvas.height = Math.round(src.height * scale);
    canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height); return canvas;
  }
  // 도메인 사이트: 휴대폰 안에서 글자를 읽어요(Tesseract). 한국어로 한 번, 숫자만 따로 한 번 더 읽어서 큰 글씨 합계도 놓치지 않게 해요.
  const ocrBase = new URL('ocr/', location.href).href;
  let ocrWorkersP = null, ocrProgress = null, ocrStage = 0;
  const loadScript = src => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('script')); document.head.appendChild(s); });
  function getOcrWorkers() {
    if (!ocrWorkersP) ocrWorkersP = (async () => {
      if (!window.Tesseract) await loadScript(ocrBase + 'tesseract.min.js');
      const opts = { workerPath: ocrBase + 'worker.min.js', corePath: ocrBase, langPath: ocrBase.replace(/\/$/, ''), gzip: true, workerBlobURL: false,
        logger: m => { if (!ocrProgress) return; if (m.status === 'recognizing text') ocrProgress(Math.round(ocrStage === 0 ? m.progress * 70 : 70 + m.progress * 30)); else ocrProgress(null, '처음 한 번은 인식 파일을 받느라 조금 걸려요'); } };
      const [kor, eng] = await Promise.all([window.Tesseract.createWorker('kor', 1, opts), window.Tesseract.createWorker('eng', 1, opts)]);
      await kor.setParameters({ tessedit_pageseg_mode: '4' });
      await eng.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '0123456789,.-:/' });
      return { kor, eng };
    })().catch(error => { ocrWorkersP = null; throw error; });
    return ocrWorkersP;
  }
  // 그림자·조명이 고르지 않은 사진도 읽히게, 주변 밝기와 비교해 글자만 검게 남겨요.
  function binarizeReceipt(canvas) {
    const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d'), img = ctx.getImageData(0, 0, w, h), px = img.data;
    const gray = new Float32Array(w * h), sum = new Float64Array((w + 1) * (h + 1));
    for (let i = 0, j = 0; i < px.length; i += 4, j++) gray[j] = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
    for (let y = 1; y <= h; y++) { let row = 0; for (let x = 1; x <= w; x++) { row += gray[(y - 1) * w + x - 1]; sum[y * (w + 1) + x] = sum[(y - 1) * (w + 1) + x] + row; } }
    const r = Math.max(8, Math.round(w / 50));
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), n = (x1 - x0) * (y1 - y0);
        const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / n;
        const v = gray[y * w + x] < mean - 15 ? 0 : 255, k = (y * w + x) * 4; px[k] = px[k + 1] = px[k + 2] = v; px[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0); return canvas;
  }
  async function readReceipt(file, onProgress) {
    ocrProgress = onProgress;
    try {
      const canvas = binarizeReceipt(await receiptCanvas(file, 2400, 1600)), { kor, eng } = await getOcrWorkers();
      ocrStage = 0; const a = await kor.recognize(canvas, {}, { text: true, blocks: true });
      ocrStage = 1; const b = await eng.recognize(canvas, {}, { blocks: true });
      return parseReceipt(receiptLines(a.data), receiptNumbers(b.data));
    } finally { ocrProgress = null; }
  }
  receiptBtn.hidden = false;
  receiptBtn.addEventListener('click', () => { if (!receiptBusy) receiptInput.click(); });
  receiptInput.addEventListener('change', async () => {
    const file = receiptInput.files && receiptInput.files[0]; receiptInput.value = ''; if (!file || receiptBusy) return;
    receiptBusy = true; receiptBtn.disabled = true; setReceiptStatus('영수증 읽는 중…');
    try {
      const r = await readReceipt(file, (pct, note) => setReceiptStatus(pct == null ? `영수증 읽는 중… ${note || ''}`.trim() : `영수증 읽는 중… ${pct}%`));
      if (!dialog.open) return;
      const amountEl = document.getElementById('entryAmount'), memoEl = document.getElementById('entryMemo'), catSelect = document.getElementById('entryCategory'), filled = [];
      document.getElementById('entryKind').value = 'expense'; renderCategoryOptions(''); syncRepeatField();
      if (r.amount) { amountEl.value = Number(r.amount).toLocaleString('ko-KR'); filled.push(amountEl); }
      let moved = '';
      if (r.date && receiptDateOk(r.date)) { { if (r.date !== editingDate) { editingDate = r.date; moved = `${Number(r.date.slice(5, 7))}월 ${Number(r.date.slice(8, 10))}일`; document.getElementById('dialogDate').textContent = moved; } document.getElementById('entryDate').value = r.date; filled.push(document.getElementById('entryDate')); } }
      if (r.store && !memoEl.value.trim()) { memoEl.value = r.store; filled.push(memoEl); }
      let sug = suggestCategory(r.store, '', categories, data.entries);
      if (!sug && r.category) sug = { name: r.category, why: 'ai' };
      if (!sug) sug = suggestCategory(r.store, r.text, categories, []);
      if (sug && sug.why !== 'past' && isLoanCat(sug.name)) sug = null;
      if (sug) { catSelect.value = sug.name; filled.push(catSelect); }
      filled.forEach(el => { const label = el.closest('label'); label.classList.add('filled'); setTimeout(() => label.classList.remove('filled'), 2400); });
      if (!r.amount && !r.date) setReceiptStatus('영수증 글자를 잘 읽지 못했어요. 밝은 곳에서 영수증이 화면에 꽉 차게 다시 찍어 주세요.', 'warn');
      else setReceiptStatus([r.amount ? `금액 ${money(r.amount)}` : '금액은 직접 입력해 주세요', moved ? `날짜를 ${moved}로 바꿨어요` : r.date ? '' : '날짜는 못 읽었어요', sug ? `분류는 ‘${sug.name}’ 추천${sug.why === 'past' ? '(예전 기록 기준)' : ''}` : '분류는 직접 골라 주세요'].filter(Boolean).join(' · ') + '. 틀린 곳은 아래 칸에서 바로 고친 뒤 저장해 주세요.');
    } catch (error) {
      setReceiptStatus(error && (error.code === 'not_granted') ? '지금은 영수증 읽기를 쓸 수 없어요.' : error && error.code === 'rate_limited' ? '잠시 후 다시 시도해 주세요.' : '영수증을 읽지 못했어요. 다시 시도해 주세요.', 'warn');
    } finally { receiptBusy = false; receiptBtn.disabled = false; }
  });
  // 날짜 직접 고치기: 날짜 칸을 바꾸면 위쪽 날짜 표시도 같이 바뀌어요.
  document.getElementById('entryDate').addEventListener('change', event => { const v = event.target.value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return; editingDate = v; document.getElementById('dialogDate').textContent = `${Number(v.slice(5, 7))}월 ${Number(v.slice(8, 10))}일`; syncRepeatDay(); });
  document.getElementById('entryRepeat').addEventListener('change', syncRepeatDay);
  document.querySelectorAll('#repeatDay [data-rday]').forEach(b => b.addEventListener('click', () => setRepeatDay(b.dataset.rday)));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!dialog.open) return; // 빠르게 두 번 보내도 한 번만 저장해요(첫 번째에서 창이 닫혀요)
    const dateEl = document.getElementById('entryDate'); if (!/^\d{4}-\d{2}-\d{2}$/.test(dateEl.value)) { dateEl.setCustomValidity('날짜를 골라 주세요.'); dateEl.reportValidity(); dateEl.setCustomValidity(''); return; } editingDate = dateEl.value;
    const amount = Number(document.getElementById('entryAmount').value.replace(/\D/g, '') || NaN);
    if (!Number.isSafeInteger(amount) || amount <= 0) { document.getElementById('entryAmount').setCustomValidity('1원 이상의 정수를 입력해 주세요.'); form.reportValidity(); document.getElementById('entryAmount').setCustomValidity(''); return; }
    const kind = document.getElementById('entryKind').value, catSelect = document.getElementById('entryCategory');
    if (kind === 'expense' && !catSelect.value) { catSelect.setCustomValidity('지출 분류를 골라 주세요.'); catSelect.reportValidity(); catSelect.setCustomValidity(''); catSelect.focus(); return; }
    const newId = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const item = { id: editingId || newId(), at: editingItem && editingItem.at && !editingItem.virtual ? editingItem.at : Date.now(), date: editingDate, kind, category: kind === 'saving' ? '' : document.getElementById('entryCategory').value || '', amount, memo: document.getElementById('entryMemo').value.trim() };
    if (kind === 'saving' && data.savingAccts.length) item.acct = document.getElementById('entryAcct').value || data.savingAccts[0].id;
    if (kind === 'expense' && document.getElementById('entryNoSum').checked) item.noSum = true;
    if (kind === 'expense' && isLoanCat(item.category) && data.loans.length) item.loan = document.getElementById('entryLoan').value || data.loans[0].id;
    if (kind === 'expense' && item.category === '대출상환') {
      const intEl = document.getElementById('entryInterest'), interest = Number(intEl.value.replace(/\D/g, '') || 0);
      if (!Number.isSafeInteger(interest) || interest > amount) { intEl.setCustomValidity('이자는 총 납부액보다 클 수 없어요.'); intEl.reportValidity(); intEl.setCustomValidity(''); return; }
      if (interest) item.interest = interest;
    }
    const plan = $d('planField').hidden ? 1 : Number($d('entryPlan').value) || 1;
    if (!editingItem && kind === 'expense' && plan > 1) {
      if (amount < plan) { document.getElementById('entryAmount').setCustomValidity('총 결제 금액을 적어 주세요.'); form.reportValidity(); document.getElementById('entryAmount').setCustomValidity(''); return; }
      const ym = ymOf(editingDate), id = newId();
      data.recurring.push({ id, kind: 'expense', category: item.category, amount: Math.floor(amount / plan), memo: item.memo.replace(/\s*\(\d+개월 할부\)$/, '') || item.category || '할부', day: Number(editingDate.slice(8, 10)), start: ym, end: addMonths(ym, plan - 1), skips: [], inst: { total: amount, months: plan, paid: 0 } });
      save(); dialog.close(); render();
      toast(`${plan}개월 할부로 등록했어요`, '내 할부 보기', () => openInst(null));
      return;
    }
    const rule = ruleOf(editingItem);
    if (rule) {
      const ym = editingItem.recYm;
      if (recScopeVal === 'one') {
        // 이번 달만: 그달 내역을 따로 만들어 규칙 대신 써요.
        const one = { ...item, id: editingItem.virtual ? newId() : editingItem.id, rec: rule.id, recYm: ym };
        if (editingItem.virtual) data.entries.push(one); else data.entries = data.entries.map(row => row.id === one.id ? one : row);
      } else {
        // 이번 달부터 계속: 지난달까지는 예전 규칙, 이번 달부터 새 규칙
        const next = { id: newId(), kind, category: item.category, ...(item.loan ? { loan: item.loan } : {}), ...(item.interest ? { interest: item.interest } : {}), ...(item.noSum ? { noSum: true } : {}), amount, memo: item.memo, day: Number(rule.day) >= 31 && Number(editingDate.slice(8, 10)) === lastDayOf(ymOf(editingDate)) ? 31 : Number(editingDate.slice(8, 10)), start: ym, end: rule.end || null, skips: (rule.skips || []).filter(x => x > ym) };
        data.entries = data.entries.filter(e => !(e.rec === rule.id && e.recYm >= ym));
        if (rule.start >= ym) data.recurring = data.recurring.map(r => r === rule ? { ...next, id: rule.id, start: rule.start } : r);
        else { rule.end = addMonths(ym, -1); data.recurring.push(next); }
      }
    } else if (kind !== 'saving' && document.getElementById('entryRepeat').checked) {
      // 매달 반복: 이 날짜의 ‘일’에 맞춰 매달 생겨요. 기존 내역이었다면 반복 규칙으로 바꿔요.
      if (editingId) data.entries = data.entries.filter(row => row.id !== editingId);
      data.recurring.push({ id: newId(), kind, category: item.category, ...(item.loan ? { loan: item.loan } : {}), ...(item.interest ? { interest: item.interest } : {}), ...(item.noSum ? { noSum: true } : {}), amount, memo: item.memo, day: repeatDayVal === 'last' ? 31 : Number(editingDate.slice(8, 10)), start: ymOf(editingDate), end: pendingRepeatEnd && pendingRepeatEnd >= ymOf(editingDate) ? pendingRepeatEnd : null, skips: [] });
    } else if (editingId) data.entries = data.entries.map(row => { if (row.id !== editingId) return row; const merged = { ...row, ...item }; if (!item.acct) delete merged.acct; if (!item.loan) delete merged.loan; if (!item.interest) delete merged.interest; if (!item.noSum) delete merged.noSum; return merged; }); else data.entries.push(item);
    save(); dialog.close(); render();
  });
  document.getElementById('deleteEntry').addEventListener('click', () => {
    const rule = ruleOf(editingItem), beforeIds = new Set(data.entries.map(e => e.id)), entriesBefore = data.entries.slice(), ruleSnap = rule ? JSON.parse(JSON.stringify(rule)) : null, label = entryLabel(editingItem);
    if (rule) {
      const ym = editingItem.recYm;
      if (recScopeVal === 'one') { data.entries = data.entries.filter(row => row.id !== editingId); rule.skips = [...new Set([...(rule.skips || []), ym])]; }
      else {
        data.entries = data.entries.filter(e => !(e.rec === rule.id && e.recYm >= ym));
        if (rule.start >= ym) data.recurring = data.recurring.filter(r => r !== rule); else rule.end = addMonths(ym, -1);
      }
    } else data.entries = data.entries.filter(row => row.id !== editingId);
    save(); dialog.close(); render();
    // 실행 취소: 방금 지운 내역(과 반복 규칙)만 되돌려요. 그 사이 다른 기록은 그대로 둬요.
    const nowIds = new Set(data.entries.map(e => e.id)), removed = entriesBefore.filter(e => beforeIds.has(e.id) && !nowIds.has(e.id));
    toast(`‘${label}’ 삭제했어요`, '되돌리기', () => {
      if (!data) return;
      const have = new Set(data.entries.map(e => e.id)); removed.forEach(e => { if (!have.has(e.id)) data.entries.push(e); });
      if (ruleSnap) { const i = data.recurring.findIndex(r => r.id === ruleSnap.id); if (i >= 0) data.recurring[i] = ruleSnap; else data.recurring.push(ruleSnap); }
      save(); render(); toast('되돌렸어요');
    });
  });
  document.getElementById('categoryForm').addEventListener('submit', event => {
    event.preventDefault();
    const input = document.getElementById('newCategory'), error = document.getElementById('categoryError');
    const name = input.value.trim();
    if (!name || name.length > 20) { error.textContent = '20자 이내의 항목명을 입력해 주세요.'; error.hidden = false; return; }
    if (categories.some(existing => existing.toLocaleLowerCase('ko-KR') === name.toLocaleLowerCase('ko-KR'))) {
      error.textContent = '이미 있는 지출 항목입니다.'; error.hidden = false; return;
    }
    categories.push(name); if (data.removedCategories) data.removedCategories = data.removedCategories.filter(n => n !== name); save(); renderCategoryOptions(); render();
    input.value = ''; error.hidden = true; input.focus();
  });
  document.getElementById('annualList').addEventListener('input', event => {
    const field = event.target.closest('[data-card-month]'); if (!field) return;
    const amount = Number(field.value);
    if (field.value && (!Number.isSafeInteger(amount) || amount < 0)) { field.setCustomValidity('0원 이상의 정수를 입력해 주세요.'); field.reportValidity(); field.setCustomValidity(''); return; }
    if (field.value === '') delete data.cardAmounts[field.dataset.cardMonth]; else data.cardAmounts[field.dataset.cardMonth] = amount;
    save();
    document.getElementById('yearTotal').textContent = money(Array.from({length: 12}, (_, i) => Number(data.cardAmounts[`${year}-${pad(i + 1)}`] || 0)).reduce((a,b) => a + b, 0));
  });
  document.getElementById('loanExclude').addEventListener('change', event => { if (!data) return; data.loan.exclude = event.target.checked; save(); render(); });
  document.getElementById('savingExclude').addEventListener('change', event => { if (!data) return; data.savings.exclude = event.target.checked; save(); render(); });
  document.getElementById('previous').addEventListener('click', () => { month--; if (month < 0) { month = 11; year--; } render(); });
  document.getElementById('next').addEventListener('click', () => { month++; if (month > 11) { month = 0; year++; } render(); });
  // 머리줄 고정: 넓은 화면은 머리줄 전체, 좁은 화면은 로고 줄은 올라가고 탭 줄만 위에 붙어요.
  const topbarEl = document.querySelector('.topbar'), topTabs = topbarEl.querySelector('.tabs');
  let topStick = 0;
  const stuckTopbarH = () => topbarEl.offsetHeight + topStick;
  function sizeTopbar() {
    topStick = -Math.max(0, Math.round(topTabs.getBoundingClientRect().top - topbarEl.getBoundingClientRect().top));
    if (topTabs.offsetHeight >= topbarEl.offsetHeight - 2) topStick = 0;
    document.documentElement.style.setProperty('--tb-stick', topStick + 'px');
    document.documentElement.style.setProperty('--tb-h', stuckTopbarH() + 'px');
  }
  new ResizeObserver(sizeTopbar).observe(topbarEl); sizeTopbar();
  addEventListener('scroll', () => topbarEl.classList.toggle('stuck', scrollY > -topStick + 4), { passive: true });
  const tabs = [...document.querySelectorAll('.tab')];
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => { const again = tab.getAttribute('aria-selected') === 'true'; tabs.forEach(t => { const active = t === tab; t.setAttribute('aria-selected', String(active)); document.getElementById(t.getAttribute('aria-controls')).hidden = !active; }); if (!tab.dataset.noScroll) requestAnimationFrame(() => { const panel = document.getElementById(tab.getAttribute('aria-controls')), target = again && tab.id === 'tab-calendar' ? document.querySelector('.calendar-card') : !periodBar.hidden ? periodBar : panel; const y = target.getBoundingClientRect().top + scrollY - 12 - stuckTopbarH(); if (Math.abs(scrollY - y) > 40) scrollTo({ top: y, behavior: 'smooth' }); }); periodBar.hidden = tab.id === 'tab-plan' || tab.id === 'tab-settings'; });
    tab.addEventListener('keydown', event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; next.focus(); next.click(); } });
  });

  const gate = document.getElementById('gate'), shell = document.querySelector('.shell'), gateForm = document.getElementById('gateForm');
  // 로그인 화면 첫 등장: 열쇠 든 뮤숭이가 화면 가운데 크게 떠올랐다가, 카드 위 제자리로 작아지며 로그인을 안내해요.
  // 누르면 바로 건너뛰고, ‘동작 줄이기’ 설정이면 애니메이션 없이 보여 줘요.
  function gateIntro() {
    const img = document.getElementById('gateMascot');
    if (!img || gate.hidden || !img.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gate.classList.add('intro');
    const r = img.getBoundingClientRect(); if (!r.width) { gate.classList.remove('intro'); return; }
    const big = Math.min(innerWidth * 0.62, innerHeight * 0.42, 320) / r.width, dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight / 2 - (r.top + r.height / 2), at = s => `translate(${dx}px, ${dy}px) scale(${s})`;
    const anim = img.animate([
      { transform: at(big * 0.55), opacity: 0, offset: 0 },
      { transform: at(big * 1.06), opacity: 1, offset: 0.22, easing: 'ease-out' },
      { transform: at(big), opacity: 1, offset: 0.32 },
      { transform: at(big), opacity: 1, offset: 0.68, easing: 'cubic-bezier(.5,0,.2,1)' },
      { transform: 'none', opacity: 1, offset: 1 }
    ], { duration: 2100, fill: 'backwards' });
    let done = false;
    const finish = () => { if (done) return; done = true; gate.classList.remove('intro'); gate.removeEventListener('pointerdown', skip); };
    const skip = () => { anim.finish(); finish(); };
    anim.onfinish = finish; anim.oncancel = finish;
    setTimeout(() => { if (!done && anim.currentTime > 1700) finish(); }, 1800); // 작아지는 끝무렵부터 카드를 띄워요
    gate.addEventListener('pointerdown', skip);
  }
  requestAnimationFrame(gateIntro);
  // ── 포인트 색(테마) ─────────────────────────
  // 기본(지금의 파랑) + 빨주노초파남보 파스텔 7가지. CSS의 강조 파랑(채도 높은 파랑 계열)만 골라 바꿔요.
  // 배경·테두리·그림자 → 파스텔 색(원래가 연한 톤이면 더 연하게), 글자색 → 같은 색 계열의 진한 색(읽히도록),
  // 강조 배경 위의 흰 글씨 → 남색 글씨(파스텔 위에서 잘 보이게, 보라는 진해서 흰 글씨 그대로). 남색 글자·배경·빨강/초록 같은 의미 색은 그대로예요.
  // 기본은 연보라(violet). 예전 기본이던 파랑은 ‘블루’로 남겨 둬요(원래 CSS 그대로).
  const THEMES = [{ id: 'violet', name: '기본', p: '#ab89f7', white: true, tint: true }, { id: 'red', name: '빨강', p: '#ffc4dc' }, { id: 'orange', name: '주황', p: '#ffc79b' },
    { id: 'yellow', name: '노랑', p: '#ffe98a' }, { id: 'green', name: '초록', p: '#c8f59a' }, { id: 'sky', name: '파랑', p: '#b4d0ff' }, { id: 'indigo', name: '남색', p: '#91a3ff' }, { id: 'blue', name: '블루', p: '#1975ff', base: true }];
  const DEFAULT_THEME = 'violet';
  const themeStyle = document.querySelector('head style'), THEME_ORIG = themeStyle ? themeStyle.textContent : '';
  const themeMeta = document.querySelector('meta[name="theme-color"]'), THEME_META_ORIG = themeMeta ? themeMeta.getAttribute('content') : '';
  function hexToHsl(h) {
    const r = parseInt(h.slice(1, 3), 16) / 255, g = parseInt(h.slice(3, 5), 16) / 255, b = parseInt(h.slice(5, 7), 16) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); let hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360; return [hh, s, l];
  }
  function hslToHex(h, s, l) {
    s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return '#' + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
  }
  const isAccent = ([h, s, l]) => h >= 200 && h <= 232 && s >= 0.7 && l >= 0.3 && l <= 0.965;
  // 배경용: 원래 밝기 0.55(기본 파랑)를 파스텔 색에 맞추고, 더 연한 톤은 흰색 쪽으로, 더 진한 톤은 살짝 진하게.
  function pastelBg(t, l0) {
    const [h, s, pl] = hexToHsl(t.p);
    const l = l0 >= 0.55 ? pl + (l0 - 0.55) / (0.97 - 0.55) * (0.975 - pl) : pl - (0.55 - l0) * 0.7;
    return hslToHex(h, s, l);
  }
  const pastelInk = t => { const [h, s] = hexToHsl(t.p); return hslToHex(h, Math.min(0.62, s), 0.36); };
  const TEXT_PROPS = /^(color|fill|stroke|caret-color|text-decoration-color|-webkit-text-fill-color|accent-color)$/;
  function themedCss(t) {
    const ink = pastelInk(t), cache = new Map();
    const swap = (val, text) => val.replace(/#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?(?![0-9a-fA-F])/g, (m, hex, alpha) => {
      const k = hex.toLowerCase(), hsl = hexToHsl('#' + k);
      if (!isAccent(hsl)) {
        // 연보라 기본: 바탕의 아주 연한 하늘빛(#f4f8ff 등)도 같은 보라 빛으로
        if (t.tint && hsl[0] >= 200 && hsl[0] <= 235 && hsl[1] >= 0.5 && hsl[2] > 0.9) return hslToHex(hexToHsl(t.p)[0], hsl[1], hsl[2]) + (alpha || '');
        return m;
      }
      const key = (text ? 't' : 'b') + k; if (!cache.has(key)) cache.set(key, text ? (hsl[2] > 0.8 ? pastelBg(t, hsl[2]) : ink) : pastelBg(t, hsl[2]));
      return cache.get(key) + (alpha || '');
    });
    return THEME_ORIG.replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel, body) => {
      let accentBg = false;
      const decls = body.replace(/(^|;)(\s*)([a-zA-Z-]+)(\s*:)([^;]*)/g, (m, sep, sp, prop, colon, val) => {
        const text = TEXT_PROPS.test(prop.trim().toLowerCase()), nv = swap(val, text);
        if (!text && nv !== val && /^background/i.test(prop.trim())) accentBg = true;
        return sep + sp + prop + colon + nv;
      });
      const out = accentBg && !t.white ? decls.replace(/(^|;)(\s*color\s*:\s*)(#fff(?:fff)?|white)\b/gi, '$1$2#142c52') : decls;
      return sel + '{' + out + '}';
    });
  }
  function applyTheme(id) {
    const t = THEMES.find(x => x.id === id) || THEMES.find(x => x.id === DEFAULT_THEME);
    document.documentElement.dataset.theme = t.id;
    if (!themeStyle) return;
    if (t.base) { if (themeStyle.textContent !== THEME_ORIG) themeStyle.textContent = THEME_ORIG; if (themeMeta) themeMeta.setAttribute('content', THEME_META_ORIG); return; }
    themeStyle.textContent = themedCss(t);
    if (themeMeta) themeMeta.setAttribute('content', t.p);
  }
  applyTheme(DEFAULT_THEME); // 로그인 전 화면도 기본(연보라)으로
  function renderThemeSw() {
    const box = $d('themeSw'); if (!box) return;
    const cur = (data && data.settings && data.settings.theme) || DEFAULT_THEME;
    if (!box.childElementCount) box.innerHTML = THEMES.map(t => `<button type="button" role="radio" data-theme="${t.id}" aria-checked="false"><i style="background:${t.p}" aria-hidden="true"></i>${t.name}</button>`).join('');
    box.querySelectorAll('[data-theme]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.theme === cur)));
  }
  $d('themeSw').addEventListener('click', e => {
    const b = e.target.closest('[data-theme]'); if (!b || !data) return;
    if (b.dataset.theme === DEFAULT_THEME) delete data.settings.theme; else data.settings.theme = b.dataset.theme;
    applyTheme(b.dataset.theme); save(); renderThemeSw();
  });
  // ── 알림: 내 알림(잔액·다가오는 지출·월 목표) + ₩once 소식 ─────────────
  // 읽음 표시는 이 기기에만 남겨요(알림 id만 저장, 금액·내역은 저장하지 않음).
  const NEWS = [
    { id: 'n-20261213-level', date: '2026-12-13', icon: '🐷', title: '나는 지금 레벨 몇 단계?', body: '화면 왼쪽 아래 뮤숭이를 눌러 보세요. 기록·목표 지킴·저축으로 점수를 모아 레벨 1~10단계까지 올라가요.' },
    { id: 'n-20261213-manual', date: '2026-12-13', icon: '✍️', title: '지난 지출 직접 입력 · 월급날 리포트', body: '월별 사용금액 탭에서 지난 달 총 지출을 직접 적을 수 있어요. 월급날엔 지난달이 그 전달보다 얼마나 덜(더) 썼는지 알려 드려요.', tab: 'tab-annual', box: 'manualYm' },
    { id: 'n-20261213-inst', date: '2026-12-13', icon: '💳', title: '카드 할부를 적어 둬요', body: '‘내 할부’에 할부를 등록하면 매달 결제일에 회차(예: 3/12)와 함께 달력에 들어가요. 이미 진행 중인 할부도 낸 회차부터 이어서 적을 수 있어요.', tab: 'tab-inst', box: 'instAccts' },
    { id: 'n-20261211-tour', date: '2026-12-11', icon: '💙', title: '뮤숭이와 둘러보기', body: '뮤숭이가 화면을 하나씩 짚으며 ₩once를 소개해 드려요. 설정 → 사용설명서에서 다시 볼 수 있어요.', tab: 'tab-settings', box: 'setGuide' },
    { id: 'n-20261208-theme', date: '2026-12-08', icon: '🎨', title: '포인트 색을 골라요', body: '설정 → 화면에서 기본 파랑이나 빨주노초파남보 파스텔 중 마음에 드는 색으로 앱을 꾸밀 수 있어요.', tab: 'tab-settings', box: 'themeSw' },
    { id: 'n-20261208-steps', date: '2026-12-08', icon: '🔔', title: '목표 알림 · 달성 축하포', body: '지출 목표 30·50·80%를 넘으면 경고, 목표 금액을 30·50·80% 모으면 축하 알림을 드려요. 100% 모으면 축하포가 터져요!', tab: 'tab-plan', box: 'stBox' },
    { id: 'n-20261208-target', date: '2026-12-08', icon: '🏁', title: '목표 금액, 언제 모을까?', body: '자금 계획에서 목표 금액을 정하면 이번 달처럼 남길 때 언제 닿는지 알려 드려요.', tab: 'tab-plan', box: 'stBox' },
    { id: 'n-20261208-forecast', date: '2026-12-08', icon: '🔮', title: '다음 달엔 얼마 남을까?', body: '이대로 쓰면, 또는 10·20·30% 아끼면 다음 달 1일에 얼마가 남는지 비교해요.', tab: 'tab-plan', box: 'fcBox' },
    { id: 'n-20261208-basis', date: '2026-12-08', icon: '🎯', title: '오늘 쓸 수 있는 돈, 기준을 골라요', body: '자금 계획 → 계산 기준에서 잔액 기준과 목표 기준 중 고를 수 있어요.', tab: 'tab-plan', box: 'todayBasisSel' },
    { id: 'n-20261207-buy', date: '2026-12-07', icon: '🛒', title: '이거 사도 될까?', body: '홈 카드에서 바로 열고, 사기 전과 후의 오늘 쓸 수 있는 돈을 비교해요.' },
    { id: 'n-20261207-today', date: '2026-12-07', icon: '💡', title: '오늘 쓸 수 있는 돈', body: '다음 월급날까지 하루에 얼마씩 써도 되는지 홈 맨 위에서 알려 드려요.' },
    { id: 'n-20261206-quick', date: '2026-12-06', icon: '⚡', title: '빠른 기록 · 되돌리기', body: '가운데 ＋ 버튼으로 바로 기록하고, 실수로 지운 내역은 되돌릴 수 있어요.' },
  ];
  const notiKey = () => 'money-flow-noti-' + (currentNameKey || 'x');
  const notiSeen = () => { try { return new Set(JSON.parse(store.get(notiKey()) || '[]')); } catch { return new Set(); } };
  function myAlerts() {
    if (!data) return [];
    const out = [], t = todayKey(), amt = v => `<strong class="amt-in">${escapeHtml(money(v))}</strong>`;
    const al = hasBasis() ? planAlerts() : null;
    if (al && (al.neg || al.low)) { const a = alertText(al); out.push({ id: `a-bal-${t}-${al.neg ? 'neg' : 'low'}`, tone: al.neg ? 'bad' : 'warn', icon: al.neg ? '⚠️' : '🟡', title: a.title, html: a.html, tab: 'tab-plan', box: 'planAlert' }); }
    itemsBetween(t, addDays(t, 3)).filter(it => it.kind === 'expense' && !it.sim && (it.date > t || it.rec)).sort((a, b) => a.date < b.date ? -1 : 1).slice(0, 5).forEach(it => {
      const d = daysBetween(t, it.date);
      out.push({ id: `a-due-${it.id}-${it.date}`, icon: '📅', title: `${d === 0 ? '오늘' : d === 1 ? '내일' : `${d}일 뒤 (${dayLabel(it.date)})`} ${entryLabel(it)} 예정`, html: `${amt(it.amount)}이 나갈 예정이에요.` });
    });
    const step = pct => [100, 80, 50, 30].find(x => pct >= x);
    const n = budgetNow(), bs = n && step(n.pct);
    if (bs) out.push({ id: `a-bud-${n.cyc}-${bs}`, tone: bs >= 80 ? 'bad' : 'warn', icon: { 30: '🙂', 50: '😮', 80: '😰', 100: '🚨' }[bs], title: bs >= 100 ? '이번 달 지출 목표를 넘었어요' : `이번 달 지출 목표의 ${bs}%를 넘었어요`, html: n.left >= 0 ? `목표 ${amt(n.goal)} 중 ${amt(n.spent)} 사용 · 남은 금액 ${amt(n.left)} · 남은 ${n.daysLeft}일` : `목표보다 ${amt(-n.left)} 더 썼어요`, tab: 'tab-plan', box: 'budgetBox' });
    const pr = paydayReport();
    if (pr) { const mo = ym => `${Number(ym.slice(5))}월`, less = pr.diff < 0; out.push({ id: `a-pay-${pr.last}`, tone: pr.diff > 0 ? 'warn' : 'good', icon: pr.diff > 0 ? '💸' : pr.diff < 0 ? '👏' : '🙂', title: pr.diff ? `${mo(pr.last)}엔 ${mo(pr.prev)}보다 ${money(Math.abs(pr.diff))} ${less ? '덜' : '더'} 썼어요` : `${mo(pr.last)}엔 ${mo(pr.prev)}과 똑같이 썼어요`, html: `월급날 리포트 · ${mo(pr.last)} ${amt(pr.a)} / ${mo(pr.prev)} ${amt(pr.b)}${pr.diff > 0 ? ' · 이번 달은 조금 아껴 볼까요?' : pr.diff < 0 ? ' · 잘하고 있어요!' : ''}`, tab: 'tab-annual', box: 'annualList' }); }
    saveTargetsNow().forEach(st => { const ss = step(st.progress); if (ss) out.push({ id: st.id === 'st1' ? `a-st-${st.goal}-${ss}` : `a-st-${st.id}-${st.goal}-${ss}`, tone: 'good', icon: { 30: '🌱', 50: '🙌', 80: '🔥', 100: '🎉' }[ss], title: { 30: '목표 금액의 30%를 모았어요!', 50: '벌써 절반을 모았어요!', 80: '80% 달성! 거의 다 왔어요', 100: '목표 금액을 다 모았어요! 축하해요' }[ss], html: `${st.name ? escapeHtml(st.name) + ' · ' : ''}${amt(st.saved)} / ${amt(st.goal)}`, tab: 'tab-plan', box: 'stBox' }); });
    return out;
  }
  function notiItems() { return { mine: safe('noti-mine', myAlerts) || [], news: NEWS }; }
  function renderNotiDot() {
    const dot = $d('notiDot'); if (!dot || !data) return;
    const seen = notiSeen(), { mine, news } = notiItems(), c = [...mine, ...news].filter(x => !seen.has(x.id)).length;
    dot.hidden = !c; dot.textContent = c > 9 ? '9+' : String(c); $d('notiBtn').setAttribute('aria-label', c ? `알림 ${c}개 새로 있음` : '알림');
  }
  function openNoti() {
    if (!data) return;
    const seen = notiSeen(), { mine, news } = notiItems();
    const item = x => `<div class="noti-item ${x.tone || ''}"><i aria-hidden="true">${x.icon}</i><div><b class="noti-t">${escapeHtml(x.title)}${seen.has(x.id) ? '' : '<span class="new">NEW</span>'}</b><p>${x.html || escapeHtml(x.body || '')}</p>${x.date ? `<small>${escapeHtml(dayLabel(x.date))}</small>` : ''}${x.tab ? `<button type="button" class="noti-go" data-tab="${x.tab}" data-box="${x.box || ''}">보러 가기</button>` : ''}</div></div>`;
    $d('notiBody').innerHTML = `<p class="noti-sec">내 알림</p>${mine.length ? `<div class="noti-list">${mine.map(item).join('')}</div>` : '<p class="noti-empty">지금은 챙길 알림이 없어요 👍</p>'}<p class="noti-sec">₩once 소식</p><div class="noti-list">${news.map(item).join('')}</div>`;
    const ids = [...mine, ...news].map(x => x.id); store.set(notiKey(), JSON.stringify([...new Set([...ids, ...seen])].slice(0, 80)));
    $d('notiSheet').showModal(); renderNotiDot();
  }
  $d('notiBtn').addEventListener('click', openNoti);
  // PC에서는 오른쪽 아래에 떠 있는 버튼(맨 위 막대는 잘라 그리는 영역이라 밖으로 옮겨요), 모바일은 이름 칸 왼쪽.
  { const mq = matchMedia('(min-width:701px)'), btn = $d('notiBtn'), home = btn.parentNode, anchorEl = $d('userName');
    const place = () => { if (mq.matches) { if (btn.parentNode !== document.body) document.body.appendChild(btn); } else if (btn.parentNode !== home) home.insertBefore(btn, anchorEl); };
    place(); mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place); }
  $d('notiClose').addEventListener('click', () => $d('notiSheet').close());
  $d('notiSheet').addEventListener('click', e => {
    if (e.target === $d('notiSheet')) { $d('notiSheet').close(); return; }
    const b = e.target.closest('.noti-go'); if (!b) return;
    $d('notiSheet').close(); const box = b.dataset.box && document.getElementById(b.dataset.box);
    openTab(b.dataset.tab, box || undefined);
  });
  // ── 뮤숭이 레벨: 기록 습관·목표 지킴·저축을 점수로 합쳐 1~10단계 (저장하지 않고 기록에서 매번 계산해요) ──
  const LV_MIN = [0, 50, 120, 220, 350, 520, 750, 1050, 1450, 2000];
  const LV_NAME = ['새싹 기록러', '동전 줍는 뮤숭이', '차곡차곡 저금러', '알뜰 살림꾼', '가계부 습관왕', '절약 마스터', '저축 고수', '재테크 꿈나무', '자산 관리 달인', '들숨에 재력 뮤숭이'];
  const lvImg = (lv, btn) => { const k = Math.ceil(lv / 2); return btn && k === 4 ? 'lv4-btn.webp' : `lv${k}.webp`; };
  function levelInfo() {
    const t = todayKey(), days = new Set(data.entries.filter(e => e.date <= t).map(e => e.date));
    let streak = 0; for (let d = days.has(t) ? t : addDays(t, -1); days.has(d) && streak < 3660; d = addDays(d, -1)) streak++;
    const sA = startOf('annual'), cur = curYmOf(sA), goal = data.budget && Number(data.budget.amount) > 0 ? Number(data.budget.amount) : 0;
    let first = ix().first; Object.keys(data.manualSpend || {}).forEach(ym => { if (!first || ym < first) first = ym; });
    let kept = 0, saved = 0, saved20 = 0;
    if (first) for (let ym = first < addMonths(cur, -36) ? addMonths(cur, -36) : first; ym < cur; ym = addMonths(ym, 1)) {
      const r = rangeOf(ym, sA), spend = monthSpend(ym), income = itemsBetween(r.from, r.to).filter(it => it.kind === 'income').reduce((a, it) => a + Number(it.amount), 0);
      if (!spend && !income) continue;
      if (goal && spend > 0 && spend <= goal) kept++;
      if (income > 0 && income > spend) { saved++; if ((income - spend) / income >= 0.2) saved20++; }
    }
    const parts = [['✏️ 기록한 날', `${days.size}일`, days.size * 10], ['🔥 연속 기록', `${streak}일`, streak * 5], ['🎯 지출 목표 지킨 달', `${kept}번`, kept * 50], ['💰 수입보다 덜 쓴 달', `${saved}번`, saved * 40], ['🌟 수입의 20% 이상 남긴 달', `${saved20}번`, saved20 * 30]];
    const score = parts.reduce((a, p) => a + p[2], 0), lv = LV_MIN.filter(m => score >= m).length;
    return { score, lv, parts, streak, recToday: days.has(t), goal, next: LV_MIN[lv] ?? null, base: LV_MIN[lv - 1] };
  }
  function renderLvBtn() {
    const b = $d('lvBtn'); if (!b || !data) return;
    const L = levelInfo(), src = lvImg(L.lv, true);
    if ($d('lvBtnImg').getAttribute('src') !== src) $d('lvBtnImg').setAttribute('src', src);
    $d('lvBadge').textContent = `Lv.${L.lv}`; b.setAttribute('aria-label', `나는 지금 레벨 ${L.lv}단계 · ${LV_NAME[L.lv - 1]} · 눌러서 자세히 보기`);
  }
  // 레벨이 오르면 축하포를 한 번 터뜨려요. 본 레벨(data.lvSeen)은 동기화돼서 다른 기기에서 또 터지지 않아요.
  // 처음(lvSeen 없음)에는 조용히 지금 레벨만 적어 둬요. 레벨이 내려가도 최고 레벨을 기억해서 같은 레벨로 또 축하하지 않아요.
  let lvTimer = null;
  function checkLevelUp(tries = 0) {
    clearTimeout(lvTimer); if (!data) return;
    const L = levelInfo(), seen = Number(data.lvSeen) || 0;
    if (!seen) { data.lvSeen = L.lv; save(); return; }
    if (L.lv <= seen) return;
    const busy = shell.hidden || !$d('guide').hidden || !$d('welcome').hidden || !$d('budgetPop').hidden || document.querySelector('dialog[open]') || document.querySelector('.tour-dim');
    if (busy) { if (tries < 240) lvTimer = setTimeout(() => checkLevelUp(tries + 1), 500); return; }
    data.lvSeen = L.lv; save();
    showConfetti(`🎉 레벨 ${L.lv} 달성!`, `‘${LV_NAME[L.lv - 1]}’${(c => c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이' : '가')(LV_NAME[L.lv - 1].charCodeAt(LV_NAME[L.lv - 1].length - 1))} 됐어요 💙\n뮤숭이를 눌러 확인해 보세요`, lvImg(L.lv));
  }
  function openLevel() {
    if (!data) return;
    const L = levelInfo(), pct = L.next == null ? 100 : Math.round((L.score - L.base) / (L.next - L.base) * 100);
    const tips = [!L.recToday ? '오늘 하나라도 기록하면 <b>+10점</b>, 연속 기록이 이어지면 하루 <b>+5점</b>씩 더해요' : '오늘 기록 완료! 내일도 기록하면 연속 기록 <b>+5점</b>이에요', L.goal ? '이번 달 <b>월 목표 사용금액</b>을 지키면 다음 달 <b>+50점</b>' : '자금 계획에서 <b>월 목표 사용금액</b>을 정하고 지키면 한 달에 <b>+50점</b>', '수입보다 덜 쓰면 <b>+40점</b>, 수입의 20% 이상 남기면 <b>+30점</b> 더'];
    $d('lvBody').innerHTML = `<div class="lv-hero"><img src="${lvImg(L.lv)}" alt="레벨 ${L.lv} 뮤숭이"><h3>나는 지금 <b>레벨 ${L.lv}단계!</b></h3><p>${escapeHtml(LV_NAME[L.lv - 1])} · ${L.score.toLocaleString('ko-KR')}점</p>
      <div class="lv-steps" aria-hidden="true">${LV_MIN.map((_, i) => `<span class="${i < L.lv ? 'on' : ''}"></span>`).join('')}</div></div>
      <div class="lv-prog" role="img" aria-label="다음 레벨까지 ${pct}%"><i style="width:${Math.max(3, pct)}%"></i></div>
      <p class="lv-next">${L.next == null ? '최고 레벨이에요! 들숨에 재력이 깃들었어요 👑' : `다음 레벨 <b>${escapeHtml(LV_NAME[L.lv])}</b>까지 <b>${(L.next - L.score).toLocaleString('ko-KR')}점</b> 남았어요`}</p>
      <p class="lv-sec">내 점수</p><div class="lv-rows">${L.parts.map(p => `<div class="lv-row"><span>${p[0]} · ${p[1]}</span><b>+${p[2].toLocaleString('ko-KR')}점</b></div>`).join('')}</div>
      <p class="lv-sec">점수 올리는 방법</p><ul class="lv-tips">${tips.map(x => `<li>${x}</li>`).join('')}</ul>`;
    $d('lvSheet').showModal();
  }
  $d('lvBtn').addEventListener('click', openLevel);
  $d('lvClose').addEventListener('click', () => $d('lvSheet').close());
  $d('lvSheet').addEventListener('click', e => { if (e.target === $d('lvSheet')) $d('lvSheet').close(); });
  // ── 모바일 하단 메뉴: 홈 · 달력 · ＋기록 · 자금 계획 · 더보기(월별 사용금액·적금·대출·설정 등). PC에서는 CSS로 숨겨요. ──
  const bnav = document.getElementById('bnav'), moreSheet = document.getElementById('moreSheet');
  const scrollToEl = el => { const y = Math.max(0, el.getBoundingClientRect().top + scrollY - 12 - stuckTopbarH()); scrollTo({ top: y, behavior: 'smooth' }); };
  const openTab = (id, target) => {
    const tab = document.getElementById(id); if (!tab) return;
    tab.dataset.noScroll = '1'; tab.click(); delete tab.dataset.noScroll;
    requestAnimationFrame(() => target === 'top' ? scrollTo({ top: 0, behavior: 'smooth' }) : scrollToEl(target || document.getElementById(tab.getAttribute('aria-controls'))));
  };
  let bnavPick = null;
  function syncBnav() {
    const sel = (document.querySelector('.tab[aria-selected=true]') || {}).id;
    const cal = document.querySelector('.calendar-card');
    const go = sel === 'tab-plan' ? 'plan' : sel === 'tab-calendar' ? (bnavPick === 'cal' || (cal && cal.getBoundingClientRect().top < innerHeight * 0.45) ? 'cal' : 'home') : 'more';
    bnav.querySelectorAll('[data-go]').forEach(b => b.dataset.go === go ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  }
  // 맨 위 로고(₩once)를 누르면 홈(월간 일정표 맨 위)으로 가요.
  { const brand = document.querySelector('.topbar .brand-home');
    const goHome = () => { if (!data || shell.hidden) return; document.querySelectorAll('dialog[open]').forEach(d => d.close()); bnavPick = null; openTab('tab-calendar', 'top'); setTimeout(syncBnav, 400); };
    if (brand) { brand.addEventListener('click', goHome); brand.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome(); } }); } }
  // 숨은 스위치: 맨 위 ₩once 로고를 3초 안에 5번 누르면 ‘배순이 알리미 연결’ 카드를 켜요(홈 화면 앱엔 주소창이 없어서)
  { const brand = document.querySelector('.topbar .brand-home'); let taps = [];
    if (brand) brand.addEventListener('click', () => {
      const now = Date.now(); taps = taps.filter(t => now - t < 3000).concat(now);
      if (taps.length < 5 || !data) return;
      taps = []; store.set('baesoon-show', '1'); renderBs();
      document.getElementById('tab-settings').click();
      setTimeout(() => { $d('bsCard').scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('배순이 알리미 연결을 켰어요'); }, 450);
    }); }
  bnav.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !data) return;
    if (b.id === 'bnAdd') { openQuick(todayKey()); return; }
    const go = b.dataset.go;
    if (go === 'more') { moreSheet.showModal(); return; }
    bnavPick = go === 'cal' ? 'cal' : null; setTimeout(() => { bnavPick = null; }, 900);
    if (go === 'home') openTab('tab-calendar', 'top');
    else if (go === 'cal') openTab('tab-calendar', document.querySelector('.calendar-card'));
    else if (go === 'plan') openTab('tab-plan');
    syncBnav();
  });
  moreSheet.addEventListener('click', e => {
    if (e.target === moreSheet) { moreSheet.close(); return; }
    const b = e.target.closest('[data-more]'); if (!b) return;
    const what = b.dataset.more; moreSheet.close();
    if (what.startsWith('tab-')) openTab(what);
    else if (what === 'guide') document.getElementById('guideOpen').click();
    else if (what === 'fb') document.querySelector('.fb-open').click();
    else if (what === 'lock') document.getElementById('lockBtn').click();
    syncBnav();
  });
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => requestAnimationFrame(syncBnav)));
  let bnavRaf = 0; addEventListener('scroll', () => { if (!bnavRaf) bnavRaf = requestAnimationFrame(() => { bnavRaf = 0; syncBnav(); }); }, { passive: true });
  const showBnav = () => { bnav.hidden = shell.hidden; $d('lvBtn').hidden = shell.hidden; if (shell.hidden && $d('lvSheet').open) $d('lvSheet').close(); document.body.classList.toggle('has-bnav', !shell.hidden); if (shell.hidden && moreSheet.open) moreSheet.close(); syncBnav(); };
  new MutationObserver(showBnav).observe(shell, { attributes: true, attributeFilter: ['hidden'] }); showBnav();
  // ── 빠른 기록(모바일): 금액 → 분류 → 기록하기. 날짜는 오늘(달력에서 열면 그 날짜), 저장은 기존 내역과 같은 방식(save)으로 해요. ──
  const qs = document.getElementById('quickSheet'), qsAmount = document.getElementById('qsAmount'), qsChips = document.getElementById('qsChips');
  const mobileNow = () => matchMedia('(max-width:700px)').matches;
  let qsKind = 'expense', qsCat = '', qsDateKey = '', qsBusy = false, toastTimer = 0;
  bindMoneyInput(qsAmount, false);
  const qsDateLabel = k => { const d = new Date(k + 'T00:00'); return `${k === todayKey() ? '오늘 · ' : ''}${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`; };
  function qsSetDate(k) { qsDateKey = k; document.getElementById('qsDate').value = k; document.getElementById('qsDateText').textContent = qsDateLabel(k); }
  // 최근에 쓴 분류가 앞에 와요.
  function qsOptions() {
    if (qsKind === 'saving') return data.savingAccts.length > 1 ? data.savingAccts.map(a => ({ v: a.id, t: a.name })) : [];
    const list = qsKind === 'income' ? INCOME_CATS : categories;
    const recent = [...data.entries].filter(e => e.kind === qsKind && list.includes(e.category)).sort((x, y) => (y.at || 0) - (x.at || 0)).map(e => e.category);
    return [...new Set([...recent, ...list])].map(c => ({ v: c, t: c }));
  }
  function qsRender() {
    document.querySelectorAll('#quickSheet [data-qk]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.qk === qsKind)));
    const opts = qsOptions();
    if (!opts.some(o => o.v === qsCat)) qsCat = qsKind === 'saving' && opts.length ? opts[0].v : '';
    document.getElementById('qsQ').textContent = qsKind === 'income' ? '어떤 수입인가요?' : qsKind === 'saving' ? '어느 적금인가요?' : '어디에 쓰셨나요?';
    document.getElementById('qsQ').hidden = qsChips.hidden = !opts.length;
    qsChips.innerHTML = opts.map(o => `<button type="button" role="radio" aria-checked="${o.v === qsCat}" data-v="${escapeHtml(o.v)}">${escapeHtml(o.t)}</button>`).join('');
    document.getElementById('qsHint').hidden = !(qsKind === 'expense' && qsCat === '대출상환');
    document.getElementById('qsMemo').placeholder = qsKind === 'income' ? '메모 (선택) · 예: 월급' : qsKind === 'saving' ? '메모 (선택)' : '메모 (선택) · 예: 점심';
  }
  function qsErr(msg) { const el = document.getElementById('qsErr'); el.textContent = msg || ''; el.hidden = !msg; }
  function openQuick(dateKey) {
    if (!data) return;
    qsKind = 'expense'; qsCat = ''; qsAmount.value = ''; document.getElementById('qsMemo').value = ''; qsErr(''); qsRcStatus('');
    qsSetDate(dateKey || todayKey()); qsRender(); qs.showModal(); qsAmount.focus();
  }
  // 아래쪽 알림. 버튼(되돌리기 등)을 붙이면 조금 더 오래 보여요.
  function toast(msg, actionText, onAction) {
    const el = document.getElementById('qsToast'); el.textContent = msg; el.hidden = false; clearTimeout(toastTimer);
    if (actionText) { const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = actionText; b.onclick = () => { el.hidden = true; clearTimeout(toastTimer); onAction(); }; el.append(' ', b); }
    toastTimer = setTimeout(() => { el.hidden = true; }, actionText ? 7000 : 2200);
  }
  function qsSave(again) {
    if (!data || qsBusy) return;
    const amount = Number(qsAmount.value.replace(/\D/g, '') || NaN);
    if (!Number.isSafeInteger(amount) || amount <= 0) { qsErr('금액을 적어 주세요.'); qsAmount.focus(); return; }
    if (qsKind !== 'saving' && !qsCat) { qsErr(qsKind === 'income' ? '수입 분류를 골라 주세요.' : '어디에 썼는지 골라 주세요.'); return; }
    qsBusy = true;
    const item = { id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, at: Date.now(), date: qsDateKey, kind: qsKind, category: qsKind === 'saving' ? '' : qsCat, amount, memo: document.getElementById('qsMemo').value.trim() };
    if (qsKind === 'saving' && data.savingAccts.length) item.acct = qsCat || data.savingAccts[0].id;
    if (qsKind === 'expense' && isLoanCat(qsCat) && data.loans.length) item.loan = data.loans[0].id;
    data.entries.push(item); save(); render();
    toast(`${Number(qsDateKey.slice(5, 7))}월 ${Number(qsDateKey.slice(8, 10))}일에 ${money(amount)} 기록했어요`);
    if (again) { qsAmount.value = ''; document.getElementById('qsMemo').value = ''; qsErr(''); qsRender(); qsAmount.focus(); } else qs.close();
    setTimeout(() => { qsBusy = false; }, 350);
  }
  document.getElementById('qsForm').addEventListener('submit', e => { e.preventDefault(); qsSave(false); });
  document.getElementById('qsAgain').addEventListener('click', () => qsSave(true));
  document.getElementById('qsClose').addEventListener('click', () => qs.close());
  qs.addEventListener('click', e => { if (e.target === qs) qs.close(); });
  qsAmount.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (qsCat || qsKind === 'saving') qsSave(false); else qsAmount.blur(); } });
  document.getElementById('qsDate').addEventListener('change', e => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) qsSetDate(e.target.value); });
  document.querySelectorAll('#quickSheet [data-qk]').forEach(b => b.addEventListener('click', () => { qsKind = b.dataset.qk; qsCat = ''; qsErr(''); qsRender(); }));
  qsChips.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; qsCat = b.dataset.v; qsErr(''); qsChips.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-checked', String(x === b))); document.getElementById('qsHint').hidden = !(qsKind === 'expense' && qsCat === '대출상환'); });
  // 영수증으로 채우기: 기존 영수증 읽기(휴대폰 안에서 글자 인식)를 그대로 써서 금액·날짜·가게 이름·분류를 채워요. 사진은 저장하지 않아요.
  const qsRcBtn = document.getElementById('qsReceipt'), qsRcInput = document.getElementById('qsReceiptInput');
  const qsRcStatus = (text, tone) => { const el = document.getElementById('qsReceiptStatus'); el.textContent = text || ''; el.dataset.tone = tone || ''; el.hidden = !text; };
  qsRcBtn.addEventListener('click', () => { if (!receiptBusy) qsRcInput.click(); });
  qsRcInput.addEventListener('change', async () => {
    const file = qsRcInput.files && qsRcInput.files[0]; qsRcInput.value = ''; if (!file || receiptBusy) return;
    receiptBusy = true; qsRcBtn.disabled = true; qsRcStatus('영수증 읽는 중…');
    try {
      const r = await readReceipt(file, (pct, note) => qsRcStatus(pct == null ? `영수증 읽는 중… ${note || ''}`.trim() : `영수증 읽는 중… ${pct}%`));
      if (!qs.open) return;
      qsKind = 'expense';
      if (r.amount) qsAmount.value = Number(r.amount).toLocaleString('ko-KR');
      if (r.date && receiptDateOk(r.date)) qsSetDate(r.date);
      const memoEl = document.getElementById('qsMemo'); if (r.store && !memoEl.value.trim()) memoEl.value = r.store;
      let sug = suggestCategory(r.store, '', categories, data.entries);
      if (!sug && r.category) sug = { name: r.category, why: 'ai' };
      if (!sug) sug = suggestCategory(r.store, r.text, categories, []);
      if (sug && (sug.why !== 'past' && isLoanCat(sug.name) || !categories.includes(sug.name))) sug = null;
      qsCat = sug ? sug.name : ''; qsErr(''); qsRender();
      if (!r.amount && !r.date) qsRcStatus('영수증 글자를 잘 읽지 못했어요. 밝은 곳에서 영수증이 화면에 꽉 차게 다시 찍어 주세요.', 'warn');
      else qsRcStatus([r.amount ? `금액 ${money(r.amount)}` : '금액은 직접 적어 주세요', r.date && receiptDateOk(r.date) ? `날짜 ${Number(r.date.slice(5, 7))}월 ${Number(r.date.slice(8, 10))}일` : '날짜는 못 읽었어요', sug ? `분류 ‘${sug.name}’ 추천` : '분류는 직접 골라 주세요'].join(' · ') + '. 틀린 곳은 고친 뒤 기록해 주세요.');
    } catch (error) {
      qsRcStatus(error && error.code === 'not_granted' ? '지금은 영수증 읽기를 쓸 수 없어요.' : error && error.code === 'rate_limited' ? '잠시 후 다시 시도해 주세요.' : '영수증을 읽지 못했어요. 다시 시도해 주세요.', 'warn');
    } finally { receiptBusy = false; qsRcBtn.disabled = false; }
  });
  // 메모·반복·지출 합계 제외·대출 이자 등은 ‘자세히 입력’에서: 적던 값을 그대로 넘겨요.
  document.getElementById('qsMore').addEventListener('click', () => {
    const amount = Number(qsAmount.value.replace(/\D/g, '')) || 0, memo = document.getElementById('qsMemo').value.trim(), kind = qsKind, cat = qsCat;
    qs.close(); openEntry(qsDateKey, null, { amount: amount || undefined, memo: memo || undefined });
    document.getElementById('entryKind').value = kind; renderCategoryOptions(kind === 'saving' ? '' : cat);
    if (kind === 'saving' && cat) document.getElementById('entryAcct').value = cat;
    syncRepeatField();
  });
  const $ = id => document.getElementById(id);
  let mode = 'login', lockTimer = null, setupName = null, recovering = null;
  function showError(message) { $('gateError').textContent = message; $('gateError').hidden = !message; }
  function setMode(next) {
    mode = next;
    const recover = mode === 'recover', setup = mode === 'setup' || recover, loading = mode === 'loading';
    $('gateTitle').textContent = loading ? '불러오는 중…' : recover ? '새 비밀번호 정하기' : setup ? '새로 시작하기' : '로그인';
    $('gateHint').textContent = loading ? '저장된 내역을 확인하고 있어요.' : setup ? '이 이름으로 저장된 내역이 없어요.\n처음 쓰는 이름이면 비밀번호를 한 번 더 입력해\n새로 시작하세요.\n이미 쓰던 이름이라면 이름과 비밀번호를\n다시 확인해 주세요. 비밀번호는 복구할 수 없어요.' : '이름과 비밀번호를 입력하세요.\n이름마다 내역이 따로 저장돼요.';
    $('gateConfirmField').hidden = !setup;
    $('pinRule').textContent = mode === 'setup' && !kakaoUser ? '영문+숫자 8자 이상' : '숫자 6자리 또는 영문+숫자 8자 이상';
    $('gatePin').autocomplete = setup ? 'new-password' : 'current-password';
    if (recover) $('gateHint').textContent = '카카오 계정으로 본인 확인이 됐어요.\n새 비밀번호를 두 번 입력해 주세요.\n내역은 그대로 남아요.';
    $('gateSubmit').textContent = loading ? '잠시만요…' : recover ? '바꾸고 시작하기' : setup ? '시작하기' : '로그인';
    $('gateSubmit').disabled = loading;
    if (recover) clearInterval(lockTimer);
    if (!recover) recovering = null;
    $('gateReset').hidden = setup || loading;
    $('resetBox').hidden = true; $('recoverBox').hidden = true;
    showError('');
  }
  function kakaoName() {
    const m = (kakaoUser && kakaoUser.user_metadata) || {};
    return m.name || m.nickname || m.full_name || m.preferred_username || '카카오 사용자';
  }
  function setStep(step) {
    gateForm.dataset.step = step;
    if (step === 'kakao') {
      stat('gate');
      $('gateTitle').textContent = '로그인';
      $('gateHint').textContent = oauthError ? '' : '카카오 계정으로 로그인한 다음,\n이름과 비밀번호로 내역을 열어요.';
      if (oauthError) showError(`카카오 로그인에 실패했어요. (${oauthError.slice(0, 120)})`);
    } else if (step === 'loading') {
      $('gateTitle').textContent = '불러오는 중…'; $('gateHint').textContent = '로그인 상태를 확인하고 있어요.';
    }
    $('kakaoAccount').hidden = step !== 'pin';
    if (step === 'pin') {
      $('kakaoAccountText').textContent = kakaoUser ? `카카오 · ${kakaoName()} 님으로 로그인됨` : '이 기기에서만 사용 중';
      $('kakaoSwitch').textContent = kakaoUser ? '카카오 로그아웃' : '카카오로 로그인';
      const last = store.get(lastNameKey);
      if (last && !$('gateName').value) $('gateName').value = last;
    }
  }
  function refreshMode(reason) {
    setMode('login');
    setStep('loading');
    remoteReady.then(() => {
      if (key) return;
      setMode('login');
      setStep(kakaoUser || store.get(modeKey) === 'local' || !sb ? 'pin' : 'kakao');
      if (adoptedCount && kakaoUser) $('gateHint').textContent = `이 기기에만 있던 내역 ${adoptedCount}개를\n카카오 계정에 저장했어요.\n같은 이름·비밀번호로 로그인하세요.`;
      if (reason === 'idle') $('gateHint').textContent = '한동안 사용하지 않아 자동으로 잠겼어요.\n비밀번호를 다시 입력하세요.';
      if (reason === 'changed') $('gateHint').textContent = '다른 기기에서 비밀번호나 데이터가 바뀌어 잠겼어요.\n다시 로그인하세요.';
      if (lockoutLeft()) showLockout();
      (gateForm.dataset.step === 'pin' ? ($('gateName').value ? $('gatePin') : $('gateName')) : $('kakaoLogin')).focus();
      resumeReauth();
    });
    if (reason === 'idle') $('gateHint').textContent = '한동안 사용하지 않아 자동으로 잠겼어요.\n다시 로그인하세요.';
    if (reason === 'changed') $('gateHint').textContent = '다른 기기에서 비밀번호나 데이터가 바뀌어 잠겼어요.\n다시 로그인하세요.';
    if (lockoutLeft()) showLockout();
  }
  function lockoutLeft() {
    try { const l = JSON.parse(store.get(lockoutKey) || 'null'); return l && l.until > Date.now() ? Math.ceil((l.until - Date.now()) / 1000) : 0; } catch { return 0; }
  }
  function recordFailure() {
    let l; try { l = JSON.parse(store.get(lockoutKey) || 'null') || { count: 0 }; } catch { l = { count: 0 }; }
    l.count = (l.count || 0) + 1;
    if (l.count >= 5) { l.until = Date.now() + 60000 * Math.pow(2, Math.min(l.count - 5, 5)); }
    store.set(lockoutKey, JSON.stringify(l));
    return l.count;
  }
  function showLockout() {
    clearInterval(lockTimer);
    const tick = () => { const left = lockoutLeft(); $('gateSubmit').disabled = left > 0; showError(left ? `비밀번호를 여러 번 틀렸습니다. ${left}초 후에 다시 시도하세요.` : ''); if (!left) clearInterval(lockTimer); };
    tick(); lockTimer = setInterval(tick, 1000);
  }
  // 사용설명서: 이 기기에서 그 이름으로 처음 들어올 때 한 번 보여 주고, 아래 '사용설명서 보기'로 다시 열 수 있어요.
  const guide = { el: $('guide'), track: $('guideTrack'), view: $('guideView'), i: 0, timer: null };
  guide.n = guide.track.children.length;
  for (let k = 0; k < guide.n; k++) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', `${k + 1}번째 카드`); b.onclick = () => guideGo(k); $('guideDots').appendChild(b); }
  function guideGo(k) {
    guide.i = Math.max(0, Math.min(guide.n - 1, k));
    guide.track.style.transform = `translateX(${-guide.i * 100}%)`;
    $('guideCount').textContent = `${guide.i + 1} / ${guide.n}`;
    [...$('guideDots').children].forEach((d, j) => d.setAttribute('aria-current', j === guide.i ? 'true' : 'false'));
    [...guide.track.children].forEach((sl, j) => { sl.setAttribute('aria-hidden', j === guide.i ? 'false' : 'true'); });
    $('guidePrev').disabled = guide.i === 0;
    $('guideNext').textContent = guide.i === guide.n - 1 ? '시작하기' : '다음';
  }
  function openGuide(name) {
    $('guideHello').textContent = name ? `${name}님, 반가워요!` : '반가워요!';
    guide.el.hidden = false; guideGo(0); $('guideNext').focus();
  }
  function closeGuide() { guide.el.hidden = true; clearTimeout(guide.timer); }
  function maybeGuide(name) {
    // 처음 로그인(이 이름으로 아직 둘러보기를 안 했으면): 뮤숭이와 함께 둘러보기. 예전 사용설명서는 띄우지 않아요.
    // 예전 그림 설명서는 이제 자동으로 띄우지 않아요(맨 아래 ‘사용설명서 보기’로만). 둘러보기를 이미 봤으면(다른 기기 포함) 아무것도 띄우지 않아요.
    try { const g = JSON.parse(localStorage.getItem('money-flow-guide') || '{}') || {}; g[name] = 1; localStorage.setItem('money-flow-guide', JSON.stringify(g)); } catch {}
    if (data && !data.tourDone) startTour(name, false);
    return;
    let seen = {}; try { seen = JSON.parse(localStorage.getItem('money-flow-guide') || '{}') || {}; } catch {}
    if (seen[name]) return;
    seen[name] = 1; try { localStorage.setItem('money-flow-guide', JSON.stringify(seen)); } catch {}
    const go = () => { if (shell.hidden) return; if (!$('welcome').hidden) { guide.timer = setTimeout(go, 250); return; } openGuide(name); };
    clearTimeout(guide.timer); guide.timer = setTimeout(go, 300);
  }
  // ── 뮤숭이와 함께 둘러보기 ─────────────────────────
  // 실제 화면 위에서 한 곳씩 밝게 비추고(스포트라이트) 뮤숭이가 말풍선으로 설명해요. 내역은 건드리지 않아요.
  // 끝까지 보거나 건너뛰면 data.tourDone(기기 간 동기화). ‘나중에’는 이번 접속에서만 닫아요.
  const tour = { el: null, i: 0, steps: [], name: '', timer: null };
  const tourMobile = () => matchMedia('(max-width:700px)').matches;
  function tourSteps(name) {
    const m = tourMobile();
    return [
      { intro: true, html: `<b>${escapeHtml(name)}님 안녕하세요!</b><br>저는 뮤숭이에요.<br>₩once를 소개해 드릴게요💙` },
      { sel: '#todayCard', html: '<b>오늘 쓸 수 있는 돈</b>이에요. 월급날까지 하루에 얼마씩 써도 괜찮은지 알려 드려요. ‘이거 사도 될까?’로 사기 전에 미리 따져 볼 수도 있어요.' },
      { sel: '#capCard', html: '<b>이번 달 저축할 수 있는 돈</b>이에요. 이번 달 수입에서 쓴 돈과 남은 예정 지출(고정 지출 포함)을 빼고 얼마나 남길 수 있는지 보여 드려요.' },
      m ? { sel: '#bnAdd', img: 'mascot-receipt.webp', html: '<b>＋ 기록</b> 버튼이에요. 금액과 분류만 고르면 바로 기록돼요. <b>영수증을 찍어 올리면</b> 금액·날짜를 자동으로 채워 드려요.' }
        : { sel: '.calendar-card .day.today', img: 'mascot-receipt.webp', html: '날짜 칸을 누르면 <b>내역을 바로 기록</b>할 수 있어요. <b>영수증을 찍어 올리면</b> 금액·날짜를 자동으로 채워 드려요.' },
      { sel: '.calendar-card .card-heading', html: '<b>달력</b>이에요. 날짜를 누르면 그날 내역이 보이고, 위의 ‹ › 로 달을 바꿀 수 있어요. 앞으로 나갈 돈도 미리 적어 두면 잔액을 예상해 드려요.' },
      { sel: '#notiBtn', html: '<b>알림</b>이에요. 잔액이 부족해지거나 목표에 가까워지면, 그리고 새 소식이 생기면 여기로 알려 드려요.' },
      { sel: m ? '[data-go=plan]' : '#tab-plan', html: '<b>자금 계획</b>에서 월급일·목표 금액을 정해 두면 계산이 더 정확해져요. 다음 달에 얼마나 남을지도 볼 수 있어요.' },
      { sel: m ? '[data-go=more]' : '#tab-settings', html: m ? '<b>더보기</b>에서 적금·대출·설정을 열 수 있어요. 설정에서 포인트 색도 바꿀 수 있어요🎨' : '<b>설정</b>에서 포인트 색·알림·보안을 바꿀 수 있어요🎨' },
      { outro: true, html: `준비 끝! 이제 첫 기록을 남겨 볼까요?<br><small>맨 아래 ‘사용설명서 보기’에서 언제든 다시 볼 수 있어요.</small>` },
    ];
  }
  function startTour(name, now) {
    clearTimeout(tour.timer);
    const go = (tries = 0) => {
      if (!data || shell.hidden || (!now && data.tourDone)) return;
      const busy = !$('welcome').hidden || !$d('budgetPop').hidden || !$('guide').hidden || document.querySelector('dialog[open]');
      if (busy) { if (tries < 240) tour.timer = setTimeout(() => go(tries + 1), 400); return; }
      // 처음 쓰는 사람: 둘러보기 전에 포인트 색부터 골라요(한 번 고르면 다시 묻지 않아요, 기기 간 동기화).
      if (!now && data.settings && !data.settings.themePicked && !data.settings.theme) { pickFirstTheme(() => go()); return; }
      tour.name = name; tour.steps = tourSteps(name); tour.i = 0;
      if (!tour.el) {
        tour.el = document.createElement('div'); tour.el.className = 'tour'; tour.el.setAttribute('role', 'dialog'); tour.el.setAttribute('aria-modal', 'true'); tour.el.setAttribute('aria-label', '뮤숭이와 둘러보기');
        tour.el.innerHTML = '<div class="tour-dim"></div><div class="tour-spot" aria-hidden="true"></div><div class="tour-card"><img class="tour-mascot" src="mascot-v2.webp" alt="뮤숭이" width="96" height="95"><div class="tour-bubble"><p class="tour-text" aria-live="polite"></p><div class="tour-foot"><span class="tour-step"></span><button type="button" class="tour-skip"></button><button type="button" class="tour-next"></button></div></div></div>';
        document.body.appendChild(tour.el);
        tour.el.querySelector('.tour-skip').onclick = () => endTour(tour.steps[tour.i].intro ? 'later' : 'done');
        tour.el.querySelector('.tour-next').onclick = () => tourGo(tour.i + 1);
        tour.el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); endTour(tour.steps[tour.i].intro ? 'later' : 'done'); } });
        let raf = 0; const re = () => { if (tour.el && !tour.el.hidden && !raf) raf = requestAnimationFrame(() => { raf = 0; tourPlace(); }); };
        addEventListener('resize', re); addEventListener('scroll', re, { passive: true });
      }
      tour.el.hidden = false; document.body.classList.add('touring'); tourGo(0);
    };
    tour.timer = setTimeout(go, now ? 0 : 500);
  }
  function pickFirstTheme(done) {
    let dlg = $('themePick');
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.id = 'themePick'; dlg.className = 'tpick'; dlg.setAttribute('aria-labelledby', 'tpickTitle');
      dlg.innerHTML = '<div class="tpick-card"><div class="tpick-emoji" aria-hidden="true">🎨</div><h2 id="tpickTitle">어떤 색으로 시작할까요?</h2><p>앱의 버튼·카드·그래프 색이에요.<br>나중에 설정에서 언제든 바꿀 수 있어요.</p>'
        + '<div class="theme-sw" role="radiogroup" aria-label="포인트 색">' + THEMES.map(t => `<button type="button" role="radio" data-theme="${t.id}" aria-checked="false"><i style="background:${t.p}" aria-hidden="true"></i>${t.name}</button>`).join('') + '</div>'
        + '<button type="button" class="tpick-go">이 색으로 시작하기</button></div>';
      document.body.appendChild(dlg);
      dlg.addEventListener('cancel', e => e.preventDefault());
    }
    let cur = (data.settings && data.settings.theme) || DEFAULT_THEME;
    const mark = () => dlg.querySelectorAll('[data-theme]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.theme === cur)));
    dlg.querySelector('.theme-sw').onclick = e => { const b = e.target.closest('[data-theme]'); if (!b) return; cur = b.dataset.theme; applyTheme(cur); mark(); };
    dlg.querySelector('.tpick-go').onclick = () => {
      if (data && data.settings) { if (cur === DEFAULT_THEME) delete data.settings.theme; else data.settings.theme = cur; data.settings.themePicked = 1; save(); }
      renderThemeSw(); dlg.close(); done();
    };
    mark(); applyTheme(cur);
    if (!dlg.open) dlg.showModal();
    const sel = dlg.querySelector('[aria-checked=true]'); if (sel) sel.focus();
  }
  function tourTarget(st) { if (!st.sel) return null; const el = document.querySelector(st.sel); return el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' ? el : null; }
  function tourGo(i) {
    if (tour.steps[tour.i] && tour.steps[tour.i].outro && i > tour.i) return endTour('finish');
    while (i < tour.steps.length && !tour.steps[i].intro && !tour.steps[i].outro && !tourTarget(tour.steps[i])) i++; // 지금 화면에 없는 곳은 건너뛰어요
    if (i >= tour.steps.length) return endTour('done');
    tour.i = i; const st = tour.steps[i], el = tourTarget(st), real = tour.steps.filter(x => !x.intro && !x.outro).length, n = tour.steps.slice(0, i + 1).filter(x => !x.intro && !x.outro).length;
    tour.el.querySelector('.tour-text').innerHTML = st.html;
    { const im = tour.el.querySelector('.tour-mascot'), want = st.img || 'mascot-v2.webp'; if (im.getAttribute('src') !== want) im.setAttribute('src', want); } // 영수증 안내에서는 영수증 든 뮤숭이
    tour.el.querySelector('.tour-step').textContent = st.intro || st.outro ? '' : `${n} / ${real}`;
    tour.el.querySelector('.tour-skip').textContent = st.intro ? '나중에' : st.outro ? '' : '건너뛰기'; tour.el.querySelector('.tour-skip').hidden = !!st.outro;
    tour.el.querySelector('.tour-next').textContent = st.intro ? '같이 둘러보기' : st.outro ? '시작하기' : '다음';
    tour.el.classList.toggle('center', !el);
    if (el) { const r = el.getBoundingClientRect(); if (r.top < 90 || r.bottom > innerHeight - 110) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    tourPlace(); setTimeout(tourPlace, 380);
    const card = tour.el.querySelector('.tour-card'); card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
    tour.el.querySelector('.tour-next').focus({ preventScroll: true });
  }
  function tourPlace() {
    const st = tour.steps[tour.i], el = st && tourTarget(st), spot = tour.el.querySelector('.tour-spot'), card = tour.el.querySelector('.tour-card');
    if (!el) { spot.style.display = 'none'; card.style.left = card.style.top = ''; return; }
    const r = el.getBoundingClientRect(), pad = 8, rad = Math.min(24, Math.max(12, parseFloat(getComputedStyle(el).borderRadius) || 12));
    Object.assign(spot.style, { display: 'block', left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`, borderRadius: `${rad + pad / 2}px` });
    const cw = Math.min(360, innerWidth - 24), ch = card.offsetHeight || 170, below = innerHeight - r.bottom, above = r.top;
    let top = below >= ch + 24 ? r.bottom + 14 : above >= ch + 24 ? r.top - ch - 14 : Math.max(12, innerHeight - ch - 12);
    let left = Math.min(Math.max(12, r.left + r.width / 2 - cw / 2), innerWidth - cw - 12);
    Object.assign(card.style, { left: `${left}px`, top: `${top}px`, width: `${cw}px` });
  }
  function endTour(how) {
    if (!tour.el) return;
    tour.el.hidden = true; document.body.classList.remove('touring');
    if (how !== 'later' && data) { data.tourDone = 1; save(); }
    if (how === 'finish') { showConfetti('준비 완료!', '뮤숭이와 함께 차곡차곡 기록해요 💙', 'mascot-v2.webp'); const add = tourMobile() ? $d('bnAdd') : null; if (add) { add.classList.add('tour-pulse'); setTimeout(() => add.classList.remove('tour-pulse'), 6000); } }
  }
  $('guideSkip').onclick = closeGuide;
  $('guidePrev').onclick = () => guideGo(guide.i - 1);
  $('guideNext').onclick = () => { if (guide.i === guide.n - 1) closeGuide(); else guideGo(guide.i + 1); };
  // 사용설명서 = 뮤숭이와 둘러보기(맨 아래 링크·더보기·설정 모두 같아요).
  $('guideOpen').onclick = () => { const n = ($('userName').textContent || '').replace(/님$/, ''); if (data && !shell.hidden) { scrollTo(0, 0); startTour(n, true); } else openGuide(n); };
  guide.el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeGuide(); } else if (e.key === 'ArrowRight') guideGo(guide.i + 1); else if (e.key === 'ArrowLeft') guideGo(guide.i - 1); });
  guide.el.addEventListener('click', e => { if (e.target === guide.el) closeGuide(); });
  (() => {
    let x0 = null, y0 = 0, dx = 0, id = null;
    guide.view.addEventListener('pointerdown', e => { if (e.button > 0) return; x0 = e.clientX; y0 = e.clientY; dx = 0; id = e.pointerId; });
    guide.view.addEventListener('pointermove', e => {
      if (x0 === null || e.pointerId !== id) return; dx = e.clientX - x0;
      if (!guide.view.classList.contains('drag')) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - y0)) return; guide.view.classList.add('drag'); try { guide.view.setPointerCapture(id); } catch {} }
      const edge = (guide.i === 0 && dx > 0) || (guide.i === guide.n - 1 && dx < 0) ? .35 : 1;
      guide.track.style.transform = `translateX(calc(${-guide.i * 100}% + ${dx * edge}px))`;
    });
    const end = () => { if (x0 === null) return; const dragged = guide.view.classList.contains('drag'); guide.view.classList.remove('drag'); x0 = null; if (!dragged) return; const w = guide.view.clientWidth; guideGo(dx < -Math.min(60, w / 5) ? guide.i + 1 : dx > Math.min(60, w / 5) ? guide.i - 1 : guide.i); };
    guide.view.addEventListener('pointerup', end); guide.view.addEventListener('pointercancel', end); window.addEventListener('pointerup', end);
  })();
  let welcomeTimer = null;
  function celebrate(name) {
    const w = $('welcome'); if (!w) return;
    // 하루에 한 번, 그날 이 이름으로 처음 들어올 때만 보여요.
    const d = new Date(), today = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    let seen = {}; try { seen = JSON.parse(localStorage.getItem('money-flow-welcome') || '{}') || {}; } catch {}
    if (seen[name] === today) return;
    seen = Object.fromEntries(Object.entries(seen).filter(([, v]) => v === today)); seen[name] = today;
    try { localStorage.setItem('money-flow-welcome', JSON.stringify(seen)); } catch {}
    showConfetti(`${name}님, 환영해요!`, WELCOME_SUB, WELCOME_IMG);
  }
  const WELCOME_SUB = (document.querySelector('#welcome .welcome-sub') || {}).textContent || '', WELCOME_IMG = 'welcome-mascot.webp';
  function showConfetti(title, sub, img) {
    const w = $('welcome'); if (!w) return;
    w.querySelectorAll('.welcome-emoji').forEach(im => { if (im.getAttribute('src') !== img) im.setAttribute('src', img); });
    clearTimeout(welcomeTimer); document.querySelectorAll('.confetti-stage').forEach(c => c.remove());
    w.querySelectorAll('.welcome-title').forEach(t => { t.textContent = title; });
    w.querySelectorAll('.welcome-sub').forEach(t => { t.textContent = sub; });
    w.classList.remove('out'); w.hidden = false;
    const colors = ['#7fa9ee', '#f5a98a', '#c9a8ef', '#7fcfb6', '#f1c86e', '#f39bb8'];
    const stage = document.createElement('div'); stage.className = 'confetti-stage'; stage.setAttribute('aria-hidden', 'true');
    const rnd = (lo, hi) => lo + Math.random() * (hi - lo), wide = Math.min(innerWidth, 900);
    for (let i = 0; i < 90; i++) {
      const c = document.createElement('span'), col = colors[i % colors.length];
      c.className = 'confetti ' + (i % 2 ? 'heart' : 'star');
      c.style.setProperty('--s', rnd(.6, 1.25).toFixed(2));
      c.style.background = `linear-gradient(135deg, rgba(255,255,255,.6), rgba(255,255,255,0) 50%, rgba(0,0,0,.14)), ${col}`;
      c.style.setProperty('--x', `${rnd(-.6, .6) * wide}px`);
      c.style.setProperty('--up', `${-rnd(140, 360)}px`);
      c.style.setProperty('--fall', `${rnd(.35, .7) * innerHeight}px`);
      c.style.setProperty('--z', `${rnd(-450, 380)}px`);
      c.style.setProperty('--rx', `${rnd(540, 1440) * (Math.random() < .5 ? -1 : 1)}deg`);
      c.style.setProperty('--ry', `${rnd(360, 1080) * (Math.random() < .5 ? -1 : 1)}deg`);
      c.style.setProperty('--rz', `${rnd(-360, 360)}deg`);
      c.style.setProperty('--d', `${rnd(2, 3.1)}s`);
      c.style.setProperty('--delay', `${rnd(0, .25)}s`);
      stage.appendChild(c);
    }
    w.appendChild(stage);
    const close = () => { clearTimeout(welcomeTimer); w.classList.add('out'); welcomeTimer = setTimeout(() => { w.hidden = true; document.querySelectorAll('.confetti-stage').forEach(c => c.remove()); }, 450); };
    w.onclick = close; welcomeTimer = setTimeout(close, 3600);
  }
  function unlock(name) {
    categories = data.categories;
    $('userName').textContent = `${name}님`;
    store.set(lastNameKey, name);
    safe('cats', renderCategoryOptions); safe('render', render);
    gateForm.reset(); gate.hidden = true; shell.hidden = false; safe("celebrate", () => celebrate(name)); safe("guide", () => maybeGuide(name));
    lastActive = Date.now();
    if (remoteRef && !unsubscribe) {
      unsubscribe = remoteRef.onSnapshot(snap => {
        if (!key || !snap.exists || snap.metadata.hasPendingWrites || pending) return;
        const vault = snap.data();
        if (!vault || vault.ct === lastRemoteCt) return;
        if (vault.salt !== toB64(vaultSalt)) { lock('changed'); return; }
        const k = key;
        unseal(k, vault).then(text => {
          if (key !== k || pending) return;
          lastRemoteCt = vault.ct; data = normalize(JSON.parse(text)); categories = data.categories;
          if (localKey) store.set(localKey, JSON.stringify({ ...vault, synced: true }));
          renderCategoryOptions(); render(); setSync('ok');
        }).catch(() => lock('changed'));
      }, () => {});
    }
  }
  function lock(reason) {
    keyMeta = { it: KDF_OLD, sk: 0 }; pinStrong = false; currentNameKey = null; $d('pwForm').hidden = true; ['pwOld', 'pwNew', 'pwNew2'].forEach(id => { $d(id).value = ''; });
    document.getElementById('budgetPop').hidden = true; budgetEditing = false; sgEditing = false; stEditing = null; applyTheme(DEFAULT_THEME); if ($d('notiSheet').open) $d('notiSheet').close(); ['stName', 'stAmount', 'stBase'].forEach(id => { $d(id).value = ''; }); $d('setTitle').value = '';
    closeGuide();
    if (dialog.open) dialog.close();
    if (dayDialog.open) dayDialog.close();
    if (catDialog.open) catDialog.close();
    if (catDelDialog.open) catDelDialog.close();
    openCat = null; deletingCat = null;
    openDayKey = null; donutTip.hidden = true;
    flush();
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    document.getElementById('introTitle').textContent = DEFAULT_TITLE; document.getElementById('titleForm').hidden = true; document.querySelector('.intro-title').hidden = false; key = null; data = null; categories = []; vaultSalt = null; remoteRef = null; remoteOk = false; localKey = null; setupName = null;
    ['weeks', 'categories', 'annualList', 'loanList', 'savingList', 'entryCategory', 'userName', 'donutSvg', 'donutLegend', 'planAlert', 'recList', 'recTotal', 'simResult'].forEach(id => { $(id).innerHTML = ''; });
    ['anchorAmount', 'bufferAmount', 'simAmount', 'simMemo'].forEach(id => { $(id).value = ''; }); ['savingAccts', 'loanAccts'].forEach(id => { $(id).innerHTML = ''; }); acctEdit.saving = acctEdit.loan = null; simExtra = []; ixCache = null;
    ['totalExpense', 'savingSum', 'totalIncome', 'monthNet', 'yearTotal', 'donutTotal', 'loanPaid', 'loanBalance', 'savingTotal'].forEach(id => { $(id).textContent = '—'; }); $('capCard').innerHTML = ''; $('savingExclude').checked = false; $('loanExclude').checked = false;
    shell.hidden = true; gate.hidden = false;
    gateForm.reset();
    refreshMode(reason);
  }
  gateForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!window.crypto || !crypto.subtle) { showError('이 브라우저에서는 암호화 기능을 쓸 수 없습니다.'); return; }
    if (mode === 'login' && lockoutLeft()) { showLockout(); return; }
    if (mode === 'recover' && (!recovering || recovering.name !== $('gateName').value.trim())) { setMode('login'); return; }
    const name = $('gateName').value.trim(), pin = $('gatePin').value;
    if (!name) { showError('이름을 입력해 주세요.'); $('gateName').focus(); return; }
    if (!pinOk(pin)) { showError(mode !== 'login' ? '비밀번호는 숫자 6자리, 또는 영문+숫자 8자 이상으로 정해 주세요.' : '비밀번호는 숫자 6자리, 또는 영문+숫자 8자 이상이에요.'); $('gatePin').focus(); return; }
    if ((mode === 'setup' || mode === 'recover') && pin !== $('gatePin2').value) { showError('비밀번호 확인이 일치하지 않습니다.'); $('gatePin2').focus(); return; }
    showError(''); $('gateSubmit').disabled = true; $('gateSubmit').textContent = '확인 중…';
    try {
      await withTimeout(remoteReady, 10000);
      const id = await nameId(name);
      const ref = remoteCol ? remoteCol.doc('v-' + id) : null, lk = vaultKey + '-' + id;
      if (mode === 'recover') {
        // 카카오로 확인한 내역을 새 비밀번호로 다시 잠가 저장해요. 다른 기기는 새 비밀번호로 다시 로그인하게 돼요.
        const r = recovering, salt = crypto.getRandomValues(new Uint8Array(16)), want = { it: KDF_NEW, sk: 1 };
        let k; try { k = await deriveKey(name, pin, salt, want); } catch (e) { showError(e && e.busy ? '시도가 너무 많아요. 15분쯤 뒤에 다시 시도해 주세요.' : '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); return; }
        currentNameKey = r.nk; remoteRef = r.ref; remoteOk = true; localKey = r.lk; lastRemoteCt = r.ct;
        key = k; vaultSalt = salt; keyMeta = await withRw(k, want); data = r.data; pinStrong = !/^\d{6}$/.test(pin);
        store.del(lockoutKey); store.del(lk + '-backup'); recovering = null;
        save(); await flush();
        unlock(name);
        return;
      }
      if (mode === 'setup') {
        if (name !== setupName) { setMode('login'); return; }
        const remote = await fetchDoc(ref);
        if (ref && remote === undefined) { showError('저장소에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도하세요.'); return; }
        if (remote || readLocal(lk)) { setMode('login'); showError('이미 있는 이름이에요. 비밀번호를 확인해 주세요.'); return; }
        if (!ref && !pinStrongOk(pin)) { showError(LOCAL_PIN_MSG); $('gatePin').value = ''; $('gatePin2').value = ''; $('gatePin').focus(); return; }
        // 새 금고: 60만 번 + (카카오 로그인이면) 서버 잠금키. 서버 잠금키를 받지 못하면 약한 금고를 만들지 않고 다시 시도하게 해요.
        const salt0 = crypto.getRandomValues(new Uint8Array(16)), meta0 = { it: KDF_NEW, sk: ref ? 1 : 0 };
        let k0; try { k0 = await deriveKey(name, pin, salt0, meta0); }
        catch (e) { showError(e && e.busy ? '잠금 해제 시도가 너무 많아요. 15분쯤 뒤에 다시 시도해 주세요.' : '서버 잠금키를 받지 못했어요.\n인터넷 연결을 확인하고 다시 시도해 주세요.'); return; }
        remoteRef = ref; remoteOk = !!ref; localKey = lk; currentNameKey = 'v-' + id;
        vaultSalt = salt0; key = k0; keyMeta = await withRw(key, meta0);
        pinStrong = !/^\d{6}$/.test(pin);
        // 새로 만드는 이름은 늘 빈 상태(내역·카드값·적금·대출 0)로 시작해요. 이 기기에 남은 다른 기록은 가져오지 않아요.
        data = normalize(null);
        save(); await flush();
        stat('signup', { mode: ref ? 'kakao' : 'local' });
        unlock(name);
        return;
      }
      const remote = await fetchDoc(ref), local = readLocal(lk), vault = remote || local;
      let opened = null, migrated = false, legacyRemoteOpened = false, legacyLocalOpened = false;
      const legacyRef = remoteCol ? remoteCol.doc('vault') : null;
      if (vault) {
        opened = await tryOpen(name, pin, vault);
        if (opened && opened.serverError) { showError(opened.busy ? '잠금 해제 시도가 너무 많아요. 15분쯤 뒤에 다시 시도해 주세요.' : '서버 잠금키를 받으려면 인터넷 연결이 필요해요. 연결을 확인하고 다시 시도해 주세요.'); return; }
        if (!opened) {
          const count = recordFailure();
          if (lockoutLeft()) showLockout(); else showError(`이름 또는 비밀번호가 맞지 않습니다. (${count}/5회)`);
          $('gatePin').value = ''; $('gatePin').focus();
          return;
        }
      } else {
        // 이름별 저장 이전(하나로 저장하던 때)의 내역이 이 이름·비밀번호로 열리면 이 이름으로 옮깁니다.
        const legacyRemote = await fetchDoc(legacyRef), legacyLocal = readLocal(vaultKey);
        for (const [candidate, isRemote] of [[legacyRemote, true], [legacyLocal, false]]) {
          if (!candidate) continue;
          const o = await tryOpen(name, pin, candidate); if (!o || o.serverError) continue;
          if (isRemote) legacyRemoteOpened = true; else legacyLocalOpened = true;
          if (opened) opened.data = mergeData(opened.data, o.data); else opened = o;
        }
        if (!opened) {
          setupName = name; setMode('setup'); $('gatePin2').value = '';
          // 로그인 없이 새로 시작할 때 숫자 6자리를 넣었으면, 영문 키보드로 바꾸고 다시 정하게 해요.
          if (!ref && !pinStrongOk(pin)) { $('gatePin').value = ''; store.set(pinKbKey, 'text'); applyPinKb(true); showError(LOCAL_PIN_MSG); $('gatePin').focus(); }
          else $('gatePin2').focus();
          return;
        }
        migrated = true;
      }
      store.del(lockoutKey);
      remoteRef = ref; remoteOk = !!ref && remote !== undefined; localKey = lk;
      if (ref && remote === undefined) reportSync('load_fail', lastSyncError); else if (remoteOk) sendReports();
      key = opened.k; vaultSalt = opened.salt; data = opened.data; keyMeta = opened.meta || { it: KDF_OLD, sk: 0 }; pinStrong = !/^\d{6}$/.test(pin); currentNameKey = 'v-' + id;
      // 예전 내역(옛 이름 저장소에서 옮긴 것)은 새 저장소 이름에 맞는 복구 열쇠를 다시 만들어요.
      if (migrated && keyMeta.rw) { const { rw, ...rest } = keyMeta; keyMeta = rest; }
      let needsSave = migrated || (remote === null && remoteOk);
      if (remote) lastRemoteCt = remote.ct;
      if (remote && local && local.synced !== true && local.ct !== remote.ct) {
        // 동기화 전에 이 기기에만 저장된 내역을 합칩니다.
        const o = await tryOpen(name, pin, local);
        if (o && !o.serverError) { data = mergeData(data, o.data); needsSave = true; } else store.set(lk + '-backup', JSON.stringify(local));
      }
      if (needsSave) {
        save();
        if (migrated) {
          await flush();
          if (legacyRemoteOpened && lastSyncState === 'ok') legacyRef.delete().catch(() => {});
          if (legacyLocalOpened && readLocal(lk)) store.del(vaultKey);
        }
      } else setSync(remote ? 'ok' : ref ? 'fail' : 'local');
      stat('login', { mode: ref ? 'kakao' : 'local' });
      unlock(name);
      upgradeKey(name, pin, remoteOk);
    } catch (e) {
      key = null; data = null; console.error(e);
      const et = errText(e); try { reportSync('save_fail', '[로그인] ' + et); } catch {}
      showError(`시작하는 중 문제가 생겼어요. 새로고침한 뒤 다시 시도해 주세요.\n(오류 내용: ${et})`);
    } finally {
      if (mode !== 'loading') {
        if (!lockoutLeft()) $('gateSubmit').disabled = false;
        $('gateSubmit').textContent = mode === 'recover' ? '바꾸고 시작하기' : mode === 'setup' ? '시작하기' : '로그인';
      }
    }
  });
  for (const id of ['gatePin', 'gatePin2']) $(id).addEventListener('input', event => { if (event.target.value.length > 64) event.target.value = event.target.value.slice(0, 64); });
  // 비밀번호 입력 키보드: 숫자 키패드 ↔ 문자 키보드 (이 기기에 기억)
  const pinKbKey = 'money-flow-pin-kb';
  const applyPinKb = text => { ['gatePin', 'gatePin2'].forEach(id => { $(id).inputMode = text ? 'text' : 'numeric'; }); $('pinKb').textContent = text ? '🔢 숫자 키패드로 입력' : '🔤 영문 비밀번호 입력'; };
  applyPinKb(store.get(pinKbKey) === 'text');
  $('pinKb').addEventListener('click', () => { const text = $('gatePin').inputMode !== 'text'; store.set(pinKbKey, text ? 'text' : 'num'); applyPinKb(text); $('gatePin').focus(); });
  // 로그인한 뒤 뒤에서 조용히: 예전 방식(31만 번·서버 잠금키 없음) 금고를 새 방식으로 바꿔 다시 저장해요.
  async function upgradeKey(name, pin, canServer) {
    const want = { it: KDF_NEW, sk: canServer ? 1 : keyMeta.sk };
    if (!key || (keyMeta.it >= want.it && keyMeta.sk >= want.sk)) return ensureRecovery();
    const k0 = key;
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16)), k = await deriveKey(name, pin, salt, want);
      const meta = await withRw(k, want);
      if (key !== k0) return;
      key = k; vaultSalt = salt; keyMeta = meta; save();
    } catch {}
  }
  // 복구 열쇠가 아직 없는 금고(이 기능 전에 만든 것)는 로그인할 때 조용히 만들어 붙여요.
  async function ensureRecovery() {
    if (!kakaoUser || !key || !keyMeta.sk || keyMeta.rw || !currentNameKey || !keyBits.has(key)) return;
    const k0 = key, meta = await withRw(key, keyMeta);
    if (key === k0 && meta.rw && !keyMeta.rw) { keyMeta = meta; save(); }
  }
  $('lockBtn').addEventListener('click', () => lock());

  // 자동 잠금: 마지막 활동 후 설정한 시간이 지나면 잠급니다.
  const autoLockKey = 'money-flow-autolock', maskKey = 'money-flow-masked';
  let lastActive = Date.now();
  const savedMinutes = store.get(autoLockKey);
  $('autoLock').value = ['0', '1', '3', '5', '10', '30'].includes(savedMinutes) ? savedMinutes : '5';
  $('autoLock').addEventListener('change', event => { store.set(autoLockKey, event.target.value); lastActive = Date.now(); });
  const markActive = () => { lastActive = Date.now(); };
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'input', 'scroll'].forEach(type => document.addEventListener(type, markActive, { passive: true, capture: true }));
  const checkIdle = () => {
    const minutes = Number($('autoLock').value);
    if (!key || !minutes) return;
    if (Date.now() - lastActive >= minutes * 60000) lock('idle');
  };
  const idleTimer = setInterval(checkIdle, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIdle(); });

  // 금액 가리기: 금액을 누르면 모든 금액이 흐려지고, 다시 누르면 보입니다.
  const applyMask = masked => {
    document.body.classList.toggle('masked', masked);
    document.querySelectorAll('.amt').forEach(el => { el.setAttribute('aria-pressed', String(masked)); el.title = masked ? '눌러서 금액 보이기' : '눌러서 금액 가리기'; });
  };
  const toggleMask = () => { const masked = !document.body.classList.contains('masked'); store.set(maskKey, masked ? '1' : '0'); applyMask(masked); };
  document.addEventListener('click', event => { if (event.target.closest('.amt')) toggleMask(); });
  document.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && event.target.closest && event.target.closest('.amt')) { event.preventDefault(); toggleMask(); } });
  new MutationObserver(() => applyMask(document.body.classList.contains('masked'))).observe(document.getElementById('weeks'), { childList: true });
  new MutationObserver(() => applyMask(document.body.classList.contains('masked'))).observe(document.getElementById('categories'), { childList: true });
  applyMask(store.get(maskKey) === '1');
  // 다가오는 지출 항목 이름은 금액 가리기와 따로, 이름을 눌러야 가려지고 다시 눌러야 보여요.
  const nameMaskKey = 'money-flow-masked-next';
  const applyNameMask = on => { document.body.classList.toggle('masked-next', on); const el = document.getElementById('dashNext'); el.setAttribute('aria-pressed', String(on)); el.title = on ? '눌러서 항목 보이기' : '눌러서 항목 가리기'; };
  const toggleNameMask = () => { const on = !document.body.classList.contains('masked-next'); store.set(nameMaskKey, on ? '1' : '0'); applyNameMask(on); };
  document.getElementById('dashNext').addEventListener('click', e => { if (!e.currentTarget.classList.contains('has-item')) return; toggleNameMask(); });
  document.getElementById('dashNext').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.currentTarget.classList.contains('has-item')) { e.preventDefault(); toggleNameMask(); } });
  applyNameMask(store.get(nameMaskKey) === '1');
  // 날짜 카드: 누르면 작은 📅 아이콘으로 접히고, 아이콘을 누르면 다시 펼쳐져요. 이 기기에 기억해요.
  const helloKey = 'money-flow-hide-hello';
  const applyHello = off => { document.getElementById('dashHero').classList.toggle('hello-off', off); const el = document.getElementById('dashHello'); el.setAttribute('aria-pressed', String(off)); el.title = off ? '눌러서 날짜 카드 보이기' : '눌러서 날짜 카드 숨기기'; if (off) el.setAttribute('aria-label', '날짜 카드 보이기'); else el.removeAttribute('aria-label'); };
  const toggleHello = () => { const off = !document.getElementById('dashHero').classList.contains('hello-off'); store.set(helloKey, off ? '1' : '0'); applyHello(off); };
  document.getElementById('dashHello').addEventListener('click', toggleHello);
  document.getElementById('dashHello').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleHello(); } });
  applyHello(store.get(helloKey) === '1');
  // 비밀번호를 잊었을 때: 카카오 로그인 중이면 ‘새 비밀번호 정하기’, 아니면 초기화만 할 수 있어요.
  const resetText = () => { $('resetText').textContent = kakaoUser ? '새 비밀번호로도 열 수 없을 때만 쓰세요.\n지우기 전에 카카오로 한 번 더 로그인해요.\n초기화하면 위에 입력한 이름의 내역이\n휴대폰·컴퓨터 등 모든 기기에서\n삭제되고 새로 시작해요.\n다른 이름의 내역은 그대로예요.' : '로그인 없이 쓰는 내역은 비밀번호를 복구할 수 없어요.\n초기화하면 위에 입력한 이름의 내역이\n이 기기에서 삭제되고 새로 시작해요.\n다른 이름의 내역은 그대로예요.'; $('resetTip').hidden = !!kakaoUser; };
  $('resetStart').addEventListener('click', () => {
    resetText(); showError('');
    if (kakaoUser) { $('recoverBox').hidden = false; $('resetBox').hidden = true; $('recoverStart').focus(); }
    else { $('resetBox').hidden = false; $('resetCancel').focus(); }
  });
  $('resetMore').addEventListener('click', () => { $('recoverBox').hidden = true; $('resetBox').hidden = false; $('resetCancel').focus(); });
  $('resetCancel').addEventListener('click', () => { $('resetBox').hidden = true; $('resetStart').focus(); });
  // 잠긴 화면 보호: 비밀번호 복구·내역 초기화는 10분 안에 카카오로 다시 로그인한 경우에만 해요(서버도 같은 기준으로 확인).
  // 오래 유지된 로그인이면 카카오 로그인 화면(다시 로그인 강제)으로 보내고, 돌아오면 하던 일을 이어서 해요.
  const reauthKey = 'money-flow-reauth';
  let authTime = async () => {
    try {
      const { data } = await sb.auth.getSession(), t = data && data.session && data.session.access_token; if (!t) return 0;
      const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return Math.max(0, ...(Array.isArray(p.amr) ? p.amr : []).map(a => Number(a && a.timestamp) || 0)) * 1000;
    } catch { return 0; }
  };
  const authFresh = async () => Date.now() - await authTime() < 9 * 60000;
  async function reauth(action, name) {
    try { sessionStorage.setItem(reauthKey, JSON.stringify({ action, name, at: Date.now() })); } catch {}
    showError(''); $('gateHint').textContent = '본인 확인을 위해\n카카오 로그인 화면으로 이동해요.';
    const { error } = await sb.auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'login' } } });
    if (error) showError('카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도하세요.');
  }
  async function resumeReauth() {
    let r = null; try { r = JSON.parse(sessionStorage.getItem(reauthKey) || 'null'); sessionStorage.removeItem(reauthKey); } catch {}
    if (!r || !kakaoUser || Date.now() - r.at > 15 * 60000 || gateForm.dataset.step !== 'pin') return;
    if (!(await authFresh())) { showError('카카오 본인 확인이 끝나지 않았어요. 다시 시도해 주세요.'); return; }
    $('gateName').value = r.name || ''; resetText();
    if (r.action === 'recover') { $('recoverBox').hidden = false; doRecover(); }
    else if (r.action === 'reset') { $('resetBox').hidden = false; $('gateHint').textContent = '카카오로 본인 확인이 됐어요.\n아래 버튼을 누르면 내역이 지워져요.'; $('resetConfirm').focus(); }
  }
  $('recoverStart').addEventListener('click', () => doRecover());
  async function doRecover() {
    const name = $('gateName').value.trim(), btn = $('recoverStart');
    if (!name) { showError('복구할 이름을 먼저 입력해 주세요.'); $('gateName').focus(); return; }
    if (!kakaoUser || !remoteCol) { showError('카카오로 로그인해야 비밀번호를 다시 정할 수 있어요.'); return; }
    btn.disabled = true; btn.textContent = '확인 중…'; showError('');
    try {
      if (!(await authFresh())) { await reauth('recover', name); return; }
      const id = await nameId(name), nk = 'v-' + id, ref = remoteCol.doc(nk), vault = await fetchDoc(ref);
      if (vault === undefined) { showError('저장소에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도하세요.'); return; }
      if (!vault) { showError(`'${name}' 이름으로 저장된 내역이 없어요. 이름을 확인해 주세요.`); $('gateName').focus(); return; }
      if (!vault.sk || !vault.rw) { showError('이 내역은 아직 복구 준비가 안 됐어요.\n복구 기능이 생기기 전에 만든 내역은\n기존 비밀번호로 한 번 로그인하면 준비돼요.'); return; }
      let k;
      try { k = await openRw(vault, nk); }
      catch (e) { if (e && /reauth_required/.test(e.message || '')) { await reauth('recover', name); return; } showError(e && e.busy ? '시도가 너무 많아요. 15분쯤 뒤에 다시 시도해 주세요.' : e && e.server ? '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.' : '이 카카오 계정으로는 복구할 수 없는 내역이에요.'); return; }
      let d; try { d = normalize(JSON.parse(await unseal(k, vault))); } catch { showError('이 카카오 계정으로는 복구할 수 없는 내역이에요.'); return; }
      recovering = { name, nk, ref, lk: vaultKey + '-' + id, ct: vault.ct, data: d };
      setMode('recover');
      $('gatePin').value = ''; $('gatePin2').value = ''; $('gatePin').focus();
    } finally { btn.disabled = false; btn.textContent = '새 비밀번호 정하기'; }
  }
  $('resetConfirm').addEventListener('click', async () => {
    const name = $('gateName').value.trim();
    if (!name) { showError('초기화할 이름을 먼저 입력해 주세요.'); $('gateName').focus(); return; }
    $('resetConfirm').disabled = true;
    await withTimeout(remoteReady, 10000);
    const id = await nameId(name);
    if (remoteCol && kakaoUser && !(await authFresh())) { $('resetConfirm').disabled = false; await reauth('reset', name); return; }
    if (remoteCol) {
      const ref = remoteCol.doc('v-' + id);
      try { await ref.delete(); } catch { $('resetConfirm').disabled = false; showError('저장소의 데이터를 지우지 못했어요. 잠시 후 다시 시도하세요.'); return; }
      // 서버가 본인 확인 부족으로 지우지 않았으면(행이 그대로 남음) 다시 본인 확인을 받아요.
      if (await fetchDoc(ref)) { $('resetConfirm').disabled = false; await reauth('reset', name); return; }
    }
    [vaultKey + '-' + id, vaultKey + '-' + id + '-backup', lockoutKey].forEach(store.del);
    $('resetConfirm').disabled = false;
    clearInterval(lockTimer); setMode('login'); $('gatePin').value = '';
    $('gateHint').textContent = `'${name}' 이름의 내역을 지웠어요.\n같은 이름으로 로그인하면\n새 비밀번호로 다시 시작할 수 있어요.`;
    $('gatePin').focus();
  });
  $('gateName').addEventListener('input', () => { if (mode === 'setup' || mode === 'recover') setMode('login'); });
  async function startKakaoLogin() {
    stat('kakao_click');
    if (!sb) { showError('로그인 기능을 불러오지 못했어요. 새로고침 후 다시 시도하세요.'); return; }
    $('kakaoLogin').disabled = true; showError('');
    const { error } = await sb.auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo: location.origin + location.pathname } });
    if (error) { $('kakaoLogin').disabled = false; showError('카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도하세요.'); }
  }
  $('kakaoLogin').addEventListener('click', startKakaoLogin);
  // 의견·버그 보내기 (로그인하지 않아도 보낼 수 있음)
  const fbDialog = $('fbDialog');
  function openFeedback(kind) {
    $('fbFields').hidden = false; $('fbDone').hidden = true; $('fbError').hidden = true; $('fbSubmit').disabled = false;
    if (kind) document.querySelector(`input[name=fbKind][value=${kind}]`).checked = true;
    fbDialog.showModal(); $('fbMessage').focus();
  }
  document.querySelectorAll('.fb-open').forEach(b => b.addEventListener('click', () => openFeedback(b.closest('.gate') ? 'bug' : null)));
  $('fbMessage').addEventListener('input', () => { $('fbCount').textContent = `${$('fbMessage').value.length} / 2000`; });
  ['fbClose', 'fbDoneClose'].forEach(id => $(id).addEventListener('click', () => fbDialog.close()));
  $('fbForm').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = $('fbMessage').value.trim(), err = $('fbError');
    const fail = text => { err.textContent = text; err.hidden = false; $('fbSubmit').disabled = false; };
    if (msg.length < 2) { fail('내용을 2자 이상 적어 주세요.'); $('fbMessage').focus(); return; }
    if (!sb) { fail('지금은 보낼 수 없어요. 새로고침 후 다시 시도해 주세요.'); return; }
    err.hidden = true; $('fbSubmit').disabled = true;
    const sync = document.getElementById('syncStatus'), tab = document.querySelector('.tab[aria-selected=true]');
    const context = { login: kakaoUser ? 'kakao' : (store.get(modeKey) === 'local' ? 'local' : 'none'), locked: !key, sync: sync ? sync.dataset.state || '' : '', sync_error: lastSyncError || '',
      tab: tab ? tab.textContent.trim().slice(0, 30) : '', screen: `${innerWidth}x${innerHeight}`, ua: navigator.userAgent.slice(0, 300), at: new Date().toISOString() };
    const kind = document.querySelector('input[name=fbKind]:checked').value;
    const { error } = await withTimeout(sb.rpc('submit_feedback', { p_kind: kind, p_message: msg, p_contact: $('fbContact').value.trim() || null, p_context: context }), 12000, { error: { message: '연결이 느려요' } });
    if (error) { fail(/잠시 후/.test(error.message || '') ? '조금 전에 여러 번 보내셨어요. 잠시 후 다시 보내 주세요.' : '보내지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); return; }
    $('fbMessage').value = ''; $('fbContact').value = ''; $('fbCount').textContent = '0 / 2000';
    $('fbFields').hidden = true; $('fbDone').hidden = false;
  });
  $('localOnly').addEventListener('click', () => { stat('local_click'); store.set(modeKey, 'local'); setStep('pin'); $('gateName').focus(); });
  $('kakaoSwitch').addEventListener('click', async () => {
    if (!kakaoUser) { store.del(modeKey); startKakaoLogin(); return; }
    $('kakaoSwitch').disabled = true;
    await flush();
    try { await sb.auth.signOut(); } catch {}
    store.del(modeKey); location.reload();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('pagehide', () => flush());
  lock();
  // 홈 화면에 추가해 앱처럼 쓸 수 있게 서비스 워커를 등록합니다.
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
