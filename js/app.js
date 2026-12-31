/*
 * app.js - giao diện app QUẢN LÝ SẢN XUẤT mạch điều khiển LED (khung lấy từ app spa: D:\DEV\Claude\SPA).
 * Màn hình: ghép máy -> (tạo quản trị) -> đăng nhập -> giao diện theo vai trò.
 * Quyền thật sự được máy chủ kiểm tra; ở đây chỉ ẩn bớt những gì vai trò không dùng.
 *
 * Thêm màn hình mới: viết hàm vXxx(el), thêm vào VIEWS và TABS.
 */
(() => {
'use strict';
const APP_VERSION = 'LED Factory 0.51';
const $ = s => document.querySelector(s);

// ---------- tiện ích giao diện ----------
// Ngôn ngữ: chữ hiện ra (con chữ, placeholder, title) đi qua T() -> tiếng Anh nếu đã chọn (js/i18n.js)
const T = s => (window.I18N ? I18N.t(s) : s);
const TR_ATTR = { placeholder: 1, title: 1, 'aria-label': 1, alt: 1 };
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : TR_ATTR[k] ? T(v) : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) el.append(c instanceof Node ? c : (typeof c === 'string' ? T(c) : String(c)));
  return el;
}
// tiền: tiếng Việt "1.250.000 đ", tiếng Anh "1,250,000 ₫"
const money = n => (window.I18N && I18N.lang === 'en') ? Math.round(n || 0).toLocaleString('en-US') + ' ₫' : (Math.round(n || 0)).toLocaleString('vi-VN') + ' đ';
const pad = n => String(n).padStart(2, '0');
const hm = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dmy = ms => { const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const dayLabel = ms => { const d = new Date(ms); return `${(window.I18N && I18N.wd(d.getDay())) || WD[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
const dayStart = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dateVal = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fromInputs = (date, time) => new Date(`${date}T${time || '00:00'}`).getTime();
const ROLE = { sysadmin: 'Quản trị hệ thống', chairman: 'Chủ tịch HĐQT', ceo: 'Giám đốc', owner: 'Quản lý', assistant: 'Trợ lý', store: 'Thủ kho', tech: 'Kỹ thuật', sales: 'Bán hàng' };
// 3 cấp quản trị đều toàn quyền (máy chủ kiểm tra); cấp thấp không cấp/sửa được tài khoản cấp cao hơn
const RANK = { sysadmin: 4, chairman: 3, ceo: 2, owner: 1 };   // sysadmin: chỉ cấp trên máy chủ, ẩn khỏi danh sách
// Trợ lý: nghiệp vụ như Quản lý (myRole = 'owner') nhưng không có phần quản trị (isAdmin = false)
const myRole = () => (S.me && (RANK[S.me.role] || S.me.role === 'assistant')) ? 'owner' : (S.me && S.me.role);
const isAdmin = () => !!(S.me && RANK[S.me.role]);
const myTabs = () => S.me && S.me.role === 'assistant' ? TABS.owner.filter(t => t !== 'staff') : TABS[myRole()];
const STATUS = { void: 'Đã hủy', done: 'Xong', cancelled: 'Đã hủy' };
const METHOD = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ' };
const chip = st => h('span', { class: 'chip ' + st }, STATUS[st] || st);

let toastTimer;
function toast(msg, bad) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, T(msg));
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), bad ? 4500 : 2200);
}
async function api(op, args, quiet) {
  try { return await Conn.request(op, args); }
  catch (e) { if (!quiet) toast(e.message, true); throw e; }
}
function sheet(title, body, actions) {
  const close = () => scrim.remove();
  const scrim = h('div', { class: 'scrim', onclick: e => { if (e.target === scrim) close(); } },
    h('div', { class: 'sheet' },
      h('div', { class: 'bar' }, h('h2', {}, title), h('button', { class: 'x', onclick: close, 'aria-label': 'Đóng' }, '✕')),
      body,
      actions && h('div', { class: 'row' }, actions)));
  document.body.append(scrim);
  const f = scrim.querySelector('input,select,textarea'); if (f && !('ontouchstart' in window)) f.focus();
  return close;
}
function field(label, input) { return h('label', { class: 'f' }, label, input); }

// Bỏ dấu tiếng Việt để tìm: "Nguyễn Lân" -> "nguyen lan"
const vn = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

// Ô chọn gõ để lọc (thay cho danh sách thả xuống dài). el.value = id đã chọn, el.text = chữ đang gõ.
function combo(items, label, selectedId, placeholder, onChange) {
  let value = selectedId || '';
  const cur = items.find(i => i.id === selectedId);
  const inp = h('input', { placeholder, value: cur ? label(cur) : '', autocomplete: 'off' });
  const box = h('div', { class: 'pick', hidden: true });
  const pick = i => { value = i ? i.id : ''; inp.value = i ? label(i) : ''; box.hidden = true; if (onChange) onChange(i); };
  const show = () => {
    const q = vn(inp.value), list = items.filter(i => !q || vn(label(i)).includes(q)).slice(0, 40);
    box.replaceChildren(...list.map(i => h('button', { type: 'button', onmousedown: e => e.preventDefault(), onclick: () => pick(i) }, label(i))));
    box.hidden = !list.length;
  };
  inp.addEventListener('focus', show);
  inp.addEventListener('input', () => { value = ''; if (onChange) onChange(null); show(); });
  inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
  const el = h('div', { class: 'combo' }, inp, box);
  Object.defineProperty(el, 'value', { get: () => value });
  Object.defineProperty(el, 'text', { get: () => inp.value.trim() });
  return el;
}

// Ảnh QR (thư viện qrcode-generator, chép sẵn trong lib/)
function qrImg(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return h('img', { src: q.createDataURL(8, 2), alt: text });
}
function busy(btn, p) { btn.disabled = true; return p.finally(() => { btn.disabled = false; }); }

// ---------- trạng thái app ----------
const S = { welcome: null, me: null, tab: null, products: [], staff: [], parts: null, suppliers: null, customers: null, view: null, viewTopic: null, log: [] };
Conn.on('log', l => { S.log.push(l); if (S.log.length > 200) S.log.shift(); });

const LOGO = () => h('img', { class: 'brandlogo', src: 'logo.png', alt: 'LED Factory' });
// Cờ chọn ngôn ngữ (thanh trên cùng + các màn hình trước khi đăng nhập); redraw = vẽ lại màn hình đang mở
function langFlags(redraw) {
  return h('div', { class: 'flags' }, ['vi', 'en'].map(l => h('button', {
    class: 'flag' + (I18N.lang === l ? ' on' : ''), title: l === 'vi' ? 'Tiếng Việt' : 'English', 'aria-label': l === 'vi' ? 'Tiếng Việt' : 'English',
    onclick: () => { if (I18N.lang !== l) { I18N.set(l); redraw(); } } }, h('img', { src: I18N.flag(l), alt: l.toUpperCase() }))));
}
const cornerFlags = redraw => h('div', { style: 'display:flex;justify-content:flex-end;margin:-6px -6px 4px 0' }, langFlags(redraw));

// ---------- màn hình: ghép máy ----------
function guessName() {
  const ua = navigator.userAgent;
  return T(/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Điện thoại Android' : /Windows/.test(ua) ? 'Máy tính Windows' : /Mac/.test(ua) ? 'Máy Mac' : 'Thiết bị');
}
// Mã ghép (theo máy chủ spa, 12/2026): 6 ký tự mã hệ thống + 20 ký tự bí mật (ghép kiểu 2: thêm khóa tạm ECDH).
// Trong link / QR thì để sau dấu # (trình duyệt không gửi phần này lên mạng). Mã kiểu cũ 12 ký tự không còn dùng được.
const codeFmt = c => [c.slice(0, 6), ...c.slice(6).match(/.{1,5}/g)].join('-');
function pairCodeFrom(txt) {
  const s = String(txt || '').trim();
  const m = /[?&#]ghep=([A-Za-z0-9-]+)/.exec(s);
  const c = (m ? m[1] : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 26 ? codeFmt(c) : null;
}
const pairLink = code => location.origin + location.pathname + '#ghep=' + code;
// link #ghep=… mở lại trong tab đang chạy app: chỉ phần sau # đổi nên trang không tải lại
window.addEventListener('hashchange', () => { if (/^#ghep=/.test(location.hash) && !Conn.hasIdentity()) screenPair(); });
function screenPair(msg) {
  const inLink = /[?&#]ghep=/.test(location.search + location.hash);
  const fromLink = inLink ? pairCodeFrom(location.search + location.hash) : null;
  if (inLink) { if (!fromLink) msg = msg || T('Mã trong link không còn dùng được. Hãy tạo mã mới.'); try { history.replaceState(null, '', location.pathname); } catch (e) {} }
  const code = h('input', { placeholder: 'XXXXXX-XXXXX-XXXXX-XXXXX-XXXXX', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', class: 'mono', maxlength: 40, value: fromLink || '' });
  const name = h('input', { value: guessName(), maxlength: 40 });
  const st = h('p', { class: 'small muted' }, msg || '');
  const btn = h('button', { class: 'btn' }, 'Ghép máy');
  const pairNow = () => {
    st.textContent = T('Đang tìm máy chủ và ghép máy…');
    busy(btn, Conn.pair(code.value, name.value.trim()).then(() => boot()).catch(e => { st.textContent = T(e.message); }));
  };
  btn.onclick = pairNow;
  code.addEventListener('keydown', e => { if (e.key === 'Enter') pairNow(); });
  $('#app').replaceChildren(h('div', { class: 'wrap center' }, h('div', { class: 'card', style: 'display:grid;gap:12px' },
    cornerFlags(() => screenPair(msg)), LOGO(), h('h1', {}, 'Ghép máy với hệ thống'),
    h('p', { class: 'muted small' }, 'Quét mã QR hoặc nhập mã ghép máy (26 ký tự) do quản trị tạo (Tài khoản → Điện thoại / máy tính), hoặc mã khởi tạo in trên cửa sổ máy chủ khi chạy lần đầu. Mỗi máy chỉ cần ghép một lần.'),
    h('button', { class: 'btn ghost', onclick: () => qrCamera('Quét mã ghép máy', txt => {
      const c = pairCodeFrom(txt);
      if (!c) return toast(/[?&#]ghep=/.test(txt) ? 'Mã kiểu cũ không còn dùng được. Hãy tạo mã mới.' : 'Không phải mã ghép máy', true);
      code.value = c; pairNow();
    }) }, '📷 Quét mã QR'),
    field('Mã ghép máy', code), field('Tên máy này', name), btn, st,
    h('p', { class: 'small muted' }, APP_VERSION))));
  if (fromLink) pairNow();
}

// ---------- màn hình: tạo quản trị / đăng nhập ----------
function screenSetup() {
  const un = h('input', { autocomplete: 'username', autocapitalize: 'none' }), dn = h('input', {}), pw = h('input', { type: 'password', autocomplete: 'new-password' }), pw2 = h('input', { type: 'password', autocomplete: 'new-password' });
  const btn = h('button', { class: 'btn' }, 'Tạo tài khoản quản trị');
  btn.onclick = () => {
    if (pw.value !== pw2.value) return toast('Hai lần nhập mật khẩu không khớp', true);
    busy(btn, api('auth.setup_owner', { username: un.value.trim(), display_name: dn.value.trim(), password: pw.value }).then(u => { S.me = u; toast('Đã tạo tài khoản quản trị'); screenMain(); }).catch(() => {}));
  };
  $('#app').replaceChildren(h('div', { class: 'wrap center', id: 'scr-setup' }, h('div', { class: 'card' },
    cornerFlags(screenSetup), LOGO(), h('h1', {}, 'Chào mừng!'), h('p', { class: 'muted small' }, 'Máy này được ghép bằng mã khởi tạo. Hãy tạo tài khoản quản trị: tài khoản có toàn quyền, dùng để thêm nhân viên, loại mạch, linh kiện và ghép các máy khác.'),
    field('Tên đăng nhập', un), field('Tên hiển thị', dn), field('Mật khẩu (ít nhất 6 ký tự)', pw), field('Nhập lại mật khẩu', pw2), btn)));
}
function screenLogin() {
  const un = h('input', { autocomplete: 'username', autocapitalize: 'none' }), pw = h('input', { type: 'password', autocomplete: 'current-password' });
  const btn = h('button', { class: 'btn' }, 'Đăng nhập');
  btn.onclick = () => busy(btn, api('auth.login', { username: un.value.trim(), password: pw.value }).then(u => { S.me = u; screenMain(); }).catch(() => {}));
  pw.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });
  $('#app').replaceChildren(h('div', { class: 'wrap center' }, h('div', { class: 'card' },
    cornerFlags(screenLogin), LOGO(), h('h1', {}, S.welcome ? S.welcome.spa_name : 'LED Factory'), h('p', { class: 'muted small' }, `Máy: ${S.welcome ? S.welcome.dev_name : ''}`),
    field('Tên đăng nhập', un), field('Mật khẩu', pw), btn,
    h('div', { class: 'row between' }, connBadge(), h('button', { class: 'btn ghost small', onclick: () => sheet('Kết nối', diagPanel()) }, 'Chẩn đoán')))));
}
function screenConnecting() {
  const d = Conn.diag();
  $('#app').replaceChildren(h('div', { class: 'wrap center' }, h('div', { class: 'card' },
    LOGO(), h('h2', {}, 'Đang kết nối tới máy chủ…'),
    h('p', { class: 'muted small', id: 'cstate' }, `Nội bộ: ${d.lan.state}`),
    h('div', { class: 'row' }, h('button', { class: 'btn ghost small', onclick: () => sheet('Kết nối', diagPanel()) }, 'Chẩn đoán'),
      h('button', { class: 'btn bad small', onclick: unpair }, 'Gỡ ghép máy')))));
}

// ---------- khung chính theo vai trò ----------
// ---------- khung chính theo vai trò ----------
// "Tạo mã" đặt ngay cạnh "Hệ thống" (yêu cầu): mục cuối trước Hệ thống
const TABS = {
  owner: ['production', 'keys', 'parts', 'purchases', 'sales', 'cash', 'reports', 'staff', 'system'],
  store: ['production', 'parts', 'purchases', 'system'],
  tech:  ['production', 'keys', 'parts', 'system'],
  sales: ['sales', 'keys', 'system'],
};
const TAB = {
  production: ['🛠', 'Sản xuất'], parts: ['🏬', 'Kho'], purchases: ['📥', 'Mua vào'], sales: ['🧾', 'Bán ra'],
  reports: ['📊', 'Thống kê'], cash: ['💵', 'Thu chi'], staff: ['👥', 'Tài khoản'], keys: ['🔑', 'Tạo mã'], system: ['⚙️', 'Hệ thống'],
};
function connBadge() {
  const d = Conn.diag();
  const b = h('span', { class: 'badge', id: 'cbadge', onclick: () => go('system') },
    h('span', { class: 'dot ' + (d.path || 'none') }), T(d.pathName) + (d.rtt != null ? ` · ${d.rtt} ms` : ''));
  return b;
}
// Mật khẩu tạm / mặc định: bắt đổi trước khi dùng app (máy chủ cũng chặn mọi thao tác khác)
function screenForceChange() {
  const o = h('input', { type: 'password', autocomplete: 'current-password' });
  const n = h('input', { type: 'password', autocomplete: 'new-password' }), n2 = h('input', { type: 'password', autocomplete: 'new-password' });
  const btn = h('button', { class: 'btn' }, 'Đổi mật khẩu');
  btn.onclick = () => {
    if (n.value.length < 6) return toast('Mật khẩu mới cần ít nhất 6 ký tự');
    if (n.value !== n2.value) return toast('Hai lần nhập mật khẩu mới không khớp');
    busy(btn, api('auth.change_password', { old: o.value, new: n.value })
      .then(() => { S.me.must_change = false; toast('Đã đổi mật khẩu'); screenMain(); }).catch(() => {}));
  };
  n2.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });
  $('#app').replaceChildren(h('div', { class: 'wrap center' }, h('div', { class: 'card' },
    LOGO(), h('h2', {}, `Chào ${S.me.display_name || S.me.username}`),
    h('p', { class: 'muted small' }, 'Bạn đang dùng mật khẩu tạm. Hãy đặt mật khẩu riêng của mình trước khi dùng app (ít nhất 6 ký tự, không ai khác biết).'),
    field('Mật khẩu hiện tại (mật khẩu tạm)', o), field('Mật khẩu mới', n), field('Nhập lại mật khẩu mới', n2), btn,
    h('button', { class: 'btn ghost', onclick: () => api('auth.logout').then(() => { S.me = null; screenLogin(); }).catch(() => {}) }, 'Đăng xuất'))));
}
function screenMain() {
  if (S.me && S.me.must_change) return screenForceChange();
  const tabs = myTabs() || ['system'];
  if (!tabs.includes(S.tab)) S.tab = tabs[0];
  $('#app').replaceChildren(
    h('header', { class: 'top' }, h('div', { class: 'in' },
      h('img', { class: 'hlogo', src: 'icon-192.png', alt: 'LED' }),
      h('div', { class: 'grow' }, h('div', { class: 'spa' }, S.welcome ? S.welcome.spa_name : 'LED Factory'),
        h('div', { class: 'who' }, `${S.me.display_name || S.me.username} · ${T(ROLE[S.me.role] || S.me.role)}`)),
      langFlags(screenMain),
      myRole() !== 'customer' && h('button', { class: 'hbtn', title: 'Tìm nhanh', 'aria-label': 'Tìm nhanh', onclick: quickSearch }, '🔍'),
      myRole() !== 'customer' && h('button', { class: 'hbtn', title: 'Quét mã', 'aria-label': 'Quét mã', onclick: scanSheet }, '📷'),
      myRole() !== 'customer' && h('button', { class: 'hbtn', title: 'Nhạc', 'aria-label': 'Nhạc', onclick: musicSheet }, '🎵'),
      connBadge())),
    h('div', { id: 'banner' }),
    h('main', { class: 'wrap', id: 'view' }),
    h('nav', { class: 'tabs' }, tabs.map(t => h('button', { class: t === S.tab ? 'on' : '', onclick: () => go(t) },
      h('span', { class: 'ic' }, TAB[t][0]), t === 'keys' && !can('keys.issue') ? 'Mạch' : TAB[t][1]))));
  loadCaches();
  go(S.tab);
}
function go(tab) {
  S.tab = tab;
  document.querySelectorAll('nav.tabs button').forEach((b, i) => b.classList.toggle('on', (myTabs() || [])[i] === tab));
  const el = $('#view');
  if (!el) return;
  el.replaceChildren(h('div', { class: 'empty' }, 'Đang tải…'));
  S.view = tab;
  (VIEWS[tab] || vSystem)(el).catch(e => { el.replaceChildren(h('div', { class: 'card' }, h('p', {}, 'Không tải được: ' + e.message), h('button', { class: 'btn ghost small', onclick: () => go(tab) }, 'Thử lại'))); });
}
async function loadCaches() {
  [S.products, S.staff] = await Promise.all([api('products.list', {}, true).catch(() => []), api('staff.list', {}, true).catch(() => [])]);
}
const TOPIC_VIEWS = { parts: ['parts'], purchases: ['purchases', 'reports', 'parts'], production: ['production', 'reports', 'parts'], boards: ['keys', 'parts'],
  sales: ['sales', 'reports', 'keys'], staff: ['staff'], cash: ['cash'] };
let refreshTimer;
Conn.on('event', topic => {
  if (topic === 'production' || topic === 'staff') loadCaches();
  if (topic === 'parts') S.parts = null;
  if (topic === 'purchases') S.suppliers = null;
  if (topic === 'sales') S.customers = null;
  if ((TOPIC_VIEWS[topic] || []).includes(S.view) && !document.querySelector('.scrim')) {
    clearTimeout(refreshTimer); refreshTimer = setTimeout(() => go(S.view), 300);
  }
});

function rangeOf(r) {
  const now = Date.now(), t0 = dayStart(now);
  if (r === 'today') return [t0, t0 + 86400000];
  if (r === '7d') return [t0 - 6 * 86400000, t0 + 86400000];
  const d = new Date(now); d.setDate(1); d.setHours(0, 0, 0, 0);
  if (r === 'lastmonth') { const e = d.getTime(); d.setMonth(d.getMonth() - 1); return [d.getTime(), e]; }
  if (r === 'year') { d.setMonth(0); return [d.getTime(), t0 + 86400000]; }
  if (r === 'all') return [0, t0 + 86400000];
  return [d.getTime(), t0 + 86400000];
}
const rangeSel = (val, onchange) => h('select', { onchange: e => onchange(e.target.value) },
  [['today', 'Hôm nay'], ['7d', '7 ngày'], ['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['year', 'Năm nay'], ['all', 'Tất cả']].map(([v, l]) => h('option', { value: v, selected: v === val }, l)));

// ======================================================================================================
// NGHIỆP VỤ SẢN XUẤT (thay các màn hình spa). Máy chủ: server/src/biz.inc
// ======================================================================================================
const num = v => +(+v || 0).toFixed(3);
const BSTATUS = { stock: 'Trong kho', sold: 'Đã bán', returned: 'Khách trả / bảo hành', scrap: 'Hủy' };
const WSTATUS = { plan: 'Kế hoạch', running: 'Đang làm', done: 'Xong', cancelled: 'Đã hủy' };
const PMOVE = { purchase: 'Nhập mua', production: 'Xuất sản xuất', return: 'Trả NCC / hủy nhập', out: 'Xuất khác', in: 'Nhập khác', adjust: 'Kiểm kê (±)' };
const bchip = st => h('span', { class: 'chip ' + st }, BSTATUS[st] || st);
const wchip = st => h('span', { class: 'chip ' + st }, WSTATUS[st] || st);
// Biểu tượng mạch (giống biểu tượng khách bên spa): mờ = chưa có mã · sáng = có mã trong kho ·
// sáng + vòng xanh phát sáng = đã bán còn bảo hành · vòng xám = hết bảo hành · viền đỏ = trả / bảo hành / hủy
const CHIP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="6" width="12" height="12" rx="1.5"/>' +
  '<rect x="9.5" y="9.5" width="5" height="5" fill="currentColor" stroke="none"/><path d="M9 2v4M12 2v4M15 2v4M9 18v4M12 18v4M15 18v4M2 9h4M2 12h4M2 15h4M18 9h4M18 12h4M18 15h4"/></svg>';
function boardState(b) {
  if (b.status === 'returned' || b.status === 'scrap') return 'bad';
  if (b.status === 'sold') return b.warranty_until && b.warranty_until < Date.now() ? 'sold exp' : 'sold';
  return (b.key_id || b.has_key || b.key_at) ? 'id' : '';
}
const BSTATE_T = { '': 'Chưa có mã (bán thành phẩm)', id: 'Có mã, trong kho', sold: 'Đã bán, còn bảo hành', 'sold exp': 'Đã bán, hết bảo hành', bad: 'Khách trả / bảo hành / hủy' };
function boardIcon(b, big) {
  const st = boardState(b);
  const s = h('span', { class: 'bic ' + st + (big ? ' big' : ''), title: BSTATE_T[st] });
  s.innerHTML = CHIP_SVG;
  return s;
}
const boardLegend = () => h('div', { class: 'bleg' }, Object.entries(BSTATE_T).map(([k, l]) => { const s = h('span', { class: 'bic ' + k }); s.innerHTML = CHIP_SVG; return h('span', {}, s, l); }));
const can = op => {   // ẩn nút theo vai trò (máy chủ vẫn kiểm tra lại)
  const r = myRole();
  const P = { store: ['parts.save', 'parts.move', 'suppliers.save', 'purchases.create', 'purchases.pay', 'wo.issue', 'parts.code_add', 'parts.import'],
    tech: ['bom.save', 'wo.save', 'wo.issue', 'wo.finish', 'boards.save', 'keys.issue', 'parts.import'],
    sales: ['customers.save', 'sales.create', 'sales.pay'] };
  return r === 'owner' || (P[r] || []).includes(op);
};
// UID: 24 hex, hiện dạng 8-8-8. Card FPGA R712: mã chip (DNA) 16 hex, hiện liền (vd 0340635851020738)
const uidFmt = u => String(u || '').replace(/(.{8})(.{8})(.{8})/, '$1-$2-$3');
const uidNorm = s => { const x = String(s || '').replace(/[-\s]/g, '').toUpperCase(); return /^([0-9A-F]{24}|[0-9A-F]{16})$/.test(x) ? x : null; };
const uidFind = s => { const t = String(s || ''), m = t.match(/([0-9A-Fa-f]{8})[-\s]?([0-9A-Fa-f]{8})[-\s]?([0-9A-Fa-f]{8})/); if (m) return (m[1] + m[2] + m[3]).toUpperCase();
  const d = t.match(/(?<![0-9A-Fa-f])([0-9A-Fa-f]{8})-?([0-9A-Fa-f]{8})(?![0-9A-Fa-f])/); return d ? (d[1] + d[2]).toUpperCase() : null; };
const isR712 = u => /^[0-9A-F]{16}$/.test(String(u || '').replace(/[-\s]/g, '').toUpperCase());
// trợ giúp LED Factory trên CHÍNH máy này (Windows): http://127.0.0.1:47815 (helper/src/usbuid.inc, r712.inc)
async function helperCall(path, body, ms) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms || 8000);
  try {
    const res = await fetch('http://127.0.0.1:47815' + path, body ? { method: 'POST', body: JSON.stringify(body), signal: ctl.signal, cache: 'no-store' } : { signal: ctl.signal, cache: 'no-store' });
    if (res.status === 404) throw new Error(T('Trợ giúp LED Factory trên máy này là bản cũ – cập nhật trợ giúp (bản 5 trở lên)'));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(T('Trợ giúp LED Factory không trả lời kịp'));
    if (e instanceof TypeError) throw new Error(T('Chưa chạy Trợ giúp LED Factory trên máy này (cần để nói chuyện với card qua dây mạng)'));
    throw e;
  } finally { clearTimeout(tm); }
}
async function refreshProducts() { S.products = await api('products.list', {}, true).catch(() => S.products || []); return S.products; }
const segBar = (cur, items, onpick, add) => h('div', { class: 'seg' },
  items.map(([k, l, n]) => h('button', { class: k === cur ? 'on' : '', onclick: () => onpick(k) }, l, n != null && h('span', { class: 'n' }, n))),
  add && h('button', { class: 'add', onclick: add[1] }, add[0]));
const kv = pairs => h('dl', { class: 'kv' }, pairs.filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v == null || v === '' ? '—' : v)]));
const grid = (...k) => h('div', { style: 'display:grid;gap:10px' }, ...k);
const two = (a, b) => h('div', { class: 'row' }, h('div', { class: 'grow' }, a), h('div', { class: 'grow' }, b));
const numIn = (v, step) => h('input', { type: 'number', step: step || 'any', inputmode: 'decimal', value: v ?? '' });
const ask = (q) => window.prompt(T(q));

// ---------- TẠO MÃ + MẠCH (trước là 2 tab) ----------
// 1. "Tạo mã mạch LED": ô UID (gõ / UID.TXT / bấm dòng ở mục 2) -> ký -> dòng "id" cho config.json
// 2. "Nhập UID (chưa tạo mã)" = mục Mạch cũ GIỮ NGUYÊN (tìm, lọc, in tem, + Thêm mạch, chi tiết / dòng đời);
//    bấm 1 mạch chưa có ID -> UID lên ô Tạo mã phía trên
let keyCtx = { product_id: '', work_order_id: '' };
// 2026-12-30: cỡ thẻ nhớ (G) trong mã ký, chỉ chủ chọn được, chỉ card firmware bản 13. Mặc định không có G = mã như cũ (card đã bán chỉ nhận mã này).
// KHÔNG nhớ lựa chọn: mỗi lần mở trang là "Không ghi cỡ thẻ".
const keyGbSel = () => isAdmin() ? h('select', { 'aria-label': 'Cỡ thẻ nhớ trong mã' }, h('option', { value: '' }, 'Không ghi cỡ thẻ (mã như cũ)'),
  ...[4, 8, 16, 32, 64, 128, 256, 512].map(g => h('option', { value: String(g) }, g + 'G'))) : null;
const keyHex = line => (String(line).match(/[0-9A-Fa-f]{128}(?:[0-9A-Fa-f]{2})?/) || [''])[0];
const keyGb = key => { const c = key && key.length === 130 ? parseInt(key.slice(128), 16) : 0; return c === 129 ? 256 : c === 130 ? 512 : c; };
const keyCheck = (key, gb) => { if (keyGb(key) !== (gb || 0)) throw new Error(T('Máy chủ này chưa ký được mã có cỡ thẻ nhớ, cần cập nhật máy chủ')); return key; };
async function vKeys(el) {
  const canIssue = can('keys.issue');
  const [st, wos] = await Promise.all([canIssue ? api('keys.status') : { ready: false }, canIssue ? api('wo.list', { open: 1 }).catch(() => []) : []]);
  await refreshProducts();
  const cards = [];
  const uid = h('input', { placeholder: '36FFDB05-30473036-33562443', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', class: 'mono' });
  const msg = h('p', { class: 'small muted' });
  const btn = h('button', { class: 'btn', disabled: true }, 'Tạo mã');
  const out = h('div', { style: 'display:grid;gap:10px' });
  const ck = () => { const ok = !!uidNorm(uid.value); btn.disabled = !ok || !st.ready; btn.style.opacity = btn.disabled ? 0.45 : 1; };
  let reloadList = () => {};
  // bấm 1 dòng "chưa tạo mã" -> UID lên ô Tạo mã
  const setUid = b => {
    uid.value = uidFmt(b.uid); msg.className = 'small'; msg.style.color = 'var(--ok)';
    msg.textContent = T('Đã đưa UID lên') + (b.product_code || b.wo_number ? ` (${[b.product_code, b.wo_number].filter(Boolean).join(' · ')})` : '') + T(' – bấm Tạo mã');
    ck(); uid.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (!('ontouchstart' in window)) uid.focus();
  };
  if (canIssue) {
    const prod = combo(S.products.filter(p => p.tracked !== 0), p => `${p.code ? p.code + ' · ' : ''}${p.name}`, keyCtx.product_id, 'Loại mạch (không bắt buộc)…', p => { keyCtx.product_id = p ? p.id : ''; });
    const wo = combo(wos, o => `${o.number} · ${o.product_name || ''} (${o.with_id ?? o.boards}/${o.qty_plan})`, keyCtx.work_order_id, 'Lệnh sản xuất (không bắt buộc)…', o => { keyCtx.work_order_id = o ? o.id : ''; });
    uid.addEventListener('input', ck);
    uid.addEventListener('keydown', e => { if (e.key === 'Enter' && !btn.disabled) btn.click(); });
    const readFile = f => { if (!f) return; const r = new FileReader(); r.onload = () => {
      const u = uidFind(r.result);
      if (u) { uid.value = uidFmt(u); msg.className = 'small'; msg.style.color = 'var(--ok)'; msg.textContent = T('Đã lấy UID từ ') + f.name + T(' – bấm Tạo mã'); }
      else { msg.className = 'small'; msg.style.color = 'var(--bad)'; msg.textContent = T('Không tìm thấy UID (24 ký tự hex) trong ') + f.name; }
      ck(); }; r.readAsText(f); };
    const fileIn = h('input', { type: 'file', accept: '.txt,.TXT,text/plain', style: 'display:none', onchange: e => { readFile(e.target.files[0]); e.target.value = ''; } });
    // "Quét UID": tìm UID.TXT ở thư mục gốc ổ USB.
    //  - app mở trên chính máy chủ: máy chủ tự quét mọi ổ USB (usb.scan_uid)
    //  - Chrome / Edge máy tính khác: chọn ổ USB 1 lần (trình duyệt nhớ chỗ cho lần sau)
    const say = (ok, text) => { msg.className = 'small'; msg.style.color = `var(--${ok ? 'ok' : 'bad'})`; msg.textContent = text; };
    const useText = (text, src) => {
      const u = uidFind(text);
      if (u) { uid.value = uidFmt(u); say(true, T('Đã lấy UID từ ') + src + T(' – bấm Tạo mã')); }
      else say(false, T('Không tìm thấy UID (24 ký tự hex) trong ') + src);
      ck();
    };
    const useFound = (found, none) => {
      const f = (found || []).filter(x => uidFind(x.text));
      if (f.length === 1) return useText(f[0].text, `${f[0].drive}\\UID.TXT`);
      if (f.length > 1) {
        let close;
        close = sheet('Chọn ổ USB', h('div', { style: 'display:grid;gap:8px' }, f.map(x => h('button', { class: 'btn ghost', onclick: () => { close(); useText(x.text, `${x.drive}\\UID.TXT`); } },
          `${x.drive} ${x.label || ''} · ${uidFmt(uidFind(x.text))}`))));
        return;
      }
      say(false, T(none));
    };
    // "Lưu vào thiết bị": ghi mã vào "id" trong config.json của ổ USB có UID.TXT TRÙNG UID (không ghi nhầm mạch)
    //  1. trợ giúp trên máy này  2. máy chủ (app mở trên máy chủ)  3. ổ đã chọn bằng trình duyệt (Chrome / Edge)
    let lastDir = null;
    const sameUid = (a, b) => !!a && !!b && String(a).replace(/-/g, '').toUpperCase() === String(b).replace(/-/g, '').toUpperCase();
    const putId = (text, key) => /"id"\s*:\s*"[^"]*"/.test(text) ? text.replace(/("id"\s*:\s*")[^"]*(")/, `$1${key}$2`)
      : text.replace('{', `{${text.includes('\r\n') ? '\r\n' : '\n'}  "id": "${key}",`);
    const saveToDevice = async (uidv, key) => {
      let why = '';
      if (/Windows/.test(navigator.userAgent)) {
        try {
          const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
          const res = await fetch('http://127.0.0.1:47815/id', { method: 'POST', body: JSON.stringify({ uid: uidv, id: key }), signal: ctl.signal, cache: 'no-store' });
          clearTimeout(tm);
          if (res.ok) { const j = await res.json(); if (j.ok) return j.drive; why = j.why; }
        } catch (e) {}
      }
      try { return (await api('usb.write_id', { uid: uidv, id: key }, true)).drive; } catch (e) { why = why || e.message; }
      if (lastDir) {
        if ((await lastDir.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error(T('Cần cho phép ghi vào ổ USB'));
        let uidTxt = null, cfg = null;
        for await (const [name, hd] of lastDir.entries()) {
          if (hd.kind !== 'file') continue;
          if (name.toUpperCase() === 'UID.TXT') uidTxt = hd;
          if (name.toLowerCase() === 'config.json') cfg = hd;
        }
        if (uidTxt && cfg && sameUid(uidFind(await (await uidTxt.getFile()).text()), uidv)) {
          const text = await (await cfg.getFile()).text(), wr = await cfg.createWritable();
          await wr.write(putId(text, key)); await wr.close();
          return lastDir.name;
        }
      }
      throw new Error(why || T('Không thấy ổ USB của mạch này (cắm mạch vào máy đang mở app)'));
    };
    const scanUsb = async () => {
      // 1. Trợ giúp LED Factory đang chạy trên CHÍNH máy này (Windows): quét mọi ổ USB của máy này
      if (/Windows/.test(navigator.userAgent)) {
        try {
          const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 2000);
          const res = await fetch('http://127.0.0.1:47815/uid', { signal: ctl.signal, cache: 'no-store' });
          clearTimeout(tm);
          if (res.ok) return useFound((await res.json()).found, 'Không thấy UID.TXT ở thư mục gốc ổ USB nào của máy này');
        } catch (e) {}
      }
      // 2. App mở trên chính máy chủ: máy chủ quét
      let r = null;
      try { r = await api('usb.scan_uid', {}, true); } catch (e) {}
      if (r && r.local) return useFound(r.found, 'Không thấy UID.TXT ở thư mục gốc ổ USB nào của máy chủ');
      if (!window.showDirectoryPicker) return say(false, T('Máy này không quét được ổ USB: mở app trên máy chủ hoặc dùng Chrome / Edge trên máy tính, hoặc bấm Chọn UID.TXT'));
      try {
        const dir = await window.showDirectoryPicker({ id: 'lf-uid-usb', mode: 'read' });
        lastDir = dir;
        for await (const [name, hd] of dir.entries())
          if (hd.kind === 'file' && name.toUpperCase() === 'UID.TXT') return useText(await (await hd.getFile()).text(), `${dir.name}\\${name}`);
        say(false, T('Không có UID.TXT ở thư mục gốc của ') + dir.name);
      } catch (e) {
        if (e.name === 'AbortError') return;
        // trình duyệt không cho chọn cả ổ đĩa -> chọn thẳng file (vẫn nhớ chỗ cho lần sau)
        try {
          const [fh] = await window.showOpenFilePicker({ id: 'lf-uid-file', types: [{ description: 'UID.TXT', accept: { 'text/plain': ['.txt'] } }] });
          const file = await fh.getFile();
          useText(await file.text(), file.name);
        } catch (e2) { if (e2.name !== 'AbortError') say(false, e2.message); }
      }
    };
    const scanBtn = h('button', { class: 'btn ghost small', onclick: () => busy(scanBtn, scanUsb()) }, '🔍 Quét UID');
    const dz = h('div', { class: 'row dz' }, h('div', { class: 'grow' }, uid), scanBtn, h('label', { class: 'btn ghost small' }, 'Chọn UID.TXT', fileIn));
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => readFile(e.dataTransfer.files[0]));
    const gbSel = keyGbSel();
    btn.onclick = () => busy(btn, api('keys.issue', { uid: uid.value, ...keyCtx, ...(gbSel && gbSel.value ? { gb: +gbSel.value } : {}) }).then(r => {
      const b = r.board || {};
      try { keyCheck(keyHex(r.line), gbSel && +gbSel.value); } catch (e) { return toast(e.message, true); }
      const line = h('div', { class: 'idline' }, r.line);
      const copy = h('button', { class: 'btn' }, 'Sao chép');
      copy.onclick = () => { (navigator.clipboard ? navigator.clipboard.writeText(r.line) : Promise.reject()).then(() => { copy.textContent = T('Đã sao chép'); })
        .catch(() => { const s = window.getSelection(), rg = document.createRange(); rg.selectNodeContents(line); s.removeAllRanges(); s.addRange(rg); try { document.execCommand('copy'); copy.textContent = T('Đã sao chép'); } catch (e) {} }); };
      const key = keyHex(r.line);
      const r712 = r.kind === 'r712';
      const saveMsg = h('p', { class: 'small' });
      const save = h('button', { class: 'btn ghost', onclick: () => busy(save, (r712 ? r712Write(r.uid, key).then(c => T('Card số ') + c + T(' (mã chip ') + r.uid + T(') đã kích hoạt'))
        : saveToDevice(r.uid, key).then(drv => T('Đã lưu mã vào config.json trên ổ ') + drv + T(' – Eject (Safely Remove) ổ rồi rút / cắm lại mạch'))).then(text => {
        saveMsg.style.color = 'var(--ok)';
        saveMsg.textContent = text;
        save.textContent = T('✓ Đã lưu vào thiết bị');
      }).catch(e => { saveMsg.style.color = 'var(--bad)'; saveMsg.textContent = e.message; })) }, r712 ? '📡 Ghi vào card (qua dây mạng)' : '💾 Lưu vào thiết bị');
      if (!key) save.disabled = true;
      if (keyGb(key)) { save.disabled = true; saveMsg.textContent = T('Mã có cỡ thẻ: bấm Sao chép rồi gửi cho xưởng, hoặc ghi qua máy có RT Videos ở mục Card R712 bên dưới.'); }
      out.replaceChildren(h('div', { class: 'card' },
        h('div', { class: 'row' }, boardIcon(b), h('p', { style: 'color:var(--' + (r.again ? 'muted' : 'ok') + ')' }, r.again ? `Mạch ĐÃ CÓ MÃ (tạo ${b.key_at ? dmy(b.key_at) : ''}) – tạo lại mã, không tính mạch mới` : 'Mạch MỚI – đã vào Thành phẩm')),
        h('div', { class: 'mono' }, (r712 ? T('Card R712 · mã chip ') : 'UID ') + uidFmt(r.uid) + (keyGb(key) ? ' · ' + T('thẻ nhớ') + ' ' + keyGb(key) + 'G' : '')),
        h('p', { class: 'small muted' }, r712 ? 'Mã kích hoạt (ghi bằng nút "Ghi vào card", hoặc gửi cho xưởng dùng kich_hoat.bat):' : 'Dán dòng dưới vào config.json trên ổ CONFIG của mạch (thay dòng "id" cũ):'), line,
        h('div', { class: 'row' }, copy, h('button', { class: 'btn ghost', onclick: () => printLabels([b]) }, '🏷 In tem QR'), h('button', { class: 'btn ghost', onclick: () => boardDetail(r.uid) }, 'Chi tiết mạch'), save),
        saveMsg));
      uid.value = ''; msg.textContent = ''; ck(); reloadList();
    }).catch(() => {}));
    cards.push(h('div', { class: 'card' }, h('h2', {}, 'Tạo mã mạch LED'),
      // từng mảnh là 1 con chữ riêng -> h() dịch từng mảnh (tên máy chủ giữ nguyên)
      !st.ready && h('div', { class: 'banner' }, 'Máy chủ', ' "', document.createTextNode(st.server || ''), '" ', 'không tạo được mã:', ' ', st.why || '', ' ',
        'Cài khóa riêng lên máy chủ này (giống key server: %LOCALAPPDATA%\\KeyServer\\ed25519_private.key) hoặc dùng máy chủ khác có khóa.'),
      two(field('Loại mạch', prod), field('Lệnh sản xuất', wo)),
      field('UID (24 ký tự hex) – gõ, chọn / kéo thả file UID.TXT, hoặc bấm 1 mạch chưa có mã ở mục bên dưới. Card R712: mã chip 16 ký tự hex', dz), gbSel && field('Cỡ thẻ nhớ trong mã (chỉ card firmware mới)', gbSel), msg, btn), out);
  }
  // CARD FPGA R712: đọc mã chip (DNA) qua dây mạng và ghi mã kích hoạt - cần Trợ giúp LED Factory (bản 5+) và Npcap trên máy này
  if (canIssue) cards.push(reqCard());
  cards.push(r712Card(canIssue, st, () => reloadList()));
  // phan Mach (giu nguyen noi dung): bam mach CHUA co ID -> UID len o Lay ID; mach da co ID -> chi tiet
  const list = boardsCard(canIssue ? setUid : null);
  reloadList = list.load;
  cards.push(list.card);
  el.replaceChildren(...cards);
  ck(); await list.load();
}

// ---------- CARD FPGA R712: mã chip (DNA) + mã kích hoạt ----------
// Trợ giúp trên máy này nói chuyện với card qua dây mạng (giống LED MPlayer): card sát máy tính là số 1, rồi 2, 3…
// Mã = chữ ký Ed25519 của "R712" + mã chip (máy chủ ký, cùng khóa với mạch pixel). Mã chỉ chạy trên đúng chip của nó.
async function r712Write(dna, key) {
  const j = await helperCall('/r712/key', { dna, id: key }, 60000);   // card kiểm mã vài giây trước khi trả lời
  if (!j.ok) throw new Error(j.why || T('Không ghi được mã'));
  return j.card;
}
// đồng bộ khung hình giữa các card (firmware có lệnh C0 1C; card cũ / helper cũ: không có dòng này)
function r712SyncLine(c) {
  const y = c.sync;
  if (y === undefined) return null;
  if (!y) return h('div', { class: 's small muted' }, T('Đồng bộ khung hình: firmware này chưa có'));
  const role = y.master ? T('CHỦ (card đầu chuỗi, phát nhịp)') : y.locked ? T('con, ĐÃ KHÓA theo card trước') : T('con, CHƯA khóa');
  const el = h('div', { class: 's small' }, `${T('Đồng bộ')}: ${role} · ${T('gửi nhịp ra cổng')} ${y.out_port}` +
    (y.master ? ` · ${T('đã gửi')} ${y.sent}` : ` · ${T('nhịp đã dùng')} ${y.used}, ${T('thiếu nhịp')} ${y.no_marker}, ${T('chờ')} ${y.wait_us} µs`));
  el.style.color = `var(--${y.master || y.locked ? 'ok' : 'bad'})`;
  return el;
}
// Đọc / ghi card: qua Trợ giúp trên máy đang mở app, hoặc qua một máy chủ có card cắm dây mạng (Pi: thẳng cổng mạng;
// PC chủ: Trợ giúp trên PC đó). Lựa chọn nhớ trên thiết bị này.
let kyGo = null;   // 2026-12-21: mở trang Tạo mã để ký cho máy RT Videos đang xin ký (id)
let r712Src = (() => { try { return localStorage.getItem('lf-r712-src') || ''; } catch (e) { return ''; } })();
// loại card: r712 (R712 / Q1-Pro, ký "R712"+DNA) hoặc e120 (ký "E120"+DNA). Nhớ trên thiết bị này.
let r712Kind = (() => { try { return localStorage.getItem('lf-r712-kind') || 'r712'; } catch (e) { return 'r712'; } })();
// GHI FIRMWARE 0 qua mạch nạp ESP32 (JTAG): máy chủ cấp phiếu ký bằng khóa bản quyền (chỉ khi khóa đang mở),
// Trợ giúp LED Factory trên máy này kiểm phiếu rồi điều khiển mạch nạp (mạch nạp giữ sẵn file: trùng thì ghi luôn).
const FW0_SLOTS = { r712: [['r712', 'R712 – firmware gốc (flash 0)'], ['r712_upd', 'R712 – bản update (0x200000)']], q1: [['q1', 'Q1-Pro – firmware gốc (flash 0)'], ['q1_upd', 'Q1-Pro – bản update (0x200000)']],
  e120: [['e120_2', 'E120 – golden (0x200000)'], ['e120_0', 'E120 – bản chạy (flash 0)']] };
let fw0Esp = (() => { try { return localStorage.getItem('lf-fw0-esp') || '192.168.1.11'; } catch (e) { return '192.168.1.11'; } })();
function fw0Box(canIssue) {
  const msg = h('p', { class: 'small muted' }, T('Cắm mạch nạp ESP32 vào cổng JTAG của card (cổng 0: R712 / Q1, cổng 1: E120), máy này cùng Wi-Fi với mạch nạp.'));
  const say = (ok, t) => { msg.className = 'small'; msg.style.color = ok == null ? 'var(--muted)' : `var(--${ok ? 'ok' : 'bad'})`; msg.textContent = t; };
  const typ = h('select', { 'aria-label': 'Loại card' }, h('option', { value: 'r712' }, 'R712'), h('option', { value: 'q1' }, 'Q1-Pro'), h('option', { value: 'e120' }, 'E120'));
  typ.value = localStorage.getItem('lf-fw0-typ') || 'r712';
  const esp = h('input', { value: fw0Esp, style: 'width:9em', 'aria-label': 'Địa chỉ mạch nạp' });
  esp.onchange = () => { fw0Esp = esp.value.trim(); try { localStorage.setItem('lf-fw0-esp', fw0Esp); } catch (e) {} };
  const tat = h('input', { type: 'checkbox', checked: true });
  const files = h('div', { class: 'small muted' });
  const btns = h('div', { class: 'row' });
  let lib = null;
  const draw = () => {
    try { localStorage.setItem('lf-fw0-typ', typ.value); } catch (e) {}
    const sl = FW0_SLOTS[typ.value];
    files.textContent = !lib ? '' : sl.map(([k, l]) => { const f = (lib.slots || []).find(x => x.slot === k) || {};
      return `${l}: ${f.name ? f.name + ' (' + Math.round(f.size / 1024) + ' KB)' : (f.why || T('chưa có file'))}`; }).join(' · ');
    btns.replaceChildren(...sl.map(([k, l]) => {
      const b = h('button', { class: 'btn' }, '⚡ ' + T('Ghi') + ' ' + l);
      const f = lib && (lib.slots || []).find(x => x.slot === k);
      b.disabled = !canIssue || !lib || !lib.bq_open || !f || !f.name;
      b.onclick = () => busy(b, run(k, l));
      return b;
    }));
    if (lib && !lib.bq_open) say(false, T('Khóa bản quyền trên máy chủ đang ĐÓNG: quản lý mở khóa (Hệ thống → 🔑 Khóa trên USB) thì mới ghi firmware 0 được.'));
  };
  const load = () => api('fw0.list', {}, true).then(j => { lib = j; draw(); }).catch(e => say(false, e.message));
  typ.onchange = draw;
  const run = async (slot, label) => {
    if (!confirm(T('Ghi') + ' ' + label + ' ' + T('vào card qua JTAG? Firmware cũ ở vùng đó bị thay.'))) return;
    say(null, T('Xin phiếu ghi từ máy chủ…'));
    const t = await api('fw0.ticket', { slot, data: 1 });
    say(null, T('Gửi cho Trợ giúp LED Factory…'));
    const j = await helperCall('/fw0', { p: t.p, sig: t.sig, data: t.data, esp: esp.value.trim(), tat: tat.checked ? 1 : 0 }, 60000);
    if (!j.ok) throw new Error(j.why || T('Trợ giúp từ chối'));
    for (;;) {
      await new Promise(r => setTimeout(r, 1000));
      const s = await helperCall('/fw0', null, 8000);
      say(s.busy ? null : s.ok === 1, s.step || '');
      if (!s.busy) { if (s.ok === 1) toast(T('Đã ghi firmware 0: ') + t.name); return; }
    }
  };
  load();
  return h('div', {}, h('h3', {}, T('Ghi firmware 0 qua JTAG (mạch nạp ESP32)')),
    h('div', { class: 'row' }, h('span', { class: 'small muted' }, T('Loại card')), typ, h('span', { class: 'small muted' }, T('Mạch nạp')), esp,
      h('label', { class: 'small' }, tat, ' ' + T('tắt tự nạp RAM của mạch nạp (card chạy flash)')),
      h('button', { class: 'btn ghost small', title: T('Tải lại'), onclick: load }, '🔄')),
    files, btns, msg);
}
// Lệnh từ xa (2026-12-20): máy chủ gửi phiếu ghi firmware 0 cho RT Videos ở máy thợ; RT Videos tải file, kiểm chữ ký rồi điều
// khiển mạch nạp ESP32 cùng mạng với máy đó. Kết quả về "Kết quả gần đây" (fw0_res).
function rtvFw0Box(d) {
  const msg = h('p', { class: 'small muted' }, T('Mạch nạp ESP32 phải cùng mạng với máy RT Videos này và đã cắm vào cổng JTAG của card (cổng 0: R712 / Q1, cổng 1: E120). Không hỏi người ở máy, chỉ báo cho họ.'));
  const say = (ok, t) => { msg.className = 'small'; msg.style.color = ok == null ? 'var(--muted)' : `var(--${ok ? 'ok' : 'bad'})`; msg.textContent = t; };
  const sel = h('select', { 'aria-label': 'Firmware 0' });
  const esp = h('input', { placeholder: T('để trống = địa chỉ máy đó dùng lần trước'), style: 'width:16em', 'aria-label': 'Địa chỉ mạch nạp' });
  const tat = h('input', { type: 'checkbox', checked: true });
  const go_ = h('button', { class: 'btn bad small', disabled: true }, '⚡ ' + T('Ghi firmware 0'));
  let lib = null;
  const draw = () => {
    const all = [].concat(...Object.values(FW0_SLOTS));
    sel.replaceChildren(...all.map(([k, l]) => { const f = (lib.slots || []).find(x => x.slot === k) || {};
      return h('option', { value: k, disabled: !f.name }, `${l}: ${f.name ? f.name + ' (' + Math.round(f.size / 1024) + ' KB)' : (f.why || T('chưa có file'))}`); }));
    const first = all.find(([k]) => ((lib.slots || []).find(x => x.slot === k) || {}).name);
    if (first) sel.value = first[0];
    go_.disabled = !lib.bq_open || !first;
    if (!lib.bq_open) say(false, T('Khóa bản quyền trên máy chủ đang ĐÓNG: mở khóa (Hệ thống → 🔑 Khóa trên USB) thì mới ghi được.'));
  };
  api('fw0.list', {}, true).then(j => { lib = j; draw(); }).catch(e => say(false, e.message));
  go_.onclick = () => {
    const label = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : sel.value;
    if (!window.confirm(T(`Ghi "${label}" vào card ở máy "${d.name}" qua JTAG? Firmware cũ ở vùng đó bị thay.`))) return;
    const last = async () => { const j = await api('rtvideo.list', {}, true).catch(() => null);
      const me = j && (j.apps || []).find(x => x.id === d.id);
      return ((me && (me.state || {}).log) || []).filter(x => x.type === 'fw0').sort((a, b) => b.t - a.t)[0]; };
    busy(go_, (async () => {
      const t0 = ((await last()) || { t: 0 }).t;     // giờ máy chủ: chỉ nhận kết quả mới hơn lần trước
      const r = await api('rtvideo.fw0', { id: d.id, slot: sel.value, esp: esp.value.trim(), tat: tat.checked ? 1 : 0 });
      say(null, T('Đã gửi lệnh, chờ máy RT Videos tải file và ghi (thường 20–60 giây)…'));
      for (let i = 0; i < 200; i++) {
        await new Promise(res => setTimeout(res, 3000));
        const l = await last();
        if (l && l.t <= t0) continue;
        if (l) { say(!!l.ok, l.msg); if (l.ok) toast(T('Đã ghi firmware 0')); return; }
      }
      say(false, T('Quá 10 phút chưa thấy kết quả – xem nhật ký máy RT Videos (rid ') + r.rid + ')');
    })()).catch(e => say(false, e.message));
  };
  return field('Ghi firmware 0 qua JTAG (mạch nạp ESP32 ở máy này)', h('div', { style: 'display:grid;gap:6px' }, sel,
    h('div', { class: 'row' }, h('span', { class: 'small muted' }, T('Mạch nạp')), esp),
    h('label', { class: 'small' }, tat, ' ' + T('tắt tự nạp RAM của mạch nạp (card chạy flash)')),
    go_, msg));
}
// ---------- DANH SÁCH XIN KÝ MÃ CARD (2026-12-31, máy chủ: keyreq.inc) ----------
// Xưởng: chọn máy RT Videos -> đọc card (dây mạng) -> chọn G từng card -> thêm vào danh sách -> gửi. Chủ: xem tổng, sửa G / bỏ dòng, ký cả
// danh sách một lần, không cần cắm card. Xưởng: cắm card nào thì tìm đúng mã theo mã chip mà ghi; hoặc tải tệp mã cho chỗ không có mạng.
// Mã chip + loại card do máy đọc (máy chủ nhớ lần đọc), không gõ tay. Luôn phải chọn G.
const KR_KIND = { q1: 'Q1-Pro', r712: 'R712', e120: 'E120' }, KR_G = [4, 8, 16, 32, 64, 128, 256, 512];
let krKeep = null;                                     // giữ nguyên khung khi trang tự tải lại (đang đọc / ghi dở không mất)
// Tệp .xlsx 1 trang, tạo ngay tại chỗ (zip không nén, không thư viện). cols = [[tên, độ rộng]…]; ô: số | Date | chữ (luôn là ô kiểu CHỮ)
function xlsxBlob(name, cols, rows) {
  const enc = new TextEncoder(), X = 'http://schemas.openxmlformats.org/', head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const esc = v => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ref = (c, r) => String.fromCharCode(65 + c) + r;                       // tối đa 26 cột
  const cell = (v, c, r) => v === '' || v == null || v === 0 ? '' : typeof v === 'number' ? `<c r="${ref(c, r)}"><v>${v}</v></c>`
    : v instanceof Date ? `<c r="${ref(c, r)}" s="3"><v>${(v.getTime() - v.getTimezoneOffset() * 60000) / 86400000 + 25569}</v></c>`
    : `<c r="${ref(c, r)}" s="${r === 1 ? 1 : 2}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  const line = (a, r) => `<row r="${r}">${a.map((v, c) => cell(v, c, r)).join('')}</row>`;
  const files = [
    ['[Content_Types].xml', `<Types xmlns="${X}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      ['workbook.xml|sheet.main', 'worksheets/sheet1.xml|worksheet', 'styles.xml|styles'].map(p => p.split('|')).map(([p, t]) => `<Override PartName="/xl/${p}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${t}+xml"/>`).join('') + '</Types>'],
    ['_rels/.rels', `<Relationships xmlns="${X}package/2006/relationships"><Relationship Id="rId1" Type="${X}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<workbook xmlns="${X}spreadsheetml/2006/main" xmlns:r="${X}officeDocument/2006/relationships"><sheets><sheet name="${esc(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${X}package/2006/relationships"><Relationship Id="rId1" Type="${X}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${X}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<styleSheet xmlns="${X}spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>'],
    ['xl/worksheets/sheet1.xml', `<worksheet xmlns="${X}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>` +
      cols.map(([, w], i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + `</cols><sheetData>${line(cols.map(c => c[0]), 1)}${rows.map((a, i) => line(a, i + 2)).join('')}</sheetData></worksheet>`]];
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
  const le = (...a) => { const d = new DataView(new ArrayBuffer(a.reduce((n, [s]) => n + s, 0))); let o = 0; for (const [s, v] of a) { if (s === 2) d.setUint16(o, v, true); else d.setUint32(o, v, true); o += s; } return new Uint8Array(d.buffer); };
  const D = new Date(), dd = (D.getFullYear() - 1980) << 9 | (D.getMonth() + 1) << 5 | D.getDate(), out = [], dir = []; let pos = 0, dirLen = 0;
  for (const [n, body] of files) {
    const nb = enc.encode(n), b = enc.encode(head + body), mid = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, dd], [4, crc(b)], [4, b.length], [4, b.length], [2, nb.length], [2, 0]];
    const lh = le([4, 0x04034b50], ...mid), ch = le([4, 0x02014b50], [2, 20], ...mid, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]);
    out.push(lh, nb, b); dir.push(ch, nb); pos += lh.length + nb.length + b.length; dirLen += ch.length + nb.length;
  }
  return new Blob([...out, ...dir, le([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, dirLen], [4, pos], [2, 0])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
async function rtvMang(id, args, ms) {
  const r = await api('rtvideo.jtag', { id, esp: 'mang', ...args }, true), t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await new Promise(res => setTimeout(res, 800));
    const j = await api('rtvideo.jtag_res', { rid: r.rid }, true).catch(() => null);
    if (j && !j.wait) { let o; try { o = JSON.parse(j.body); } catch (e) { throw new Error(T('Máy RT Videos trả kết quả lạ')); } return o; }
  }
  throw new Error(T('Máy RT Videos chưa trả lời (app tắt / mất mạng?)'));
}
function reqCard() {
  const who = (S.me && S.me.id) + '|' + I18N.lang;
  if (krKeep && krKeep.who === who) { krKeep.load(); return krKeep.el; }
  let found = [], data = { rows: [] }, errs = {}, working = false;
  const msg = h('p', { class: 'small muted' }, 'Card nối dây mạng vào máy chạy RT Videos, đã Tìm card. Chọn máy đó rồi bấm Đọc card.');
  const say = (ok, t) => { msg.className = 'small'; msg.style.color = `var(--${ok ? 'ok' : 'bad'})`; msg.textContent = T(t); };
  const src = h('select', { 'aria-label': 'Máy RT Videos' });
  const gSel = (v, on) => { const s = h('select', { 'aria-label': 'Cỡ thẻ nhớ', style: 'width:auto', onchange: e => on(+e.target.value) },
    h('option', { value: '' }, 'Chọn G'), ...KR_G.map(g => h('option', { value: String(g) }, g + 'G'))); s.value = v ? String(v) : ''; return s; };
  const box = h('div', { style: 'display:grid;gap:6px' }), lists = h('div', { style: 'display:grid;gap:12px' });
  const stTxt = c => !c.licensed ? T('chưa ký') : c.gb > 0 ? T('đã ký') + ' ' + c.gb + 'G' : T('mã cũ không giới hạn');
  const noAsk = c => c.hong ? T('bản chạy hỏng, cần nạp lại firmware rồi mới xin ký') : c.type === undefined ? T('RT Videos ở máy này là bản cũ: cập nhật bản 12 trở lên')
    : c.gb === undefined ? T('firmware card cũ, chưa nhận mã có cỡ thẻ: nạp firmware mới trước') : !KR_KIND[c.type] ? T('chưa rõ loại card: không cho vào danh sách')
    : !c.same ? T('đọc mã chip hai lần ra khác nhau: đọc lại') : '';
  const drawFound = () => {
    const ok = found.filter(c => !noAsk(c));
    box.replaceChildren(...found.map(c => h('div', { class: 'row', style: 'align-items:center;flex-wrap:wrap' },
      h('span', { class: 'grow' }, h('b', {}, '#' + c.id + ' ' + (KR_KIND[c.type] || '?')), ' ', h('span', { class: 'mono small' }, c.dna), h('span', { class: 'small muted' }, ' · ' + stTxt(c)),
        noAsk(c) && h('div', { class: 'small', style: 'color:var(--bad)' }, noAsk(c))),
      !noAsk(c) && gSel(c.want, g => { c.want = g; drawFound(); }))));
    if (ok.length) box.append(h('div', { class: 'row', style: 'align-items:center' },
      ok.length > 1 && h('span', { class: 'small muted' }, 'Đặt tất cả'), ok.length > 1 && gSel(0, g => { ok.forEach(c => { c.want = g; }); drawFound(); }),
      h('button', { class: 'btn small', disabled: !ok.some(c => c.want), onclick: e => {
        const it = ok.filter(c => c.want).map(c => ({ dna: c.dna, gb: c.want }));
        busy(e.target, api('keys.req_add', { items: it }, true)).then(r => { say(true, T('Đã thêm vào danh sách') + ': ' + r.n + ' card'); found = found.filter(c => !c.want); drawFound(); return load(); }).catch(x => say(false, x.message));
      } }, T('Thêm vào danh sách') + ' (' + ok.filter(c => c.want).length + ')')));
  };
  const readCards = async () => {
    if (!src.value) throw new Error(T('Chưa có máy RT Videos nào đang bật'));
    const j = await rtvMang(src.value, { act: 'mdoc' }, 90000);
    if (!j || !j.ok) throw new Error((j && j.why) || T('Không đọc được card'));
    return j.cards || [];
  };
  const lock = async f => { if (working) return; working = true; bRead.disabled = bWrite.disabled = src.disabled = true; try { await f(); } catch (e) { say(false, e.message); } finally { working = false; bRead.disabled = bWrite.disabled = src.disabled = false; } };
  const bRead = h('button', { class: 'btn small', onclick: () => lock(async () => { say(true, T('Đang đọc card…')); found = await readCards(); drawFound(); say(true, T('Đã đọc') + ' ' + found.length + ' card'); await load(); }) }, 'Đọc card');
  // ghi: máy tự tìm mã theo mã chip; card tự kiểm rồi báo lại số G, máy chủ đánh dấu "đã ghi" khi đúng
  const bWrite = h('button', { class: 'btn ghost small', onclick: () => lock(async () => {
    say(true, T('Đang đọc card…'));
    const cs = await readCards(); await load();
    const todo = [], res = [];
    for (const c of cs) {
      const k = data.rows.filter(x => x.key && x.uid === c.dna).sort((a, b) => b.signed_at - a.signed_at)[0];
      if (!k) res.push('#' + c.id + ' ' + T('chưa có mã đã ký'));
      else if (c.licensed && c.gb === k.key_gb) res.push('#' + c.id + ' ' + T('đã có đúng mã') + ' ' + c.gb + 'G');
      else todo.push([c, k]);
    }
    if (todo.length && !window.confirm(T('Ghi mã vào các card này?') + '\n' + todo.map(([c, k]) => `#${c.id} ${KR_KIND[k.kind]} ${c.dna}: ${k.key_gb}G (${T('trên card')}: ${stTxt(c)})`).join('\n'))) { say(false, T('Chưa ghi gì')); return; }
    let bad = 0;
    for (const [c, k] of todo) {
      say(true, T('Đang ghi card') + ' #' + c.id + '…');
      let j; try { j = await rtvMang(src.value, { act: 'mghi', dna: c.dna, key: k.key }, 90000); } catch (e) { j = { ok: false, why: e.message }; }
      if (!j.ok) { bad++; res.push('#' + c.id + ' ' + T('LỖI') + ': ' + (j.why || '?')); continue; }
      res.push('#' + c.id + ' ' + T('đã ghi') + ' ' + k.key_gb + 'G' + (j.sec > 0 && j.sec * 9 / 8 < k.key_gb * 1953125 ? ' (' + T('thẻ thật chỉ khoảng') + ' ' + Math.round(j.sec * 512 / 1e9) + 'G)' : ''));
    }
    await load(); say(!bad, res.join(' · ') || T('Không thấy card nào'));
  }) }, 'Ghi mã cho card đang cắm');
  const warns = x => {
    const w = [];
    if (errs[x.id]) w.push(errs[x.id]);
    if (x.key) { if (x.key_gb !== x.gb) w.push(T('Mã đã ký là') + ' ' + x.key_gb + 'G, ' + T('xưởng xin') + ' ' + x.gb + 'G'); return w; }
    if (x.dup) w.push(T('Trùng mã chip với dòng khác') + ' (' + x.dup + ')');
    if (x.prev === 0) w.push(T('Card đã có mã cũ không giới hạn: mã mới sẽ giới hạn lại')); else if (x.prev > 0) w.push(T('Đã ký trước đó') + ': ' + x.prev + 'G' + (x.prev > x.gb ? ', ' + T('lần này NHỎ hơn') : ''));
    if (x.small) w.push(T('Thẻ thật nhỏ hơn số G') + ' (' + T('khoảng') + ' ' + Math.round(x.real_sec * 512 / 1e9) + 'G)');
    return w;
  };
  const del = x => { if (window.confirm(T('Bỏ dòng này khỏi danh sách?') + '\n' + KR_KIND[x.kind] + ' ' + x.uid)) api('keys.req_del', { id: x.id }).then(load).catch(() => {}); };
  const line = (x, edit) => h('div', { class: 'row', style: 'align-items:center;flex-wrap:wrap' },
    h('span', { class: 'grow' }, h('b', {}, KR_KIND[x.kind] || x.kind), ' ', h('span', { class: 'mono small' }, x.uid),
      warns(x).map(t => h('div', { class: 'small', style: 'color:var(--bad)' }, '⚠ ' + t))),
    edit ? gSel(x.gb, g => { if (!g) return drawLists(); api('keys.req_save', { id: x.id, gb: g }).then(load).catch(load); }) : h('b', {}, (x.key ? x.key_gb : x.gb) + 'G'),
    (!x.key || data.can_sign) && h('button', { class: 'btn ghost small', 'aria-label': 'Bỏ dòng', onclick: () => del(x) }, '✕'));
  const totals = rows => { const m = new Map(); rows.forEach(x => { const k = KR_KIND[x.kind] + ' ' + x.gb + 'G'; m.set(k, (m.get(k) || 0) + 1); }); return [...m.keys()].sort().map(k => k + ' × ' + m.get(k)); };
  const part = (title, rows, edit, ...more) => rows.length ? h('div', { style: 'display:grid;gap:6px' }, h('b', {}, T(title) + ' (' + rows.length + ')'), ...rows.map(x => line(x, edit)), ...more) : null;
  const sign = async e => {
    const rows = data.rows.filter(x => x.sent_at && !x.key), nw = rows.filter(x => warns(x).length).length;
    if (!window.confirm(T('Ký cả danh sách') + ': ' + rows.length + ' card\n' + totals(rows).join('\n') + (nw ? '\n\n⚠ ' + nw + ' ' + T('dòng có cảnh báo') : ''))) return;
    errs = {};
    try {
      const r = await busy(e.target, api('keys.req_sign', { rows: rows.map(x => ({ id: x.id, uid: x.uid, kind: x.kind, gb: x.gb })) }, true));
      r.rows.filter(x => !x.ok).forEach(x => { errs[x.id] = T('Chưa ký') + ': ' + T(x.why); });
      say(!r.failed, T('Đã ký') + ' ' + r.signed + ' card' + (r.failed ? ', ' + r.failed + ' ' + T('dòng chưa ký được (xem từng dòng)') : ''));
    } catch (x) { say(false, x.message); }
    load();
  };
  // tệp mã (2026-12-31): .txt cho RT Videos "Ghi mã card từ tệp" (định dạng cố định), Excel để lưu sổ. 1 chip 1 dòng: mã ký gần nhất
  const newest = rows => { const by = new Map(); rows.forEach(x => { const o = by.get(x.uid); if (!o || x.signed_at > o.signed_at) by.set(x.uid, x); }); return [...by.values()]; };
  const saveBlob = (blob, ext) => {
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: 'ma-card-' + new Date().toISOString().slice(0, 10) + ext });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const saveTxt = rows => saveBlob(new Blob(['# LED Factory: loai;ma chip;G;ma\r\n' + newest(rows).map(x => [KR_KIND[x.kind].toUpperCase(), x.uid, x.key_gb, x.key].join(';')).join('\r\n') + '\r\n'], { type: 'text/plain' }), '.txt');
  const saveXlsx = rows => saveBlob(xlsxBlob('Ma card', [['STT', 5], ['Loại card', 10], ['Mã chip', 20], ['Cỡ thẻ (G)', 10], ['Mã ký', 60], ['Xưởng', 14], ['Người gửi', 22], ['Giờ gửi', 17], ['Giờ ký', 17], ['Giờ ghi', 17]].map(([t, w]) => [T(t), w]),
    newest(rows).map((x, i) => [i + 1, KR_KIND[x.kind], x.uid, x.key_gb, x.key, x.xuong || '', x.by_name || '', x.sent_at && new Date(x.sent_at), x.signed_at && new Date(x.signed_at), x.written_at && new Date(x.written_at)])), '.xlsx');
  const saveRow = rows => h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { class: 'btn ghost small', onclick: () => saveTxt(rows) }, 'Tải tệp .txt (để ghi card)'), h('button', { class: 'btn ghost small', onclick: () => saveXlsx(rows) }, 'Tải Excel (lưu sổ)'));
  const drawLists = () => {
    const R = data.rows, draft = R.filter(x => !x.sent_at && !x.key), wait = R.filter(x => x.sent_at && !x.key), done = R.filter(x => x.key && !x.written_at), old = R.filter(x => x.written_at);
    const by = new Map(); wait.forEach(x => { const k = [x.xuong ? T('Xưởng') + ' ' + x.xuong : '', x.by_name || '', hm(x.sent_at) + ' ' + dmy(x.sent_at)].filter(Boolean).join(' · '); if (!by.has(k)) by.set(k, []); by.get(k).push(x); });
    lists.replaceChildren(...[
      part('Chưa gửi', draft, true, h('button', { class: 'btn small', onclick: e => busy(e.target, api('keys.req_send')).then(r => { say(true, T('Đã gửi xin ký') + ' ' + r.n + ' card'); return load(); }).catch(() => {}) }, T('Gửi xin ký') + ' (' + draft.length + ')')),
      wait.length ? h('div', { style: 'display:grid;gap:8px' }, h('b', {}, T('Chờ quản lý ký') + ' (' + wait.length + ')'), h('div', { class: 'small' }, totals(wait).join(' · ')),
        ...[...by].map(([k, rows]) => h('div', { style: 'display:grid;gap:6px' }, h('div', { class: 'small muted' }, k), ...rows.map(x => line(x, true)))),
        data.can_sign && !data.ready && h('p', { class: 'small', style: 'color:var(--bad)' }, data.why),
        data.can_sign && h('button', { class: 'btn', disabled: !data.ready, onclick: sign }, T('Ký cả danh sách') + ' (' + wait.length + ')')) : null,
      part('Đã ký, chưa ghi vào card', done, false, saveRow(done),
        h('p', { class: 'small muted' }, 'Ở máy không có mạng: tải tệp .txt, mở RT Videos bản 12, bấm Ctrl+I, chọn Ghi mã card từ tệp.')),
      old.length ? h('details', {}, h('summary', {}, T('Đã ghi, 30 ngày gần đây') + ' (' + old.length + ')'), h('div', { style: 'display:grid;gap:6px' }, ...old.map(x => h('div', { class: 'small' }, `${KR_KIND[x.kind]} `, h('span', { class: 'mono' }, x.uid), ` ${x.key_gb}G · ${dmy(x.written_at)}`)), saveRow(old))) : null,
      R.length ? null : h('div', { class: 'small muted' }, 'Danh sách đang trống.')].filter(Boolean));
  };
  const load = async () => {
    const [d, rv] = await Promise.all([api('keys.req_list', {}, true).catch(e => ({ err: e.message })), working ? null : api('rtvideo.list', {}, true).catch(() => null)]);
    if (d.err) { lists.replaceChildren(h('p', { class: 'small muted' }, T('Chưa tải được danh sách') + ': ' + T(d.err))); return; }
    data = d; drawLists();
    if (rv) { const v = src.value; src.replaceChildren(...(rv.apps || []).filter(m => !m.guest && m.online).map(m => h('option', { value: m.id }, m.name + (m.xuong ? ' · ' + m.xuong : '')))); if ([...src.options].some(o => o.value === v)) src.value = v;
      if (!src.options.length) src.append(h('option', { value: '' }, 'Không có máy nào đang bật')); }
  };
  const el = h('div', { class: 'card' }, h('h3', {}, 'Danh sách xin ký mã card'), h('div', { class: 'row', style: 'flex-wrap:wrap;align-items:center' }, src, bRead, bWrite), msg, box, lists);
  krKeep = { who, el, load }; load();
  return el;
}
function r712Card(canIssue, st, reload) {
  const HINT_HERE = 'Cắm dây mạng từ máy này vào cổng VÀO của card đầu tiên, bật nguồn card, tắt LED MPlayer, rồi bấm Đọc mã chip.';
  const HINT_SRV = 'Card cắm dây mạng vào máy chủ đã chọn (Pi: cổng mạng dây của Pi) – điện thoại ở đâu cũng đọc / ghi được.';
  const msg = h('p', { class: 'small muted' }, HINT_HERE);
  const HINT_JTAG = 'Mạch nạp ESP32 cắm vào cổng JTAG của card (2 cổng như nhau, mạch nạp tự nhận R712 / Q1 / E120), máy này cùng Wi-Fi với mạch nạp, hoặc cắm dây USB rồi gõ cổng (vd COM11) vào ô địa chỉ mạch nạp. Card khởi động lại mỗi lần đọc / ghi (vài giây).';
  // kích hoạt qua JTAG (RT Videos ↔ mạch nạp ESP32), 2026-12-20: mạch nạp tự dò chip ở cả 2 cổng
  const JT = '@jtag';
  // 2026-12-20: điện thoại bắt Wi-Fi riêng của mạch nạp (https://192.168.4.1, chứng chỉ ký bằng chứng chỉ gốc LED Factory),
  // xin mã từ máy chủ qua 4G rồi gọi thẳng mạch nạp – dùng ngoài hiện trường, không cần máy tính.
  const AP = '@espap';
  const HINT_AP = 'Gọi thẳng mạch nạp qua Wi-Fi: ngoài hiện trường điện thoại bắt Wi-Fi AL-LINK của mạch nạp (địa chỉ 192.168.4.1, Internet đi qua 4G); ở xưởng máy tính / điện thoại cùng mạng với mạch nạp thì gõ địa chỉ của mạch nạp trong mạng đó (vd 192.168.1.11). Cần cài & bật tin cậy chứng chỉ gốc LED Factory. Mạch nạp tự nhận R712 / Q1 / E120 ở 2 cổng JTAG.';
  const apAddr = h('input', { value: (() => { try { return localStorage.getItem('lf-espap') || '192.168.4.1'; } catch (e) { return '192.168.4.1'; } })(),
    style: 'width:9em', 'aria-label': 'Địa chỉ mạch nạp' });
  apAddr.onchange = () => { try { localStorage.setItem('lf-espap', apAddr.value.trim()); } catch (e) {} };
  const apRow = h('div', { class: 'row' }, h('span', { class: 'small muted' }, T('Địa chỉ mạch nạp')), apAddr);
  // 2026-12-20: điện thoại thợ chưa có chứng chỉ gốc → tải ngay từ mạch nạp; ghi firmware ngoài hiện trường = trang /nap của mạch nạp
  const apHref = p => 'http://' + (apAddr.value.trim() || '192.168.4.1') + p;
  const apCa = h('a', { target: '_blank', rel: 'noopener' }, T('tải chứng chỉ gốc từ mạch nạp'));
  const apNapA = h('a', { target: '_blank', rel: 'noopener' }, '');
  const apHelp = h('div', { class: 'small muted', style: 'display:grid;gap:4px' },
    h('div', {}, T('Lần đầu trên điện thoại này (báo "không gọi được mạch nạp" / "kết nối không riêng tư"): đang bắt Wi-Fi mạch nạp, '), apCa,
      T(' → Cài đặt → Đã tải về hồ sơ → Cài đặt → Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng nhận → bật "LED Factory - chung chi goc mang noi bo".')),
    h('div', {}, T('Hoặc mở trang nạp của mạch nạp: '), apNapA));
  const apNapBox = h('div', { style: 'display:grid;gap:6px;margin:6px 0' });
  const fwWrap = h('div', {});
  const apLinks = () => { apCa.href = apHref('/ca.crt'); apNapA.href = apHref('/nap'); apNapA.textContent = apHref('/nap'); };
  apAddr.addEventListener('input', apLinks);
  // 2026-12-21: điện thoại / máy tính bảng không chạy được Trợ giúp LED Factory -> 2 mục dùng Trợ giúp để mờ (vẫn hiện để biết có tính năng)
  const noHelper = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const pcOnly = noHelper ? { disabled: true } : {}, pcTag = noHelper ? ' ' + T('(chỉ trên máy tính)') : '';
  const src = h('select', { 'aria-label': 'Đọc card qua' }, h('option', { value: '', ...pcOnly }, T('Máy đang mở app (Trợ giúp LED Factory)') + pcTag),
    h('option', { value: JT, ...pcOnly }, T('Mạch nạp ESP32 qua JTAG (máy này)') + pcTag),
    h('option', { value: AP }, T('Mạch nạp ESP32 qua Wi-Fi (gọi thẳng)')));
  // 2026-12-20: máy RT Videos (qua máy chủ): "@rtv:<id>" – đọc / ký / nạp qua mạch nạp ESP32 cùng mạng với máy đó
  const RV = '@rtv:';
  const isRv = () => src.value.startsWith(RV);
  const HINT_RV = 'Lệnh đi qua máy chủ tới RT Videos ở máy đã chọn. Qua mạch nạp: RT Videos tự tìm mạch nạp ESP32 (dây USB vào máy đó, hoặc cùng Wi-Fi; lần đầu dò mạng mất vài giây). Qua dây mạng: card nối dây mạng vào máy đó, RT Videos đã Tìm card. Nạp firmware cần khóa bản quyền trên máy chủ đang mở.';
  // 2026-12-21: chọn kiểu nối, RT Videos ở máy đó tự dò mạch nạp (USB: các cổng COM; Wi-Fi: địa chỉ lần trước, allink.local, quét mạng)
  const rvSaved = (() => { try { return localStorage.getItem('lf-rtv-esp') || ''; } catch (e) { return ''; } })();
  const rvMode = h('select', { 'aria-label': 'Mạch nạp ở máy đó' },
    h('option', { value: 'auto' }, T('Tự dò (USB trước, rồi Wi-Fi)')), h('option', { value: 'usb' }, T('Chỉ qua dây USB')),
    h('option', { value: 'wifi' }, T('Chỉ qua Wi-Fi')), h('option', { value: 'mang' }, T('Card trên dây mạng (không qua mạch nạp)')), h('option', { value: 'tay' }, T('Gõ địa chỉ…')));
  const rvAddr = h('input', { placeholder: T('vd 192.168.1.11 hoặc COM11'), style: 'width:11em', 'aria-label': 'Địa chỉ mạch nạp' });
  const rvUsed = h('span', { class: 'small muted' });
  if (['', 'auto', 'usb', 'wifi', 'mang'].includes(rvSaved)) rvMode.value = rvSaved || 'auto'; else { rvMode.value = 'tay'; rvAddr.value = rvSaved; }
  const rvShow = () => { rvAddr.style.display = rvMode.value === 'tay' ? '' : 'none'; };
  const rvSave = () => { rvShow(); try { localStorage.setItem('lf-rtv-esp', rvMode.value === 'tay' ? rvAddr.value.trim() : rvMode.value); } catch (e) {} };
  rvMode.onchange = () => { rvSave(); found = []; draw(); apNapDraw(); }; rvAddr.onchange = rvSave; rvShow();
  const rvMang = () => isRv() && rvMode.value === 'mang';     // 2026-12-21: đọc / ghi mã qua dây mạng nối chuỗi card của máy đó
  const rvEsp = { get value() { return rvMode.value === 'tay' ? rvAddr.value : rvMode.value; } };
  const rvRow = h('div', { class: 'row' }, h('span', { class: 'small muted' }, T('Mạch nạp ở máy đó')), rvMode, rvAddr, rvUsed);
  const rvCall = async (args, ms) => {
    const r = await api('rtvideo.jtag', { id: src.value.slice(RV.length), esp: rvEsp.value.trim(), ...args });
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      await new Promise(res => setTimeout(res, 800));
      const j = await api('rtvideo.jtag_res', { rid: r.rid }, true).catch(() => null);
      if (j && !j.wait) {
        let o;
        try { o = JSON.parse(j.body); } catch (e) { throw new Error(T('Máy RT Videos trả kết quả lạ')); }
        if (o && o.esp) rvUsed.textContent = '→ ' + (o.esp === 'mang' ? T('dây mạng') : /^COM/i.test(o.esp) ? T('USB') + ' ' + o.esp : T('Wi-Fi') + ' ' + o.esp);
        return o;
      }
    }
    throw new Error(T('Máy RT Videos chưa trả lời (app tắt / mất mạng?)'));
  };
  const hint = () => { msg.className = 'small muted'; msg.style.color = ''; apRow.style.display = src.value === AP ? '' : 'none';
    rvRow.style.display = isRv() ? '' : 'none'; apHelp.style.display = src.value === AP ? '' : 'none';
    apNapBox.style.display = src.value === AP || isRv() ? '' : 'none'; fwWrap.style.display = src.value === AP || isRv() ? 'none' : ''; apLinks();
    msg.textContent = T(src.value === AP ? HINT_AP : isRv() ? HINT_RV : src.value === JT ? HINT_JTAG : src.value ? HINT_SRV : HINT_HERE); };
  src.addEventListener('change', () => { r712Src = src.value; try { localStorage.setItem('lf-r712-src', r712Src); } catch (e) {} found = []; draw(); hint(); apNapDraw(); });
  const apCall = async (path, method, ms) => {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch('https://' + apAddr.value.trim() + path, { method, cache: 'no-store', signal: ctl.signal });
      return await r.json();
    } catch (e) {
      throw new Error(T('Không gọi được mạch nạp ở https://') + apAddr.value.trim() + T(' – điện thoại đã bắt Wi-Fi của mạch nạp chưa? Chứng chỉ gốc LED Factory đã cài và bật tin cậy chưa?'));
    } finally { clearTimeout(tm); }
  };
  const LIC_PUB = 'd99046b8843ee3cac0a12dbc526f875a1c3d240c93f39bcc098ae9cb14c9d8b0';
  const hexU8 = x => Uint8Array.from((x.match(/../g) || []).map(b => parseInt(b, 16)));
  const edOk = async (sigHex, m) => {      // Ed25519 trong trình duyệt (Safari 17+, Chrome 113+); không có → null
    try {
      const k = await crypto.subtle.importKey('raw', hexU8(LIC_PUB), { name: 'Ed25519' }, false, ['verify']);
      return await crypto.subtle.verify({ name: 'Ed25519' }, k, hexU8(sigHex), new TextEncoder().encode(m));
    } catch (e) { return null; }
  };
  const apScan = async () => {
    const j = await apCall('/lic/doc', 'GET', 70000);
    if (!j.ok) return { ok: false, why: j.res || T('Mạch nạp không thấy card') };
    const cards = [];
    for (const c of j.cards || []) {
      const rec = String(c.rec || '');
      let lic = false;
      if (c.ok && rec.startsWith('4C494332')) {
        const v = await edOk(rec.slice(8, 136), (c.kind === 'E120' ? 'E120' : 'R712') + c.dna);
        lic = v === null ? 'unk' : v;
      }
      cards.push({ id: c.port, port: c.port, kind: c.kind, dna: c.dna, same: !!c.same, licensed: lic === true, recUnk: lic === 'unk', res: c.res });
    }
    return { ok: true, cards, adapter: T('mạch nạp ESP32 (Wi-Fi riêng)') };
  };
  // chọn lại nguồn đã lưu; trên điện thoại nếu đang là mục mờ thì lấy mục dùng được đầu tiên (ưu tiên máy RT Videos đang bật)
  const pickSrc = () => {
    src.value = r712Src; if (src.value !== r712Src) src.value = '';
    const o = src.selectedOptions[0];
    if (o && o.disabled) {
      const ok = [...src.options].filter(x => !x.disabled), rv = ok.find(x => x.value.startsWith(RV) && !x.textContent.endsWith(T('(đang tắt)')));
      if (ok.length) src.value = (rv || ok[0]).value;
    }
  };
  // 2026-12-21: máy RT Videos xin ký mã card (thợ bấm Ctrl+I → Xin ký mã card ở máy đó)
  const kyBox = h('div', {});
  const kyStart = m => {
    const ky = (m.state || {}).ky || {};
    if (m.guest) return say(false, T('Máy') + ' ' + m.name + ': ' + T('app khách chưa duyệt – vào mục RT Videos, bấm vào máy, so mã xác nhận rồi Duyệt trước, sau đó mới ký được'));
    if (!m.online) return say(false, T('Máy') + ' ' + m.name + ' ' + T('đang tắt / mất mạng'));
    r712Src = RV + m.id; try { localStorage.setItem('lf-r712-src', r712Src); } catch (e) {}
    src.value = r712Src;
    rvMode.value = ky.via === 'mang' ? 'mang' : 'auto'; rvSave();
    found = []; draw(); hint();
    read.click();
  };
  const kyDraw = apps => {
    const req = (apps || []).filter(m => (m.state || {}).ky);
    kyBox.replaceChildren(...req.map(m => {
      const ky = m.state.ky, cards = ky.cards || [];
      return h('div', { class: 'card', style: 'border-color:var(--warn, #c80);margin:6px 0' },
        h('b', {}, `🔑 ${T('Máy')} ${m.name} ${T('xin ký')} ${cards.length} card · ${hm(ky.at)}`, m.guest ? ' · ' + T('khách chưa duyệt') : '', m.online ? '' : ' · ' + T('đang tắt')),
        h('div', { class: 'small muted' }, (ky.via === 'mang' ? T('Qua dây mạng') : T('Qua mạch nạp') + ' ' + (ky.via || '')) + (m.xuong ? ' · ' + T('Xưởng') + ' ' + m.xuong : '')),
        h('div', { class: 'small mono' }, cards.map(c => (c.kind ? T('Cổng') + ' ' + c.port + ' ' + c.kind : '#' + c.id) + ' ' + c.dna + (c.licensed ? ' ✓' : '')).join(' · ')),
        h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => kyStart(m) }, T('Ký cho máy này')),
          h('button', { class: 'btn ghost small', onclick: () => api('rtvideo.ky_done', { id: m.id }).then(() => loadSrc()).catch(e => say(false, e.message)) }, T('Bỏ yêu cầu'))));
    }));
    if (kyGo) { const m = req.find(x => x.id === kyGo) || (apps || []).find(x => x.id === kyGo); kyGo = null; if (m) kyStart(m); }
  };
  const loadSrc = () => Promise.all([api('r712.where', {}, true).catch(() => []), api('rtvideo.list', {}, true).catch(() => null)]).then(([list, rv]) => {
    const o0 = src.options[0], o1 = src.options[1], o2 = src.options[2];
    src.replaceChildren(o0, o1, o2, ...(Array.isArray(list) ? list : []).map(m => h('option', { value: m.id, selected: m.id === r712Src },
      T('Máy chủ') + ': ' + m.name + (m.link === false ? ' ' + T('(cổng mạng dây chưa cắm)') : ''))),
      ...(() => {      // 2026-12-21: máy RT Videos gom theo xưởng
        const apps = ((rv && rv.apps) || []).filter(m => !m.guest), by = new Map();
        for (const m of apps) { const k = m.xuong || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
        const opt = m => h('option', { value: RV + m.id, selected: RV + m.id === r712Src },
          T('Máy') + ' ' + m.name + ' – ' + T('mạch nạp ESP32 (qua máy chủ)') + (m.online ? '' : ' ' + T('(đang tắt)')));
        return [...by.keys()].sort((a, b) => (!a) - (!b) || a.localeCompare(b, 'vi'))
          .map(k => h('optgroup', { label: k ? T('Xưởng') + ' ' + k : T('Chưa xếp xưởng') }, by.get(k).map(opt)));
      })());
    pickSrc();
    hint(); apNapDraw();
    kyDraw((rv && rv.apps) || []);
  }).catch(() => {});
  pickSrc();
  hint();
  loadSrc();
  addEventListener('lf-ky', function f() { if (!kyBox.isConnected) return removeEventListener('lf-ky', f); loadSrc(); });
  const scan = () => src.value === AP ? apScan() : isRv() ? rvCall({ act: rvMang() ? 'mdoc' : 'doc' }, 90000) : src.value === JT ? helperCall('/jtag', { esp: fw0Esp }, 70000)
    : src.value ? Conn.request('r712.scan', { srv: src.value }, 60000) : helperCall('/r712', null, 20000);
  const write = async (dna, key) => {
    if (src.value === AP) {
      const c = found.find(x => x.dna === dna) || {};
      const j = await apCall(`/lic/ghi?port=${c.port}&dna=${dna}&key=${key}`, 'POST', 60000);
      if (!j || !j.ok) throw new Error((j && j.res) || T('Ghi mã thất bại'));
      return c.port;
    }
    if (isRv()) {
      const c = found.find(x => x.dna === dna) || {};
      const j = await rvCall(rvMang() ? { act: 'mghi', dna, key } : { act: 'ghi', port: c.port, dna, key }, 90000);
      if (!j || !j.ok) throw new Error((j && (j.why || j.res)) || T('Ghi mã thất bại'));
      await api('rtvideo.ky_done', { id: src.value.slice(RV.length), dna }, true).catch(() => {});   // bỏ card này khỏi yêu cầu xin ký
      dispatchEvent(new Event('lf-ky'));   // trang có thể đã dựng lại lúc cấp mã → báo khung xin ký đang hiện tải lại
      return rvMang() ? j.card : c.port;
    }
    if (src.value === JT) {
      const c = found.find(x => x.dna === dna) || {};
      const j = await helperCall('/jtag/key', { esp: fw0Esp, port: c.port, dna, id: key }, 45000);
      if (!j || !j.ok) throw new Error((j && j.why) || T('Ghi mã thất bại'));
      return j.card;
    }
    if (!src.value) return r712Write(dna, key);
    const j = await Conn.request('r712.write', { srv: src.value, dna, id: key }, 100000);
    if (!j || !j.ok) throw new Error((j && j.why) || T('Ghi mã thất bại'));
    return j.card;
  };
  const kind = h('select', { 'aria-label': 'Loại card để ký mã' }, h('option', { value: 'r712' }, 'R712 / Q1-Pro'), h('option', { value: 'e120' }, 'E120'));
  kind.value = r712Kind;
  kind.onchange = () => { r712Kind = kind.value; try { localStorage.setItem('lf-r712-kind', r712Kind); } catch (e) {} };
  const gbSel = keyGbSel();
  const box = h('div', { class: 'list' });
  const say = (ok, text) => { msg.className = 'small'; msg.style.color = `var(--${ok ? 'ok' : 'bad'})`; msg.textContent = text; };
  let found = [];
  const issue = async (c, rowMsg, b) => {
    const gb = gbSel && gbSel.value ? +gbSel.value : 0;
    // mã có cỡ thẻ chỉ ghi được qua dây mạng bằng app RT Videos ; Trợ giúp LED Factory và mạch nạp ESP32 chưa ghi được
    if (gb && !rvMang()) throw new Error(T('Mã có cỡ thẻ nhớ chỉ ghi được qua dây mạng bằng app RT Videos: ở "Đọc card qua" chọn máy RT Videos, rồi chọn "Card trên dây mạng (không qua mạch nạp)".'));
    const r = await api('keys.issue', { uid: c.dna, kind: rvMang() ? (c.type ? (c.type === 'e120' ? 'e120' : 'r712') : kind.value) : src.value === JT || src.value === AP || isRv() ? (c.kind === 'E120' ? 'e120' : 'r712') : kind.value, ...keyCtx, ...(gb ? { gb } : {}) });
    const key = keyCheck(keyHex(r.line), gb);
    if (!key) throw new Error(T('Máy chủ không trả mã'));
    rowMsg.style.color = 'var(--muted)'; rowMsg.textContent = T('Đang ghi, card kiểm mã vài giây…');
    const cid = await write(c.dna, key);
    c.licensed = true; if (gb) c.gb = gb;
    rowMsg.style.color = 'var(--ok)'; rowMsg.textContent = c.kind ? '✓ ' + T('Cổng') + ' ' + c.port + ' · ' + c.kind + ' ' + T('đã kích hoạt') : T('✓ Card số ') + cid + T(' đã kích hoạt');
    if (b) { b.textContent = T('✓ Đã kích hoạt'); b.disabled = true; }
    reload();
  };
  const draw = () => box.replaceChildren(...(found.length ? found.map(c => {
    const rowMsg = h('div', { class: 's' }, !c.same ? T('Đọc mã chip không ổn định – không cấp mã') : c.licensed ? T('Đã kích hoạt') + (c.gb ? ` · ${T('thẻ nhớ')} ${c.gb}G` : '') :
      c.recUnk ? T('Có mã trên card (trình duyệt này không kiểm được chữ ký)') : c.bit0 ? T('CHƯA kích hoạt – JTAG không đọc được bit cuối mã chip R712: đọc card này qua mạng (RT Videos) một lần để cấp mã') : T('CHƯA kích hoạt (khung đỏ)'));
    rowMsg.style.color = `var(--${!c.same ? 'bad' : c.licensed ? 'ok' : 'bad'})`;
    const b = h('button', { class: 'btn small' + (c.licensed ? ' ghost' : '') }, c.licensed ? 'Cấp lại & ghi' : 'Cấp & ghi mã');
    b.disabled = !canIssue || !st.ready || !c.same || (c.bit0 && !c.licensed);
    b.onclick = e => { e.stopPropagation(); busy(b, issue(c, rowMsg, b).catch(er => { rowMsg.style.color = 'var(--bad)'; rowMsg.textContent = er.message; })); };
    const copyDna = h('button', { class: 'btn ghost small', title: T('Sao chép mã chip') }, '⧉');
    copyDna.onclick = e => { e.stopPropagation(); (navigator.clipboard ? navigator.clipboard.writeText(c.dna) : Promise.reject()).then(() => toast(T('Đã sao chép mã chip ') + c.dna)).catch(() => {}); };
    return h('div', { class: 'item' }, h('div', { class: 'l' }, c.kind ? T('Cổng') + ' ' + c.port + ' · ' + c.kind : '#' + c.id), h('div', { class: 't mono' }, c.dna), h('div', { class: 'r row' }, copyDna, b), rowMsg,
      r712SyncLine(c));
  }) : []));
  // Nạp firmware qua HTTPS của mạch nạp (2026-12-20): như 3 nút trên mạch – file lấy từ các ngăn đã có sẵn trong mạch nạp
  const NAP_ST = { none: 'không có card', ready: 'có card, chưa nạp', busy: 'đang nạp…', ok: 'nạp xong', err: 'LỖI' };
  let apNapT = null;
  const apNapDraw = async () => {
    clearTimeout(apNapT);
    if (src.value !== AP && !isRv()) return;
    if (rvMang()) { apNapBox.replaceChildren(); return; }
    let j;
    try { j = isRv() ? await rvCall({ act: 'tt' }, 30000) : await apCall('/nap/tt', 'GET', 15000); }
    catch (e) { apNapBox.replaceChildren(h('div', { class: 'small muted' }, T('Nạp firmware: chưa gọi được mạch nạp (bấm Đọc mã chip để thử lại)'))); return; }
    if (!j || !Array.isArray(j.ports)) { apNapBox.replaceChildren(h('div', { class: 'small muted' }, (j && j.why) || T('Mạch nạp chưa có lệnh nạp qua app – cập nhật firmware mạch nạp'))); return; }
    const rows = j.ports.map((x, p) => !x.kind ? null : h('div', { class: 'item' },
      h('div', { class: 'l' }, T('Cổng') + ' ' + p + ' · ' + x.kind),
      h('div', { class: 's' }, T(NAP_ST[x.st] || x.st) + ' · ' + T('gốc') + ': ' + (x.goc || T('chưa có file')) + ' · update: ' + (x.upd || T('chưa có file'))),
      h('div', { class: 'row' }, ...[[0, 'Nạp RAM', 'ghost'], [1, 'Ghi gốc + update', 'bad'], [2, 'Chỉ update', '']].map(([w, l, c]) =>
        h('button', { class: 'btn small ' + c, disabled: !!j.busy, onclick: () => apNapGo(w, p, l) }, T(l))))));
    apNapBox.replaceChildren(h('div', {}, h('b', {}, T('Nạp firmware (như nút trên mạch nạp)'))), ...rows.filter(Boolean),
      h('div', { class: 'small', style: 'white-space:pre-wrap;color:var(--muted)' }, j.busy ? `${T('Đang nạp')} ${j.prog} %\n${j.nap || ''}` : (j.res || '')));
    if (j.busy) apNapT = setTimeout(apNapDraw, isRv() ? 1500 : 800);
  };
  const apNapGo = async (w, p, l) => {
    if (w > 0 && !confirm(`${T(l)} – ${T('Cổng')} ${p}? ${T('Firmware cũ ở vùng đó bị thay.')}`)) return;
    try {
      const j = isRv() ? await rvCall({ act: 'lam', what: w, port: p }, 30000) : await apCall('/nap/lam?what=' + w + '&port=' + p, 'POST', 15000);
      if (!j.ok) say(false, j.msg || j.why || T('Mạch nạp từ chối'));
    }
    catch (e) { say(false, e.message); }
    setTimeout(apNapDraw, 600);
  };
  setTimeout(apNapDraw, 0);
  const read = h('button', { class: 'btn' }, '📡 Đọc mã chip');
  read.onclick = () => busy(read, scan().then(j => {
    if (!j.ok) { found = []; draw(); return say(false, j.why); }
    found = j.cards || [];
    draw();
    const n = found.filter(c => !c.licensed).length;
    say(true, `${T('Thấy')} ${found.length} card ${T('qua')} ${j.adapter || ''}` + (n ? ` · ${n} ${T('card chưa kích hoạt')}` : ` · ${T('tất cả đã kích hoạt')}`));
    apNapDraw();
  }).catch(e => say(false, e.message)));
  const all = h('button', { class: 'btn ghost' }, 'Cấp & ghi cho mọi card chưa kích hoạt');
  all.disabled = !canIssue || !st.ready;
  all.onclick = () => busy(all, (async () => {
    const todo = found.filter(c => c.same && !c.licensed);
    if (!todo.length) return say(true, T('Không còn card nào chưa kích hoạt (bấm Đọc mã chip trước)'));
    let ok = 0;
    for (const c of todo) {
      try { await issue(c, h('div'), null); ok++; } catch (e) { say(false, `Card ${c.id}: ${e.message}`); }
    }
    draw();
    if (ok === todo.length) say(true, `${T('Đã kích hoạt')} ${ok} card`);
  })());
  return h('div', { class: 'card' }, h('h2', {}, 'Card R712 (FPGA) – mã chip & kích hoạt'),
    canIssue && !st.ready && h('p', { class: 'small', style: 'color:var(--bad)' }, 'Máy chủ này chưa có khóa riêng: chỉ đọc được mã chip, chưa cấp được mã.'),
    h('div', { class: 'row mu-where' }, h('span', { class: 'small muted' }, T('Đọc card qua')), h('div', { class: 'grow' }, src),
      h('button', { class: 'btn ghost small', title: T('Tải lại danh sách máy'), onclick: () => loadSrc() }, '🔄')),
    kyBox,
    h('div', { class: 'row' }, h('span', { class: 'small muted' }, T('Loại card (để ký mã)')), kind, gbSel && h('span', { class: 'small muted' }, T('Cỡ thẻ nhớ')), gbSel),
    apRow, rvRow, msg, h('div', { class: 'row' }, read, all), box, apNapBox, apHelp, (fwWrap.replaceChildren(fw0Box(canIssue)), fwWrap));
}

// ---------- tem QR theo UID ----------
let labelCfg = (() => { try { return JSON.parse(localStorage.getItem('lf-label')) || null; } catch (e) { return null; } })() || { w: 40, h: 25, mode: 'roll' };
function labelEl(b, cfg) {
  const q = Math.min(cfg.h - 2.4, cfg.w * 0.45);
  const qr = qrcode(0, 'M'); qr.addData(uidFmt(b.uid)); qr.make();
  return h('div', { class: 'label', style: `width:${cfg.w}mm;height:${cfg.h}mm` },
    h('img', { src: qr.createDataURL(6, 0), style: `width:${q}mm;height:${q}mm`, alt: b.uid }),
    h('div', {}, h('div', { class: 'lt' }, b.product_code || b.product_name || 'LED'), h('div', { class: 'lu' }, uidFmt(b.uid)),
      h('div', { class: 'ls' }, [b.wo_number, b.key_at ? dmy(b.key_at) : ''].filter(Boolean).join(' · '))));
}
function printLabels(boards) {
  boards = boards.filter(b => b && b.uid);
  if (!boards.length) return toast('Chưa chọn mạch nào', true);
  printTags(boards, labelEl, 'Mã QR chứa UID (dạng XXXXXXXX-XXXXXXXX-XXXXXXXX): quét bằng app (📷) hoặc máy quét để mở thẳng mạch đó.');
}
// Bảng in tem chung (mạch / linh kiện): khổ tem + kiểu in nhớ trên máy này
function printTags(items, render, note) {
  const w = numIn(labelCfg.w, 1), hh = numIn(labelCfg.h, 1);
  const mode = h('select', {}, h('option', { value: 'roll', selected: labelCfg.mode === 'roll' }, 'Máy in tem (mỗi tem 1 trang)'), h('option', { value: 'a4', selected: labelCfg.mode === 'a4' }, 'Giấy A4 (xếp nhiều tem)'));
  const prev = h('div', { class: 'labels' });
  const draw = () => { labelCfg = { w: +w.value || 40, h: +hh.value || 25, mode: mode.value }; try { localStorage.setItem('lf-label', JSON.stringify(labelCfg)); } catch (e) {}
    prev.replaceChildren(...items.slice(0, 60).map(b => render(b, labelCfg))); };
  w.oninput = hh.oninput = mode.onchange = draw; draw();
  sheet(`${T('In tem')} (${items.length})`, grid(two(field('Rộng (mm)', w), field('Cao (mm)', hh)), field('Kiểu in', mode), prev,
    h('p', { class: 'small muted' }, note)),
    h('button', { class: 'btn', onclick: () => {
      const st = document.createElement('style');
      st.textContent = labelCfg.mode === 'roll' ? `@page{size:${labelCfg.w}mm ${labelCfg.h}mm;margin:0}.print-area .label{page-break-after:always}` : '@page{size:A4;margin:8mm}';
      const area = h('div', { class: 'print-area' }, h('div', { class: 'labels' }, items.map(b => render(b, labelCfg))));
      document.head.append(st); document.body.append(area);
      setTimeout(() => { window.print(); setTimeout(() => { area.remove(); st.remove(); }, 500); }, 200);
    } }, '🖨 In'));
}
// Tem linh kiện / vật tư: QR = mã kho (LK-…), dán lên ngăn, hộp, túi, cuộn
function partTagEl(p, cfg) {
  const q = Math.min(cfg.h - 2.4, cfg.w * 0.45);
  const qr = qrcode(0, 'M'); qr.addData(p.code || ''); qr.make();
  return h('div', { class: 'label', style: `width:${cfg.w}mm;height:${cfg.h}mm` },
    h('img', { src: qr.createDataURL(6, 0), style: `width:${q}mm;height:${q}mm`, alt: p.code }),
    h('div', {}, h('div', { class: 'lu' }, p.code || ''), h('div', { class: 'lt' }, `${p.name || ''}${p.spec && !String(p.name).includes(p.spec) ? ' ' + p.spec : ''}`),
      h('div', { class: 'ls' }, [p.package, p.location && '📍' + p.location].filter(Boolean).join(' · '))));
}
function printPartTags(parts) {
  parts = parts.filter(p => p && p.code);
  if (!parts.length) return toast('Chưa chọn linh kiện nào', true);
  printTags(parts, partTagEl, 'Mã QR chứa mã kho (LK-…): quét bằng app (📷) hoặc máy quét để mở linh kiện, nhập / xuất / kiểm kê nhanh. Dán lên ngăn tủ, hộp, túi hoặc cuộn.');
}

// ---------- MẠCH (mục cũ, giữ nguyên nội dung; nằm trong trang Tạo mã, tiêu đề "Nhập UID (chưa tạo mã)") ----------
let boardQ = '', boardSt = '';
function boardsCard(onPick) {
  const q = h('input', { type: 'search', placeholder: 'UID, khách, lệnh, phiếu bán… hoặc gõ: chưa tạo mã / đã tạo mã', value: boardQ });
  const box = h('div', { class: 'list' });
  let rows = [], picked = new Set();
  const printBtn = h('button', { class: 'btn ghost', onclick: () => printLabels(rows.filter(b => picked.has(b.id))) }, '🏷 In tem đã chọn');
  // ô tìm: gõ "chưa tạo mã" / "đã tạo mã" (hoặc "chưa ID" / "đã ID"; tiếng Anh "no ID" / "has ID") (có dấu hay không) = lọc theo mã;
  // phần chữ còn lại tìm như thường (UID, khách, lệnh, phiếu)
  const idFilter = () => { const v = vn(boardQ), m = v.match(/\b(chua|da|no|has)\s*((lay\s*)?id|(tao\s*)?ma)\b/);
    return { q: m ? boardQ.slice(0, m.index).concat(boardQ.slice(m.index + m[0].length)).trim() : boardQ, f: m ? (m[1] === 'chua' || m[1] === 'no' ? { no_key: 1 } : { has_key: 1 }) : {} }; };
  const load = () => { const x = idFilter(); return api('boards.list', { q: x.q, status: boardSt, limit: 300, ...x.f }).then(r => {
    rows = r; picked = new Set([...picked].filter(id => rows.some(b => b.id === id)));
    printBtn.textContent = T('🏷 In tem đã chọn') + (picked.size ? ` (${picked.size})` : '');
    box.replaceChildren(...(rows.length ? rows.map(b => {
      const cb = h('input', { type: 'checkbox', checked: picked.has(b.id), onclick: e => e.stopPropagation(), onchange: e => { e.target.checked ? picked.add(b.id) : picked.delete(b.id); printBtn.textContent = T('🏷 In tem đã chọn') + (picked.size ? ` (${picked.size})` : ''); } });
      return h('div', { class: 'item', onclick: () => (onPick && !b.key_id) ? onPick(b) : boardDetail(b.uid) }, h('div', { class: 'l', style: 'display:flex;gap:6px;align-items:center' }, cb, boardIcon(b)), h('div', { class: 't mono' }, uidFmt(b.uid)),
        h('div', { class: 'r' }, bchip(b.status), b.key_id ? '' : [h('br'), h('span', { class: 'chip plan' }, 'Chưa có mã')]),
        h('div', { class: 's' }, [b.product_code || b.product_name, b.wo_number, b.customer_name, b.key_at && dmy(b.key_at)].filter(Boolean).join(' · ')));
    }) : [h('div', { class: 'empty' }, 'Không có mạch nào khớp. Mạch được thêm khi Tạo mã, hoặc bấm "+ Thêm mạch" để nhập UID trước.')]));
  }).catch(() => {}); };
  let t;
  q.addEventListener('input', () => { boardQ = q.value.trim(); clearTimeout(t); t = setTimeout(load, 250); });
  const stSel = h('select', { onchange: e => { boardSt = e.target.value; load(); } }, h('option', { value: '' }, 'Mọi trạng thái'),
    Object.entries(BSTATUS).map(([v, l]) => h('option', { value: v, selected: v === boardSt }, l)));
  return { load, card: h('div', { class: 'card' }, h('h3', {}, 'Nhập UID (chưa tạo mã)'), q, h('div', { class: 'row' }, stSel, printBtn,
    can('boards.save') && h('button', { class: 'btn ghost', onclick: () => boardEdit({}) }, '+ Thêm mạch')),
    onPick && h('p', { class: 'small muted' }, 'Bấm 1 mạch chưa có mã (biểu tượng mờ) để đưa UID lên ô Tạo mã phía trên.'), box, boardLegend()) };
}
async function boardDetail(uid) {
  const b = await api('boards.get', { uid });
  let close;
  close = sheet('Mạch ' + uidFmt(b.uid), grid(
    h('div', { class: 'row' }, boardIcon(b, true), h('div', {}, h('div', {}, bchip(b.status), ' ', b.key_id ? h('span', { class: 'chip sold' }, 'Đã có mã') : h('span', { class: 'chip plan' }, 'Chưa có mã')),
      h('div', { class: 'small muted' }, BSTATE_T[boardState(b)]))),
    // dòng đời: lệnh sản xuất -> Tạo mã -> bán -> bảo hành
    h('ul', { class: 'tl' },
      h('li', { class: b.wo_number ? 'on' : '' }, h('div', {}, h('b', {}, 'Sản xuất'), h('div', { class: 'small muted' }, b.wo_number ? `${b.wo_number}${b.product_name ? ' · ' + b.product_name : ''}` : T('chưa gắn lệnh sản xuất')))),
      h('li', { class: b.key_at ? 'on' : '' }, h('div', {}, h('b', {}, 'Tạo mã'), h('div', { class: 'small muted' }, b.key_at ? `${dmy(b.key_at)} ${hm(b.key_at)}` : T('chưa có mã')))),
      h('li', { class: b.sold_at ? 'on' : '' }, h('div', {}, h('b', {}, 'Bán'), h('div', { class: 'small muted' }, b.sold_at ? `${dmy(b.sold_at)} · ${b.customer_name || T('Khách lẻ')}${b.sale_number ? ' · ' + b.sale_number : ''}` : T('còn trong kho')))),
      h('li', { class: b.warranty_until ? 'on' : '' }, h('div', {}, h('b', {}, 'Bảo hành'), h('div', { class: 'small muted' }, b.warranty_until ? `${T('đến')} ${dmy(b.warranty_until)}${b.warranty_until < Date.now() ? T(' (hết hạn)') : ''}` : '—'))),
      (b.status === 'returned' || b.status === 'scrap') && h('li', { class: 'on' }, h('div', {}, h('b', { style: 'color:var(--bad)' }, BSTATUS[b.status]), h('div', { class: 'small muted' }, b.note || '')))),
    kv([['UID', h('span', { class: 'mono' }, uidFmt(b.uid))], ['Loại mạch', [b.product_code, b.product_name].filter(Boolean).join(' · ')], ['Lệnh SX', b.wo_number],
      ['Tạo mã', b.key_at ? `${dmy(b.key_at)} ${hm(b.key_at)}` : ''], ['Cỡ thẻ nhớ', keyGb(b.key_id) ? keyGb(b.key_id) + 'G' : ''], ['Firmware', b.firmware], ['Khách', b.customer_name ? `${b.customer_name}${b.customer_phone ? ' · ' + b.customer_phone : ''}` : ''],
      ['Phiếu bán', b.sale_number], ['Ngày bán', b.sold_at ? dmy(b.sold_at) : ''],
      ['Bảo hành đến', b.warranty_until ? h('span', { style: `color:var(--${b.warranty_until > Date.now() ? 'ok' : 'bad'})` }, dmy(b.warranty_until) + (b.warranty_until > Date.now() ? '' : T(' (hết hạn)'))) : ''],
      ['Ghi chú', b.note]]),
    b.key_id && h('details', {}, h('summary', {}, T('Dòng "id" của mạch')), h('div', { class: 'idline' }, `"id": "${b.key_id}"`))),
    [h('button', { class: 'btn', onclick: () => printLabels([b]) }, '🏷 In tem'),
     can('keys.issue') && !b.key_id && h('button', { class: 'btn ghost', onclick: () => { close(); keyCtx = { product_id: b.product_id || '', work_order_id: b.work_order_id || '' }; go('keys'); } }, 'Tạo mã'),
     can('boards.save') && h('button', { class: 'btn ghost', onclick: () => { close(); boardEdit(b); } }, 'Sửa')]);
}
async function boardEdit(b) {
  const isNew = !b.id;
  await refreshProducts();
  const wos = await api('wo.list', {}).catch(() => []);
  const uid = h('input', { class: 'mono', value: uidFmt(b.uid) || '', placeholder: '36FFDB05-30473036-33562443', autocapitalize: 'characters', disabled: !isNew });
  let pid = b.product_id || '', wid = b.work_order_id || '';
  const prod = combo(S.products, p => `${p.code ? p.code + ' · ' : ''}${p.name}`, pid, 'Loại mạch…', p => { pid = p ? p.id : ''; });
  const wo = combo(wos, o => `${o.number} · ${o.product_name || ''}`, wid, 'Lệnh sản xuất…', o => { wid = o ? o.id : ''; });
  const st = h('select', {}, Object.entries(BSTATUS).map(([v, l]) => h('option', { value: v, selected: v === (b.status || 'stock') }, l)));
  const fw = h('input', { value: b.firmware || '', placeholder: 'VD: ledfull F69999F8' }), note = h('textarea', { value: b.note || '' });
  const btn = h('button', { class: 'btn' }, 'Lưu');
  let close;
  btn.onclick = () => {
    const a = { product_id: pid || null, work_order_id: wid || null, status: st.value, firmware: fw.value.trim() || null, note: note.value.trim() || null };
    if (isNew) a.uid = uid.value; else a.id = b.id;
    busy(btn, api('boards.save', a).then(r => { toast('Đã lưu'); close(); go('keys'); if (!isNew) boardDetail(r.uid); }).catch(() => {}));
  };
  close = sheet(isNew ? 'Thêm mạch (chưa tạo mã)' : 'Sửa mạch', grid(field('UID', uid), two(field('Loại mạch', prod), field('Lệnh SX', wo)),
    two(field('Trạng thái', st), field('Firmware', fw)), field('Ghi chú (lỗi, bảo hành…)', note)), btn);
}

// ---------- SẢN XUẤT: lệnh sản xuất + loại mạch / BOM ----------
let prodTab = 'wo';
async function vProduction(el) {
  const pick = t => { prodTab = t; go('production'); };
  if (prodTab === 'types') {
    const rows = await refreshProducts();
    el.replaceChildren(h('div', { class: 'card' },
      segBar('types', [['wo', 'Lệnh sản xuất'], ['types', 'Loại mạch & BOM', rows.length]], pick, can('products.save') && ['+ Loại mạch', () => productEdit({})]),
      h('div', { class: 'list' }, rows.length ? rows.map(p => h('div', { class: 'item', onclick: () => bomSheet(p.id) },
        h('div', { class: 'l' }, p.code || '▣'), h('div', { class: 't' }, p.name + (p.version ? ` (${p.version})` : '')),
        h('div', { class: 'r' }, h('b', {}, `${num(p.in_stock)}`), T(' trong kho'), h('br'), h('span', { class: 'muted' }, money(p.price))),
        h('div', { class: 's' }, [`BOM ${p.bom_lines} ${T('dòng')}`, `${T('giá thành')} ~${money(p.cost)}`, `${T('đã làm')} ${p.made}`, p.tracked === 0 ? T('không theo UID') : ''].filter(Boolean).join(' · ')))) :
        h('div', { class: 'empty' }, 'Chưa có loại mạch. Thêm loại mạch rồi nhập BOM (định mức linh kiện).'))));
    return;
  }
  const rows = await api('wo.list', {});
  el.replaceChildren(h('div', { class: 'card' },
    segBar('wo', [['wo', 'Lệnh sản xuất', rows.filter(o => o.status === 'plan' || o.status === 'running').length], ['types', 'Loại mạch & BOM']], pick, can('wo.save') && ['+ Lệnh SX', () => woEdit({})]),
    h('div', { class: 'list' }, rows.length ? rows.map(o => h('div', { class: 'item', onclick: () => woDetail(o.id) },
      h('div', { class: 'l' }, `${o.qty_plan}×`), h('div', { class: 't' }, `${o.number} · ${o.product_name || '?'}`), h('div', { class: 'r' }, wchip(o.status)),
      h('div', { class: 's' }, `${T('đã xuất LK')} ${o.parts_issued}/${o.qty_plan} · ${T('mạch có UID')} ${o.boards}${o.assignee ? ' · ' + o.assignee : ''}`))) :
      h('div', { class: 'empty' }, 'Chưa có lệnh sản xuất'))));
}
async function productEdit(p) {
  const f = { code: h('input', { value: p.code || '', placeholder: 'VD: F103-8P' }), name: h('input', { value: p.name || '', placeholder: 'Mạch điều khiển LED 8 cổng' }),
    version: h('input', { value: p.version || '', placeholder: 'VD: v2.1' }), price: numIn(p.price || 0, 1000), warranty_months: numIn(p.warranty_months ?? 12, 1),
    firmware: h('input', { value: p.firmware || '', placeholder: 'Firmware mặc định' }), description: h('textarea', { value: p.description || '' }),
    tracked: h('select', {}, h('option', { value: 1, selected: p.tracked !== 0 }, 'Theo dõi từng mạch theo UID'), h('option', { value: 0, selected: p.tracked === 0 }, 'Chỉ đếm số lượng (cáp, nguồn…)')),
    active: h('select', {}, h('option', { value: 1, selected: p.active !== 0 }, 'Đang làm / bán'), h('option', { value: 0, selected: p.active === 0 }, 'Ngừng')) };
  const btn = h('button', { class: 'btn' }, 'Lưu');
  let close;
  btn.onclick = () => {
    const a = { code: f.code.value.trim() || null, name: f.name.value.trim(), version: f.version.value.trim() || null, price: +f.price.value || 0,
      warranty_months: +f.warranty_months.value || 0, firmware: f.firmware.value.trim() || null, description: f.description.value, tracked: +f.tracked.value, active: +f.active.value };
    if (p.id) a.id = p.id;
    busy(btn, api('products.save', a).then(r => { toast('Đã lưu'); close(); refreshProducts(); if (!p.id) bomSheet(r.id); else go('production'); }).catch(() => {}));
  };
  close = sheet(p.id ? 'Sửa loại mạch' : 'Loại mạch mới', grid(two(field('Mã', f.code), field('Phiên bản', f.version)), field('Tên', f.name),
    two(field('Giá bán (đ)', f.price), field('Bảo hành (tháng)', f.warranty_months)), field('Cách quản lý', f.tracked), field('Firmware', f.firmware),
    field('Mô tả', f.description), field('Trạng thái', f.active)),
    [btn, p.id && h('button', { class: 'btn bad', onclick: () => { if (window.confirm(T('Xóa loại mạch này?'))) api('products.delete', { id: p.id }).then(() => { close(); refreshProducts(); go('production'); }).catch(() => {}); } }, 'Xóa')]);
}
async function partsCache() { return (S.parts = await api('parts.list', { limit: 5000 }, true).catch(() => S.parts || [])); }
const partLabel = p => `${p.code || ''} · ${p.name}${p.spec ? ' ' + p.spec : ''}${p.package ? ' (' + p.package + ')' : ''}`;
async function bomSheet(product_id) {
  const [p, parts] = await Promise.all([api('bom.get', { product_id }), partsCache()]);
  const edit = can('bom.save');
  const lines = [], box = h('div', { class: 'lines' });
  const costEl = h('b', {});
  const recalc = () => { costEl.textContent = money(lines.reduce((s, l) => { const pt = parts.find(x => x.id === l.sel.value); return s + (pt ? pt.cost * (+l.qty.value || 0) : 0); }, 0)); };
  const add = b => {
    const L = { sel: combo(parts, partLabel, b && b.part_id, 'Gõ mã / tên linh kiện…', recalc), qty: numIn(b ? b.qty : 1), ref: h('input', { value: b ? b.ref || '' : '', placeholder: 'R1,R2…' }) };
    L.qty.oninput = recalc;
    const rm = h('button', { class: 'x', type: 'button', onclick: () => { lines.splice(lines.indexOf(L), 1); row.remove(); recalc(); } }, '✕');
    const row = h('div', { class: 'line', style: 'grid-template-columns:1fr 64px 90px auto' }, L.sel, L.qty, L.ref, rm);
    lines.push(L); box.append(row); recalc();
  };
  (p.bom || []).forEach(add);
  if (!lines.length && edit) add();
  let close;
  const view = h('div', { class: 'list' }, (p.bom || []).map(b => h('div', { class: 'item' }, h('div', { class: 'l' }, `${num(b.qty)}×`), h('div', { class: 't' }, `${b.code} · ${b.name}`),
    h('div', { class: 'r' }, `${num(b.stock)} ${T(b.unit || '')}`), h('div', { class: 's' }, [b.spec, b.package, b.ref].filter(Boolean).join(' · ')))));
  close = sheet(`BOM: ${p.code ? p.code + ' · ' : ''}${p.name}`, grid(
    h('p', { class: 'small muted' }, 'Định mức linh kiện cho 1 mạch. Khi xuất linh kiện cho lệnh sản xuất, kho tự trừ theo BOM × số mạch.'),
    edit ? [h('div', { class: 'small muted' }, 'Linh kiện · SL/mạch · Vị trí (ref)'), box, h('button', { class: 'btn ghost small', type: 'button', onclick: () => add() }, '+ Thêm dòng')] : view,
    h('div', { class: 'row between' }, h('span', { class: 'muted' }, 'Giá thành linh kiện / mạch'), costEl)),
    [edit && h('button', { class: 'btn', onclick: e => busy(e.target, api('bom.save', { product_id, items: lines.filter(l => l.sel.value).map(l => ({ part_id: l.sel.value, qty: +l.qty.value || 1, ref: l.ref.value.trim() })) })
      .then(() => { toast('Đã lưu BOM'); close(); go('production'); }).catch(() => {})) }, 'Lưu BOM'),
     can('products.save') && h('button', { class: 'btn ghost', onclick: () => { close(); productEdit(p); } }, 'Sửa loại mạch'),
     edit && h('button', { class: 'btn ghost', onclick: () => { close(); importSheet(product_id, 'part'); } }, '📄 Nhập BOM từ file')]);
}
async function woEdit(o) {
  await refreshProducts();
  let pid = o.product_id || '';
  const prod = combo(S.products.filter(p => p.active !== 0), p => `${p.code ? p.code + ' · ' : ''}${p.name}`, pid, 'Loại mạch…', p => { pid = p ? p.id : ''; });
  const qty = numIn(o.qty_plan || 10, 1), who = h('input', { value: o.assignee || '', placeholder: 'Người / tổ phụ trách' }), note = h('textarea', { value: o.note || '' });
  const btn = h('button', { class: 'btn' }, 'Lưu');
  let close;
  btn.onclick = () => busy(btn, api('wo.save', { ...(o.id ? { id: o.id } : {}), product_id: pid, qty_plan: +qty.value, assignee: who.value.trim() || null, note: note.value })
    .then(r => { toast('Đã lưu'); close(); go('production'); woDetail(r.id); }).catch(() => {}));
  close = sheet(o.id ? `Sửa ${o.number}` : 'Lệnh sản xuất mới', grid(field('Loại mạch', prod), two(field('Số mạch', qty), field('Phụ trách', who)), field('Ghi chú', note)), btn);
}
async function woDetail(id) {
  const o = await api('wo.get', { id });
  const open = o.status === 'plan' || o.status === 'running';
  const n = numIn(Math.max(1, o.qty_plan - o.parts_issued), 1);
  let close;
  const issue = force => api('wo.issue', { id, qty: +n.value, force: force ? 1 : 0 }).then(() => { toast('Đã xuất linh kiện'); close(); woDetail(id); }).catch(e => {
    if (/Thiếu linh kiện/.test(e.message) && window.confirm(T('Thiếu linh kiện. Vẫn xuất (tồn kho sẽ âm)?'))) issue(true);
  });
  close = sheet(`${o.number} · ${o.product_name || ''}`, grid(
    h('div', { class: 'row' }, wchip(o.status)),
    kv([['Số mạch', o.qty_plan], ['Đã xuất linh kiện cho', `${o.parts_issued} mạch`], ['Thành phẩm (đã có mã)', `${(o.boards || []).filter(b => b.has_key).length}`],
      ['Bán thành phẩm (chưa có mã)', `${Math.max(0, o.parts_issued - (o.boards || []).filter(b => b.has_key).length)}`], ['Phụ trách', o.assignee],
      ['Bắt đầu', o.start_at ? dmy(o.start_at) : ''], ['Xong', o.done_at ? dmy(o.done_at) : ''], ['Ghi chú', o.note]]),
    h('h3', {}, 'Linh kiện theo BOM'),
    h('div', { class: 'list' }, (o.bom || []).length ? o.bom.map(b => { const need = b.qty * o.qty_plan, left = need - b.qty * o.parts_issued;
      return h('div', { class: 'item' }, h('div', { class: 'l' }, `${num(b.qty)}×`), h('div', { class: 't' }, `${b.code} · ${b.name}`),
        h('div', { class: 'r' }, h('b', { style: b.stock < left ? 'color:var(--bad)' : '' }, `${T('tồn')} ${num(b.stock)}`)),
        h('div', { class: 's' }, `${T('cần')} ${num(need)} · ${T('còn phải xuất')} ${num(Math.max(0, left))}`)); }) : h('div', { class: 'empty' }, 'Loại mạch chưa có BOM')),
    open && can('wo.issue') && h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Xuất linh kiện cho (số mạch)', n)), h('button', { class: 'btn', onclick: () => issue(false) }, 'Xuất kho')),
    h('h3', {}, 'Mạch của lệnh (theo UID)'),
    h('div', { class: 'list' }, (o.boards || []).length ? o.boards.map(b => h('div', { class: 'item', onclick: () => { close(); boardDetail(b.uid); } },
      h('div', { class: 'l' }, boardIcon(b)), h('div', { class: 't mono' }, uidFmt(b.uid)), h('div', { class: 'r' }, bchip(b.status)), h('div', { class: 's' }, b.key_at ? dmy(b.key_at) : ''))) :
      h('div', { class: 'empty' }, 'Chưa có mạch: vào Tạo mã, chọn lệnh này rồi nhập UID từng mạch'))),
    [open && can('keys.issue') && h('button', { class: 'btn ghost', onclick: () => { close(); keyCtx = { product_id: o.product_id, work_order_id: o.id }; go('keys'); } }, '🔑 Tạo mã cho lệnh này'),
     (o.boards || []).length && h('button', { class: 'btn ghost', onclick: () => printLabels(o.boards.map(b => ({ ...b, product_name: o.product_name, wo_number: o.number }))) }, '🏷 In tem'),
     open && can('wo.save') && h('button', { class: 'btn ghost', onclick: () => { close(); woEdit(o); } }, 'Sửa'),
     open && can('wo.finish') && h('button', { class: 'btn', onclick: () => {
       let good = 0;
       if (o.tracked === 0) { const v = ask('Số mạch đạt (cộng vào kho thành phẩm)?'); if (v == null) return; good = +v || 0; }
       else if (!window.confirm(T('Đóng lệnh sản xuất này?'))) return;
       api('wo.finish', { id, qty_good: good }).then(() => { toast('Đã đóng lệnh'); close(); go('production'); }).catch(() => {});
     } }, 'Đóng lệnh')]);
}

// ---------- KHO LINH KIỆN ----------
// ---------- KHO: 4 nhóm ----------
//   Linh kiện / Vật tư: vào bằng phiếu nhập, ra khi xuất cho lệnh sản xuất (theo BOM) hoặc xuất tay
//   Bán thành phẩm: mạch đã xuất linh kiện cho lệnh nhưng CHƯA có ID (chỉ là số đếm theo lệnh – UID quét lúc Tạo mã)
//   Thành phẩm: mạch đã có ID còn trong kho (theo loại mạch) + hàng không theo dõi UID
let partQ = '', partLow = 0, khoTab = 'part', partBom = '';
const partSel = new Set();      // linh kiện đã tích (in tem)
const KHO = { part: 'Linh kiện', supply: 'Vật tư', wip: 'Bán thành phẩm', done: 'Thành phẩm' };
async function vParts(el) {
  const ov = await api('stock.overview');
  const pc = Object.fromEntries((ov.parts || []).map(x => [x.category, x]));
  const wipN = (ov.wip || []).reduce((s, o) => s + o.parts_issued - o.with_id, 0);
  const doneN = (ov.done || []).reduce((s, p) => s + (p.n || 0), 0) + ((ov.done_unknown || {}).n || 0);
  const cnt = { part: (pc.part || {}).n || 0, supply: (pc.supply || {}).n || 0, wip: wipN, done: doneN };
  const seg = h('div', { class: 'seg' }, Object.entries(KHO).map(([k, l]) => h('button', { class: k === khoTab ? 'on' : '', onclick: () => { khoTab = k; go('parts'); } }, l, h('span', { class: 'n' }, cnt[k]))));
  if (khoTab === 'wip') {
    el.replaceChildren(h('div', { class: 'card' }, seg,
      h('p', { class: 'small muted' }, 'Mạch đã xuất linh kiện cho lệnh sản xuất nhưng chưa tạo mã. Tạo mã cho mạch nào thì mạch đó chuyển sang Thành phẩm.'),
      h('div', { class: 'list' }, (ov.wip || []).length ? ov.wip.map(o => h('div', { class: 'item', onclick: () => woDetail(o.id) },
        h('div', { class: 'l' }, boardIcon({})), h('div', { class: 't' }, `${o.number} · ${o.product_code || o.product_name || ''}`),
        h('div', { class: 'r' }, h('b', {}, o.parts_issued - o.with_id), T(' mạch'), h('br'), wchip(o.status)),
        h('div', { class: 's' }, `${T('đã xuất linh kiện')} ${o.parts_issued}/${o.qty_plan} · ${T('đã có mã')} ${o.with_id}`))) :
        h('div', { class: 'empty' }, 'Không có mạch nào đang dở')),
      can('keys.issue') && (ov.wip || []).length > 0 && h('button', { class: 'btn ghost', onclick: () => go('keys') }, '🔑 Sang Tạo mã'), boardLegend()));
    return;
  }
  if (khoTab === 'done') {
    const rows = (ov.done || []).filter(p => p.n > 0);
    el.replaceChildren(h('div', { class: 'card' }, seg,
      h('p', { class: 'small muted' }, 'Mạch đã có mã còn trong kho (kể cả mạch khách trả về), theo loại mạch. Bấm để xem từng mạch, in tem.'),
      h('div', { class: 'list' }, rows.length || (ov.done_unknown || {}).n ? [...rows.map(p => h('div', { class: 'item', onclick: () => p.tracked !== 0 && finishedSheet(p) },
        h('div', { class: 'l' }, p.tracked !== 0 ? boardIcon({ key_id: 1 }) : '▣'), h('div', { class: 't' }, `${p.code ? p.code + ' · ' : ''}${p.name}`),
        h('div', { class: 'r' }, h('b', {}, num(p.n)), h('br'), h('span', { class: 'muted' }, money(p.price))),
        h('div', { class: 's' }, p.tracked !== 0 ? `${T('giá trị')} ${money(p.n * p.price)}` : T('không theo dõi UID')))),
        (ov.done_unknown || {}).n ? h('div', { class: 'item', onclick: () => finishedSheet({ name: T('Chưa gán loại mạch') }) }, h('div', { class: 'l' }, boardIcon({ key_id: 1 })),
          h('div', { class: 't' }, 'Chưa gán loại mạch'), h('div', { class: 'r' }, h('b', {}, ov.done_unknown.n)), h('div', { class: 's' }, 'Tạo mã không chọn loại mạch – bấm để sửa từng mạch')) : null]
        : h('div', { class: 'empty' }, 'Chưa có thành phẩm trong kho')),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => go('keys') }, 'Xem mọi mạch (cả đã bán)')), boardLegend()));
    return;
  }
  const cat = khoTab;
  await refreshProducts();
  const q = h('input', { type: 'search', placeholder: 'Mã, tên, giá trị, mã NSX / LCSC, vị trí…', value: partQ });
  const box = h('div', { class: 'list' });
  let rows = [];
  // Theo mạch / lẻ: '' = tất cả, '_loose' = không thuộc BOM loại mạch nào, id = trong BOM loại mạch đó
  const bomSel = h('select', { style: 'width:auto;max-width:100%', onchange: () => { partBom = bomSel.value; partSel.clear(); load(); } },
    h('option', { value: '' }, 'Mọi linh kiện'), h('option', { value: '_loose', selected: partBom === '_loose' }, 'Lẻ (không thuộc mạch nào)'),
    S.products.map(p => h('option', { value: p.id, selected: partBom === p.id }, `${T('Mạch')} ${p.code ? p.code + ' · ' : ''}${p.name}`)));
  const tagBtn = h('button', { class: 'btn ghost small', onclick: () => printPartTags(rows.filter(p => partSel.has(p.id))) });
  const allBtn = h('button', { class: 'btn ghost small', onclick: () => { const all = rows.length && rows.every(p => partSel.has(p.id)); rows.forEach(p => all ? partSel.delete(p.id) : partSel.add(p.id)); draw(); } });
  const draw = () => {
    tagBtn.textContent = `${T('🏷 In tem')} (${partSel.size})`; tagBtn.disabled = !partSel.size;
    allBtn.textContent = T(rows.length && rows.every(p => partSel.has(p.id)) ? '☐ Bỏ chọn' : '☑ Chọn tất cả');
    box.replaceChildren(...(rows.length ? rows.map(p => {
      const low = p.min_stock != null && p.stock <= p.min_stock;
      const ck = h('input', { type: 'checkbox', checked: partSel.has(p.id), style: 'width:auto;margin:0 4px 0 0', onclick: e => { e.stopPropagation(); ck.checked ? partSel.add(p.id) : partSel.delete(p.id); tagBtn.textContent = `${T('🏷 In tem')} (${partSel.size})`; tagBtn.disabled = !partSel.size; } });
      return h('div', { class: 'item', onclick: () => partSheet(p.id) }, h('div', { class: 'l', style: 'display:flex;align-items:center' }, ck, p.code || '▪'), h('div', { class: 't' }, p.name + (p.spec && !p.name.includes(p.spec) ? ' ' + p.spec : '')),
        h('div', { class: 'r' }, h('b', { style: low || p.stock <= 0 ? 'color:var(--bad)' : '' }, `${num(p.stock)} ${T(p.unit || '')}`), p.active === 0 ? [h('br'), h('span', { class: 'chip' }, 'Ngừng')] : ''),
        h('div', { class: 's' }, [p.package, p.location && '📍' + p.location, p.cost ? money(p.cost) : '', p.supplier_name, p.boms ? `${p.boms} ${T('mạch')}` : T('lẻ'), p.codes].filter(Boolean).join(' · ')));
    }) : [h('div', { class: 'empty' }, partLow ? 'Không có mục nào sắp hết' : cat === 'supply' ? 'Chưa có vật tư' : 'Chưa có linh kiện')]));
  };
  const load = () => api('parts.list', { q: partQ, low: partLow, category: cat, all: myRole() === 'owner' ? 1 : 0,
    product_id: partBom && partBom !== '_loose' ? partBom : '', loose: partBom === '_loose' ? 1 : 0, limit: 2000 }).then(r => { rows = r; draw(); });
  let t;
  q.addEventListener('input', () => { partQ = q.value.trim(); clearTimeout(t); t = setTimeout(load, 250); });
  const g = pc[cat] || {};
  el.replaceChildren(h('div', { class: 'card' }, seg, q,
    segBar(partLow ? 'low' : 'all', [['all', 'Tất cả'], ['low', `⚠ Sắp hết${g.low ? ' (' + g.low + ')' : ''}`]], k => { partLow = k === 'low' ? 1 : 0; go('parts'); },
      can('parts.save') && [cat === 'supply' ? '+ Vật tư' : '+ Linh kiện', () => partEdit({ category: cat })]),
    h('div', { class: 'row' }, bomSel, allBtn, tagBtn, (can('parts.save') || can('bom.save')) && h('button', { class: 'btn ghost small', onclick: () => importSheet(partBom && partBom !== '_loose' ? partBom : '', cat) }, '📄 Nhập từ file')),
    h('div', { class: 'row between' }, h('span', { class: 'small muted' }, `${T('Giá trị tồn')} ${money(g.value || 0)}`),
      h('button', { class: 'btn ghost small', onclick: partHistory }, 'Lịch sử nhập xuất')), box));
  await load();
}
// Thành phẩm của 1 loại mạch: từng mạch có ID còn trong kho -> chọn để in tem
async function finishedSheet(p) {
  const [a, b] = await Promise.all([api('boards.list', { status: 'stock', product_id: p.product_id || '', limit: 1000 }), api('boards.list', { status: 'returned', product_id: p.product_id || '', limit: 1000 })]);
  const rows = a.concat(b).filter(x => x.key_id && (p.product_id || !x.product_id));
  let close;
  close = sheet(`${T('Thành phẩm')}: ${p.code ? p.code + ' · ' : ''}${p.name}`, grid(
    h('div', { class: 'list' }, rows.length ? rows.map(x => h('div', { class: 'item', onclick: () => { close(); boardDetail(x.uid); } }, h('div', { class: 'l' }, boardIcon(x)),
      h('div', { class: 't mono' }, uidFmt(x.uid)), h('div', { class: 'r' }, bchip(x.status)), h('div', { class: 's' }, [x.wo_number, x.key_at && dmy(x.key_at)].filter(Boolean).join(' · ')))) : h('div', { class: 'empty' }, 'Không có'))),
    rows.length && h('button', { class: 'btn', onclick: () => printLabels(rows) }, `${T('🏷 In tem')} (${rows.length})`));
}
async function partSheet(id) {
  const p = await api('parts.get', { id });
  const kind = h('select', {}, ['in', 'out', 'return', 'adjust'].map(v => h('option', { value: v }, PMOVE[v])));
  const qty = numIn(''), note = h('input', { placeholder: 'Ghi chú (lý do, chứng từ…)' });
  const btn = h('button', { class: 'btn' }, 'Ghi phiếu');
  let close;
  btn.onclick = () => busy(btn, api('parts.move', { part_id: id, kind: kind.value, qty: +qty.value, note: note.value.trim() || null })
    .then(r => { toast(`Đã ghi. Tồn: ${num(r.stock_after)} ${T(p.unit || '')}`); close(); go('parts'); }).catch(() => {}));
  close = sheet(`${p.code} · ${p.name}`, grid(
    h('div', { class: 'stats' }, h('div', { class: 'stat' }, 'Tồn hiện tại', h('b', {}, `${num(p.stock)} ${T(p.unit || '')}`)),
      h('div', { class: 'stat' }, 'Giá nhập gần nhất', h('b', {}, money(p.cost))), p.min_stock != null && h('div', { class: 'stat' }, 'Báo khi dưới', h('b', {}, num(p.min_stock)))),
    kv([['Giá trị / thông số', p.spec], ['Kiểu chân', p.package], ['Hãng / mã NSX', [p.maker, p.mpn].filter(Boolean).join(' · ')], ['Vị trí', p.location], ['NCC chính', p.supplier_name], ['Ghi chú', p.note]]),
    can('parts.move') && [two(field('Loại phiếu', kind), field('Số lượng', qty)), field('Ghi chú', note), h('p', { class: 'small muted' }, 'Kiểm kê: nhập số âm hoặc dương để chỉnh lệch tồn. Nhập mua dùng mục Mua vào.')],
    codesBlock(p, () => { close(); partSheet(id); }),
    (p.used_in || []).length && [h('h3', {}, 'Dùng trong BOM'), h('div', { class: 'list' }, p.used_in.map(u => h('div', { class: 'item' }, h('div', { class: 'l' }, `${num(u.qty)}×`), h('div', { class: 't' }, `${u.code || ''} ${u.name}`), h('div', { class: 'r' }), h('div', { class: 's' }, u.ref || ''))))],
    (p.prices || []).length && [h('h3', {}, 'Giá các lần nhập'), h('div', { class: 'list' }, p.prices.map(x => h('div', { class: 'item' }, h('div', { class: 'l' }, dmy(x.at).slice(0, 5)), h('div', { class: 't' }, x.supplier_name || x.number), h('div', { class: 'r' }, money(x.price)), h('div', { class: 's' }, `${x.number} · ${T('SL')} ${num(x.qty)}`))))],
    h('h3', {}, 'Nhập xuất gần đây'),
    h('div', { class: 'list' }, (p.moves || []).length ? p.moves.slice(0, 30).map(m => h('div', { class: 'item' }, h('div', { class: 'l' }, dmy(m.at).slice(0, 5)), h('div', { class: 't' }, PMOVE[m.kind] || m.kind),
      h('div', { class: 'r' }, h('b', { style: `color:var(--${m.qty < 0 ? 'bad' : 'ok'})` }, `${m.qty > 0 ? '+' : ''}${num(m.qty)}`)), h('div', { class: 's' }, [m.doc, T(m.note || ''), m.by_name].filter(Boolean).join(' · ')))) : h('div', { class: 'empty' }, 'Chưa có'))),
    [can('parts.move') && btn, can('parts.save') && h('button', { class: 'btn ghost', onclick: () => { close(); partEdit(p); } }, 'Sửa linh kiện'),
     h('button', { class: 'btn ghost', onclick: () => printPartTags([p]) }, '🏷 In tem')]);
}
// ---------- NHẬP TỪ FILE: BOM KiCad / Altium / EasyEDA (CSV, TSV), Excel .xlsx tự làm ----------
// Đọc file (js/bomimport.js) -> xem trước từng dòng: ghép với linh kiện đã có (mã LCSC / MPN / giá trị + kiểu vỏ) hoặc TẠO MỚI (tồn 0)
// -> parts.import: tạo linh kiện, gắn mã phụ (MPN, LCSC), điền BOM nếu chọn loại mạch
async function importSheet(productId, cat) {
  await refreshProducts();
  const parts = await partsCache();
  const byCode = new Map(), byKey = new Map();
  for (const p of parts) {
    for (const c of [p.code, p.mpn, ...String(p.codes || '').split(' ')]) if (c) byCode.set(String(c).toUpperCase(), p);
    for (const v of [p.name, p.spec]) if (v) { const k = BomImport.key(v, p.package); if (!byKey.has(k)) byKey.set(k, p); }
  }
  const fileIn = h('input', { type: 'file', accept: '.csv,.tsv,.txt,.xlsx,text/csv', style: 'display:none' });
  const fileLbl = h('span', { class: 'small muted' }, 'CSV / TSV xuất từ KiCad, Altium, EasyEDA; hoặc Excel .xlsx');
  const target = h('select', {}, h('option', { value: '' }, 'Nhập lẻ (chỉ tạo linh kiện, không gắn mạch)'),
    S.products.map(p => h('option', { value: p.id, selected: p.id === productId }, `${T('Điền BOM mạch')} ${p.code ? p.code + ' · ' : ''}${p.name}`)));
  const replace = h('input', { type: 'checkbox', style: 'width:auto' });
  const replaceRow = h('label', { class: 'small', style: 'display:flex;gap:6px;align-items:center' }, replace, 'Thay toàn bộ BOM cũ bằng BOM trong file (không chọn: gộp vào BOM đang có)');
  const catSel = h('select', {}, h('option', { value: 'part', selected: cat !== 'supply' }, 'Linh kiện mới vào nhóm Linh kiện'), h('option', { value: 'supply', selected: cat === 'supply' }, 'Linh kiện mới vào nhóm Vật tư'));
  const sheetsBox = h('div', { class: 'row', style: 'flex-wrap:wrap' });
  const sum = h('p', { class: 'small' });
  const box = h('div', { class: 'list' });
  let sheets = [], lines = [];
  const showTarget = () => { replaceRow.style.display = target.value ? '' : 'none'; };
  target.onchange = showTarget; showTarget();
  const counts = () => {
    const on = lines.filter(l => l.inc.checked), nw = on.filter(l => !l.part).length;
    sum.textContent = `${on.length} ${T('dòng sẽ nhập')}: ${nw} ${T('tạo mới (tồn 0)')}, ${on.length - nw} ${T('đã có trong kho')} · ${lines.length - on.length} ${T('bỏ qua')}`;
  };
  const build = () => {
    const groups = new Map();
    sheets.filter(s => s.on && s.on.checked && s.parsed).forEach(s => s.parsed.items.forEach(it => {
      const k = BomImport.key(it.name, it.package);
      const g = groups.get(k);
      if (g) { g.qty += it.qty; g.ref = [g.ref, it.ref].filter(Boolean).join(', '); g.label = [g.label, it.label].filter(Boolean).join(', '); g.skip = g.skip && it.skip; }
      else groups.set(k, { ...it });
    }));
    lines = [...groups.values()].map(it => {
      const L = { it, part: byCode.get(String(it.lcsc).toUpperCase()) || byCode.get(String(it.mpn).toUpperCase()) || byKey.get(BomImport.key(it.name, it.package)) || byKey.get(BomImport.key(it.value, it.package)) || null };
      L.inc = h('input', { type: 'checkbox', checked: !it.skip, style: 'width:auto', onchange: counts });
      L.nameIn = h('input', { value: it.name, style: 'min-width:0' });
      L.st = h('span', { class: 'chip' });
      const showSt = () => { L.st.textContent = T(L.part ? 'Đã có' : 'Mới'); L.st.className = 'chip ' + (L.part ? 'done' : ''); L.nameIn.disabled = !!L.part; counts(); };
      L.sel = combo(parts, partLabel, L.part && L.part.id, T('— Tạo mới —'), p => { L.part = p; showSt(); });
      showSt();
      L.row = h('div', { class: 'item', style: 'grid-template-columns:auto 1fr auto' },
        h('div', { class: 'l', style: 'display:flex;gap:4px;align-items:center' }, L.inc, `${num(it.qty)}×`),
        h('div', { class: 't', style: 'display:grid;gap:4px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))' }, L.nameIn, L.sel),
        h('div', { class: 'r' }, L.st),
        h('div', { class: 's' }, [it.package, it.mpn && 'MPN ' + it.mpn, it.lcsc, it.ref && it.ref.slice(0, 60) + (it.ref.length > 60 ? '…' : ''), it.label && it.label.slice(0, 40)].filter(Boolean).join(' · ')));
      return L;
    });
    box.replaceChildren(...(lines.length ? lines.map(l => l.row) : [h('div', { class: 'empty' }, 'Không có dòng nào')]));
    counts();
  };
  fileIn.onchange = async () => {
    const f = fileIn.files[0];
    if (!f) return;
    fileLbl.textContent = f.name;
    try { sheets = await BomImport.read(f); } catch (e) { toast(e.message, true); return; }
    sheets.forEach(s => { s.parsed = BomImport.items(s); });
    const ok = sheets.filter(s => s.parsed);
    if (!ok.length) { toast('Không nhận ra cột trong file (cần ít nhất cột Giá trị / Value và Vị trí / Số lượng)', true); sheetsBox.replaceChildren(); box.replaceChildren(); return; }
    sheetsBox.replaceChildren(...sheets.map(s => { s.on = h('input', { type: 'checkbox', checked: !!s.parsed, disabled: !s.parsed, style: 'width:auto', onchange: build });
      return h('label', { class: 'small', style: 'display:flex;gap:4px;align-items:center' }, s.on, `${s.name} (${s.parsed ? s.parsed.items.length : T('không nhận ra')})`); }));
    build();
  };
  let close;
  const go1 = h('button', { class: 'btn', onclick: () => {
    const rows = lines.filter(l => l.inc.checked).map(l => {
      const it = l.it;
      return { part_id: l.part ? l.part.id : '', name: l.nameIn.value.trim() || it.name, spec: it.value !== l.nameIn.value.trim() ? it.value : '', package: it.package,
        maker: it.maker, mpn: it.mpn, lcsc: it.lcsc, unit: it.unit, code: it.code, category: catSel.value, qty: it.qty, ref: it.ref,
        note: [it.desc, it.label && `${T('Nhãn')}: ${it.label}`].filter(Boolean).join(' · ') };
    });
    if (!rows.length) return toast('Chưa chọn dòng nào', true);
    if (target.value && replace.checked && !window.confirm(T('Thay toàn bộ BOM cũ của loại mạch này bằng BOM trong file?'))) return;
    busy(go1, api('parts.import', { rows, product_id: target.value, replace: replace.checked ? 1 : 0 }, false).then(r => {
      toast(`${T('Đã nhập')}: ${r.created} ${T('linh kiện mới')}, ${r.linked} ${T('đã có')}${target.value ? `, BOM ${r.bom_lines} ${T('dòng')}` : ''}`);
      close(); S.parts = null; partSel.clear(); go('parts');
    }).catch(() => {}));
  } }, '📥 Nhập');
  close = sheet('Nhập linh kiện từ file', grid(
    h('div', { class: 'row' }, h('label', { class: 'btn ghost' }, '📂 Chọn file', fileIn), fileLbl),
    field('Nhập vào', target), replaceRow, field('Nhóm cho linh kiện mới', catSel), sheetsBox, sum,
    h('p', { class: 'small muted' }, 'Mỗi dòng: tích = nhập; ô chọn = linh kiện đã có trong kho (để trống = tạo mới, tồn 0, mã tự cấp LK-…). Điểm đo, lỗ bắt vít, dòng "Cần mua: Không" bỏ chọn sẵn. MPN / mã LCSC trong file được gắn làm mã phụ.'),
    box), go1);
}
// Mã phụ: mã LCSC, MPN, mã vạch / QR in sẵn của nhà cung cấp -> quét là ra linh kiện này
const PCODE = { lcsc: 'LCSC', mpn: 'MPN', barcode: 'Mã vạch NCC', other: 'Khác' };
function codesBlock(p, reopen) {
  const edit = can('parts.code_add');
  const inp = h('input', { placeholder: T('Gõ hoặc quét mã (C25804, MPN, mã vạch…)'), autocapitalize: 'characters' });
  const kind = h('select', { style: 'width:auto' }, Object.entries(PCODE).map(([v, l]) => h('option', { value: v }, l)));
  const add = h('button', { class: 'btn ghost small', onclick: () => {
    const c = inp.value.trim();
    if (!c) return;
    busy(add, api('parts.code_add', { part_id: p.id, code: c, kind: /^C\d{3,}$/i.test(c) ? 'lcsc' : kind.value }).then(() => { toast('Đã gắn mã phụ'); reopen(); }).catch(() => {}));
  } }, '+ Gắn');
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); add.click(); } });
  const list = (p.codes || []).map(c => h('span', { class: 'chip', style: 'display:inline-flex;gap:6px;align-items:center' }, `${T(PCODE[c.kind] || c.kind)}: ${c.code}`,
    edit && h('button', { class: 'x', style: 'padding:0 2px', onclick: () => { if (window.confirm(T('Bỏ mã phụ này?'))) api('parts.code_del', { id: c.id }).then(reopen).catch(() => {}); } }, '✕')));
  if (!edit && !list.length) return null;
  return [h('h3', {}, 'Mã phụ (quét tem nhà cung cấp)'),
    list.length ? h('div', { class: 'row', style: 'flex-wrap:wrap' }, list) : h('p', { class: 'small muted' }, 'Chưa có. Quét / gõ mã in sẵn trên cuộn, túi của nhà cung cấp để lần sau quét thẳng là ra linh kiện này.'),
    edit && h('div', { class: 'row' }, h('div', { class: 'grow' }, inp), kind, add)];
}
async function supCache() { return (S.suppliers = await api('suppliers.list', {}, true).catch(() => S.suppliers || [])); }
async function partEdit(p) {
  const sups = await supCache();
  let sid = p.supplier_id || '';
  const I = (k, ph) => h('input', { value: p[k] || '', placeholder: ph || '' });
  const f = { code: I('code', 'Để trống: tự cấp LK-…'), name: I('name', 'Điện trở, Tụ, IC, LED…'), spec: I('spec', '10k 1%, 100nF 50V, STM32F103VET6…'), package: I('package', '0603, SOP-8, LQFP-100…'),
    maker: I('maker'), mpn: I('mpn'), unit: I('unit', 'cái'), location: I('location', 'Tủ A / ngăn 3'), min_stock: numIn(p.min_stock ?? ''), stock: numIn(0), note: h('textarea', { value: p.note || '' }),
    active: h('select', {}, h('option', { value: 1, selected: p.active !== 0 }, 'Đang dùng'), h('option', { value: 0, selected: p.active === 0 }, 'Ngừng')),
    category: h('select', {}, h('option', { value: 'part', selected: p.category !== 'supply' }, 'Linh kiện (điện trở, IC, LED…)'), h('option', { value: 'supply', selected: p.category === 'supply' }, 'Vật tư (thiếc, keo, vỏ, cáp, nguồn…)')) };
  const sup = combo(sups, s => s.name, sid, 'Nhà cung cấp chính…', s => { sid = s ? s.id : ''; });
  const btn = h('button', { class: 'btn' }, 'Lưu');
  let close;
  btn.onclick = () => {
    const a = {}; for (const k of ['code', 'name', 'spec', 'package', 'maker', 'mpn', 'unit', 'location']) a[k] = f[k].value.trim() || null;
    a.name = a.name || ''; a.min_stock = f.min_stock.value === '' ? null : +f.min_stock.value; a.note = f.note.value; a.active = +f.active.value; a.supplier_id = sid || null;
    a.category = f.category.value;
    if (p.id) a.id = p.id; else a.stock = +f.stock.value || 0;
    busy(btn, api('parts.save', a).then(async row => {
      for (const c of p._codes || []) await api('parts.code_add', { part_id: row.id, ...c }, true).catch(() => {});   // từ quét mã lạ
      toast('Đã lưu'); close(); S.parts = null; go('parts');
    }).catch(() => {}));
  };
  close = sheet(p.id ? (p.category === 'supply' ? 'Sửa vật tư' : 'Sửa linh kiện') : (p.category === 'supply' ? 'Vật tư mới' : 'Linh kiện mới'), grid(field('Nhóm', f.category), two(field('Mã', f.code), field('Đơn vị', f.unit)), field('Tên', f.name), two(field('Giá trị / thông số', f.spec), field('Kiểu chân', f.package)),
    two(field('Hãng', f.maker), field('Mã NSX (MPN)', f.mpn)), two(field('Vị trí kho', f.location), field('Báo khi tồn dưới', f.min_stock)), field('Nhà cung cấp chính', sup),
    !p.id && field('Tồn đầu kỳ', f.stock), field('Ghi chú', f.note), field('Trạng thái', f.active)),
    [btn, p.id && myRole() === 'owner' && h('button', { class: 'btn bad', onclick: () => { if (window.confirm(T('Xóa linh kiện này?'))) api('parts.delete', { id: p.id }).then(() => { close(); go('parts'); }).catch(() => {}); } }, 'Xóa')]);
}
let partRange = 'month';
function partHistory() {
  const box = h('div', { class: 'list' }, h('div', { class: 'empty' }, 'Đang tải…'));
  const load = () => { const [from, to] = rangeOf(partRange); api('parts.moves', { from, to }).then(rows => box.replaceChildren(...(rows.length ? rows.map(m =>
    h('div', { class: 'item' }, h('div', { class: 'l' }, dmy(m.at).slice(0, 5)), h('div', { class: 't' }, `${m.code || ''} ${m.part_name || '?'}`),
      h('div', { class: 'r' }, h('b', { style: `color:var(--${m.qty < 0 ? 'bad' : 'ok'})` }, `${m.qty > 0 ? '+' : ''}${num(m.qty)}`)),
      h('div', { class: 's' }, [T(PMOVE[m.kind] || m.kind), m.doc, m.note, m.by_name].filter(Boolean).join(' · ')))) : [h('div', { class: 'empty' }, 'Không có phiếu')]))).catch(() => {}); };
  sheet('Lịch sử nhập xuất linh kiện', grid(rangeSel(partRange, v => { partRange = v; load(); }), box));
  load();
}

// ---------- MUA VÀO: phiếu nhập + nhà cung cấp ----------
let purTab = 'list', purRange = 'month';
async function vPurchases(el) {
  const pick = t => { purTab = t; go('purchases'); };
  if (purTab === 'sup') {
    const rows = await supCache();
    el.replaceChildren(h('div', { class: 'card' }, segBar('sup', [['list', 'Phiếu nhập'], ['sup', 'Nhà cung cấp', rows.length]], pick, can('suppliers.save') && ['+ NCC', () => supEdit({})]),
      h('div', { class: 'list' }, rows.length ? rows.map(s => h('div', { class: 'item', onclick: () => supEdit(s) }, h('div', { class: 'l' }, '🏭'), h('div', { class: 't' }, s.name),
        h('div', { class: 'r' }, s.debt > 0 ? h('b', { style: 'color:var(--bad)' }, money(s.debt)) : ''), h('div', { class: 's' }, [s.code, s.phone, s.contact].filter(Boolean).join(' · ')))) :
        h('div', { class: 'empty' }, 'Chưa có nhà cung cấp'))));
    return;
  }
  const [from, to] = rangeOf(purRange);
  const rows = await api('purchases.list', { from, to });
  const done = rows.filter(p => p.status === 'done');
  el.replaceChildren(h('div', { class: 'card' }, segBar('list', [['list', 'Phiếu nhập'], ['sup', 'Nhà cung cấp']], pick, can('purchases.create') && ['+ Phiếu nhập', purchaseNew]),
    h('div', { class: 'row between' }, rangeSel(purRange, v => { purRange = v; go('purchases'); }), h('div', { class: 'total' }, money(done.reduce((s, p) => s + p.total, 0)))),
    h('p', { class: 'small muted' }, `${done.length} ${T('phiếu')} · ${T('còn nợ NCC')} ${money(done.reduce((s, p) => s + p.total - p.paid, 0))}`),
    h('div', { class: 'list' }, rows.length ? rows.map(p => h('div', { class: 'item', onclick: () => purchaseDetail(p.id) },
      h('div', { class: 'l' }, dmy(p.at).slice(0, 5)), h('div', { class: 't' }, p.supplier_name || 'Không ghi NCC'),
      h('div', { class: 'r' }, h('b', {}, money(p.total)), h('br'), p.status === 'void' ? h('span', { class: 'chip void' }, 'Đã hủy') : p.total > p.paid ? h('span', { style: 'color:var(--bad)' }, T('nợ ') + money(p.total - p.paid)) : h('span', { class: 'muted' }, 'Đã trả')),
      h('div', { class: 's' }, `${p.number} · ${p.lines} ${T('dòng')}${p.doc ? ' · ' + p.doc : ''}`))) : h('div', { class: 'empty' }, 'Chưa có phiếu nhập'))));
}
function supEdit(s) {
  const I = (k, ph, type) => h('input', { value: s[k] || '', placeholder: ph || '', type: type || 'text' });
  const f = { name: I('name'), code: I('code', 'Để trống: tự cấp'), phone: I('phone', '', 'tel'), email: I('email', '', 'email'), contact: I('contact', 'Người liên hệ'),
    website: I('website', 'lcsc.com, shop…'), tax_code: I('tax_code'), address: I('address'), note: h('textarea', { value: s.note || '' }) };
  const btn = h('button', { class: 'btn' }, 'Lưu');
  let close;
  btn.onclick = () => { const a = Object.fromEntries(Object.entries(f).map(([k, e]) => [k, e.value.trim() || null])); a.name = a.name || ''; if (s.id) a.id = s.id;
    busy(btn, api('suppliers.save', a).then(() => { toast('Đã lưu'); close(); S.suppliers = null; go('purchases'); }).catch(() => {})); };
  close = sheet(s.id ? 'Nhà cung cấp' : 'Nhà cung cấp mới', grid(field('Tên', f.name), two(field('Mã', f.code), field('Điện thoại', f.phone)), two(field('Người liên hệ', f.contact), field('Email', f.email)),
    two(field('Website / gian hàng', f.website), field('Mã số thuế', f.tax_code)), field('Địa chỉ', f.address), field('Ghi chú', f.note)),
    [btn, s.id && myRole() === 'owner' && h('button', { class: 'btn bad', onclick: () => { if (window.confirm(T('Xóa nhà cung cấp này?'))) api('suppliers.delete', { id: s.id }).then(() => { close(); S.suppliers = null; go('purchases'); }).catch(() => {}); } }, 'Xóa')]);
}
async function purchaseNew() {
  const [sups, parts] = await Promise.all([supCache(), partsCache()]);
  let sid = '';
  const sup = combo(sups, s => s.name, '', 'Nhà cung cấp…', s => { sid = s ? s.id : ''; });
  const lines = [], box = h('div', { class: 'lines' });
  const disc = numIn(0, 1000), vat = numIn(0, 1000), ship = numIn(0, 1000), paid = numIn('', 1000), doc = h('input', { placeholder: 'Số hóa đơn / đơn hàng NCC' }), note = h('input', {});
  const method = h('select', {}, Object.entries(METHOD).map(([v, l]) => h('option', { value: v }, l)));
  const totalEl = h('div', { class: 'total' });
  const sub = () => lines.reduce((s, l) => s + (+l.qty.value || 0) * (+l.price.value || 0), 0);
  const recalc = () => { const t = sub() - (+disc.value || 0) + (+vat.value || 0) + (+ship.value || 0); totalEl.textContent = money(t); paid.placeholder = String(Math.round(t)); };
  const add = (part, qty) => {
    const L = { qty: numIn(qty || 1), price: numIn(part && part.cost ? part.cost : '', 1) };
    L.sel = combo(parts, partLabel, part ? part.id : null, 'Gõ mã / tên linh kiện…', p => { if (p && !L.price.value) L.price.value = p.cost || ''; recalc(); });
    L.qty.oninput = L.price.oninput = recalc;
    const rm = h('button', { class: 'x', type: 'button', onclick: () => { lines.splice(lines.indexOf(L), 1); L.row.remove(); recalc(); } }, '✕');
    L.row = h('div', { class: 'line' }, L.sel, L.qty, L.price, rm);
    lines.push(L); box.append(L.row); recalc();
  };
  add();
  // Quét tem (LK-…, LCSC, Digi-Key / Mouser, mã vạch đã gắn) trong lúc mở phiếu -> thêm dòng, điền số lượng trên tem
  const scanAdd = async code => {
    let r;
    try { r = await lookupCode(code); } catch (e) { return; }
    if (r.kind === 'part') {
      let p = parts.find(x => x.id === r.id);
      if (!p) { p = await api('parts.get', { id: r.id }).catch(() => null); if (!p) return; parts.push(p); }
      const q = r.qty || 1, ex = lines.find(l => l.sel.value === p.id);
      if (ex) { ex.qty.value = (+ex.qty.value || 0) + q; recalc(); }
      else {
        const empty = lines.find(l => !l.sel.value && !l.sel.text);
        if (empty) { lines.splice(lines.indexOf(empty), 1); empty.row.remove(); }
        add(p, q);
      }
      if (navigator.vibrate) navigator.vibrate(40);
      toast(`+${num(q)} · ${p.code} ${p.name}`);
    } else if (r.kind === 'unknown') unknownCodeSheet({ ...r, onAttached: () => scanAdd(code) });   // gắn xong -> thêm luôn vào phiếu
    else toast('Mã này không phải linh kiện', true);
  };
  S.purScan = scanAdd;
  S.purScan.alive = () => box.isConnected;
  disc.oninput = vat.oninput = ship.oninput = recalc;
  const btn = h('button', { class: 'btn' }, 'Lưu phiếu nhập (cộng kho)');
  let close;
  btn.onclick = () => {
    const items = lines.filter(l => l.sel.value).map(l => ({ part_id: l.sel.value, qty: +l.qty.value, price: +l.price.value || 0 }));
    const total = sub() - (+disc.value || 0) + (+vat.value || 0) + (+ship.value || 0);
    busy(btn, api('purchases.create', { supplier_id: sid || null, items, discount: +disc.value || 0, vat: +vat.value || 0, ship: +ship.value || 0,
      paid: paid.value === '' ? total : +paid.value, method: method.value, doc: doc.value.trim() || null, note: note.value.trim() || null })
      .then(r => { toast(`Đã lưu ${r.number}`); close(); S.parts = null; go('purchases'); }).catch(() => {}));
  };
  close = sheet('Phiếu nhập mua', grid(field('Nhà cung cấp', sup), h('div', { class: 'small muted' }, 'Linh kiện · SL · Đơn giá'), box,
    h('div', { class: 'row' }, h('button', { class: 'btn ghost small', type: 'button', onclick: () => add() }, '+ Thêm dòng'), h('button', { class: 'btn ghost small', type: 'button', onclick: scanSheet }, '📷 Quét tem'),
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => partEdit({}) }, '+ Linh kiện mới')),
    h('p', { class: 'small muted' }, 'Quét tem bằng 📷 hoặc máy quét cầm tay (bấm ra ngoài ô nhập trước khi quét): tem kho LK-…, tem LCSC, Digi-Key / Mouser, mã vạch đã gắn → tự thêm dòng, điền số lượng trên tem.'),
    two(field('Chiết khấu (đ)', disc), field('VAT (đ)', vat)), two(field('Phí vận chuyển (đ)', ship), field('Đã trả (để trống = trả đủ)', paid)),
    two(field('Hình thức', method), field('Số chứng từ', doc)), field('Ghi chú', note),
    h('div', { class: 'row between' }, h('span', { class: 'muted' }, 'Tổng tiền'), totalEl)), btn);
}
function payBlock(d, op, done) {
  const left = d.total - d.paid;
  if (d.status !== 'done' || left <= 0) return null;
  const amt = numIn(left, 1000), m = h('select', {}, Object.entries(METHOD).map(([v, l]) => h('option', { value: v }, l)));
  return h('div', { class: 'row' }, h('div', { class: 'grow' }, field(op === 'purchases.pay' ? 'Trả thêm cho NCC (đ)' : 'Thu thêm của khách (đ)', amt)), m,
    h('button', { class: 'btn', onclick: e => busy(e.target, api(op, { id: d.id, amount: +amt.value, method: m.value }).then(() => { toast('Đã ghi'); done(); }).catch(() => {})) }, 'Ghi'));
}
async function purchaseDetail(id) {
  const p = await api('purchases.get', { id });
  let close;
  close = sheet(`Phiếu nhập ${p.number}`, grid(
    kv([['NCC', [p.supplier_name, p.supplier_phone].filter(Boolean).join(' · ')], ['Ngày', `${dmy(p.at)} ${hm(p.at)}`], ['Chứng từ', p.doc], ['Ghi chú', p.note],
      ['Trạng thái', p.status === 'void' ? [h('span', { class: 'chip void' }, 'Đã hủy'), ' ', p.void_reason || ''] : 'Đã nhập kho']]),
    h('div', { class: 'list' }, (p.items || []).map(it => h('div', { class: 'item' }, h('div', { class: 'l' }, `${num(it.qty)}×`), h('div', { class: 't' }, `${it.code || ''} ${it.name}`), h('div', { class: 'r' }, money(it.amount)), h('div', { class: 's' }, money(it.price) + (it.unit ? '/' + T(it.unit) : ''))))),
    kv([['Tiền hàng', money(p.subtotal)], p.discount && ['Chiết khấu', money(p.discount)], p.vat && ['VAT', money(p.vat)], p.ship && ['Vận chuyển', money(p.ship)],
      [h('b', {}, 'Tổng'), h('b', {}, money(p.total))], ['Đã trả', money(p.paid)], p.total > p.paid && ['Còn nợ', h('b', { style: 'color:var(--bad)' }, money(p.total - p.paid))]]),
    (p.payments || []).length && h('div', { class: 'small muted' }, p.payments.map(x => `${dmy(x.at)}: ${money(x.amount)} (${T(METHOD[x.method] || x.method)})`).join(' · ')),
    can('purchases.pay') && payBlock(p, 'purchases.pay', () => { close(); purchaseDetail(id); go('purchases'); })),
    myRole() === 'owner' && p.status === 'done' && h('button', { class: 'btn bad', onclick: () => {
      const reason = ask('Lý do hủy phiếu nhập? (kho sẽ trừ lại số đã nhập)');
      if (reason) api('purchases.void', { id, reason }).then(() => { toast('Đã hủy phiếu'); close(); go('purchases'); }).catch(() => {});
    } }, 'Hủy phiếu'));
}

// ---------- BÁN RA: phiếu bán + khách hàng ----------
let saleTab = 'list', saleRange = 'month';
async function custCache() { return (S.customers = await api('customers.list', { limit: 2000 }, true).catch(() => S.customers || [])); }
async function vSales(el) {
  const pick = t => { saleTab = t; go('sales'); };
  if (saleTab === 'cust') {
    const rows = await custCache();
    el.replaceChildren(h('div', { class: 'card' }, segBar('cust', [['list', 'Phiếu bán'], ['cust', 'Khách hàng', rows.length]], pick, can('customers.save') && ['+ Khách', () => custEdit({})]),
      h('div', { class: 'list' }, rows.length ? rows.map(c => h('div', { class: 'item', onclick: () => custDetail(c.id) }, h('div', { class: 'l' }, '👤'), h('div', { class: 't' }, c.name),
        h('div', { class: 'r' }, c.debt > 0 ? h('b', { style: 'color:var(--bad)' }, money(c.debt)) : '', h('br'), h('span', { class: 'muted' }, `${c.boards} ${T('mạch')}`)),
        h('div', { class: 's' }, [c.code, c.phone, c.contact].filter(Boolean).join(' · ')))) : h('div', { class: 'empty' }, 'Chưa có khách hàng'))));
    return;
  }
  const [from, to] = rangeOf(saleRange);
  const rows = await api('sales.list', { from, to });
  const done = rows.filter(s => s.status === 'done');
  el.replaceChildren(h('div', { class: 'card' }, segBar('list', [['list', 'Phiếu bán'], ['cust', 'Khách hàng']], pick, can('sales.create') && ['+ Phiếu bán', () => saleNew()]),
    h('div', { class: 'row between' }, rangeSel(saleRange, v => { saleRange = v; go('sales'); }), h('div', { class: 'total' }, money(done.reduce((s, x) => s + x.total, 0)))),
    h('p', { class: 'small muted' }, `${done.length} ${T('phiếu')} · ${T('khách còn nợ')} ${money(done.reduce((s, x) => s + x.total - x.paid, 0))}`),
    h('div', { class: 'list' }, rows.length ? rows.map(s => h('div', { class: 'item', onclick: () => saleDetail(s.id) },
      h('div', { class: 'l' }, dmy(s.at).slice(0, 5)), h('div', { class: 't' }, s.customer_name || 'Khách lẻ'),
      h('div', { class: 'r' }, h('b', {}, money(s.total)), h('br'), s.status === 'void' ? h('span', { class: 'chip void' }, 'Đã hủy') : s.total > s.paid ? h('span', { style: 'color:var(--bad)' }, T('nợ ') + money(s.total - s.paid)) : h('span', { class: 'muted' }, METHOD[s.method] || s.method)),
      h('div', { class: 's' }, `${s.number} · ${s.lines} ${T('dòng')}`))) : h('div', { class: 'empty' }, 'Chưa có phiếu bán'))));
}
function custEdit(c, after) {
  const I = (k, ph, type) => h('input', { value: c[k] || '', placeholder: ph || '', type: type || 'text' });
  const f = { name: I('name'), phone: I('phone', '', 'tel'), email: I('email', '', 'email'), contact: I('contact', 'Người liên hệ'), tax_code: I('tax_code'), address: I('address'), note: h('textarea', { value: c.note || '' }) };
  const btn = h('button', { class: 'btn' }, 'Lưu');
  let close;
  btn.onclick = () => { const a = Object.fromEntries(Object.entries(f).map(([k, e]) => [k, e.value.trim() || null])); a.name = a.name || ''; if (c.id) a.id = c.id;
    busy(btn, api('customers.save', a).then(r => { toast('Đã lưu'); close(); S.customers = null; if (after) after(r); else go('sales'); }).catch(() => {})); };
  close = sheet(c.id ? 'Sửa khách hàng' : 'Khách hàng mới', grid(field('Tên khách / công ty', f.name), two(field('Điện thoại', f.phone), field('Người liên hệ', f.contact)),
    two(field('Email', f.email), field('Mã số thuế', f.tax_code)), field('Địa chỉ', f.address), field('Ghi chú', f.note)),
    [btn, c.id && myRole() === 'owner' && h('button', { class: 'btn bad', onclick: () => { if (window.confirm(T('Xóa khách hàng này?'))) api('customers.delete', { id: c.id }).then(() => { close(); S.customers = null; go('sales'); }).catch(() => {}); } }, 'Xóa')]);
}
async function custDetail(id) {
  const c = await api('customers.get', { id });
  let close;
  close = sheet(c.name, grid(kv([['Mã', c.code], ['Điện thoại', c.phone], ['Liên hệ', c.contact], ['Email', c.email], ['MST', c.tax_code], ['Địa chỉ', c.address], ['Ghi chú', c.note]]),
    h('h3', {}, 'Phiếu bán'), h('div', { class: 'list' }, (c.sales || []).length ? c.sales.map(s => h('div', { class: 'item', onclick: () => { close(); saleDetail(s.id); } },
      h('div', { class: 'l' }, dmy(s.at).slice(0, 5)), h('div', { class: 't' }, s.number), h('div', { class: 'r' }, money(s.total)), h('div', { class: 's' }, s.status === 'void' ? T('Đã hủy') : s.total > s.paid ? T('nợ ') + money(s.total - s.paid) : ''))) : h('div', { class: 'empty' }, 'Chưa mua')),
    h('h3', {}, `Mạch đã mua (${(c.boards || []).length})`), h('div', { class: 'list' }, (c.boards || []).slice(0, 100).map(b => h('div', { class: 'item', onclick: () => { close(); boardDetail(b.uid); } },
      h('div', { class: 'l' }, boardIcon({ ...b, key_id: 1 })), h('div', { class: 't mono' }, uidFmt(b.uid)), h('div', { class: 'r' }, bchip(b.status)), h('div', { class: 's' }, [b.product_code || b.product_name, b.sold_at && T('bán ') + dmy(b.sold_at), b.warranty_until && T('BH đến ') + dmy(b.warranty_until)].filter(Boolean).join(' · ')))))),
    [can('sales.create') && h('button', { class: 'btn', onclick: () => { close(); saleNew(c); } }, '+ Phiếu bán cho khách này'),
     can('customers.save') && h('button', { class: 'btn ghost', onclick: () => { close(); custEdit(c); } }, 'Sửa')]);
}
async function saleNew(cust0) {
  const [custs] = await Promise.all([custCache(), refreshProducts()]);
  let cid = cust0 ? cust0.id : '';
  const cust = combo(custs, c => `${c.name}${c.phone ? ' · ' + c.phone : ''}`, cid, 'Khách hàng (để trống = khách lẻ)…', c => { cid = c ? c.id : ''; });
  const lines = [], box = h('div', { class: 'lines' });
  const disc = numIn(0, 1000), vat = numIn(0, 1000), ship = numIn(0, 1000), paid = numIn('', 1000), note = h('input', {});
  const method = h('select', {}, Object.entries(METHOD).map(([v, l]) => h('option', { value: v }, l)));
  const totalEl = h('div', { class: 'total' });
  const sub = () => lines.reduce((s, l) => s + (+l.qty.value || 0) * (+l.price.value || 0), 0);
  const recalc = () => { const t = sub() - (+disc.value || 0) + (+vat.value || 0) + (+ship.value || 0); totalEl.textContent = money(t); paid.placeholder = String(Math.round(t)); };
  const addRow = (L, labelEl) => { L.qty.oninput = L.price.oninput = recalc;
    const rm = h('button', { class: 'x', type: 'button', onclick: () => { lines.splice(lines.indexOf(L), 1); row.remove(); recalc(); } }, '✕');
    const row = h('div', { class: 'line' }, labelEl, L.qty, L.price, rm); lines.push(L); box.append(row); recalc(); };
  // mạch theo UID: quét / gõ UID
  const uidIn = h('input', { placeholder: 'Quét / gõ UID mạch rồi Enter', class: 'mono', autocapitalize: 'characters', autocomplete: 'off' });
  const addUid = async raw => {
    const u = uidFind(raw); if (!u) return toast('UID phải có 24 ký tự hex', true);
    if (lines.some(l => l.uid === u)) return toast('Mạch này đã có trong phiếu', true);
    const b = await api('boards.get', { uid: u }).catch(() => null); if (!b) return;
    if (b.status !== 'stock' && b.status !== 'returned') return toast(`Mạch ${uidFmt(u)}: ${T(BSTATUS[b.status] || b.status)}${b.customer_name ? ' – ' + b.customer_name : ''}`, true);
    const p = S.products.find(x => x.id === b.product_id);
    const L = { uid: u, board_id: b.id, qty: h('input', { type: 'number', value: 1, disabled: true }), price: numIn(p ? p.price : '', 1000) };
    addRow(L, h('div', { class: 'small' }, h('b', {}, b.product_code || b.product_name || 'Mạch'), h('div', { class: 'mono' }, uidFmt(u))));
    uidIn.value = '';
  };
  uidIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addUid(uidIn.value); } });
  S.saleScan = addUid;                       // máy quét / camera trong lúc mở phiếu -> thêm thẳng vào phiếu
  const addOther = () => {
    const L = { qty: numIn(1), price: numIn('', 1000) };
    L.sel = combo(S.products.filter(p => p.tracked === 0), p => `${p.name} (${T('tồn')} ${num(p.in_stock)})`, null, 'Hàng khác: chọn loại không theo UID, hoặc gõ tên…', p => { L.product = p; if (p) L.price.value = p.price; recalc(); });
    addRow(L, L.sel);
  };
  const btn = h('button', { class: 'btn' }, 'Lưu phiếu bán');
  let close;
  btn.onclick = () => {
    const items = lines.map(l => l.board_id ? { board_id: l.board_id, price: +l.price.value || 0 }
      : l.product ? { product_id: l.product.id, qty: +l.qty.value, price: +l.price.value || 0 } : { name: l.sel.text, qty: +l.qty.value, price: +l.price.value || 0 }).filter(x => x.board_id || x.product_id || x.name);
    const total = sub() - (+disc.value || 0) + (+vat.value || 0) + (+ship.value || 0);
    busy(btn, api('sales.create', { customer_id: cid || null, items, discount: +disc.value || 0, vat: +vat.value || 0, ship: +ship.value || 0,
      paid: paid.value === '' ? total : +paid.value, method: method.value, note: note.value.trim() || null })
      .then(r => { toast(`Đã lưu ${r.number}`); S.saleScan = null; close(); go('sales'); saleDetail(r.id); }).catch(() => {}));
  };
  close = sheet('Phiếu bán', grid(h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Khách hàng', cust)),
      h('button', { class: 'btn ghost small', onclick: () => custEdit({}, c => { custCache().then(() => { cid = c.id; toast(`${T('Đã thêm khách')} ${c.name} – ${T('chọn lại trong ô Khách hàng')}`); }); }) }, '+ Khách mới')),
    field('Mạch theo UID', uidIn), h('div', { class: 'small muted' }, 'Hàng · SL · Đơn giá'), box,
    h('div', { class: 'row' }, h('button', { class: 'btn ghost small', type: 'button', onclick: addOther }, '+ Hàng khác'), h('button', { class: 'btn ghost small', type: 'button', onclick: scanSheet }, '📷 Quét QR')),
    two(field('Chiết khấu (đ)', disc), field('VAT (đ)', vat)), two(field('Phí vận chuyển (đ)', ship), field('Đã thu (để trống = thu đủ)', paid)),
    two(field('Hình thức', method), field('Ghi chú', note)),
    h('div', { class: 'row between' }, h('span', { class: 'muted' }, 'Tổng tiền'), totalEl)), btn);
  disc.oninput = vat.oninput = ship.oninput = recalc;
  if (!('ontouchstart' in window)) uidIn.focus();
}
async function saleDetail(id) {
  const s = await api('sales.get', { id });
  const biz = S.biz || (S.biz = await api('spa.info').catch(() => null)) || {};
  let close;
  const body = h('div', { style: 'display:grid;gap:10px' },
    biz.biz_name && h('div', { class: 'bizhead' }, h('b', {}, biz.biz_name), h('div', { class: 'small muted' }, [biz.biz_tax && `${T('MST:')} ${biz.biz_tax}`, biz.biz_phone && `${T('SĐT:')} ${biz.biz_phone}`].filter(Boolean).join(' · ')),
      biz.biz_addr && h('div', { class: 'small muted' }, biz.biz_addr)),
    kv([['Khách', [s.customer_name || T('Khách lẻ'), s.customer_phone].filter(Boolean).join(' · ')], s.customer_address && ['Địa chỉ', s.customer_address], s.customer_tax && ['MST', s.customer_tax],
      ['Ngày', `${dmy(s.at)} ${hm(s.at)}`], ['Thanh toán', METHOD[s.method] || s.method], s.note && ['Ghi chú', s.note],
      ['Trạng thái', s.status === 'void' ? [h('span', { class: 'chip void' }, 'Đã hủy'), ' ', s.void_reason || ''] : 'Đã bán']]),
    h('div', { class: 'list' }, (s.items || []).map(it => h('div', { class: 'item', onclick: () => it.uid && boardDetail(it.uid) }, h('div', { class: 'l' }, `${num(it.qty)}×`), h('div', { class: 't' }, it.name), h('div', { class: 'r' }, money(it.amount)), h('div', { class: 's' }, money(it.price))))),
    kv([['Tiền hàng', money(s.subtotal)], s.discount && ['Chiết khấu', money(s.discount)], s.vat && ['VAT', money(s.vat)], s.ship && ['Vận chuyển', money(s.ship)],
      [h('b', {}, 'Tổng'), h('b', {}, money(s.total))], ['Đã thu', money(s.paid)], s.total > s.paid && ['Còn nợ', h('b', { style: 'color:var(--bad)' }, money(s.total - s.paid))]]));
  close = sheet(`Phiếu bán ${s.number}`, grid(body, can('sales.pay') && payBlock(s, 'sales.pay', () => { close(); saleDetail(id); go('sales'); })),
    [h('button', { class: 'btn ghost', onclick: () => { const a = h('div', { class: 'print-area' }, body.cloneNode(true)); document.body.append(a); setTimeout(() => { window.print(); setTimeout(() => a.remove(), 500); }, 100); } }, '🖨 In phiếu'),
     (s.items || []).some(i => i.uid) && h('button', { class: 'btn ghost', onclick: () => printLabels(s.items.filter(i => i.uid).map(i => ({ uid: i.uid, product_name: i.name.split(' – ')[0] }))) }, '🏷 In tem'),
     myRole() === 'owner' && s.status === 'done' && h('button', { class: 'btn bad', onclick: () => {
       const reason = ask('Lý do hủy phiếu bán? (mạch trở lại kho)');
       if (reason) api('sales.void', { id, reason }).then(() => { toast('Đã hủy phiếu'); close(); go('sales'); }).catch(() => {});
     } }, 'Hủy phiếu')]);
}

// ---------- THỐNG KÊ (trước là Báo cáo) ----------
let repRange = 'month';
async function vReports(el) {
  const [from, to] = rangeOf(repRange);
  const r = await api('reports.summary', { from, to });
  const st = (l, v, c) => h('div', { class: 'stat' }, l, h('b', { style: c ? `color:var(--${c})` : '' }, v));
  el.replaceChildren(h('div', { class: 'card' }, rangeSel(repRange, v => { repRange = v; go('reports'); }),
    h('div', { class: 'stats' }, st('Doanh thu', money(r.sales.total)), st('Đã thu', money(r.sales.paid)), st('Mua vào', money(r.purchases.total)), st('Đã trả NCC', money(r.purchases.paid))),
    h('div', { class: 'stats' }, st('Mạch làm ra (đã tạo mã)', r.boards.made), st('Mạch bán', r.boards.sold), st('Mạch trong kho', r.boards.in_stock)),
    h('h3', {}, 'Công nợ (toàn bộ)'),
    h('div', { class: 'stats' }, st('Khách còn nợ', money(r.debts.receivable), r.debts.receivable > 0 ? 'bad' : ''), st('Còn nợ NCC', money(r.debts.payable), r.debts.payable > 0 ? 'bad' : '')),
    h('h3', {}, 'Kho linh kiện'),
    h('div', { class: 'stats' }, st('Giá trị tồn', money(r.stock_value.v)), st('Mã linh kiện', r.stock_value.n || 0), st('Sắp hết', r.stock_value.low || 0, r.stock_value.low ? 'bad' : '')),
    h('h3', {}, 'Bán chạy'),
    h('div', { class: 'list' }, (r.top_products || []).length ? r.top_products.map(x => h('div', { class: 'item' }, h('div', { class: 'l' }, `${num(x.qty)}×`), h('div', { class: 't' }, x.name), h('div', { class: 'r' }, money(x.amount)), h('div', { class: 's' }))) : h('div', { class: 'empty' }, 'Chưa có')),
    h('h3', {}, 'Lệnh sản xuất đang mở'),
    h('div', { class: 'list' }, (r.wo_open || []).length ? r.wo_open.map(o => h('div', { class: 'item' }, h('div', { class: 'l' }, `${o.qty_plan}×`), h('div', { class: 't' }, `${o.number} · ${o.product_name || ''}`), h('div', { class: 'r' }, wchip(o.status)), h('div', { class: 's' }, `${T('đã xuất LK')} ${o.parts_issued}/${o.qty_plan} · ${T('mạch có UID')} ${o.boards}`))) : h('div', { class: 'empty' }, 'Không có'))));
}

// ---------- TÀI KHOẢN (vai trò sản xuất) ----------
// Tab Tài khoản: 2 mục - tài khoản người dùng / điện thoại, máy tính đã ghép (trước là tab Thiết bị)
const accSeg = cur => segBar(cur, [['users', '👥 Tài khoản'], ['devices', '📱 Điện thoại / máy tính'], ['helpers', '🖥 Trợ giúp từ xa'], ['rtvideo', '🎬 RT Videos']], k => { S.accTab = k; go('staff'); });
async function vStaff(el) {
  if (S.accTab === 'devices') return vDevices(el);
  if (S.accTab === 'helpers') return vHelpers(el);
  if (S.accTab === 'rtvideo') return vRtvideo(el);
  const ORDER = { chairman: 0, ceo: 1, owner: 2, assistant: 3, store: 4, tech: 5, sales: 6 };
  const rows = (await api('staff.list')).sort((a, b) => ((ORDER[a.role] ?? 9) - (ORDER[b.role] ?? 9)) || String(a.display_name || a.username).localeCompare(String(b.display_name || b.username), 'vi'));
  el.replaceChildren(h('div', { class: 'card' }, accSeg('users'), h('button', { class: 'btn', onclick: () => staffEdit({}) }, '+ Thêm tài khoản'),
    h('p', { class: 'small muted' }, 'Mỗi người một tài khoản riêng. Trợ lý: như Quản lý nhưng không quản lý tài khoản, thiết bị, cài đặt hệ thống, trợ giúp từ xa. Thủ kho: linh kiện, mua vào. Kỹ thuật: sản xuất, Tạo mã. Bán hàng: khách, phiếu bán.'),
    h('div', { class: 'list' }, rows.map(u => h('div', { class: 'item', onclick: () => staffEdit(u) },
      h('div', { class: 'l' }, RANK[u.role] ? h('img', { src: 'icon-192.png', alt: '', style: 'width:28px;height:28px;border-radius:7px;display:block' }) : '👤'), h('div', { class: 't' }, u.display_name || u.username),
      h('div', { class: 'r' }, h('span', { class: 'chip' }, ROLE[u.role] || u.role), u.active ? '' : [h('br'), h('span', { class: 'chip cancelled' }, 'Khóa')]),
      h('div', { class: 's' }, [u.staff_code, u.title, u.username, u.phone].filter(Boolean).join(' · ')))))));
}
function staffEdit(u) {
  const isNew = !u.id;
  const f = { username: h('input', { value: u.username || '', autocapitalize: 'none' }), display_name: h('input', { value: u.display_name || '' }),
    role: h('select', {}, Object.entries(ROLE).filter(([v]) => v !== 'sysadmin' && ((RANK[v] || 0) <= (RANK[S.me.role] || 0) || v === u.role))
      .map(([v, l]) => h('option', { value: v, selected: v === (u.role || 'tech') }, l))),
    phone: h('input', { type: 'tel', value: u.phone || '' }), password: h('input', { type: 'password', autocomplete: 'new-password', placeholder: isNew ? '' : 'Để trống nếu không đổi' }),
    staff_code: h('input', { value: u.staff_code || '' }), title: h('input', { value: u.title || '', placeholder: 'Kỹ thuật viên, Thủ kho…' }),
    xuong: h('input', { value: u.xuong || '', placeholder: T('để trống = thấy mọi xưởng') }),
    active: h('select', {}, h('option', { value: 1, selected: u.active !== 0 }, 'Đang hoạt động'), h('option', { value: 0, selected: u.active === 0 }, 'Khóa tài khoản')) };
  // xưởng: chỉ có tác dụng với vai trò Kỹ thuật (chỉ thấy máy RT Videos của xưởng đó)
  const xl = xuongList([]), xRow = h('div', {}, field('Xưởng (Kỹ thuật chỉ thấy máy RT Videos của xưởng này)', f.xuong), xl.el);
  f.xuong.setAttribute('list', xl.id);
  const xShow = () => { xRow.style.display = f.role.value === 'tech' ? '' : 'none'; };
  f.role.addEventListener('change', xShow); xShow();
  api('rtvideo.list', {}, true).then(x => xl.el.replaceChildren(...(x.xuongs || []).map(v => h('option', { value: v })))).catch(() => {});
  const btn = h('button', { class: 'btn' }, 'Lưu');
  let close;
  btn.onclick = () => {
    const a = { username: f.username.value.trim(), display_name: f.display_name.value.trim(), role: f.role.value, phone: f.phone.value.trim(), active: +f.active.value,
      staff_code: f.staff_code.value.trim() || null, title: f.title.value.trim() || null, xuong: f.xuong.value.trim() || null };
    if (f.password.value) a.password = f.password.value;
    if (!isNew) a.id = u.id;
    busy(btn, api('staff.save', a).then(() => { toast('Đã lưu'); close(); loadCaches(); go('staff'); }).catch(() => {}));
  };
  close = sheet(isNew ? 'Tài khoản mới' : 'Sửa tài khoản', grid(field('Tên đăng nhập', f.username), field('Tên hiển thị', f.display_name), field('Vai trò', f.role),
    two(field('Mã NV', f.staff_code), field('Chức vụ', f.title)), xRow, field('Điện thoại', f.phone), field(isNew ? 'Mật khẩu (ít nhất 6 ký tự)' : 'Mật khẩu mới', f.password), field('Trạng thái', f.active)),
    [btn, !isNew && u.id !== S.me.id && h('button', { class: 'btn bad', onclick: () => { if (window.confirm(T('Xóa tài khoản này?'))) api('staff.delete', { id: u.id }).then(() => { close(); go('staff'); }).catch(() => {}); } }, 'Xóa')]);
}

// ---------- tìm nhanh ----------
function quickSearch() {
  const q = h('input', { type: 'search', placeholder: 'UID mạch, mã / tên linh kiện, khách, NCC, số phiếu BH- / PN- / LSX-…', autocomplete: 'off' });
  const box = h('div', { style: 'display:grid;gap:6px' });
  let t, close;
  const item = (icon, title, sub, onclick) => h('div', { class: 'item', onclick: () => { close(); onclick(); } }, h('div', { class: 'l' }, icon), h('div', { class: 't' }, title), h('div', { class: 'r' }), h('div', { class: 's' }, sub || ''));
  const grp = (g, title, rows, f) => { if ((rows || []).length) g.push(h('div', { class: 'grp' }, title), h('div', { class: 'list' }, rows.map(f))); };
  const run = () => {
    const v = q.value.trim();
    if (!v) return box.replaceChildren();
    api('search.all', { q: v }, true).then(r => {
      const g = [];
      grp(g, 'Mạch', r.boards, b => item(boardIcon(b), uidFmt(b.uid), [b.product_name, T(BSTATUS[b.status] || '')].filter(Boolean).join(' · '), () => boardDetail(b.uid)));
      grp(g, 'Linh kiện', r.parts, p => item('▪', `${p.code} · ${p.name}`, `${p.spec || ''} · ${T('tồn')} ${num(p.stock)} ${T(p.unit || '')}`, () => partSheet(p.id)));
      grp(g, 'Loại mạch', r.products, p => item('▣', p.name, p.code, () => bomSheet(p.id)));
      grp(g, 'Lệnh sản xuất', r.work_orders, o => item('🛠', o.number, `${o.product_name || ''} · ${T(WSTATUS[o.status] || o.status)}`, () => woDetail(o.id)));
      grp(g, 'Khách hàng', r.customers, c => item('👤', c.name, [c.phone, c.code].filter(Boolean).join(' · '), () => custDetail(c.id)));
      grp(g, 'Nhà cung cấp', r.suppliers, s => item('🏭', s.name, [s.phone, s.code].filter(Boolean).join(' · '), () => supEdit(s)));
      grp(g, 'Phiếu bán', r.sales, s => item('🧾', `${s.number} · ${money(s.total)}`, `${s.customer_name || T('Khách lẻ')} · ${dmy(s.at)}`, () => saleDetail(s.id)));
      grp(g, 'Phiếu nhập', r.purchases, p => item('📥', `${p.number} · ${money(p.total)}`, `${p.supplier_name || ''} · ${dmy(p.at)}`, () => purchaseDetail(p.id)));
      box.replaceChildren(...(g.length ? g : [h('div', { class: 'empty' }, 'Không tìm thấy')]));
    }).catch(() => {});
  };
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 200); });
  close = sheet('Tìm nhanh', h('div', { style: 'display:grid;gap:10px' }, q, box));
}

// ---------- điện thoại / máy tính đã ghép (trong tab Tài khoản) ----------
async function vDevices(el) {
  const rows = (await api('devices.list')).filter(d => !d.revoked);   // máy đã thu hồi: không hiện nữa
  const code = purpose => api('devices.pair_code', { purpose }).then(r => {
    const end = Date.now() + r.expires_min * 60000;
    const left = h('p', { class: 'small muted' });
    const tm = setInterval(() => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); left.textContent = T(s ? `Hết hạn sau ${Math.floor(s / 60)}:${pad(s % 60)}` : 'Đã hết hạn'); if (!s) clearInterval(tm); }, 1000);
    sheet('Mã ghép điện thoại / máy tính', h('div', { style: 'display:grid;gap:10px;justify-items:center;text-align:center' },
      h('div', { class: 'qr' }, qrImg(pairLink(r.code))),
      h('div', { class: 'mono', style: 'font-size:20px;overflow-wrap:anywhere' }, r.code), left,
      h('p', { class: 'small muted' }, 'Trên máy mới: mở app LED Factory → "📷 Quét mã QR" (hoặc quét bằng camera điện thoại khi cùng mạng nội bộ), hoặc gõ mã 26 ký tự. Mã chỉ dùng được một lần.')));
  }).catch(() => {});
  el.replaceChildren(h('div', { class: 'card' }, accSeg('devices'),
    h('p', { class: 'small muted' }, 'Điện thoại, máy tính đã ghép với hệ thống để dùng app. Mỗi máy ghép một lần; người dùng đăng nhập tài khoản của mình trên máy đó. Mất máy: bấm vào máy → Thu hồi.'),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => code('staff') }, '+ Ghép điện thoại / máy tính')),
    h('div', { class: 'list' }, rows.map(d => h('div', { class: 'item', onclick: () => deviceSheet(d) },
      h('div', { class: 'l' }, h('span', { class: 'dot ' + (d.revoked ? 'none' : d.online ? (d.online.lan ? 'lan' : d.online.p2p ? 'p2p' : 'channel') : '') })),
      h('div', { class: 't' }, d.name, d.this ? ' (máy này)' : ''),
      h('div', { class: 'r small' }, d.revoked ? h('span', { class: 'chip cancelled' }, 'Đã thu hồi') : d.online ? (d.online.lan ? 'Nội bộ' : d.online.p2p ? 'P2P' : d.online.via) : d.last_seen ? dmy(d.last_seen) : '—'),
      h('div', { class: 's' }, `${d.user || T('chưa đăng nhập')} · ${d.id}`))))));
}
function deviceSheet(d) {
  const name = h('input', { value: d.name });
  let close;
  close = sheet(d.name, h('div', { style: 'display:grid;gap:10px' },
    h('dl', { class: 'kv' }, h('dt', {}, 'Mã máy'), h('dd', { class: 'mono' }, d.id), h('dt', {}, 'Ghép lúc'), h('dd', {}, d.created_at ? `${dmy(d.created_at)} ${hm(d.created_at)}` : '—'),
      h('dt', {}, 'Người dùng'), h('dd', {}, d.user || '—'), h('dt', {}, 'Lần cuối'), h('dd', {}, d.last_seen ? `${dmy(d.last_seen)} ${hm(d.last_seen)}` : '—')),
    field('Tên máy', name)),
    [h('button', { class: 'btn', onclick: () => api('devices.rename', { id: d.id, name: name.value.trim() }).then(() => { close(); go('staff'); }).catch(() => {}) }, 'Đổi tên'),
     !d.this && !d.revoked && h('button', { class: 'btn bad', onclick: () => { if (window.confirm(T(`Thu hồi "${d.name}"? Máy này sẽ không kết nối được nữa.`))) api('devices.revoke', { id: d.id }).then(() => { toast('Đã thu hồi'); close(); go('staff'); }).catch(() => {}); } }, 'Thu hồi')]);
}

// ---------- TRỢ GIÚP TỪ XA: máy chủ xem / điều khiển máy tính cài "LED Factory Trợ giúp" (helper/) ----------
// Chỉ chiều hệ thống → máy trợ giúp. Xem / điều khiển / chạy lệnh: tài khoản quản lý, từ máy chủ hoặc điện thoại / máy tính khác (máy chủ kiểm tra quyền).
const HPATH = { 1: 'Nội bộ', 2: 'P2P qua Internet', 3: 'Internet chậm (chưa P2P)' };
async function vHelpers(el) {
  const r = await api('helper.list');
  const rows = r.helpers || [];
  el.replaceChildren(h('div', { class: 'card' }, accSeg('helpers'),
    h('p', { class: 'small muted' }, 'Máy tính Windows đã cài "LED Factory Trợ giúp": máy chủ xem và điều khiển màn hình, chạy lệnh, cập nhật trợ giúp. Cài trên máy cần hỗ trợ: Hệ thống → Kết nối → Tải trợ giúp từ xa, rồi Ghép trợ giúp với máy chủ.'),
    h('div', { class: 'list' }, rows.length ? rows.map(d => {
      const st = d.state || {};
      return h('div', { class: 'item', onclick: () => helperSheet(d, r) },
        h('div', { class: 'l' }, h('span', { class: 'dot ' + (d.online ? 'lan' : '') })),
        h('div', { class: 't' }, d.name),
        h('div', { class: 'r small' }, d.online ? (st.rd === 1 ? 'Đang hỗ trợ' : HPATH[d.path] || 'Sẵn sàng') : (d.last_seen ? dmy(d.last_seen) : '—')),
        h('div', { class: 's' }, [st.user, st.w ? `${st.w} x ${st.h}` : '', st.ver ? `${T('bản')} ${st.ver}` : ''].filter(Boolean).join(' · ') || d.id));
    }) : h('div', { class: 'empty' }, 'Chưa có máy nào cài trợ giúp'))));
}
// 2026-12-21: XƯỞNG - mỗi máy RT Videos thuộc 1 xưởng (tên tự do); tài khoản Kỹ thuật có xưởng chỉ thấy máy của xưởng đó
const xuongList = names => { const id = 'dl-xuong-' + Math.random().toString(36).slice(2, 8);
  return { id, el: h('datalist', { id }, (names || []).map(x => h('option', { value: x }))) }; };
const rtvAvail = (r, i) => ((i || {}).os === 'mac' ? r.avail_mac : r.avail_ver) || 0;   // bản app trên máy chủ cho máy đó (Windows / Mac)
// ---------- RT VIDEOS: máy tính chạy "RT Videos editor" (RTvideos.exe) điều khiển card LED ----------
// Máy chủ ra lệnh (nhóm / clip / thứ tự / im lặng), gửi video vào 1 nhóm, gửi bản cập nhật FPGA (file đặt sẵn trong web/rtvideo/fw và web/rtvideo/video).
async function vRtvideo(el) {
  const r = await api('rtvideo.list');
  const rows = r.apps || [];
  const pairBtn = h('button', { class: 'btn ghost small', onclick: () => busy(pairBtn, api('rtvideo.pair_code', {}).then(x => {
    // 1 dòng cho app (RTvideos.exe tự tách mã + địa chỉ khi dán): RTV1:<mã>@<ip>[,<ip>]:<cổng>
    const line = `RTV1:${x.code}@${(x.lan || []).join(',')}:${x.port}`;
    const box = h('input', { value: line, readonly: true, class: 'mono', style: 'width:100%', onclick: e => e.target.select() });
    const cp = h('button', { class: 'btn small', onclick: () => {
      box.select();
      (navigator.clipboard ? navigator.clipboard.writeText(line) : Promise.reject()).then(() => { cp.textContent = T('Đã chép'); })
        .catch(() => { try { document.execCommand('copy'); cp.textContent = T('Đã chép'); } catch (e) { toast('Chọn dòng trên rồi chép bằng tay'); } });
    } }, '📋 Chép dòng ghép');
    const share = navigator.share && h('button', { class: 'btn ghost small', onclick: () => navigator.share({ text: line }).catch(() => {}) }, '📤 Gửi sang máy tính (Zalo…)');
    sheet('Ghép RT Videos', h('div', { style: 'display:grid;gap:10px' },
      h('p', { class: 'small muted' }, 'Gửi dòng ghép dưới đây sang máy chạy RT Videos (Zalo, tin nhắn…), chép nó, rồi trong app bấm Ctrl+I: app tự điền (hoặc bấm "Dán dòng ghép"). Chỉ cần mã: app tự tìm máy chủ trong mạng nội bộ, không thấy thì ghép qua Internet. QR chứa đúng dòng này. Mã dùng 1 lần, hết hạn sau ' + x.expires_min + ' phút.'),
      box, h('div', { class: 'row' }, cp, share),
      h('div', { style: 'text-align:center' }, qrImg(line)),
      h('dl', { class: 'kv' }, h('dt', {}, 'Mã ghép'), h('dd', { class: 'mono', style: 'font-size:1.2em' }, x.code),
        h('dt', {}, 'Địa chỉ máy chủ'), h('dd', { class: 'mono' }, (x.lan || []).map(a => `${a}:${x.port}`).join(', ') || '—'))), []);
  })).catch(() => {}) }, '🔗 Tạo mã ghép RT Videos');
  el.replaceChildren(h('div', { class: 'card' }, accSeg('rtvideo'),
    h('p', { class: 'small muted' }, 'Máy tính chạy RT Videos (điều khiển card LED): chọn nhóm / video đang phát, gửi video lên card, cập nhật firmware card. Video, firmware và bản app đặt sẵn trên máy chủ: data\\rtvideo\\video, data\\rtvideo\\fw, data\\rtvideo\\app (tên file không dấu, không dấu cách).'),
    h('p', { class: 'small muted' }, 'App chưa ghép mã tự nối vào hệ thống và hiện ở đây là "Khách" (chỉ báo trạng thái). Bấm vào nó, so mã xác nhận với mã trong app (Ctrl+I), khớp thì bấm Duyệt để app nhận đủ lệnh.'),
    h('div', { class: 'row' }, pairBtn, rows.some(d => d.vitri) && h('button', { class: 'btn ghost small', onclick: () => rtvMap(rows, r) }, '🗺 Bản đồ')),
    r.my_xuong && h('p', { class: 'small' }, T('Tài khoản của bạn chỉ thấy máy của xưởng'), ' ', h('b', {}, r.my_xuong), T(' (và app khách).')),
    h('div', { class: 'list' }, rows.length ? rows.flatMap((d, i) => {
      const st = (d.state || {}).st || {}, inf = (d.state || {}).info || {};
      const grp = d.guest ? T('Khách (chưa duyệt)') : d.xuong ? T('Xưởng') + ' ' + d.xuong : T('Chưa xếp xưởng'), prev = rows[i - 1];
      const head = (!prev || grp !== (prev.guest ? T('Khách (chưa duyệt)') : prev.xuong ? T('Xưởng') + ' ' + prev.xuong : T('Chưa xếp xưởng'))) &&
        h('div', { class: 'small muted', style: 'padding:8px 4px 2px;font-weight:600' }, (d.guest ? '👤 ' : '🏭 ') + grp);
      return [head, h('div', { class: 'item', onclick: () => rtvSheet(d, r) },
        h('div', { class: 'l' }, h('span', { class: 'dot ' + (d.online ? 'lan' : '') })),
        h('div', { class: 't' }, d.guest ? h('span', { class: 'chip plan' }, 'Khách - chờ duyệt') : '', d.guest ? ' ' : '', (d.state || {}).help_at ? h('span', { class: 'chip void' }, '🆘 Xin hỗ trợ') : '', (d.state || {}).help_at ? ' ' : '', (d.state || {}).ky ? h('span', { class: 'chip plan' }, '🔑 ' + T('Xin ký') + ' ' + ((d.state.ky.cards || []).length) + ' card') : '', (d.state || {}).ky ? ' ' : '', d.name),
        h('div', { class: 'r small' }, d.online ? `${d.path === 1 ? '' : '🌐 '}${st.cards ? st.cards + ' card' : 'Chưa thấy card'}` : (d.last_seen ? dmy(d.last_seen) : '—')),
        h('div', { class: 's' }, [inf.host, inf.ver ? `${T('bản')} ${inf.ver}${rtvAvail(r, inf) > inf.ver ? ' → ' + rtvAvail(r, inf) : ''}` : '', st.groups && st.group >= 0 ? `${T('Nhóm')}: ${st.groups[st.group] || st.group + 1}` : '', st.live ? 'Đang phát trực tiếp' : '', rtvPlace(d.vitri) ? '📍 ' + rtvPlace(d.vitri) : ''].filter(Boolean).join(' · ') || d.id))]; }).filter(Boolean) : h('div', { class: 'empty' }, 'Chưa có máy RT Videos nào nối vào'))));
}
// vị trí gần đúng của máy RT Videos (theo IP công cộng, chỉ chủ thấy): {vitri: 0 chưa chọn / 1 đồng ý / 2 không, geo, at}
function rtvPlace(v, long) {
  if (!v) return '';
  if (v.vitri === 2) return long ? T('Người dùng không cho chia sẻ vị trí') : '';
  if (v.vitri !== 1) return long ? T('Không có (người dùng không đồng ý chia sẻ, hoặc app bản cũ)') : '';
  const g = v.geo;
  if (!g) return long ? T('Đồng ý chia sẻ, chưa tra được vị trí') : '';
  const isp = (g.nha_mang || '').replace(/\s*\(AS\d+\)$/, '');
  const where = g.nuoc === 'VN' ? [g.tinh, g.thanh_pho && g.thanh_pho !== g.tinh ? g.thanh_pho : ''].filter(Boolean).join(', ') : (g.nuoc ? T('Nước ngoài') + ' (' + g.nuoc + ')' : T('Không rõ'));
  return [where, isp].filter(Boolean).join(' · ') + (long ? ` (IP ${g.ip}, ${dmy(v.at)})` : '');
}
// cấu hình máy nội bộ (chỉ chủ thấy): {win, cpu, luong, ram, gpu[], mh, pixel, map, at}
function rtvCfg(c, short) {
  if (!c) return '';
  const w = String(c.win || '').split('.'), win = w[0] === '10' ? `Windows ${+w[2] >= 22000 ? 11 : 10} (${w[2]})` : 'Windows ' + (c.win || '?');
  return (short ? [c.cpu, c.ram ? c.ram + ' GB RAM' : '', (c.gpu || []).join(' + ')]
    : [win, c.cpu ? `${c.cpu} (${c.luong} ${T('luồng')})` : '', c.ram ? `RAM ${c.ram} GB` : '', (c.gpu || []).join(' + '), c.mh ? `${T('Màn hình')} ${c.mh}` : '',
      `${T('Mạch LED pixel đang cắm')}: ${c.pixel || 0}`, c.map ? T('Đang mở RT Mapping') : '']).filter(Boolean).join(' · ');
}
// Bản đồ máy RT Videos (Leaflet + OpenStreetMap; Leaflet nạp khi mở lần đầu, chép sẵn trong lib/leaflet)
let _leaflet;
function loadLeaflet() {
  if (window.L && window.L.map) return Promise.resolve();
  return _leaflet || (_leaflet = new Promise((ok, bad) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'lib/leaflet/leaflet.css';
    document.head.appendChild(css);
    const sc = document.createElement('script');
    sc.src = 'lib/leaflet/leaflet.js';
    sc.onload = () => ok();
    sc.onerror = () => { _leaflet = null; bad(new Error(T('Không tải được thư viện bản đồ'))); };
    document.head.appendChild(sc);
  }));
}
function rtvMap(rows, info) {
  const pts = rows.filter(d => d.vitri && d.vitri.vitri === 1 && d.vitri.geo && typeof d.vitri.geo.lat === 'number');
  const box = h('div', { style: 'height:62vh;min-height:320px;border-radius:12px;overflow:hidden;background:#e5e3df' });
  const no = rows.filter(d => !pts.includes(d)), on = rows.filter(d => d.online).length;
  const line = d => h('div', {},
    h('a', { href: '#', onclick: e => { e.preventDefault(); close(); rtvSheet(d, info); } }, d.name),
    h('div', { class: 'small muted' }, (d.online ? '🟢 ' + T('đang kết nối') : '⚪ ' + T('lần cuối') + ' ' + (d.last_seen ? dmy(d.last_seen) : '—')) + (d.cfg ? ' · ' + rtvCfg(d.cfg, 1) : '')));
  const close = sheet('Bản đồ máy RT Videos', h('div', { style: 'display:grid;gap:8px' },
    h('div', { class: 'row' }, h('b', {}, `${rows.length} ${T('máy')}`), h('span', {}, `🟢 ${on} ${T('đang kết nối')}`), h('span', {}, `⚪ ${rows.length - on} ${T('không kết nối')}`), h('span', {}, `📍 ${pts.length} ${T('có vị trí')}`)), box,
    no.length > 0 && h('div', { class: 'card', style: 'display:grid;gap:6px' }, h('b', {}, `${T('Chưa có vị trí')} (${no.length})`), no.map(line)),
    h('p', { class: 'small muted' }, `${pts.length}/${rows.length} ${T('máy có vị trí. Ghim đặt ở giữa tỉnh/thành theo IP, không phải đúng chỗ đặt máy. Xanh = có máy đang kết nối, xám = không. Máy khách chỉ có vị trí khi người dùng đã bấm Đồng ý.')}`)), []);
  loadLeaflet().then(() => {
    const map = L.map(box).setView([16.2, 106.3], 5);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · IP Geolocation by <a href="https://db-ip.com" target="_blank" rel="noopener">DB-IP</a>' }).addTo(map);
    const groups = new Map();                       // cùng toạ độ (cùng tỉnh/thành) -> 1 ghim
    for (const d of pts) {
      const k = d.vitri.geo.lat.toFixed(3) + ',' + d.vitri.geo.lon.toFixed(3);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(d);
    }
    const ll = [];
    for (const list of groups.values()) {
      const g = list[0].vitri.geo, on = list.some(d => d.online), p = [g.lat, g.lon];
      ll.push(p);
      const pop = h('div', { style: 'display:grid;gap:6px;min-width:180px' },
        h('b', {}, rtvPlace({ vitri: 1, geo: Object.assign({}, g, { nha_mang: '' }) }) || '—'),
        list.map(d => h('div', {},
          h('a', { href: '#', onclick: e => { e.preventDefault(); close(); rtvSheet(d, info); } }, d.name),
          h('div', { class: 'small' }, (d.online ? '🟢 ' + T('đang kết nối') : '⚪ ' + T('lần cuối') + ' ' + (d.last_seen ? dmy(d.last_seen) : '—')) +
            ((d.vitri.geo.nha_mang || '') ? ' · ' + d.vitri.geo.nha_mang.replace(/\s*\(AS\d+\)$/, '') : '')),
          d.cfg && h('div', { class: 'small' }, rtvCfg(d.cfg, 1)))));
      L.circleMarker(p, { radius: Math.min(22, 9 + list.length * 2), color: on ? '#15803d' : '#4b5563', fillColor: on ? '#22c55e' : '#9ca3af', fillOpacity: 0.85, weight: 2 })
        .addTo(map).bindPopup(pop).bindTooltip(String(list.length), { permanent: true, direction: 'center', className: 'rtv-pin' });
    }
    if (ll.length === 1) map.setView(ll[0], 9);
    else if (ll.length > 1) map.fitBounds(ll, { padding: [40, 40], maxZoom: 9 });
    setTimeout(() => map.invalidateSize(), 250);
  }).catch(e => toast(e.message));
}
// Chẩn đoán từ xa (2026-12-19): danh sách lệnh cố định, chỉ đọc; app không hỏi người ở máy. Kết quả lưu ở máy chủ data/chan_doan/<máy>.
function rtvDiagBox(d) {
  const list = h('div', { style: 'display:grid;gap:4px' }, h('span', { class: 'small muted' }, 'Đang tải…'));
  const fmtTime = ms => { const t = new Date(ms); return `${pad(t.getDate())}/${pad(t.getMonth() + 1)} ${hm(ms)}`; };
  let shown = null;                               /* names on screen: redraw only when they change (open "Xem" stay open) */
  const load = () => api('rtvideo.diag_list', { id: d.id }, true).then(rows => {
    const names = rows.map(f => f.name).join('|');
    if (names === shown) return rows;
    shown = names;
    list.replaceChildren();
    if (!rows.length) { list.append(h('span', { class: 'small muted' }, 'Chưa có kết quả chẩn đoán.')); return; }
    rows.forEach(f => {
      const j = f.json, isJson = !!j;
      const pre = h('pre', { class: 'small mono', style: 'display:none;max-height:300px;overflow:auto;white-space:pre-wrap;margin:4px 0' }, isJson ? JSON.stringify(j.data !== undefined ? j.data : j, null, 1) : '');
      const dl = h('button', { class: 'btn ghost small', onclick: e => busy(e.target, api('rtvideo.diag_get', { id: d.id, name: f.name }).then(r => {
        const bin = atob(r.b64), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        const url = URL.createObjectURL(new Blob([u8], { type: 'application/octet-stream' }));
        const a = h('a', { href: url, download: f.name });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      })).catch(() => {}) }, '⬇');
      list.append(h('div', {},
        h('div', { class: 'row small' },
          h('span', {}, `${fmtTime(f.mtime)} ${isJson ? (j.ok ? '✓' : '✗') : '📄'} ${isJson ? (j.what || '') + (j.msg ? ' · ' + j.msg : '') + (j.luu ? ' · ' + j.luu : '') : f.name + ' (' + Math.round(f.size / 1024) + ' KB)'}`),
          isJson && h('button', { class: 'btn ghost small', onclick: () => { pre.style.display = pre.style.display === 'none' ? 'block' : 'none'; } }, 'Xem'),
          dl),
        pre));
    });
    return rows;
  }).catch(() => { shown = null; list.replaceChildren(h('span', { class: 'small muted' }, 'Không đọc được danh sách.')); return []; });
  const run = (what, extra, btn) => busy(btn, api('rtvideo.diag', Object.assign({ id: d.id, what }, extra)).then(x => {
    toast('Đã gửi lệnh chẩn đoán');
    const rid = x && x.rid;                       /* poll until this order's result is in (cap: up to 30 s + sending) */
    let n = 0; const tick = () => load().then(rows => {
      if (rid && rows.some(f => f.json && f.json.rid === rid)) return;
      if (++n < 60 && document.body.contains(list)) setTimeout(tick, 3000);
    });
    setTimeout(tick, 1500);
  })).catch(() => {});
  const secs = h('select', {}, [5, 10, 20, 30].map(v => h('option', { value: v }, v + ' s')));
  const lines = h('select', {}, [200, 1000, 5000].map(v => h('option', { value: v }, v + ' dòng')));
  const lname = h('select', {}, h('option', { value: 'lf' }, 'lf.log (kết nối máy chủ)'), h('option', { value: 'remix' }, 'remix'), h('option', { value: 'audio' }, 'âm thanh'));
  setTimeout(load, 0);
  return h('div', { class: 'card', style: 'display:grid;gap:6px' },
    h('b', {}, '🩺 Chẩn đoán từ xa'),
    h('span', { class: 'small muted' }, 'Chỉ đọc, không hỏi người ở máy (app báo một dòng). Nhật ký và gói mạng cần mạng nội bộ hoặc P2P.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost small', onclick: e => run('info', {}, e.target) }, 'Thông tin máy'),
      h('button', { class: 'btn ghost small', onclick: e => run('cards', {}, e.target) }, 'Đọc trạng thái card')),
    h('div', { class: 'row' }, lname, lines, h('button', { class: 'btn ghost small', onclick: e => run('log', { name: lname.value, lines: +lines.value }, e.target) }, 'Lấy nhật ký')),
    h('div', { class: 'row' }, secs, h('button', { class: 'btn ghost small', onclick: e => run('cap', { secs: +secs.value }, e.target) }, 'Ghi gói mạng card (.pcap)')),
    h('div', { class: 'row' }, h('b', { class: 'small' }, 'Kết quả'), h('button', { class: 'btn ghost small', onclick: () => { shown = null; load(); } }, '↻')),
    list);
}
function rtvSheet(d, info) {
  const s0 = d.state || {}, st = s0.st || {};
  const groups = st.groups || ['Nhóm 1', 'Nhóm 2', 'Nhóm 3', 'Nhóm 4', 'Nhóm 5', 'Nhóm 6', 'Tất cả'];
  let close;
  const cmd = (what, v, el) => busy(el, api('rtvideo.cmd', { id: d.id, do: what, v }).then(() => { toast('Đã gửi lệnh'); setTimeout(() => { close(); go('staff'); }, 1200); })).catch(() => {});
  const gsel = h('select', {}, groups.slice(0, 6).map((g, i) => h('option', { value: i, selected: i === st.group }, g)).concat([h('option', { value: 255, selected: st.group === 6 }, groups[6] || 'Tất cả')]));
  const clips = (st.clips || []).filter(c => c.g === st.group || st.group === 6);
  const csel = h('select', {}, clips.map(c => h('option', { value: c.i, selected: c.i === st.clip }, c.n)));
  const vsel = h('select', {}, (info.video || []).map(f => h('option', { value: f.name }, `${f.name} (${Math.round(f.size / 1048576)} MB)`)));
  const vgrp = h('select', {}, groups.slice(0, 6).map((g, i) => h('option', { value: i }, g)));
  const fsel = h('select', {}, (info.fw || []).sort((a, b) => b.mtime - a.mtime).map(f => h('option', { value: f.name }, `${f.name} (${Math.round(f.size / 1024)} KB, ${dmy(f.mtime)})`)));
  const ask = h('input', { type: 'checkbox', checked: true });
  const chuPv = (s0.info || {}).chu || 0;
  // Giai đoạn C (2026-12-19): đánh dấu "máy của quản lý" = bản ghi có chữ ký khóa chủ, app lưu lại. Cần khóa chủ đang mở.
  const cfw = h('input', { type: 'checkbox', checked: !!(chuPv & 1) }), crd = h('input', { type: 'checkbox', checked: !!(chuPv & 2) });
  const chuMark = on => e => busy(e.target, api('rtvideo.chu_mark', { id: d.id, on: on ? 1 : 0, fw: cfw.checked ? 1 : 0, rd: crd.checked ? 1 : 0 })
    .then(() => { toast(on ? 'Đã gửi đánh dấu máy của quản lý' : 'Đã gửi bỏ đánh dấu'); setTimeout(() => { close(); go('staff'); }, 1500); })).catch(() => {});
  const chuCard = d.online && !d.guest && (s0.info || {}).ky && isAdmin() && h('div', { class: 'card', style: 'display:grid;gap:6px' },
    h('b', {}, '🔑 Máy của quản lý'),
    h('span', { class: 'small muted' }, 'Máy của quản lý: lệnh có chữ ký khóa chủ được làm không cần hỏi người ở máy. Cần mở khóa chủ trên máy chủ (Hệ thống → Khóa chủ). Thanh đỏ và nút dừng vẫn hiện khi xem màn hình.'),
    h('label', { class: 'small' }, cfw, ' Nạp firmware không hỏi'),
    h('label', { class: 'small' }, crd, ' Xem & điều khiển màn hình không hỏi'),
    h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: chuMark(1) }, chuPv ? 'Cập nhật đánh dấu' : 'Đánh dấu máy của quản lý'),
      chuPv > 0 && h('button', { class: 'btn ghost small', onclick: chuMark(0) }, 'Bỏ đánh dấu')));
  const log = (s0.log || []).slice(0, 8);
  const sas = (String(d.name).match(/\[(\d{4}-\d{4})\]\s*$/) || [])[1];
  const remove = h('button', { class: 'btn bad small', onclick: e => {
    if (!window.confirm(T(`Xoá "${d.name}"? App này sẽ không nối được với máy chủ nữa (muốn dùng lại: ghép bằng mã mới).`))) return;
    busy(e.target, api('rtvideo.remove', { id: d.id }).then(() => { toast('Đã xoá'); close(); go('staff'); })).catch(() => {});
  } }, d.guest ? '🗑 Không duyệt (xoá)' : '🗑 Xoá máy này');
  const xl = xuongList(info.xuongs), xin = h('input', { value: d.xuong || '', list: xl.id, placeholder: T('vd: Hà Nội, Sài Gòn…'), style: 'flex:1;min-width:8em' });
  const xuongCard = !d.guest && isAdmin() && h('div', { class: 'card', style: 'display:grid;gap:6px' },
    h('b', {}, '🏭 Xưởng'),
    h('span', { class: 'small muted' }, 'Máy này thuộc xưởng nào. Tài khoản Kỹ thuật được xếp vào một xưởng chỉ thấy và điều khiển máy của xưởng đó. Để trống = chưa xếp (chỉ Quản lý và Kỹ thuật không xếp xưởng thấy).'),
    h('div', { class: 'row' }, xin, xl.el, h('button', { class: 'btn small', onclick: e => busy(e.target, api('devices.rename', { id: d.id, name: d.name, xuong: xin.value.trim() })
      .then(() => { toast('Đã lưu xưởng'); close(); go('staff'); })).catch(() => {}) }, 'Lưu')));
  close = sheet(d.name, h('div', { style: 'display:grid;gap:10px' }, xuongCard,
    d.guest && h('div', { class: 'card', style: 'display:grid;gap:8px' },
      h('b', {}, 'App khách: tự nối, chưa ghép mã. Chỉ báo trạng thái, chưa nhận lệnh.'),
      h('div', {}, T('Mã xác nhận'), ': ', h('b', { class: 'mono', style: 'font-size:1.3em' }, sas || '—')),
      h('p', { class: 'small muted' }, 'Trên máy chạy app bấm Ctrl+I: app hiện mã xác nhận. Hai mã giống nhau = đúng máy đó, bấm Duyệt. Khác nhau = có máy khác giả danh: đừng duyệt, bấm Không duyệt.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn small', onclick: e => busy(e.target, api('rtvideo.approve', { id: d.id }).then(() => { toast('Đã duyệt: app nhận đủ lệnh sau ít giây'); close(); go('staff'); })).catch(() => {}) }, '✓ Duyệt'),
        remove)),
    h('dl', { class: 'kv' },
      h('dt', {}, 'Trạng thái'), h('dd', {}, d.online ? (d.path === 1 ? 'Đang kết nối (mạng nội bộ)' : d.path === 2 ? 'Đang kết nối qua Internet, P2P trực tiếp (gửi được video / firmware)' : 'Đang kết nối qua Internet, chưa có P2P (gửi video / firmware cần mạng nội bộ hoặc P2P)') : 'Không kết nối'),
      h('dt', {}, 'Máy / người dùng'), h('dd', {}, [(s0.info || {}).host, (s0.info || {}).user].filter(Boolean).join(' / ') || '—'),
      d.vitri && h('dt', {}, 'Vị trí gần đúng'), d.vitri && h('dd', {}, rtvPlace(d.vitri, true), d.vitri.geo ? h('div', { class: 'small muted' }, T('Theo IP, sai số cỡ tỉnh/thành. '), h('a', { href: 'https://db-ip.com', target: '_blank', rel: 'noopener' }, 'IP Geolocation by DB-IP')) : ''),
      isAdmin() && h('dt', {}, 'Cấu hình máy'), isAdmin() && h('dd', {}, d.cfg ? [rtvCfg(d.cfg), h('div', { class: 'small muted' }, `${T('Cập nhật lúc')} ${dmy(d.cfg.at)} ${hm(d.cfg.at)}`)] : 'Không có (máy khách không gửi cấu hình, hoặc app bản cũ)'),
      h('dt', {}, 'Card'), h('dd', {}, st.cards !== undefined ? `${st.cards}${st.found ? '' : ' (chưa đọc danh sách video)'}` : '—'),
      h('dt', {}, 'Đang phát'), h('dd', {}, st.group >= 0 ? `${groups[st.group] || ''}${st.clip >= 0 && st.clips ? ' · ' + ((st.clips.find(c => c.i === st.clip) || {}).n || '') : ''}${st.bass ? ' · REMIX' : ''}${st.quiet ? ' · im lặng' : ''}` : '—'),
      h('dt', {}, 'Bản app'), h('dd', {}, (s0.info || {}).ver ? `${s0.info.ver}${rtvAvail(info, s0.info) > s0.info.ver ? ' → ' + rtvAvail(info, s0.info) + ' (' + T('tự cập nhật khi app nối lại') + ')' : ''}` : '—'),
      h('dt', {}, 'Mã máy'), h('dd', { class: 'mono' }, d.id),
      h('dt', {}, 'Khóa chủ'), h('dd', {}, !(s0.info || {}).ky ? 'App bản cũ: chưa kiểm chữ ký khóa chủ' : chuPv ? `🔑 Máy của quản lý: ${[chuPv & 1 && T('nạp firmware không hỏi'), chuPv & 2 && T('xem màn hình không hỏi')].filter(Boolean).join(' · ')}` : 'Kiểm chữ ký khóa chủ · không phải máy của quản lý')),
    s0.ky && h('div', { class: 'card' }, h('b', {}, `🔑 ${T('Xin ký mã')} ${(s0.ky.cards || []).length} card ${T('lúc')} ${hm(s0.ky.at)}`),
      h('div', { class: 'small mono' }, (s0.ky.cards || []).map(c => c.dna).join(' · ')),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { close(); kyGo = d.id; go('keys'); } }, T('Ký cho máy này')))),
    s0.help_at && h('div', { class: 'card', style: 'border-color:var(--bad)' }, h('b', {}, `🆘 ${T('Người dùng xin hỗ trợ lúc')} ${hm(s0.help_at)}`),
      h('p', { class: 'small muted' }, d.guest ? 'App chưa được duyệt: so mã xác nhận rồi bấm Duyệt trước, sau đó mới xem màn hình được.' : 'Bấm "Xem màn hình" bên dưới: app bên đó hỏi người dùng Cho phép rồi mới hiện hình.')),
    d.online && !d.guest && h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => { close(); rdViewer(d); } }, '🖥 Xem & điều khiển màn hình'),
      h('span', { class: 'small muted' }, d.path === 3 ? 'Đang nối qua Internet chậm, chưa có P2P: chưa xem được hình (chờ P2P hoặc mạng nội bộ).' : chuPv & 2 ? 'Máy của quản lý: khi khóa chủ đang mở, xem không cần hỏi (thanh đỏ vẫn hiện, họ dừng được).' : 'Người dùng phải bấm Cho phép; họ dừng được bất cứ lúc nào.')),
    chuCard,
    d.online && !d.guest && h('div', { style: 'display:grid;gap:8px' },
      field('Nhóm phát', h('div', { class: 'row' }, gsel, h('button', { class: 'btn small', onclick: e => cmd('group', +gsel.value, e.target) }, 'Phát nhóm này'))),
      clips.length > 0 && field('Video trong nhóm đang phát', h('div', { class: 'row' }, csel, h('button', { class: 'btn small', onclick: e => cmd('jump', +csel.value, e.target) }, 'Phát video này'))),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost small', onclick: e => cmd('order', 0, e.target) }, 'Lần lượt'),
        h('button', { class: 'btn ghost small', onclick: e => cmd('order', 1, e.target) }, 'Ngẫu nhiên'),
        h('button', { class: 'btn ghost small', onclick: e => cmd('quiet', st.quiet ? 0 : 1, e.target) }, st.quiet ? 'Tắt im lặng' : 'Im lặng'),
        h('button', { class: 'btn ghost small', onclick: e => cmd('find', 0, e.target) }, 'Tìm lại card'),
        rtvAvail(info, s0.info) > 0 && h('button', { class: 'btn ghost small', onclick: e => busy(e.target, api('rtvideo.update', { id: d.id }).then(() => toast('Đã gửi bản app: máy RT Videos tải về rồi hỏi mở lại'))).catch(() => {}) },
          ((s0.info || {}).ver || 0) < rtvAvail(info, s0.info) ? '⬆ Cập nhật app' : '↻ Cài lại bản app')),
      field('Gửi video lên card', h('div', { class: 'row' }, vsel, vgrp, h('button', { class: 'btn small', disabled: !(info.video || []).length,
        onclick: e => busy(e.target, api('rtvideo.video', { id: d.id, file: vsel.value, group: +vgrp.value }).then(() => toast('Đã gửi: máy RT Videos tải về rồi nạp lên card'))).catch(() => {}) }, 'Gửi'))),
      field('Cập nhật firmware card (vùng cập nhật, golden giữ nguyên)', h('div', { style: 'display:grid;gap:6px' }, fsel,
        h('label', { class: 'small' }, ask, ' Hỏi người ở máy RT Videos trước khi ghi', h('span', { class: 'muted' }, T(' (bỏ hỏi chỉ có tác dụng trên máy của quản lý, khi khóa chủ đang mở)'))),
        h('button', { class: 'btn bad small', disabled: !(info.fw || []).length, onclick: e => {
          if (!window.confirm(T(`Ghi firmware "${fsel.value}" vào mọi card của "${d.name}" rồi khởi động lại card?`))) return;
          busy(e.target, api('rtvideo.fw', { id: d.id, file: fsel.value, ask: ask.checked ? 1 : 0, reboot: 1 }).then(() => toast('Đã gửi bản cập nhật'))).catch(() => {});
        } }, '⬆ Cập nhật firmware')))),
    d.online && !d.guest && rtvFw0Box(d),
    d.online && !d.guest && rtvDiagBox(d),
    log.length > 0 && h('div', { class: 'small' }, h('b', {}, 'Kết quả gần đây'),
      log.map(l => h('div', { class: l.ok ? '' : 'muted' }, `${hm(l.t)} ${l.ok ? '✓' : '✗'} ${l.msg}`))),
    !d.guest && h('div', { class: 'row' }, remove)), []);
}
function helperSheet(d, info) {
  const st = d.state || {}, old = st.ver && info.avail_ver > st.ver;
  let close;
  const upd = h('button', { class: 'btn ghost', onclick: () => busy(upd, api('helper.update', { id: d.id }).then(() => toast('Đã gửi bản cập nhật'))).catch(() => {}) }, old ? '⬆ Cập nhật trợ giúp' : '↻ Cài lại bản mới nhất');
  close = sheet(d.name, h('div', { style: 'display:grid;gap:10px' },
    h('dl', { class: 'kv' },
      h('dt', {}, 'Trạng thái'), h('dd', {}, d.online ? HPATH[d.path] || 'Đang kết nối' : 'Không kết nối'),
      h('dt', {}, 'Người dùng Windows'), h('dd', {}, st.user || '—'),
      h('dt', {}, 'Màn hình'), h('dd', {}, st.w ? `${st.w} x ${st.h}` : '—'),
      h('dt', {}, 'Phiên bản'), h('dd', {}, st.ver ? `${st.ver}${old ? ' → ' + info.avail_ver : ''}` : '—'),
      h('dt', {}, 'Hỏi trước khi điều khiển'), h('dd', {}, st.ask === undefined ? '—' : st.ask ? 'Có' : 'Không'),
      h('dt', {}, 'Tự chạy cùng Windows'), h('dd', {}, st.autorun === undefined ? '—' : st.autorun ? 'Bật' : 'Tắt'),
      h('dt', {}, 'Mã máy'), h('dd', { class: 'mono' }, d.id)),
    !d.online && h('p', { class: 'small muted' }, 'Máy trợ giúp không kết nối (máy tắt hoặc mất mạng).')),
    d.online ? [
      h('button', { class: 'btn', onclick: () => { close(); rdViewer(d); } }, '🖥 Xem & điều khiển'),
      h('button', { class: 'btn ghost', onclick: () => { close(); execSheet(d); } }, '⌨ Chạy lệnh'), upd,
      st.autorun !== undefined && h('button', { class: 'btn ghost', onclick: e => busy(e.target, api('helper.autostart', { id: d.id, on: !st.autorun }).then(() => {
        toast(st.autorun ? 'Đã tắt tự chạy cùng Windows' : 'Đã bật tự chạy cùng Windows'); close(); setTimeout(() => go('staff'), 800);
      })).catch(() => {}) }, st.autorun ? '⏻ Tắt tự chạy cùng Windows' : '⏻ Bật tự chạy cùng Windows')] : null);
}
function execSheet(d) {
  const cmd = h('textarea', { rows: 3, placeholder: 'ipconfig', style: 'font-family:monospace' });
  const tmo = h('input', { type: 'number', value: 120, min: 1, max: 3600, inputmode: 'numeric' });
  const out = h('pre', { class: 'small', style: 'white-space:pre-wrap;word-break:break-all;max-height:50vh;overflow:auto;background:rgba(127,127,127,.12);padding:8px;border-radius:8px;margin:0;font-family:monospace' });
  const run = h('button', { class: 'btn', onclick: async () => {
    const c = cmd.value.trim(), lim = +tmo.value || 120;
    if (!c) return;
    run.disabled = true;
    out.textContent = T('Đang chạy…');
    try {
      const { rid } = await api('helper.exec', { id: d.id, cmd: c, timeout: lim });
      for (;;) {
        await new Promise(res => setTimeout(res, 1000));
        const x = await api('helper.exec_get', { rid });
        if (x.done) { out.textContent = `${x.out}\n[${T('mã thoát')} ${x.code}]`; break; }
        out.textContent = `${T('Đang chạy…')} ${Math.round(x.age_s)} s`;
        if (x.age_s > lim + 30) { out.textContent = T('Không có kết quả (máy trợ giúp mất kết nối?)'); break; }
      }
    } catch (e) { out.textContent = e.message; }
    run.disabled = false;
  } }, '▶ Chạy');
  cmd.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run.click(); });
  sheet(`${T('Chạy lệnh')}: ${d.name}`, h('div', { style: 'display:grid;gap:10px' },
    h('p', { class: 'small muted' }, 'Lệnh chạy bằng cmd trên máy đó, dưới tài khoản Windows đang đăng nhập; người dùng thấy thông báo. Mở chương trình có cửa sổ: start "" "đường dẫn". Ctrl+Enter để chạy.'),
    field('Lệnh', cmd), field('Tối đa (giây)', tmo), out), [run]);
}
// Trong Hệ thống → Kết nối (chỉ máy Windows): tải bộ cài + ghép trợ giúp của CHÍNH máy này với máy chủ
function helperCard() {
  const dl = () => {
    const a = h('a', { href: 'helper/LedFactoryHelper.msi', download: 'LedFactoryHelper.msi' });
    document.body.appendChild(a); a.click(); a.remove();
    toast('Đang tải LedFactoryHelper.msi - mở file để cài');
  };
  const pairBtn = h('button', { class: 'btn ghost small', onclick: () => busy(pairBtn, api('helper.pair_code', {}).then(r => {
    location.href = `lfhelper://pair?c=${encodeURIComponent(r.code)}&a=${(r.lan || []).join(',')}&p=${r.port}`;
    toast('Trình duyệt hỏi mở "LED Factory Trợ giúp" → bấm Mở');
  })).catch(() => {}) }, '🔗 Ghép trợ giúp với máy chủ');
  return h('div', { style: 'display:grid;gap:6px;margin-top:10px;border-top:1px solid rgba(127,127,127,.25);padding-top:10px' },
    h('b', {}, 'Trợ giúp từ xa (máy tính Windows)'),
    h('p', { class: 'small muted' }, 'Cho phép máy chủ xem, điều khiển máy tính này và chạy lệnh để hỗ trợ; trợ giúp tự chạy cùng Windows, biểu tượng ở khay đồng hồ, tự cập nhật từ máy chủ. Bước 1: tải và mở file cài (Windows có thể cảnh báo "Windows protected your PC": bấm More info → Run anyway). Bước 2: bấm Ghép trợ giúp với máy chủ (trong mạng nội bộ hoặc qua Internet). Mỗi lần máy chủ muốn xem, máy này sẽ hỏi Cho phép.'),
    h('div', { class: 'row' }, h('button', { class: 'btn ghost small', onclick: dl }, '⬇ Tải trợ giúp từ xa'), pairBtn));
}
// Màn hình xem & điều khiển.
//  - Có đường nội bộ tới máy chủ: ảnh MJPEG thẳng từ máy chủ (/rd/stream, nhanh nhất).
//  - Ở xa (P2P / Internet): lấy từng khung qua helper.frame (chia mảnh ~120 KB) trên kênh đang dùng.
// Chuột / chạm / phím gửi qua helper.input. Điện thoại: chạm = bấm, kéo = kéo chuột, nút "Chuột phải" cho lần chạm sau.
function rdViewer(d) {
  const base = Conn.lanBase(), remote = base === null;
  const KEY = remote ? 'lf-rd-q-xa' : 'lf-rd-q';
  let q = remote ? { fps: 5, q: 50, scale: 70 } : { fps: 8, q: 60, scale: 100 };
  try { q = { ...q, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) {}
  let viewOnly = false, closed = false, lastMove = 0, moveTimer = null, rightNext = false, lastUrl = null;
  const down = new Set();
  const img = h('img', { alt: '', draggable: false, tabindex: 0, style: 'max-width:100%;max-height:100%;display:block;cursor:crosshair;outline:none;user-select:none;-webkit-user-select:none;touch-action:none;background:#000' });
  const status = h('span', { class: 'small', style: 'color:#ddd' }, 'Đang kết nối…');
  const send = (k, extra) => { if (viewOnly || closed) return; api('helper.input', { id: d.id, k, ...extra }, true).catch(() => {}); };
  const pos = e => {
    const r = img.getBoundingClientRect();
    if (!img.naturalWidth || !r.width) return null;
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    return x < 0 || y < 0 || x > 1 || y > 1 ? null : { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 };
  };
  // Ở xa: vòng lấy khung. Khung lớn chia mảnh: lấy mảnh 0 (kèm tổng số mảnh) rồi các mảnh còn lại.
  let pullGen = 0;
  async function pull(gen) {
    let since = 0;
    while (!closed && gen === pullGen) {
      const t0 = performance.now();
      try {
        const f = await api('helper.frame', { id: d.id, since, part: 0 }, true);
        if (f.b64) {
          const parts = [f.b64];
          for (let i = 1; i < f.parts && parts.length === i; i++) {
            const p = await api('helper.frame', { id: d.id, seq: f.seq, part: i }, true);
            if (p.b64) parts.push(p.b64);
          }
          if (parts.length === f.parts && !closed && gen === pullGen) {
            const bin = atob(parts.join('')), u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            const url = URL.createObjectURL(new Blob([u8], { type: 'image/jpeg' }));
            img.src = url;
            if (lastUrl) URL.revokeObjectURL(lastUrl);
            lastUrl = url;
            since = f.seq;
          }
        }
      } catch (e) { await new Promise(r => setTimeout(r, 1000)); }
      const wait = 1000 / Math.max(1, q.fps) - (performance.now() - t0);
      await new Promise(r => setTimeout(r, Math.max(60, wait)));
    }
  }
  const start = () => api('helper.view', { id: d.id, ...q, pull: remote ? 1 : 0 }).then(r => {
    if (closed) return;
    if (remote) pull(++pullGen); else img.src = base + r.url;
  }).catch(() => {});
  const PRESETS = [['100,70,8', 'Nét'], ['100,55,8', 'Vừa'], ['70,50,6', 'Nhanh'], ['50,45,4', 'Mạng yếu']];
  if (remote && !PRESETS.some(([v]) => v === `${q.scale},${q.q},${q.fps}`)) PRESETS.push([`${q.scale},${q.q},${q.fps}`, 'Mặc định']);
  const qual = h('select', { style: 'width:auto', onchange: () => { const [s, qq, f] = qual.value.split(','); q = { scale: +s, q: +qq, fps: +f }; try { localStorage.setItem(KEY, JSON.stringify(q)); } catch (e) {} start(); } },
    PRESETS.map(([v, l]) => h('option', { value: v, selected: v === `${q.scale},${q.q},${q.fps}` }, l)));
  const vo = h('input', { type: 'checkbox', style: 'width:auto', onchange: () => { viewOnly = vo.checked; img.style.cursor = viewOnly ? 'default' : 'crosshair'; } });
  const typed = h('input', { placeholder: T('Gõ chữ gửi sang (cả tiếng Việt)'), style: 'width:220px' });
  const combo = (label, vks) => h('button', { class: 'btn ghost small', onclick: () => { vks.forEach(v => send('kd', { vk: v })); [...vks].reverse().forEach(v => send('ku', { vk: v })); img.focus(); } }, label);
  const rbtn = h('button', { class: 'btn ghost small', onclick: () => { rightNext = !rightNext; rbtn.classList.toggle('bad', rightNext); } }, '🖱 Chuột phải');
  const releaseAll = () => { down.forEach(v => send('ku', { vk: v })); down.clear(); };
  const onKey = e => {
    if (closed || document.activeElement === typed || document.activeElement === qual) return;
    e.preventDefault(); e.stopPropagation();
    const vk = e.keyCode;
    if (!vk) return;
    if (e.type === 'keydown') { down.add(vk); send('kd', { vk }); } else { down.delete(vk); send('ku', { vk }); }
  };
  const close = () => {
    if (closed) return;
    releaseAll();
    closed = true;
    img.src = '';
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    clearInterval(poll);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKey, true);
    window.removeEventListener('blur', releaseAll);
    api('helper.stop', { id: d.id }, true).catch(() => {});
    wrap.remove();
  };
  // Hàng phím: màn hẹp (điện thoại) ẩn sẵn, bấm "⌨ Phím" để hiện
  const keys = h('div', { style: `display:${innerWidth < 700 ? 'none' : 'flex'};flex-wrap:wrap;gap:6px;align-items:center;width:100%` },
    combo('⊞ Win', [91]), combo('Alt+Tab', [18, 9]), combo('Ctrl+Shift+Esc', [17, 16, 27]),
    combo('Enter', [13]), combo('⌫', [8]), combo('Esc', [27]), combo('Tab', [9]),
    typed, h('button', { class: 'btn ghost small', onclick: () => { if (typed.value) { send('tx', { s: typed.value }); typed.value = ''; img.focus(); } } }, 'Gửi chữ'));
  const wrap = h('div', { style: 'position:fixed;inset:0;z-index:9999;background:#111;display:flex;flex-direction:column' },
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 10px;background:#222;color:#eee' },
      h('b', {}, d.name), status, h('span', { style: 'flex:1' }),
      qual, h('label', { class: 'small', style: 'display:flex;gap:4px;align-items:center' }, vo, 'Chỉ xem'), rbtn,
      h('button', { class: 'btn ghost small', onclick: () => { keys.style.display = keys.style.display === 'none' ? 'flex' : 'none'; } }, '⌨ Phím'),
      h('button', { class: 'btn bad small', onclick: close }, '✕ Đóng'), keys),
    h('div', { style: 'flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:4px' }, img));
  // Chuột và chạm (pointer events): chạm = bấm trái; "Chuột phải" bật thì lần chạm / bấm kế tiếp là chuột phải
  let pressed = null;
  img.addEventListener('pointermove', e => {
    const p = pos(e); if (!p) return;
    if (e.pointerType !== 'mouse' && !pressed) return;
    const now = performance.now();
    clearTimeout(moveTimer);
    if (now - lastMove > 40) { lastMove = now; send('mm', p); } else moveTimer = setTimeout(() => { lastMove = performance.now(); send('mm', p); }, 45);
  });
  img.addEventListener('pointerdown', e => {
    e.preventDefault(); img.focus();
    const p = pos(e); if (!p) return;
    const b = rightNext ? 2 : e.button;
    pressed = b;
    try { img.setPointerCapture(e.pointerId); } catch (x) {}
    if (e.pointerType !== 'mouse') send('mm', p);   /* chạm: đưa chuột tới chỗ chạm trước */
    send('md', { ...p, b });
  });
  img.addEventListener('pointerup', e => {
    e.preventDefault();
    if (pressed === null) return;
    const p = pos(e) || {};
    send('mu', { ...p, b: pressed });
    pressed = null;
    if (rightNext) { rightNext = false; rbtn.classList.remove('bad'); }
  });
  img.addEventListener('pointercancel', () => { if (pressed !== null) send('mu', { b: pressed }); pressed = null; });
  img.addEventListener('contextmenu', e => e.preventDefault());
  img.addEventListener('wheel', e => { e.preventDefault(); const p = pos(e); if (p) send('wh', { ...p, d: Math.max(-1200, Math.min(1200, Math.round(-e.deltaY * (e.deltaMode ? 40 : 1.2)))) }); }, { passive: false });
  typed.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (typed.value) { send('tx', { s: typed.value }); typed.value = ''; } } });
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  window.addEventListener('blur', releaseAll);
  const poll = setInterval(() => api('helper.list', { id: d.id }, true).then(r => {
    if (closed) return;
    const x = (r.helpers || []).find(z => z.id === d.id), st = (x && x.state) || {};
    status.textContent = T(!x || !x.online ? 'Máy bên đó mất kết nối'
      : st.rd === 2 ? 'Đang chờ người dùng bên đó bấm Cho phép…'
      : st.rd === 1 ? (st.frame_age_ms >= 0 && st.frame_age_ms < 5000 ? `${T(viewOnly ? 'Đang xem' : 'Đang điều khiển')} · ${T(HPATH[x.path] || '')}` : 'Đang chờ hình…')
      : st.why === 'denied' ? 'Người dùng KHÔNG cho phép' : st.why === 'timeout' ? 'Người dùng không trả lời' : st.why ? 'Người dùng đã dừng phiên hỗ trợ' : 'Đang kết nối…');
  }).catch(() => {}), 1500);
  document.body.append(wrap);
  start();
  img.focus();
}

// ---------- thu chi ----------
let cashRange = 'month';
async function vCash(el) {
  const [from, to] = rangeOf(cashRange);
  const [rows, sum] = await Promise.all([api('cash.list', { from, to }), api('cash.summary', { from, to })]);
  const tot = Object.fromEntries((sum.totals || []).map(t => [t.kind, t.amount]));
  el.replaceChildren(h('div', { class: 'card' },
    rangeSel(cashRange, v => { cashRange = v; go('cash'); }),
    h('div', { class: 'stats' }, h('div', { class: 'stat' }, I18N.label('Thu'), h('b', { style: 'color:var(--ok)' }, money(tot.in || 0))),
      h('div', { class: 'stat' }, I18N.label('Chi'), h('b', { style: 'color:var(--bad)' }, money(tot.out || 0))),
      h('div', { class: 'stat' }, 'Chênh lệch', h('b', {}, money((tot.in || 0) - (tot.out || 0))))),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => cashEdit({ kind: 'out' }) }, '− Phiếu chi'), h('button', { class: 'btn ghost', onclick: () => cashEdit({ kind: 'in' }) }, '+ Phiếu thu')),
    h('div', { class: 'list' }, rows.length ? rows.map(c => h('div', { class: 'item', onclick: () => cashEdit(c) },
      h('div', { class: 'l' }, dmy(c.at).slice(0, 5)), h('div', { class: 't' }, c.content || ''),
      h('div', { class: 'r' }, h('b', { style: `color:var(--${c.kind === 'in' ? 'ok' : 'bad'})` }, `${c.kind === 'in' ? '+' : '−'}${money(c.amount)}`)),
      h('div', { class: 's' }, [c.fund, c.category, c.person].filter(Boolean).join(' · ')))) : h('div', { class: 'empty' }, 'Không có khoản nào'))));
}
function cashEdit(c) {
  const isNew = !c.id;
  const f = { kind: h('select', {}, h('option', { value: 'out', selected: c.kind === 'out' }, I18N.label('Chi')), h('option', { value: 'in', selected: c.kind === 'in' }, I18N.label('Thu'))),
    amount: h('input', { type: 'number', min: 0, step: 1000, inputmode: 'numeric', value: c.amount || '' }), content: h('input', { value: c.content || '' }),
    category: h('input', { value: c.category || '', placeholder: 'Điện, nước, vật tư, lương, thắp hương…' }), person: h('input', { value: c.person || '' }),
    fund: h('input', { value: c.fund || 'Quỹ tiền mặt' }), date: h('input', { type: 'date', value: dateVal(c.at || Date.now()) }), note: h('input', { value: c.note || '' }) };
  const btn = h('button', { class: 'btn' }, 'Lưu');
  let close;
  btn.onclick = () => {
    const a = { kind: f.kind.value, amount: +f.amount.value, content: f.content.value.trim(), category: f.category.value.trim() || null, person: f.person.value.trim() || null,
      fund: f.fund.value.trim() || null, at: fromInputs(f.date.value, '12:00'), note: f.note.value.trim() || null };
    if (!isNew) a.id = c.id;
    busy(btn, api('cash.save', a).then(() => { toast('Đã lưu'); close(); go('cash'); }).catch(() => {}));
  };
  close = sheet(isNew ? (c.kind === 'in' ? 'Phiếu thu' : 'Phiếu chi') : 'Sửa khoản thu chi', h('div', { style: 'display:grid;gap:10px' },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Loại', f.kind)), h('div', { class: 'grow' }, field('Số tiền (đ)', f.amount))),
    field('Nội dung', f.content), h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Nhóm', f.category)), h('div', { class: 'grow' }, field('Ngày', f.date))),
    h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Người thực hiện', f.person)), h('div', { class: 'grow' }, field('Quỹ', f.fund))), field('Ghi chú', f.note)),
    [btn, !isNew && h('button', { class: 'btn bad', onclick: () => { if (window.confirm(T('Xóa khoản này?'))) api('cash.delete', { id: c.id }).then(() => { close(); go('cash'); }).catch(() => {}); } }, 'Xóa')]);
}

// ---------- quét mã (camera / máy quét) ----------
// Tem QR trên mạch = UID; ngoài ra mã khách KH-…, mã linh kiện LK-…, số phiếu BH- / PN- / LSX-
// Tem Digi-Key / Mouser / Farnell (DataMatrix chuẩn ECIA / ANSI MH10.8.2): "[)>␞06␝P<mã NCC>␝1P<MPN>␝Q<số lượng>␝1T<lô>…"
// -> {mpn, spn (mã của nhà phân phối), qty}. Máy quét bàn phím có thể làm rơi ký tự ngăn cách ␝ -> đoán theo tiền tố.
function parseSupplierLabel(raw) {
  const s = String(raw || '');
  if (!/^\[\)>/.test(s)) return null;
  const out = { mpn: '', spn: '', qty: 0, lot: '' };
  let parts = s.split(/[\x1d\x1e\x04␝␞]/);
  if (parts.length < 3) parts = s.replace(/^\[\)>\s*(06)?/, '').split(/(?=(?:1P|30P|1T|4L|10K|11K|1K|9D|10D|Q\d))/);   // mất ký tự ngăn cách: tách theo tiền tố chuẩn
  for (let f of parts) {
    f = f.trim();
    if (/^\[\)>/.test(f) || f === '06' || !f) continue;
    if (f.startsWith('1P')) out.mpn = out.mpn || f.slice(2);
    else if (f.startsWith('30P')) out.spn = out.spn || f.slice(3);
    else if (f.startsWith('1T')) out.lot = f.slice(2);
    else if (/^Q\d/.test(f)) out.qty = parseFloat(f.slice(1)) || 0;
    else if (/^P[^\d]?/.test(f) && !out.spn) out.spn = f.slice(1);
  }
  return out.mpn || out.spn ? out : null;
}
async function handleScan(raw) {
  const code = String(raw || '').trim();
  if (!code) return;
  if (/[?&#]ghep=/.test(code)) return toast('Đây là mã ghép máy: quét bằng máy cần ghép.', true);
  if (S.purScan && S.purScan.alive()) {                 // đang mở phiếu nhập: thêm thẳng dòng vào phiếu
    document.querySelectorAll('.scrim').forEach((s, i, all) => { if (i === all.length - 1 && s.querySelector('video')) s.remove(); });
    return S.purScan(code);
  }
  const u = uidFind(code);
  if (u && S.saleScan && document.querySelector('.scrim')) {      // đang mở phiếu bán: thêm mạch vào phiếu
    document.querySelectorAll('.scrim').forEach((s, i, all) => { if (i === all.length - 1 && s.querySelector('video')) s.remove(); });
    return S.saleScan(u);
  }
  document.querySelectorAll('.scrim').forEach(s => s.remove());
  S.saleScan = null;
  try {
    const r = await lookupCode(code);
    if (r.kind === 'board') {
      if (r.id) boardDetail(r.uid);
      else if (can('keys.issue') && window.confirm(T('Mạch chưa có trong danh sách. Tạo mã cho UID này?'))) { go('keys'); setTimeout(() => { const i = document.querySelector('#view input.mono'); if (i) { i.value = uidFmt(r.uid); i.dispatchEvent(new Event('input')); } }, 400); }
      else toast(`UID ${uidFmt(r.uid)}: ${T('chưa có trong danh sách')}`, true);
    }
    else if (r.kind === 'customer') custDetail(r.id);
    else if (r.kind === 'part') { partSheet(r.id); if (r.qty) toast(`${T('Số lượng trên tem')}: ${num(r.qty)}`); }
    else if (r.kind === 'unknown') unknownCodeSheet(r);
    else if (r.kind === 'sale') saleDetail(r.id);
    else if (r.kind === 'purchase') purchaseDetail(r.id);
    else if (r.kind === 'work_order') woDetail(r.id);
    else if (r.kind === 'supplier') toast(r.name);
  } catch {}
}
// Tra 1 mã vừa quét: tem Digi-Key / Mouser -> tra theo MPN (rồi mã nhà phân phối); còn lại máy chủ tự hiểu (UID, LK-, LCSC, mã phụ…)
// Tem cuộn / túi thường (vd "CL0603F N 22R P QTY:5000PCS 03607270085 260804 114"): bỏ số lượng, số lô, ngày
// -> phần nhận diện linh kiện "CL0603F N 22R P" (giống nhau ở mọi cuộn) ; đoán giá trị, kiểu vỏ để tạo linh kiện mới
function plainLabel(raw) {
  const s = String(raw || '').trim();
  const qm = s.match(/(?:QTY|Q'TY|SL|Số lượng)\s*[:：=]?\s*(\d[\d.,]*)\s*(?:PCS|PC|EA|CÁI)?/i);
  const toks = s.split(/[\s,;|]+/).filter(Boolean).filter(t =>
    !/^(?:QTY|Q'TY|SL)[:：=]?\d/i.test(t) && !/^\d[\d.,]*(?:PCS|PC|EA)$/i.test(t) &&     // số lượng
    !/^\d{4,}$/.test(t) && !/^\d{1,3}$/.test(t) &&                                        // số lô, ngày, số thứ tự
    !/^(?:LOT|DATE|DC|D\/C|BATCH|NO)[:：#]?/i.test(t));
  const key = toks.join(' ');
  const pkg = (s.match(/(0201|0402|0603|0805|1206|1210|2010|2512)/) || [])[1] || '';
  const val = (toks.map(t => t.match(/^(\d+(?:\.\d+)?[RKMΩ]\d*|\d+[RKM]\d+|\d+(?:\.\d+)?(?:[pnuµ]F?|F))$/i)).find(Boolean) || [])[1] || '';
  const type = /[pnuµ]F?$|F$/i.test(val) ? 'Tụ' : /[RKMΩ]/i.test(val) ? 'Điện trở' : '';
  return { key: key.length >= 3 && toks.length < s.split(/\s+/).length ? key : s, qty: qm ? parseFloat(qm[1].replace(/[.,]/g, '')) : 0,
    pkg, val, name: type && val ? `${type} ${val}` : '' };
}
async function lookupCode(code) {
  const lab = parseSupplierLabel(code);
  if (!lab) {
    const r = await api('scan.lookup', { code });
    if (r.kind !== 'unknown' || /^\{.*pc:/i.test(code)) return r;
    const pl = plainLabel(code);                       // thử lại bằng phần nhận diện (bỏ số lượng / lô / ngày)
    const r2 = pl.key !== code ? await api('scan.lookup', { code: pl.key }) : r;
    if (r2.kind === 'part') return { ...r2, qty: r2.qty || pl.qty };
    return { ...r, scanned: pl.key, raw: code, qty: pl.qty, guess: pl };
  }
  let r = lab.mpn ? await api('scan.lookup', { code: lab.mpn }) : { kind: 'unknown' };
  if (r.kind === 'unknown' && lab.spn) r = await api('scan.lookup', { code: lab.spn });
  return { ...r, mpn: r.mpn || lab.mpn, spn: lab.spn, qty: r.qty || lab.qty, scanned: lab.mpn || lab.spn };
}
// Quét phải mã chưa biết (mã vạch / QR của nhà cung cấp): gắn làm mã phụ của 1 linh kiện, hoặc tạo linh kiện mới
async function unknownCodeSheet(r) {
  const code = r.lcsc || r.scanned || '';
  if (!can('parts.code_add')) return toast(`${T('Không nhận ra mã')}: ${code}`, true);
  const parts = await partsCache();
  let pick = null;
  const sel = combo(parts, partLabel, '', 'Gõ mã / tên linh kiện…', p => { pick = p; });
  // các mã sẽ gắn: mã chính của tem (LCSC / MPN / mã vạch) + MPN + mã của nhà phân phối (Digi-Key, Mouser)
  const codes = [{ code, kind: r.lcsc ? 'lcsc' : r.mpn && code === r.mpn ? 'mpn' : 'barcode' }];
  if (r.mpn && r.mpn !== code) codes.push({ code: r.mpn, kind: 'mpn' });
  if (r.spn && r.spn !== code) codes.push({ code: r.spn, kind: 'barcode' });
  let close;
  const attach = h('button', { class: 'btn', onclick: () => {
    if (!pick) return toast('Chọn linh kiện', true);
    busy(attach, api('parts.code_add', { part_id: pick.id, ...codes[0] })
      .then(async () => { for (const c of codes.slice(1)) await api('parts.code_add', { part_id: pick.id, ...c }, true).catch(() => {}); })
      .then(() => { toast('Đã gắn mã phụ'); close(); S.parts = null; if (r.onAttached) r.onAttached(pick); else partSheet(pick.id); }).catch(() => {}));
  } }, 'Gắn vào linh kiện này');
  const g = r.guess || {};
  close = sheet('Mã chưa có trong kho', grid(
    h('div', { class: 'mono', style: 'word-break:break-all' }, code),
    r.raw && r.raw !== code && h('p', { class: 'small muted' }, 'Tem gốc:', ' ', h('span', { class: 'mono' }, r.raw), ' — ', 'chỉ gắn phần nhận diện linh kiện ở trên (bỏ số lượng, số lô, ngày) để các cuộn sau quét cũng nhận ra.'),
    (r.lcsc || r.mpn || r.spn || r.qty || g.val) && kv([['Mã LCSC', r.lcsc], ['MPN', r.mpn], ['Mã nhà phân phối', r.spn], ['Giá trị', g.val], ['Kiểu vỏ', g.pkg], ['Số lượng trên tem', r.qty ? num(r.qty) : '']]),
    h('p', { class: 'small muted' }, 'Gắn mã này vào linh kiện đã có (lần sau quét là ra linh kiện đó), hoặc tạo linh kiện mới.'),
    field('Linh kiện', sel)),
    [attach, can('parts.save') && h('button', { class: 'btn ghost', onclick: () => { close(); partEdit({ category: 'part', mpn: r.mpn || '', name: g.name || r.mpn || '', spec: g.val || '', package: g.pkg || '', _codes: codes }); } }, '+ Linh kiện mới')]);
}
// Camera: đọc QR bằng jsQR (chạy trong trình duyệt, cần trang https)
// ---------- Nhạc: điều khiển Winamp trên máy chủ (plugin gen_remote; máy chủ chuyển lệnh qua 127.0.0.1) ----------
// Nhạc có thể phát ở nhiều máy chủ Windows (mỗi máy một Winamp): chọn máy, nhớ trên thiết bị này.
// Máy chủ chuyển lệnh sang máy đã chọn (args.srv); chưa chọn thì máy chủ tự tìm máy có Winamp.
let musicSrv = (() => { try { return localStorage.getItem('lf-music-srv') || ''; } catch (e) { return ''; } })();
const mApi = (op, a, quiet) => api(op, Object.assign({}, a, musicSrv ? { srv: musicSrv } : {}), quiet);
// "Nghe trên điện thoại": tải tệp bài hát từ máy chủ (music.file, từng phần 96 KB qua kết nối có mã hoá sẵn có),
// phát bằng <audio> của điện thoại. Sống ngoài bảng 🎵 (đóng bảng vẫn nghe); màn hình khoá / tai nghe điều khiển qua
// Media Session. Bài sau được tải sẵn trong lúc nghe để chuyển bài được cả khi trình duyệt đang chạy nền.
const PhoneMu = (() => {
  const au = new Audio(); au.preload = 'auto'; au.setAttribute('playsinline', '');
  const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav',
    aif: 'audio/aiff', aiff: 'audio/aiff', caf: 'audio/x-caf', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg; codecs=opus', webm: 'audio/webm',
    wma: 'audio/x-ms-wma', ape: 'audio/ape' };
  // 0,1 s im lặng: chạm nút là phát ngay cái này để iPhone "mở khoá" loa cho phần tử audio (tải xong mới phát được)
  const SILENT = 'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YRAAAACAgICAgICAgICAgICAgICA';
  const S = { on: false, srv: '', idx: -1, count: 0, title: '', ext: '', shuf: false, rep: false, load: '', err: '', wantPos: 0, fails: 0 };
  const cache = new Map();          // i -> Promise<{i,key,url,title,ext}>
  let unlocked = false, gen = 0;
  const b64u8 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k); return u; };
  const call = (op, a, ms) => Conn.request(op, Object.assign({}, a, S.srv ? { srv: S.srv } : {}), ms || 20000);
  function unlock() {               // gọi ĐỒNG BỘ trong sự kiện chạm
    if (unlocked) return;
    try { au.src = SILENT; const p = au.play(); if (p) p.then(() => { unlocked = true; }).catch(() => {}); } catch (e) {}
  }
  async function fetchTrack(i, prog) {
    const first = await call('music.file', { i, off: 0 });
    const mime = MIME[first.ext] || 'audio/' + first.ext;
    if (!au.canPlayType(mime.split(';')[0]) && !au.canPlayType(mime)) throw new Error(`${T('Điện thoại này không phát được tệp')} .${first.ext}`);
    const size = first.size, parts = [b64u8(first.b64)], CH = first.n || 1;
    let done = first.n;
    if (prog) prog(done, size);
    const offs = []; for (let o = first.n; o < size; o += CH) offs.push(o);
    const got = new Map();
    let next = 0;
    const worker = async () => {
      while (next < offs.length) {
        const o = offs[next++];
        let c, tries = 0;
        for (;;) { try { c = await call('music.file', { i: first.i, off: o }); break; } catch (e) { if (++tries >= 3) throw e; } }
        if (c.key !== first.key) throw new Error(T('Danh sách phát trên máy chủ vừa thay đổi, hãy chọn lại bài'));
        got.set(o, b64u8(c.b64)); done += c.n; if (prog) prog(done, size);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    for (const o of offs) parts.push(got.get(o));
    return { i: first.i, key: first.key, title: first.title, ext: first.ext, url: URL.createObjectURL(new Blob(parts, { type: mime.split(';')[0] })) };
  }
  function get(i, prog) {
    if (!cache.has(i)) {
      const p = fetchTrack(i, prog); cache.set(i, p);
      p.catch(() => cache.delete(i));
    }
    return cache.get(i);
  }
  function trim(keep) {             // giữ trong bộ nhớ: bài đang nghe + bài sau
    for (const [k, p] of cache) if (!keep.includes(k)) { cache.delete(k); p.then(t => URL.revokeObjectURL(t.url)).catch(() => {}); }
  }
  const nextIdx = d => {
    if (!S.count) return -1;
    if (S.shuf && S.count > 1 && d > 0) { let k; do k = Math.floor(Math.random() * S.count); while (k === S.idx); return k; }
    const k = S.idx + d;
    return k >= S.count ? (S.rep ? 0 : -1) : k < 0 ? (S.rep ? S.count - 1 : 0) : k;
  };
  let pre = -1;
  async function play(i, pos) {
    if (i < 0) { au.pause(); S.load = ''; emit(); return; }
    const my = ++gen;
    S.idx = i; S.err = ''; S.load = '0%'; S.wantPos = pos || 0;
    if (pre !== i) au.pause();
    emit();
    try {
      const t = await get(i, (d, n) => { if (my === gen) { S.load = Math.round(d / n * 100) + '%'; emit(); } });
      if (my !== gen) return;
      S.title = t.title; S.ext = t.ext; S.load = '';
      au.src = t.url; au.currentTime = 0;
      if (S.wantPos > 0) au.addEventListener('loadedmetadata', () => { try { au.currentTime = S.wantPos / 1000; } catch (e) {} }, { once: true });
      await au.play();
      S.fails = 0;
      meta();
      pre = nextIdx(1); trim([i, pre]);
      if (pre >= 0 && pre !== i) get(pre).catch(() => {});   // tải sẵn bài sau
    } catch (e) {
      if (my !== gen) return;
      S.load = ''; S.err = e && e.name === 'NotAllowedError' ? T('Chạm ▶ để phát') : (e.message || String(e));
      emit();
      if (e && e.name !== 'NotAllowedError' && S.on && ++S.fails < 5) setTimeout(() => { if (my === gen) play(nextIdx(1)); }, 1500);  // bài lỗi: bỏ qua
    }
  }
  function meta() {
    const ms = navigator.mediaSession; if (!ms) return;
    try { ms.metadata = new MediaMetadata({ title: S.title || '—', artist: 'LED Factory', album: `${T('Bài')} ${S.idx + 1} / ${S.count}` }); } catch (e) {}
  }
  function posState() {
    const ms = navigator.mediaSession;
    if (ms && ms.setPositionState && isFinite(au.duration) && au.duration > 0) try { ms.setPositionState({ duration: au.duration, position: Math.min(au.currentTime, au.duration), playbackRate: 1 }); } catch (e) {}
  }
  if (navigator.mediaSession) {
    const ms = navigator.mediaSession, set = (a, f) => { try { ms.setActionHandler(a, f); } catch (e) {} };
    set('play', () => au.play().catch(() => {}));
    set('pause', () => au.pause());
    set('previoustrack', () => (au.currentTime > 3 ? (au.currentTime = 0) : play(nextIdx(-1))));
    set('nexttrack', () => play(nextIdx(1)));
    set('seekto', d => { if (d.seekTime != null) { au.currentTime = d.seekTime; posState(); } });
  }
  au.addEventListener('ended', () => { if (S.on) play(nextIdx(1)); });
  au.addEventListener('error', () => { if (S.on && au.src !== SILENT && !S.load && au.src) { S.err = `${T('Điện thoại không phát được tệp')} .${S.ext}`; emit(); } });
  for (const ev of ['play', 'pause', 'loadedmetadata']) au.addEventListener(ev, () => { posState(); emit(); });
  const subs = new Set();
  function emit() { for (const f of subs) try { f(); } catch (e) {} }
  return {
    S, au, unlock, play, nextIdx, sub: f => { subs.add(f); return () => subs.delete(f); },
    playing: () => S.on && !au.paused && au.src !== SILENT,
    toggle() { if (!S.on) return; unlock(); if (au.paused && au.src && au.src !== SILENT && !S.load) au.play().catch(() => {}); else if (!au.paused) au.pause(); else if (S.idx >= 0) play(S.idx, au.currentTime * 1000); },
    start(srv, i, pos) { unlock(); S.on = true; S.srv = srv; S.fails = 0; play(i, pos); },
    stop() { S.on = false; gen++; au.pause(); S.load = ''; trim([]); pre = -1; emit(); },
  };
})();
async function musicSheet() {
  let st = null, at = 0, dragSeek = false, volT = 0, lyr = [], lkey = -1, plist = [], lastLi = -2, timer = 0, timer2 = 0, lastErr = '';
  const fmt = ms => { if (!(ms >= 0)) return '0:00'; const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + pad(s % 60); };
  const title = h('div', { class: 'mu-title' }, '—'), sub = h('div', { class: 'muted small' }), err = h('p', { class: 'muted small', hidden: true });
  const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Vị trí' });
  const tpos = h('span', {}, '0:00'), tlen = h('span', {}, '0:00');
  const ib = (ic, label, fn, cls) => h('button', { class: 'mu-b ' + (cls || ''), 'aria-label': label, title: label, onclick: fn }, ic);
  const bplay = ib('▶', 'Phát/Tạm dừng', () => cmd(st && st.st ? 'pause' : 'play'), 'big');
  const bshuf = h('button', { class: 'btn ghost small', onclick: () => cmd('shuffle') }, '🔀 Ngẫu nhiên');
  const brep = h('button', { class: 'btn ghost small', onclick: () => cmd('repeat') }, '🔁 Lặp lại');
  const vol = h('input', { type: 'range', min: 0, max: 255, value: 200, 'aria-label': 'Âm lượng Winamp' });
  // âm lượng hệ thống (loa Windows của máy chủ); máy chủ gửi kèm sv/sm trong music.status
  const svol = h('input', { type: 'range', min: 0, max: 100, value: 50, 'aria-label': 'Âm lượng hệ thống' });
  const svPct = h('span', { class: 'muted small mu-pct' }, '');
  let svT = 0, svMute = false;
  const bmute = h('button', { class: 'mu-b', title: 'Tắt/bật tiếng máy', 'aria-label': 'Tắt/bật tiếng máy',
    onclick: () => { svT = performance.now(); mApi('music.sysvol', { mute: !svMute }, true).then(showSv).catch(() => {}); } }, '🔊');
  const svRow = h('div', { class: 'row mu-vol', hidden: true }, bmute, h('span', { class: 'small muted' }, T('Máy')), svol, svPct);
  const showSv = d => { if (!d) return; svMute = !!d.mute; bmute.textContent = svMute ? '🔇' : (d.v < 34 ? '🔈' : d.v < 67 ? '🔉' : '🔊');
    bmute.classList.toggle('on', svMute); if (performance.now() - svT > 1500) svol.value = d.v; svPct.textContent = (performance.now() - svT > 1500 ? d.v : svol.value) + '%'; };
  const lprev = h('div', { class: 'muted small' }), lcur = h('div', { class: 'mu-lcur' }), lnext = h('div', { class: 'muted small' });
  const lnone = h('div', { class: 'muted small' }, 'Không có lời bài hát (.lrc)');
  const lyrCard = h('div', { class: 'card mu-lyr' }, lprev, lcur, lnext, lnone);
  const volRow = h('div', { class: 'row mu-vol' }, h('span', {}, '🎵'), h('span', { class: 'small muted' }, 'Winamp'), vol);
  const q = h('input', { placeholder: 'Tìm trong danh sách phát…', autocomplete: 'off' });
  const ul = h('div', { class: 'mu-pl' });
  const nowPos = () => { if (!st) return 0; let p = st.pos; if (st.st === 1) p += performance.now() - at; return st.len > 0 ? Math.min(p, st.len) : p; };
  const parseLrc = t => {
    const out = []; let off = 0;
    for (const line of String(t || '').split(/\r?\n/)) {
      const m = line.match(/^\[offset:\s*([+-]?\d+)\s*\]/i); if (m) { off = +m[1]; continue; }
      const re = /\[(\d{1,4}):(\d{2})(?:[.:](\d{1,3}))?\]/y; const times = []; let x, end = 0;
      while ((x = re.exec(line))) { times.push((+x[1] * 60 + +x[2]) * 1000 + (x[3] ? +(x[3] + '00').slice(0, 3) : 0)); end = re.lastIndex; }
      const txt = line.slice(end).trim();
      if (txt) for (const tm of times) out.push({ t: tm - off, s: txt });
    }
    return out.sort((a, b) => a.t - b.t);
  };
  const showLyric = p => {
    lnone.hidden = lyr.length > 0;
    if (!lyr.length) { lprev.textContent = lcur.textContent = lnext.textContent = ''; lastLi = -2; return; }
    let lo = 0, hi = lyr.length - 1, i = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (lyr[m].t <= p) { i = m; lo = m + 1; } else hi = m - 1; }
    if (i === lastLi) return; lastLi = i;
    lprev.textContent = i > 0 ? lyr[i - 1].s : ''; lcur.textContent = i >= 0 ? lyr[i].s : '♪';
    lnext.textContent = lyr[i + 1] ? lyr[i + 1].s : (i >= 0 ? T('♪ Hết lời ♪') : '');
  };
  const P = PhoneMu.S, pa = PhoneMu.au;
  const curIdx = () => P.on ? P.idx : st ? st.idx : -1;
  const markCur = () => { const c = curIdx(); for (const r of ul.children) r.classList.toggle('cur', +r.dataset.i === c); };
  const renderPl = () => {
    const k = vn(q.value.trim()); let n = 0;
    ul.replaceChildren(...plist.map((t, i) => [t, i]).filter(([t]) => !k || vn(t).includes(k)).filter(() => ++n <= 500)
      .map(([t, i]) => { const r = h('div', { class: 'mu-row' }, h('button', { type: 'button', class: 'mu-name' }, h('span', { class: 'muted' }, String(i + 1)), String(t)),
        h('button', { type: 'button', class: 'mu-x', title: 'Xóa khỏi danh sách phát', 'aria-label': 'Xóa khỏi danh sách phát' }, '✕')); r.dataset.i = i; return r; }));
    markCur();
  };
  const loadPl = () => mApi('music.playlist', {}, true).then(l => { plist = Array.isArray(l) ? l : []; renderPl(); }).catch(() => {});
  const loadLyr = () => { lyr = []; showLyric(0); mApi('music.lyrics', {}, true).then(r => { lyr = parseLrc(r && r.text); lastLi = -2; showLyric(nowPos()); }).catch(() => {}); };
  async function poll() {
    if (!document.body.contains(ul)) return stop();
    try {
      const s = await mApi('music.status', {}, true); st = s; at = performance.now(); err.hidden = true; lastErr = '';
      if (P.on && (!P.srv || P.srv === musicSrv)) { P.count = s.count; P.shuf = !!s.shuf; P.rep = !!s.rep; }
      bshuf.classList.toggle('on', !!s.shuf); brep.classList.toggle('on', !!s.rep);
      if (plist.length !== s.count) loadPl();
      if (P.on) return;
      title.textContent = s.count ? s.title : T('(Danh sách phát trống)');
      sub.textContent = s.count ? `${T('Bài')} ${s.idx + 1} / ${s.count}${s.st === 3 ? ' · ' + T('Tạm dừng') : s.st === 0 ? ' · ' + T('Đã dừng') : ''}` : '';
      bplay.textContent = s.st === 1 ? '⏸' : '▶';
      bshuf.classList.toggle('on', !!s.shuf); brep.classList.toggle('on', !!s.rep);
      if (performance.now() - volT > 1500) vol.value = s.vol;
      if (s.sv != null) { svRow.hidden = false; showSv({ v: s.sv, mute: s.sm }); }
      if (s.key !== lkey) { lkey = s.key; loadLyr(); }
      if (plist.length !== s.count) loadPl(); else markCur();
    } catch (e) {
      if (e.message !== lastErr) { lastErr = e.message; err.textContent = e.message; err.hidden = false; }
    }
  }
  let lastPi = -2;
  function tick() {
    if (!document.body.contains(ul)) return stop();
    if (P.on) {               // đang nghe trên điện thoại: hiện trạng thái của loa điện thoại
      title.textContent = P.title || plist[P.idx] || '—';
      sub.textContent = '📱 ' + (P.load ? `${T('Đang tải bài về điện thoại…')} ${P.load}` : P.err ? P.err
        : `${T('Bài')} ${P.idx + 1} / ${P.count}${pa.paused ? ' · ' + T('Tạm dừng') : ''}`);
      const len = isFinite(pa.duration) ? pa.duration * 1000 : 0, p = pa.currentTime * 1000;
      tpos.textContent = fmt(dragSeek ? seek.value / 1000 * len : p); tlen.textContent = fmt(len);
      if (!dragSeek) seek.value = len > 0 ? Math.round(p / len * 1000) : 0;
      bplay.textContent = PhoneMu.playing() ? '⏸' : '▶';
      if (P.idx !== lastPi) { lastPi = P.idx; markCur(); }
      return;
    }
    if (!st) return;
    const p = nowPos();
    tpos.textContent = fmt(dragSeek ? seek.value / 1000 * st.len : p); tlen.textContent = fmt(st.len);
    if (!dragSeek) seek.value = st.len > 0 ? Math.round(p / st.len * 1000) : 0;
    showLyric(p);
  }
  function stop() { clearInterval(timer); clearInterval(timer2); unsub(); }
  function cmd(c) {
    if (P.on) {               // nút điều khiển áp cho loa điện thoại
      PhoneMu.unlock();
      if (c === 'play' || c === 'pause') PhoneMu.toggle();
      else if (c === 'next' || c === 'prev') PhoneMu.play(PhoneMu.nextIdx(c === 'next' ? 1 : -1));
      else if (c === 'stop') { pa.pause(); try { pa.currentTime = 0; } catch (e) {} }
      else mApi('music.cmd', { c }).then(() => setTimeout(poll, 250)).catch(() => {});
      return;
    }
    mApi('music.cmd', { c }).then(() => setTimeout(poll, 250)).catch(() => {}); }
  seek.addEventListener('input', () => { dragSeek = true; tick(); });
  seek.addEventListener('change', () => {
    if (P.on) { if (isFinite(pa.duration)) pa.currentTime = seek.value / 1000 * pa.duration; dragSeek = false; return; }
    if (st && st.len > 0) { const ms = Math.round(seek.value / 1000 * st.len); mApi('music.seek', { ms }).then(() => { st.pos = ms; at = performance.now(); lastLi = -2; }).catch(() => {}); }
    dragSeek = false; setTimeout(poll, 300);
  });
  let vt = 0;
  vol.addEventListener('input', () => { volT = performance.now(); clearTimeout(vt); vt = setTimeout(() => mApi('music.vol', { v: +vol.value }, true).catch(() => {}), 120); });
  let svt = 0;
  svol.addEventListener('input', () => { svT = performance.now(); svPct.textContent = svol.value + '%'; clearTimeout(svt);
    svt = setTimeout(() => mApi('music.sysvol', { v: +svol.value }, true).then(d => { svT = performance.now(); showSv(d); }).catch(() => {}), 120); });
  q.addEventListener('input', renderPl);
  ul.addEventListener('click', e => {
    const r = e.target.closest('.mu-row'); if (!r) return;
    const i = +r.dataset.i;
    if (e.target.closest('.mu-x')) {   // chỉ bỏ khỏi danh sách phát, không xóa tệp trên máy
      r.classList.add('gone');
      mApi('music.remove', { i }).then(() => { toast('Đã bỏ khỏi danh sách phát'); plist = []; poll(); }).catch(() => r.classList.remove('gone'));
    } else if (P.on) { PhoneMu.unlock(); PhoneMu.play(i); }
    else mApi('music.play', { i }).then(() => setTimeout(poll, 400)).catch(() => {});
  });
  // 📱 chuyển nghe sang loa điện thoại (máy tính tạm dừng) / trả về máy tính (máy tính phát tiếp đúng chỗ đang nghe)
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  const phoneHint = h('p', { class: 'muted small', hidden: true }, isIOS && standalone
    ? T('Mở từ biểu tượng ngoài màn hình chính, iPhone có thể dừng nhạc khi khoá màn hình hoặc chuyển app. Muốn nghe nền ổn định hãy mở app bằng Safari.')
    : T('Khoá màn hình vẫn nghe tiếp; điều khiển bằng màn hình khoá hoặc tai nghe.'));
  const bphone = h('button', { class: 'btn ghost small', onclick: () => {
    if (P.on) {
      const i = P.idx, ms = Math.round(pa.currentTime * 1000), was = PhoneMu.playing();
      PhoneMu.stop();
      if (was && i >= 0) mApi('music.play', { i }).then(() => setTimeout(() => mApi('music.seek', { ms }, true).then(() => setTimeout(poll, 300)).catch(() => {}), 800)).catch(() => {});
    } else {
      if (!st || !st.count) return toast(T('Danh sách phát trống'), true);
      P.count = st.count; P.shuf = !!st.shuf; P.rep = !!st.rep;
      PhoneMu.start(musicSrv, st.idx, st.st ? nowPos() : 0);
      if (st.st === 1) mApi('music.cmd', { c: 'pause' }, true).catch(() => {});
    }
    view(); setTimeout(poll, 400);
  } }, '📱 ' + T('Nghe trên điện thoại'));
  const settings = myRole() === 'owner' && can('music.config') && h('button', { class: 'btn ghost small', onclick: musicConfig }, '⚙ Cài đặt');
  // chọn máy đang phát: danh sách máy chủ có Winamp + bài đang phát ở từng máy
  const where = h('select', { 'aria-label': 'Phát trên máy' }, h('option', { value: musicSrv }, T('Đang tìm máy phát nhạc…')));
  const whereRow = h('div', { class: 'row mu-where' }, h('span', { class: 'small muted' }, T('Phát trên')), h('div', { class: 'grow' }, where),
    h('button', { class: 'btn ghost small', title: T('Tải lại danh sách máy'), onclick: () => loadPlayers() }, '🔄'));
  const loadPlayers = () => api('music.players', {}, true).then(list => {
    list = Array.isArray(list) ? list : [];
    if (!list.length) { where.replaceChildren(h('option', { value: '' }, T('Chưa thấy máy chủ Windows nào có Winamp'))); return; }
    if (!list.some(p => p.id === musicSrv)) {
      const pick = list.find(p => p.st === 1) || list.find(p => p.ok) || list[0];
      musicSrv = pick.id; try { localStorage.setItem('lf-music-srv', musicSrv); } catch (e) {}
    }
    where.replaceChildren(...list.map(p => h('option', { value: p.id, selected: p.id === musicSrv },
      `${p.name}${p.here ? ' ' + T('(máy đang nối)') : ''} — ${!p.ok ? T('Winamp chưa mở') : p.st === 1 ? '▶ ' + p.title : p.st === 3 ? '⏸ ' + p.title : T('đang dừng')}`)));
  }).catch(() => {});
  where.addEventListener('change', () => {
    if (P.on) { PhoneMu.stop(); view(); }
    musicSrv = where.value; try { localStorage.setItem('lf-music-srv', musicSrv); } catch (e) {}
    st = null; plist = []; lkey = -1; title.textContent = '—'; sub.textContent = ''; ul.replaceChildren(); poll();
  });
  sheet('🎵 Nhạc', h('div', { class: 'mu' },
    h('div', { class: 'card' }, whereRow, title, sub, err, seek, h('div', { class: 'row between small muted' }, tpos, tlen),
      h('div', { class: 'mu-btns' }, ib('⏮', 'Bài trước', () => cmd('prev')), bplay, ib('⏭', 'Bài sau', () => cmd('next')), ib('⏹', 'Dừng', () => cmd('stop'))),
      h('div', { class: 'row' }, bshuf, brep, bphone, settings), phoneHint,
      volRow, svRow),
    lyrCard,
    h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, q), h('button', { class: 'btn small', onclick: () => musicBrowse(() => { plist = []; poll(); }) }, '➕ Thêm bài'),
      h('button', { class: 'btn ghost small', onclick: loadPl }, 'Tải lại')), ul)));
  function view() {
    bphone.classList.toggle('on', P.on); bphone.textContent = P.on ? '🖥 ' + T('Trả về loa máy tính') : '📱 ' + T('Nghe trên điện thoại');
    volRow.hidden = P.on; if (P.on) svRow.hidden = true; lyrCard.hidden = P.on; phoneHint.hidden = !P.on; lastPi = -2;
    if (!P.on) { title.textContent = st && st.count ? st.title : '—'; markCur(); }
  }
  const unsub = PhoneMu.sub(() => tick());
  view();
  loadPlayers().then(poll);
  timer = setInterval(() => { if (!document.hidden) poll(); }, 1500);
  timer2 = setInterval(tick, 250);
}
// Duyệt thư mục trên máy chủ, kiểu File Explorer. Quản lý: truy cập nhanh + mọi ổ đĩa (máy chủ kiểm quyền);
// nhân viên khác: chỉ các thư mục nhạc (music_dirs trong gen_remote.ini). Chạm tệp = phát ngay, ＋ = thêm vào cuối.
async function musicBrowse(changed) {
  const R = await mApi('music.roots', { all: true });
  const music = R.music || [], all = !!R.all;
  if (!all && !music.length) return toast('Chưa có thư mục nhạc: đặt music_dirs= trong gen_remote.ini trên máy chủ (Winamp → Preferences → Plug-ins → Winamp Remote)', true);
  // vị trí: null = trang chủ; { a: 'C:\\x' } = đường dẫn tuyệt đối (Quản lý); { r, parts: [] } = trong thư mục nhạc r
  let loc = null, cur = null, sortBy = 'name';
  const head = h('div', { class: 'fx-head' }), body = h('div', { class: 'fx-body' }), foot = h('div', { class: 'muted small fx-foot' });
  const q = h('input', { placeholder: 'Lọc trong thư mục này…', autocomplete: 'off' });
  const sortSel = h('select', { onchange: e => { sortBy = e.target.value; render(); } },
    h('option', { value: 'name' }, T('Tên')), h('option', { value: 'date' }, T('Ngày sửa')), h('option', { value: 'size' }, T('Kích thước')));
  const tools = h('div', { class: 'row fx-tools' }, h('div', { class: 'grow' }, q), sortSel);
  const size = b => b >= 1e12 ? (b / 1e12).toFixed(1) + ' TB' : b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
  const when = t => t ? `${dmy(t)} ${hm(t)}` : '';
  const sep = p => (p.endsWith('\\') ? p : p + '\\');
  const args = name => loc.a != null ? { a: name ? sep(loc.a) + name : loc.a } : { r: loc.r, p: loc.parts.concat(name ? [name] : []).join('/') };
  const go = l => { loc = l; q.value = ''; load(); };
  const up = () => {
    if (!loc) return;
    if (loc.a != null) { const p = loc.a.replace(/\\+$/, ''), i = p.lastIndexOf('\\'); return go(i < 0 || p.length <= 2 ? null : { a: i === 2 ? p.slice(0, 3) : p.slice(0, i) }); }
    if (loc.parts.length) return go({ r: loc.r, parts: loc.parts.slice(0, -1) });
    go(all || music.length > 1 ? null : loc);
  };
  const add = (name, play) => mApi('music.add', Object.assign(args(name), { play })).then(x => {
    toast(play ? T('Đang phát') + ': ' + name : `${T('Đã thêm')} ${x.added} ${T('bài')}`); changed();
  }).catch(() => {});
  const crumbs = () => {
    const c = [h('button', { class: 'fx-crumb', title: 'Trang chủ', onclick: () => go(null) }, '🏠')];
    if (loc && loc.a != null) {
      const parts = loc.a.replace(/\\+$/, '').split('\\');
      parts.forEach((p, i) => c.push(h('span', { class: 'muted' }, '›'), h('button', { class: 'fx-crumb', onclick: () => go({ a: i ? parts.slice(0, i + 1).join('\\') : parts[0] + '\\' }) }, p)));
    } else if (loc) {
      c.push(h('span', { class: 'muted' }, '›'), h('button', { class: 'fx-crumb', onclick: () => go({ r: loc.r, parts: [] }) }, '🎵 ' + music[loc.r].name));
      loc.parts.forEach((p, i) => c.push(h('span', { class: 'muted' }, '›'), h('button', { class: 'fx-crumb', onclick: () => go({ r: loc.r, parts: loc.parts.slice(0, i + 1) }) }, p)));
    }
    head.replaceChildren(h('button', { class: 'fx-up', title: 'Lên thư mục cha', 'aria-label': 'Lên thư mục cha', disabled: !loc, onclick: up }, '⬆'), h('div', { class: 'fx-crumbs' }, c));
    const cs = head.querySelector('.fx-crumbs'); cs.scrollLeft = cs.scrollWidth;
  };
  const tile = (ic, name, sub, onclick, extra) => h('button', { type: 'button', class: 'fx-tile', onclick }, h('span', { class: 'fx-ic' }, ic),
    h('span', { class: 'fx-tn' }, h('b', {}, name), sub && h('span', { class: 'muted small' }, sub), extra));
  function home() {
    tools.style.display = 'none'; foot.textContent = '';
    const out = [];
    if (all && (R.quick || []).length) {
      const IC = { Desktop: '🖥', Downloads: '⬇', Music: '🎵', Videos: '🎬', Documents: '📄' };
      out.push(h('h3', { class: 'fx-sec' }, 'Truy cập nhanh'), h('div', { class: 'fx-grid' }, R.quick.map(x => tile(IC[x.name] || '📁', T(x.name), '', () => go({ a: x.path })))));
    }
    if (all && (R.drives || []).length) {
      const IC = { fixed: '💽', usb: '🔌', net: '🌐', cd: '💿' };
      out.push(h('h3', { class: 'fx-sec' }, 'Ổ đĩa'), h('div', { class: 'fx-grid' }, R.drives.map(d => {
        const name = `${d.label || T(d.type === 'usb' ? 'Ổ di động' : d.type === 'net' ? 'Ổ mạng' : d.type === 'cd' ? 'Ổ CD' : 'Ổ đĩa')} (${d.path.slice(0, 2)})`;
        const pct = d.total ? Math.round((1 - d.free / d.total) * 100) : 0;
        return tile(IC[d.type] || '💽', name, d.ready ? `${size(d.free)} ${T('trống')} / ${size(d.total)}` : T('Chưa sẵn sàng'),
          () => d.ready ? go({ a: d.path }) : toast('Ổ chưa sẵn sàng', true),
          d.ready ? h('span', { class: 'fx-bar' + (pct > 90 ? ' full' : '') }, h('i', { style: `width:${pct}%` })) : null);
      })));
    }
    if (music.length) out.push(h('h3', { class: 'fx-sec' }, 'Thư mục nhạc'), h('div', { class: 'fx-grid' },
      music.map(m => tile('🎵', m.name, all ? m.path : '', () => go(all && m.path ? { a: m.path } : { r: m.i, parts: [] })))));
    body.replaceChildren(...out);
  }
  function render() {
    if (!loc) return home();
    tools.style.display = '';
    if (!cur) return;
    const k = vn(q.value.trim()), ok = n => !k || vn(n).includes(k);
    const D = cur.dirs.map((n, i) => ({ n, t: (cur.di || [])[i] || 0 })).filter(x => ok(x.n));
    const F = cur.files.map((n, i) => ({ n, s: ((cur.fi || [])[i] || [])[0] || 0, t: ((cur.fi || [])[i] || [])[1] || 0 })).filter(x => ok(x.n));
    const cmp = sortBy === 'date' ? (a, b) => b.t - a.t : sortBy === 'size' ? (a, b) => b.s - a.s : null;
    if (cmp) { D.sort(cmp); F.sort(cmp); }
    const rows = [];
    if (cur.files.length || cur.dirs.length) rows.push(h('div', { class: 'row fx-all' },
      h('button', { class: 'btn ghost small', onclick: () => add('', false) }, '＋ Thêm cả thư mục này')));
    for (const d of D) rows.push(h('div', { class: 'mu-row' },
      h('button', { type: 'button', class: 'mu-name', onclick: () => go(loc.a != null ? { a: sep(loc.a) + d.n } : { r: loc.r, parts: loc.parts.concat([d.n]) }) },
        h('span', { class: 'fx-i' }, '📁'), h('span', { class: 'fx-n' }, d.n, h('small', { class: 'muted' }, when(d.t)))),
      h('button', { type: 'button', class: 'mu-x', title: 'Thêm cả thư mục', 'aria-label': 'Thêm cả thư mục', onclick: () => add(d.n, false) }, '＋')));
    for (const f of F) rows.push(h('div', { class: 'mu-row' },
      h('button', { type: 'button', class: 'mu-name', title: 'Phát ngay', onclick: () => add(f.n, true) },
        h('span', { class: 'fx-i' }, /\.(mp4|m4v|mkv|webm|avi|flv|wmv|mov|mpe?g)$/i.test(f.n) ? '🎬' : /\.(m3u8?|pls)$/i.test(f.n) ? '📃' : '🎵'),
        h('span', { class: 'fx-n' }, f.n, h('small', { class: 'muted' }, [when(f.t), f.s ? size(f.s) : ''].filter(Boolean).join(' · ')))),
      h('button', { type: 'button', class: 'mu-x', title: 'Thêm vào cuối danh sách', 'aria-label': 'Thêm vào cuối danh sách', onclick: () => add(f.n, false) }, '＋')));
    if (!D.length && !F.length) rows.push(h('p', { class: 'muted small' }, k ? 'Không có mục nào khớp' : 'Không có thư mục con hay tệp nhạc / video ở đây'));
    body.replaceChildren(...rows);
    foot.textContent = `${cur.dirs.length} ${T('thư mục')} · ${cur.files.length} ${T('tệp nhạc / video')}`;
  }
  function load() {
    crumbs(); cur = null;
    if (!loc) return render();
    body.replaceChildren(h('p', { class: 'muted small' }, 'Đang tải…')); foot.textContent = '';
    const want = loc;
    mApi('music.browse', args('')).then(x => { if (want === loc) { cur = x; render(); } })
      .catch(() => { if (want === loc) { cur = { dirs: [], files: [] }; render(); } });
  }
  q.addEventListener('input', render);
  sheet('➕ Thêm bài từ máy chủ', h('div', { class: 'mu fx' }, head, tools, body, foot,
    h('p', { class: 'muted small' }, 'Chạm tên bài để phát ngay · ＋ thêm vào cuối danh sách · chỉ hiện thư mục và tệp nhạc / video.')));
  go(all || music.length > 1 ? null : { r: music[0].i, parts: [] });
}
async function musicConfig() {
  const c = await mApi('music.config', {});
  const port = h('input', { type: 'number', min: 1, max: 65535, value: c.port });
  const exe = h('input', { value: c.exe || '', autocomplete: 'off', spellcheck: 'false' });
  const pin = h('input', { type: 'password', autocomplete: 'off', placeholder: c.has_pin ? 'Đã đặt — để trống nếu giữ nguyên' : 'Trống = không dùng PIN' });
  const clr = h('input', { type: 'checkbox' });
  const btn = h('button', { class: 'btn' }, 'Lưu');
  const close = sheet('Cài đặt nhạc', h('div', {},
    h('p', { class: 'muted small' }, 'Winamp (có plugin Winamp Remote) phải chạy trên cùng máy với máy chủ. Cổng và PIN phải trùng với gen_remote.ini (port=, pin=). Nên đặt bind=127.0.0.1 để chỉ máy chủ gọi được Winamp.'),
    field('Cổng Winamp Remote', port), field('PIN', pin),
    field('Tệp winamp.exe (máy chủ tự mở khi Winamp chưa chạy)', exe),
    c.has_pin && h('label', { class: 'row' }, clr, T('Bỏ PIN'))), [btn]);
  btn.onclick = () => {
    const a = { port: +port.value, exe: exe.value.trim() };
    if (clr.checked) a.pin = ''; else if (pin.value) a.pin = pin.value;
    busy(btn, mApi('music.config', a).then(() => { toast('Đã lưu'); close(); }).catch(() => {}));
  };
}
function scanSheet() {
  const manual = h('input', { placeholder: 'Hoặc gõ: UID mạch / KH-… / BH-… / mã linh kiện', autocapitalize: 'characters' });
  manual.addEventListener('keydown', e => { if (e.key === 'Enter') handleScan(manual.value); });
  return qrCamera('Quét mã', handleScan, manual);
}
// Bảng camera dùng chung: đọc được mã -> đóng bảng, gọi onText(chuỗi)
async function qrCamera(title, onText, extra) {
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (!extra) return toast('Quét bằng camera cần bản app https (https://IP:8543)', true);
    return sheet(title, h('div', { style: 'display:grid;gap:8px' }, h('p', { class: 'small muted' }, 'Quét bằng camera cần bản app https (https://IP:8543)'), extra));
  }
  const video = h('video', { playsinline: true, muted: true, autoplay: true, style: 'width:100%;max-height:60vh;border-radius:10px;background:#000;object-fit:cover' });
  const st = h('p', { class: 'small muted' }, 'Đang mở camera…');
  const close = sheet(title, h('div', { style: 'display:grid;gap:8px' }, video, st, extra || null));
  const handleScan = txt => { close(); onText(txt); };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
  catch (e) { st.textContent = T('Không mở được camera: ') + T(e.message) + T('. Kiểm tra quyền camera trong Cài đặt.'); return; }
  video.srcObject = stream;
  try { await video.play(); } catch {}
  // Bộ đọc mã có sẵn của trình duyệt (Chrome Android / máy tính): thêm mã vạch 1D (EAN, Code128…) và DataMatrix (Digi-Key, Mouser).
  // Không có (Safari iPhone) -> chỉ QR bằng jsQR.
  const WANT = ['qr_code', 'data_matrix', 'code_128', 'code_39', 'code_93', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'codabar', 'pdf417', 'aztec'];
  let det = null;
  try { if ('BarcodeDetector' in window) { const f = (await BarcodeDetector.getSupportedFormats()).filter(x => WANT.includes(x)); if (f.length) det = new BarcodeDetector({ formats: f }); } } catch (e) {}
  st.textContent = T(det ? 'Đưa mã QR, mã vạch hoặc DataMatrix vào khung hình…' : 'Đưa mã QR vào khung hình… (trình duyệt này chỉ đọc QR; mã vạch / DataMatrix dùng máy quét cầm tay)');
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  const stopAll = () => stream.getTracks().forEach(t => t.stop());
  let done = false, busyDet = false, lastDet = 0;
  const found = data => { if (done) return; done = true; stopAll(); if (navigator.vibrate) navigator.vibrate(60); handleScan(data); };
  const tick = () => {
    if (!video.isConnected) return stopAll();          // đóng bảng -> tắt camera
    if (done) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const now = performance.now();
      if (det && !busyDet && now - lastDet > 120) {
        busyDet = true; lastDet = now;
        det.detect(video).then(c => { busyDet = false; if (c && c[0] && c[0].rawValue) found(c[0].rawValue); }).catch(() => { busyDet = false; });
      }
      const sc = Math.min(1, 640 / video.videoWidth);
      cv.width = Math.round(video.videoWidth * sc); cv.height = Math.round(video.videoHeight * sc);
      ctx.drawImage(video, 0, 0, cv.width, cv.height);
      const img = ctx.getImageData(0, 0, cv.width, cv.height);
      const res = jsQR(img.data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
      if (res && res.data) return found(res.data);
    }
    requestAnimationFrame(tick);
  };
  tick();
}
// Máy quét USB/Bluetooth: "gõ" mã rất nhanh rồi Enter -> nhận ra dù con trỏ đang ở đâu
let kbBuf = '', kbLast = 0, kbStart = 0;
document.addEventListener('keydown', e => {
  if (!S.me || myRole() === 'customer') return;
  const now = performance.now();
  if (e.key === 'Enter') {
    const buf = kbBuf; kbBuf = '';
    // UID mạch (tem QR), mã khách KH-…, linh kiện LK-…, số phiếu BH- / PN- / LSX-
    // + tem LCSC "{pbn:…,pc:C…}" ; con trỏ không ở ô nhập thì nhận mọi mã (mã vạch NCC -> mã phụ)
    const ae = document.activeElement, typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable);
    if (buf.length >= 5 && now - kbStart < buf.length * 35 + 120 &&
        (/^([0-9A-F]{8}-?[0-9A-F]{8}-?[0-9A-F]{8}$|KH-|NCC-|LK-|BH-|PN-|LSX-|\{.*pc:|\[\)>)/i.test(buf) || !typing)) {
      const vis = buf.replace(/[\x1d\x1e\x04]/g, '');
      if (ae && typeof ae.value === 'string' && ae.value.endsWith(vis)) ae.value = ae.value.slice(0, -vis.length);
      e.preventDefault(); e.stopPropagation();
      handleScan(buf);
    }
    return;
  }
  // tem DataMatrix Digi-Key / Mouser: máy quét gửi ký tự ngăn cách GS (Ctrl+]) -> giữ lại để tách trường
  if (e.key === 'Unidentified' || (e.ctrlKey && (e.key === ']' || e.code === 'BracketRight'))) {
    if (now - kbLast <= 60) { kbBuf += '\x1d'; kbLast = now; e.preventDefault(); }
    return;
  }
  if (e.key.length !== 1) return;
  if (now - kbLast > 60) { kbBuf = ''; kbStart = now; }    // người gõ tay chậm hơn nhiều -> bắt đầu lại
  kbBuf += e.key; kbLast = now;
}, true);

// ---------- hệ thống / chẩn đoán ----------
function diagPanel() {
  const box = h('div', { style: 'display:grid;gap:10px' });
  const draw = () => {
    const d = Conn.diag();
    const row = (name, dotc, state, rtt) => h('div', { class: 'item', style: 'cursor:default' }, h('div', { class: 'l' }, h('span', { class: 'dot ' + dotc })), h('div', { class: 't' }, name), h('div', { class: 'r mono' }, rtt != null ? rtt + ' ms' : '–'), h('div', { class: 's' }, state));
    box.replaceChildren(
      h('div', { class: 'row between' }, h('b', {}, d.pathName), h('span', { class: 'mono' }, d.rtt != null ? d.rtt + ' ms' : '')),
      d.detail && h('p', { class: 'small muted mono' }, d.detail),
      h('div', { class: 'list' },
        row('Nội bộ', d.lan.ok ? 'lan' : d.lan.busy ? 'channel' : 'none', d.lan.state, d.lan.rtt),
        row('P2P', d.p2p.state === 'open' ? 'p2p' : d.p2p.state === 'trying' ? 'channel' : '', d.p2p.note, d.p2p.rtt),
        d.channels.map(c => row(`${c.name} (${c.kind})${c.active ? ' ★' : ''}`, c.welcomed ? 'lan' : c.up ? 'channel' : c.failed ? 'none' : '', c.state, c.rtt)),
        !d.internetStarted && h('div', { class: 'empty small' }, 'Kênh Internet chưa dùng (đang ưu tiên nội bộ)')),
      h('p', { class: 'small muted' }, `Đổi đường ${d.switches} lần · mã hóa ${d.crypto} · ${APP_VERSION}`));
  };
  draw();
  const t = setInterval(() => { if (!box.isConnected) clearInterval(t); else draw(); }, 1000);
  return box;
}
// Thùng rác: chỉ quản trị hệ thống. Dữ liệu xóa chỉ được đánh dấu (kể cả trên Google Drive), khôi phục được.
const TRASH_T = { parts: 'Linh kiện', part_moves: 'Phiếu kho', suppliers: 'Nhà cung cấp', customers: 'Khách', products: 'Loại mạch', bom_items: 'BOM',
  work_orders: 'Lệnh SX', boards: 'Mạch', users: 'Tài khoản', cash_entries: 'Thu chi', payments: 'Thanh toán' };
async function trashSheet() {
  const box = h('div', { class: 'list' }, h('div', { class: 'empty' }, 'Đang tải…'));
  const load = () => api('trash.list', {}).then(rows => box.replaceChildren(...(rows.length ? rows.map(x => h('div', { class: 'item' },
    h('div', { class: 'l' }, '🗑'), h('div', { class: 't' }, x.label || x.id),
    h('div', { class: 'r' }, h('button', { class: 'btn ghost small', onclick: e => {
      e.stopPropagation();
      api('trash.restore', { table: x.tbl, id: x.id }).then(() => { toast('Đã khôi phục'); load(); }).catch(() => {});
    } }, 'Khôi phục')),
    h('div', { class: 's' }, `${TRASH_T[x.tbl] || x.tbl} · xóa ${dmy(x.updated_at)} ${hm(x.updated_at)}${x.by_name ? ' · ' + x.by_name : ''}`)))
    : [h('div', { class: 'empty' }, 'Thùng rác trống')]))).catch(() => {});
  sheet('Thùng rác', h('div', { style: 'display:grid;gap:10px' },
    h('p', { class: 'small muted' }, 'Dữ liệu bị xóa không mất: chỉ đánh dấu xóa trên mọi máy chủ và Google Drive. Khôi phục sẽ đồng bộ tới mọi máy.'), box));
  load();
}
// Khóa chủ trên USB (KE_HOACH_HO_TRO_TU_XA.md giai đoạn D): chỉ nằm trong RAM máy chủ, mở bằng mật khẩu qua HTTPS nội bộ.
// Mở đến khi máy chủ khởi động lại hoặc bấm "Khóa lại". Sai 5 lần: khóa 15 phút.
// Khóa trên USB (2026-12-19/20): khóa chủ (ký lệnh RT Videos) + khóa bản quyền (tạo id mạch F103 / card R712).
// Mỗi khóa 1 file trên USB, mật khẩu riêng, mở / khóa riêng; giữ trong RAM máy chủ đến khi khởi động lại.
function usbKeySection(op, name, file, use, pwHint) {
  const body = h('div', { style: 'display:grid;gap:6px' }, h('span', { class: 'small muted' }, 'Đang tải…'));
  const pw = h('input', { type: 'password', autocomplete: 'off', placeholder: pwHint });
  const short = x => x ? x.slice(0, 16) + '…' : '';
  const show = st => {
    const rows = [h('div', { style: 'font-weight:600;margin-top:4px' }, name)];
    rows.push(h('dl', { class: 'kv' },
      h('dt', {}, 'USB'), h('dd', {}, st.co_usb ? (st.usb_sai ? `⚠ ${st.usb}: KHÔNG khớp ${op === 'ph' ? 'ky-cap-nhat.pub' : 'khóa công khai trong firmware'}` : `✅ đang cắm (${st.usb}) · khóa ${short(st.usb_pub)}`) : `⚪ chưa cắm (${file})`),
      h('dt', {}, 'Trạng thái'), h('dd', {}, st.mo ? h('span', { style: 'color:green;font-weight:600' }, `🔓 Đang mở · ${short(st.pub)} · ${st.mo_boi} · ${hm(st.mo_luc)}`) : '🔒 Đang khóa')));
    if (st.file_tran) rows.push(h('div', { class: 'small', style: 'color:var(--warn, #c80)' }, `⚠ Máy chủ còn file khóa KHÔNG mật khẩu (${st.file_tran}). Khi khóa USB chưa mở, Tạo mã vẫn dùng file này. Chỉ hủy file sau khi Tạo mã bằng USB chạy tốt.`));
    if (st.khoa_con_s) rows.push(h('div', { class: 'small', style: 'color:var(--bad)' }, `⚠ Sai mật khẩu nhiều lần: thử lại sau ${Math.ceil(st.khoa_con_s / 60)} phút`));
    if (st.mo) {
      if (st.con_s) rows.push(h('div', { class: 'small' }, `⏱ Tự khóa sau ${Math.ceil(st.con_s / 60)} phút (hoặc ngay sau 1 lần ký).`));
      rows.push(h('p', { class: 'small muted' }, `Rút USB ra được. Khóa mất khi máy chủ tắt / khởi động lại hoặc bấm Khóa lại. ${use}`));
      rows.push(h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: e => busy(e.target, api(op + '.lock', {}).then(x => { toast('Đã khóa lại'); show(x); })).catch(() => {}) }, '🔒 Khóa lại')));
    } else if (!st.co_usb || st.usb_sai) {
      rows.push(h('p', { class: 'small muted' }, `Cần cắm USB có file ${file} vào máy chủ này. Mỗi máy chủ (Windows, Pi) mở khóa riêng.`));
    } else {
      const go = e => {
        const v = pw.value; pw.value = '';
        if (!v) return;
        busy(e.target, api(op + '.unlock', { pw: v }).then(x => { toast('Đã mở ' + name.toLowerCase()); show(x); })).catch(() => refresh());
      };
      pw.onkeydown = e => { if (e.key === 'Enter') go({ target: unl }); };
      const unl = h('button', { class: 'btn', onclick: go }, '🔓 Mở ' + name.toLowerCase());
      rows.push(h('div', { class: 'row' }, pw, unl));
      if (location.protocol !== 'https:') rows.push(h('div', { class: 'small', style: 'color:var(--bad)' }, '⚠ Chỉ mở khóa được trên trang https:// của máy chủ (mạng nội bộ hoặc Tailscale).'));
    }
    body.replaceChildren(...rows);
  };
  const refresh = () => api(op + '.status', {}, true).then(show).catch(() => body.replaceChildren(h('span', { class: 'small muted' }, `${name}: máy chủ này chưa có tính năng này.`)));
  setTimeout(refresh, 0);
  return { body, refresh };
}
function chuBox() {
  const a = usbKeySection('chu', 'Khóa chủ', 'chu.key', 'Khi không cần ký lệnh, nên khóa lại.', 'Mật khẩu khóa chủ');
  const b = usbKeySection('bq', 'Khóa bản quyền', 'banquyen.key', 'Trong lúc mở, thợ Tạo mã mạch F103 được trên máy chủ này; mã card chỉ quản lý ký.', 'Mật khẩu khóa bản quyền');
  // khóa ký phát hành (2026-12-20): phathanh.key, CHUNG mật khẩu khóa chủ; chỉ Quản lý; tự khóa sau 30 phút / sau 1 lần ký
  const c = isAdmin() ? usbKeySection('ph', 'Khóa ký phát hành', 'phathanh.key', 'Trong lúc mở, phát hành bản máy chủ (phat_hanh.py) trên chính máy này ký được.', 'Mật khẩu khóa chủ (dùng chung)') : null;
  const refresh = () => { a.refresh(); b.refresh(); if (c) c.refresh(); };
  const hr = () => h('hr', { style: 'border:0;border-top:1px solid var(--line, #333);margin:8px 0' });
  return h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', {}, '🔑 Khóa trên USB'), h('button', { class: 'btn ghost small', onclick: refresh }, '↻')),
    a.body, hr(), b.body, c ? [hr(), c.body] : null);
}
// 2026-12-21 (anh: "chọn luôn máy chủ muốn kết nối", cả qua Internet; "Tất cả" = tự động như cũ)
function srvPickCard() {
  const list = Conn.servers(), pref = Conn.srvPref();
  const cur = list.find(x => x.cur);
  const sel = h('select', { 'aria-label': 'Máy chủ kết nối' }, h('option', { value: '' }, T('Tất cả (tự động như cũ)')),
    ...list.map(x => h('option', { value: x.id, selected: x.id === pref }, x.name + (x.cur ? ' ' + T('(đang dùng)') : ''))));
  if (pref && !list.some(x => x.id === pref)) sel.append(h('option', { value: pref, selected: true }, pref));
  sel.onchange = async () => {
    await Conn.setServer(sel.value);
    const x = list.find(y => y.id === sel.value);
    toast(sel.value ? T('Đang chuyển sang') + ' ' + (x ? x.name : sel.value) + '…' : T('Tự động chọn máy chủ như cũ'));
    setTimeout(() => go('system'), 2500);
  };
  return h('div', { class: 'card' }, h('h2', {}, T('Máy chủ kết nối')),
    h('div', { class: 'row' }, sel),
    h('p', { class: 'small muted' }, (cur ? T('Đang dùng') + ': ' + cur.name + ' · ' : '') +
      (location.protocol === 'http:' ? T('Trang mở thẳng từ máy chủ nên trong xưởng luôn dùng máy đó; lựa chọn áp dụng khi đi qua Internet.')
        : T('Ở xưởng nối thẳng máy đã chọn; ở ngoài đi qua Internet tới đúng máy đó. Máy đó tắt thì máy chủ còn lại trả lời thay.'))),
    !list.length && h('p', { class: 'small muted' }, T('Danh sách hiện sau lần chào kế tiếp của máy chủ (máy chủ cần bản mới).')));
}
async function vSystem(el) {
  const owner = isAdmin();
  const id = Conn.identity() || {};
  const lanIn = h('input', { placeholder: '192.168.1.125', inputmode: 'decimal' });
  const knownLan = (Conn.diag().lanAddrs || []);
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua), isWin = /Windows/.test(ua), isMac = /Macintosh/.test(ua) && !isIOS;
  // Tải chứng chỉ: mỗi địa chỉ 1 dòng + trạng thái "máy này đã tin chưa" (thử mở https của máy chủ)
  const certRows = knownLan.map(ip => {
    const st = h('span', { class: 'small muted' }, ' …');
    try {   // thử đúng kiểu kết nối app dùng: mở được wss = máy này đã tin chứng chỉ
      const ws = new WebSocket(`wss://${ip}:${Conn.LAN_HTTPS || 8543}/ws`);
      const done = (ok) => { st.textContent = T(ok ? ' ✅ máy này đã tin chứng chỉ' : ' ⚠ chưa tin (hoặc không cùng mạng)'); if (ok) st.style.color = 'green'; try { ws.close(); } catch (e) {} };
      const t = setTimeout(() => done(false), 5000);
      ws.onopen = () => { clearTimeout(t); done(true); };
      ws.onerror = () => { clearTimeout(t); done(false); };
    } catch (e) { st.textContent = T(' ⚠ không kiểm tra được'); }
    return h('div', { class: 'small' }, `Máy chủ ${ip}:`, st,
      isIOS ? [' · ', h('a', { href: `http://${ip}:${Conn.LAN_HTTP}/ca.crt`, target: '_blank', rel: 'noopener' }, 'tải qua Safari')] : null);
  });
  // Tải chứng chỉ ngay trong app (xin máy chủ qua kết nối mã hóa, tạo file tại chỗ): Chrome không chặn như tải qua http
  const certBtn = h('button', { class: 'btn ghost small', onclick: () => busy(certBtn, api('spa.ca', {}).then(r => {
    const url = URL.createObjectURL(new Blob([r.pem], { type: 'application/x-x509-ca-cert' }));
    const a = h('a', { href: url, download: 'lf-noi-bo.crt' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Đã tải lf-noi-bo.crt (thư mục Tải xuống) - mở file để cài');
  }).catch(() => {})) }, '⬇ Tải chứng chỉ của hệ thống');
  const certSteps = isIOS ? 'iPhone/iPad: bấm "tải qua Safari" → Cho phép → Cài đặt → "Đã tải về hồ sơ" → Cài đặt → rồi Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng nhận → bật "LED Factory - chung chi goc…".'
    : isAndroid ? 'Android: bấm "Tải chứng chỉ của hệ thống" → Cài đặt → Bảo mật → Mã hóa & thông tin xác thực → Cài đặt chứng chỉ → Chứng chỉ CA → chọn file lf-noi-bo.crt (trong Tải xuống) → Vẫn cài đặt.'
    : isWin ? 'Windows: bấm "Tải chứng chỉ của hệ thống" (file lf-noi-bo.crt vào thư mục Tải xuống, hoặc trên chính máy chủ mở data\\certs\\ca.crt) → mở file → "Install Certificate" (Cài đặt chứng chỉ) → Current User → KHÔNG để "Automatically select…", chọn "Place all certificates in the following store" (Đặt tất cả chứng chỉ vào kho sau) → Browse → chọn đúng "Trusted Root Certification Authorities" (Tổ chức cấp chứng chỉ GỐC đáng tin cậy — không phải "trung gian") → OK → Next → Finish → Windows hỏi "Do you want to install this certificate?" → Yes. Rồi đóng hẳn app / trình duyệt và mở lại.'
    : isMac ? 'Mac: bấm "Tải chứng chỉ của hệ thống" → mở file (Keychain Access, chọn "login") → bấm đúp "LED Factory - chung chi goc" → Trust → "When using this certificate": Always Trust → đóng, nhập mật khẩu máy. Rồi mở lại trình duyệt.'
    : 'Tải file chứng chỉ rồi cài vào mục "chứng chỉ gốc tin cậy" của máy.';
  // 2 mục kỹ thuật: thu gọn (bấm tam giác mới mở), đặt dưới mục Máy chủ
  const techCards = [
    h('details', { class: 'card' }, h('summary', {}, T('Kết nối')), diagPanel(),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost small', onclick: () => Conn.cutLan() }, 'Thử cắt / bật nội bộ'),
        h('button', { class: 'btn ghost small', onclick: () => Conn.cutP2P() }, 'Thử cắt P2P'),
        h('button', { class: 'btn ghost small', onclick: () => Conn.killChannel() }, 'Thử hỏng kênh'),
        h('button', { class: 'btn ghost small', onclick: () => Conn.reviveChannel() }, 'Bật lại kênh')),
      isWin && helperCard()),
    h('details', { class: 'card' }, h('summary', {}, T('Mạng nội bộ')),
      h('p', { class: 'small muted' }, knownLan.length ? `Địa chỉ đã biết: ${knownLan.join(', ')}` : 'Chưa biết địa chỉ máy chủ nội bộ.'),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, lanIn), h('button', { class: 'btn ghost small', onclick: () => { if (Conn.addLan(lanIn.value.trim())) { toast('Đã thêm'); go('system'); } else toast('Địa chỉ nội bộ dạng 192.168.x.x', true); } }, 'Thêm'),
        h('button', { class: 'btn ghost small', onclick: () => { Conn.findLan(); toast('Đang tìm…'); } }, 'Tìm ngay')),
      h('p', { class: 'small muted' }, 'Lần đầu dùng mạng nội bộ, mỗi máy cần cài chứng chỉ của hệ thống một lần (tại xưởng, cùng mạng với máy chủ). Chưa cài thì app vẫn chạy qua Internet.'),
      !isIOS && h('div', { class: 'row' }, certBtn),
      h('div', { style: 'display:grid;gap:6px' }, certRows.length ? certRows : h('div', { class: 'small' }, 'Chưa biết địa chỉ máy chủ nội bộ.')),
      h('p', { class: 'small muted' }, certSteps)),
  ];
  // Giao diện (theme) + ngôn ngữ: lưu riêng trên máy này
  let curTheme = 'auto';
  try { curTheme = localStorage.getItem('theme') || 'auto'; } catch (e) {}
  const themeSel = h('select', { onchange: e => applyTheme(e.target.value) },
    Object.entries(THEMES).map(([v, l]) => h('option', { value: v, selected: v === curTheme }, I18N.lang === 'en' ? l[1] : l[0])));
  const langSel = h('select', { onchange: e => { I18N.set(e.target.value); screenMain(); } },
    h('option', { value: 'vi', selected: I18N.lang === 'vi' }, 'Tiếng Việt'), h('option', { value: 'en', selected: I18N.lang === 'en' }, 'English'));
  const cards = [
    srvPickCard(),
    h('div', { class: 'card' }, h('h2', {}, 'Tài khoản'),
      h('dl', { class: 'kv' }, h('dt', {}, 'Người dùng'), h('dd', {}, `${S.me.display_name} (${S.me.username})`), h('dt', {}, 'Vai trò'), h('dd', {}, ROLE[S.me.role]),
        h('dt', {}, 'Máy này'), h('dd', {}, `${(S.welcome || {}).dev_name || ''} · ${id.dev || ''}`)),
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, field('Giao diện', themeSel), field('Ngôn ngữ', langSel)),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: changePassword }, 'Đổi mật khẩu'),
        h('button', { class: 'btn ghost', onclick: () => api('auth.logout').then(() => { S.me = null; screenLogin(); }).catch(() => {}) }, 'Đăng xuất'),
        h('button', { class: 'btn bad', onclick: unpair }, 'Gỡ ghép máy này'))),
  ];
  // Doanh nghiệp: ảnh biển hiệu + thông tin pháp lý (ai cũng xem được, quản trị sửa được)
  const biz = S.biz = await api('spa.info').catch(() => S.biz || null);
  if (biz) {
    const f = { biz_name: h('input', { value: biz.biz_name }), biz_tax: h('input', { value: biz.biz_tax }),
                biz_addr: h('input', { value: biz.biz_addr }), biz_phone: h('input', { value: biz.biz_phone, type: 'tel' }) };
    cards.splice(0, 0, h('div', { class: 'card' }, h('h2', {}, 'Doanh nghiệp'),
      h('img', { src: 'bien-hieu.png', alt: 'Biển hiệu ' + (biz.biz_name || ''), class: 'signboard', style: 'width:100%;height:auto;border-radius:10px' }),   // bản mẫu: thay file web/bien-hieu.png
      owner ? h('div', { style: 'display:grid;gap:8px' }, field('Tên doanh nghiệp', f.biz_name), field('Mã số thuế', f.biz_tax),
          field('Địa chỉ', f.biz_addr), field('Điện thoại', f.biz_phone),
          h('button', { class: 'btn ghost', onclick: () => {
            const v = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()]));
            api('settings.save', v).then(() => { S.biz = { ...S.biz, ...v }; toast('Đã lưu thông tin doanh nghiệp'); }).catch(() => {});
          } }, 'Lưu thông tin doanh nghiệp'))
        : h('dl', { class: 'kv' }, h('dt', {}, 'Tên'), h('dd', {}, biz.biz_name), h('dt', {}, I18N.label('MST')), h('dd', {}, biz.biz_tax),
          h('dt', {}, 'Địa chỉ'), h('dd', {}, biz.biz_addr), h('dt', {}, 'Điện thoại'), h('dd', {}, biz.biz_phone))));
  }
  if (owner) {
    const st = await api('system.status').catch(() => null);
    if (st) {
      const name = h('input', { value: st.spa_name });
      cards.push(h('div', { class: 'card' }, h('h2', {}, 'Máy chủ'),
        h('dl', { class: 'kv' }, h('dt', {}, 'Mã hệ thống'), h('dd', { class: 'mono' }, st.spa_code), h('dt', {}, 'Máy chủ'), h('dd', {}, st.server_name),
          h('dt', {}, 'Chạy được'), h('dd', {}, `${Math.floor(st.uptime_s / 3600)} giờ ${Math.floor(st.uptime_s % 3600 / 60)} phút`),
          h('dt', {}, 'Địa chỉ nội bộ'), h('dd', {}, (st.lan || []).join(', ') || '—'),
          h('dt', {}, 'Kênh Internet'), h('dd', {}, st.channels.map(c => `${c.name}${c.up ? '' : '✕'}`).join(', ')),
          h('dt', {}, 'Dữ liệu'), h('dd', {}, `${st.counts.parts} linh kiện · ${st.counts.boards} mạch · ${st.counts.customers} khách · ${st.counts.users} tài khoản · ${st.counts.devices} máy`),
          h('dt', {}, 'Máy đang kết nối'), h('dd', {}, st.sessions.map(s => `${s.dev_name}${s.user ? ' (' + s.user + ')' : ''}: ${s.lan ? T('nội bộ') : s.p2p ? 'P2P' : s.via}`).join('; ') || '—')),
        field('Tên hệ thống', name),
        h('button', { class: 'btn ghost', onclick: () => api('settings.save', { spa_name: name.value.trim() }).then(() => { toast('Đã lưu'); if (S.welcome) S.welcome.spa_name = name.value.trim(); }).catch(() => {}) }, 'Lưu tên')));
    }
    cards.push(chuBox());
    // Nhiều máy chủ + sao lưu Google Drive
    // Ghi chú tình trạng máy chủ tự báo (Pi: chạy bằng RAM / thẻ nhớ…; máy Windows: tự cập nhật). "!" đầu = cảnh báo đỏ
    const srvNote = n => n ? n.split('\n').filter(Boolean).map(l => h('div', { class: 'small', style: l.startsWith('!') ? 'color:var(--bad);font-weight:600' : 'color:var(--muted)' },
      (l.startsWith('!') ? '⚠ ' : '') + l.replace(/^!\s*/, ''))) : null;
    const verOf = v => v ? h('div', { class: 'small muted' }, `Phiên bản máy chủ: ${v}`) : null;
    const sy = await api('sync.status').catch(() => null);
    if (sy) {
      const g = sy.google || {};
      const ago = ms => { const m = Math.round((Date.now() - ms) / 60000); return m < 60 ? `${m} phút trước` : m < 2880 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`; };
      // máy chủ đang tắt mà đã biết card mạng: nút "Bật máy" (kể cả máy chưa thấy từ lúc máy này khởi động)
      const canWake = new Set((sy.wake || []).map(x => x.id));
      const unseen = (sy.wake || []).filter(x => !sy.peers.some(p => p.id === x.id));
      const unseenRows = unseen.map(x => h('div', {}, `⚪ ${x.name || x.id.slice(0, 8)} — ${T('đang tắt hoặc mất liên lạc')}`, wakeBtn(x)));
      cards.push(h('div', { class: 'card' }, h('h2', {}, 'Máy chủ & sao lưu'),
        h('dl', { class: 'kv' },
          h('dt', {}, 'Máy này'), h('dd', {}, `${sy.server_name}${sy.leader ? ' · đang trực' : ''}`, verOf(sy.verl), srvNote(sy.note)),
          h('dt', {}, 'Máy chủ khác'), h('dd', {}, sy.peers.length || unseen.length ? [sy.peers.map(p => h('div', {},
            `${p.alive ? '🟢' : '⚪'} ${p.name || p.id.slice(0, 8)} — ${p.alive ? 'đồng bộ qua ' + p.via : 'mất liên lạc ' + p.seen_s + ' giây'}`, verOf(p.verl), srvNote(p.note),
            !p.alive && canWake.has(p.id) ? wakeBtn(p) : null)), unseenRows] : 'Chưa có (1 máy chủ)'),
          h('dt', {}, 'Google Drive'), h('dd', {}, !g.configured ? 'Chưa cài (chạy google-drive.bat trên máy chủ)'
            : !g.enabled ? 'Đang tắt' : [
              h('div', {}, `Nhật ký: ${g.journal_up ? 'đưa lên ' + ago(g.journal_up) : 'chưa đưa lên'}${g.pending ? ` · còn ${g.pending} thay đổi chờ` : ' · đã đủ'}`),
              h('div', {}, `Ảnh chụp toàn bộ: mỗi ${g.every_h} giờ · lần cuối ${g.last ? ago(g.last) : 'chưa có'}`),
              g.error && h('div', { style: 'color:var(--bad)' }, '⚠ ' + g.error)])),
        h('p', { class: 'small muted' }, 'Các máy chủ tự tìm nhau (cùng mạng nội bộ hoặc qua Internet) và đồng bộ liên tục. Một máy hỏng, máy còn lại vẫn phục vụ đầy đủ.'),
        h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: addServerSheet }, '➕ Thêm máy chủ'),
          h('button', { class: 'btn ghost', onclick: lanSheet }, '🖧 Bật máy trong mạng'),
          S.me.role === 'sysadmin' && h('button', { class: 'btn ghost', onclick: trashSheet }, '🗑 Thùng rác (dữ liệu đã xóa)'))));
    }
  }
  if (myRole() !== 'customer') {   // khách hàng: không cần các mục kỹ thuật
    cards.push(...techCards);
    cards.push(h('details', { class: 'card' }, h('summary', {}, T('Nhật ký kỹ thuật')), h('pre', { class: 'log' }, S.log.slice(-120).map(T).join('\n'))));
  }
  el.replaceChildren(...cards);
}
// Thêm máy chủ mới bằng OTP (join.c): mở bằng mật khẩu (10 phút) -> máy mới hiện OTP -> nhập OTP ở đây -> máy mới được cấp khóa.
// Đóng bảng này = ngừng nhận ngay. Ô đang gõ được giữ nguyên khi danh sách tự cập nhật.
function addServerSheet() {
  const pw = h('input', { type: 'password', autocomplete: 'current-password' });
  const net = h('input', { type: 'checkbox', style: 'width:auto;flex:none' });
  const openBtn = h('button', { class: 'btn' }, 'Bắt đầu thêm máy');
  const note = h('div', { class: 'small', role: 'status' }), left = h('b', { class: 'mono' }), how = h('div', { class: 'small' });
  const list = h('div', { style: 'display:grid;gap:10px' }), empty = h('p', { class: 'small muted' }, 'Đang chờ máy mới…');
  const hist = h('div', { class: 'small muted' });
  const closed = h('div', { style: 'display:grid;gap:10px' },
    h('p', { class: 'small' }, 'Máy được thêm sẽ có TOÀN BỘ dữ liệu và khóa của hệ thống. Chỉ thêm máy do bạn quản lý.'),
    field('Mật khẩu của bạn', pw),
    h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center' }, net, h('span', {}, 'Cho phép qua Internet (chỉ bật khi máy mới ở mạng khác)')),
    openBtn);
  const opened = h('div', { style: 'display:none;gap:10px' },
    h('div', {}, h('span', {}, 'Tự đóng sau '), left), how, list, empty,
    h('p', { class: 'small', style: 'color:var(--bad)' }, 'Chỉ nhập OTP bạn đọc trực tiếp trên máy mới, hoặc trong tiện ích đang cài đúng máy đó. Người khác gọi hoặc nhắn OTP cho bạn: KHÔNG nhập.'));
  const conf = h('div', { style: 'display:grid;gap:10px' });     // mã xác nhận: chỉ có sau khi OTP đúng
  const box = h('div', { style: 'display:grid;gap:12px' }, note, conf, closed, opened, hist);
  sheet('Thêm máy chủ', box);
  let isOpen = false, srv = '', rows = new Map(), busyNow = false;
  const row = x => {
    const otp = h('input', { inputmode: 'numeric', autocomplete: 'off', placeholder: '0000 0000', maxlength: 11, class: 'big mono', 'aria-label': T('OTP trên máy mới') });
    const t = h('span', { class: 'small muted' }), btn = h('button', { class: 'btn' }, 'Cho phép');
    otp.addEventListener('input', () => { const d = otp.value.replace(/\D/g, '').slice(0, 8); otp.value = d.length > 4 ? d.slice(0, 4) + ' ' + d.slice(4) : d; });
    otp.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });
    btn.onclick = () => {
      if (otp.value.replace(/\D/g, '').length !== 8) return toast('OTP gồm 8 số', true);
      busyNow = true;
      busy(btn, api('server.join_approve', { sid: x.sid, otp: otp.value }).then(show).catch(() => {}).finally(() => { busyNow = false; tick(); }));
    };
    const el = h('div', { class: 'card', style: 'display:grid;gap:8px;margin:0' },
      h('div', {}, h('b', { style: 'overflow-wrap:anywhere' }, x.name || '?'), ' ', h('span', { class: 'small muted' }, x.via === 'Internet' ? T('qua Internet') : x.via)),
      field('OTP trên máy mới', otp), h('div', { class: 'row between' }, t, btn));
    return { el, t };
  };
  function show(s) {
    if (srv && s.server_name !== srv && isOpen && !s.open) s.last = '! ' + T('App vừa chuyển sang máy chủ khác nên việc thêm máy đã dừng. Hãy mở lại.');
    if (!s.open || !isOpen) srv = s.server_name;
    isOpen = s.open;
    closed.style.display = s.open || s.sending ? 'none' : 'grid'; opened.style.display = s.open ? 'grid' : 'none';
    const bad = (s.last || '').startsWith('!');
    note.textContent = s.sending ? T('OTP đúng. Còn 1 bước: nhập mã xác nhận này trên máy mới.') : T((s.last || '').replace(/^!\s*/, ''));
    conf.replaceChildren(...(s.confirm || []).map(x => h('div', { class: 'card', style: 'display:grid;gap:8px;margin:0' },
      h('b', { style: 'overflow-wrap:anywhere' }, x.name || '?'), h('div', { class: 'small muted' }, T('Mã xác nhận')),
      h('div', { class: 'big mono', style: 'font-size:2rem' }, x.code),
      h('div', { class: 'small muted' }, T(`Còn ${Math.floor(x.left_s / 60)} phút ${x.left_s % 60} giây`)),
      h('div', { class: 'small', style: 'color:var(--bad)' }, T('Chỉ tự nhập mã này trên đúng máy mới. Không đọc hoặc gửi mã cho người khác.')))));
    note.style.color = bad ? 'var(--bad)' : 'var(--good, inherit)'; note.hidden = !note.textContent;
    left.textContent = `${Math.floor(s.left_s / 60)}:${pad(s.left_s % 60)}`;
    how.textContent = T(s.net ? `Trên máy mới: chạy phần xin khóa và nhập mã hệ thống ${s.spa} (hoặc bấm Enter nếu cùng mạng nội bộ).` : 'Trên máy mới (cùng mạng nội bộ): chạy phần xin khóa rồi bấm Enter. OTP sẽ hiện trên máy đó.');
    const now = new Set(s.list.map(x => x.sid));
    for (const [k, r] of rows) if (!now.has(k)) { r.el.remove(); rows.delete(k); }
    for (const x of s.list) {
      if (!rows.has(x.sid)) { const r = row(x); rows.set(x.sid, r); list.append(r.el); }
      rows.get(x.sid).t.textContent = T(`OTP còn ${Math.max(0, x.left_s)} giây`);
    }
    empty.hidden = !!s.list.length;
    hist.replaceChildren(...(s.log || []).slice(-5).reverse().map(x => h('div', {}, `${dmy(x.at)} · ${x.by} → ${x.name} (${x.via})`)));
    if (hist.childNodes.length) hist.prepend(h('div', {}, h('b', {}, T('Đã cấp khóa gần đây'))));
  }
  const tick = () => { if (!busyNow && box.isConnected) return Conn.request('server.join_state', {}).then(s => { if (!busyNow) show(s); }).catch(() => {}); };
  openBtn.onclick = () => {
    const p = pw.value; pw.value = '';
    busy(openBtn, api('server.join_open', { password: p, net: net.checked }).then(s => { isOpen = false; show(s); }).catch(() => {}));
  };
  pw.addEventListener('keydown', e => { if (e.key === 'Enter') openBtn.click(); });
  tick();
  const tm = setInterval(() => {
    if (!box.isConnected) { clearInterval(tm); if (isOpen) Conn.request('server.join_close', {}).catch(() => {}); return; }
    tick();
  }, 2000);
}
// Bật máy bất kỳ trong mạng nội bộ (Wake-on-LAN theo card mạng): máy chủ quét mạng -> chọn máy cần bật (lưu trên máy chủ này)
// -> bấm Bật. Chỉ quét thấy máy ĐANG BẬT; máy đang tắt thì nhập tay MAC. Chờ máy chạy bằng cách hỏi lại địa chỉ đã thấy (lan.alive).
function lanSheet() {
  const ago = ms => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? T('vừa xong') : m < 60 ? T(`${m} phút trước`) : m < 2880 ? T(`${Math.round(m / 60)} giờ trước`) : T(`${Math.round(m / 1440)} ngày trước`); };
  let book = [], found = null, online = new Set();
  const bookEl = h('div', { style: 'display:grid;gap:8px' }), foundEl = h('div', { style: 'display:grid;gap:8px' });
  const scanBtn = h('button', { class: 'btn' }, '🔍 Quét mạng'), scanSt = h('div', { class: 'small muted', role: 'status' });
  const mName = h('input', { placeholder: T('Tên máy, ví dụ Máy in phòng kỹ thuật') }), mMac = h('input', { class: 'mono', placeholder: '1c:69:7a:0b:12:34', autocomplete: 'off' });
  const addBtn = h('button', { class: 'btn ghost' }, '➕ Thêm');
  const save = (mac, name, ip, remove) => api('lan.save', { mac, name, ip: ip || '', remove: !!remove }).then(r => { book = r.book; draw(); });
  const wakeRow = x => {
    const st = h('div', { class: 'small' }), btn = h('button', { class: 'btn ghost small' }, '⏻ Bật');
    btn.onclick = async () => {
      if (!window.confirm(T(`Gửi lệnh bật máy "${x.name || x.mac}"?`))) return;
      btn.disabled = true;
      try {
        const r = await api('lan.wake', { mac: x.mac });
        const t0 = Date.now();
        let up = false;
        while (!up && Date.now() - t0 < 240000 && st.isConnected) {
          st.textContent = T(r.nets > 0 ? `Đã gửi lệnh. Đang chờ máy chạy… ${Math.round((Date.now() - t0) / 1000)} giây (máy bật thường mất 1–3 phút)`
            : `Máy chủ này không gửi được, đã nhờ máy chủ khác gửi. Đang chờ… ${Math.round((Date.now() - t0) / 1000)} giây`);
          if (!x.ip) break;                                     // chưa từng thấy địa chỉ: không kiểm tra được
          await new Promise(res => setTimeout(res, 5000));
          const a = await Conn.request('lan.alive', { mac: x.mac }, 15000).catch(() => null);
          up = !!a && a.alive === 1;
        }
        if (!st.isConnected) return;
        if (up) { online.add(x.mac); st.textContent = '🟢 ' + T('Máy đã chạy'); toast(`${x.name || x.mac} đã chạy`); }
        else st.textContent = T(!x.ip ? 'Đã gửi lệnh bật. Máy này chưa từng được quét thấy nên không kiểm tra được đã chạy chưa.'
          : 'Chưa thấy máy chạy sau 4 phút. Kiểm tra: máy có điện, cắm DÂY MẠNG cùng mạng với máy chủ, đã bật Wake-on-LAN trong BIOS và card mạng (Wi-Fi không bật được).');
      } catch (e) { st.textContent = e.message; }
      finally { btn.disabled = false; }
    };
    const ren = h('button', { class: 'btn ghost small' }, '✎'), del = h('button', { class: 'btn ghost small' }, '✕');
    ren.title = T('Đổi tên'); del.title = T('Bỏ khỏi danh sách');
    ren.onclick = () => { const n = window.prompt(T('Tên máy'), x.name || ''); if (n !== null) save(x.mac, n.trim(), '').catch(() => {}); };
    del.onclick = () => { if (window.confirm(T(`Bỏ "${x.name || x.mac}" khỏi danh sách máy cần bật?`))) save(x.mac, '', '', true).catch(() => {}); };
    const on = online.has(x.mac);
    return h('div', { class: 'card', style: 'display:grid;gap:4px;margin:0' },
      h('div', { class: 'row between' }, h('b', { style: 'overflow-wrap:anywhere' }, `${on ? '🟢' : '⚪'} ${x.name || T('(chưa đặt tên)')}`),
        h('div', { class: 'row', style: 'gap:6px' }, btn, ren, del)),
      h('div', { class: 'small muted mono' }, `${x.mac}${x.ip ? ' · ' + x.ip : ''}`),
      h('div', { class: 'small muted' }, on ? T('Đang chạy (lần quét này)') : x.seen ? T('Thấy lần cuối ') + ago(x.seen) : T('Chưa quét thấy')), st);
  };
  function draw() {
    bookEl.replaceChildren(...(book.length ? book.map(wakeRow) : [h('p', { class: 'small muted' }, 'Chưa có máy nào. Bấm "Quét mạng" khi các máy đang bật rồi chọn máy cần bật, hoặc nhập tay MAC bên dưới.')]));
    if (!found) return;
    const saved = new Set(book.map(x => x.mac));
    foundEl.replaceChildren(h('b', {}, T(`Máy đang bật trong mạng (${found.found.length})`)),
      ...found.found.map(f => {
        const pick = h('button', { class: 'btn ghost small' }, saved.has(f.mac) ? '✓ Đã chọn' : '＋ Chọn để bật');
        pick.disabled = saved.has(f.mac);
        pick.onclick = () => {
          const n = window.prompt(T('Đặt tên cho máy này'), f.name || f.server || f.ip);
          if (n !== null) save(f.mac, n.trim() || f.ip, f.ip).catch(() => {});
        };
        return h('div', { class: 'card row between', style: 'margin:0;gap:8px' },
          h('div', {}, h('div', {}, h('b', {}, f.name || f.ip), f.server ? h('span', { class: 'small muted' }, ' · ' + T('máy chủ LedFactory') + ' ' + f.server) : null),
            h('div', { class: 'small muted mono' }, `${f.ip} · ${f.mac}`)), pick);
      }));
  }
  scanBtn.onclick = () => {
    scanSt.textContent = T('Đang quét mạng… (10–30 giây)');
    busy(scanBtn, Conn.request('lan.scan', {}, 90000).then(r => {
      found = r; book = r.book || book; online = new Set(r.found.map(f => f.mac));
      scanSt.textContent = T(`Đã quét ${r.tried} địa chỉ (mạng của ${r.nets.join(', ') || '—'}), thấy ${r.found.length} máy đang bật.`);
      draw();
    }).catch(e => { scanSt.textContent = e.message || T('Quét không được'); }));
  };
  addBtn.onclick = () => busy(addBtn, save(mMac.value.trim(), mName.value.trim(), '').then(() => { mMac.value = ''; mName.value = ''; toast('Đã thêm'); }).catch(() => {}));
  sheet('Bật máy trong mạng nội bộ', h('div', { style: 'display:grid;gap:12px' },
    h('p', { class: 'small muted' }, 'Máy chủ gửi gói đánh thức (Wake-on-LAN) tới card mạng của máy cần bật. Máy đó phải cắm dây mạng, có điện, và đã bật Wake-on-LAN trong BIOS + card mạng. Không có cách nào biết trước máy nào bật được: hãy thử từng máy.'),
    h('b', {}, T('Máy đã chọn để bật')), bookEl,
    h('details', {}, h('summary', { class: 'small' }, T('Thêm tay (máy đang tắt, đã biết MAC)')),
      h('div', { style: 'display:grid;gap:8px;margin-top:8px' }, field('Tên máy', mName), field('Địa chỉ card mạng (MAC)', mMac), addBtn)),
    h('div', { class: 'row' }, scanBtn), scanSt, foundEl));
  api('lan.list', {}, true).then(r => { book = r.book; draw(); }).catch(() => {});
  draw();
}
// Bật 1 máy chủ đang tắt (Wake-on-LAN): máy chủ đang kết nối + các máy chủ khác gửi gói đánh thức, rồi chờ tới khi thấy
// máy đó sống lại (tối đa 4 phút). Gói đánh thức không có trả lời nên chỉ biết kết quả khi máy chủ kia chạy.
function wakeBtn(p) {
  const name = p.name || p.id.slice(0, 8), st = h('div', { class: 'small' });
  const btn = h('button', { class: 'btn ghost small' }, '⏻ Bật máy');
  btn.onclick = async () => {
    if (!window.confirm(T(`Gửi lệnh bật máy "${name}"?`))) return;
    btn.disabled = true;
    try {
      const r = await api('server.wake', { server_id: p.id });
      const t0 = Date.now();
      let up = false;
      while (!up && Date.now() - t0 < 240000 && st.isConnected) {
        st.textContent = T(r.nets > 0 ? `Đã gửi lệnh. Đang chờ máy chạy… ${Math.round((Date.now() - t0) / 1000)} giây (máy bật thường mất 1–3 phút)`
          : `Máy chủ đang kết nối không gửi được, đã nhờ máy chủ khác gửi. Đang chờ… ${Math.round((Date.now() - t0) / 1000)} giây`);
        await new Promise(res => setTimeout(res, 5000));
        const s = await api('sync.status', {}, true).catch(() => null);      // đang đổi máy chủ / mất mạng: thử lại
        up = !!s && (s.server_id === p.id || s.peers.some(x => x.id === p.id && x.alive));
      }
      if (!st.isConnected) return;
      st.textContent = T(up ? '🟢 Máy chủ đã chạy' : 'Chưa thấy máy chủ chạy sau 4 phút. Kiểm tra: máy có điện và cắm dây mạng cùng mạng với máy chủ đang chạy, đã bật Wake-on-LAN (BIOS + Windows), và máy chủ được đặt tự chạy.');
      if (up) toast(`${name} đã chạy`);
    } catch (e) { st.textContent = e.message; }
    finally { btn.disabled = false; }
  };
  return h('div', { style: 'display:grid;gap:4px;justify-items:start;margin:4px 0 8px' }, btn, st);
}
// Giao diện hiển thị: [tên tiếng Việt, tên tiếng Anh, màu thanh trạng thái]
const THEMES = {
  auto: ['Tự động (theo máy)', 'Automatic (device)', null], light: ['Sáng — xanh', 'Light — blue', '#0b5cad'],
  dark: ['Tối', 'Dark', '#171e26'], rose: ['Hồng phấn', 'Rose', '#b4506a'], jade: ['Xanh ngọc', 'Jade', '#21806a'],
  ocean: ['Xanh biển', 'Ocean blue', '#2557a7'], lavender: ['Tím oải hương', 'Lavender', '#7650a8'], night: ['Đêm xanh', 'Night blue', '#161b22'],
  contrast: ['Tương phản cao (dễ đọc)', 'High contrast', '#000000'],
};
function applyTheme(t) {
  if (!THEMES[t]) t = 'auto';
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('theme', t); } catch (e) {}
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.setAttribute('content', THEMES[t][2] || '#0b5cad');
}
function changePassword() {
  const o = h('input', { type: 'password', autocomplete: 'current-password' }), n = h('input', { type: 'password', autocomplete: 'new-password' });
  const btn = h('button', { class: 'btn' }, 'Đổi mật khẩu');
  let close;
  btn.onclick = () => busy(btn, api('auth.change_password', { old: o.value, new: n.value }).then(() => { toast('Đã đổi mật khẩu'); close(); }).catch(() => {}));
  close = sheet('Đổi mật khẩu', h('div', { style: 'display:grid;gap:10px' }, field('Mật khẩu hiện tại', o), field('Mật khẩu mới', n)), btn);
}
function unpair() {
  if (!window.confirm(T('Gỡ ghép máy này? Muốn dùng lại phải xin mã ghép máy mới từ quản trị.'))) return;
  Conn.forget(); S.me = null; S.welcome = null; screenPair('Đã gỡ ghép máy.');
}

const VIEWS = { production: vProduction, boards: vKeys, parts: vParts, purchases: vPurchases, sales: vSales, reports: vReports,
  cash: vCash, staff: vStaff, devices: el => { S.accTab = 'devices'; return vStaff(el); }, keys: vKeys, system: vSystem };

// ---------- khởi động ----------
Conn.on('welcome', m => {
  const prevUser = S.me && S.me.id;
  S.welcome = m;
  if (m.need_owner) { if (!$('#scr-setup')) screenSetup(); return; }   // nhận màn hình theo id (không theo chữ – chữ đổi theo ngôn ngữ)
  if (!m.user) { if (S.me || !$('#app input[autocomplete="current-password"]')) { S.me = null; screenLogin(); } return; }
  S.me = m.user;
  if (!$('nav.tabs') || prevUser !== m.user.id) screenMain();
});
Conn.on('state', d => {
  const b = $('#cbadge');
  if (b) b.replaceWith(connBadge());
  const cs = $('#cstate'); if (cs) cs.textContent = T(`Nội bộ: ${d.lan.state}` + (d.internetStarted ? ` · Internet: ${d.channels.filter(c => c.up).length}/${d.channels.length} kênh` : ''));
  const ban = $('#banner');
  if (ban) ban.replaceChildren(...(d.path ? [] : [h('div', { class: 'wrap', style: 'padding-bottom:0' }, h('div', { class: 'banner' }, 'Mất kết nối tới máy chủ, đang tự nối lại…'))]));
});
function boot() {
  if (!Conn.hasIdentity()) return screenPair();
  screenConnecting();
  Conn.start().catch(e => screenPair(e.message));
}
boot();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    // quay lại app (hoặc mỗi 30 phút) -> hỏi GitHub có bản mới không
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60000);
  }).catch(() => {});
  // bản mới vừa cài xong -> tự tải lại khi an toàn (không có bảng đang mở, không đang gõ dở); chưa an toàn thì
  // hiện nút "Tải lại" và cứ 5 giây xem lại
  const safe = () => !document.querySelector('.scrim') &&
    !(document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.value);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || document.getElementById('upd')) return;
    if (safe()) return location.reload();
    const t = setInterval(() => { if (safe()) { clearInterval(t); location.reload(); } }, 5000);
    const b = h('div', { id: 'upd', style: 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:99;' +
      'background:var(--brand,#0b5cad);color:#fff;padding:10px 16px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.25);display:flex;gap:12px;align-items:center;font-size:14px' },
      'Đã có bản mới của app', h('button', { class: 'btn small', style: 'background:#fff;color:#000;padding:6px 12px', onclick: () => location.reload() }, 'Tải lại'));
    document.body.appendChild(b);
  });
}
})();
