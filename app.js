/* ============================================================
   供应链协同管理系统 v4 - 全面修复版
   修复：多行表头、多Sheet读取、可展开行、筛选排序、登录跳转
   ============================================================ */

// ===== 工具函数 =====
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

function showToast(msg, type) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (type ? ' ' + type : '');
  setTimeout(() => t.classList.remove('show'), 3000);
}

function debugLog(msg) {
  console.log(msg);
  const el = $('#debug-log');
  if (el) {
    const time = new Date().toLocaleTimeString();
    const line = document.createElement('div');
    line.textContent = '[' + time + '] ' + msg;
    line.style.marginBottom = '2px';
    el.appendChild(line);
    el.scrollTop = el.scrollHeight;
  }
}

// 全屏加载遮罩（用于登录后首次从云端拉取，给大文件一个可见进度）
function showGlobalLoading(text, pct) {
  let wrap = $('#global-loading');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'global-loading';
    wrap.innerHTML = '<div class="global-loading-box"><div class="global-loading-title">⏳ 首次从云端同步数据</div><div class="global-loading-bar"><div id="global-loading-fill" style="width:0%"></div></div><div id="global-loading-text" class="global-loading-text">准备中...</div></div>';
    document.body.appendChild(wrap);
  }
  wrap.style.display = 'flex';
  updateGlobalLoading(text, pct);
}
function updateGlobalLoading(text, pct) {
  const txt = $('#global-loading-text');
  const fill = $('#global-loading-fill');
  if (txt) txt.textContent = text || '';
  if (fill) fill.style.width = Math.max(0, Math.min(100, pct || 0)) + '%';
}
function hideGlobalLoading() {
  const wrap = $('#global-loading');
  if (wrap) wrap.style.display = 'none';
}

function escapeHtml(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 统一调整筛选面板位置：优先向下展开，空间不足则向上翻转；必要时限制最大高度并滚动
function fitFilterPanel(panel, btn, opts = {}) {
  if (panel.parentNode !== document.body) document.body.appendChild(panel);
  panel.style.display = 'block';
  panel.style.position = 'fixed';
  panel.style.visibility = 'visible';
  panel.style.pointerEvents = 'auto';
  panel.style.zIndex = '4000';
  // 重置之前可能设置过的定位/高度
  panel.style.top = '';
  panel.style.bottom = '';
  panel.style.left = '';
  panel.style.right = '';
  panel.style.maxHeight = '';
  const wantMinWidth = parseInt(panel.style.minWidth, 10) || 0;
  const maxPanelWidth = Math.min(Math.max(360, wantMinWidth), window.innerWidth - 8);
  panel.style.maxWidth = maxPanelWidth + 'px';
  const rect = btn.getBoundingClientRect();
  const panelWidth = Math.min(panel.offsetWidth || 220, maxPanelWidth);
  let left = rect.left;
  if (left + panelWidth > window.innerWidth - 8) {
    left = rect.right - panelWidth;
  }
  // v353：横向滚动表格中列可能在视口外，钳制到视口内，避免面板弹到屏幕外看起来像“没反应/没了”
  left = Math.max(4, Math.min(left, Math.max(4, window.innerWidth - panelWidth - 8)));
  panel.style.left = left + 'px';
  const naturalHeight = panel.offsetHeight;
  const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 8);
  const spaceAbove = Math.max(0, rect.top - 8);
  const minHeight = opts.minHeight || 160;
  if (naturalHeight <= spaceBelow) {
    panel.style.top = (rect.bottom + 4) + 'px';
  } else if (naturalHeight <= spaceAbove) {
    panel.style.top = (rect.top - naturalHeight - 4) + 'px';
  } else if (spaceBelow >= spaceAbove) {
    panel.style.top = (rect.bottom + 4) + 'px';
    panel.style.maxHeight = Math.max(minHeight, spaceBelow) + 'px';
  } else {
    const h = Math.max(minHeight, spaceAbove);
    panel.style.top = (rect.top - h - 4) + 'px';
    panel.style.maxHeight = h + 'px';
  }
}

// 用于 onclick="fn('...')" 内部字符串转义：避免 buyer/sku 中的 ' 或 \ 破坏 JS 语法
function escapeJsString(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r');
}

function normalizeText(s) {
  return String(s || '').replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')').toLowerCase();
}

// v364：只做「标准化后完全相等」的精确取值，不走 getField 第3步包含匹配。
// 用于渠道/在途/数量/月份目标等容易被更长列名串走的字段（如 1月 vs 11月、渠道 vs 渠道SKU、在途 vs 在库+在途可售天数）。
// 仍保留复合表头 grp|sub 的 sub 精确命中。
function gfExact(obj, keywords) {
  const normKws = keywords.map(k => normalizeText(k));
  for (const src of [obj, obj && obj._raw].filter(Boolean)) {
    for (const k in src) {
      if (k.startsWith('_')) continue;
      if (normKws.some(nkw => normalizeText(k) === nkw)) return src[k];
    }
    for (const k in src) {
      if (k.startsWith('_')) continue;
      const parts = k.split('|');
      if (normKws.some(nkw => normalizeText(parts[parts.length - 1]) === nkw)) return src[k];
    }
  }
  return '';
}

// v364：按「月份 + 发货目标」取列，先按带 (T)/(T-2) 的表头真实写法精确命中，
// 再退到不带后缀的写法。绝不用包含匹配——否则 1月发货目标 会被 11月发货目标（T-2）抢先命中。
function gfMonthTarget(obj, monthLabel) {
  const suffixed = [
    monthLabel + '发货目标（T）', monthLabel + '发货目标(T)',
    monthLabel + '发货目标（T-2）', monthLabel + '发货目标(T-2)',
  ];
  const v = gfExact(obj, suffixed);
  if (v !== '' && v != null) return v;
  return gfExact(obj, [monthLabel + '发货目标']);
}

// v364：沃尔玛目标四键 = 渠道 + 渠道SKU + 是否FBA + 是否组合（不带国家/平台/PO）。
// 标准化后「完全相等」才算命中，绝不做 includes 模糊包含。
function walmartKey(r) {
  const n = v => normalizeText(String(v == null ? '' : v));
  const ch = n(r && r.channel), sku = n(r && r.channelSku);
  if (!ch || !sku) return '';
  return [ch, sku, n(r && r.isFba), n(r && r.isCombo)].join('|');
}

// 清洗“渠道”列：只保留“渠道+数字”前缀，防止多行表头把“渠道1-8EV6-D-否-否-海外仓”这类合并值读进来。
function cleanChannelName(s) {
  const str = String(s || '').trim();
  const m = str.match(/^(渠道\d+)/);
  return m ? m[1] : str;
}

// 兼容各种列名/大小写，从供应商行中取出“品类”值。
// 优先用映射后的 r.category；若为空，再直接扫描 NS名称/NS品类/品类名称/品类 等原始字段
// （解决 getField 对“NS名称”大小写（NS vs ns）不匹配导致 r.category 取不到值的问题）。
function rowCategoryOf(r) {
  if (!r) return '';
  const direct = ['category', 'NS名称', 'ns名称', 'NS品类', 'ns品类', '品类名称', '品类', '类目', '产品类目', '产品类别', '类别'];
  for (const k of direct) {
    if (r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '') return String(r[k]).trim();
  }
  const matchKey = (h) => {
    const n = normalizeText(h);
    return n.includes('ns名称') || n.includes('品类') || n.includes('类目') || n.includes('类别') || n.includes('category');
  };
  if (r._raw) {
    for (const h in r._raw) {
      if (matchKey(h) && r._raw[h] !== undefined && r._raw[h] !== null && String(r._raw[h]).trim() !== '') {
        return String(r._raw[h]).trim();
      }
    }
  }
  for (const k in r) {
    if (k.startsWith('_')) continue;
    if (matchKey(k) && r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '') return String(r[k]).trim();
  }
  return '';
}

// 数据版本：每次部署大版本升级时自动清空旧 localStorage，避免旧解析数据导致字段显示为空
const APP_DATA_VERSION = '20260907v75';
// 代码版本：仅用于控制台确认用户加载到的是哪一版，不触发 localStorage 清空
const APP_CODE_VERSION = '20261228v395';
console.log('[App] code version:', APP_CODE_VERSION);

// ===== 统一月份配置（换月只改这里，界面列名/取数/筛选/说明全部自动跟随）=====
// 规则：当前月 = 系统月份；销量三月窗口 = 当前月往前推 2/1/0 个月。
// 例：系统为 12 月 → MONTH_NOW='12月', MONTH_PREV='11月', 销量窗口 26-10/26-11/26-12。
// 注意：目标列 202610目标/202611目标 是供应商追踪表里固定的未来月目标列，不随当前月切换。
const SYS_MONTH = new Date().getMonth() + 1;
const SYS_YEAR = new Date().getFullYear();
const MM = (n) => String(n).padStart(2, '0');               // 补零：12→12, 1→01
const SHIFT_MONTH = (offset) => {
  const d = new Date(SYS_YEAR, SYS_MONTH - 1 + offset, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
};
const M_NOW = SHIFT_MONTH(0);      // 当前月
const M_PREV = SHIFT_MONTH(-1);    // 上月
const M_PREV2 = SHIFT_MONTH(-2);   // 上上月
const M_NEXT = SHIFT_MONTH(1);     // 下月（如 1月发货目标）
const MONTH_NOW = M_NOW.month + '月';
const MONTH_PREV = M_PREV.month + '月';
const MONTH_NEXT = M_NEXT.month + '月';
const YM_NOW = M_NOW.year + '-' + M_NOW.month;        // 2026-12
const YM_PREV = M_PREV.year + '-' + M_PREV.month;
const YM_PREV2 = M_PREV2.year + '-' + M_PREV2.month;
const YM2_NOW = String(M_NOW.year).slice(-2) + '-' + M_NOW.month;      // 26-12
const YM2_PREV = String(M_PREV.year).slice(-2) + '-' + M_PREV.month;
const YM2_PREV2 = String(M_PREV2.year).slice(-2) + '-' + M_PREV2.month;
(function checkDataVersion() {
  try {
    const key = 'sku_app_data_version';
    const stored = localStorage.getItem(key);
    if (stored !== APP_DATA_VERSION) {
      // 保留用户设置类 key；上传日期随数据一起清空，升级后首次进入会提示重新上传
      // 保留用户设置类 + 小配置表（人员/更新时间/催更）：这些体量小可由云端恢复，避免升级后界面空白
      // 保留用户设置类 + 小配置表（人员/更新时间/催更）+ sales/delivery 本地缓存：
      // sales/delivery 均已改为云端同步，但保留本地缓存避免升级时短暂空白，登录后自动轮询/刷新会同步最新。
      const keepKeys = ['skuv2_purchase_pwd', 'skuv2_supabase', 'skuv2_sync_sel', 'skuv2_personnel', 'skuv2_update_times', 'skuv2_nags',
        'skuv2_data_delivery', 'skuv2_data_sales', 'skuv2_last_upload_delivery', 'skuv2_last_upload_sales', 'skuv2_platform6_updated_at'];
      const saved = {};
      keepKeys.forEach(k => { try { saved[k] = localStorage.getItem(k); } catch (e) {} });
      Object.keys(localStorage).forEach(k => { if (k.startsWith('skuv2_')) localStorage.removeItem(k); });
      Object.entries(saved).forEach(([k, v]) => { if (v !== null) try { localStorage.setItem(k, v); } catch (e) {} });
      localStorage.setItem(key, APP_DATA_VERSION);
      try { if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase('skuv2_bigcache_v1'); } catch (e) {}
      console.log('[App] 版本升级，已清空旧缓存但保留密码/同步配置，请重新上传文件');
    }
  } catch (e) { console.warn('[App] 版本检查失败', e); }
})();

// 彻底清理已下线的「国内即时库存」残留本地数据（云端已于新项目重建为空）
try { localStorage.removeItem('skuv2_data_domestic_inventory'); } catch (e) {}

// 支持负责人字段里多个名字用逗号/斜杠/换行分隔的情况
function nameMatches(fieldValue, name) {
  if (!fieldValue || !name) return false;
  const nameNorm = normalizeText(name);
  return String(fieldValue).split(/[,，、/\n]+/).some(n => normalizeText(n.trim()) === nameNorm);
}

// 采购员字段「精确等于」匹配：与 Excel 按采购员筛选的「等于」行为一致，
// 不再按逗号/斜杠/换行拆分做包含匹配（避免「钱芷薇,张三」这类多人共管行被同时计入两人看板）。
// 仅用于采购看板的 buyer 过滤；运营/计划端仍用 nameMatches 支持多人共管。
function buyerExact(buyer, name) {
  if (!buyer || !name) return false;
  return normalizeText(String(buyer).trim()) === normalizeText(String(name).trim());
}

// 统一日期格式为 2026/6/8（采购交期专用）
// monthHint: 可选参数，指定该字段所属月份(8/9/10)，用于把1-31的短数字也识别为日期
function excelDateToText(val, monthHint) {
  if (val === null || val === undefined || val === '') return '';
  // 0 或 '0' 视为空（业务：交期为0表示无交期）
  const numTest = parseFloat(String(val).trim());
  if (!isNaN(numTest) && numTest === 0) return '';
  if (val instanceof Date) {
    return val.getFullYear() + '/' + (val.getMonth() + 1) + '/' + val.getDate();
  }
  const s = String(val).trim();
  const year = 2026; // 业务年份固定为2026
  // 已经是目标格式 2026/6/8 或 2026-6-8
  const m0 = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
  if (m0) return parseInt(m0[1]) + '/' + parseInt(m0[2]) + '/' + parseInt(m0[3]);
  // 形如 6/8/26、6-8-26、06/08/26（默认20XX年）
  const m0a = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2})$/);
  if (m0a) return '20' + parseInt(m0a[3]) + '/' + parseInt(m0a[1]) + '/' + parseInt(m0a[2]);
  // 形如 "6-8" 或 "6/8"
  const m1 = s.match(/^(\d{1,2})[-\/](\d{1,2})$/);
  if (m1) return year + '/' + parseInt(m1[1]) + '/' + parseInt(m1[2]);
  // 形如 "6月8日" 或 "6月8"
  const m2 = s.match(/^(\d{1,2})月(\d{1,2})日?$/);
  if (m2) return year + '/' + parseInt(m2[1]) + '/' + parseInt(m2[2]);
  // 形如 "2026年6月8日"
  const m3 = s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?$/);
  if (m3) return parseInt(m3[1]) + '/' + parseInt(m3[2]) + '/' + parseInt(m3[3]);
  const n = parseFloat(s);
  if (isNaN(n)) return s;
  // Excel日期序列号合理范围（2009年~2036年）
  if (n >= 39000 && n <= 60000 && n === Math.floor(n)) {
    const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    if (!isNaN(d.getTime())) return d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate();
  }
  // 短数字1-31 + 指定月份 -> 视为2026年当月日期
  if (n >= 1 && n <= 31 && n === Math.floor(n) && monthHint) {
    return year + '/' + monthHint + '/' + n;
  }
  return s;
}

// ===== 屏幕切换 =====
function clearSessionState() {
  try {
    sessionStorage.removeItem('skuv2_last_screen');
    sessionStorage.removeItem('skuv2_last_role');
    sessionStorage.removeItem('skuv2_last_user');
    sessionStorage.removeItem('skuv2_admin_auth');
  } catch (e) {}
}

const Screen = {
  current: '',
  show(id) {
    this.current = id;
    $$('.screen').forEach(s => { s.classList.remove('active'); s.style.display = 'none'; });
    const target = $('#' + id);
    if (target) {
      target.classList.add('active');
      target.style.display = (id === 'screen-role') ? 'flex' : 'block';
      target.scrollTop = 0;
    }
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    // v382：离开计划看板（退出/切别的角色）时把预测表还给预测工作台，并清掉预警筛选与只读态
    if (id !== 'screen-plan' && typeof PlanUI !== 'undefined' && typeof ForecastUI !== 'undefined') {
      try { PlanUI.releaseEmbed(); } catch (e) {}
    }
    // v324：退出到角色选择页时清空所有筛选/搜索状态，避免换账号继承上一个账号的筛选
    if (id === 'screen-role') {
      try { clearAllFilterDomInputs(); } catch (e) {}
      renderLeaderboard('all');
      startRoleAnimation();
    }
    // 切回角色/登录页时恢复登录按钮，避免“正在进入...”卡住
    if (id === 'screen-role' || id === 'screen-name-login') resetLoginButtonState();
    // 记录/清理刷新后恢复状态
    try {
      if (id === 'screen-role') {
        clearSessionState();
      } else {
        sessionStorage.setItem('skuv2_last_screen', id);
        if (currentRole) sessionStorage.setItem('skuv2_last_role', currentRole);
        if (currentUserName) sessionStorage.setItem('skuv2_last_user', currentUserName);
        if (id === 'screen-admin') sessionStorage.setItem('skuv2_admin_auth', '1');
      }
    } catch (e) {}
  }
};

// ===== 首页元信息（排行榜已下线，仅保留数据更新时间） =====
function renderLeaderboard(mode) {
  const d = Store.getLastUpdateDate();
  const homeDate = $('#home-update-date');
  if (homeDate) homeDate.textContent = d || '--';
}

// ===== 弹窗 =====
const Modal = {
  show(title, bodyHtml) {
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = bodyHtml;
    $('#modal-overlay').style.display = 'flex';
    this._resetPos();   // v386：每次打开回到居中
    this._bindDrag();   // v386：标题栏可按住拖动弹窗
  },
  // v386：弹窗拖动——按住标题栏拖，第一次拖动时把 box 改成 fixed 定位（原本是 flex 居中）
  _resetPos() {
    const box = document.querySelector('#modal-overlay .modal-box');
    if (box) { box.style.position = ''; box.style.left = ''; box.style.top = ''; box.style.margin = ''; }
  },
  _bindDrag() {
    const box = document.querySelector('#modal-overlay .modal-box');
    if (!box) return;
    const header = box.querySelector('.modal-header');
    if (!header || header._dragBound) return;
    header._dragBound = true;
    header.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('button')) return; // 关闭按钮不触发拖动
      const r = box.getBoundingClientRect();
      box.style.position = 'fixed';
      box.style.margin = '0';
      box.style.left = r.left + 'px';
      box.style.top = r.top + 'px';
      const startX = e.clientX, startY = e.clientY, ox = r.left, oy = r.top;
      document.body.classList.add('modal-dragging');
      const onMove = (ev) => {
        const w = box.offsetWidth, h = box.offsetHeight;
        let nx = ox + (ev.clientX - startX), ny = oy + (ev.clientY - startY);
        nx = Math.max(4 - w + 60, Math.min(nx, window.innerWidth - 60));
        ny = Math.max(4, Math.min(ny, window.innerHeight - 44));
        box.style.left = nx + 'px';
        box.style.top = ny + 'px';
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.body.classList.remove('modal-dragging');
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      e.preventDefault();
    });
  },
  close() {
    $('#modal-overlay').style.display = 'none';
    // v344：弹窗关闭时清掉框选高亮与求和浮层
    if (typeof FcRangeSum !== 'undefined') { FcRangeSum.clearSelection(); FcRangeSum.hideBar(); }
  }
};

// ===== 批量 SKU 搜索（三端通用，弹窗粘贴多个 SKU，"或"关系精确匹配渠道 SKU）=====
function parseSkuList(text) {
  return [...new Set(
    (text || '').split(/[\n,，;；\t\s]+/).map(s => normalizeText(s)).filter(Boolean)
  )];
}

function openSkuBatchModal(uiName) {
  const ui = window[uiName];
  if (!ui) return;
  const existing = (ui.skuBatchSet && ui.skuBatchSet.size) ? [...ui.skuBatchSet].join('\n') : '';
  const body = `
    <p style="margin:0 0 10px;color:var(--text-muted);font-size:13px">每行一个 SKU，或用逗号 / 空格分隔，可一次性粘贴多个 SKU 进行批量筛选（"或"关系，精确匹配渠道 SKU）。</p>
    <textarea id="sku-batch-input" style="width:100%;min-height:220px;font-size:14px;line-height:1.7;padding:10px;border-radius:8px;border:1px solid var(--border);font-family:inherit" placeholder="可粘贴 Excel 列，例如：&#10;SKUA001&#10;SKUA002&#10;SKUA003">${escapeHtml(existing)}</textarea>
    <div id="sku-batch-count" style="margin-top:8px;font-size:12px;color:var(--text-muted)"></div>
    <div style="margin-top:12px;display:flex;gap:10px;justify-content:flex-end">
      <button class="btn-sm" onclick="Modal.close()">取消</button>
      <button class="btn-sm" onclick="clearSkuBatch('${uiName}')">清除批量</button>
      <button class="btn-primary btn-sm" onclick="applySkuBatch('${uiName}')">确定筛选</button>
    </div>`;
  Modal.show('批量搜索 SKU', body);
  const ta = document.getElementById('sku-batch-input');
  if (ta) {
    ta.addEventListener('input', () => {
      const n = parseSkuList(ta.value).length;
      const c = document.getElementById('sku-batch-count');
      if (c) c.textContent = n > 0 ? ('已识别 ' + n + ' 个 SKU') : '';
    });
    ta.focus();
  }
}

function applySkuBatch(uiName) {
  const ta = document.getElementById('sku-batch-input');
  if (!ta) return;
  const list = parseSkuList(ta.value);
  const ui = window[uiName];
  if (ui) ui.skuBatchSet = new Set(list);
  const inputIds = { PlanUI: ['plan-search-sku'], OperationUI: ['op-search-sku'], PurchaseUI: ['purchase-search-sku', 'purchase-replenish-search-sku'], ForecastUI: ['forecast-search-sku'] }[uiName] || [];
  inputIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.value = ''; el.placeholder = '已选 ' + list.length + ' 个SKU（批量）'; }
  });
  Modal.close();
  if (uiName === 'PlanUI') ui.renderOverview();
  else if (uiName === 'OperationUI') ui.renderTable();
  else if (uiName === 'PurchaseUI') { ui.renderSupplier(); ui.renderReplenish(); }
  else if (uiName === 'ForecastUI') { ui.skuSearch = ''; ui.currentPage = 0; ui.renderTable(); }
  showToast('已按 ' + list.length + ' 个 SKU 批量筛选', 'success');
}

function clearSkuBatch(uiName) {
  const ui = window[uiName];
  if (ui) ui.skuBatchSet = new Set();
  const inputIds = { PlanUI: ['plan-search-sku'], OperationUI: ['op-search-sku'], PurchaseUI: ['purchase-search-sku', 'purchase-replenish-search-sku'], ForecastUI: ['forecast-search-sku'] }[uiName] || [];
  inputIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.value = ''; el.placeholder = '🔍 搜索SKU'; }
  });
  Modal.close();
  if (uiName === 'PlanUI') ui.renderOverview();
  else if (uiName === 'OperationUI') ui.renderTable();
  else if (uiName === 'PurchaseUI') { ui.renderSupplier(); ui.renderReplenish(); }
  else if (uiName === 'ForecastUI') { ui.skuSearch = ''; ui.currentPage = 0; ui.renderTable(); }
  showToast('已清除 SKU 批量筛选', 'success');
}

window.openSkuBatchModal = openSkuBatchModal;
window.applySkuBatch = applySkuBatch;
window.clearSkuBatch = clearSkuBatch;

// ===== 使用说明（管理员可编辑，实时同步云端，所有用户共用同一份）=====
const USAGE_GUIDE_KEY = 'skuv2_usage_guide';
const USAGE_GUIDE_DEFAULT = [
  '1. 鼠标移动到表头即可点击筛选',
  '2. 现货库存来自管理员上传的「NS订单和供应商库存差异」表，按 SKU 汇总呆滞件；点击数字可查看供应商编码明细',
  '3. 国内订单指采购下在供应商的订单，物流未处理部分包括在内',
].join('\n');

function getUsageGuide() {
  try {
    const v = localStorage.getItem(USAGE_GUIDE_KEY);
    if (v) return v;
  } catch (e) {}
  return USAGE_GUIDE_DEFAULT;
}

function formatUsageGuide(text) {
  const items = String(text || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (items.length === 0) return '<p style="color:var(--text-muted)">（暂无说明）</p>';
  return '<div class="usage-guide-list">' + items.map(s => `<p style="margin:6px 0;line-height:1.7">${escapeHtml(s)}</p>`).join('') + '</div>';
}

function showUsageGuide() {
  Modal.show('使用说明', formatUsageGuide(getUsageGuide()));
}

// 管理员：编辑使用说明并保存到云端
function editUsageGuide() {
  const current = getUsageGuide();
  const bodyHtml = `
    <p style="color:var(--text-muted);font-size:13px;margin-bottom:8px">每行一条，保存后所有用户打开「使用说明」都会看到最新内容（实时同步云端）。</p>
    <textarea id="usage-guide-editor" style="width:100%;min-height:160px;font-size:14px;line-height:1.7;padding:10px;border-radius:8px;border:1px solid var(--border);font-family:inherit">${escapeHtml(current)}</textarea>
    <div style="margin-top:12px;display:flex;gap:10px;justify-content:flex-end">
      <button class="btn-sm" onclick="Modal.close()">取消</button>
      <button class="btn-primary btn-sm" onclick="saveUsageGuide()">保存并同步云端</button>
    </div>`;
  Modal.show('编辑使用说明', bodyHtml);
}

function saveUsageGuide() {
  const ta = document.getElementById('usage-guide-editor');
  const text = ta ? ta.value : '';
  try { localStorage.setItem(USAGE_GUIDE_KEY, text); } catch (e) {}
  if (typeof Sync !== 'undefined' && Sync.enabled && Sync.client) {
    Sync.push('usage_guide', text).then(ok => {
      showToast(ok ? '✓ 使用说明已保存并同步云端' : '已保存到本机，但云端同步失败', ok ? 'success' : 'warn');
    });
  } else {
    showToast('已保存到本机（未配置云端，不会同步到其他设备）', 'warn');
  }
  // 若说明弹框正打开，立即刷新内容
  Modal.show('使用说明', formatUsageGuide(text));
}

// 启动后尝试从云端拉取最新说明覆盖本地（失败则保留本地）
function loadUsageGuideFromCloud() {
  if (typeof Sync === 'undefined' || !Sync.enabled || !Sync.client) return;
  Sync._pullType('usage_guide').then(payload => {
    if (payload == null) return;
    try { localStorage.setItem(USAGE_GUIDE_KEY, payload); } catch (e) {}
  }).catch(() => {});
}

// 使用说明函数需挂到 window，才能被 index.html 的内联 onclick 调用
window.getUsageGuide = getUsageGuide;
window.formatUsageGuide = formatUsageGuide;
window.showUsageGuide = showUsageGuide;
window.editUsageGuide = editUsageGuide;
window.saveUsageGuide = saveUsageGuide;
window.loadUsageGuideFromCloud = loadUsageGuideFromCloud;

// ===== v389：新手操作演示（每台电脑首次登录自动播放一次；右上角 📖 可随时重看）=====
// 触发标记与版本号无关：走过/跳过之后，版本更新不会再自动弹；要重做引导时手动把 key 换掉即可
const TOUR_SEEN_KEY = 'skuv2_tour_seen_v1';
// v391：演示里直接打开 SKU 详情 / 预测工具弹窗，逐步指给用户看弹窗每个区块是什么
function tourSampleRow() {
  let all = [];
  try { all = buildForecastRows() || []; } catch (e) { all = []; }
  if (!all.length) { try { all = (window.ForecastUI && ForecastUI.filteredData) || []; } catch (e) { all = []; } }
  if (!all.length) return null;
  const base = r => parseFloat(r.weightedSales) > 0 && parseFloat(r.monthlySales) > 0;
  // v394：优先挑有「渠道1 其他平台预估」的行，演示时这张小表才出得来
  let withOth = null;
  try { withOth = all.find(r => base(r) && fcCh1OtherPlatforms(r, all).length); } catch (e) {}
  return withOth || all.find(base) || all[0];
}
function tourOpenSkuDemo() {
  const r = tourSampleRow();
  if (!r) return;
  const body = document.querySelector('#modal-body');
  const overlay = document.querySelector('#modal-overlay');
  const showing = overlay && overlay.style.display !== 'none' && body && body.querySelector('.fc-kpi-row');
  if (showing) return;
  try { ForecastUI.showSkuDetails(r._key || forecastKey(r)); } catch (e) {}
}
function tourOpenPredictDemo() {
  const r = tourSampleRow();
  if (!r) return;
  try { ForecastUI.openPredictTool(r._key || forecastKey(r)); } catch (e) {}
}
function tourSkuTab(n) {
  try { if (document.querySelector('#modal-body .fc-dt-tabs')) ForecastUI.skuDetailTab(n); } catch (e) {}
}
function tourCloseModal() { try { Modal.close(); } catch (e) {} }

const TOUR_SKU_MODAL_STEPS = [
  { lazy: true, sel: '#modal-body .fc-kpi-row', enter: () => { tourOpenSkuDemo(); tourSkuTab(0); }, title: '📌 关键指标', text: '断货日期（鼠标悬停显示可售天数）、公司级别销量（鼠标悬停显示加权月销 / 正常库存月销）、等级、30D。' },
  { lazy: true, sel: '#modal-body .fc-kv-groups', enter: () => { tourOpenSkuDemo(); tourSkuTab(0); }, title: '🏷️ 产品 / 属性 / 负责人', text: '品类、大类、淡旺季、新品标记、销售状态；是否 FBA / 组合 / PO、国家、是否偏仓；采购负责人、计划负责人、物流负责人和供应商信息。' },
  { lazy: true, sel: '#modal-body .fc-trend-wrap', enter: () => { tourOpenSkuDemo(); tourSkuTab(0); }, title: '📈 销量趋势与历史销量', text: '蓝色折线是历史销量，橙色虚线是在线实时预估；鼠标移到图上会显示十字定位和该月数值。图右下角是 2701–2707 的在线预估合计，左下角是历史月均。' },
  { lazy: true, sel: '#modal-body .fc-hist-grid', enter: () => { tourOpenSkuDemo(); tourSkuTab(0); }, title: '🗂️ 历史销量明细（24 个月）', text: '上排 2025-1~12，下排 2026-1~12，每个月一个格子。按住鼠标可以拖选任意几格，右下角自动显示 求和 / 计数 / 平均值。' },
  { lazy: true, optional: true, sel: '#modal-body .fc-oth-tbl', enter: () => { tourOpenSkuDemo(); tourSkuTab(0); }, title: '🧩 渠道1 · 其他平台在线预估', text: '同一个 SKU 在渠道1 其他平台的运营在线预估（平台 / 运营 / 2701–2707）。行内数字也能框选求和（右下角显示）；这些平台都没填预估时这张表不显示。' },
  { lazy: true, sel: '#fc-dt-pane-1', enter: () => { tourOpenSkuDemo(); tourSkuTab(1); }, leave: () => { tourCloseModal(); }, title: '🚚 第二页：发货与交付', text: '上方点「🚚 发货与交付」切到第二页：看 12 月 / 1 月的发货目标、交付进度、已发货、待装柜 / 装柜中 / 待发货，发货落后交付进度时会把进度标黄或标红。' },
];
const TOUR_PREDICT_STEPS = [
  { lazy: true, sel: '#modal-body .fc-predict-grid', enter: () => { tourOpenPredictDemo(); }, title: '🔮 预测工具（怎么用）', text: '点每行操作列的「🔮 预测」打开这个窗口：按大类系数从 2612 历史销量开始逐月递推 2701–2712 的预估值。格子下面一行是当月系数，可以直接改任意月份，后面的月份会自动按系数重算。' },
  { lazy: true, sel: '#modal-body .fc-predict-actions .btn-primary', enter: () => { tourOpenPredictDemo(); }, title: '✅ 填入在线表', text: '确认后点「✓ 填入在线表 2701–2712」写回本行并自动同步云端（只改你自己负责的 SKU）。旁边的「恢复默认」可把本行恢复成管理员上传值。' },
  { lazy: true, sel: '#modal-body .fc-predict-actions .fc-predict-undo', enter: () => { tourOpenPredictDemo(); }, leave: () => { tourCloseModal(); }, title: '↩ 撤回在线表修改', text: '填入或恢复默认之后，如果后悔了，点「↩ 撤回在线表修改」把本行 2701–2712 恢复成修改前的值（其他列不动）；没改过时按钮是灰色的。上方黄条会提示上次修改的时间。' },
];

const TOUR_STEPS = {
  forecast: [
    { title: '👋 欢迎使用预测工作台', text: '花 1 分钟带你认识主要功能。<br><b>点击屏幕任意位置</b>进入下一步，卡片右上角「跳过全部」可退出；之后点右上角 <b>📖</b> 可以重看。' },
    { sel: '#forecast-search-sku', title: '🔍 搜索 SKU', text: '输入渠道 SKU 关键词即时筛选；旁边的「📋 批量搜索」可以一次粘贴多个 SKU 一起查。' },
    { sel: '#fc-tag-profit', title: '🏷️ 一键筛异常', text: '🔴 负利润 / 🟠 高售后 / 🟣 滞销 三个快捷筛选：点亮只看对应异常行，再点一次取消。行首的彩色小字就是这些标签。' },
    { sel: '#fc-clear-ship-total', title: '🧹 清除筛选 / 清空发货总量', text: '「清除筛选」一键复位所有筛选条件；「清空发货总量」会批量把每一行的发货总量清空并同步云端（重传预测主表可还原）。' },
    { el: () => document.querySelector('#forecast-mode-all'), title: '🧭 列视图：精简 / 全部列', text: '「精简」只留常用列，表格更好看；「全部列」显示全部数据列。切换只影响你的显示，不影响导出。' },
    { sel: '#fc-col-picker-btn', title: '🧩 列设置', text: '自选显示 / 隐藏任意一列，勾选结果按你的账号记在云端，换电脑登录也跟着走。' },
    { el: () => document.querySelector('#screen-forecast .topbar .btn-primary, #plan-forecast-host .topbar .btn-primary') || Array.from(document.querySelectorAll('.topbar .btn-primary')).find(b => /导出全表/.test(b.textContent)), title: '⬇️ 导出全表', text: '按 xlsm 模板导出 Excel（保留宏和公式）；组长还可以选「仅自己 / 全部行 / 仅修改过的行」。' },
    { el: () => { const b = document.querySelector('.forecast-table thead th .col-filter-btn'); return b ? b.closest('th') : null; }, title: '🔎 表头筛选', text: '鼠标移到表头会出现 ▼：平台/渠道等可多选，数字列可按 大于 / 小于 / 等于 / 介于 筛选，日期列可按区间筛选。' },
    { el: () => document.querySelector('.forecast-table thead th.frozen'), title: '📌 冻结列与框选求和', text: '左右滑动时「操作 / 渠道SKU / 运营负责人」固定在左侧；表格里按住拖选一片数字格，右下角会自动显示求和结果。' },
    { el: () => document.querySelector('.forecast-table tbody td .stock-link') || document.querySelector('.forecast-table tbody td'), title: '📈 点击 SKU 看详情', text: '点蓝字 SKU 打开详情弹窗。下面直接打开一个真实弹窗，带你逐块看里面都有什么。' },
    ...TOUR_SKU_MODAL_STEPS,
    ...TOUR_PREDICT_STEPS,
    { el: () => document.querySelector('.forecast-table tbody .editable'), title: '✏️ 在线编辑', text: '点带浅黄底的月份格可以直接改数，回车/失焦即保存到云端，同一 SKU 别人打开就能看到（修改后的格子会变蓝）。' },
    { title: '🎉 就到这里', text: '常用功能都认识啦！<br>想再看一遍：点右上角 <b>📖</b>；有问题随时找思音～<br><span style="color:#94a3b8">点右下角「完成」结束演示</span>' },
  ],
  plan: [
    { title: '👋 欢迎使用计划工作台', text: '花 1 分钟认识主要功能。<br><b>点击屏幕任意位置</b>进入下一步，卡片右上角「跳过全部」可退出；右上角 <b>📖</b> 可重看。' },
    { el: () => document.querySelector('#plan-alerts'), title: '🚨 预警条', text: '紧急缺货 / 缺货预警 / 水位偏低 / 超发货上限 / 零散不发 / 数据异动…点任意一项，下方预测表会直接筛出对应的行。' },
    { el: () => document.querySelector('#forecast-mode-all'), title: '🧭 列视图：精简 / 全部列', text: '预测表和预测工作台是同一张表：精简视图更清爽，「全部列」显示全部数据列（含优先级 / 建议发货量 / 发货建议三列发货规则）。' },
    { el: () => { const b = document.querySelector('.forecast-table thead th .col-filter-btn'); return b ? b.closest('th') : null; }, title: '🔎 表头筛选', text: '鼠标移到表头出现 ▼：多选、数字区间、日期区间都能筛；「清除筛选」一键复位。' },
    { el: () => document.querySelector('.forecast-table tbody td .stock-link') || document.querySelector('.forecast-table tbody td'), title: '📈 点击 SKU 看详情', text: '点 SKU 打开详情弹窗。下面直接打开一个真实弹窗，带你逐块看里面都有什么。' },
    ...TOUR_SKU_MODAL_STEPS,
    { title: '🎉 就到这里', text: '计划看板常用功能都认识啦！<br>想再看一遍：点右上角 <b>📖</b>。' },
  ],
  operation: [
    { title: '👋 欢迎使用运营工作台', text: '花 30 秒认识主要功能。<br><b>点击屏幕任意位置</b>进入下一步，卡片右上角「跳过全部」可退出；右上角 <b>📖</b> 可重看。' },
    { sel: '#op-search-sku', title: '🔍 搜索 SKU', text: '输入 SKU 关键词即时筛选，旁边的 × 清空。' },
    { el: () => document.querySelector('#screen-operation .table-toolbar > button'), title: '📋 批量搜索', text: '一次粘贴多个 SKU，快速定位要看的那几行。' },
    { sel: '#screen-operation .btn-export', title: '⬇️ 导出表', text: '把当前筛选后的结果导出成 Excel。' },
    { el: () => document.querySelector('#operation-table'), title: '📊 表格与表头筛选', text: '鼠标移到表头出现 ▼ 可以筛选；左右滑动看更多列。' },
    { title: '🎉 就到这里', text: '运营工作台就这些操作啦，想再看一遍点右上角 <b>📖</b>。' },
  ],
  admin: [
    { title: '👋 欢迎使用管理员控制台', text: '这里上传各张数据表并管理权限。<br><b>点击屏幕任意位置</b>进入下一步，卡片右上角「跳过全部」可退出。' },
    { el: () => document.querySelector('#screen-admin .tabs'), title: '🧭 四个页签', text: '📊 数据上传 / 👥 人员管理 / 📜 历史记录 / ☁️ 数据同步——日常上传数据在第一页，名单与权限在第二页。' },
    { el: () => document.querySelector('.upload-grid'), title: '⬆️ 数据上传区', text: '每个卡片对应一张云端表，上传成功后自动同步，运营 / 计划 / 采购端几分钟内就能拉到新数据。' },
    { el: () => Array.from(document.querySelectorAll('#screen-admin .topbar button')).find(b => /编辑使用说明/.test(b.textContent)), title: '📖 编辑使用说明', text: '在这里维护文字版说明；各角色右上角的 📖 按钮会重新播放操作演示。' },
    { title: '🎉 就到这里', text: '管理员常用操作就这些，随时可以再点 📖 重看。' },
  ],
};
const Tour = {
  active: false, idx: 0, role: '', steps: [], _timer: null, _keyHandler: null, _reflow: null, _watch: null, _lastSig: null,
  _skippedAll: false,
  _seen() { if (this._skippedAll) return true; try { return localStorage.getItem(TOUR_SEEN_KEY) === '1'; } catch (e) { return true; } },
  _markSeen() { this._skippedAll = true; try { localStorage.setItem(TOUR_SEEN_KEY, '1'); } catch (e) {} },
  // v390：跳过 = 跳过所有演示（所有角色、之后登录也不再自动弹）
  skipAll() { this._markSeen(); this.finish(); },
  // 首次登录自动播放：等数据/表格渲染出来再开始（最多等约 8 秒），走过一次后不再触发
  autoStart(role) {
    if (this._seen()) return;
    const r = role || currentRole || '';
    const needTable = (r === 'forecast' || r === 'plan');
    let tries = 0;
    const tryStart = () => {
      if (this._seen() || this.active) return;
      if (currentRole !== r) return; // 已经切走就不再弹
      if (needTable && tries++ < 20 && !document.querySelector('.forecast-table thead th')) { this._timer = setTimeout(tryStart, 400); return; }
      this.start(r);
    };
    this._timer = setTimeout(tryStart, 900);
  },
  // 右上角 📖：重新播放当前角色的演示
  replay() {
    const r = currentRole || '';
    if (!TOUR_STEPS[r]) { showUsageGuide(); return; }
    this.start(r);
  },
  _visible(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    const st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  },
  _build(role) {
    const raw = TOUR_STEPS[role] || [];
    const out = [];
    raw.forEach(s => {
      // v391：lazy 步骤的目标在进入该步（可能刚打开弹窗）时才解析
      if (s.lazy) { out.push(Object.assign({}, s)); return; }
      if (!s.sel && !s.el) { out.push(s); return; }
      let el = null;
      try { el = typeof s.el === 'function' ? s.el() : document.querySelector(s.sel); } catch (e) { el = null; }
      if (this._visible(el)) out.push(Object.assign({}, s, { _target: el }));
    });
    return out;
  },
  start(role) {
    if (this.active) return;
    const steps = this._build(role);
    if (!steps.length) return;
    this.role = role; this.steps = steps; this.idx = 0; this._lastIdx = null; this.active = true;
    this._mount();
    this._render();
    this._keyHandler = (e) => {
      if (!this.active) return;
      if (e.key === 'Escape') { e.preventDefault(); this.finish(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); this.prev(); }
    };
    document.addEventListener('keydown', this._keyHandler, true);
    this._reflow = () => { if (this.active) this._place(); };
    window.addEventListener('resize', this._reflow);
    window.addEventListener('scroll', this._reflow, true);
    // v395：弹窗内容/滚动是异步稳定的，目标位置变了就重新摆一次卡片，避免挡住被讲解的区域
    this._watch = setInterval(() => { if (this.active && this._placeSig() !== this._lastSig) this._place(); }, 120);
  },
  _mount() {
    if (document.getElementById('tour-root')) return;
    const root = document.createElement('div');
    root.id = 'tour-root';
    root.innerHTML =
      '<div class="tour-mask"></div>' +
      '<div class="tour-spot" style="display:none"></div>' +
      '<div class="tour-tip" style="display:none">' +
        '<div class="tour-tip-top"><span class="tour-progress"></span><button type="button" class="tour-skip" title="跳过全部演示，之后不再自动播放（右上角 📖 可随时重看）">跳过全部</button></div>' +
        '<div class="tour-title"></div>' +
        '<div class="tour-text"></div>' +
        '<div class="tour-tip-foot"><span class="tour-hint">点击任意位置继续 →</span><span class="tour-arrows"><button type="button" class="btn-sm tour-prev">上一步</button><button type="button" class="btn-primary btn-sm tour-next">下一步</button></span></div>' +
      '</div>';
    document.body.appendChild(root);
    root.querySelector('.tour-mask').addEventListener('click', () => this.next());
    root.querySelector('.tour-skip').addEventListener('click', (e) => { e.stopPropagation(); this.skipAll(); });
    root.querySelector('.tour-next').addEventListener('click', (e) => { e.stopPropagation(); this.next(); });
    root.querySelector('.tour-prev').addEventListener('click', (e) => { e.stopPropagation(); this.prev(); });
    root.querySelector('.tour-tip').addEventListener('click', (e) => { e.stopPropagation(); if (!e.target.closest('button')) this.next(); });
  },
  _render() {
    const root = document.getElementById('tour-root');
    if (!root) return;
    const prevStep = this._lastIdx != null ? this.steps[this._lastIdx] : null;
    if (prevStep && this._lastIdx !== this.idx && typeof prevStep.leave === 'function') { try { prevStep.leave(); } catch (e) {} }
    this._lastIdx = this.idx;
    const s = this.steps[this.idx] || {};
    if (typeof s.enter === 'function') { try { s.enter(); } catch (e) {} }
    if (s.lazy || s.el || s.sel) {
      let el = null;
      try { el = typeof s.el === 'function' ? s.el() : (s.sel ? document.querySelector(s.sel) : s._target); } catch (e) { el = null; }
      if (el) s._target = el;
    }
    root.querySelector('.tour-progress').textContent = (this.idx + 1) + ' / ' + this.steps.length;
    root.querySelector('.tour-title').textContent = s.title || '';
    root.querySelector('.tour-text').innerHTML = s.text || '';
    root.querySelector('.tour-prev').style.display = this.idx > 0 ? '' : 'none';
    root.querySelector('.tour-next').textContent = this.idx === this.steps.length - 1 ? '完成' : '下一步';
    if (s._target && s._target.isConnected) {
      // v395：弹窗里的目标居中滚动，给卡片留出上下空间，避免只能压在内容上
      const inModal = !!(s._target.closest && s._target.closest('#modal-body, .modal-body'));
      try { s._target.scrollIntoView({ block: inModal ? 'center' : 'nearest', inline: 'nearest' }); } catch (e) {}
    }
    root.querySelector('.tour-tip').style.display = 'block';
    this._place();
  },
  _placeSig() {
    const s = this.steps[this.idx] || {};
    let t = null;
    try { if (s._target && s._target.isConnected && this._visible(s._target)) t = s._target.getBoundingClientRect(); } catch (e) {}
    return this.idx + '|' + window.innerWidth + 'x' + window.innerHeight + '|' + (t ? [t.left, t.top, t.width, t.height].map(Math.round).join(',') : 'none');
  },
  _place() {
    const root = document.getElementById('tour-root');
    if (!root || !this.active) return;
    const s = this.steps[this.idx] || {};
    const spot = root.querySelector('.tour-spot');
    const tip = root.querySelector('.tour-tip');
    const vw = window.innerWidth, vh = window.innerHeight;
    let hasTarget = false, sr = null;
    if (s._target && s._target.isConnected && this._visible(s._target)) {
      const tr = s._target.getBoundingClientRect();
      if (tr.bottom > 0 && tr.top < vh && tr.right > 0 && tr.left < vw) {
        const pad = 6;
        // v395：spot 有 .18s 过渡动画，卡片定位必须直接用目标 rect，不能读动画中的 spot
        const sl = Math.max(2, tr.left - pad), stp = Math.max(2, tr.top - pad);
        const sw = Math.max(10, tr.width + pad * 2), sh = Math.max(10, tr.height + pad * 2);
        spot.style.display = 'block';
        spot.style.left = sl + 'px';
        spot.style.top = stp + 'px';
        spot.style.width = sw + 'px';
        spot.style.height = sh + 'px';
        sr = { left: sl, top: stp, width: sw, height: sh, right: sl + sw, bottom: stp + sh };
        hasTarget = true;
      }
    }
    if (!hasTarget) spot.style.display = 'none';
    root.classList.toggle('tour-dim', !hasTarget);
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    if (!hasTarget) {
      tip.style.left = Math.max(12, (vw - tw) / 2) + 'px';
      tip.style.top = Math.max(12, (vh - th) / 2) + 'px';
      this._lastSig = this._placeSig();
      return;
    }
    const r = sr;
    const gap = 12, mg = 12;
    const spaceBelow = vh - r.bottom - gap - mg;
    const spaceAbove = r.top - gap - mg;
    const spaceRight = vw - r.right - gap - mg;
    const spaceLeft = r.left - gap - mg;
    const midX = r.left + r.width / 2 - tw / 2, midY = r.top + r.height / 2 - th / 2;
    let left, top;
    if (spaceBelow >= th) { top = r.bottom + gap; left = midX; }
    else if (spaceAbove >= th) { top = r.top - gap - th; left = midX; }
    else if (spaceRight >= tw) { left = r.right + gap; top = midY; }
    else if (spaceLeft >= tw) { left = r.left - gap - tw; top = midY; }
    else {
      // 四周都放不下（目标区域很大）：贴到剩余空间最大的一侧，尽量不压住目标
      const best = [
        { s: spaceBelow, l: midX, t: r.bottom + gap },
        { s: spaceAbove, l: midX, t: r.top - gap - th },
        { s: spaceRight, l: r.right + gap, t: midY },
        { s: spaceLeft, l: r.left - gap - tw, t: midY },
      ].sort((a, b) => b.s - a.s)[0];
      left = best.l; top = best.t;
    }
    tip.style.left = Math.max(mg, Math.min(vw - tw - mg, left)) + 'px';
    tip.style.top = Math.max(mg, Math.min(vh - th - mg, top)) + 'px';
    this._lastSig = this._placeSig();
  },
  next() { if (!this.active) return; if (this.idx >= this.steps.length - 1) { this.finish(); return; } this.idx++; this._render(); this._skipOptional(); },
  // v394：optional 步骤（如「其他平台预估」小表）没有对应元素时自动跳到下一步
  _skipOptional() {
    let guard = 0;
    while (this.active && guard++ < 30) {
      const s = this.steps[this.idx] || {};
      if (!s.optional) break;
      if (s._target && s._target.isConnected && this._visible(s._target)) break;
      if (this.idx >= this.steps.length - 1) { this.finish(); return; }
      this.idx++; this._render();
    }
  },
  prev() { if (!this.active || this.idx <= 0) return; this.idx--; this._render(); },
  finish() {
    if (!this.active) return;
    const cur = this.steps[this.idx];
    if (cur && typeof cur.leave === 'function') { try { cur.leave(); } catch (e) {} }
    this._lastIdx = null;
    this.active = false;
    this._markSeen();
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (this._watch) { clearInterval(this._watch); this._watch = null; }
    document.removeEventListener('keydown', this._keyHandler, true);
    if (this._reflow) { window.removeEventListener('resize', this._reflow); window.removeEventListener('scroll', this._reflow, true); }
    const root = document.getElementById('tour-root');
    if (root && root.parentNode) root.parentNode.removeChild(root);
  },
};
window.Tour = Tour;

// ===== 采购页滚动条公告（管理员可编辑，实时同步云端，所有采购员共用同一份）=====
const ANNOUNCEMENT_KEY = 'skuv2_announcement';
const ANNOUNCEMENT_DEFAULT = '请各位采购员注意！本次只看减震器、大灯、半轴、后视镜、转向器、控制臂、散热器、卡钳、尾灯';

function getAnnouncement() {
  try {
    const v = localStorage.getItem(ANNOUNCEMENT_KEY);
    if (v) return v;
  } catch (e) {}
  return ANNOUNCEMENT_DEFAULT;
}

// 把 ISO 时间格式化成「2026-08-19 16:45」
function formatUpdateTimeText(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 生成滚动条 DOM；text 为滚动文本，icon 为左侧图标
function buildMarqueeHtml(text, icon) {
  const safe = escapeHtml(text);
  // 初始 4 个副本，initMarquee 会按视口宽度自动克隆到足够多，确保无缝滚动
  const items = Array(4).fill(`<span class="marquee-item">${safe}</span>`).join('');
  return `<div class="marquee" onclick="toggleMarquee(this)" title="点击暂停 / 继续">
    <span class="marquee-icon">${icon}</span>
    <div class="marquee-viewport"><div class="marquee-track">${items}</div></div>
    <span class="marquee-hint">点击暂停</span>
  </div>`;
}

// 根据实际视口宽度补充副本，保证内容足够覆盖 2 倍视口，滚动无缝且不突然消失
function initMarquee(el) {
  if (!el) return;
  requestAnimationFrame(() => {
    const viewport = el.querySelector('.marquee-viewport');
    const track = el.querySelector('.marquee-track');
    if (!viewport || !track) return;
    let safety = 0;
    while (track.scrollWidth < viewport.clientWidth * 2 && safety < 8) {
      Array.from(track.children).forEach(c => track.appendChild(c.cloneNode(true)));
      safety++;
    }
    // 速度约 70px/s，最短 10s，避免太慢
    const duration = Math.max(track.scrollWidth / 70, 10);
    track.style.animationDuration = duration + 's';
  });
}

function renderPurchaseMarquee() {
  const el = document.getElementById('purchase-marquee');
  if (el) {
    el.innerHTML = buildMarqueeHtml(getAnnouncement(), '📢');
    initMarquee(el);
  }
}

// 点击滚动条：暂停 / 继续
function toggleMarquee(el) {
  if (!el) return;
  el.classList.toggle('paused');
}

// 管理员：编辑采购滚动条公告并保存到云端
function editAnnouncement() {
  const current = getAnnouncement();
  const bodyHtml = `
    <p style="color:var(--text-muted);font-size:13px;margin-bottom:8px">采购页顶部滚动条内容。保存后所有采购员打开页面都会看到最新内容（实时同步云端）。</p>
    <textarea id="announcement-editor" style="width:100%;min-height:120px;font-size:14px;line-height:1.7;padding:10px;border-radius:8px;border:1px solid var(--border);font-family:inherit">${escapeHtml(current)}</textarea>
    <div style="margin-top:12px;display:flex;gap:10px;justify-content:flex-end">
      <button class="btn-sm" onclick="Modal.close()">取消</button>
      <button class="btn-primary btn-sm" onclick="saveAnnouncement()">保存并同步云端</button>
    </div>`;
  Modal.show('编辑采购滚动条公告', bodyHtml);
}

function saveAnnouncement() {
  const ta = document.getElementById('announcement-editor');
  const text = ta ? ta.value : '';
  try { localStorage.setItem(ANNOUNCEMENT_KEY, text); } catch (e) {}
  if (typeof Sync !== 'undefined' && Sync.enabled && Sync.client) {
    Sync.push('announcement', text).then(ok => {
      showToast(ok ? '✓ 采购滚动条公告已保存并同步云端' : '已保存到本机，但云端同步失败', ok ? 'success' : 'warn');
    });
  } else {
    showToast('已保存到本机（未配置云端，不会同步到其他设备）', 'warn');
  }
  renderPurchaseMarquee();
  Modal.close();
}

// 启动后尝试从云端拉取最新公告覆盖本地（失败则保留本地）
function loadAnnouncementFromCloud() {
  if (typeof Sync === 'undefined' || !Sync.enabled || !Sync.client) return;
  Sync._pullType('announcement').then(payload => {
    if (payload == null) return;
    try { localStorage.setItem(ANNOUNCEMENT_KEY, payload); } catch (e) {}
    renderPurchaseMarquee();
  }).catch(() => {});
}

window.getAnnouncement = getAnnouncement;
window.editAnnouncement = editAnnouncement;
window.saveAnnouncement = saveAnnouncement;
window.loadAnnouncementFromCloud = loadAnnouncementFromCloud;
window.renderPurchaseMarquee = renderPurchaseMarquee;
window.renderOperationAnnouncement = renderOperationAnnouncement;
window.toggleMarquee = toggleMarquee;

// ===== 运营页滚动条公告（管理员可编辑，实时同步云端，所有运营共用同一份）=====
const OP_ANNOUNCEMENT_KEY = 'skuv2_op_announcement';
const OP_ANNOUNCEMENT_DEFAULT = '欢迎登录运营工作台。数据以最新上传的销量库存大表为准，如有异常请联系管理员。';

function getOperationAnnouncement() {
  try {
    const v = localStorage.getItem(OP_ANNOUNCEMENT_KEY);
    if (v) return v;
  } catch (e) {}
  return OP_ANNOUNCEMENT_DEFAULT;
}

function renderOperationAnnouncement() {
  const el = document.getElementById('operation-announcement-marquee');
  if (el) {
    el.innerHTML = buildMarqueeHtml(getOperationAnnouncement(), '📢');
    initMarquee(el);
  }
}

// 管理员：编辑运营滚动条公告并保存到云端
function editOperationAnnouncement() {
  const current = getOperationAnnouncement();
  const bodyHtml = `
    <p style="color:var(--text-muted);font-size:13px;margin-bottom:8px">运营页顶部滚动条内容。保存后所有运营打开页面都会看到最新内容（实时同步云端）。</p>
    <textarea id="op-announcement-editor" style="width:100%;min-height:120px;font-size:14px;line-height:1.7;padding:10px;border-radius:8px;border:1px solid var(--border);font-family:inherit">${escapeHtml(current)}</textarea>
    <div style="margin-top:12px;display:flex;gap:10px;justify-content:flex-end">
      <button class="btn-sm" onclick="Modal.close()">取消</button>
      <button class="btn-primary btn-sm" onclick="saveOperationAnnouncement()">保存并同步云端</button>
    </div>`;
  Modal.show('编辑运营滚动条公告', bodyHtml);
}

function saveOperationAnnouncement() {
  const ta = document.getElementById('op-announcement-editor');
  const text = ta ? ta.value : '';
  try { localStorage.setItem(OP_ANNOUNCEMENT_KEY, text); } catch (e) {}
  if (typeof Sync !== 'undefined' && Sync.enabled && Sync.client) {
    Sync.push('op_announcement', text).then(ok => {
      showToast(ok ? '✓ 运营滚动条公告已保存并同步云端' : '已保存到本机，但云端同步失败', ok ? 'success' : 'warn');
    });
  } else {
    showToast('已保存到本机（未配置云端，不会同步到其他设备）', 'warn');
  }
  renderOperationAnnouncement();
  Modal.close();
}

// 启动后尝试从云端拉取最新运营公告覆盖本地（失败则保留本地）
function loadOperationAnnouncementFromCloud() {
  if (typeof Sync === 'undefined' || !Sync.enabled || !Sync.client) return;
  Sync._pullType('op_announcement').then(payload => {
    if (payload == null) return;
    try { localStorage.setItem(OP_ANNOUNCEMENT_KEY, payload); } catch (e) {}
    renderOperationAnnouncement();
  }).catch(() => {});
}

window.getOperationAnnouncement = getOperationAnnouncement;
window.editOperationAnnouncement = editOperationAnnouncement;
window.saveOperationAnnouncement = saveOperationAnnouncement;
window.loadOperationAnnouncementFromCloud = loadOperationAnnouncementFromCloud;
window.renderOperationAnnouncement = renderOperationAnnouncement;

// ===== 分页 =====
const PAGE_SIZE = 20;

function renderPagination(containerId, total, currentPage, onPageChange) {
  const el = $('#' + containerId);
  if (!el) return;
  const totalPages = Math.ceil(total / PAGE_SIZE);
  if (totalPages <= 1) {
    el.innerHTML = `<div class="pagination"><span class="page-info">共 ${total} 条</span></div>`;
    return;
  }
  let html = '<div class="pagination">';
  html += `<button class="page-btn" ${currentPage <= 0 ? 'disabled' : ''} onclick="${onPageChange}(${currentPage - 1})">上一页</button>`;
  const start = Math.max(0, currentPage - 3);
  const end = Math.min(totalPages, start + 7);
  for (let i = start; i < end; i++) {
    html += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="${onPageChange}(${i})">${i + 1}</button>`;
  }
  html += `<button class="page-btn" ${currentPage >= totalPages - 1 ? 'disabled' : ''} onclick="${onPageChange}(${currentPage + 1})">下一页</button>`;
  html += `<span class="page-info">第 ${currentPage + 1}/${totalPages} 页 (共${total}条)</span>`;
  html += '</div>';
  el.innerHTML = html;
}

function getPageData(data, page) {
  const start = page * PAGE_SIZE;
  return data.slice(start, start + PAGE_SIZE);
}

// ===== Supabase 线上同步层（Sync） =====
// 配置来自管理员面板保存的 skuv2_supabase {url,key}
// 表: sku_sync(type text pk, payload jsonb, updated_at timestamptz)

// 可同步的表格清单（key 与 Store/云端 type 对应）
// localOnly=true 的表是本地大表，不上云、不自动拉取，需手动上传（当前无此类表）。
// 销量库存大表（sales）已改为云端同步+增量更新：管理员统一上传后按渠道/SKU/FBA/组合/PO/国家合并，运营/计划/采购自动拉取。
const SYNC_TYPES = [
  { key: 'sales', label: '销量库存大表（云端同步·增量更新）' },
  { key: 'ops_detail', label: '运营看板明细（云端同步·增量更新）' },
  { key: 'est_sales', label: '预估销量（云端同步·增量更新）' },
  { key: 'ns_stock', label: 'NS订单和供应商库存差异（云端同步）' },
  { key: 'forecast', label: '预测主表（云端同步·运营在线编辑自动保存）' },
  { key: 'platform6', label: '6平台表（属性/历史/财务/库存字段，云端同步·整表覆盖）' },
  { key: 'year_end_qty', label: '年底备货量（管理员上传·公式建议扣减项）', hidden: true },
  // v364：沃尔玛目标表——只放陈雨微的 1月发货目标，按渠道+渠道SKU+FBA+组合四键精确覆盖预测表 1月目标
  { key: 'walmart', label: '沃尔玛目标（管理员上传·陈雨微1月发货目标）', hidden: true },
  // v381：delivery 不再 defaultOff——预测/计划角色要拉整体交付明细给预测表「1月(T)」7 列供数
  { key: 'delivery', label: '发货明细（可云端同步）' },
  { key: 'supplier', label: '供应商追踪' },
  { key: 'cancel', label: '取消/退货' },
  { key: 'replenish', label: '补货' },
  { key: 'goods', label: '货品表' },
  { key: 'whitelist', label: '白名单' },
  { key: 'personnel', label: '人员名单' },
  { key: 'update_times', label: '更新时间' },
  { key: 'nags', label: '催更/排行榜' },
  { key: 'purchase_pwd', label: '采购密码（云端为准）' },
  { key: 'usage_guide', label: '使用说明' },
  { key: 'delivery_first', label: '发货明细第一版', hidden: true }, // 隐藏：首次上传的 delivery 快照
  { key: 'delivery_diff', label: '发货差异基线', hidden: true },   // 隐藏：最新版与第一版的差异地图
  { key: 'supplier_meta', label: '供应商上传批次(系统)', hidden: true }, // 隐藏：记录各采购员最近一次上传 supplier 的批次号
];

// v319：按当前角色裁剪云端拉取/缓存清单——不必要的大表（delivery/goods/supplier 等）不下载、不写 localStorage。
// 只影响「读/缓存」，不影响上传推送（shouldSync 仍与 SyncSel.load() 同口径，避免 v280 漏推事故）。
const ROLE_BASE_TYPES = ['personnel', 'update_times', 'whitelist'];
const ROLE_SYNC_TYPES = {
  '': ['personnel', 'nags'], // 角色选择页：只拉名单和排行榜
  // v321：预测拉取/缓存再精简——whitelist 预测端用不到，不拉
  // v381：预测表「1月(T)」7 列来自整体交付明细（delivery），预测角色补拉 delivery并去掉沃尔玛目标表
  forecast: ['personnel', 'update_times', 'forecast', 'platform6', 'year_end_qty', 'ops_detail', 'delivery'],
  operation: [...ROLE_BASE_TYPES, 'sales', 'ops_detail', 'est_sales', 'ns_stock', 'supplier', 'cancel'],
  // v380/v381：计划看板嵌入预测视图，需与预测窗口同表（forecast/platform6/year_end_qty/delivery）
  plan: [...ROLE_BASE_TYPES, 'sales', 'ops_detail', 'est_sales', 'ns_stock', 'supplier', 'cancel', 'replenish', 'forecast', 'platform6', 'year_end_qty', 'delivery'],
  purchase: [...ROLE_BASE_TYPES, 'sales', 'supplier', 'cancel', 'replenish', 'goods', 'usage_guide'],
  admin: SYNC_TYPES.filter(t => !t.localOnly).map(t => t.key),
};
function roleSyncTypes(role) {
  return ROLE_SYNC_TYPES[role || ''] || ROLE_SYNC_TYPES.admin;
}

// 用户选择要同步的表格（持久化在 localStorage: skuv2_sync_sel）
const SyncSel = {
  load() {
    const defaults = SYNC_TYPES.filter(t => !t.localOnly && !t.hidden && !t.defaultOff).map(t => t.key);
    const hidden = SYNC_TYPES.filter(t => t.hidden).map(t => t.key);
    try {
      const raw = localStorage.getItem('skuv2_sync_sel');
      if (raw) {
        const a = JSON.parse(raw);
        if (Array.isArray(a)) {
          // 保留用户已勾选的可同步项；当某个表从 localOnly 改为可同步（如 delivery）时，自动加入默认列表
          const userSel = a.filter(k => !SYNC_TYPES.find(t => t.key === k && t.localOnly));
          return [...new Set([...defaults, ...hidden, ...userSel])];
        }
      }
    } catch (e) {}
    return [...new Set([...defaults, ...hidden])]; // 默认全选（不含 localOnly，隐藏类型强制包含）
  },
  save(arr) { localStorage.setItem('skuv2_sync_sel', JSON.stringify(arr)); },
};

const Sync = {
  enabled: false,
  client: null,
  _syncing: false,
  _syncQueue: [],

  // 该表格是否被用户勾选为要同步（未勾选则不传云端，也不自动同步）
  // v280 修复：改为与 SyncSel.load() 一致的合并口径（defaults ∪ hidden ∪ userSel）。
  // 旧实现直接读原始 localStorage 清单，老版本时期保存的清单缺 sales（曾 localOnly）/ops_detail/est_sales 等新表，
  // 导致上传后推送被静默跳过——本地显示成功、云端却停在旧版本（2026-11-10 事故根因）。
  shouldSync(type) {
    const def = SYNC_TYPES.find(t => t.key === type);
    if (def && def.localOnly) return false; // 本地大表永不上云
    if (def && def.hidden) return true;      // 隐藏类型（差异基线）始终同步
    try {
      return SyncSel.load().includes(type);
    } catch (e) { return !def || (!def.localOnly && !def.defaultOff); }
  },

  init() {
    this.enabled = false;
    let conf = localStorage.getItem('skuv2_supabase');

    // 如果存在内置共享配置，且与本地保存的不一致，自动切换到最新内置配置。
    // 这能避免"换了新项目但浏览器 localStorage 还存旧项目"导致的 CORS/超时问题。
    const builtIn = (typeof window.APP_SUPABASE === 'object' && window.APP_SUPABASE) ? window.APP_SUPABASE : null;
    if (builtIn && builtIn.url && builtIn.key) {
      try {
        const local = conf ? JSON.parse(conf) : null;
        if (!local || local.url !== builtIn.url || local.key !== builtIn.key) {
          conf = JSON.stringify({ url: builtIn.url, key: builtIn.key });
          localStorage.setItem('skuv2_supabase', conf);
          debugLog('[Sync] 本地旧配置与内置配置不一致，已自动切换到新项目: ' + builtIn.url);
          if (typeof showToast === 'function') showToast('已自动切换到最新云端配置', 'info');
        }
      } catch (e) { /* ignore invalid local conf */ }
    }

    if (!conf) {
      // 没有本地配置时，回退到内置共享配置（让任意电脑打开链接即可连云端）
      if (builtIn && builtIn.url && builtIn.key && typeof supabase !== 'undefined') {
        if (!this.client || this._lastUrl !== builtIn.url || this._lastKey !== builtIn.key) {
          this._lastUrl = builtIn.url;
          this._lastKey = builtIn.key;
          this.client = supabase.createClient(builtIn.url, builtIn.key);
        }
        this.enabled = true;
        debugLog('[Sync] 已用内置共享配置启用');
      }
      return this.enabled;
    }
    try {
      const c = JSON.parse(conf);
      if (c.url && c.key && typeof supabase !== 'undefined') {
        // 避免重复创建 client 导致 Multiple GoTrueClient 警告
        if (!this.client || this._lastUrl !== c.url || this._lastKey !== c.key) {
          this._lastUrl = c.url;
          this._lastKey = c.key;
          this.client = supabase.createClient(c.url, c.key);
        }
        this.enabled = true;
        debugLog('[Sync] 已启用，url=' + c.url);
      } else if (!c.url || !c.key) {
        debugLog('[Sync] 配置不完整，未启用');
      } else {
        debugLog('[Sync] supabase SDK 未加载，未启用');
      }
    } catch (e) {
      debugLog('[Sync] init 失败: ' + e.message);
    }
    return this.enabled;
  },

  // 串行化所有 push/pushAll，防止上传文件自动同步和手动一键同步并发导致 chunks 主键冲突
  async _runLocked(fn) {
    if (this._syncing) {
      return new Promise(resolve => this._syncQueue.push({ fn, resolve }));
    }
    this._syncing = true;
    // 安全网：如果某个请求异常挂死（如 CORS 失败但未触发 finally），30 秒后强制释放锁
    const lockTimer = setTimeout(() => {
      console.warn('[Sync] 同步锁保护超时，强制释放');
      this._syncing = false;
      const next = this._syncQueue.shift();
      if (next) this._runLocked(next.fn).then(next.resolve);
    }, 30000);
    try {
      return await fn();
    } finally {
      clearTimeout(lockTimer);
      this._syncing = false;
      const next = this._syncQueue.shift();
      if (next) this._runLocked(next.fn).then(next.resolve);
    }
  },

  // 统一超时包装：Supabase 请求超过 N 毫秒未响应立即失败，避免浏览器长时间 pending
  _withTimeout(promise, ms, label) {
    return new Promise((resolve, reject) => {
      const sec = (ms / 1000).toFixed(0);
      const timer = setTimeout(() => {
        reject(new Error(label + ' 请求超时（' + sec + '秒无响应），请检查 Supabase URL/Key 或网络'));
      }, ms);
      promise.then(
        res => { clearTimeout(timer); resolve(res); },
        err => { clearTimeout(timer); reject(err); }
      );
    });
  },

  // v345：单浏览器请求并发闸——40 人同时在线时限制每个浏览器同时打向 Supabase 的请求数，
  // 防止「5 表 × 10 分片 = 50 并发/人」把免费实例连接池打满
  _gateMax: 6,
  _gateActive: 0,
  _gateQueue: [],
  async _gateAcquire() {
    if (this._gateActive < this._gateMax) { this._gateActive++; return; }
    await new Promise(resolve => this._gateQueue.push(resolve));
  },
  _gateRelease() {
    const next = this._gateQueue.shift();
    if (next) next(); // 名额直接交接给下一个等待者，_gateActive 不变
    else this._gateActive = Math.max(0, this._gateActive - 1);
  },
  async _gated(fn) {
    await this._gateAcquire();
    try { return await fn(); } finally { this._gateRelease(); }
  },

  // 带指数退避 + 随机抖动的 upsert 重试；多人同时撞限流时错开重试，避免齐刷雪崩
  async _upsertWithRetry(table, rows, onConflict, timeoutMs, label) {
    let lastErr = null;
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const { error } = await this._withTimeout(
          this.client.from(table).upsert(rows, { onConflict }),
          timeoutMs,
          label + (attempt > 0 ? '（重试' + attempt + '）' : '')
        );
        if (error) throw error;
        return;
      } catch (e) {
        lastErr = e;
        if (attempt < 2) await new Promise(r => setTimeout(r, (400 + Math.random() * 600) * (attempt + 1)));
      }
    }
    throw lastErr;
  },

  // 将大数组拆成多块，每块 JSON 字符串控制在 maxSize 以内
  _chunkArray(arr, maxSize) {
    const chunks = [];
    let current = [];
    let currentSize = 2; // "[]"
    for (const item of arr) {
      const itemSize = JSON.stringify(item).length;
      if (current.length > 0 && currentSize + itemSize + 1 > maxSize) {
        chunks.push(current);
        current = [item];
        currentSize = 2 + itemSize;
      } else {
        current.push(item);
        currentSize += itemSize + (current.length > 1 ? 1 : 0);
      }
    }
    if (current.length) chunks.push(current);
    return chunks;
  },

  // 供外部调用：加锁后的 push
  push(type, data) {
    return this._runLocked(() => this._pushInternal(type, data));
  },

  // 采购密码表：始终上传云端（不受用户“同步选择”勾选影响）。
  // 先合并云端现有密码表再整体覆盖，避免覆盖其他采购员的密码。
  pushPurchasePassword(name, pwd) {
    return this._runLocked(async () => {
      if (!this.enabled || !this.client) return false;
      let map = {};
      try {
        const remote = await this._pullType('purchase_pwd');
        if (remote && typeof remote === 'object') map = remote;
      } catch (e) { /* 云端无记录时从空对象开始 */ }
      map[normalizeText(name)] = String(pwd || '123').trim();
      await this._pushInternal('purchase_pwd', map);
      return true;
    });
  },

  // 催更记录：先与云端合并（同 key count 累加），再整体上传，避免多电脑互相覆盖导致排行榜次数丢失
  pushNags(localNags) {
    return this._runLocked(async () => {
      if (!this.enabled || !this.client) return false;
      const merged = { ...(localNags || {}) };
      // 辅助：把 src 的 count 合并到 dst，返回 dst 的引用
      const mergeOne = (dst, src) => {
        if (!dst || !src) return src || dst;
        const dstCount = dst.count || 1;
        const srcCount = src.count || 1;
        const srcTs = src.ts || 0;
        const dstTs = dst.ts || 0;
        if (srcTs === dstTs) {
          // 时间戳完全相同：视为同一条记录，count 取较大者，避免重复累加
          dst.count = Math.max(dstCount, srcCount);
          return dst;
        }
        // 时间戳新的元数据优先；count = 两端累加 - 1（同一次基础记录只算一次）
        if (srcTs > dstTs) {
          dst.by = src.by;
          dst.at = src.at;
          dst.ts = src.ts;
          dst.date = src.date;
          dst.channelSku = src.channelSku;
          dst.buyer = src.buyer;
          dst.role = src.role;
        }
        dst.count = dstCount + srcCount - 1;
        return dst;
      };
      try {
        const remote = await this._pullType('nags');
        if (remote && typeof remote === 'object') {
          for (const k in remote) {
            const r = remote[k];
            if (!r || typeof r !== 'object') continue;
            const localRec = merged[k];
            if (!localRec) {
              merged[k] = r;
            } else {
              merged[k] = mergeOne(localRec, r);
            }
          }
        }
      } catch (e) { /* 云端无记录时直接用本地 */ }
      // 再次读取当前本地：push 期间用户可能又点了催更（addNag 直接写本地，不走锁），
      // 把新增/累加的 count 也合并进来。
      try {
        const currentLocal = Store.getNags() || {};
        for (const k in currentLocal) {
          const cur = currentLocal[k];
          if (!cur || typeof cur !== 'object') continue;
          const m = merged[k];
          if (!m) {
            merged[k] = cur;
          } else {
            merged[k] = mergeOne(m, cur);
          }
        }
      } catch (e) { /* 读本地失败时继续使用已有 merged */ }
      // 把合并结果同步回本地，确保当前电脑能立刻看到其他电脑的记录
      Store._set('nags', merged);
      await this._pushInternal('nags', merged);
      return true;
    });
  },

  // ===== v359：预测列设置（每人一行 colpref_*）读写 =====
  _colprefSig: '',
  async pushColPref(user, prefs) {
    if (!this.enabled || !this.client || !user) return false;
    return this.push(fcColPrefType(user), prefs);
  },
  async pullMyColPref(user) {
    if (!this.enabled || !this.client || !user) return null;
    try {
      const payload = await this._pullType(fcColPrefType(user));
      return (payload && typeof payload === 'object' && !Array.isArray(payload)) ? payload : null;
    } catch (e) {
      debugLog('[Sync] 拉取列设置失败: ' + (e && e.message));
      return null;
    }
  },

  // ===== v342：预测在线修改（每人一行 fcedit_*）读写 =====
  _fceditsSig: '',
  _fceditTs: null,
  // 只推「我的」那一行：两个运营同时保存写的是不同行，互不覆盖
  async pushForecastEdits(user, editsMap) {
    if (!this.enabled || !this.client) return false;
    const entries = Object.keys(editsMap || {}).map(k => [k, editsMap[k]]);
    return this.push(fcEditType(user), entries);
  },
  // 拉全部人的在线修改：只重下 updated_at 变了的那些人
  async pullForecastEdits() {
    if (!this.enabled || !this.client) return null;
    const { data, error } = await this._withTimeout(
      this.client.from('sku_sync').select('type,updated_at'), 12000, '拉取在线修改清单');
    if (error) throw error;
    const rows = (data || []).filter(r => r.type && r.type.indexOf(FCEDIT_TYPE_PREFIX) === 0 && r.type !== FCEDIT_META_TYPE);
    this._fceditsSig = rows.map(r => r.type + '@' + r.updated_at).sort().join(',');
    const cached = Store._get('data_fcedits');
    const edits = (cached && typeof cached === 'object' && !Array.isArray(cached)) ? cached : {};
    const prevTs = this._fceditTs || {};
    const nextTs = {};
    for (const r of rows) {
      nextTs[r.type] = r.updated_at;
      const u = fcEditDecodeType(r.type);
      if (!u) continue;
      if (prevTs[r.type] !== undefined && prevTs[r.type] === r.updated_at && edits[u]) continue; // 这个人没改过，用本地缓存
      let payload = null;
      try { payload = await this._pullType(r.type); } catch (e) { debugLog('[Sync] 拉取在线修改失败 ' + r.type + ': ' + (e && e.message)); continue; }
      const map = {};
      if (Array.isArray(payload)) payload.forEach(ent => { if (Array.isArray(ent) && ent[0]) map[ent[0]] = ent[1] || {}; });
      else if (payload && typeof payload === 'object' && payload.e) Object.assign(map, payload.e);
      edits[u] = map;
    }
    // 云端已删掉的人（管理员清空/重传后）本地也删掉
    const live = new Set(rows.map(r => fcEditDecodeType(r.type)).filter(Boolean));
    Object.keys(edits).forEach(u => { if (!live.has(u)) delete edits[u]; });
    this._fceditTs = nextTs;
    Store._set('data_fcedits', edits);
    return edits;
  },
  // 自动刷新用：云端在线修改有没有变（只看 updated_at，很小）
  async _fceditsChanged() {
    if (!this.enabled || !this.client) return false;
    try {
      const { data, error } = await this._withTimeout(
        this.client.from('sku_sync').select('type,updated_at'), 8000, '检查在线修改');
      if (error) return false;
      const sig = (data || []).filter(r => r.type && r.type.indexOf(FCEDIT_TYPE_PREFIX) === 0 && r.type !== FCEDIT_META_TYPE)
        .map(r => r.type + '@' + r.updated_at).sort().join(',');
      if (sig === this._fceditsSig) return false;
      await this.pullForecastEdits();
      return true;
    } catch (e) { return false; }
  },
  // 管理员重传/清空预测主表时：删掉云端所有人的在线修改行
  async clearForecastEdits() {
    if (!this.enabled || !this.client) return;
    try {
      const { data } = await this._withTimeout(this.client.from('sku_sync').select('type'), 10000, '读取在线修改清单');
      const types = (data || []).map(r => r.type).filter(t => t && t.indexOf(FCEDIT_TYPE_PREFIX) === 0 && t !== FCEDIT_META_TYPE);
      for (const t of types) {
        try { await this._withTimeout(this.client.from('sku_sync').delete().eq('type', t), 10000, '删除在线修改'); } catch (e) {}
        try { await this._withTimeout(this.client.from('sku_sync_chunks').delete().eq('type', t), 10000, '删除在线修改分片'); } catch (e) {}
      }
    } catch (e) { console.warn('[Sync] 清空在线修改失败（忽略）', e); }
    Store._set('data_fcedits', {});
    this._fceditsSig = '';
    this._fceditTs = null;
  },
  // 旧版把在线修改直接写在预测主表行的 _edited 里（所有人混在一个对象，谁后推谁覆盖）。
  // 这里一次性迁移：按该行运营负责人归到各人 fcedit_* 行，然后写 fcedit_meta 标记不再重复迁移。
  async migrateLegacyForecastEdits() {
    if (!this.enabled || !this.client) return false;
    try {
      const { data: meta } = await this._withTimeout(
        this.client.from('sku_sync').select('type').eq('type', FCEDIT_META_TYPE).maybeSingle(), 8000, '检查在线修改迁移标记');
      if (meta) return false;
      const base = Store.getData('forecast') || [];
      // 主表还没拉到（登录瞬间 init 会早于首屏拉取完成）→ 什么都不写，等数据到位后（refresh）再迁
      if (!base.length) return false;
      const legacyRows = base.filter(r => r._edited && typeof r._edited === 'object' && Object.keys(r._edited).length);
      let allEdits = null;
      try { allEdits = await this.pullForecastEdits(); } catch (e) { allEdits = null; }
      if (!allEdits || typeof allEdits !== 'object' || Array.isArray(allEdits)) allEdits = {};
      if (legacyRows.length) {
        const touched = new Set();
        legacyRows.forEach(r => {
          const k = forecastKey(r);
          if (!k) return;
          const u = fcValidOpName(r.opManager) ? String(r.opManager).trim() : '__legacy__';
          if (!allEdits[u] || typeof allEdits[u] !== 'object') allEdits[u] = {};
          allEdits[u][k] = Object.assign({}, allEdits[u][k] || {}, r._edited);
          touched.add(u);
        });
        let failed = 0;
        for (const u of touched) {
          try { await this.pushForecastEdits(u, allEdits[u]); } catch (e) { failed++; console.warn('[Sync] 迁移在线修改失败 ' + u, e); }
        }
        // 有人没推成功就先不写迁移标记：主表里的旧 _edited 还在，下次打开会重试（重复合并同值幂等）
        if (failed) return false;
        Store._set('data_fcedits', allEdits);
      }
      await this._upsertWithRetry('sku_sync', { type: FCEDIT_META_TYPE, payload: { at: Date.now() }, updated_at: new Date().toISOString() }, 'type', 8000, '写入在线修改迁移标记');
      return legacyRows.length > 0;
    } catch (e) {
      console.warn('[Sync] 在线修改迁移失败（忽略）', e);
      return false;
    }
  },

  async _pushInternal(type, data) {
    if (!this.enabled || !this.client) return false;
    try {
      const isArray = Array.isArray(data);
      // 强制所有数组走分片表：Supabase 免费实例单条大 JSONB upsert 极易 statement timeout，
      // 500KB 分片既能保持片数可控，又远低于 8 秒写入上限。
      const CHUNK_BYTES = 500000;
      const nowTs = new Date().toISOString();

      if (isArray) {
        const chunks = this._chunkArray(data, CHUNK_BYTES);
        // 空数组也保留一个占位分片，避免 marker 与实际数据不一致
        if (chunks.length === 0) chunks.push([]);
        // v296：分片并行上传——每片单独 upsert（避免 payload/statement 上限），但 4 片并发，
        // 把 6平台表这类 20+ 片的大表上传从「N 次串行往返」降到「N/4 轮」，显著提速。
        // 每片仍走 _upsertWithRetry 的重试/超时逻辑，并发度受控于 CONCURRENCY。
        const CONCURRENCY = 4;
        for (let b = 0; b < chunks.length; b += CONCURRENCY) {
          const end = Math.min(b + CONCURRENCY, chunks.length);
          const jobs = [];
          for (let i = b; i < end; i++) {
            jobs.push(this._upsertWithRetry(
              'sku_sync_chunks',
              [{ type, chunk_index: i, payload: chunks[i], updated_at: nowTs }],
              'type,chunk_index', 20000,
              '同步 ' + type + ' 分片 ' + (i + 1) + '/' + chunks.length
            ));
          }
          await Promise.all(jobs);
        }
        await this._upsertWithRetry(
          'sku_sync', { type, payload: { __chunks: chunks.length }, updated_at: nowTs },
          'type', 10000, '同步 ' + type + ' 分片标记'
        );
        // 只删除多余的高 index 分片，避免一次性 delete 全部分片压垮数据库
        this._cleanupStaleChunks(type, chunks.length - 1).catch(e => console.warn('[Sync] 清理旧分片失败', type, e));
        debugLog('[Sync] push 成功（分片 ' + chunks.length + ' 片）: ' + type);
      } else {
        // 小数据或对象：直接单行 upsert；同时异步清理可能残留的分片
        await this._upsertWithRetry(
          'sku_sync', { type, payload: data, updated_at: nowTs },
          'type', 10000, '同步 ' + type
        );
        this._cleanupStaleChunks(type, -1).catch(e => console.warn('[Sync] 清理旧分片失败', type, e));
        debugLog('[Sync] push 成功: ' + type);
      }
      // 本机刚推上去的数据，标记为“已拉取”，避免下一次云端刷新再把自己刚推的数据全量下载一遍
      this._markPulled(type, nowTs);
      // v350：管理员上传 6平台表后，立即同步权威上传时间，断货日期等公式当场生效
      if (type === 'platform6') Store.setPlatform6UpdatedAt(nowTs);
      return true;
    } catch (e) {
      console.warn('[Sync] push 失败: ' + type, e);
      throw e;
    }
  },

  // 小批清理某类型多余的分片，避免一次性 DELETE 大量行导致 postgREST/数据库超时（522）
  async _cleanupStaleChunks(type, keepMaxIndex) {
    if (!this.client) return;
    const delQuery = keepMaxIndex < 0
      ? this.client.from('sku_sync_chunks').delete().eq('type', type)
      : this.client.from('sku_sync_chunks').delete().eq('type', type).gt('chunk_index', keepMaxIndex);
    try {
      await this._withTimeout(delQuery, 15000, '清理 ' + type + ' 多余分片');
    } catch (e) {
      if (/sku_sync_chunks|relation .* does not exist|42P01/i.test(String(e && e.message || e))) {
        throw new Error('分片表 sku_sync_chunks 不存在：请在新 Supabase 项目重新执行完整建表 SQL（supabase_schema.sql，含 sku_sync_chunks 那段）后再同步。');
      }
      // 清理失败不阻塞主流程：旧分片只是占空间，新 marker 已让 pull 忽略它们
      console.warn('[Sync] _cleanupStaleChunks 失败（已忽略）: ' + type, e);
    }
  },

  // 用 in(chunk_index) 一次查询一批（比 range OFFSET 更快），多批并发，sales/delivery 可并行拉取。
  async _pullChunksBatched(type, total, onProgress) {
    // v345：单人并发 10 → 4（每批携带更多分片，往返更少），配合全局 6 并发闸与轮询合并，
    // 40 人同时在线时峰值请求数降到原来的约 1/6，不会把 Supabase 免费实例打满
    const CONCURRENCY = Math.min(4, Math.max(2, total));
    const BATCH = Math.min(32, Math.ceil(total / CONCURRENCY));
    const TIMEOUT = 60000; // 单批最长等待 60 秒
    const RETRIES = 2;     // 单批失败再重试 2 次
    const merged = new Array(total); // 按索引预分配，避免乱序合并
    const fetchBatch = async (start) => {
      const end = Math.min(start + BATCH, total);
      const indices = [];
      for (let i = start; i < end; i++) indices.push(i);
      const label = '拉取 ' + type + ' 分片 ' + (start + 1) + '-' + end + '/' + total;
      let lastErr = null;
      for (let attempt = 0; attempt <= RETRIES; attempt++) {
        try {
          const res = await this._gated(() => this._withTimeout(
            this.client.from('sku_sync_chunks')
              .select('chunk_index,payload')
              .eq('type', type)
              .in('chunk_index', indices)
              .order('chunk_index', { ascending: true }),
            TIMEOUT,
            label + (attempt > 0 ? '（重试' + attempt + '）' : '')
          ));
          if (res.error) throw res.error;
          return res.data || [];
        } catch (e) {
          lastErr = e;
          if (attempt < RETRIES) await new Promise(r => setTimeout(r, (400 + Math.random() * 800) * (attempt + 1)));
        }
      }
      throw lastErr;
    };
    for (let winStart = 0; winStart < total; winStart += BATCH * CONCURRENCY) {
      const starts = [];
      for (let i = 0; i < CONCURRENCY; i++) {
        const s = winStart + i * BATCH;
        if (s >= total) break;
        starts.push(s);
      }
      const results = await Promise.all(starts.map(s => fetchBatch(s)));
      for (const chunkRows of results) {
        (chunkRows || []).forEach(c => {
          if (Array.isArray(c.payload) && c.chunk_index >= 0 && c.chunk_index < total) {
            merged[c.chunk_index] = c.payload;
          }
        });
      }
      const winEnd = Math.min(winStart + BATCH * CONCURRENCY, total);
      if (typeof onProgress === 'function') onProgress(Math.round(winEnd / total * 100), type, winStart + 1, winEnd, total);
    }
    // 铺平返回
    const out = [];
    for (const arr of merged) { if (Array.isArray(arr)) out.push(...arr); }
    return out;
  },

  // 将拉取到的 payload 按类型写入 Store（合并/覆盖逻辑集中于此）
  _applyPullPayload(type, payload, updatedAt) {
    if (type === 'personnel') {
      // 按时间戳判断：云端更新才覆盖本地，避免旧快照回退手动修改
      applyPersonnelFromRemote(payload, updatedAt);
      return true;
    }
    else if (type === 'update_times') { Store.mergeUpdateTimes(payload || {}); return true; }
    else if (type === 'nags') { Store.mergeNags(payload || {}); return true; }
    else if (type === 'purchase_pwd') { Store.mergePurchasePassword(payload || {}); return true; }
    else {
      let payloadToSave = payload || [];
      // 云端拉取的 supplier/delivery 也可能带脏渠道值，写入前清洗
      if ((type === 'supplier' || type === 'delivery') && Array.isArray(payloadToSave)) {
        payloadToSave = payloadToSave.map(r => ({ ...r, channel: cleanChannelName(r.channel) }));
      }
      const ok = Store._set('data_' + type, payloadToSave);
      if (type === 'delivery') { try { if (typeof fcUpdateDeliveryCardTitle === 'function') fcUpdateDeliveryCardTitle(); } catch (e) {} } // v381
      if (ok && type === 'delivery_first' && payloadToSave && payloadToSave.length) {
        Store.setDeliveryFirst(DeliveryMatcher.snapshot(payload));
      }
      // 注意：不要在拉取时调用 _touchUpdate(type)，否则会把“上传日期”覆盖成“拉取当天”。
      return ok;
    }
  },

  // 拉取云端全部数据写回 Store（不触发回写，避免循环）
  // onProgress(type, pct, label) 可选
  // options.silent=true 时不弹错误 toast（用于后台自动拉取）
  async pull(onProgress, options = {}) {
    if (!this.enabled || !this.client) return false;
    const { silent = false, only = null } = options;
    try {
      // v321：大表缓存改存 IndexedDB，先等缓存回填到内存再判断“本地是否为空/未变化”
      try { if (Store.preloadBigCache) await Store.preloadBigCache(); } catch (e) {}
      // 阶段1：先只读 type + updated_at 清单，避免一次性下载所有 payload 导致超时
      let rows = null, lastErr = null;
      for (let attempt = 0; attempt <= 2; attempt++) {
        try {
          const { data, error } = await this._withTimeout(
            this.client.from('sku_sync').select('type,updated_at'),
            30000,
            '从云端拉取清单'
          );
          if (error) throw error;
          rows = data || [];
          break;
        } catch (e) {
          lastErr = e;
          debugLog('[Sync] 拉取清单第' + (attempt + 1) + '次失败: ' + (e && e.message));
          if (attempt < 2) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
      if (!rows) throw (lastErr || new Error('拉取清单失败'));
      // v350：清单里的 platform6.updated_at 即云端权威上传时间，先落本地供预测公式使用
      const p6Meta = rows.find(r => r.type === 'platform6');
      if (p6Meta && p6Meta.updated_at) Store.setPlatform6UpdatedAt(p6Meta.updated_at);

      // 跳过仍标记为 localOnly 的表（当前已无本地大表，全部可云端同步）
      // only 非空时（首屏分步拉取），只拉指定类型的表，其余后台补齐
      // v319：按角色裁剪需要拉取/缓存的表；options.all=true 时（管理员显式全量）不按角色裁剪
      const roleTypes = roleSyncTypes(typeof currentRole !== 'undefined' ? currentRole : '');
      const rowsToPull = rows.filter(r => this.shouldSync(r.type) &&
        (!only || only.includes(r.type)) && (options.all || roleTypes.includes(r.type)));
      const localUpdateTimes = Store.getUpdateTimes();

      // 1. 先跳过未变化的表：以“本机已拉取/推送过的云端时间戳”为准（精确等于才跳过），
      //    update_times 的本地值仅作兜底（老版本兼容）
      // v317：本地数据表为空时强制重拉，避免“本地写入失败但时间戳已标记”导致永久显示暂无数据
      const pullTimes = this._getPullTimes();
      const localEmpty = (t) => {
        if (['personnel', 'update_times', 'nags', 'purchase_pwd'].includes(t)) return false;
        const d = Store.getData(t);
        return !d || (Array.isArray(d) && d.length === 0);
      };
      const todo = rowsToPull.filter(r => {
        if (localEmpty(r.type)) return true;
        const remoteTs = r.updated_at;
        const pulledTs = pullTimes[r.type];
        if (remoteTs && pulledTs && new Date(remoteTs).getTime() <= new Date(pulledTs).getTime()) {
          debugLog('[Sync] pull 跳过未变化: ' + r.type);
          return false;
        }
        const localTs = localUpdateTimes[r.type];
        if (remoteTs && localTs && pulledTs === undefined && new Date(remoteTs).getTime() <= new Date(localTs).getTime()) {
          debugLog('[Sync] pull 跳过未变化(兜底): ' + r.type);
          return false;
        }
        return true;
      });

      // 2. 按波次并发拉取变化的类型（小表优先、同时最多 3 张大表，避免上百并发请求互相抢带宽触发超时重试）
      //    失败时记录日志但继续拉取其他类型，避免某一类型异常导致整体失败
      const SMALL_TYPES = ['personnel', 'update_times', 'nags', 'purchase_pwd', 'year_end_qty', 'walmart', 'cancel', 'replenish'];
      todo.sort((a, b) => (SMALL_TYPES.includes(a.type) ? 0 : 1) - (SMALL_TYPES.includes(b.type) ? 0 : 1));
      const WAVE = 2; // v345：配合单浏览器 6 并发闸，避免多人同时首登互相抢连接
      let completed = 0;
      const results = [];
      for (let i = 0; i < todo.length; i += WAVE) {
        const part = await Promise.all(todo.slice(i, i + WAVE).map(r => {
          return this._pullType(r.type).then(payload => {
            completed++;
            if (typeof onProgress === 'function') {
              onProgress('拉取 ' + r.type + ' 完成', Math.round(completed / Math.max(1, todo.length) * 100));
            }
            return { type: r.type, payload, updatedAt: r.updated_at };
          }).catch(e => {
            debugLog('[Sync] 拉取 ' + r.type + ' 失败: ' + (e && e.message));
            return null;
          });
        }));
        results.push(...part);
      }

      // 3. 统一写回 Store；只有真正写成功才记 pulled 时间戳，避免下次刷新被跳过
      let writeFailed = 0;
      for (const item of results) {
        if (!item) continue;
        const ok = item.payload != null ? this._applyPullPayload(item.type, item.payload, item.updatedAt) : true;
        if (ok === false) { writeFailed++; continue; }
        // 记录“本机已拉取到该云端版本”，下次刷新未变化就不再下载
        this._markPulled(item.type, item.updatedAt);
      }
      if (writeFailed) {
        showToast('有 ' + writeFailed + ' 张表因本地存储空间不足未写入，请清理浏览器缓存后重试', 'error');
        return false;
      }

      // v342：预测角色/管理员顺带拉各人的在线修改（fcedit_*，很小的几行）
      // v380：计划角色看板内嵌预测视图，也要看到运营在线修改
      if (roleTypes.includes('forecast') || roleTypes.includes('plan') || options.all) {
        try { await this.pullForecastEdits(); } catch (e) { debugLog('[Sync] 拉取在线修改失败（忽略）: ' + (e && e.message)); }
      }
      debugLog('[Sync] pull 成功，' + rows.length + ' 条清单，实际拉取 ' + results.filter(Boolean).length + ' 个类型');
      return true;
    } catch (e) {
      console.warn('[Sync] pull 失败', e);
      if (!silent) showToast('云端拉取未完成（' + (e && e.message || '超时') + '），已保留本地数据', 'warn');
      return false;
    }
  },

  _setProgress(pct, text) {
    const wrap = $('#sync-progress-wrap');
    const fill = $('#sync-progress-fill');
    const txt = $('#sync-progress-text');
    if (wrap) wrap.style.display = 'block';
    if (fill) fill.style.width = pct + '%';
    if (txt) txt.textContent = text;
  },
  _hideProgress() {
    const wrap = $('#sync-progress-wrap');
    if (wrap) wrap.style.display = 'none';
  },

  // 供外部调用：加锁后的 pushAll
  pushAll() {
    return this._runLocked(() => this._pushAllInternal());
  },

  async _pushAllInternal() {
    if (!this.enabled) { showToast('请先在“数据同步”页保存 Supabase 配置', 'error'); return false; }
    this._setProgress(0, '准备同步...');
    const startTime = Date.now();
    const fmtSec = () => ((Date.now() - startTime) / 1000).toFixed(1) + 's';
    const sel = SyncSel.load();
    const allTypes = SYNC_TYPES.map(t => t.key).filter(t => sel.includes(t) || SYNC_TYPES.find(x => x.key === t && x.hidden));
    if (allTypes.length === 0) {
      showToast('请至少勾选一个要同步的表格', 'error');
      this._setProgress(0, '未选择任何表格');
      setTimeout(() => this._hideProgress(), 2000);
      return false;
    }
    const failed = [];
    for (let i = 0; i < allTypes.length; i++) {
      const t = allTypes[i];
      const pct = Math.round(((i + 1) / allTypes.length) * 100);
      this._setProgress(pct, '正在同步：' + t + ' (' + (i + 1) + '/' + allTypes.length + ') · 已耗时 ' + fmtSec());
      try {
        let data;
        if (t === 'purchase_pwd') {
          // 一键同步密码表：先合并云端已有密码，再整体上传，避免覆盖其他采购员的密码
          let cloudMap = {};
          try { const remote = await this._pullType('purchase_pwd'); if (remote && typeof remote === 'object') cloudMap = remote; } catch (e) {}
          data = Object.assign({}, cloudMap, Store.getPurchasePasswordMap());
          await this.push(t, data);
        } else if (t === 'nags') {
          // 催更记录：先与云端合并再上传，避免多电脑互相覆盖
          await this.pushNags(Store.getNags());
        } else {
          data = t === 'personnel' ? Store.getPersonnel() : (t === 'update_times' ? Store.getUpdateTimes() : Store.getData(t));
          await this.push(t, data);
        }
      } catch (e) {
        console.error('[Sync] pushAll 中 ' + t + ' 失败', e);
        failed.push({ type: t, error: e });
      }
    }

    if (failed.length === 0) {
      this._setProgress(100, '同步完成 · 共耗时 ' + fmtSec());
      const okMsg = '<span style="color:var(--success)">✓ 已同步全部数据到云端</span>';
      const statusEl = $('#sync-status');
      if (statusEl) statusEl.innerHTML = okMsg;
      showToast('✓ 已同步全部数据到云端');
      setTimeout(() => this._hideProgress(), 2000);
      return true;
    }

    // 部分失败：把失败类型和原因展示出来，不再因为一张大表失败就中断全部
    const failedLabels = failed.map(f => (SYNC_TYPES.find(x => x.key === f.type) || {}).label || f.type).join('、');
    const details = failed.map(f => {
      const m = (f.error && f.error.message) ? f.error.message : JSON.stringify(f.error || '未知错误');
      return f.type + ': ' + m;
    }).join('；');
    this._setProgress(100, '同步完成（部分失败）· 共耗时 ' + fmtSec());
    const warnMsg = '<span style="color:var(--warning)">⚠ 部分同步失败：' + escapeHtml(failedLabels) + '</span>';
    const statusEl = $('#sync-status');
    if (statusEl) statusEl.innerHTML = warnMsg;
    showToast('云端同步部分失败：' + failedLabels + '。' + details, 'error');
    setTimeout(() => this._hideProgress(), 5000);
    return false;
  },

  // ===== 拉取相关 =====
  async _pullType(type) {
    let lastErr = null;
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const { data, error } = await this._gated(() => this._withTimeout(
          this.client.from('sku_sync').select('type,payload').eq('type', type).maybeSingle(),
          30000, '拉取 ' + type
        ));
        if (error) throw error;
        if (!data) return null;
        let payload = data.payload;
        if (payload && typeof payload === 'object' && payload.__chunks && typeof payload.__chunks === 'number') {
          payload = await this._pullChunksBatched(type, payload.__chunks);
        }
        return payload;
      } catch (e) {
        lastErr = e;
        if (attempt < 2) await new Promise(r => setTimeout(r, (400 + Math.random() * 600) * (attempt + 1)));
      }
    }
    throw lastErr || new Error('拉取 ' + type + ' 失败');
  },

  // ===== 自动定时刷新（让其他电脑的改动在 N 秒内反映到当前界面） =====
  // 思路：每 N 秒只查各相关表的 updated_at（极小返回），变了才拉全量并重建，避免无谓的大文件下载。
  _lastUpdated: {},
  _autoTimer: null,

  // ===== 本机已拉取时间戳缓存（localStorage 持久化） =====
  // pull() 原来用「本地 update_times（上传时刻）」与「云端 updated_at（推送完成时刻）」比较，
  // 两者天然差几秒~几十秒（推送耗时），导致每次刷新都被判定“有变化”而全量重下 18MB 分片。
  // 这里改为记录“本机最后一次成功拉取/推送时云端的 updated_at”，只有它真正变化才重新下载。
  _PULL_TS_KEY: 'sku_pull_times_v1',
  _getPullTimes() {
    try { return JSON.parse(localStorage.getItem(this._PULL_TS_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  },
  _markPulled(type, ts) {
    if (!type || !ts) return;
    try {
      const m = this._getPullTimes();
      m[type] = ts;
      localStorage.setItem(this._PULL_TS_KEY, JSON.stringify(m));
    } catch (e) { debugLog('[Sync] _markPulled 失败: ' + (e && e.message)); }
  },

  async _autoRefreshTick() {
    if (!this.enabled || !this.client) return;
    if (this._syncing) return;                 // 手动同步进行中，跳过，避免并发写 chunks
    this._lastTickAt = Date.now();
    if (typeof document !== 'undefined' && document.hidden) return; // v345：后台标签页不轮询
    const onRoleScreen = (typeof currentRole === 'undefined' || !currentRole);
    // 已登录的工作台：交期是全角色热点；运营/计划额外看供应商；采购额外看供应商+补货；都关注催更榜
    // 未登录的角色选择页：也拉人员名单，保证数据库修改后刷新角色页能看到新名字
    let types = ['nags', 'personnel'];
    if (!onRoleScreen) {
      // v319：按角色只轮询本角色真正需要的表；预测角色不再每 25 秒检查 sales/supplier/cancel/ns_stock
      // v381：预测表「1月(T)」7 列来自整体交付明细，预测/计划角色也要轮询 delivery
      if (currentRole === 'forecast') types.push('forecast', 'platform6', 'year_end_qty', 'ops_detail', 'delivery');
      // v380：计划看板含预测视图，轮询预测表；plan 仍保留原有销售/供应商等表
      else if (currentRole === 'plan') types.push('sales', 'supplier', 'cancel', 'ns_stock', 'ops_detail', 'est_sales', 'forecast', 'platform6', 'year_end_qty', 'delivery');
      else if (currentRole === 'operation') types.push('sales', 'supplier', 'cancel', 'ns_stock', 'ops_detail', 'est_sales');
      else if (currentRole === 'purchase') types.push('supplier', 'replenish', 'sales');
    }
    const roleTypes = roleSyncTypes(currentRole);
    types = types.filter(t => roleTypes.includes(t));
    // v345：一次清单查询拿到所有表的 updated_at + fcedit_* 签名，
    // 取代原来「每个表一次 maybeSingle + 在线修改一次全表 select」共 7 次顺序请求（40 人时省 86% 请求）
    const BIG_TYPES = ['forecast', 'platform6', 'ops_detail', 'sales', 'supplier', 'delivery', 'year_end_qty'];
    let rows;
    try {
      const res = await this._withTimeout(
        this.client.from('sku_sync').select('type,updated_at'),
        10000, '检查云端更新'
      );
      if (res.error) return;
      rows = res.data || [];
    } catch (e) {
      debugLog('[Sync] 检查云端更新失败: ' + (e && e.message || e));
      return;
    }
    const tsMap = {};
    // v350：每次清单查询都同步云端权威上传时间（即使表内容未变）
    if (rows.some(r => r.type === 'platform6' && r.updated_at)) {
      Store.setPlatform6UpdatedAt(rows.find(r => r.type === 'platform6').updated_at);
    }
    let metaSig = '';
    let colPrefSig = ''; // v359：同一份清单顺带算列设置签名，零额外请求
    rows.forEach(r => {
      if (!r.type) return;
      tsMap[r.type] = r.updated_at;
      if (r.type.indexOf(FCEDIT_TYPE_PREFIX) === 0 && r.type !== FCEDIT_META_TYPE) {
        metaSig += (metaSig ? ',' : '') + r.type + '@' + r.updated_at;
      }
      if (r.type.indexOf(COLPREF_TYPE_PREFIX) === 0) {
        colPrefSig += (colPrefSig ? ',' : '') + r.type + '@' + r.updated_at;
      }
    });
    metaSig = metaSig.split(',').filter(Boolean).sort().join(',');
    colPrefSig = colPrefSig.split(',').filter(Boolean).sort().join(',');
    try {
      let changed = false;
      const pullTimes = this._getPullTimes();
      // 先小表后大表，避免大表下载阻塞 personnel/nags 等轻量更新
      types.sort((a, b) => (BIG_TYPES.includes(a) ? 1 : 0) - (BIG_TYPES.includes(b) ? 1 : 0));
      for (const t of types) {
        if (!this.shouldSync(t)) continue;
        const ts = tsMap[t];
        // v321：已拉取到云端同一版本且本地有数据时不再重复下载——
        // 原实现 _lastUpdated 每次刷新页面都从空开始，登录 25 秒后必然把 30MB 预测/6平台表重下一遍
        const knownTs = this._lastUpdated[t] || pullTimes[t];
        const curData = Store.getData(t);
        const isMeta = ['personnel', 'update_times', 'nags', 'purchase_pwd'].includes(t);
        const localHasData = isMeta || (Array.isArray(curData) ? curData.length > 0 : !!curData);
        if (!ts || (knownTs === ts && localHasData)) { if (ts) this._lastUpdated[t] = ts; continue; }
        const payload = await this._pullType(t);
        if (payload == null) { this._lastUpdated[t] = ts; this._markPulled(t, ts); continue; }
        if (t === 'personnel') {
          // 按时间戳判断：云端更新才覆盖本地
          applyPersonnelFromRemote(payload, ts);
        }
        else if (t === 'update_times') Store.mergeUpdateTimes(payload);
        else if (t === 'nags') Store.mergeNags(payload);
        else if (Store._set('data_' + t, payload) === false) continue;   // 写本地但不回写，避免循环；写失败不标记已拉取
        this._lastUpdated[t] = ts;
        this._markPulled(t, ts);   // 持久化，手动“云端刷新”时可复用、不再重复下载
        changed = true;
      }
      // v342/v345：预测看板还要看「别人的在线修改」有没有变（fcedit_*，通常几行小数据）
      // v380：计划看板内嵌预测视图，同理
      if (!onRoleScreen && (currentRole === 'forecast' || currentRole === 'plan') && metaSig !== this._fceditsSig) {
        try { if (await this.pullForecastEdits()) changed = true; } catch (e) {}
      }
      this._fceditsSig = metaSig;
      // v359：列设置按人云端同步——本机列设置刚改过（_colPrefTimer 在途）时跳过，避免旧云值压回本次操作
      if (!onRoleScreen && currentRole === 'forecast' && colPrefSig !== this._colprefSig) {
        this._colprefSig = colPrefSig;
        if (typeof ForecastUI !== 'undefined' && ForecastUI.userName && !ForecastUI._colPrefTimer) {
          ForecastUI._loadCloudColPref();
        }
      }
      if (changed) {
        if (onRoleScreen) {
          renderLeaderboard('all');  // 角色选择页：刷新排行榜
        } else if (currentRole === 'purchase') {
          PurchaseUI.refresh();
        } else if (currentRole === 'plan') {
          PlanUI.refresh();
        } else if (currentRole === 'operation') {
          OperationUI.refresh();
        } else if (currentRole === 'forecast') {
          ForecastUI.refresh();
        }
      }
    } catch (e) {
      debugLog('[Sync] 自动刷新出错: ' + (e && e.message));
    }
  },

  startAutoRefresh(intervalMs) {
    if (this._autoTimer) clearInterval(this._autoTimer);
    const iv = intervalMs || 60000;
    // v345：随机错峰启动，避免 40 人同时登录后在 25s 整点齐刷云端；后台标签页不轮询，切回前台立即补查
    const firstDelay = Math.round(Math.random() * iv);
    this._autoTimer = setTimeout(() => {
      this._autoRefreshTick();
      this._autoTimer = setInterval(() => this._autoRefreshTick(), iv);
    }, firstDelay);
    if (!this._visBound && typeof document !== 'undefined') {
      this._visBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && typeof Sync !== 'undefined' && Sync.enabled) {
          if (Date.now() - (Sync._lastTickAt || 0) > 5000) Sync._autoRefreshTick();
        }
      });
    }
  },

  // 拉取云端并刷新当前界面
  async pullAndRefresh() {
    const ok = await this.pull((label, pct) => this._setProgress(pct, label));
    if (!ok) return;
    // 用 refresh 替代 init：保留用户当前的搜索/筛选/页码，避免全量重建导致卡顿
    if (typeof currentRole !== 'undefined' && currentRole === 'purchase') PurchaseUI.refresh();
    else if (currentRole === 'plan') PlanUI.refresh();
    else if (currentRole === 'operation') OperationUI.refresh();
    else if (currentRole === 'forecast') ForecastUI.refresh();
    else { renderLeaderboard('all'); AdminUI.updateDataStatus(); AdminUI.renderPersonnel(); AdminUI.renderHistory(); AdminUI.renderUploadSummary(); }
    showToast('✓ 已从云端刷新');
  },

  // 登录后首次从云端拉取：带全屏进度遮罩，分批拉取大文件避免 statement timeout
  // 同一台电脑若已拉过云端数据，则不再弹全屏窗，改为后台静默刷新。
  async pullAllWithGlobalProgress(options = {}) {
    if (!this.enabled || !this.client) return false;
    const { silent = false } = options;

    // 判断本机是否已有从云端同步的数据（sales 已改为云端同步，应计入）
    const hasCloudLocal =
      Store.getData('supplier').length || Store.getData('cancel').length ||
      Store.getData('replenish').length || Store.getData('delivery').length ||
      Store.getData('whitelist').length ||
      (Store.getPersonnel().purchase || []).length;
    if (hasCloudLocal) {
      debugLog('[Sync] 本地已有云端数据，跳过首次全屏拉取，改为后台静默刷新');
      return this.pullAndRefresh();
    }

    showGlobalLoading('准备从云端拉取数据...', 0);
    // 非管理员：分步拉取——先拉「当前角色立刻要用」的关键表并渲染界面，
    // 其余表（白名单/供货/货品/密码/更新时间等）在后台静默补齐，显著缩短新机首屏等待。
    const isAdmin = (typeof currentRole !== 'undefined' && currentRole === 'admin');
    const roleTypes = roleSyncTypes(currentRole);
    let ok;
    if (isAdmin) {
      ok = await this.pull((label, pct) => updateGlobalLoading(label, pct), { silent, all: true });
    } else {
      const critical = ['personnel', 'nags', 'sales', 'ops_detail', 'est_sales', 'ns_stock', 'forecast', 'platform6', 'year_end_qty', 'delivery', 'supplier', 'cancel', 'replenish'];
      let criticalForRole = critical.filter(t => roleTypes.includes(t));
      // v321：预测角色首屏只需主表+年底备货量即可显示核心列（平台/渠道/SKU/运营/2701-2712/备注），
      // 24MB 的6平台表改到后台拉取，拉完自动刷新补齐全部列/弹窗/公式
      if (currentRole === 'forecast') {
        criticalForRole = roleTypes.filter(t => ['personnel', 'update_times', 'forecast', 'year_end_qty', 'delivery'].includes(t));
      }
      ok = await this.pull((label, pct) => updateGlobalLoading(label, pct), { silent, only: criticalForRole });
    }
    hideGlobalLoading();
    if (ok) {
      if (typeof currentRole !== 'undefined' && currentRole === 'purchase') PurchaseUI.init(currentUserName);
      else if (currentRole === 'plan') PlanUI.init(currentUserName);
      else if (currentRole === 'operation') OperationUI.init(currentUserName);
      else if (currentRole === 'forecast') ForecastUI.init(currentUserName);
      else { renderLeaderboard('all'); AdminUI.updateDataStatus(); AdminUI.renderPersonnel(); AdminUI.renderHistory(); AdminUI.renderUploadSummary(); }
      showToast('✓ 已从云端加载数据', 'success');
      // 后台补齐其余非关键表，不阻塞首屏；auto-refresh 后续也会持续校准
      if (!isAdmin) {
        const doneTypes = (typeof criticalForRole !== 'undefined' && currentRole === 'forecast')
          ? criticalForRole
          : ['personnel','nags','sales','ops_detail','est_sales','ns_stock','forecast','platform6','year_end_qty','delivery','supplier','cancel','replenish'];
        const rest = roleTypes.filter(t => !doneTypes.includes(t));
        if (rest.length) this.pull({ silent: true, only: rest }).then(() => {
          if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); // 预测：6平台表到位后重绘（全部列/公式/弹窗数据补齐）
        }).catch(e => debugLog('[Sync] 后台补齐其余表失败(忽略): ' + (e && e.message)));
      }
    }
    return ok;
  }
};

// v321：大表（预测主表/6平台表）本地缓存改存 IndexedDB（原文数组不压缩）：
// ① 原来 20MB 的 platform6 用 LZString 同步压缩要 3.8 秒，主线程卡死；
// ② localStorage 只有 ~5MB，两张表根本放不下（v320 全局 _writeSeq 还导致只落盘了最后一张）；
// ③ IndexedDB 读取 20MB 仅 ~0.1-0.2 秒，刷新页面/换角色可秒开，且不再重复下载云端 30MB。
const BIG_CACHE_TYPES = ['forecast', 'platform6'];
const BigCache = {
  DB: 'skuv2_bigcache_v1', STORE: 'tables', db: null, _opening: null, _queues: {},
  open() {
    if (this.db) return Promise.resolve(this.db);
    if (this._opening) return this._opening;
    this._opening = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB 不可用')); return; }
      let req;
      try { req = indexedDB.open(this.DB, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(this.STORE)) db.createObjectStore(this.STORE); };
      req.onsuccess = () => { this.db = req.result; resolve(this.db); };
      req.onerror = () => { this._opening = null; reject(req.error || new Error('IndexedDB 打开失败')); };
    });
    return this._opening;
  },
  get(type) {
    return this.open().then(db => new Promise(resolve => {
      try {
        const rq = db.transaction(this.STORE, 'readonly').objectStore(this.STORE).get(type);
        rq.onsuccess = () => resolve(rq.result || null);
        rq.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    })).catch(() => null);
  },
  _enqueue(type, fn) {
    const prev = this._queues[type] || Promise.resolve();
    const next = prev.then(fn).catch(e => { debugLog('[BigCache] ' + type + ' 操作失败: ' + (e && e.message)); });
    this._queues[type] = next;
    return next;
  },
  put(type, value) {
    return this._enqueue(type, () => this.open().then(db => new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(this.STORE, 'readwrite');
        tx.objectStore(this.STORE).put(value, type);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('写入失败'));
      } catch (e) { reject(e); }
    })));
  },
  del(type) {
    return this._enqueue(type, () => this.open().then(db => new Promise(resolve => {
      try {
        const tx = db.transaction(this.STORE, 'readwrite');
        tx.objectStore(this.STORE).delete(type);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (e) { resolve(); }
    })));
  },
  clear() {
    return this.open().then(db => new Promise(resolve => {
      try {
        const tx = db.transaction(this.STORE, 'readwrite');
        tx.objectStore(this.STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (e) { resolve(); }
    })).catch(() => {});
  },
};

// ===== 数据存储（带LZ压缩+内存缓存，解决大文件超localStorage限制并减少重复解压） =====
const Store = {
  _mergeVersion: 0,   // 任一合并源数据变化时自增，供 Merger.getMergedData 缓存失效判定
  _fcVersion: 0,      // v345：预测看板依赖表/在线修改变化时自增，供 buildForecastRows 缓存失效判定
  _memCache: new Map(), // 解析后内存缓存：同一 key 避免每次从 localStorage 重复解压/解析
  _key(k) { return 'skuv2_' + k; },
  // v321：启动时把 IndexedDB 里的大表回填进内存缓存（并清掉 localStorage 里遗留的大表旧缓存释放配额）
  _bigPreload: null,
  preloadBigCache() {
    if (this._bigPreload) return this._bigPreload;
    try { BIG_CACHE_TYPES.forEach(t => localStorage.removeItem(this._key('data_' + t))); } catch (e) {}
    try { ['skuv2_data_delivery', 'skuv2_data_delivery_first', 'skuv2_data_delivery_diff'].forEach(k => localStorage.removeItem(k)); } catch (e) {}
    this._bigPreload = (async () => {
      for (const t of BIG_CACHE_TYPES) {
        const full = this._key('data_' + t);
        if (this._memCache.has(full)) continue;
        const v = await BigCache.get(t);
        if (Array.isArray(v) && v.length && !this._memCache.has(full)) this._memCache.set(full, v);
      }
      this._bigCacheLoaded = true;
    })().catch(e => { debugLog('[Store] 大表缓存回填失败(忽略): ' + (e && e.message)); this._bigCacheLoaded = true; })
      .then(() => {
        // 刷新恢复会话时首帧可能早于 IndexedDB 回填完成 → 回填后重绘当前工作台
        try { if (typeof currentRole !== 'undefined' && currentRole && typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) {}
      });
    return this._bigPreload;
  },
  _get(k) {
    try {
      const full = this._key(k);
      if (this._memCache.has(full)) return this._memCache.get(full);
      const raw = localStorage.getItem(full);
      if (!raw) return null;
      let value;
      // 兼容旧版未压缩数据（JSON数组/对象以 [ 或 { 开头）
      if (raw.charAt(0) === '[' || raw.charAt(0) === '{') {
        value = JSON.parse(raw);
      } else {
        const decompressed = (typeof LZString !== 'undefined') ? LZString.decompressFromUTF16(raw) : raw;
        if (!decompressed) {
          console.warn('[Store] 解压失败，key=', k);
          return null;
        }
        value = JSON.parse(decompressed);
      }
      this._memCache.set(full, value);
      return value;
    } catch (e) {
      console.warn('[Store] 读取失败:', k, e.message);
      return null;
    }
  },
  _set(k, v) {
    const fullKey = this._key(k);
    this._memCache.delete(fullKey);
    // 合并源数据（销售/发货/供应商/取消）变化时，自增版本号，使 Merger 缓存失效
    if (k === 'data_sales' || k === 'data_delivery' || k === 'data_supplier' || k === 'data_cancel' || k === 'data_est_sales' || k === 'data_ns_stock') {
      this._mergeVersion++;
    }
    // 供应商/交付明细/国内即时库存变化时才自增“采购富数据版本”，供 PurchaseUI 缓存失效（避免无关数据变更也重算）
    if (k === 'data_supplier' || k === 'data_delivery') {
      this._purchaseVersion = (this._purchaseVersion || 0) + 1;
    }
    if (['data_forecast', 'data_platform6', 'data_ops_detail', 'data_year_end_qty', 'data_walmart', 'data_delivery', 'data_fcedits', 'update_times', 'platform6_updated_at'].includes(k)) {
      this._fcVersion = (this._fcVersion || 0) + 1;
    }
    // v321：预测主表/6平台表走 IndexedDB（不压缩、不占 localStorage、不卡主线程），内存立即可用
    const dataType = k.indexOf('data_') === 0 ? k.slice(5) : '';
    if (BIG_CACHE_TYPES.includes(dataType)) {
      this._memCache.set(fullKey, v);
      try { localStorage.removeItem(fullKey); } catch (e) {}
      BigCache.put(dataType, v);
      return true;
    }
    const json = JSON.stringify(v);
    // v320/v321：其余 >512KB 表先写内存缓存立刻返回，后台空闲时再异步压缩落盘（按表各自防旧写入覆盖）
    if (json.length > 512 * 1024) {
      this._memCache.set(fullKey, v);
      this._writeSeq = this._writeSeq || {};
      const seq = (this._writeSeq[k] = (this._writeSeq[k] || 0) + 1);
      setTimeout(() => {
        if (this._writeSeq[k] !== seq) return; // 该表已有更新写入，放弃旧快照
        this._flushLarge(k, json);
      }, 0);
      return true;
    }
    return this._writeSmall(k, json);
  },
  _flushLarge(k, json) {
    let compressed;
    try {
      compressed = (typeof LZString !== 'undefined') ? LZString.compressToUTF16(json) : json;
    } catch (e) {
      console.error('[Store] 大表压缩失败:', k, e.message);
      return false;
    }
    const ok = this._writeSmall(k, json, compressed);
    if (!ok && typeof Sync !== 'undefined' && Sync._PULL_TS_KEY) {
      // 异步落盘失败：清掉该表已拉取时间戳，下次刷新会重拉，避免本地空被跳过
      try {
        const m = Sync._getPullTimes();
        delete m[k.replace(/^data_/, '')];
        localStorage.setItem(Sync._PULL_TS_KEY, JSON.stringify(m));
      } catch (e) {}
    }
    return ok;
  },
  _writeSmall(k, json, compressed) {
    const payload = compressed !== undefined ? compressed : ((typeof LZString !== 'undefined') && (json.length > 256 * 1024) ? LZString.compressToUTF16(json) : json);
    const isCompressed = payload !== json;
    const doWrite = () => localStorage.setItem(this._key(k), payload);
    try {
      doWrite();
      if (isCompressed) debugLog('[Store] ' + k + ' 已压缩: ' + (json.length / 1024 / 1024).toFixed(2) + 'MB -> ' + (payload.length * 2 / 1024 / 1024).toFixed(2) + 'MB');
      return true;
    } catch (e) {
      // v317：配额不足时先清理已弃用的大缓存（delivery 系列首屏已不再拉取）再重试一次
      try {
        ['skuv2_data_delivery', 'skuv2_data_delivery_first', 'skuv2_data_delivery_diff'].forEach(old => {
          if (this._key(k) !== old) localStorage.removeItem(old);
        });
        doWrite();
        debugLog('[Store] 清理旧 delivery 缓存后写入成功: ' + k);
        return true;
      } catch (e2) {
        console.error('[Store] 写入失败:', k, e2.message);
        showToast('存储空间不足：' + k + ' (' + e2.message + ')', 'error');
        return false;
      }
    }
  },

  getData(type) {
    let data = this._get('data_' + type) || [];
    // 供应商追踪表/发货明细：云端/旧缓存可能把“渠道”列读成“渠道1-8EV6-D-否-否-海外仓”这种合并值。
    // 读取时统一清洗成“渠道1/2/3...”，保证表格显示和筛选列表一致。
    if ((type === 'supplier' || type === 'delivery') && Array.isArray(data)) {
      data = data.map(r => ({ ...r, channel: cleanChannelName(r.channel) }));
    }
    // 供应商追踪表：云端/旧缓存可能存的是多行表头的“原始复合key”（如 8月总目标|202608），
    // 缺少 sepTargetSup/augPendingBox/comboSku 等渲染所需的标准化字段。读到时自动标准化一次并缓存，
    // 这样采购页的“202609/202610/202611目标/待交付箱单/组合SKU”等列就能正确显示（云端的复合key在 pull 后即时可用）。
    // 早期版本组合SKU匹配不稳定，云端旧数据 comboSku 多为空；只有当数据确为原始多行表头（带 _raw）且 comboSku 全为空时，
    // 才从 _raw 用最新逻辑重新推导一次。已标准化数据/孤儿SKU（无 _raw）不会因此被误清空。
    const comboAllEmpty = data.length && data.some(r => r._raw) && !data.some(r => r.comboSku);
    if (type === 'supplier' && data.length && (!('sepTargetSup' in data[0]) || !('comboSku' in data[0]) || comboAllEmpty)) {
      try {
        const norm = ExcelParser.mapSupplier(data);
        this._set('data_supplier', norm); // 缓存标准化结果，避免每次读取重复计算；非 setData 故不会误触发推送
        return norm;
      } catch (e) { console.warn('[Store] supplier 自动标准化失败', e); }
    }
    return data;
  },
  setData(type, data) {
    // 写入前清洗渠道列，确保新上传/同步下来的数据不会把“渠道1-XXX”这类合并值存进去
    if ((type === 'supplier' || type === 'delivery') && Array.isArray(data)) {
      data = data.map(r => ({ ...r, channel: cleanChannelName(r.channel) }));
    }
    this._set('data_' + type, data);
    this._touchUpdate(type);
    if (typeof Sync !== 'undefined' && Sync.enabled && Sync.shouldSync(type)) {
      // 同时把“上传时间”一并推到云端，否则换部署地址/其他电脑拉取后，
      // 列头“供应商库存(8/7)”的日期会因云端 update_times 缺该 key 而丢失或变成拉取当天
      try {
        const p1 = Sync.push(type, data);
        const p2 = Sync.push('update_times', this.getUpdateTimes());
        return Promise.all([p1, p2]);
      }
      catch (e) { console.warn('[Store] 推送失败', type, e); }
    }
    return Promise.resolve();
  },

  getPersonnel() {
    const raw = this._get('personnel') || { purchase: [], plan: [], operation: [], forecast: [] };
    // 返回深拷贝，防止调用方直接修改对象引用导致 localStorage / 云端被意外覆盖
    const p = JSON.parse(JSON.stringify(raw));
    if (!p.admins || typeof p.admins !== 'object') p.admins = {};
    // v305：新增 forecast（预测登录名单）；旧数据没有该字段时自动补空数组
    ['purchase', 'plan', 'operation', 'forecast'].forEach(r => {
      if (!Array.isArray(p[r])) p[r] = [];
      if (!Array.isArray(p.admins[r])) p.admins[r] = [];
    });
    if (!Array.isArray(p.categoryManagers)) p.categoryManagers = [];
    // v356：运营组长→组员映射 [{name, members:[]}]（仅预测工作台生效）
    if (!Array.isArray(p.operationLeaders)) p.operationLeaders = [];
    // v318：预测看板全员只读名单（计划人员等，可看所有运营的预测但不能改/上传）
    if (!Array.isArray(p.forecastReadOnly)) p.forecastReadOnly = [];
    return p;
  },
  setPersonnel(p) {
    this._set('personnel', p);
    // 记录本地人员名单的“修改时间戳”，后续云端同步时按时间戳判断谁更新，避免旧快照覆盖新修改
    this._set('personnel_updated_at', new Date().toISOString());
    if (typeof Sync !== 'undefined' && Sync.enabled && Sync.shouldSync('personnel')) Sync.push('personnel', p);
  },

  getHistory() { return this._get('history') || []; },
  addHistory(entry) {
    const h = this.getHistory();
    entry.time = new Date().toISOString();
    h.unshift(entry);
    if (h.length > 2000) h.length = 2000;
    this._set('history', h);
    if (typeof Sync !== 'undefined' && Sync.enabled) Sync.push('history', h);
  },

  // ===== 最后更新时间 =====
  _touchUpdate(type) {
    const u = this._get('update_times') || {};
    u[type] = new Date().toISOString();
    this._set('update_times', u);
  },
  getUpdateTimes() { return this._get('update_times') || {}; },
  // v350：预测公式的「上传日期」权威值 = sku_sync.platform6.updated_at（数据库真实上传时间），
  // 不再使用 update_times.platform6 这个客户端副本（多机上传时旧副本会盖掉新时间）
  getPlatform6UpdatedAt() { const o = this._get('platform6_updated_at'); return (o && o.ts) || ''; },
  setPlatform6UpdatedAt(ts) {
    if (!ts) return;
    const old = this.getPlatform6UpdatedAt();
    if (old && new Date(old).getTime() >= new Date(ts).getTime()) return;
    this._set('platform6_updated_at', { ts });
  },
  // 合并云端拉取的 update_times：逐 key 取较新时间戳，避免云端的陈旧/空副本覆盖本地刚上传的时间
  // （例如本地刚上传取消表、update_times['cancel'] 有值，但云端副本为空，直接覆盖会导致“供应商库存(8/7)”日期消失）
  mergeUpdateTimes(incoming) {
    const local = this._get('update_times') || {};
    const merged = Object.assign({}, local);
    if (incoming && typeof incoming === 'object') {
      for (const k of Object.keys(incoming)) {
        const lv = local[k], rv = incoming[k];
        if (!lv) merged[k] = rv;
        else if (!rv) merged[k] = lv;
        else merged[k] = new Date(rv).getTime() > new Date(lv).getTime() ? rv : lv;
      }
    }
    this._set('update_times', merged);
    return merged;
  },
  getLastUpdateText() {
    const u = this.getUpdateTimes();
    const times = Object.values(u).filter(Boolean).map(t => new Date(t).getTime());
    if (times.length === 0) return '尚未上传';
    const latest = new Date(Math.max(...times));
    const now = Date.now();
    const diff = Math.floor((now - latest.getTime()) / 1000);
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
    if (diff < 86400 * 7) return Math.floor(diff / 86400) + '天前';
    return latest.toLocaleString('zh-CN');
  },
  // 登录页专用：返回 2026/8/7 格式
  getLastUpdateDate() {
    const u = this.getUpdateTimes();
    const times = Object.values(u).filter(Boolean).map(t => new Date(t).getTime());
    if (times.length === 0) return '';
    const latest = new Date(Math.max(...times));
    return latest.getFullYear() + '/' + (latest.getMonth() + 1) + '/' + latest.getDate();
  },

  // ===== 发货明细第一版快照（永久基线：绿+/红-） =====
  // 管理员首次上传 delivery 时保存第一版；后续所有上传都与第一版比较差异。
  // 第一版随 delivery_first 隐藏类型同步云端，换电脑后仍能正确显示增减标识。
  getDeliveryFirst() { return this._get('delivery_first') || this._get('dm_prev') || {}; },
  setDeliveryFirst(map) { this._set('delivery_first', map); },

  // 旧命名保留做兼容（部分代码仍可能调用）
  getDeliveryMetricsPrev() { return this.getDeliveryFirst(); },
  setDeliveryMetricsPrev(map) { this.setDeliveryFirst(map); },
  // 记录 sales/delivery 的上传日期用于兼容/统计（不再作为强制登录条件）
  // 注意：上传日期是简单字符串，必须绕过 _get/_set 的 JSON+压缩层
  //（_get 会把未压缩串误当压缩串解压而失败，导致读取永远为 null -> 反复要求重传）。
  // 因此这里直接按原始字符串读写 localStorage，并兼容旧版带 JSON 引号的数据。
  getLastUploadDate(type) {
    try {
      const v = localStorage.getItem(this._key('last_upload_' + type));
      return v ? v.replace(/^"|"$/g, '') : '';
    } catch (e) { return ''; }
  },
  setLastUploadDate(type, date) {
    try { localStorage.setItem(this._key('last_upload_' + type), date || this._todayKey()); } catch (e) {}
  },
  // 采购员密码（默认123，本机存储）
  getPurchasePassword(name) {
    const map = this._get('purchase_pwd') || {};
    return map[normalizeText(name)] || '123';
  },
  setPurchasePassword(name, pwd) {
    const map = this._get('purchase_pwd') || {};
    map[normalizeText(name)] = String(pwd || '123').trim();
    this._set('purchase_pwd', map);
  },
  // 返回完整密码表（用于上传云端 / 一键同步）
  getPurchasePasswordMap() {
    return this._get('purchase_pwd') || {};
  },
  // 合并云端密码表到本地缓存：云端优先（authoritative），本地独有项保留
  mergePurchasePassword(map) {
    if (!map || typeof map !== 'object') return;
    const local = this._get('purchase_pwd') || {};
    const merged = Object.assign({}, local, map);
    this._set('purchase_pwd', merged);
  },

  // ===== 催更记录 =====
  // 结构: { "<role>||<channelSku>||<buyer>": { by, at, ts, date } }
  // 每天自动重置：按北京时间(GMT+8)早上5点算新的一天
  _nagSep: '||',
  _beijingNow() {
    const now = new Date();
    return new Date(now.getTime() + (now.getTimezoneOffset() + 480) * 60000);
  },
  // 把一个 Date 对象按北京时间格式化为 YYYY-MM-DD（比 toISOString 安全，toISOString 返回 UTC 日期会错位）
  _fmtBeijingDate(d) {
    const bj = new Date(d.getTime() + (d.getTimezoneOffset() + 480) * 60000);
    return bj.getFullYear() + '-' + String(bj.getMonth() + 1).padStart(2, '0') + '-' + String(bj.getDate()).padStart(2, '0');
  },
  _todayKey() {
    const bj = this._beijingNow();
    // 5点前算昨天
    if (bj.getHours() < 5) {
      bj.setDate(bj.getDate() - 1);
    }
    return this._fmtBeijingDate(bj);
  },
  _dateKeyOf(ts) {
    // 根据催更时间戳反推它属于哪一天（北京时间，5点为新一天起点）
    const d = new Date(ts);
    const bj = new Date(d.getTime() + (d.getTimezoneOffset() + 480) * 60000);
    if (bj.getHours() < 5) bj.setDate(bj.getDate() - 1);
    return this._fmtBeijingDate(bj);
  },
  getNags() {
    let nags = this._get('nags') || {};
    // 反向迁移：把旧版的两段 key（sku||buyer）补回三段 key（role||sku||buyer）。
    // 之前 v84/v86 里这里把三段 key 错误地迁成两段，导致 hasNagged 按 role 查永远查不到，
    // 按钮点了仍显示 ⚡催。现在统一成三段 key，严格按发起端 role 隔离。
    let migrated = false;
    for (const k of Object.keys(nags)) {
      const parts = k.split(this._nagSep);
      if (parts.length === 2) {
        const rec = nags[k];
        const role = rec.role || 'unknown';
        const sku = rec.channelSku || parts[0];
        const buyer = rec.buyer || parts[1];
        const newKey = role + this._nagSep + sku + this._nagSep + buyer;
        if (!nags[newKey] || (rec.ts || 0) > (nags[newKey].ts || 0)) nags[newKey] = rec;
        delete nags[k];
        migrated = true;
      }
    }
    if (migrated) {
      console.log('[Store] nags 反向迁移完成：两段 key -> 三段 key');
      this._set('nags', nags);
    }
    const today = this._todayKey();
    // 保留最近 7 天（含今天），避免跨天/早班等边界把昨天的排行榜清掉
    // 注意：不能用 toISOString 取日期（它返回 UTC 日期），统一用 _dateKeyOf 按北京时间格式化
    const keep = [];
    const base = new Date(today + 'T00:00:00+08:00');
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base.getTime() - i * 86400000);
      // 直接用北京时间格式化即可，不要再走 _dateKeyOf 的 5 点日界逻辑，
      // 否则 base 为 00:00 会被误判为前一天，导致今天的催更被删除。
      keep.push(this._fmtBeijingDate(d));
    }
    let changed = false;
    for (const k in nags) {
      // 兼容旧数据：根据 ts 重新计算日期，或者直接比较 date 字段
      const recDate = nags[k].ts ? this._dateKeyOf(nags[k].ts) : nags[k].date;
      if (recDate && !keep.includes(recDate)) {
        delete nags[k];
        changed = true;
      }
    }
    if (changed) this._set('nags', nags);
    return nags;
  },
  hasNagged(role, channelSku, buyer) {
    if (!channelSku || !buyer) return false;
    const nb = normalizeText(buyer);
    const roleKey = role + this._nagSep + channelSku + this._nagSep + nb;
    const today = this._todayKey();
    const nags = this.getNags();
    // 严格按发起端 role 隔离：计划/运营/采购各端点的催更状态互不干扰。
    // 历史遗留的 legacyKey（无 role 前缀）不再兜底，避免“计划催了、运营也显示已催”。
    const rec = nags[roleKey];
    if (!rec) return false;
    const recDate = rec.ts ? this._dateKeyOf(rec.ts) : rec.date;
    return recDate === today;
  },
  addNag(role, channelSku, buyer, byUser) {
    const nags = this.getNags();
    // 按发起端 role 隔离存储：计划/运营/采购各端点的催更状态互不干扰。
    // 采购端「被催统计」通过 buyer 字段跨 role 汇总，不受此影响。
    const key = (role || 'unknown') + this._nagSep + channelSku + this._nagSep + normalizeText(buyer);
    const existing = nags[key];
    const now = Date.now();
    // 同 role+SKU+采购员 多次催更：累加 count，避免互相覆盖导致“点三次只算一次”
    nags[key] = {
      by: byUser,
      at: new Date().toISOString(),
      ts: now,
      date: this._todayKey(),
      channelSku,
      buyer: normalizeText(buyer),
      role: role || 'unknown',
      count: (existing && existing.count ? existing.count : 0) + 1
    };
    this._set('nags', nags);
    this.addHistory({ user: byUser, role: role || 'unknown', action: '催更', detail: channelSku + ' / ' + buyer });
    // 跨电脑同步催更（排行榜随之跨电脑）；pushNags 会先与云端合并，避免多电脑互相覆盖
    if (typeof Sync !== 'undefined' && Sync.enabled && Sync.shouldSync('nags')) Sync.pushNags(nags);
  },
  clearNags() {
    this._set('nags', {});
    if (typeof Sync !== 'undefined' && Sync.enabled && Sync.shouldSync('nags')) Sync.pushNags({});
  },
  // 合并云端催更记录到本地；同 role+SKU+采购员 的 count 累加，避免“同一 SKU 被催三次只算一次”
  mergeNags(incoming) {
    if (!incoming || typeof incoming !== 'object') return;
    const local = this._get('nags') || {};
    let changed = false;
    for (const k in incoming) {
      const inc = incoming[k];
      if (!inc || typeof inc !== 'object') continue;
      const localRec = local[k];
      if (!localRec) {
        local[k] = inc;
        changed = true;
      } else {
        const incTs = inc.ts || 0;
        const localTs = localRec.ts || 0;
        const incCount = inc.count || 1;
        const localCount = localRec.count || 1;
        if (incTs === localTs) {
          // 时间戳相同：视为同一条记录，count 取较大者，避免重复累加
          local[k] = { ...inc, count: Math.max(localCount, incCount) };
          changed = true;
        } else if (incTs > localTs) {
          // 云端更新：以云端元数据为准，count = 本地 + 云端 - 1（同一次基础记录只算一次）
          local[k] = { ...inc, count: localCount + incCount - 1 };
          changed = true;
        }
        // 本地较新时忽略云端旧快照（避免已被本地覆盖的旧记录把 count 加回来）
      }
    }
    if (changed) this._set('nags', local);
  },
  // 统计：被催最多的采购（支持昨日/今日）
  nagLeaderboard(period) {
    const nags = this.getNags();
    const today = this._todayKey();
    const yesterdayDate = new Date(today + 'T00:00:00+08:00');
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = this._fmtBeijingDate(yesterdayDate);

    // 按标准化姓名聚合，自动合并“贺晶”“ 贺晶 ”“贺晶（计划）”等变体，并保留最常用显示名
    const personnel = this.getPersonnel();
    const allNames = [
      ...(personnel.purchase || []), ...(personnel.plan || []), ...(personnel.operation || []),
      ...(personnel.categoryManagers || []).map(m => m && m.name).filter(Boolean)
    ];
    const displayByNorm = {};
    allNames.forEach(n => { displayByNorm[normalizeText(n)] = n; });

    const makeAgg = () => ({ counts: {}, displays: {} });
    const addUser = (agg, rawBy, weight) => {
      const raw = String(rawBy || '').trim();
      const key = raw ? normalizeText(raw) : '$$anonymous';
      agg.counts[key] = (agg.counts[key] || 0) + (weight || 1);
      if (!agg.displays[key]) agg.displays[key] = {};
      const disp = raw || '匿名';
      agg.displays[key][disp] = (agg.displays[key][disp] || 0) + (weight || 1);
    };
    const addBuyer = (agg, buyer, weight) => {
      const key = String(buyer || '').trim();
      if (!key) return;
      agg.counts[key] = (agg.counts[key] || 0) + (weight || 1);
      if (!agg.displays[key]) agg.displays[key] = {};
      agg.displays[key][key] = (agg.displays[key][key] || 0) + (weight || 1);
    };
    const finalize = (agg) => {
      return Object.entries(agg.counts).map(([key, count]) => {
        // 优先用人事名单里的规范名；否则取出现次数最多的原始显示名
        const displayMap = agg.displays[key] || {};
        const bestDisplay = displayByNorm[key] ||
          Object.entries(displayMap).sort((a, b) => b[1] - a[1])[0]?.[0] ||
          key;
        return [bestDisplay, count];
      }).sort((a, b) => b[1] - a[1]);
    };

    const todayBuyer = makeAgg(), todayUser = makeAgg();
    const yestBuyer = makeAgg(), yestUser = makeAgg();

    Object.entries(nags).forEach(([k, n]) => {
      const recDate = n.ts ? this._dateKeyOf(n.ts) : n.date;
      const parts = k.split(this._nagSep);
      const buyer = parts[parts.length - 1];
      const by = n.by || '匿名';
      const weight = n.count || 1; // 兼容旧数据（无 count 字段的按 1 次算）
      if (recDate === today) {
        addBuyer(todayBuyer, buyer, weight);
        addUser(todayUser, by, weight);
      } else if (recDate === yesterday) {
        addBuyer(yestBuyer, buyer, weight);
        addUser(yestUser, by, weight);
      }
    });

    if (period === 'today') {
      return { buyers: finalize(todayBuyer), users: finalize(todayUser) };
    }
    if (period === 'yesterday') {
      return { buyers: finalize(yestBuyer), users: finalize(yestUser) };
    }
    // 默认返回今日
    return { buyers: finalize(todayBuyer), users: finalize(todayUser) };
  },

  clearAll() {
    this._memCache.clear();
    try { BigCache.clear(); } catch (e) {}
    ['sales', 'ops_detail', 'est_sales', 'ns_stock', 'forecast', 'platform6', 'year_end_qty', 'walmart', 'delivery', 'supplier', 'cancel', 'replenish', 'whitelist', 'delivery_first', 'delivery_diff'].forEach(t => {
      localStorage.removeItem(this._key('data_' + t));
    });
    localStorage.removeItem(this._key('personnel'));
    localStorage.removeItem(this._key('history'));
    localStorage.removeItem(this._key('update_times'));
    localStorage.removeItem(this._key('platform6_updated_at'));
    localStorage.removeItem(this._key('nags'));
    localStorage.removeItem(this._key('dm_baselines'));
    localStorage.removeItem(this._key('dm_prev'));
    localStorage.removeItem(this._key('delivery_first'));
  },

  exportAll() {
    const data = {
      sales: this.getData('sales'), delivery: this.getData('delivery'),
      supplier: this.getData('supplier'), cancel: this.getData('cancel'),
      replenish: this.getData('replenish'),
      ops_detail: this.getData('ops_detail'),
      est_sales: this.getData('est_sales'),
      ns_stock: this.getData('ns_stock'),
      forecast: this.getData('forecast'), platform6: this.getData('platform6'),
      whitelist: this.getData('whitelist'), deliveryFirst: this.getDeliveryFirst(),
      deliveryDiff: this.getData('delivery_diff'),
      personnel: this.getPersonnel(), history: this.getHistory(),
      updateTimes: this.getUpdateTimes(), nags: this.getNags(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = '供应链数据_' + new Date().toISOString().slice(0, 10) + '.json';
    a.click(); URL.revokeObjectURL(url);
  },

  importAll(data) {
    if (!data) return false;
    ['sales', 'delivery', 'supplier', 'cancel', 'replenish'].forEach(t => { if (data[t]) this.setData(t, data[t]); });
    if (data.ops_detail) this.setData('ops_detail', data.ops_detail);
    if (data.est_sales) this.setData('est_sales', data.est_sales);
    if (data.ns_stock) this.setData('ns_stock', data.ns_stock);
    if (data.forecast) this.setData('forecast', data.forecast);
    if (data.platform6) this.setData('platform6', data.platform6);
    if (data.whitelist) this.setData('whitelist', data.whitelist);
    if (data.deliveryFirst) this.setDeliveryFirst(data.deliveryFirst);
    if (data.deliveryDiff) this.setData('delivery_diff', data.deliveryDiff);
    if (data.personnel) this.setPersonnel(data.personnel);
    if (data.history) this._set('history', data.history);
    if (data.updateTimes) this._set('update_times', data.updateTimes);
    if (data.nags) this._set('nags', data.nags);
    return true;
  }
};

// ===== XLSX 懒加载：首屏不下载 xlsx(862K)，主页渲染后空闲预加载；上传/导出前 ensureXLSX 兜底 =====
let _xlsxPromise = null;
function ensureXLSX() {
  if (window.XLSX) return Promise.resolve();
  if (_xlsxPromise) return _xlsxPromise;
  _xlsxPromise = new Promise((resolve, reject) => {
    const tryLoad = (src, ok, fail) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = fail;
      document.head.appendChild(s);
    };
    // v291：优先从 jsDelivr 仓库镜像加载(快)，失败再试通用 xlsx CDN，最后才回退本站
    const cdnGeneric = () => tryLoad('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
      () => window.XLSX ? resolve() : reject(new Error('XLSX 加载失败')),
      () => reject(new Error('XLSX CDN 加载失败')));
    const localFallback = () => tryLoad('xlsx.full.min.js?v=20260909v250',
      () => window.XLSX ? resolve() : cdnGeneric(),
      () => cdnGeneric());
    tryLoad((window.__CDN_BASE || 'https://cdn.jsdelivr.net/gh/zkqt/sku-manager-v2@master/') + 'xlsx.full.min.js?v=20260909v250',
      () => window.XLSX ? resolve() : localFallback(),
      () => localFallback());
  });
  return _xlsxPromise;
}
// 导出写文件：内部 await ensureXLSX，调用方无需 async
function xlsxWriteFile(wb, fname) {
  ensureXLSX().then(() => {
    try { XLSX.writeFile(wb, fname); }
    catch (e) { console.error('[xlsxWriteFile]', e); showToast('导出失败：' + (e && e.message)); }
  }).catch(e => { console.error('[xlsxWriteFile] 加载失败', e); showToast('Excel 组件加载失败，请稍后重试'); });
}
// v287：Excel 组件(881KB)改为"进入工作台后空闲预加载"；角色选择页绝不下载，避免刷新首屏被大文件拖慢。
// 上传/导出路径本身有 ensureXLSX 兜底，即使这里没触发也不影响功能。
function preloadXLSXWhenIdle() {
  _idle(() => { if (!window.XLSX && !_xlsxPromise) ensureXLSX(); });
}

// ===== Excel 解析器（支持多行表头+多Sheet） =====
const ExcelParser = {
  readWorkbook(file) {
    return ensureXLSX().then(() => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const wb = XLSX.read(data, { type: 'array', cellDates: false });
          debugLog('[readWorkbook] 文件: ' + file.name + ' | Sheets: ' + wb.SheetNames.join(', '));
          resolve(wb);
        } catch (err) {
          debugLog('[readWorkbook] ERROR: ' + err.message);
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('文件读取失败'));
      reader.readAsArrayBuffer(file);
    }));
  },

  sheetToRows(sheet) {
    try { return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }); }
    catch (e) { console.warn('[ExcelParser] sheet_to_json failed:', e.message); return []; }
  },

  scanCells(sheet) {
    const keys = Object.keys(sheet).filter(k => !k.startsWith('!'));
    if (keys.length === 0) return [];
    let maxR = 0, maxC = 0;
    const cellRe = /^([A-Z]+)(\d+)$/;
    for (const k of keys) {
      const m = k.match(cellRe);
      if (m) { const col = XLSX.utils.decode_col(m[1]); const row = parseInt(m[2]) - 1;
        if (row > maxR) maxR = row; if (col > maxC) maxC = col; }
    }
    const rows = [];
    for (let r = 0; r <= maxR; r++) {
      const row = [];
      for (let c = 0; c <= maxC; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[addr];
        let v = '';
        if (cell) {
          // 数值型单元格优先取原始值（保留Excel日期序列号和数量）
          if (cell.t === 'n' && typeof cell.v === 'number') v = cell.v;
          else if (cell.w !== undefined) v = String(cell.w);
          else if (cell.v !== undefined) v = String(cell.v);
        }
        row.push(v);
      }
      rows.push(row);
    }
    const nonEmpty = rows.filter(r => r.some(c => c !== '')).length;
    debugLog('[scanCells] ' + rows.length + '行 x ' + (maxC + 1) + '列, 非空行=' + nonEmpty + ', !ref=' + (sheet['!ref'] || '无'));
    return rows;
  },

  getRows(sheet) {
    // 始终优先使用 scanCells（不依赖 !ref，更可靠）
    let rows = this.scanCells(sheet);
    if (rows.length === 0) {
      console.log('[ExcelParser] scanCells empty, trying sheet_to_json');
      rows = this.sheetToRows(sheet);
    }
    return rows;
  },

  detectHeaderRow(rows, maxScan) {
    maxScan = maxScan || 8;
    let bestRow = 0, bestCount = 0;
    for (let i = 0; i < Math.min(rows.length, maxScan); i++) {
      const count = rows[i].filter(c => String(c).trim() !== '').length;
      if (count > bestCount) { bestCount = count; bestRow = i; }
    }
    return bestRow;
  },

  // 多行表头解析：合并分组行+子标题行，生成唯一key
  extractDataMultiRow(rows, groupRowIdx, headerRowIdx, sheetName) {
    if (rows.length === 0) return { headers: [], data: [], count: 0, sheetName };
    const groupRow = rows[groupRowIdx] || [];
    const headerRow = rows[headerRowIdx] || [];

    // 前向填充分组标题
    const groups = [];
    let cur = '';
    for (let c = 0; c < headerRow.length; c++) {
      if (groupRow[c] && String(groupRow[c]).trim()) cur = String(groupRow[c]).trim();
      groups[c] = cur;
    }

    // 修复分组行错误前向填充：如果子表头已经带有月份关键词，且与分组行的月份冲突，
    // 说明该分组行不该覆盖到这一列（常见于 9月/11月 数据列和分组行错位）。
    // 冲突开始后，继续丢弃分组直到遇到下一个带月份关键词的子表头，避免“采购备注”这类
    // 无月份子字段被错误地挂到上一个冲突分组下。
    const monthRe = /(?:^|\D)(8|9|10|11|12|08|09)\s*月|2026(08|09|10|11|12)/;
    const extractMonths = (s) => {
      const m = String(s || '').match(new RegExp(monthRe, 'g')) || [];
      return m.map(x => normalizeText(x));
    };
    let dropGroupUntilNextMonth = false;
    for (let c = 0; c < headerRow.length; c++) {
      const sub = String(headerRow[c] || '').trim();
      const grp = groups[c] || '';
      const subMonths = extractMonths(sub);
      if (subMonths.length) {
        dropGroupUntilNextMonth = false;
        if (!grp) continue;
        const grpMonths = extractMonths(grp);
        if (grpMonths.length && !subMonths.some(sm => grpMonths.some(gm => gm.includes(sm) || sm.includes(gm)))) {
          groups[c] = '';
          dropGroupUntilNextMonth = true;
        }
      } else if (dropGroupUntilNextMonth) {
        groups[c] = '';
      }
    }

    // 构建复合表头
    const headers = [];
    for (let c = 0; c < headerRow.length; c++) {
      const sub = String(headerRow[c] || '').trim();
      const grp = groups[c] || '';
      if (sub && grp) headers[c] = grp + '|' + sub;
      else headers[c] = sub || grp || '';
    }

    // 复合表头可能出现重复（例如两列都简称“采购备注”），追加列索引保证唯一，避免后列覆盖前列
    const seen = new Set();
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      if (seen.has(h)) headers[c] = h + '__col' + c;
      else seen.add(h);
    }

    const data = [];
    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r.some(c => c !== '' && c !== null && c !== undefined)) continue;
      const obj = { _row: i, _sheet: sheetName };
      headers.forEach((h, idx) => {
        if (h) obj[normalizeText(h)] = r[idx] !== undefined ? r[idx] : '';
      });
      obj._raw = {};
      headers.forEach((h, idx) => { if (h) obj._raw[h] = r[idx] !== undefined ? r[idx] : ''; });
      obj._values = r.slice();
      data.push(obj);
    }
    console.log('[ExcelParser] multiRow parse: ' + data.length + ' rows, headers sample:', headers.slice(24, 32));
    return { headers, data, count: data.length, sheetName };
  },

  extractData(rows, sheetName) {
    if (rows.length === 0) return { headers: [], data: [], count: 0, sheetName };
    
    let hi = this.detectHeaderRow(rows);
    let result = this._extractWithHeader(rows, hi, sheetName);
    debugLog('[extractData] 表头行=' + hi + ', 解析出' + result.count + '条');
    
    if (result.count === 0 && rows.length > 1) {
      debugLog('[extractData] 0条数据, 尝试其他表头行');
      for (let tryHi = 0; tryHi < Math.min(rows.length, 6); tryHi++) {
        if (tryHi === hi) continue;
        const tryResult = this._extractWithHeader(rows, tryHi, sheetName);
        if (tryResult.count > result.count) {
          result = tryResult;
          debugLog('[extractData] 在行' + tryHi + '找到更好表头: ' + tryResult.count + '条');
        }
      }
    }
    
    if (result.count === 0 && rows.length > 1) {
      debugLog('[extractData] 暴力模式: 第0行当表头');
      result = this._extractWithHeader(rows, 0, sheetName);
    }
    
    return result;
  },

  _extractWithHeader(rows, hi, sheetName) {
    // 检测是否有多行表头（表头行>0且前一行有值）
    if (hi > 0 && rows[hi - 1] && rows[hi - 1].some(c => String(c).trim() !== '')) {
      return this.extractDataMultiRow(rows, hi - 1, hi, sheetName);
    }
    const headers = rows[hi].map(c => String(c || '').trim());
    // 单表头也可能出现重名，追加列索引去重
    const seen = new Set();
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      if (seen.has(h)) headers[c] = h + '__col' + c;
      else seen.add(h);
    }
    const data = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r.some(c => c !== '' && c !== null && c !== undefined)) continue;
      const obj = { _row: i, _sheet: sheetName };
      headers.forEach((h, idx) => { if (h) obj[normalizeText(h)] = r[idx] !== undefined ? r[idx] : ''; });
      obj._raw = {};
      headers.forEach((h, idx) => { if (h) obj._raw[h] = r[idx] !== undefined ? r[idx] : ''; });
      obj._values = r.slice();
      data.push(obj);
    }
    return { headers, data, count: data.length, sheetName, headerRow: hi };
  },

  async parseAllSheets(file) {
    const wb = await this.readWorkbook(file);
    let allData = [];
    let allHeaders = [];
    debugLog('[parseAllSheets] sheets: ' + wb.SheetNames.join(', '));
    for (const sn of wb.SheetNames) {
      const sheet = wb.Sheets[sn];
      const rows = this.getRows(sheet);
      debugLog('[parseAllSheets] sheet "' + sn + '": getRows返回 ' + rows.length + ' 行');
      if (rows.length === 0) continue;
      // 跳过完全空白的sheet（只有0-1行非空）
      const nonEmptyRows = rows.filter(r => r.some(c => c !== '' && c !== null && c !== undefined));
      if (nonEmptyRows.length <= 1) {
        debugLog('[parseAllSheets] sheet "' + sn + '" 跳过(仅' + nonEmptyRows.length + '行非空)');
        continue;
      }
      const result = this.extractData(rows, sn);
      debugLog('[parseAllSheets] sheet "' + sn + '": 解析出 ' + result.count + ' 条, 表头' + result.headers.length + '列');
      if (result.headers.length > allHeaders.length) allHeaders = result.headers;
      allData = allData.concat(result.data);
    }
    debugLog('[parseAllSheets] 全部合并: ' + allData.length + ' 行');
    return { headers: allHeaders, data: allData, count: allData.length };
  },

  // 主解析入口
  async parse(file, fileType) {
    const wb = await this.readWorkbook(file);

    // 供应商追踪：特殊处理（多行表头，表头在第2行）
    if (fileType === 'supplier') {
      const sn = wb.SheetNames.find(n => n.includes('追踪')) || wb.SheetNames[0];
      const sheet = wb.Sheets[sn];
      const rows = this.getRows(sheet);
      if (rows.length >= 2) {
        // 表头在第2行(index=1)，分组在第1行(index=0)
        const result = this.extractDataMultiRow(rows, 0, 1, sn);
        const mapped = this.mapSupplier(result.data, result.headers);
        console.log('[ExcelParser] supplier mapped: ' + mapped.length + ' rows');
        console.log('[ExcelParser] supplier sample keys:', Object.keys(result.data[0] || {}).slice(0, 15));
        return { headers: result.headers, data: mapped, count: mapped.length, raw: result };
      }
    }

    // 发货交付：遍历所有sheet，合并数据
    if (fileType === 'delivery') {
      debugLog('[delivery] 开始解析, 共 ' + wb.SheetNames.length + ' 个sheet');
      let allData = [];
      let allHeaders = [];
      for (let si = 0; si < wb.SheetNames.length; si++) {
        const sn = wb.SheetNames[si];
        const sheet = wb.Sheets[sn];
        const rows = this.getRows(sheet);
        debugLog('[delivery] sheet "' + sn + '": getRows返回 ' + rows.length + ' 行');
        if (rows.length === 0) continue;
        const result = this.extractData(rows, sn);
        debugLog('[delivery] sheet "' + sn + '": extractData解析出 ' + result.count + ' 条数据, 表头' + result.headers.length + '列');
        if (result.headers.length > allHeaders.length) allHeaders = result.headers;
        allData = allData.concat(result.data);
      }
      debugLog('[delivery] 合并后共 ' + allData.length + ' 行');
      const mapped = this.mapDelivery(allData);
      debugLog('[delivery] mapDelivery后 ' + mapped.length + ' 行');
      return { headers: allHeaders, data: mapped, count: mapped.length };
    }

    // 取消订单：表头可能在第2行
    if (fileType === 'cancel') {
      const sn = wb.SheetNames.find(n => n.includes('取消')) || wb.SheetNames[0];
      const sheet = wb.Sheets[sn];
      const rows = this.getRows(sheet);
      const result = this.extractData(rows, sn);
      const mapped = this.mapCancel(result.data);
      return { headers: result.headers, data: mapped, count: mapped.length };
    }

    // NS订单和供应商库存差异：只读「供应商库存和NS订单差异」sheet，表头固定在第2行
    if (fileType === 'ns_stock') {
      const sn = wb.SheetNames.find(n => /供应商库存|NS/i.test(n)) || wb.SheetNames[0];
      const sheet = wb.Sheets[sn];
      const rows = this.getRows(sheet);
      const result = rows.length > 1
        ? this._extractWithHeader(rows.slice(1), 0, sn)
        : this.extractData(rows, sn);
      const mapped = this.mapNsStock(result.data);
      return { headers: result.headers, data: mapped, count: mapped.length };
    }

    // 需补订单：遍历所有sheet，合并数据
    if (fileType === 'replenish') {
      debugLog('[replenish] 开始解析, 共 ' + wb.SheetNames.length + ' 个sheet');
      let allData = [];
      let allHeaders = [];
      for (let si = 0; si < wb.SheetNames.length; si++) {
        const sn = wb.SheetNames[si];
        const sheet = wb.Sheets[sn];
        const rows = this.getRows(sheet);
        debugLog('[replenish] sheet "' + sn + '": getRows返回 ' + rows.length + ' 行');
        if (rows.length === 0) continue;
        const result = this.extractData(rows, sn);
        debugLog('[replenish] sheet "' + sn + '": extractData解析出 ' + result.count + ' 条数据');
        if (result.headers.length > allHeaders.length) allHeaders = result.headers;
        allData = allData.concat(result.data);
      }
      debugLog('[replenish] 合并后共 ' + allData.length + ' 行');
      const mapped = this.mapReplenish(allData);
      debugLog('[replenish] mapReplenish后 ' + mapped.length + ' 行');
      return { headers: allHeaders, data: mapped, count: mapped.length };
    }

    // 白名单：读所有sheet合并
    if (fileType === 'whitelist') {
      const raw = await this.parseAllSheets(file);
      const mapped = this.mapWhitelist(raw.data);
      return { headers: raw.headers, data: mapped, count: mapped.length };
    }

    // 通用解析
    let bestResult = null;
    for (let si = 0; si < wb.SheetNames.length; si++) {
      const sn = wb.SheetNames[si];
      const rows = this.getRows(wb.Sheets[sn]);
      if (rows.length === 0) continue;
      const result = this.extractData(rows, sn);
      console.log('[ExcelParser] sheet "' + sn + '": ' + result.count + ' rows');
      if (!bestResult || result.count > bestResult.count) bestResult = result;
    }
    if (!bestResult) throw new Error('无法读取任何工作表');

    let mapped;
    switch (fileType) {
      case 'sales': mapped = this.mapSales(bestResult.data); break;
      case 'ops_detail': mapped = this.mapOpsDetail(bestResult.data); break;
      case 'est_sales': mapped = this.mapEstSales(bestResult.data); break;
      case 'forecast': mapped = this.mapForecast(bestResult.data); break;
      case 'platform6': mapped = this.mapPlatform6(bestResult.data); break;
      case 'year_end_qty': mapped = this.mapYearEndQty(bestResult.data); break;
      case 'walmart': mapped = this.mapWalmart(bestResult.data); break;
      case 'delivery': mapped = this.mapDelivery(bestResult.data); break;
      case 'goods': mapped = this.mapGoods(bestResult.data); break;
      default: mapped = bestResult.data; break;
    }
    console.log('[ExcelParser] ' + fileType + ' mapped: ' + mapped.length + ' rows');
    return { headers: bestResult.headers, data: mapped, count: mapped.length };
  },

  // 字段查找：精确/子字段精确匹配优先，最后 fallback 到包含匹配。
  // 避免“辅助列”因列名带“渠道”而被误匹配为渠道列。
  getField(obj, keywords) {
    const normKws = keywords.map(kw => normalizeText(kw));
    const sources = [obj, obj._raw].filter(Boolean);

    // 1) 精确匹配：列名标准化后等于 keyword
    for (const src of sources) {
      for (const k in src) {
        if (k.startsWith('_')) continue;
        const nk = normalizeText(k);
        if (normKws.some(nkw => nk === nkw)) return src[k];
      }
    }

    // 2) 复合表头子字段精确匹配：grp|sub 中的 sub 等于 keyword
    for (const src of sources) {
      for (const k in src) {
        if (k.startsWith('_')) continue;
        const parts = k.split('|');
        const sub = parts[parts.length - 1];
        const nsub = normalizeText(sub);
        if (normKws.some(nkw => nsub === nkw)) return src[k];
      }
    }

    // 3) 包含匹配兜底
    // v364：月份关键词（如 `1月交付数量`）不能命中 `11月交付数量（T-2）`——
    // 检查匹配起点前一个字符，是数字就拒绝（11月/21月等更长月份），从根上防跨月串列。
    for (const src of sources) {
      for (const k in src) {
        if (k.startsWith('_')) continue;
        const nk = normalizeText(k);
        const hit = normKws.some(nkw => {
          if (!nk.includes(nkw)) return false;
          if (/^\d+月/.test(nkw)) {
            const idx = nk.indexOf(nkw);
            if (idx > 0 && /\d/.test(nk[idx - 1])) return false;
          }
          return true;
        });
        if (hit) return src[k];
      }
    }
    return '';
  },

  // 复合查找：group和sub分别匹配复合key的分组部分和子字段部分
  getFieldComposite(obj, groupKws, subKws) {
    // 子字段匹配优先级：精确匹配(subPart===subKw) > 前缀匹配(subPart以subKw开头) > 包含匹配(subPart含subKw)
    // 这样“待交付箱单”能精确命中计数列，而不会误抓“9月待交付箱单交期”(金额/日期)等长尾列。
    const matchIn = (source) => {
      // v364：分组也分「精确 > 前缀 > 包含」三级。原来只要 grpPart.includes('1月') 就算命中，
      // 到 1 月时 '11月|目标' 会抢先命中 gc(['1月'],['目标']) 取成 11 月目标。
      const rankGroup = (grpNorm, g) => {
        if (grpNorm === g || grpNorm.startsWith(g + '|')) return 3;
        if (grpNorm.startsWith(g)) return 2;
        if (grpNorm.includes(g)) return 1;
        return 0;
      };
      let best = null, bestScore = -1;
      for (const k in source) {
        if (k.startsWith('_')) continue;
        const parts = k.split('|');
        const isComposite = parts.length > 1;
        const grpPart = isComposite ? parts.slice(0, -1).join('|') : k;
        const subPart = isComposite ? parts[parts.length - 1] : k;
        const grpNorm = normalizeText(grpPart);
        let grank = 0;
        for (const g of groupKws) grank = Math.max(grank, rankGroup(grpNorm, normalizeText(g)));
        if (!grank) continue;
        const subNorm = normalizeText(subPart);
        for (const s of subKws) {
          const sn = normalizeText(s);
          let srank = 0;
          if (subNorm === sn) srank = 3;
          else if (subNorm.startsWith(sn)) srank = 2;
          else if (subNorm.includes(sn)) srank = 1;
          if (!srank) continue;
          const score = grank * 10 + srank;
          if (score > bestScore) { bestScore = score; best = source[k]; }
        }
      }
      return best !== null ? best : undefined;
    };
    const r = matchIn(obj);
    if (r !== undefined) return r;
    if (obj._raw) { const rr = matchIn(obj._raw); if (rr !== undefined) return rr; }
    return '';
  },

  // 组合SKU：多表头/大小写兼容 + 多种常见列名兜底扫描
  // 早期版本把组合SKU列名匹配写死，容易漏；这里做成“列名同时含多个关键词”的模糊扫描，
  // 并覆盖 组合/关联/父/主/套装 + SKU 等常见叫法，避免再次漏抓。
  _getComboSku(obj) {
    const norm = (s) => normalizeText(s);
    const keys = [obj, obj && obj._raw].filter(Boolean);
    const inObj = (kw) => {
      const nkw = norm(kw);
      for (const src of keys) {
        for (const k in src) {
          if (k.startsWith('_')) continue;
          if (norm(k).includes(nkw)) return src[k];
        }
      }
      return '';
    };
    // 1) 常见列名（含大小写变体）
    const named = [
      '组合sku', '组合 sku', '组合SKU', '组合sku编号',
      '关联sku', '关联SKU', '父sku', '父SKU', '主sku', '主SKU',
      '套装sku', '套装SKU', '组合配件sku', '组合配件SKU', '组合sku码',
    ];
    for (const n of named) { const v = inObj(n); if (v !== '' && v !== null && v !== undefined) return v; }
    // 2) 模糊扫描：列名同时含某对关键词，排除易混淆列
    const pairs = [
      ['组合', 'sku'], ['关联', 'sku'], ['父', 'sku'], ['主', 'sku'], ['套装', 'sku'],
    ];
    const avoid = ['是否', '渠道', 'fba', '国家', '目的'];
    for (const [a, b] of pairs) {
      const na = norm(a), nb = norm(b);
      for (const src of keys) {
        for (const k in src) {
          if (k.startsWith('_')) continue;
          const nk = norm(k);
          if (!nk.includes(na) || !nk.includes(nb)) continue;
          if (avoid.some(x => nk.includes(norm(x)))) continue;
          const v = src[k];
          if (v !== '' && v !== null && v !== undefined) return v;
        }
      }
    }
    return '';
  },

  // --- 销量库存大表 ---
  mapSales(data) {
    if (data.length > 0) {
      console.log('[mapSales] sample keys:', Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 25));
      debugLog('[mapSales] 优先级字段测试: ' + this.getField(data[0], ['优先级']));
      const sampleDo = this.getField(data[0], ['未收订单（按需更新）', '未收订单', '国内订单']);
      const doKeys = Object.keys(data[0]).filter(k => /未收订单|国内订单/.test(k));
      debugLog('[mapSales] 国内订单匹配: sample=' + sampleDo + ', 命中keys=' + doKeys.join(', '));
    }
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      const gc = (groupKws, subKws) => this.getFieldComposite(obj, groupKws, subKws);
      // 国内订单：优先匹配销量表里“未收订单（按需更新）”列，若未命中再兜底任何含“未收订单/国内订单”的列
      let domesticOrder = get(['未收订单（按需更新）', '未收订单', '国内订单']);
      if (domesticOrder === '' || domesticOrder === undefined) {
        const rawKeys = Object.keys(obj).filter(k => !k.startsWith('_'));
        const fallbackKey = rawKeys.find(k => /未收订单|国内订单/.test(k));
        if (fallbackKey) domesticOrder = obj[fallbackKey];
      }
      // 仅保留指定的精简字段（连同 _raw 等内部字段），不再展开整行原始列，减小体积、便于云端同步
      const extra = {};
      for (const k in obj) { if (k.startsWith('_')) extra[k] = obj[k]; }
      return Object.assign(extra, {
        channel: gfExact(obj, ['渠道']),
        channelSku: get(['渠道sku', 'sku']),
        isFba: get(['是否fba']),
        isCombo: get(['是否组合']),
        isPo: get(['是否po', '是否po产品', 'po产品']),
        country: get(['国家']),
        displayName: get(['显示名称', 'ns名称']),
        salesStatus: get(['销售状态']),
        priority: get(['优先级']),
        priorityBuyer: get(['采购员', '采购负责人', '采购人', 'purchaser']),
        opManager: get(['运营负责人', '运营']),
        planManager: get(['计划负责人', '计划员']),
        sales3d: get(['3d']),
        monthlySales: get(['正常库存月销', '月销']),
        // 销量大表近三月销量列（T-2 口径：实际表头月份即展示月份）。窗口随系统月自动滚动，当前为 26-10/26-11/26-12。
        // 仅用「年-月」关键词，避免裸「N月」误命中「N月发货目标」等交付列。
        salesJun: get([YM_PREV2, M_PREV2.year + '年' + M_PREV2.month, YM2_PREV2]),
        salesJul: get([YM_PREV, M_PREV.year + '年' + M_PREV.month, YM2_PREV]),
        salesAug: get([YM_NOW, M_NOW.year + '年' + M_NOW.month, YM2_NOW]),
        overseasStock: get(['海外仓总库存', '海外仓']),
        inTransit: gfExact(obj, ['在途（T-2）', '在途(T-2)', '在途']),
        domesticStock: get(['国内实仓库存', '国内实仓']),
        domesticOrder,
        availableDays: get(['可售天数']),
        // 交付相关字段统一改指销量大表(sales)的当前月列；当前月新表未上传时回退上月，避免整列空白。
        // v364：月份目标一律走 gfMonthTarget（带 (T)/(T-2) 表头精确命中），绝不用包含匹配——
        // 否则转 1 月后 `1月发货目标` 会被 `11月发货目标（T-2）` 抢先命中。
        augTarget: gfMonthTarget(obj, MONTH_NOW) || gc([MONTH_NOW], ['目标']) || gfMonthTarget(obj, MONTH_PREV) || gc([MONTH_PREV], ['目标']),
        deliveryQty: get([MONTH_NOW + '交付数量']) || gc([MONTH_NOW], ['交付数量', '交付']) || get([MONTH_PREV + '交付数量']) || gc([MONTH_PREV], ['交付数量', '交付']),
        remainingDelivery: get([MONTH_NOW + '剩余交付']) || gc([MONTH_NOW], ['剩余交付', '剩余']) || get([MONTH_PREV + '剩余交付']) || gc([MONTH_PREV], ['剩余交付', '剩余']),
        waitContainer: get([MONTH_NOW + '待装柜']) || gc([MONTH_NOW], ['待装柜']) || get([MONTH_PREV + '待装柜']) || gc([MONTH_PREV], ['待装柜']),
        loading: get([MONTH_NOW + '装柜中']) || gc([MONTH_NOW], ['装柜中', '装柜']) || get([MONTH_PREV + '装柜中']) || gc([MONTH_PREV], ['装柜中', '装柜']),
        waitShip: get([MONTH_NOW + '待发货']) || gc([MONTH_NOW], ['待发货']) || get([MONTH_PREV + '待发货']) || gc([MONTH_PREV], ['待发货']),
        shipped: get([MONTH_NOW + '已发货']) || gc([MONTH_NOW], ['已发货']) || get([MONTH_PREV + '已发货']) || gc([MONTH_PREV], ['已发货']),
        logisticsPending: get([MONTH_NOW + '物流未处理']) || gc([MONTH_NOW], ['物流未处理', '未处理']) || get([MONTH_PREV + '物流未处理']) || gc([MONTH_PREV], ['物流未处理', '未处理']),
        sepOnShelf: get([MONTH_NOW + '预计上架（T-2）', MONTH_NOW + '预计上架(T-2)', MONTH_NOW + '预计上架']) || get([MONTH_PREV + '预计上架（T-2）', MONTH_PREV + '预计上架(T-2)', MONTH_PREV + '预计上架']),
        warehouseType: get(['目的仓类型', '仓类型']),
        // 品类 / 新品 / PO 标记
        bigCategory: get(['大类']),
        catL1: get(['一级类目', '一级品类']),
        catL2: get(['二级类目', '二级品类']),
        isNewProduct: get(['新品', '是否新品', '新品标记']),
      });
    });
  },

  // --- 运营看板明细（库存/到货/断货）---
  mapOpsDetail(data) {
    if (data.length > 0) {
      console.log('[mapOpsDetail] sample keys:', Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 25));
    }
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      return {
        channel: gfExact(obj, ['渠道']),
        channelSku: get(['渠道sku', '渠道SKU', 'sku']),
        isFba: get(['是否fba']),
        isCombo: get(['是否组合']),
        isPo: get(['是否po', '是否po产品', 'po产品']),
        country: get(['国家']),
        stockoutDate: get(['预计断货日期']),
        nextBatchDate: get(['最近批次预计到货日期']),
        nextBatchQty: get(['最近批次数量', '最近批次上架数量']), // v378：兼容看板口径列名
        stockHealthStatus: get(['库存健康状态']),
      };
    });
  },

  // --- 预估销量表（周度监控明细表）---
  mapEstSales(data) {
    if (data.length > 0) {
      console.log('[mapEstSales] sample keys:', Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 25));
    }
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      return {
        channel: gfExact(obj, ['渠道']),
        channelSku: get(['渠道sku', '渠道SKU', 'sku']),
        isFba: get(['是否fba']),
        isCombo: get(['是否组合']),
        country: get(['国家']),
        // 预估销量取周度监控明细表「YYYY-M预估销量」列（主表「M月预估销量」），随系统月自动切换。
        sepEstSales: get([YM_NOW + '预估销量', YM_NOW + ' 预估销量', MONTH_NOW + '预估销量']),
      };
    });
  },

  // --- 预测主表（销售预估表）---
  // 五键匹配；2701-2712 为预估（运营可在线改），2601-2612 为历史（只读），
  // 2501-2512 也读进来但不占列宽、放 SKU 弹窗展示。
  // 运营在线改过的字段保存在 _edited 子对象里，覆盖上传时整表替换（用户确认：重新上传=覆盖运营修改）。
  // --- 预测主表：v293 严格按用户给的 30 列表头解析，其余字段一概不读（由 6平台表负责）---
  mapForecast(data) {
    if (data.length > 0) debugLog('[mapForecast] sample keys: ' + Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 40).join(', '));
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      const g = (label) => this.getField(obj, [label]);
      const row = {
        reportMonth: get(['提报月份']),
        platform: get(['平台', '平台名称']),
        channel: gfExact(obj, ['渠道']),
        channelSku: get(['渠道sku', 'sku', '渠道SKU']),
        isFba: get(['是否fba', 'fba']),
        isCombo: get(['是否组合', '组合']),
        isPo: get(['是否po', 'po']),
        country: get(['国家', '目的国家']),
        opManager: get(['运营负责人', '运营']),
        _edited: {},
      };
      Object.assign(row, {
        ...Object.fromEntries(MAIN_HIST_MONTHS.map(m => ['h' + m, g(m)])),
        ...Object.fromEntries(FUTURE_MONTHS.map(m => ['p' + m, g(m)])),
        forecastNote: g('预测备注') || g('销售预估备注'),
        coverNode: g('覆盖时间节点'),
        shipTotal: get(['发货总量']),
        ...Object.fromEntries(SHIP_MONTHS.map(m => ['s' + m, g(m + '-发货')])),
        shipNote: g('发货备注'),
      });
      return row;
    });
  },

  // --- 6平台表：v294 严格按用户给的精简字段清单解析（独立云端表，按六键回灌补空，不覆盖主表/销量大表）---
  // 字段清单即源 Excel 的真实表头；历史月表头是「2025-1 / 2026-1」格式（不是 2501/2601），这里做转换。
  mapPlatform6(data) {
    if (data.length > 0) debugLog('[mapPlatform6] sample keys: ' + Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 60).join(', '));
    const histLabel = (m) => '20' + m.slice(0, 2) + '-' + parseInt(m.slice(2), 10); // 2601 -> 2026-1
    // v328：采购订单 = 未收订单 + 待审批订单（两列都空则留空，避免把空值写成 0）
    const orderSum = (...vals) => {
      let sum = 0, has = false;
      vals.forEach(v => {
        if (v === '' || v == null) return;
        const n = fcNum(v);
        if (!isNaN(n)) { sum += n; has = true; }
      });
      return has ? Math.round(sum * 100) / 100 : '';
    };
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      const row = {
        // 六键身份（用于与预测主表匹配）
        platform: get(['平台', '平台名称']),
        channel: gfExact(obj, ['渠道']), channelSku: get(['渠道sku', 'sku', '渠道SKU']),
        isFba: get(['是否fba', 'fba']), isCombo: get(['是否组合', '组合']),
        isPo: get(['是否po产品', '是否po', 'po']), country: get(['国家', '目的国家']),
        // 属性
        goodsId: get(['货品id', '货品ID']),
        displayName: get(['显示名称']),
        bigCategory: get(['大类']),
        isNewProduct: get(['新品标记', '新品']),
        salesStatus: gfExact(obj, ['销售状态']),
        isBiasWarehouse: get(['是否偏仓', '偏仓']),
        priority: get(['优先级']),
        priorityBuyer: get(['采购员', '采购负责人']),
        opManager: get(['运营负责人', '运营']),
        planManager: get(['计划负责人', '计划员']),
        cancelDays: get(['接单/计划后可取消天数', '接单/计划后可取消天数(天)', '可取消天数']),
        // 销量 / 月销
        sales30d: get(['30d(t-2)', '30d']),
        weightedSales: get(['加权月销']),
        monthlySales: get(['正常库存月销']),
        // 库存
        overseasTotal: get(['海外仓总库存', '海外总库存']),
        inTransit: gfExact(obj, ['在途（T-2）', '在途(T-2)', '在途']),
        domesticProcess: get(['国内处理']),
        domesticStock: get(['国内实仓库存']),
        // 可售天数
        availableDays: get(['在库可售天数', '可售天数']),
        availableDaysTransit: get(['在库+在途可售天数', '在库在途可售天数']),
        // 交付（当前月 / 下月，随系统月份自动切换；固定 12月/1月 兜底兼容老表）
        augTarget: gfMonthTarget(obj, MONTH_NOW) || gfMonthTarget(obj, '12月'),
        waitContainer: get([MONTH_NOW + '待装柜', '12月待装柜']),
        loading: get([MONTH_NOW + '装柜中', '12月装柜中']),
        waitShip: get([MONTH_NOW + '待发货', '12月待发货']),
        shipped: get([MONTH_NOW + '已发货', '12月已发货']),
        deliveryQty: get([MONTH_NOW + '交付数量', '12月交付数量']),
        remainingDelivery: get([MONTH_NOW + '剩余交付', '12月剩余交付']),
        logisticsPending: get([MONTH_NOW + '物流未处理', '12月物流未处理']),
        // v381：1月目标不再从 6平台表取，改由「整体交付明细」xlsx 匹配（见 buildForecastRows 的 delivIndex）
        // 财务 / 生产
        productionCycle: get(['生产周期']),
        moq: get(['起订量']),
        boxSpec: get(['箱规']),
        // v381：6平台表把累计/实时/预估利润率合并成了一列「公司级利润」，负利润打标也改看这一列
        companyProfit: get(['公司级利润']),
        latestGmw: get(['最新gmw', 'gmw']),
        domesticOrder: orderSum(
          get(['未收订单(T)', '未收订单']),
          get(['待审批订单(T)', '待审批订单'])
        ),
        approvalNote: get(['陈总年底备货备注', '陈总审批年底备货备注', '年底备货备注']),
        afterSalesRate: get(['售后率']),
        // v332：库龄大于180库存（滞销打标）+ 断货日期 / 最近批次上架日期（看板新列，按 sku+渠道+是否组合+国家 4 键匹配）
        aged180Stock: get(['库龄大于180库存(T-2)', '库龄大于180库存']),
        p6StockoutDate: get(['断货日期', '预计断货日期']),
        p6OnShelfDate: get(['最近批次上架日期']) || get(['上架日期', '最近上架日期']),
      };
      // 历史销量：2025-1..2025-12 / 2026-1..2026-12（T-2）。用「YYYY-M」表头匹配，兼容原名。
      // v296：空值不写入——多数行只有近几个月有历史值，24 个空字段全存会白白撑大云端体积。
      HIST2_MONTHS.concat(HIST_MONTHS).forEach(m => {
        const v = get([histLabel(m), m]);
        if (v !== '' && v != null) row['h' + m] = v;
      });
      return row;
    });
  },

  // --- v310：年底备货量（管理员上传）——按六键聚合，缺六键时按 SKU 兜底匹配 ---
  mapYearEndQty(data) {
    const map = new Map();
    (data || []).forEach(obj => {
      const get = (kws) => this.getField(obj, kws);
      const sku = get(['渠道sku', 'sku', '渠道SKU']);
      const qtyRaw = gfExact(obj, ['年底备货量', '年底备货数量', '备货量', '数量']);
      if (sku === '' || sku == null || qtyRaw === '' || qtyRaw == null) return;
      const n = parseFloat(String(qtyRaw).replace(/,/g, ''));
      if (isNaN(n)) return;
      const channel = gfExact(obj, ['渠道']), isFba = get(['是否fba', 'fba']), isCombo = get(['是否组合', '组合']),
        isPo = get(['是否po产品', '是否po', 'po']), country = get(['国家', '目的国家']);
      const row = {
        channel: channel || '', channelSku: sku, isFba: isFba || '', isCombo: isCombo || '',
        isPo: isPo || '', country: country || '', qty: n,
      };
      row._key = forecastSixKey(row);
      row._skuKey = normalizeText(String(sku));
      const k = row._key;
      const prev = map.get(k);
      if (prev) prev.qty = Math.round((prev.qty + n) * 10) / 10;
      else map.set(k, row);
    });
    return [...map.values()];
  },

  // v364：沃尔玛目标表——只取 渠道 / 渠道SKU / 是否FBA / 是否组合 / 1月发货目标。
  // 所有键字段走 gfExact（标准化完全相等），目标走 gfMonthTarget（带 (T) 表头精确），
  // 全程不触发包含匹配。同四键后上传的覆盖先上传的。
  mapWalmart(data) {
    const map = new Map();
    (data || []).forEach(obj => {
      const target = gfMonthTarget(obj, '1月') || gfMonthTarget(obj, MONTH_NEXT);
      const row = {
        channel: gfExact(obj, ['渠道']),
        channelSku: gfExact(obj, ['渠道SKU', '渠道sku', 'sku']),
        isFba: gfExact(obj, ['是否FBA', '是否fba']),
        isCombo: gfExact(obj, ['是否组合']),
        nextMonthTarget: target,
      };
      if (row.channelSku === '' || row.channelSku == null || target === '' || target == null) return;
      const k = walmartKey(row);
      if (k) map.set(k, row);
    });
    debugLog('[mapWalmart] 解析 ' + (data || []).length + ' 行 → 四键去重后 ' + map.size + ' 条');
    return [...map.values()];
  },

  // --- 发货交付明细 ---
  mapDelivery(data) {
    debugLog('[mapDelivery] 输入' + data.length + '行');
    if (data.length > 0) {
      debugLog('[mapDelivery] 表头字段: ' + Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 25).join(', '));
    }
    // v381：识别这份明细属于哪个月（表头「1月目标 / 1月发货目标」…），后面的目标与预测表列名都跟着它走
    let fileMonth = '';
    if (data.length > 0) {
      for (const k of Object.keys(data[0])) {
        if (k.startsWith('_')) continue;
        const mt = String(k).match(/^(\d{1,2})月(?:发货)?目标/);
        if (mt) { fileMonth = mt[1] + '月'; break; }
      }
    }
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      const gc = (groupKws, subKws) => this.getFieldComposite(obj, groupKws, subKws);
      // 目标列：表头是「N月目标」或「N月发货目标」（旧版 9 月表是「9月目标」）
      const monthTarget = fileMonth
        ? (gfExact(obj, [fileMonth + '目标', fileMonth + '发货目标']) || gc([fileMonth], ['目标']))
        : '';
      const mapped = {
        ...obj,
        deliveryMonth: fileMonth,
        channel: gfExact(obj, ['渠道']),
        channelSku: get(['渠道sku']),
        comboSku: this._getComboSku(obj),
        isFba: get(['是否fba']),
        isCombo: get(['是否组合']),
        country: get(['目的国家', '目的国', '国家']),
        warehouseType: get(['目的仓类型', '仓类型']),
        priority: get(['优先级']),
        buyer: get(['采购负责人', '采购员']),
        opManager: get(['运营负责人']),
        displayName: get(['显示名称']),
        augTarget: monthTarget || get(['9月目标']) || gc(['9月'], ['目标']),
        deliveryQty: get(['交付数量']) || gc([fileMonth || '9月'], ['交付数量', '交付']),
        remainingDelivery: get(['剩余交付']) || gc([fileMonth || '9月'], ['剩余交付', '剩余']),
        waitContainer: get(['待装柜']) || gc([fileMonth || '9月'], ['待装柜']),
        loading: get(['装柜中']) || gc([fileMonth || '9月'], ['装柜中', '装柜']),
        waitShip: get(['待发货']) || gc([fileMonth || '9月'], ['待发货']),
        shipped: get(['已发货']) || gc([fileMonth || '9月'], ['已发货']),
        logisticsPending: get(['物流未处理']) || gc([fileMonth || '9月'], ['物流未处理', '未处理']),
        // v387：1月块补充「上月未交转接 / 物流未处理转接」
        prevUnshippedTransfer: gfExact(obj, ['上月未交转接', fileMonth + '上月未交转接']) || get(['上月未交转接']),
        logiPendingTransfer: gfExact(obj, ['物流未处理转接', fileMonth + '物流未处理转接']) || get(['物流未处理转接']),
      };
      return mapped;
    });
  },

  // --- 供应商追踪（多行表头，复合key匹配） ---
  mapSupplier(data, headers = []) {
    console.log('[mapSupplier] data length:', data.length);
    if (data.length > 0) {
      console.log('[mapSupplier] sample keys:', Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 30));
      console.log('[mapSupplier] sample _raw:', JSON.stringify(data[0]._raw || {}).slice(0, 600));
    }
    const mapped = data.map((obj, idx) => {
      const get = (kws) => this.getField(obj, kws);
      // 复合查找：月份分组+子字段
      const gc = (monthKws, subKws) => this.getFieldComposite(obj, monthKws, subKws);
      // 取第一个“非空”值；用 '' 视为未命中，避免 0/0.0 这类合法数值被 || 吞掉
      const first = (...vals) => {
        for (const v of vals) { if (v !== '' && v !== null && v !== undefined) return v; }
        return '';
      };
      // 按列位置推断无月份前缀的"采购备注"属于哪个月份：
      // 有些模板只写"采购备注"四个字（上面分组不是"9月"），导致 gc 匹配不到。
      // 这里从"9月交期/可交"等锚点列向右扫描，取第一个遇到的"采购备注"列。
      const findRemarkByPosition = (monthKw) => {
        if (!headers || headers.length === 0) return undefined;
        const normHeaders = headers.map(h => normalizeText(String(h || '')));
        const monthNorm = normalizeText(monthKw);
        const anchorIdx = normHeaders.findIndex(h =>
          h.includes(monthNorm) &&
          (h.includes('交期') || h.includes('可交') || h.includes('交付') || h.includes('目标') || h.includes('箱单'))
        );
        if (anchorIdx < 0) return undefined;
        for (let i = anchorIdx + 1; i < normHeaders.length; i++) {
          const h = normHeaders[i];
        // 如果先遇到下一个月的可交/交期/目标锚点，说明本月份区域已结束
        // 注意：不能用“箱单”作为边界，因为分组名“总发货计划箱单情况”会误触发。
        if (/[89]\s*月|10\s*月|11\s*月|12\s*月|2026(08|09|10|11|12)/.test(h) &&
            !h.includes(monthNorm) &&
            (h.includes('可交') || h.includes('交期') || h.includes('目标'))) break;
          if (h.includes('采购备注') || h.includes('备注')) {
            // 优先用原始列索引取值，避免重名列互相覆盖
            if (obj._values && i < obj._values.length) {
              const v = obj._values[i];
              if (v !== '' && v !== null && v !== undefined) return v;
            }
            const rawKey = headers[i];
            if (rawKey && obj._raw && rawKey in obj._raw) return obj._raw[rawKey];
            if (rawKey && rawKey in obj) return obj[rawKey];
            return undefined;
          }
        }
        return undefined;
      };
      // 兜底扫描：直接匹配失败时，按关键词模糊扫描所有列名（含 _raw 原始表头）
      const findLike = (must, avoid) => {
        const mustNorm = (must || []).map(normalizeText).filter(Boolean);
        const avoidNorm = (avoid || []).map(normalizeText).filter(Boolean);
        for (const src of [obj, obj._raw]) {
          if (!src) continue;
          for (const k in src) {
            if (k.startsWith('_')) continue;
            const nk = normalizeText(k);
            if (mustNorm.some(m => !nk.includes(m))) continue;
            if (avoidNorm.some(a => nk.includes(a))) continue;
            const v = src[k];
            if (v !== '' && v !== null && v !== undefined) return v;
          }
        }
        return '';
      };

      // 当前月分组跟随系统月（MONTH_NOW / MONTH_PREV 为全局统一常量）。
      // 若管理员上传的供应商追踪表尚未换版（仍只有上月列），逐字段回退到上月，避免整列空白。
      const gcM = (subs) => first(gc([MONTH_NOW], subs), gc([MONTH_PREV], subs));
      const getM = (sfx) => first(get([MONTH_NOW + sfx]), get([MONTH_PREV + sfx]));
      const remarkM = first(
        gc([MONTH_NOW + '交期回复', MONTH_NOW], ['采购备注', '备注']),
        gc([MONTH_PREV + '交期回复', MONTH_PREV], ['采购备注', '备注']),
        findRemarkByPosition(MONTH_NOW), findRemarkByPosition(MONTH_PREV)
      );
      const dateM = first(
        gc([MONTH_NOW], ['待交付箱单交期']), gc([MONTH_NOW], ['交期']), gc([MONTH_NOW], ['日期']), get([MONTH_NOW + '交期']),
        gc([MONTH_PREV], ['待交付箱单交期']), gc([MONTH_PREV], ['交期']), gc([MONTH_PREV], ['日期']), get([MONTH_PREV + '交期'])
      );
      // 8月交期（历史字段）与当前月交期
      const augDateRaw = gc(['8月'], ['待交付箱单交期']) || gc(['8月'], ['交期']) || gc(['8月'], ['日期']) || get(['8月交期']);
      const sepDateRaw = dateM;
      const octDateRaw = dateM;

      const result = {
        ...obj,
        channel: gfExact(obj, ['渠道']),
        channelSku: get(['渠道sku']),
        comboSku: this._getComboSku(obj),
        isCombo: get(['是否组合']),
        isFba: get(['是否fba']),
        country: get(['目的国家', '目的国']),
        supplier: get(['供应商']),
        supplierStatus: get(['供应商状态']),
        salesStatus: get(['销售状态']),
        buyer: get(['采购员']),
        displayName: first(get(['显示名称']), get(['NS名称']), get(['ns名称'])),
        category: first(
          get(['品类']), get(['品类名称']), get(['NS品类']), get(['NS名称']),
          get(['类目']), get(['产品类目']), get(['产品类别']), get(['类别']),
          findLike(['品类', '类目', '类别', 'ns名称', 'ns品类'], [])
        ),
        planner: get(['计划员']),
        // 箱单字段（v279）：运营/计划主表「11月现货箱单/待交付箱单」用 aug* 前缀（历史遗留），
        // 数据源指向供应商追踪表的当前月分组（11月；表未换版时回退 10月）。
        augSpotBox: first(gcM(['现货箱单', '现货']), getM('现货箱单')),
        augPendingBoxCombo: first(gcM(['待交付箱单-组合配件', '待交付箱单组合配件']), getM('待交付箱单-组合配件')),
        augPendingBox: first(gcM(['待交付箱单']), getM('待交付箱单')),
        // 以下 aug* 可交/交期/备注字段保持匹配 8 月（历史字段，当前界面不再显示），避免和批量上传模板中的"8月"列冲突。
        augDeliverable: gc(['8月'], ['可交数量', '可交']),
        augDeliveryDate: excelDateToText(augDateRaw, 8),
        augRemark: first(gc(['8月交期回复', '8月'], ['采购备注', '备注']), findRemarkByPosition('8月')),
        // sep* 字段（v279）：改指当前月列 —— 运营/计划主表「11月可交数量/11月交期/11月采购备注」
        sepSpotBox: gcM(['现货箱单', '现货']),
        sepPendingBoxCombo: first(gcM(['待交付箱单-组合配件', '待交付箱单组合配件']), getM('待交付箱单-组合配件')),
        sepPendingBox: first(gcM(['待交付箱单']), getM('待交付箱单')),
        // 「202610目标 / 202611目标」是供应商追踪表里固定的未来月目标列，不随当前月切换。
        sepTargetSup: first(get(['202610目标']), get(['10月目标']), get(['202610']), gc(['10月'], ['目标']), gc(['202610'], ['目标'])),
        sepDeliverable: gcM(['可交数量', '可交']),
        sepDeliveryDate: excelDateToText(sepDateRaw, M_NOW.month),
        sepRemark: remarkM,
        // 当前月（采购页可编辑字段 oct*）
        octSpotBox: gcM(['现货箱单', '现货']),
        octPendingBoxCombo: first(gcM(['待交付箱单-组合配件', '待交付箱单组合配件']), getM('待交付箱单-组合配件')),
        octPendingBox: first(gcM(['待交付箱单']), getM('待交付箱单')),
        octTargetSup: first(get(['202610目标']), get(['10月目标']), get(['202610']), get(['10月']), gc(['10月'], ['目标']), gc(['202610'], ['目标'])),
        novTargetSup: first(get(['202611目标']), get(['11月目标']), get(['202611']), get(['11月']), gc(['11月'], ['目标']), gc(['202611'], ['目标'])),
        octDeliverable: gcM(['可交数量', '可交']),
        octDeliveryDate: excelDateToText(octDateRaw, M_NOW.month),
        octRemark: remarkM,
      };

      // Debug: 第一行的交期匹配结果
      if (idx === 0) {
        console.log('[mapSupplier] 交期匹配 debug:', {
          'augDateRaw': augDateRaw, 'augDeliveryDate': result.augDeliveryDate,
          'sepDateRaw': sepDateRaw, 'sepDeliveryDate': result.sepDeliveryDate,
          'augDeliverable': result.augDeliverable,
        });
        debugLog('[mapSupplier] 交期匹配: augDateRaw=' + augDateRaw + ' → ' + result.augDeliveryDate + ' | augDeliverable=' + result.augDeliverable);
        debugLog('[mapSupplier] 组合SKU(首行)=' + result.comboSku + ' | _raw组合列示例=' + JSON.stringify(Object.fromEntries(Object.entries(obj._raw || {}).filter(([k]) => normalizeText(k).includes('组合') || normalizeText(k).includes('sku')).slice(0, 6))));
      }

      return result;
    });

    // 组合SKU 自动兜底：供应商追踪表里，若某行「是否组合」字段为"是"，
    // 但其组合SKU 为空，则取本行的渠道SKU 填入组合SKU 列。
    // 仅当本行组合SKU 为空时才补，避免覆盖已手动填好的值。
    for (const r of mapped) {
      const ic = normalizeText(String(r.isCombo || ''));
      const comboLike = ic.includes('组合') || ['是', 'y', 'yes', 'true', '1'].includes(ic);
      if (comboLike && !String(r.comboSku || '').trim()) {
        r.comboSku = String(r.channelSku || '').trim() || '';
      }
    }

    return mapped;
  },

  // --- 取消订单 ---
  mapCancel(data) {
    if (data.length > 0) {
      debugLog('[mapCancel] 字段: ' + Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 15).join(', '));
    }
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      return {
        ...obj,
        channel: gfExact(obj, ['渠道']),
        channelSku: get(['渠道sku', '渠道 sku', 'sku', 'SKU']),
        buyer: get(['采购员', '采购负责人']),
        // 2026-09 新版供应商库存表：工厂库存列(E列)；旧表为 供应商库存
        cancelSupplierStock: get(['工厂库存', '供应商库存', '库存']),
      };
    });
  },

  // --- NS订单和供应商库存差异：只取 采购负责人/供应商编码/SKU/呆滞(件) ---
  mapNsStock(data) {
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      const sku = String(get(['SKU']) || '').trim();
      const qtyRaw = get(['呆滞（件）', '呆滞(件)', '呆滞件', '呆滞']);
      const qty = parseFloat(String(qtyRaw == null ? '' : qtyRaw).replace(/,/g, ''));
      return {
        buyer: String(get(['采购负责人', '采购员', '负责人']) || '').trim(),
        supplierCode: String(get(['供应商编码', '供应商代码', '供应商编号']) || '').trim(),
        sku,
        channelSku: sku,
        stockQty: isNaN(qty) ? 0 : qty,
      };
    }).filter(r => r.sku);
  },

  // --- 需补订单 ---
  mapReplenish(data) {
    debugLog('[mapReplenish] 输入' + data.length + '行');
    if (data.length > 0) debugLog('[mapReplenish] 字段: ' + Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 15).join(', '));
    // 构建白名单索引：供应商 -> 采购负责人
    const whitelist = Store.getData('whitelist');
    const wlMap = {};
    whitelist.forEach(w => {
      const sKey = normalizeText(w.supplier);
      if (sKey && w.buyer) {
        if (!wlMap[sKey]) wlMap[sKey] = [];
        wlMap[sKey].push(w.buyer);
      }
    });

    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      let buyer = get(['采购员', '采购负责人', '负责人']);
      const supplier = get(['供应商']);
      // 如果没有采购员，从白名单按供应商查找
      if (!buyer && supplier) {
        const wlBuyers = wlMap[normalizeText(supplier)];
        if (wlBuyers && wlBuyers.length > 0) buyer = wlBuyers[0];
      }
      return {
        ...obj,
        channelSku: get(['渠道sku', 'sku']),
        supplier: supplier,
        buyer: buyer,
      };
    });
  },

  // --- 白名单（整合原供货清单：按 SKU 维护供应商/品类/采购负责人/状态/交期/供货类型） ---
  mapWhitelist(data) {
    debugLog('[mapWhitelist] 输入' + data.length + '行');
    if (data.length > 0) debugLog('[mapWhitelist] 字段: ' + Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 15).join(', '));
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      return {
        ...obj,
        channelSku: get(['渠道SKU', '渠道sku', 'sku']),
        supplier: get(['供应商ID', '供应商']),
        category: get(['供应类别', '品类', '品类名称']),
        buyer: get(['采购负责人', '负责人', '采购员']),
        supplierStatus: get(['供应商状态']),
        leadTime: get(['供应商交期(天)', '供应商交期', '交期']),
        supplyType: get(['供货类型（主供/备供）', '供货类型', '主供/备供']),
      };
    });
  },

  // --- 货品表（SKU + 品类，用于采购页品类兜底） ---
  mapGoods(data) {
    debugLog('[mapGoods] 输入' + data.length + '行');
    if (data.length > 0) debugLog('[mapGoods] 字段: ' + Object.keys(data[0]).filter(k => !k.startsWith('_')).slice(0, 15).join(', '));
    return data.map(obj => {
      const get = (kws) => this.getField(obj, kws);
      return {
        ...obj,
        channelSku: get(['sku', '渠道sku', '渠道SKU', 'SKU', '渠道Sku']),
        category: get(['品类', '类目', 'category', '品類']),
      };
    });
  }
};

// ===== 上传覆盖 / 追加合并 =====
// 各上传类型在“追加模式”（取消勾选覆盖）下的去重主键：
// 旧数据保留，新数据中主键相同的行覆盖旧行，主键不同的新行追加。
const OVERWRITE_KEYFN = {
  // 白名单：一个 SKU 可对应多个供应商（主供/备供/独供），按 SKU+供应商+供货类型 去重
  whitelist: (r) => [r.channelSku, r.supplier, r.supplyType].map(v => normalizeText(String(v || ''))).join('|'),
  goods: (r) => normalizeText(String(r.channelSku || '')),
  // 取消/需补订单：按整行内容去重，避免同 SKU 多行被误合并成一行
  cancel: (r) => 'row:' + JSON.stringify(r),
  // 需补订单合并更新：以 SKU+供应商 为 key，匹配时保留采购交期字段
  replenish: (r) => [r.channelSku, r.supplier].map(v => normalizeText(String(v || ''))).join('|'),
  // 供应商追踪表：一行 = 某 SKU 在某采购员、某供应商下的独立跟踪记录。
  // 合并主键必须含「采购员(buyer)」与「供应商(supplier)」：
  // 否则同 SKU 不同采购员、或同 SKU+同采购员但不同供应商的行会被塌缩成一行而丢数据。
  supplier: (r) => [r.channel, r.channelSku, r.isFba, r.isCombo, r.country, r.buyer, r.supplier].map(v => normalizeText(String(v || ''))).join('|'),
  // 预测工作台三表：主键含平台
  forecast: (r) => forecastKey(r),
  platform6: (r) => forecastKey(r),
  // 年底备货量源表没有平台列，仍按六键（渠道+SKU+FBA+组合+PO+国家）
  year_end_qty: (r) => forecastSixKey(r),
};

// 预测工作台统一主键（v321）：平台 + 渠道 + 渠道SKU + 是否FBA + 是否组合 + 是否PO + 国家
// 同一渠道+SKU 在不同平台会对应不同运营负责人（如洪静芬 292 行、Amazon/eBay 各自独立），
// 必须把平台纳入主键，禁止跨平台按渠道+SKU 聚合（否则人名/行数被吞）。
function forecastKey(r) {
  return [r.platform, r.channel, r.channelSku, r.isFba, r.isCombo, r.isPo, r.country]
    .map(v => normalizeText(String(v || ''))).join('|');
}
// 六键（不含平台）：用于年底备货量（源表无平台列）以及6平台表匹配的兜底
function forecastSixKey(r) {
  return [r.channel, r.channelSku, r.isFba, r.isCombo, r.isPo, r.country]
    .map(v => normalizeText(String(v || ''))).join('|');
}

// v319：判断运营负责人是否为有效人名（过滤 Excel #N/A 错误码 -2146826246 / 0 等脏值）
function fcValidOpName(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (/^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)$/i.test(s)) return '';
  if (/^-\d{6,}$/.test(s)) return '';
  if (s === '0' || s === '0.0') return '';
  return s;
}
// 把若干人名按规范化去重后拼接（nameMatches 支持「、」分隔，人名过滤天然覆盖全部负责人）
function fcJoinOpNames(names) {
  const seen = new Set(), out = [];
  (names || []).forEach(v => {
    const s = fcValidOpName(v);
    if (!s) return;
    s.split(/[,，、/\n]+/).forEach(n => {
      const t = n.trim();
      if (!t) return;
      const key = normalizeText(t);
      if (key && !seen.has(key)) { seen.add(key); out.push(t); }
    });
  });
  return out.join('、');
}

// 预测主表同键多行聚合：预测/历史等数值列求和，文本列取首个非空值。
// v321：主键 = 平台+渠道+SKU+FBA+组合+PO+国家——同渠道+SKU 不同平台各自独立成行，
// 不再跨平台合并（源表 14631 行 → 仅 2 组同平台完全重复行合并 = 14629 行，洪静芬 292 行完整保留）。
// 同键组内多个运营名用「、」拼接（防御重复行丢人名），opManager 脏值（0 / -2146826246 等）过滤，
// 空值由 buildForecastRows 用6平台表同键（同平台）运营负责人回填。
// 注意：_edited（运营在线编辑值）不从文件读取，保留为空对象，由 ForecastUI 编辑时填入。
function aggregateForecastRows(rows) {
  // v296：只聚合预测主表自带的数值列（预估 2701-2712 + 发货总量 + 5 个发货月列；历史 2611/2612 保留兼容但不显示）
  const numFields = [...MAIN_HIST_MONTHS.map(m => 'h' + m), ...FUTURE_MONTHS.map(m => 'p' + m),
    'shipTotal', ...SHIP_MONTHS.map(m => 's' + m)];
  const map = new Map();
  const opNames = new Map();
  rows.forEach(r => {
    const k = forecastKey(r);
    if (!k || k === '|||||') return;
    if (!map.has(k)) {
      // 初始化：数值字段清零，文本字段取首行；这样首行也走统一累加逻辑，不会重复计数
      const init = { ...r, _edited: {} };
      numFields.forEach(f => { init[f] = ''; });
      init.opManager = '';
      map.set(k, init);
      opNames.set(k, []);
    }
    const out = map.get(k);
    if (fcValidOpName(r.opManager)) opNames.get(k).push(r.opManager);
    numFields.forEach(f => {
      const a = parseFloat(String(out[f] ?? '').replace(/,/g, ''));
      const b = parseFloat(String(r[f] ?? '').replace(/,/g, ''));
      if (!isNaN(b)) out[f] = (isNaN(a) ? 0 : a) + b;
      else if (out[f] === '' || out[f] == null) out[f] = r[f];
    });
    Object.keys(r).forEach(f => {
      if (f.startsWith('_') || numFields.includes(f) || f === 'opManager') return;
      if ((out[f] === '' || out[f] == null) && r[f] !== '' && r[f] != null) out[f] = r[f];
    });
  });
  map.forEach((out, k) => { out.opManager = fcJoinOpNames(opNames.get(k)); });
  return [...map.values()];
}

// ===== v310：年底备货量公式（公式建议 / 公式备注）=====
// 可售天数 = (海外仓总库存(T-2) + 在途(T-2)) / (公司级别销量 / 30)
// 公司级别销量 = 加权月销(T-2)*0.6 + 正常库存月销(T)*0.4（与 SKU 详情弹窗同口径）
// 断货日期 = 上传6平台表日期 + 可售天数；上架日期 = 可售天数<30 ? 上传日期+60 : 断货日期
// 断货日期在上架日期之后(含相等)：求和 2701–2707；否则从上架日期所在月开始、首月按剩余天数折算，求和到 2707
// v374：公式建议(原始加单量 raw) = 该和 - (海外仓总库存(T-2) + 在途(T-2)) - 管理员上传的年底备货量；
// 正数 => 按起订量/箱规取最小可行加单量，负数 => 暂缓，有呆滞风险
// v311/v312/v313 加单取整（用户口径）：①原始加单量 < 起订量×50% => 不加单（保留原始正数建议，备注「不加单（低于起订量）」）
// ②否则目标 = max(原始加单量, 起订量)，先按箱规向下取整避免加多；但起订量是最优级别（硬门槛），
//   向下取整若跌破起订量则向上凑到满足起订量的最小箱规倍数（15/20/4→20，45/50/4→52，45/40/4→44）
// ③暂缓（负数）不考虑起订量/箱规，四舍五入到整数（如 -30.4→-30，-22.5→-23）
function fcNum(v) {
  if (v === '' || v == null) return NaN;
  const s = String(v).replace(/,/g, '').replace(/%/g, '').trim();
  return s === '' ? NaN : parseFloat(s);
}
function fcLocalDate(ts) {
  if (!ts) return null;
  const d = new Date(ts);
  return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function fcAddDays(date, days) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + Math.floor(days));
  return d;
}
function fcDateStr(d) {
  if (!d) return '';
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// 四舍五入（正负对称：-22.5 → -23，避免 JS Math.round 对负数是向 +∞）
function fcRoundHalf(v) {
  return Math.sign(v) * Math.round(Math.abs(v));
}
// v329：按行算出「预估求和」与断货判定（供单行公式与渠道1全平台合并共用）
// 已断货判定：海外仓库存 + 在途 < 平均月销（公司级别销量 = 加权月销×0.6 + 正常库存月销×0.4），即可售天数 < 30
function fcForecastSumOf(row, uploadDate) {
  const ws = fcNum(row.weightedSales), ms = fcNum(row.monthlySales);
  const companySales = (isNaN(ws) ? 0 : ws) * 0.6 + (isNaN(ms) ? 0 : ms) * 0.4;
  const ov = fcNum(row.overseasTotal), it = fcNum(row.inTransit);
  const stockQty = ((isNaN(ov) ? 0 : ov) + (isNaN(it) ? 0 : it));
  const valid = !!uploadDate && companySales > 0 && !isNaN(ov) && !isNaN(it);
  const availableDays = companySales > 0 ? stockQty / (companySales / 30) : NaN;
  // v332：海外仓可售天数（只用海外仓总库存算，不含在途）
  const overseasDays = companySales > 0 && !isNaN(ov) ? (ov || 0) / (companySales / 30) : NaN;
  const stockout = companySales > 0 && !isNaN(ov) && !isNaN(it) && stockQty < companySales;
  if (!valid) return { valid: false, forecastSum: 0, companySales, stockQty, availableDays, overseasDays, stockout,
    stockoutDate: null, onShelfDate: null, stockoutDateStr: '' };
  const stockoutDate = fcAddDays(uploadDate, availableDays);
  const onShelfDate = availableDays < 30 ? fcAddDays(uploadDate, 60) : stockoutDate;
  let forecastSum = 0;
  const endIdx = FUTURE_MONTHS.indexOf('2707');
  // v372：预测窗口终点 = 2707 月末。断货日晚于该日时，整段预测期已被现有库存覆盖，
  // 不应再把 2701–2707 全额当作加单需求（修复「断货日在 28 年、却仍全额加单」的漏洞）
  const ymEnd = FUTURE_MONTHS[endIdx]; // '2707'
  const endY = 2000 + parseInt(ymEnd.slice(0, 2), 10), endM = parseInt(ymEnd.slice(2), 10);
  const windowEnd = new Date(endY, endM, 0, 23, 59, 59); // 2707 当月最后一天
  if (stockoutDate > windowEnd) {
    // forecastSum 保持 0 → raw = -年底备货量，按负数分支给「暂缓/分批发」
  } else if (stockoutDate >= onShelfDate) {
    for (let i = 0; i <= endIdx; i++) {
      const v = fcNum(row['p' + FUTURE_MONTHS[i]]);
      if (!isNaN(v)) forecastSum += v;
    }
  } else {
    const y = onShelfDate.getFullYear(), m = onShelfDate.getMonth() + 1;
    const daysInMonth = new Date(y, m, 0).getDate();
    const remainDays = daysInMonth - onShelfDate.getDate() + 1;
    const startIdx = FUTURE_MONTHS.indexOf(String(y).slice(2) + String(m).padStart(2, '0'));
    for (let i = Math.max(0, startIdx); i <= endIdx; i++) {
      const v = fcNum(row['p' + FUTURE_MONTHS[i]]);
      if (isNaN(v)) continue;
      forecastSum += (i === startIdx) ? v / daysInMonth * remainDays : v;
    }
  }
  // v376：overdue = 断货日超 2707 月末（预测窗口被库存覆盖、求和清零），供暂缓分支区分口径
  const overdue = stockoutDate > windowEnd;
  return { valid: true, forecastSum, companySales, stockQty, availableDays, overseasDays, stockout, overdue,
    stockoutDate, onShelfDate, stockoutDateStr: fcDateStr(stockoutDate) };
}
// v374：现有库存扣减项 = 海外仓总库存(T-2) + 在途(T-2)（按用户口径去掉国内实仓库存）
function fcStockDeduct(row) {
  const ov = fcNum(row.overseasTotal), it = fcNum(row.inTransit);
  return (isNaN(ov) ? 0 : ov) + (isNaN(it) ? 0 : it);
}
// v329：原始加单量 → 建议数量与备注（含「已断货不缓发，改分批发」例外）
// v376：暂缓分支分流——仅「断货日超 2707（overdue）」时暂缓量 = −年底备货量；
//       2707 及以前的暂缓量仍按具体公式 raw 四舍五入（v312 口径）。加单 / 分批发两分支不动。
//       第 5/6 参数缺省时回退旧行为 fcRoundHalf(raw)，兼容历史调用。
function fcApplyOrderNote(raw, moq, box, stockout, yearEndQty, overdue) {
  const moqV = (!isNaN(moq) && moq > 0) ? moq : 0;
  const boxV = (!isNaN(box) && box > 0) ? box : 0;
  let suggest = raw, note = '';
  if (raw < 0) {
    if (stockout) {
      // v329：库存+在途已低于月销（断货），不算缓发，只备注分批发
      suggest = 0;
      note = '分批发';
    } else {
      // v376：超2707 → 暂缓量 = −年底备货量；否则仍按 raw 公式算的量
      const q = fcNum(yearEndQty);
      suggest = (overdue && !isNaN(q)) ? fcRoundHalf(-q) : fcRoundHalf(raw);
      // v377：建议为 0 时不写「暂缓」，直接显示「有呆滞风险」（负数才带「暂缓，」）
      note = suggest === 0 ? '有呆滞风险' : '暂缓，有呆滞风险';
    }
  } else if (raw > 0) {
    if (moqV > 0 && raw < moqV * 0.5) {
      // v311：初始加单量低于起订量一半 => 不加单，保留原始正数建议供参考
      note = '不加单（低于起订量）';
    } else {
      const base = Math.max(raw, moqV);
      // v313：起订量是最优级别（硬门槛）——先按箱规向下取整避免加多，
      // 但若向下取整会跌破起订量，则向上凑到满足起订量的最小箱规倍数（如 45/起订50/箱规4 → 52）
      let target = boxV > 0 ? Math.floor(base / boxV + 1e-9) * boxV : Math.floor(base + 1e-9);
      if (target < moqV) {
        target = boxV > 0 ? Math.ceil(moqV / boxV - 1e-9) * boxV : Math.ceil(moqV);
      }
      suggest = target > 0 ? target : 0;
      note = target > 0 ? '加单' : '不加单（不足一箱）';
    }
  }
  return { suggest, note };
}
function fcYearEndFormula(row, uploadDate, yearEndQty) {
  const s = fcForecastSumOf(row, uploadDate);
  if (!s.valid) return { suggest: '', note: '' };
  const qty = fcNum(yearEndQty);
  // v374：raw = 预估求和 − (海外仓总库存+在途) − 年底备货量
  const deduct = fcStockDeduct(row);
  const raw = Math.round((s.forecastSum - deduct - (isNaN(qty) ? 0 : qty)) * 10) / 10;
  const res = fcApplyOrderNote(raw, fcNum(row.moq), fcNum(row.boxSpec), s.stockout, (isNaN(qty) ? 0 : qty), s.overdue);
  return { ...res, availableDays: s.availableDays, overseasDays: s.overseasDays, stockoutDate: s.stockoutDate,
    onShelfDate: s.onShelfDate, stockoutDateStr: s.stockoutDateStr, forecastSum: s.forecastSum, raw, stockout: s.stockout, deduct };
}

// 预测主表投影：与 6平台表合并成最终展示行（主表为底，补表只填空缺，不覆盖运营编辑）
// v316：年底备货量逐级匹配索引（六键 → 渠道+SKU → 唯一SKU），绝不把不同渠道的备货量相加
function fcYearEndQtyIndex(yeRows) {
  const byKey = new Map(), byChanSku = new Map(), bySku = new Map();
  (yeRows || []).forEach(r => {
    const q = fcNum(r.qty) || 0;
    const norm = v => normalizeText(String(v == null ? '' : v));
    const ch = norm(r.channel), sk = norm(r.channelSku);
    const full = r._key || forecastKey(r);
    byKey.set(full, (byKey.get(full) || 0) + q);
    if (sk) {
      const cs = ch + '|' + sk;
      byChanSku.set(cs, (byChanSku.get(cs) || 0) + q);
      if (!bySku.has(sk)) bySku.set(sk, new Map());
      const chMap = bySku.get(sk);
      chMap.set(ch, (chMap.get(ch) || 0) + q);
    }
  });
  return { byKey, byChanSku, bySku };
}
function fcMatchYearEndQty(row, idx) {
  const norm = v => normalizeText(String(v == null ? '' : v));
  const ch = norm(row.channel), sk = norm(row.channelSku);
  const full = forecastKey(row);
  if (idx.byKey.has(full)) return idx.byKey.get(full);
  const cs = ch + '|' + sk;
  if (idx.byChanSku.has(cs)) return idx.byChanSku.get(cs);
  const chMap = idx.bySku.get(sk);
  if (!chMap) return 0;
  if (chMap.size === 1) return [...chMap.values()][0]; // 仅一条/单一渠道时才按 SKU 兜底
  return chMap.has(ch) ? chMap.get(ch) : 0;             // 多渠道时不跨渠道相加
}
// v332：6平台表 4 键（渠道SKU+渠道+是否组合+国家）——断货日期 / 最近批次上架日期匹配用
function fcFourKey(r) {
  const n = v => normalizeText(String(v == null ? '' : v));
  const sku = n(r.channelSku);
  if (!sku) return '';
  return [sku, n(r.channel), n(r.isCombo), n(r.country)].join('|');
}
// v338：5 键（4 键 + 是否FBA）——ops_detail 匹配优先用 5 键，命中不到再退 4 键
function fcFiveKey(r) {
  const k4 = fcFourKey(r);
  if (!k4) return '';
  return k4 + '|' + normalizeText(String(r.isFba == null ? '' : r.isFba));
}
// ===== v342：运营在线修改按人分表存云端 =====
// 每人独立一行 sku_sync(type='fcedit_<urlencode(姓名)>')，payload = [[行key, {字段:值}], ...]（数组自动分片）。
// 保存时只写自己那一行 → 两个人同时改同时保存也不会互相覆盖（不再整表重推预测主表）。
// 修改保存：Store 本地缓存 data_fcedits = { 姓名: { 行key: {字段:值} } }。
const FCEDIT_TYPE_PREFIX = 'fcedit_';
const FCEDIT_META_TYPE = 'fcedit_meta'; // 迁移标记行（旧版 _edited 已迁完）
function fcEditType(user) { return FCEDIT_TYPE_PREFIX + encodeURIComponent(String(user == null ? '' : user)); }
function fcEditDecodeType(type) {
  try { return decodeURIComponent(String(type || '').slice(FCEDIT_TYPE_PREFIX.length)); } catch (e) { return ''; }
}
// ===== v359：预测列设置按人云端保存 =====
// 每人一行 sku_sync(type='colpref_<urlencode(姓名)>')，payload = {core:[隐藏字段...], all:[隐藏字段...]}。
// 与 fcedit_* 一样只写自己那行，换电脑/换浏览器登录同一账号也能恢复上次列设置；本机 localStorage 作秒开缓存。
const COLPREF_TYPE_PREFIX = 'colpref_';
function fcColPrefType(user) { return COLPREF_TYPE_PREFIX + encodeURIComponent(String(user == null ? '' : user)); }
function fcColPrefDecodeType(type) {
  try { return decodeURIComponent(String(type || '').slice(COLPREF_TYPE_PREFIX.length)); } catch (e) { return ''; }
}
function fcGetAllEdits() {
  const m = Store._get('data_fcedits');
  return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
}
// 全部人的在线修改按「行 key」合并成一个索引：{ 行key: {字段:值} }
function fcBuildEditsIndex() {
  const idx = new Map();
  const all = fcGetAllEdits();
  Object.keys(all).forEach(u => {
    const m = all[u];
    if (!m || typeof m !== 'object') return;
    Object.keys(m).forEach(k => {
      const src = m[k];
      if (!src || typeof src !== 'object') return;
      let dst = idx.get(k);
      if (!dst) { dst = {}; idx.set(k, dst); }
      Object.assign(dst, src);
    });
  });
  return idx;
}
let _fcRowsCache = null;
function buildForecastRows() {
  // v345：14629 行的完整重建（v345 引入，列数随版本增长）只需在依赖数据真正变化时做一次，
  // 翻页/筛选/弹窗/自动刷新时的重复调用直接命中缓存（40 人同时在线显著降低前端 CPU）
  const ver = Store._fcVersion || 0;
  if (_fcRowsCache && _fcRowsCache.ver === ver) return _fcRowsCache.rows;
  const main = Store.getData('forecast') || [];
  const p6 = Store.getData('platform6') || [];
  const p6Map = new Map(), p6Map6 = new Map(), p6Map4 = new Map();
  // v321：6平台表按七键（含平台）精确匹配，不再跨平台/跨运营合并人名；
  // 仅当七键未命中（源表独有 10 行左右）才退回六键兜底取属性，并保留单一人名。
  p6.forEach(r => {
    const k = forecastKey(r);
    if (!p6Map.has(k)) p6Map.set(k, r);
    const k6 = forecastSixKey(r);
    if (!p6Map6.has(k6)) p6Map6.set(k6, r);
    // v332：4 键索引（同 4 键多平台时取首个非空值），给断货日期 / 最近批次上架日期用
    const k4 = fcFourKey(r);
    if (k4) {
      const rec = p6Map4.get(k4) || { p6StockoutDate: '', p6OnShelfDate: '' };
      if (!rec.p6StockoutDate && r.p6StockoutDate) rec.p6StockoutDate = r.p6StockoutDate;
      if (!rec.p6OnShelfDate && r.p6OnShelfDate) rec.p6OnShelfDate = r.p6OnShelfDate;
      p6Map4.set(k4, rec);
    }
  });
  // v310/v316：管理员上传的年底备货量（六键 → 渠道+SKU → 唯一SKU 逐级匹配）
  // v335/v338/v339/v378：运营看板明细（ops_detail）的「最近批次预计到货日期 / 最近批次数量」
  // —— 看板「最近批次上架日期 / 最近批次上架数量」两列用；严格 5 键（渠道SKU+渠道+是否FBA+是否组合+国家）
  // v339：全部一致才匹配，缺一项都算不匹配（不退回 4 键、不取 6 平台表）
  // v378：同 5 键多行时日期/数量各取首个非空值，避免数量-only 行抢占索引导致原日期匹配回归
  const opsMap5 = new Map();
  (Store.getData('ops_detail') || []).forEach(r => {
    const d = String(r.nextBatchDate || '').trim();
    const q = String(r.nextBatchQty == null ? '' : r.nextBatchQty).trim();
    if (!d && !q) return;
    const k5 = fcFiveKey(r);
    if (!k5) return;
    const rec = opsMap5.get(k5) || { date: '', qty: '' };
    if (!rec.date && d) rec.date = d;
    if (!rec.qty && q) rec.qty = q;
    opsMap5.set(k5, rec);
  });
  const yeIdx = fcYearEndQtyIndex(Store.getData('year_end_qty') || []);
  // v381：整体交付明细（xlsx）→ 预测表「交付明细月」7 列（1月发货目标(T)/待装柜(T)…）
  // 严格 5 键（渠道SKU+渠道+是否FBA+是否组合+国家）完全相等才匹配；渠道1 拆两份：
  //   · 目的仓类型=平台仓 → 只放到 陈雨微 名下（Walmart 平台仓行）
  //   · 目的仓类型=海外仓 → 只放到 洪静芬 名下（eBay 海外仓行）；渠道1 其他运营不动
  //   其他渠道（2/3/4）直接按 5 键匹配（这些渠道预测行只有 Amazon 一个平台）
  // 只在明细月份 = 当月/下月时生效（旧 9 月版明细不会污染 1 月列）
  const delivMonth = fcDeliveryMonth();
  const delivActive = !!delivMonth && (delivMonth === MONTH_NEXT || delivMonth === MONTH_NOW);
  const delivCh1Platform = new Map(), delivCh1Overseas = new Map(), delivOther = new Map();
  if (delivActive) {
    const OP_CYW = normalizeText('陈雨微'), OP_HJF = normalizeText('洪静芬');
    (Store.getData('delivery') || []).forEach(r => {
      const k5 = fcFiveKey(r);
      if (!k5) return;
      if (cleanChannelName(r.channel) === '渠道1') {
        const wh = normalizeText(String(r.warehouseType || ''));
        if (wh.indexOf('平台仓') !== -1) {
          if (!delivCh1Platform.has(k5)) delivCh1Platform.set(k5, r);
        } else if (normalizeText(String(r.opManager || '')) === OP_HJF) {
          if (!delivCh1Overseas.has(k5)) delivCh1Overseas.set(k5, r);
        }
      } else if (!delivOther.has(k5)) delivOther.set(k5, r);
    });
  }
  // v350：以 sku_sync.platform6.updated_at 为准，老缓存无该值时才回退 update_times.platform6
  const uploadDate = fcLocalDate(Store.getPlatform6UpdatedAt() || (Store.getUpdateTimes() || {}).platform6);
  const out = [];
  // v342：在线修改索引（每人一份 fcedit_*，按 key 合并）
  const editsIdx = fcBuildEditsIndex();
  // v329：渠道1 同 SKU 跨全平台分组（年底备货量是渠道1全部平台的总备货量）
  const ch1Groups = new Map();
  // v383：计划看板（嵌入预测表）发货规则列——建议发货量 / 发货建议标签 / 优先级
  // 5 键从计划合并数据取 planShipMetrics（与顶部预警、原发货看板同一套口径）
  const shipIdx = new Map();
  try {
    (Merger.getMergedData() || []).forEach(mrow => {
      const k5 = fcFiveKey(mrow);
      if (k5 && !shipIdx.has(k5)) shipIdx.set(k5, planShipMetrics(mrow));
    });
  } catch (e) {}
  main.forEach(r => {
    const k = forecastKey(r);
    const p = p6Map.get(k) || p6Map6.get(forecastSixKey(r)) || {};
    const merged = { ...r };
    // v347：运营负责人统一以 6平台表为准（七键匹配，含平台；6键跨平台会混运营，2827 组同名不同人）。
    // 主表原运营名保留在 _origOpManager，供 SKU 详情弹窗显示「上一个预估运营」。
    const origOp = fcValidOpName(r.opManager) ? String(r.opManager).trim() : '';
    const p6Op = fcValidOpName(p.opManager) ? String(p.opManager).trim() : '';
    merged.opManager = p6Op || origOp;
    // v349：只有主表原运营与 6平台表当前运营不一致时才保留，供弹窗显示「上一个预估运营」
    merged._origOpManager = (origOp && origOp !== merged.opManager) ? origOp : '';
    // v294：6平台表承担主表以外的属性/财务/库存/历史字段，只补主表空缺、不覆盖运营编辑值
    [...PLATFORM6_FIELDS, ...HIST_MONTHS.map(m => 'h' + m), ...HIST2_MONTHS.map(m => 'h' + m)].forEach(f => {
      if ((merged[f] === '' || merged[f] == null) && p[f] !== '' && p[f] != null) merged[f] = p[f];
    });
    // v346：2611/2612 历史销量统一以 6平台表为准（用户确认业务口径：预测主表同名字段有 6995/2575 行与 6平台表不符）；
    // 6平台表缺失时才回退主表原值，运营在线修改不涉及这两列
    ['h2611', 'h2612'].forEach(f => {
      if (p[f] !== '' && p[f] != null) merged[f] = p[f];
    });
    // v381：交付明细月 7 列——按上面 delivIndex 规则取值（未命中一律置空，不再从 6平台表/沃尔玛表补）
    merged.nextMonthTarget = '';
    ['nextWaitContainer', 'nextLoading', 'nextWaitShip', 'nextShipped', 'nextDeliveryQty', 'nextRemainingDelivery', 'nextPrevUnshipped', 'nextLogiTransfer'].forEach(f => { merged[f] = ''; });
    if (delivActive) {
      const k5 = fcFiveKey(r);
      let dRec = null;
      if (k5) {
        if (cleanChannelName(merged.channel) === '渠道1') {
          const op = normalizeText(String(merged.opManager || ''));
          if (op === normalizeText('陈雨微')) dRec = delivCh1Platform.get(k5) || null;
          else if (op === normalizeText('洪静芬')) dRec = delivCh1Overseas.get(k5) || null;
        } else dRec = delivOther.get(k5) || null;
      }
      if (dRec) {
        const dv = (v) => (v === '' || v == null) ? '' : v;
        merged.nextMonthTarget = dv(dRec.augTarget);
        merged.nextWaitContainer = dv(dRec.waitContainer);
        merged.nextLoading = dv(dRec.loading);
        merged.nextWaitShip = dv(dRec.waitShip);
        merged.nextShipped = dv(dRec.shipped);
        merged.nextDeliveryQty = dv(dRec.deliveryQty);
        merged.nextRemainingDelivery = dv(dRec.remainingDelivery);
        // v391：云端交付明细若由旧版解析器写入（无 mapped 字段），回退读原始列名，避免转接量一直为空
        const pickTr = (mapped, rawName) => (mapped !== '' && mapped != null) ? mapped : gfExact(dRec, [rawName]);
        merged.nextPrevUnshipped = dv(pickTr(dRec.prevUnshippedTransfer, '上月未交转接'));
        merged.nextLogiTransfer = dv(pickTr(dRec.logiPendingTransfer, '物流未处理转接'));
      }
    }
    // v342：运营在线编辑值投影到展示字段（最高优先级）——来自各人 fcedit_* 合并后的索引；
    // 旧版直接写在主表行上的 _edited 已一次性迁走，这里不再读取
    const ed = editsIdx.get(k);
    if (ed) { Object.keys(ed).forEach(f => { merged[f] = ed[f]; }); merged._edited = Object.assign({}, ed); }
    else delete merged._edited;
    // v348：Excel #N/A 错误码（-2146826246，含「Amazon：-2146826246」等带前缀形式）在备注列统一显示为空，不删行
    ['forecastNote', 'shipNote'].forEach(f => {
      if (merged[f] != null && String(merged[f]).indexOf('-2146826246') !== -1) merged[f] = '';
    });
    merged._key = k;
    // v310/v311：剩余年底备货量 / 断货日期 / 公式建议 / 公式备注（实时按当前 6平台表上传日期 + 运营在线预估值计算）
    const yeQty = fcMatchYearEndQty(r, yeIdx);
    const fc = fcYearEndFormula(merged, uploadDate, yeQty);
    merged.fcYearEndQty = yeQty;
    // v322：可售天数 = 公式中实时算出的天数（海外仓+在途）/（公司级别销量/30），保留 1 位小数
    merged.fcAvailableDays = (fc.availableDays != null && isFinite(fc.availableDays)) ? Math.round(fc.availableDays * 10) / 10 : '';
    // v332：海外仓可售天数（只用海外仓总库存算，不含在途）
    merged.fcOverseasDays = (fc.overseasDays != null && isFinite(fc.overseasDays)) ? Math.round(fc.overseasDays * 10) / 10 : '';
    merged.fcStockoutDate = fc.stockoutDateStr || '';
    // v332/v335/v378：断货日期=公式算出的 fcStockoutDate（列定义直接用该字段）；
    // 最近批次上架日期/数量 = 运营看板明细「最近批次预计到货日期 / 最近批次数量」，严格 5 键匹配，未匹配留空（显示 -）
    const k4 = fcFourKey(r);
    const p4 = p6Map4.get(k4) || {};
    merged.p6StockoutDate = p4.p6StockoutDate || p.p6StockoutDate || '';
    const ops5 = opsMap5.get(fcFiveKey(r)) || {};
    merged.p6OnShelfDate = ops5.date || '';
    merged.p6OnShelfQty = ops5.qty || '';
    // v383：发货规则三列（仅计划看板嵌入态显示，预测工作台不显示）
    const sm = shipIdx.get(fcFiveKey(r));
    if (sm) {
      merged._shipQty = sm.shipQty > 0 ? sm.shipQty : '';
      merged._shipPriority = sm.priority || '';
      const st = [];
      if (sm.level === '紧急缺货' || sm.level === '缺货预警') st.push('<span class="ship-tag st-urgent">缺货</span>');
      if (sm.priority === '优先发') st.push('<span class="ship-tag st-first">优先发</span>');
      else if (sm.priority === '缓发') st.push('<span class="ship-tag st-slow">缓发</span>');
      if (sm.scattered) st.push('<span class="ship-tag st-scatter">零散不发</span>');
      if (sm.overCap) st.push('<span class="ship-tag st-cap">需审批</span>');
      merged._shipTags = st.join(' ');
    } else {
      merged._shipQty = ''; merged._shipPriority = ''; merged._shipTags = '';
    }
    merged.fcFormulaSuggest = fc.suggest;
    merged.fcFormulaNote = fc.note;
    const idx = out.length;
    out.push(merged);
    if (cleanChannelName(merged.channel) === '渠道1') {
      const sk = normalizeText(String(merged.channelSku || ''));
      if (sk) {
        if (!ch1Groups.has(sk)) ch1Groups.set(sk, []);
        ch1Groups.get(sk).push({ idx, row: merged });
      }
    }
  });
  // v329：渠道1 年底备货量覆盖所有平台 → 同 SKU 不同平台预估一起求和后再算加单，备注带「（全平台）」
  ch1Groups.forEach(items => {
    const platforms = new Set(items.map(it => normalizeText(String(it.row.platform || ''))));
    if (items.length < 2 || platforms.size < 2) return; // 单平台无需跨平台合并
    let sum = 0, anyValid = false, stockoutAny = false, moq = NaN, box = NaN, allOverdue = true;
    items.forEach(({ row }) => {
      const s = fcForecastSumOf(row, uploadDate);
      if (s.valid) { anyValid = true; sum += s.forecastSum; if (s.stockout) stockoutAny = true; if (!s.overdue) allOverdue = false; }
      if (isNaN(moq)) { const m = fcNum(row.moq); if (!isNaN(m) && m > 0) moq = m; }
      if (isNaN(box)) { const b = fcNum(row.boxSpec); if (!isNaN(b) && b > 0) box = b; }
    });
    if (!anyValid) return;
    const yeQty = fcMatchYearEndQty(items[0].row, yeIdx);
    // v373：跨平台合并时，库存扣减同样按各行累加，与多平台预估求和/总备货量口径一致
    const deduct = items.reduce((acc, { row }) => acc + fcStockDeduct(row), 0);
    const raw = Math.round((sum - deduct - yeQty) * 10) / 10;
    const res = fcApplyOrderNote(raw, moq, box, stockoutAny, yeQty, allOverdue);
    const note = res.note ? res.note + '（全平台）' : '';
    items.forEach(({ idx }) => {
      out[idx].fcFormulaSuggest = res.suggest;
      out[idx].fcFormulaNote = note;
    });
  });
  _fcRowsCache = { ver, rows: out };
  return out;
}

// ===== 销量大表 增量合并 =====
// 销量大表体积大且需跨电脑同步，故：①云端只存 mapSales 产出的“指定字段”（不展开原始列）；
// ②下次上传按 salesKey 增量合并——同键行更新数据字段、新键行追加，而非整表替换。
// 主键：渠道 + 渠道SKU + 是否FBA + 是否组合 + 是否PO产品 + 国家
function salesKey(r) {
  return [r.channel, r.channelSku, r.isFba, r.isCombo, r.isPo, r.country]
    .map(v => normalizeText(String(v || ''))).join('|');
}
// 上传云端前的投影字段白名单：mapSales 已仅含指定字段，这里再剔除非必要字段，进一步压缩云端体积。
const SALES_SLIM_FIELDS = ['channel', 'channelSku', 'isFba', 'isCombo', 'isPo', 'country', 'displayName',
  'salesStatus', 'priority', 'opManager', 'planManager', 'priorityBuyer', 'sales3d', 'monthlySales',
  'salesJun', 'salesJul', 'salesAug', 'overseasStock', 'inTransit', 'domesticStock', 'domesticOrder', 'availableDays',
  'augTarget', 'deliveryQty', 'remainingDelivery', 'waitContainer', 'loading', 'waitShip', 'shipped',
  'logisticsPending', 'sepOnShelf', 'warehouseType', 'bigCategory', 'catL1', 'catL2', 'isNewProduct'];
function projectSalesSlim(rows) {
  return (rows || []).map(r => {
    const o = {};
    SALES_SLIM_FIELDS.forEach(f => { if (r[f] !== undefined) o[f] = r[f]; });
    return o;
  });
}

// ===== 运营看板明细（库存/到货/断货）增量合并 =====
// 该表每天由运营同学更新，只含 6 个身份字段 + 4 个变动字段，按与 sales 同样的 key 增量合并，
// 合并后挂到 Merger 结果行供运营/计划看板展示。
const OPS_DETAIL_KEY_FIELDS = ['channel', 'channelSku', 'isFba', 'isCombo', 'isPo', 'country'];
const OPS_DETAIL_DATA_FIELDS = ['stockoutDate', 'nextBatchDate', 'nextBatchQty', 'stockHealthStatus'];
const OPS_DETAIL_SLIM_FIELDS = [...OPS_DETAIL_KEY_FIELDS, ...OPS_DETAIL_DATA_FIELDS];
function opsDetailKey(r) {
  return [r.channel, r.channelSku, r.isFba, r.isCombo, r.isPo, r.country]
    .map(v => normalizeText(String(v || ''))).join('|');
}
function mergeOpsDetailIncremental(oldArr, newArr) {
  const map = new Map();
  (oldArr || []).forEach(r => map.set(opsDetailKey(r), Object.assign({}, r)));
  (newArr || []).forEach(r => {
    const k = opsDetailKey(r);
    const existing = map.get(k);
    if (existing) {
      const merged = Object.assign({}, existing);
      OPS_DETAIL_DATA_FIELDS.forEach(f => { if (r[f] !== undefined && r[f] !== '') merged[f] = r[f]; });
      map.set(k, merged);
    } else {
      map.set(k, Object.assign({}, r));
    }
  });
  return [...map.values()];
}
function projectOpsDetailSlim(rows) {
  return (rows || []).map(r => {
    const o = {};
    OPS_DETAIL_SLIM_FIELDS.forEach(f => { if (r[f] !== undefined) o[f] = r[f]; });
    return o;
  });
}

// ===== 预估销量表（周度监控明细表）增量合并 =====
// 管理员上传「周度监控明细表」，只保留 5 个身份字段（渠道/渠道SKU/FBA/组合/国家，无PO）
// + 1 个数据字段（sepEstSales=2026-9预估销量），按键增量合并后投影到运营/计划主表「9月预估销量」列。
const EST_SALES_KEY_FIELDS = ['channel', 'channelSku', 'isFba', 'isCombo', 'country'];
// DATA_FIELDS 为上传可覆盖的字段（此处仅 1 个：sepEstSales=2026-11预估销量）
const EST_SALES_DATA_FIELDS = ['sepEstSales'];
const EST_SALES_SLIM_FIELDS = [...EST_SALES_KEY_FIELDS, ...EST_SALES_DATA_FIELDS];
function estSalesKey(r) {
  return [r.channel, r.channelSku, r.isFba, r.isCombo, r.country]
    .map(v => normalizeText(String(v || ''))).join('|');
}
function mergeEstSalesIncremental(oldArr, newArr) {
  const map = new Map();
  (oldArr || []).forEach(r => map.set(estSalesKey(r), Object.assign({}, r)));
  (newArr || []).forEach(r => {
    const k = estSalesKey(r);
    const existing = map.get(k);
    if (existing) {
      const merged = Object.assign({}, existing);
      EST_SALES_DATA_FIELDS.forEach(f => { if (r[f] !== undefined && r[f] !== '') merged[f] = r[f]; });
      map.set(k, merged);
    } else {
      map.set(k, Object.assign({}, r));
    }
  });
  return [...map.values()];
}
function projectEstSalesSlim(rows) {
  return (rows || []).map(r => {
    const o = {};
    EST_SALES_SLIM_FIELDS.forEach(f => { if (r[f] !== undefined) o[f] = r[f]; });
    return o;
  });
}

// 增量合并：已有行按 dataFields 覆盖更新（新上传值为准），新键行直接追加；旧数据里新表没有的行保留。
function mergeSalesIncremental(oldArr, newArr) {
  const keyFields = ['channel', 'channelSku', 'isFba', 'isCombo', 'isPo', 'country'];
  const dataFields = SALES_SLIM_FIELDS.filter(f => !keyFields.includes(f));
  const map = new Map();
  (oldArr || []).forEach(r => map.set(salesKey(r), Object.assign({}, r)));
  (newArr || []).forEach(r => {
    const k = salesKey(r);
    const existing = map.get(k);
    if (existing) {
      const merged = Object.assign({}, existing);
      dataFields.forEach(f => { if (r[f] !== undefined && r[f] !== '') merged[f] = r[f]; });
      map.set(k, merged);
    } else {
      map.set(k, Object.assign({}, r));
    }
  });
  return [...map.values()];
}
function mergeRecords(oldData, newData, keyFn) {
  const map = new Map();
  const push = (r) => { let k = keyFn ? keyFn(r) : ''; if (!k) k = 'row:' + JSON.stringify(r); map.set(k, r); };
  (oldData || []).forEach(push);
  (newData || []).forEach(push); // 新的后放，覆盖旧的同 key 行
  return [...map.values()];
}
// 合并更新（保留指定字段）：新数据覆盖旧数据，但 protectedFields 中的字段优先保留旧值（旧值存在时）
// opts.clearOrphan=true 时：新表没有的孤儿 SKU 不再整行保留，只保留身份字段(keyFields)+采购员手动字段，其余跟踪表字段清空
function mergeRecordsPreserve(oldData, newData, keyFn, protectedFields, opts) {
  opts = opts || {};
  const clearOrphan = !!opts.clearOrphan;
  const keyFields = opts.keyFields || [];
  const hasValue = v => v !== '' && v !== null && v !== undefined;
  const entries = new Map(); // key -> { old, neu }
  const pushOld = (r) => {
    let k = keyFn ? keyFn(r) : '';
    if (!k) k = 'row:' + JSON.stringify(r);
    entries.set(k, { old: r, neu: null });
  };
  const pushNew = (r) => {
    let k = keyFn ? keyFn(r) : '';
    if (!k) k = 'row:' + JSON.stringify(r);
    const e = entries.get(k);
    if (e) e.neu = r;
    else entries.set(k, { old: null, neu: r });
  };
  (oldData || []).forEach(pushOld);
  (newData || []).forEach(pushNew);
  return [...entries.values()].map(({ old, neu }) => {
    if (!old) return neu;
    if (!neu) {
      if (!clearOrphan) return old;
      // 孤儿 SKU（新表已无此 SKU）：只保留身份字段 + 采购员手动字段(排除品类)，其余跟踪表字段清空
      const rec = {};
      keyFields.forEach(f => { rec[f] = (old[f] != null ? old[f] : ''); });
      (protectedFields || []).filter(f => f !== 'category').forEach(f => { rec[f] = (old[f] != null ? old[f] : ''); });
      // 补上标准化字段的 key（值为空），避免 getData 自动标准化误判为旧原始数据而重跑 mapSupplier 清空采购员字段
      rec.comboSku = '';
      return rec;
    }
    const merged = { ...neu };
    (protectedFields || []).forEach(f => {
      if (hasValue(old[f])) merged[f] = old[f];
    });
    return merged;
  });
}
// ===== 供应商表上传时：从云端找回采购交期/备注，按 SKU 合并到本地 =====
// 背景：采购员在各工作台填的交期/备注已随 supplier 表同步云端。但上传新跟踪表时，
// 若本地数据丢失（换电脑/清缓存）或本地版本较旧，直接用本地 old 合并会丢掉云端已有的采购字段。
// 此函数在合并前把「云端」的采购交期/备注补回本地（本地不空优先本地，本地空则补云端），
// 保证新表上传后这些按 SKU 关联的采购字段不丢、不错位。短超时（8s），失败静默降级用本地。
async function pullSupplierCloudShort() {
  if (!Sync.enabled || !Sync.client) return null;
  if (typeof Sync.shouldSync === 'function' && !Sync.shouldSync('supplier')) return null;
  try {
    const { data, error } = await Sync._withTimeout(
      Sync.client.from('sku_sync').select('payload').eq('type', 'supplier').maybeSingle(),
      8000, '拉取云端供应商(短超时)'
    );
    if (error || !data) return null;
    let p = data.payload;
    if (p && typeof p === 'object' && p.__chunks) {
      try { p = await Sync._pullChunksBatched('supplier', p.__chunks); } catch (e) { debugLog('[pullSupplierCloudShort] 分片重组失败: ' + (e && e.message)); return null; }
    }
    return (Array.isArray(p)) ? p : null;
  } catch (e) { debugLog('[pullSupplierCloudShort] 失败（降级用本地）: ' + (e && e.message)); return null; }
}

// 把云端 supplier 的采购交期/备注（受保护字段）按 SKU 补回本地：本地该字段非空则保留，否则取云端。
function mergeCloudPurchaseIntoLocal(local, cloud) {
  if (!cloud || !cloud.length) return local;
  const keyFn = OVERWRITE_KEYFN.supplier;
  const protectedF = getProtectedFields('supplier');
  const cloudMap = new Map();
  cloud.forEach(r => cloudMap.set(keyFn(r), r));
  return local.map(r => {
    const c = cloudMap.get(keyFn(r));
    if (!c) return r;
    const merged = { ...r };
    protectedF.forEach(f => {
      const hasLocal = (r[f] != null && r[f] !== '');
      const hasCloud = (c[f] != null && c[f] !== '');
      if (!hasLocal && hasCloud) merged[f] = c[f];
    });
    return merged;
  });
}

// 按文件类型返回需要保留的旧字段列表（采购交期相关）
function getProtectedFields(fileType) {
  if (fileType === 'supplier') {
    // 供应商追踪表（追踪表本身即权威数据源）：
    // 上传后整表替换原数据，仅保留采购员手动填写的以下 3 个字段（云端/本地已存的旧值优先）：
    // 11月的 交期、可交数量、采购备注（采购页可编辑字段均为 oct*）。
    // v279：sep* 字段已改指当前月列，不再受保护——避免旧值覆盖新上传的 11月 数据。
    return ['octDeliveryDate', 'octDeliverable', 'octRemark'];
  }
  if (fileType === 'replenish') {
    // 需补订单目前没有独立的交期字段，随界面扩展可在此追加
    return [];
  }
  return [];
}
// 合并「仅大小写不同」的同一 SKU（如 M90413W 与 m90413w）：因 joinKey 用 normalizeText 转小写，
// 大小写不同的同一 SKU 会被当成同一 key，在 buildMap / mergeRecordsPreserve / 主表匹配时互相覆盖，
// 导致采购备注/交期串行到“另一个 SKU”。此函数把它们按“大写 channelSku + 渠道/FBA/组合/国家”分组，
// 同组多行合并为一条（各字段取非空值，受保护字段优先保留出现的非空值），从根上消除 key 冲突。
function mergeCaseVariantRows(data) {
  if (!Array.isArray(data) || data.length < 2) return data;
  const groups = {};
  data.forEach(r => {
    // 分组 key 必须与「供应商存储主键 / OVERWRITE_KEYFN.supplier」对齐（含采购员与供应商），
    // 否则同 SKU 下不同采购员、不同供应商的跟踪行会被错误合并成一行，导致渲染/导出丢行。
    const key = [
      String(r.channelSku || '').trim().toUpperCase(),
      normalizeText(r.channel),
      normalizeText(r.isFba),
      normalizeText(r.isCombo),
      normalizeText(r.country),
      normalizeText(r.buyer),
      normalizeText(r.supplier)
    ].join('|');
    (groups[key] = groups[key] || []).push(r);
  });
  const out = [];
  for (const key in groups) {
    const rows = groups[key];
    if (rows.length === 1) { out.push(rows[0]); continue; }
    const merged = Object.assign({}, rows[0]);
    const protectedF = getProtectedFields('supplier');
    rows.slice(1).forEach(r => {
      for (const k in r) {
        if (k.startsWith('_')) continue;
        const v = r[k];
        if (v != null && v !== '') {
          // 受保护字段（采购备注/交期等）只要出现非空就保留；其余字段仅在当前为空时补
          if (protectedF.includes(k) || merged[k] == null || merged[k] === '') merged[k] = v;
        }
      }
    });
    out.push(merged);
  }
  return out;
}
// ===== 导出“用户上传的源文件”：直出 _raw 原始行，不经过任何合并/富化/去重，行数=上传行数 =====
// opts: { perBuyer, userName, isAdmin }
// 采购员登录只导出本人行（按采购员名匹配）；管理员导出全部。列按上传源文件原始表头顺序还原。
// 若 opts.backfillDates !== false，则把采购员已填的「月份交期/可交/备注」按本行对齐回填到源文件对应列。

// 在 _raw 原始表头里按「月份词 + 子词」定位列名（如 “9月待交付箱单交期”、“9月可交数量”）
function _rawColByName(raw, monthNorm, subNorms) {
  const keys = Object.keys(raw || {}).filter(k => !k.startsWith('_'));
  const subN = subNorms.map(s => normalizeText(s));
  // 1) 含月份且含子词
  for (const k of keys) {
    const nk = normalizeText(k);
    if (nk.includes(normalizeText(monthNorm)) && subN.some(s => nk.includes(s))) return k;
  }
  // 2) 备注列常无月份前缀：兜底精确匹配“采购备注 / 备注”
  if (subN.some(s => s === '备注' || s === '采购备注')) {
    for (const k of keys) {
      const nk = normalizeText(k);
      if (nk === '采购备注' || nk === '备注') return k;
    }
    for (const k of keys) {
      const nk = normalizeText(k);
      if (nk.startsWith('采购备注') || nk.endsWith('备注')) return k;
    }
  }
  return null;
}

// 把采购员已填的月份交期/可交/备注，按本行（渠道/渠道SKU/组合SKU/是否组合/是否FBA/供应商/目的国家）对齐回填到源文件对应列。
// 仅当富字段非空才覆盖，避免清空源文件原有值。
function backfillRichDatesIntoRaw(raw, rich) {
  if (!raw || !rich) return;
  const specs = [
    { f: 'sepDeliveryDate', subs: ['交期'] },
    { f: 'sepDeliverable', subs: ['可交'] },
    { f: 'sepRemark', subs: ['采购备注', '备注'] },
    { f: 'octDeliveryDate', subs: ['交期'] },
    { f: 'octDeliverable', subs: ['可交'] },
    { f: 'octRemark', subs: ['采购备注', '备注'] },
  ];
  for (const s of specs) {
    const v = rich[s.f];
    if (v === '' || v == null) continue;
    // 优先回填到当前月列；供应商追踪表尚未换版时回退上月列。
    let col = _rawColByName(raw, MONTH_NOW, s.subs);
    if (col == null) col = _rawColByName(raw, MONTH_PREV, s.subs);
    if (col != null && raw[col] !== v) raw[col] = v;
  }
}

function buildRawSupplierExportRows(all, opts) {
  opts = opts || {};
  let data = (all || []).filter(r => r && (Object.keys(r).length || (r._raw && Object.keys(r._raw).length)));
  if (opts.perBuyer && !opts.isAdmin) {
    data = data.filter(r => nameMatches(r.buyer, opts.userName));
  }
  const rows = data.map(r => {
    let o;
    // 优先用上传时保存的 _raw 原始列；无 _raw 时用非下划线字段兜底
    if (r._raw && Object.keys(r._raw).length) {
      o = {};
      for (const k in r._raw) o[k] = (r._raw[k] != null ? r._raw[k] : '');
    } else {
      o = {};
      Object.keys(r).forEach(k => { if (!k.startsWith('_')) o[k] = (r[k] != null ? r[k] : ''); });
    }
    return o;
  });
  // 表头按首次出现顺序收集，还原原始表结构
  const headers = [];
  rows.forEach(o => { for (const k in o) if (!headers.includes(k)) headers.push(k); });
  return { headers, rows, count: data.length };
}

// 是否整份覆盖：复选框勾选=覆盖（默认）；无复选框的类型默认也覆盖
// force=true 时强制覆盖（用于管理员销量/发货上传）
function isOverwrite(fileType, force) {
  if (force) return true;
  const el = document.getElementById('ov-' + fileType);
  return !el || el.checked;
}

// ===== 数据合并器 =====
const Merger = {
  joinKey(row) {
    return [row.channel, row.channelSku, row.isFba, row.isCombo, row.country]
      .map(v => normalizeText(String(v || ''))).join('|');
  },

  skuKey(row) { return normalizeText(String(row.channelSku || '')); },

  getMergedData() {
    // 缓存：底层合并源数据未变化时直接复用上次结果，避免每次渲染/搜索/自动刷新都重建整张表
    if (this._cache && this._cache.v === Store._mergeVersion) return this._cache.r;
    const sales = Store.getData('sales');
    const delivery = Store.getData('delivery');
    const supplier = Store.getData('supplier');
    const cancel = Store.getData('cancel');
    const opsDetail = Store.getData('ops_detail');
    const estSales = Store.getData('est_sales');
    const nsStock = Store.getData('ns_stock');

    // 构建运营看板明细索引（按 渠道+SKU+FBA+组合+PO+国家 精确匹配）
    const opsDetailMap = {};
    (opsDetail || []).forEach(o => { opsDetailMap[opsDetailKey(o)] = o; });

    // 构建预估销量索引（按 渠道+SKU+FBA+组合+国家 精确匹配，无PO维度）
    const estSalesMap = {};
    (estSales || []).forEach(e => { estSalesMap[estSalesKey(e)] = e; });

    // NS 差异表：按 SKU 聚合呆滞件为现货库存，并保留行明细供点击查看供应商编码
    const nsStockMap = {};
    (nsStock || []).forEach(r => {
      const sk = normalizeText(String(r.sku || r.channelSku || ''));
      if (!sk) return;
      if (!nsStockMap[sk]) nsStockMap[sk] = { total: 0, rows: [] };
      const qty = parseFloat(r.stockQty);
      if (!isNaN(qty)) nsStockMap[sk].total += qty;
      nsStockMap[sk].rows.push(r);
    });

    // 构建发货交付索引 - 双重索引：joinKey和skuKey
    const deliveryJoinMap = {};
    const deliverySkuMap = {};
    let dJoinMatched = 0, dSkuMatched = 0;
    delivery.forEach(d => {
      const jk = this.joinKey(d);
      if (!deliveryJoinMap[jk]) deliveryJoinMap[jk] = [];
      deliveryJoinMap[jk].push(d);
      const sk = this.skuKey(d);
      if (sk && !deliverySkuMap[sk]) deliverySkuMap[sk] = d; // SKU优先取第一条
    });

    // 构建供应商追踪索引（按joinKey和skuKey双重索引）
    const supplierJoinMap = {};
    const supplierSkuMap = {};
    supplier.forEach(s => {
      const jk = this.joinKey(s);
      if (!supplierJoinMap[jk]) supplierJoinMap[jk] = [];
      supplierJoinMap[jk].push(s);
      const sk = this.skuKey(s);
      if (!supplierSkuMap[sk]) supplierSkuMap[sk] = [];
      supplierSkuMap[sk].push(s);
    });

    // 取消订单索引（按SKU + joinKey双重索引）
    const cancelMap = {};
    const cancelJoinMap = {};
    cancel.forEach(c => {
      const sk = this.skuKey(c);
      const jk = this.joinKey(c);
      if (!cancelMap[sk]) cancelMap[sk] = [];
      cancelMap[sk].push(c);
      if (jk && jk !== '|' + sk) {
        if (!cancelJoinMap[jk]) cancelJoinMap[jk] = [];
        cancelJoinMap[jk].push(c);
      }
    });

    const result = sales.map(s => {
      const k = this.joinKey(s);
      const sk = this.skuKey(s);
      const ops = opsDetailMap[opsDetailKey(s)] || {};
      const est = estSalesMap[estSalesKey(s)] || {};

      // 优先用joinKey匹配delivery，否则用skuKey
      let dRows = deliveryJoinMap[k] || [];
      if (dRows.length === 0 && deliverySkuMap[sk]) {
        dRows = [deliverySkuMap[sk]];
        dSkuMatched++;
      } else if (dRows.length > 0) {
        dJoinMatched++;
      }
      const d = dRows[0] || {};

      // 供应商：优先joinKey，否则skuKey
      const sRows = supplierJoinMap[k] || supplierSkuMap[sk] || [];
      const cRows = cancelJoinMap[k] || cancelMap[sk] || [];

      // 聚合策略：数量类求和，日期类取第一个非空值，文本类逗号连接
      const numAgg = (field) => {
        const nums = sRows.map(r => parseFloat(r[field])).filter(v => !isNaN(v));
        return nums.length ? nums.reduce((a, b) => a + b, 0) : '';
      };
      const firstAgg = (field) => sRows.map(r => r[field]).find(v => v !== '' && v !== null && v !== undefined) || '';
      const txtAgg = (field) => sRows.map(r => r[field]).filter(v => v !== '' && v !== null && v !== undefined).join(', ');
      const cancelStockAgg = () => {
        const nums = cRows.map(r => parseFloat(r.cancelSupplierStock)).filter(v => !isNaN(v));
        return nums.length ? nums.reduce((a, b) => a + b, 0) : '';
      };
      const ns = nsStockMap[sk];

      return {
        ...s,
        // 9月交付相关字段：统一从销量大表(sales)取；sales 缺值时回退到发货明细(delivery)以兼容过渡期数据
        augTarget: s.augTarget || d.augTarget || '',
        deliveryQty: s.deliveryQty || d.deliveryQty || '',
        remainingDelivery: s.remainingDelivery || d.remainingDelivery || '',
        waitContainer: s.waitContainer || d.waitContainer || '',
        loading: s.loading || d.loading || '',
        waitShip: s.waitShip || d.waitShip || '',
        shipped: s.shipped || d.shipped || '',
        logisticsPending: s.logisticsPending || d.logisticsPending || '',
        sepOnShelf: s.sepOnShelf || d.sepOnShelf || '',
        warehouseType: s.warehouseType || d.warehouseType || '',
        // 采购员：优先用 sales 标定的 priorityBuyer；老数据未上传「采购员」列时，从 supplier 表的 buyer 字段兜底聚合。
        // 同时拆分每行 buyer 字段（支持 "a, b" / "a、b" / "a/b" / "a\n b" 等格式）并整体去重，避免「程欣丰, 程欣丰」或 supplier 行 buyer 字符串内自带重复的情况。
        priorityBuyer: s.priorityBuyer || ([...new Set(sRows.flatMap(r => String(r.buyer || '').split(/[,，、\/\n]/).map(x => x.trim()).filter(Boolean)))].join(', ')) || '',
        // 显示名称：优先用 sales 标定的 displayName；老数据未填时，从 supplier 表的 displayName/category 兜底，再回退到 sales 自身的品类字段
        displayName: s.displayName || firstAgg('displayName') || firstAgg('category') || s.catL1 || s.bigCategory || s.catL2 || '',
        cancelSupplierStock: cancelStockAgg(),
        spotStock: ns ? ns.total : '',
        _spotStockRows: ns ? ns.rows : [],
        augSpotBox: firstAgg('augSpotBox'),
        augDeliverable: numAgg('augDeliverable'),
        augDeliveryDate: firstAgg('augDeliveryDate'),
        augRemark: txtAgg('augRemark'),
        sepDeliverable: numAgg('sepDeliverable'),
        sepDeliveryDate: firstAgg('sepDeliveryDate'),
        sepRemark: txtAgg('sepRemark'),
        octDeliverable: numAgg('octDeliverable'),
        octDeliveryDate: firstAgg('octDeliveryDate'),
        octRemark: txtAgg('octRemark'),
        // 预估销量：按 渠道+SKU+FBA+组合+国家 精确匹配（来自周度监控明细表）
        sepEstSales: est.sepEstSales || '',
        // 运营看板明细：按 渠道+SKU+FBA+组合+PO+国家 精确匹配
        stockoutDate: ops.stockoutDate || '',
        nextBatchDate: ops.nextBatchDate || '',
        nextBatchQty: ops.nextBatchQty || '',
        stockHealthStatus: ops.stockHealthStatus || '',
        _supplierRows: sRows,
      };
    });

    const opsMatched = result.filter(r => r.stockoutDate || r.nextBatchDate || r.nextBatchQty || r.stockHealthStatus).length;
    debugLog('[Merger] 合并: ' + result.length + '条销售, ' + dJoinMatched + '条发货(join匹配), ' +
      dSkuMatched + '条发货(sku匹配), 供应商' + supplier.length + '条, 取消' + cancel.length + '条, 运营明细匹配' + opsMatched + '条');
    if (delivery.length > 0) {
      debugLog('[Merger] delivery前5个joinKey: ' + JSON.stringify(delivery.slice(0, 5).map(d => this.joinKey(d))));
      debugLog('[Merger] sales前5个joinKey: ' + JSON.stringify(sales.slice(0, 5).map(s => this.joinKey(s))));
      debugLog('[Merger] delivery[0]映射: channel=' + delivery[0]?.channel + ', sku=' + delivery[0]?.channelSku + ', fba=' + delivery[0]?.isFba + ', combo=' + delivery[0]?.isCombo + ', country=' + delivery[0]?.country + ', augTarget=' + delivery[0]?.augTarget);
    }
    // 确定性排序：计划页/运营页共用此合并结果。云端重新同步后，底层 sales 数组顺序可能与
    // 本地不一致，若直接按数组顺序渲染，行会“重排跳动”。统一按 显示名称→渠道SKU→采购员 稳定排序，
    // 保证同一批数据无论来源顺序如何，渲染行序始终一致，消除云端刷新后的表格跳动。
    const _nameKey = r => normalizeText(r.displayName || r.name || r.category || r['ns名称'] || r['NS名称'] || '');
    result.sort((a, b) => {
      const na = _nameKey(a), nb = _nameKey(b);
      if (na !== nb) return na < nb ? -1 : 1;
      const sa = normalizeText(a.channelSku || ''), sb = normalizeText(b.channelSku || '');
      if (sa !== sb) return sa < sb ? -1 : 1;
      const ba = normalizeText(a.buyer || a.priorityBuyer || ''), bb = normalizeText(b.buyer || b.priorityBuyer || '');
      if (ba !== bb) return ba < bb ? -1 : 1;
      return 0;
    });

    this._cache = { v: Store._mergeVersion, r: result };
    return result;
  },

  // 排序：正常状态优先
  sortByStatus(data) {
    return [...data].sort((a, b) => {
      const aNormal = normalizeText(a.salesStatus).includes('正常') ? 0 : 1;
      const bNormal = normalizeText(b.salesStatus).includes('正常') ? 0 : 1;
      if (aNormal !== bNormal) return aNormal - bNormal;
      return 0;
    });
  },

  extractPersonnel(salesData, supplierData) {
    const personnel = { purchase: new Set(), plan: new Set(), operation: new Set() };
    salesData.forEach(r => {
      if (r.priorityBuyer) String(r.priorityBuyer).split(/[,，、/\n]/).forEach(n => { n = n.trim(); if (n) personnel.purchase.add(n); });
      if (r.opManager) String(r.opManager).split(/[,，、/\n]/).forEach(n => { n = n.trim(); if (n) personnel.operation.add(n); });
      if (r.planManager) String(r.planManager).split(/[,，、/\n]/).forEach(n => { n = n.trim(); if (n) personnel.plan.add(n); });
    });
    (supplierData || []).forEach(r => {
      if (r.buyer) String(r.buyer).split(/[,，、/\n]/).forEach(n => { n = n.trim(); if (n) personnel.purchase.add(n); });
    });
    return { purchase: [...personnel.purchase], plan: [...personnel.plan], operation: [...personnel.operation] };
  }
};

// ===== 列配置 =====
// ===== 预测工作台字段定义（解析 / 展示 / 导出 共用的唯一口径）=====
// v293 字段归属纠正（用户明确）：
//   「预测主表」只有 30 列：提报月份/平台/渠道/渠道SKU/是否FBA/是否组合/是否PO/国家/运营负责人
//     + 2611、2612（历史）+ 2701–2710（预估，运营可在线编辑）+ 预测备注/覆盖时间节点
//     + 发货总量 + 2611-发货/2612-发货/2701-发货/2702-发货/2703-发货 + 发货备注
//   v296 起看板隐藏提报月份/2611/2612，预估扩到 2701–2712，导出按 xlsm 模板 26 列。
//   其余属性/财务/库存/历史/交付字段（货品ID、显示名称、大类、销售状态、利润、售后率、
//     2025-1–2026-12 历史、海外/国内库存、发货/交付、生产周期…）全部由「6平台表」上传，
//     作为独立云端表分片存储，按六键回灌补空，不覆盖主表与销量大表。
// v296：按用户截图与 xlsm 模板，预估月扩到 2701–2712（12 列）
const FUTURE_MONTHS = ['2701','2702','2703','2704','2705','2706','2707','2708','2709','2710','2711','2712'];
const HIST_MONTHS = ['2601','2602','2603','2604','2605','2606','2607','2608','2609','2610','2611','2612'];
const HIST2_MONTHS = ['2501','2502','2503','2504','2505','2506','2507','2508','2509','2510','2511','2512'];
// 预测主表自带的发货月列（列名形如「2611-发货」）
const SHIP_MONTHS = ['2611','2612','2701','2702','2703'];
// 2611/2612 历史月：v346 起统一以 6平台表为准（主表旧列仅作缺值兜底）
const MAIN_HIST_MONTHS = ['2611','2612'];
// 6平台表负责回灌的字段（v294：严格按用户给的精简清单；主表 30 列不解析这些）
// 身份六键由 forecastKey 单独匹配，不在此列表；历史月由 HIST_MONTHS/HIST2_MONTHS 单独回灌。
const PLATFORM6_FIELDS = [
  'platform', 'goodsId', 'displayName', 'bigCategory', 'isNewProduct', 'salesStatus',
  'isBiasWarehouse', 'priority', 'priorityBuyer', 'planManager', 'cancelDays',
  'sales30d', 'weightedSales', 'monthlySales',
  'overseasTotal', 'inTransit', 'domesticProcess', 'domesticStock',
  'availableDays', 'availableDaysTransit',
  'augTarget', 'waitContainer', 'loading', 'waitShip', 'shipped', 'deliveryQty',
  'remainingDelivery', 'logisticsPending',
  'productionCycle', 'moq', 'boxSpec', 'companyProfit',
  'latestGmw', 'domesticOrder', 'approvalNote', 'afterSalesRate',
  'aged180Stock', 'p6StockoutDate', 'p6OnShelfDate', // v332
];
// 运营可在线编辑的字段（自动保存云端）——2701-2712 + 预测备注 + 覆盖时间节点 + 发货备注
const FORECAST_EDITABLE = [
  ...FUTURE_MONTHS.map(m => 'p' + m), 'forecastNote', 'coverNode', 'shipNote',
];
// 预测导出模板——v296 严格按用户给的「销售预估-表头已改-1201.xlsm」销量预测 sheet 26 列
// 平台/渠道/渠道SKU/FBA/组合/PO/国家/运营负责人 + 2701–2712 + 销售预估备注/覆盖时间节点/发货总量 + 2701/2702/发货备注
// 注意：无提报月份、无2611/2612（按用户截图要求去掉）
const FORECAST_EXPORT_COLS = [
  { f: 'platform', l: '平台' }, { f: 'channel', l: '渠道' },
  { f: 'channelSku', l: '渠道SKU' }, { f: 'isFba', l: '是否FBA' }, { f: 'isCombo', l: '是否组合' },
  { f: 'isPo', l: '是否PO' }, { f: 'country', l: '国家' }, { f: 'opManager', l: '运营负责人' },
  ...FUTURE_MONTHS.map(m => ({ f: 'p' + m, l: m })),
  { f: 'forecastNote', l: '销售预估备注' }, { f: 'coverNode', l: '覆盖时间节点', date: true },
  { f: 'shipTotal', l: '发货总量' },
  { f: 's2701', l: '2701' }, { f: 's2702', l: '2702' },
  { f: 'shipNote', l: '发货备注' },
];

// ===== v306：预测导出——填进 xlsm 模板（保留 WPS 宏 JDEData.bin 与「结果」表，只写「销量预测」sheet）=====
// 模板 = 桌面「销售预估-表头已改-1201.xlsm」原文件字节（内嵌 base64，内含宏与样式，勿改）；
// 导出时只替换 zip 里的 xl/worksheets/sheet1.xml（追加数据行）+ xl/workbook.xml（筛选范围），其余条目原样拷贝。
const FORECAST_TEMPLATE_XLSM_B64 = [
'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',
].join('');
const FORECAST_TEMPLATE_SHEET = 'xl/worksheets/sheet1.xml';
// 模板里 sheet1.xml / workbook.xml 原始内容（与 zip 内解压结果逐字节一致，test 校验），避免依赖 DecompressionStream
const FORECAST_TEMPLATE_SHEET_XML = String.raw`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:etc="http://www.wps.cn/officeDocument/2017/etCustomData"><sheetPr codeName="Sheet1"><tabColor rgb="FF00B0F0"/></sheetPr><dimension ref="A1:Z1"/><sheetViews><sheetView tabSelected="1" zoomScale="90" zoomScaleNormal="90" workbookViewId="0"><pane xSplit="8" ySplit="1" topLeftCell="I2" activePane="bottomRight" state="frozen"/><selection/><selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight" activeCell="Z1" sqref="Z$1:AA$1048576"/></sheetView></sheetViews><sheetFormatPr defaultColWidth="9" defaultRowHeight="14.25"/><cols><col min="1" max="1" width="5.69166666666667" style="3" customWidth="1"/><col min="2" max="2" width="5.34166666666667" style="3" customWidth="1"/><col min="3" max="3" width="13.125" style="4" customWidth="1"/><col min="4" max="4" width="3.60833333333333" style="4" customWidth="1" outlineLevel="1"/><col min="5" max="5" width="2.79166666666667" style="4" customWidth="1" outlineLevel="1"/><col min="6" max="7" width="4.06666666666667" style="3" customWidth="1"/><col min="8" max="8" width="5.34166666666667" style="3" customWidth="1" outlineLevel="1"/><col min="9" max="10" width="5.375" style="5" customWidth="1"/><col min="11" max="13" width="5.375" style="6" customWidth="1"/><col min="14" max="14" width="5.375" style="5" customWidth="1"/><col min="15" max="20" width="5.375" style="3" customWidth="1"/><col min="21" max="22" width="9" style="3"/><col min="23" max="23" width="8.125" style="3" customWidth="1"/><col min="24" max="25" width="9" style="3"/><col min="26" max="26" width="8.125" style="3" customWidth="1"/><col min="27" max="16384" width="9" style="3"/></cols><sheetData><row r="1" s="2" customFormat="1" ht="47" customHeight="1" spans="1:26"><c r="A1" s="7" t="s"><v>0</v></c><c r="B1" s="7" t="s"><v>1</v></c><c r="C1" s="8" t="s"><v>2</v></c><c r="D1" s="9" t="s"><v>3</v></c><c r="E1" s="8" t="s"><v>4</v></c><c r="F1" s="10" t="s"><v>5</v></c><c r="G1" s="10" t="s"><v>6</v></c><c r="H1" s="11" t="s"><v>7</v></c><c r="I1" s="12"><v>2701</v></c><c r="J1" s="12"><v>2702</v></c><c r="K1" s="12"><v>2703</v></c><c r="L1" s="12"><v>2704</v></c><c r="M1" s="12"><v>2705</v></c><c r="N1" s="12"><v>2706</v></c><c r="O1" s="12"><v>2707</v></c><c r="P1" s="12"><v>2708</v></c><c r="Q1" s="12"><v>2709</v></c><c r="R1" s="12"><v>2710</v></c><c r="S1" s="12"><v>2711</v></c><c r="T1" s="12"><v>2712</v></c><c r="U1" s="13" t="s"><v>8</v></c><c r="V1" s="13" t="s"><v>9</v></c><c r="W1" s="14" t="s"><v>10</v></c><c r="X1" s="2"><v>2701</v></c><c r="Y1" s="2"><v>2702</v></c><c r="Z1" s="15" t="s"><v>11</v></c></row></sheetData><sheetProtection formatCells="0" insertHyperlinks="0" autoFilter="0"/><autoFilter ref="A1:Z1" xmlns:etc="http://www.wps.cn/officeDocument/2017/etCustomData" etc:filterBottomFollowUsedRange="0"><extLst/></autoFilter><pageMargins left="0.75" right="0.75" top="1" bottom="1" header="0.5" footer="0.5"/><pageSetup paperSize="9" orientation="portrait"/><headerFooter/></worksheet>`;
const FORECAST_TEMPLATE_WORKBOOK_XML = String.raw`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:dbsheet="http://web.wps.cn/et/2021/dbsheet" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="x15" xmlns:x15="http://schemas.microsoft.com/office/spreadsheetml/2010/11/main"><fileVersion appName="xl" lastEdited="3" lowestEdited="5" rupBuild="9302"/><workbookPr codeName="ThisWorkbook"/><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x15"><x15ac:absPath url="C:\Users\wsy\Desktop\" xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac"/></mc:Choice></mc:AlternateContent><bookViews><workbookView windowWidth="27945" windowHeight="11805" tabRatio="711"/></bookViews><sheets><sheet name="销量预测" sheetId="3" r:id="rId1"/><sheet name="结果" sheetId="68" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">销量预测!$A$1:$Z$1</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">结果!$A$1:$P$1</definedName></definedNames><calcPr calcId="191029"/><extLst><ext uri="{B58B0392-4F1F-4190-BB64-5DF3571DCE5F}" xmlns:xcalcf="http://schemas.microsoft.com/office/spreadsheetml/2018/calcfeatures"><xcalcf:calcFeatures><xcalcf:feature name="microsoft.com:RD"/><xcalcf:feature name="microsoft.com:Single"/><xcalcf:feature name="microsoft.com:FV"/><xcalcf:feature name="microsoft.com:CNMTM"/><xcalcf:feature name="microsoft.com:LET_WF"/><xcalcf:feature name="microsoft.com:LAMBDA_WF"/><xcalcf:feature name="microsoft.com:ARRAYTEXT_WF"/></xcalcf:calcFeatures></ext></extLst></workbook>`;
// 导出 26 列中按数字写入的字段（p2701–p2712 / 发货总量 / 2701·2702 发货建议）
const FC_EXPORT_NUM_FIELDS = new Set([...FUTURE_MONTHS.map(m => 'p' + m), 'shipTotal', 's2701', 's2702']);

function fcB64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let _fcCrcTable = null;
function fcCrc32(bytes) {
  if (!_fcCrcTable) {
    _fcCrcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      _fcCrcTable[n] = c >>> 0;
    }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = _fcCrcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function fcDeflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch (e) { return null; }
}

// 读取 zip 中央目录：保留每条原始中央记录（未改条目原样输出）
function fcZipRead(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('模板不是有效 zip/xlsm');
  const total = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  const commentLen = dv.getUint16(eocd + 20, true);
  const comment = bytes.subarray(eocd + 22, eocd + 22 + commentLen);
  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < total; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('模板 zip 中央目录损坏');
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const relOffset = dv.getUint32(p + 42, true);
    const nameBytes = bytes.subarray(p + 46, p + 46 + nlen);
    const extraBytes = bytes.subarray(p + 46 + nlen, p + 46 + nlen + elen);
    const name = new TextDecoder('utf-8').decode(nameBytes);
    const recLen = 46 + nlen + elen + clen;
    const localNameLen = dv.getUint16(relOffset + 26, true);
    const localExtraLen = dv.getUint16(relOffset + 28, true);
    const dataStart = relOffset + 30 + localNameLen + localExtraLen;
    entries.push({
      name, flags, method, crc, csize, usize, relOffset, dataStart,
      dataEnd: dataStart + csize,
      ltime: dv.getUint16(relOffset + 10, true), ldate: dv.getUint16(relOffset + 12, true),
      nameBytes, extraBytes, rawCd: bytes.subarray(p, p + recLen),
    });
    p += recLen;
  }
  return { entries, cdOffset, comment };
}

// 重建 zip：replacements = { 条目名: Uint8Array(未压缩新内容) }；其余条目（含宏 JDEData.bin、结果表）原样拷贝
async function fcZipPatch(origBytes, replacements) {
  const { entries, comment } = fcZipRead(origBytes);
  const chunks = [];
  const newCd = [];
  let offset = 0;
  const pushBytes = (b) => { chunks.push(b); offset += b.length; };
  for (const e of entries) {
    const newOffset = offset;
    if (Object.prototype.hasOwnProperty.call(replacements, e.name)) {
      const raw = replacements[e.name];
      const usize = raw.length;
      const crc = fcCrc32(raw);
      let comp = await fcDeflateRaw(raw);
      let method = 8;
      if (!comp || comp.length >= usize) { comp = raw; method = 0; }
      const csize = comp.length;
      const lh = new Uint8Array(30);
      const ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);            // version needed
      ldv.setUint16(6, 0, true);             // flags
      ldv.setUint16(8, method, true);
      ldv.setUint16(10, e.ltime, true);
      ldv.setUint16(12, e.ldate, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, csize, true);
      ldv.setUint32(22, usize, true);
      ldv.setUint16(26, e.nameBytes.length, true);
      ldv.setUint16(28, e.extraBytes.length, true);
      pushBytes(lh); pushBytes(e.nameBytes); pushBytes(e.extraBytes); pushBytes(comp);
      const cd = new Uint8Array(e.rawCd);
      const cdv = new DataView(cd.buffer);
      cdv.setUint16(8, 0, true);
      cdv.setUint16(10, method, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, csize, true);
      cdv.setUint32(24, usize, true);
      cdv.setUint32(42, newOffset, true);
      newCd.push(cd);
    } else {
      let end = e.dataEnd;
      if (e.flags & 8) { // 数据描述符（模板没有，兜底）
        const sig = end + 4 <= origBytes.length && new DataView(origBytes.buffer, origBytes.byteOffset).getUint32(end, true) === 0x08074b50;
        end += sig ? 16 : 12;
      }
      pushBytes(origBytes.subarray(e.relOffset, end));
      const cd = new Uint8Array(e.rawCd);
      new DataView(cd.buffer).setUint32(42, newOffset, true);
      newCd.push(cd);
    }
  }
  const cdOffset = offset;
  for (const cd of newCd) pushBytes(cd);
  const cdSize = offset - cdOffset;
  const eocd = new Uint8Array(22 + comment.length);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, cdSize, true);
  edv.setUint32(16, cdOffset, true);
  edv.setUint16(20, comment.length, true);
  eocd.set(comment, 22);
  pushBytes(eocd);
  const out = new Uint8Array(offset);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

function fcColLetter(i) {
  let s = '';
  i += 1;
  while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); }
  return s;
}
function fcStripXmlCtrl(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
function fcEscXmlText(s) { return fcStripXmlCtrl(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// 生成「销量预测」新 sheet XML：保留模板表头行（含样式/冻结/筛选），从第 2 行起追加数据（inlineStr 文本 + 数字）
function fcBuildForecastSheetXml(tplXml, aoa, cols) {
  const ncols = cols.length;
  const lastRow = aoa.length + 1;
  const lastCol = fcColLetter(ncols - 1);
  const rowsOut = [];
  for (let ri = 0; ri < aoa.length; ri++) {
    const r = ri + 2;
    const vals = aoa[ri];
    const cells = [];
    for (let ci = 0; ci < ncols; ci++) {
      const v = vals[ci];
      if (v === undefined || v === null) continue;
      const s = fcStripXmlCtrl(v);
      if (s === '') continue;
      const ref = fcColLetter(ci) + r;
      let num = null;
      if (FC_EXPORT_NUM_FIELDS.has(cols[ci].f)) {
        const t = s.trim();
        if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(t)) {
          const n = Number(t);
          if (isFinite(n) && Math.abs(n) < 1e15) num = n;
        }
      }
      if (num !== null) {
        cells.push(`<c r="${ref}"><v>${num}</v></c>`);
      } else {
        const sp = /^\s|\s$|[\n\t]/.test(s) ? ' xml:space="preserve"' : '';
        cells.push(`<c r="${ref}" t="inlineStr"><is><t${sp}>${fcEscXmlText(s)}</t></is></c>`);
      }
    }
    rowsOut.push(`<row r="${r}" spans="1:${ncols}">${cells.join('')}</row>`);
  }
  let xml = tplXml;
  xml = xml.replace(/<dimension ref="[^"]*"\s*\/>/, () => `<dimension ref="A1:${lastCol}${lastRow}"/>`);
  const m = xml.match(/<sheetData>([\s\S]*?)<\/sheetData>/);
  if (!m) throw new Error('模板缺少 sheetData');
  const headerRows = m[1];
  xml = xml.replace(/<sheetData>[\s\S]*?<\/sheetData>/, () => `<sheetData>${headerRows}${rowsOut.join('')}</sheetData>`);
  xml = xml.replace(/<autoFilter ref="A1:[A-Z]+1"/, (mt) => mt.replace(/ref="[^"]*"/, `ref="A1:${lastCol}${lastRow}"`));
  return { xml, lastRow, lastCol };
}

function fcPatchWorkbookFilter(xml, lastRow, lastCol) {
  const oldRef = '销量预测!$A$1:$Z$1';
  const newRef = `销量预测!$A$1:$${lastCol}$${lastRow}`;
  return xml.split(oldRef).join(newRef);
}

// 生成导出的 xlsm 字节：模板原样 + 仅替换 sheet1/workbook.xml
async function fcBuildForecastXlsmBytes(aoa) {
  const tpl = fcB64ToBytes(FORECAST_TEMPLATE_XLSM_B64);
  const sheetRes = fcBuildForecastSheetXml(FORECAST_TEMPLATE_SHEET_XML, aoa, FORECAST_EXPORT_COLS);
  const wbXml = fcPatchWorkbookFilter(FORECAST_TEMPLATE_WORKBOOK_XML, sheetRes.lastRow, sheetRes.lastCol);
  const enc = new TextEncoder();
  return fcZipPatch(tpl, {
    [FORECAST_TEMPLATE_SHEET]: enc.encode(sheetRes.xml),
    'xl/workbook.xml': enc.encode(wbXml),
  });
}

function fcDownloadBytes(bytes, filename, mime) {
  const blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { try { a.remove(); } catch (e) {} URL.revokeObjectURL(url); }, 1500);
}

const COLS = {
  // 运营视图列（v281：移除原供应商库存/现货箱单/可交/交期/采购备注，改为 NS 差异表现货库存）
  operation: [
    { f: 'channel', l: '渠道', filter: 'multi', filterKey: 'channel', filterField: 'channel' },
    { f: 'channelSku', l: '渠道SKU' },
    { f: 'displayName', l: '显示名称', filter: 'multi', filterKey: 'name', filterField: 'displayName' },
    { f: 'salesStatus', l: '销售状态', filter: 'multi', filterKey: 'status', filterField: 'salesStatus' },
    { f: 'priority', l: '优先级', filter: 'multi', filterKey: 'priority', filterField: 'priority' },
    { f: 'country', l: '目的国家', filter: 'multi', filterKey: 'country', filterField: 'country' },
    { f: 'opManager', l: '运营负责人', filter: 'multi', filterKey: 'op-manager', filterField: 'opManager' },
    { f: 'priorityBuyer', l: '采购员', click: 'buyer', filter: 'multi', filterKey: 'buyer', filterField: 'priorityBuyer' },
    { f: 'planManager', l: '计划负责人' },
    { f: 'sepEstSales', l: MONTH_NOW + '预估销量' },
    { f: 'overseasStock', l: '海外仓库存(T-2)' },
    { f: 'inTransit', l: '在途(T-2)' },
    { f: 'domesticStock', l: '国内实仓(T-2)' },
    { f: 'domesticOrder', l: '国内订单' },
    { f: 'spotStock', l: '现货库存', filter: 'numeric', filterKey: 'spot-stock', filterField: 'spotStock' },
    { f: 'stockoutDate', l: '预计断货日期', filter: 'multi', filterKey: 'stockout-date', filterField: 'stockoutDate' },
    { f: 'nextBatchDate', l: '最近批次预计到货日期', filter: 'multi', filterKey: 'next-batch-date', filterField: 'nextBatchDate' },
    { f: 'nextBatchQty', l: '最近批次数量', filter: 'numeric', filterKey: 'next-batch-qty', filterField: 'nextBatchQty' },
    { f: 'availableDays', l: '可售天数' },
    { f: 'augTarget', l: MONTH_NOW + '目标(T-2)', filter: 'numeric', filterKey: 'aug-target', filterField: 'augTarget' },
    { f: 'deliveryQty', l: '交付数量', filter: 'numeric', filterKey: 'delivery-qty', filterField: 'deliveryQty' },
    { f: 'remainingDelivery', l: '剩余交付', filter: 'numeric', filterKey: 'remaining-delivery', filterField: 'remainingDelivery' },
    { f: 'sepOnShelf', l: MONTH_NOW + '预计上架(T-2)', filter: 'numeric', filterKey: 'sep-on-shelf', filterField: 'sepOnShelf' },
    { f: 'waitContainer', l: '待装柜' },
    { f: 'loading', l: '装柜中' },
    { f: 'waitShip', l: '待发货' },
    { f: 'logisticsPending', l: '物流未处理' },
    { f: 'stockHealthStatus', l: '库存健康状态', filter: 'multi', filterKey: 'stock-health-status', filterField: 'stockHealthStatus' },
  ],

  // 计划视图列（含优先级、供应商库存、催更按钮）
  plan: [
    { f: 'channel', l: '渠道', filter: 'multi', filterKey: 'channel', filterField: 'channel' },
    { f: 'channelSku', l: '渠道SKU', click: 'shipJudge' }, // v379：点SKU打开加单判断面板
    { f: 'displayName', l: '显示名称', filter: 'multi', filterKey: 'name', filterField: 'displayName' },
    { f: 'salesStatus', l: '销售状态', filter: 'multi', filterKey: 'status', filterField: 'salesStatus' },
    { f: 'priority', l: '优先级', filter: 'multi', filterKey: 'priority', filterField: 'priority' },
    { f: 'country', l: '目的国家', filter: 'multi', filterKey: 'country', filterField: 'country' },
    { f: 'planManager', l: '计划负责人', filter: 'multi', filterKey: 'plan-manager', filterField: 'planManager' },
    { f: 'opManager', l: '运营负责人', filter: 'multi', filterKey: 'op-manager', filterField: 'opManager' },
    { f: 'priorityBuyer', l: '采购员', click: 'buyer', filter: 'multi', filterKey: 'buyer', filterField: 'priorityBuyer' },
    { f: 'sepEstSales', l: MONTH_NOW + '预估销量' },
    { f: 'overseasStock', l: '海外仓库存(T-2)' },
    { f: 'inTransit', l: '在途(T-2)' },
    { f: 'domesticStock', l: '国内实仓(T-2)' },
    { f: 'domesticOrder', l: '国内订单' },
    { f: 'cancelSupplierStock', l: '供应商库存' },
    { f: 'stockoutDate', l: '预计断货日期', filter: 'multi', filterKey: 'stockout-date', filterField: 'stockoutDate' },
    { f: 'nextBatchDate', l: '最近批次预计到货日期', filter: 'multi', filterKey: 'next-batch-date', filterField: 'nextBatchDate' },
    { f: 'nextBatchQty', l: '最近批次数量', filter: 'numeric', filterKey: 'next-batch-qty', filterField: 'nextBatchQty' },
    { f: 'augSpotBox', l: MONTH_NOW + '现货箱单' },
    { f: 'availableDays', l: '可售天数' },
    // v379：发货规则列——建议发货量（150天水位缺口）+ 发货建议标记（优先级/零散/超上限）
    { f: '_shipQty', l: '建议发货量', filter: 'numeric', filterKey: 'ship-qty', filterField: '_shipQty' },
    { f: '_shipTags', l: '发货建议', html: true },
    { f: 'augTarget', l: MONTH_NOW + '目标(T-2)', filter: 'numeric', filterKey: 'aug-target', filterField: 'augTarget' },
    { f: 'deliveryQty', l: '交付数量', filter: 'numeric', filterKey: 'delivery-qty', filterField: 'deliveryQty' },
    { f: 'remainingDelivery', l: '剩余交付', filter: 'numeric', filterKey: 'remaining-delivery', filterField: 'remainingDelivery' },
    { f: 'sepOnShelf', l: MONTH_NOW + '预计上架(T-2)', filter: 'numeric', filterKey: 'sep-on-shelf', filterField: 'sepOnShelf' },
    { f: 'waitContainer', l: '待装柜' },
    { f: 'loading', l: '装柜中' },
    { f: 'waitShip', l: '待发货' },
    { f: 'logisticsPending', l: '物流未处理' },
    { f: 'sepDeliverable', l: MONTH_NOW + '可交数量', filter: 'numeric', filterKey: 'sep-deliverable', filterField: 'sepDeliverable' },
    { f: 'sepDeliveryDate', l: MONTH_NOW + '交期', filter: 'multi', filterKey: 'sep-delivery-date', filterField: 'sepDeliveryDate' },
    { f: 'sepRemark', l: MONTH_NOW + '采购备注', filter: 'multi', filterKey: 'sep-remark', filterField: 'sepRemark' },
    { f: 'stockHealthStatus', l: '库存健康状态', filter: 'multi', filterKey: 'stock-health-status', filterField: 'stockHealthStatus' },
  ],

  // 可展开的隐藏字段
  expandable: {
    basicInfo: [
      { f: 'isFba', l: '是否FBA' },
      { f: 'isCombo', l: '是否组合' },
      { f: 'isPo', l: '是否PO' },
      { f: 'country', l: '国家' },
    ],
    salesData: [
      { f: 'sales3d', l: '3d(T-2)' },
      { f: 'monthlySales', l: '月销(T)' },
      { f: 'salesJun', l: YM2_PREV2 + '月' },
      { f: 'salesJul', l: YM2_PREV + '月(T-2)' },
      { f: 'salesAug', l: YM2_NOW + '月(T-2)' },
    ],
  },

  // 采购-供应商追踪表列（工厂=供应商，只显示一个）
  // v279：箱单三列随当前月切为 11月（oct 字段，来自供应商追踪表上传的 11月 分组）；
  // 移除 销售状态/202609目标/9月目标/交付数量/剩余交付/9月预计上架/供应商库存/9月可交数量/9月交期/9月采购备注
  supplier: [
    { f: 'channel', l: '渠道', filter: 'multi', filterKey: 'channel', filterField: 'channel' },
    { f: 'channelSku', l: 'SKU' },
    { f: 'comboSku', l: '组合SKU' },
    { f: 'displayName', l: '显示名称', filter: 'multi', filterKey: 'name', filterField: 'displayName' },
    { f: 'isCombo', l: '是否组合', filter: 'multi', filterKey: 'sup-is-combo', filterField: 'isCombo' },
    { f: 'isFba', l: '是否FBA', filter: 'multi', filterKey: 'sup-is-fba', filterField: 'isFba' },
    { f: 'country', l: '目的国家', filter: 'multi', filterKey: 'country', filterField: 'country' },
    { f: 'buyer', l: '采购员', filter: 'multi', filterKey: 'buyer', filterField: 'buyer' },
    { f: 'supplier', l: '供应商', filter: 'multi', filterKey: 'supplier', filterField: 'supplier' },
    { f: 'supplierStatus', l: '供应商状态', filter: 'multi', filterKey: 'supplier-status', filterField: 'supplierStatus' },
    { f: 'octTargetSup', l: '202610目标', filter: 'numeric', filterKey: 'oct-target-sup', filterField: 'octTargetSup' },
    { f: 'novTargetSup', l: '202611目标', filter: 'numeric', filterKey: 'nov-target-sup', filterField: 'novTargetSup' },
    { f: 'octPendingBoxCombo', l: MONTH_NOW + '待交付箱单-组合配件', filter: 'numeric', filterKey: 'pending-combo', filterField: 'octPendingBoxCombo' },
    { f: 'octPendingBox', l: MONTH_NOW + '待交付箱单', filter: 'numeric', filterKey: 'pending', filterField: 'octPendingBox' },
    { f: 'octSpotBox', l: MONTH_NOW + '现货箱单', filter: 'numeric', filterKey: 'oct-spot-box', filterField: 'octSpotBox' },
    { f: 'octDeliverable', l: MONTH_NOW + '可交数量', edit: true, filter: 'numeric', filterKey: 'oct-deliverable', filterField: 'octDeliverable' },
    { f: 'octDeliveryDate', l: MONTH_NOW + '交期', edit: true, filter: 'multi', filterKey: 'oct-delivery-date', filterField: 'octDeliveryDate' },
    { f: 'octRemark', l: MONTH_NOW + '采购备注', edit: true, filter: 'multi', filterKey: 'oct-remark', filterField: 'octRemark' },
  ],
};

// 采购页“导出Excel / 批量上传”使用的列定义：保证导出→填写→上传是同一份表头，可交数量/交期/备注能写回 supplier
// v279：与跟踪表视图同步——箱单三列改为 11月（oct 字段），移除 9月/销量类列
const PURCHASE_TRACKING_EXPORT_COLS = [
  { f: 'channel', l: '渠道' },
  { f: 'channelSku', l: 'SKU' },
  { f: 'comboSku', l: '组合SKU' },
  { f: 'displayName', l: '显示名称' },
  { f: 'isCombo', l: '是否组合' },
  { f: 'isFba', l: '是否FBA' },
  { f: 'country', l: '目的国家' },
  { f: 'buyer', l: '采购员' },
  { f: 'supplier', l: '供应商' },
  { f: 'supplierStatus', l: '供应商状态' },
  { f: 'octTargetSup', l: '202610目标' },
  { f: 'novTargetSup', l: '202611目标' },
  { f: 'octPendingBoxCombo', l: MONTH_NOW + '待交付箱单-组合配件' },
  { f: 'octPendingBox', l: MONTH_NOW + '待交付箱单' },
  { f: 'octSpotBox', l: MONTH_NOW + '现货箱单' },
  { f: 'octDeliverable', l: MONTH_NOW + '可交数量' },
  { f: 'octDeliveryDate', l: MONTH_NOW + '交期' },
  { f: 'octRemark', l: MONTH_NOW + '采购备注' },
];

// 供应商库存列标题的上传日期标注
function getSupplierStockDateLabel() {
  const u = Store.getUpdateTimes();
  const t = u['cancel'];
  if (!t) return '';
  const d = new Date(t);
  return `(${d.getMonth() + 1}/${d.getDate()})`;
}

// ===== 行点击高亮（所有页面通用） =====
function selectRow(el) {
  const table = el.closest('table');
  if (!table) return;
  table.querySelectorAll('tr.row-selected').forEach(r => r.classList.remove('row-selected'));
  el.classList.add('row-selected');
}

// ===== 渲染可展开表格 =====
// 重渲染表格时保留横向/纵向滚动位置，避免"滑动浏览后点击/编辑"导致整表跳回开头
function setTableHTML(wrap, html) {
  const el = typeof wrap === 'string' ? document.getElementById(wrap) : wrap;
  if (!el) return;
  const sc = el.querySelector('.table-scroll');
  const sl = sc ? sc.scrollLeft : 0;
  const st = sc ? sc.scrollTop : 0;
  el.innerHTML = html;
  const nsc = el.querySelector('.table-scroll');
  if (nsc) {
    try {
      const maxLeft = nsc.scrollWidth - nsc.clientWidth;
      nsc.scrollLeft = Math.max(0, Math.min(sl, maxLeft));
      nsc.scrollTop = st;
    } catch (_) {}
  }
}

// ===== v379：计划窗口发货规则（据《发货计划规则汇总》文档：吴思音水位 / 贺晶排序 / 熊亚鹏加单流程）=====
// 数据源约束：计划角色只拉 sales / ops_detail / ns_stock / supplier / cancel / replenish，
// 不拉 platform6 / forecast → 利润、售后率、库龄180库存拿不到；这些规则只做「数据待补」提示，不硬算。
const PLAN_TARGET_DAYS = 150;   // 吴思音：150 天水位目标
const PLAN_MIN_SHIP = 5;        // 吴思音：最小发货阈值 5 件（P0 除外）
const PLAN_CAP_MULT = 2;        // 熊亚鹏：发货上限 = 双倍公司级加权月销
function planNum(v) {
  if (v === '' || v == null) return NaN;
  const n = parseFloat(String(v).replace(/,/g, '').replace('%', '').trim());
  return isNaN(n) ? NaN : n;
}
// 统一算出某行的水位缺口 / 缺货等级 / 优先级 / 零散 / 超上限，供预警条、列打标、加单面板共用
function planShipMetrics(row) {
  const days = planNum(row.availableDays);          // 可售天数（近似周转天数，贺晶排序口径）
  const monthly = planNum(row.monthlySales);        // 正常库存月销
  const daily = monthly > 0 ? monthly / 30 : NaN;   // 日销
  const target = planNum(row.augTarget);            // 本月发货目标
  // 吴思音：水位缺口 = (150 − 可售天数) × 日销，再用库龄>180库存封顶（有该字段才封顶）
  const gapRaw = (!isNaN(days) && days < PLAN_TARGET_DAYS && !isNaN(daily)) ? Math.round((PLAN_TARGET_DAYS - days) * daily) : 0;
  const aged = planNum(row.aged180Stock);
  const shipQty = (!isNaN(aged) && aged > 0) ? Math.min(gapRaw, aged) : gapRaw;
  // 缺货等级：<14 紧急 / <30 预警 / <150 关注 / ≥150 充足 / 无数据
  let level = '', levelCls = '';
  if (isNaN(days)) { level = '无数据'; levelCls = ''; }
  else if (days < 14) { level = '紧急缺货'; levelCls = 'danger'; }
  else if (days < 30) { level = '缺货预警'; levelCls = 'danger'; }
  else if (days < PLAN_TARGET_DAYS) { level = '水位偏低'; levelCls = 'warn'; }
  else { level = '水位充足'; levelCls = 'success'; }
  // 贺晶：周转小的优先、高的缓发（这里用可售天数近似周转天数）
  let priority = '';
  if (!isNaN(days)) priority = days < 30 ? '优先发' : (days >= PLAN_TARGET_DAYS ? '缓发' : '正常');
  // 吴思音：<5 件零散不单独发；P0 呆滞除外
  const isP0 = /p0/i.test(String(row.priority || ''));
  const scattered = shipQty > 0 && shipQty < PLAN_MIN_SHIP && !isP0;
  // 熊亚鹏：本月目标超过双倍月销 → 需管理层审批
  const cap = !isNaN(monthly) && monthly > 0 ? Math.round(monthly * PLAN_CAP_MULT) : NaN;
  const overCap = !isNaN(cap) && !isNaN(target) && target > cap;
  return { days, monthly, daily: isNaN(daily) ? 0 : daily, target, shipQty, gapRaw,
    aged: isNaN(aged) ? 0 : aged, level, levelCls, priority, scattered, isP0, cap, overCap };
}

function renderExpandableTable(cols, data, opts) {
  opts = opts || {};
  const expandable = COLS.expandable;
  const totalCols = cols.length + 1; // +1 for expand button

  // 计算冻结列的left偏移
  const freezeWidths = { __expand: 30 };
  let cumulativeLeft = 30;
  const freezeOffsets = {};
  cols.forEach((c, i) => {
    if (c.freeze) {
      const w = c.f === 'channel' ? 70 : (c.f === 'channelSku' ? 120 : 80);
      freezeOffsets[i] = cumulativeLeft;
      cumulativeLeft += w;
      freezeWidths[c.f] = w;
    }
  });

  let html = '<div class="table-scroll"><table class="data-table"><thead><tr>';
  html += `<th style="width:30px">▶</th>`;
  const headerFilterUI = opts.headerFilterUI || '';
  cols.forEach((c, i) => {
    const freezeStyle = c.freeze ? `class="frozen${i === 0 ? ' frozen-corner' : ''}" style="left:${freezeOffsets[i] || 0}px;z-index:${i === 0 ? 12 : 11}"` : '';
    const label = c.l === '供应商库存' ? `${c.l}${getSupplierStockDateLabel()}` : c.l;
    const filterBtn = (c.filter === 'numeric' && c.filterKey && headerFilterUI)
      ? `<button type="button" class="col-filter-btn" title="数字筛选" data-filter-ui="${headerFilterUI}" data-filter-col="${c.filterKey}" data-header-filter="${headerFilterUI}-${c.filterKey}">▼</button>`
      : (c.filter === 'multi' && c.filterKey && headerFilterUI)
      ? `<button type="button" class="col-filter-btn" title="多选筛选" data-filter-ui="${headerFilterUI}" data-filter-col="${c.filterKey}" data-header-filter="${headerFilterUI}-${c.filterKey}">▼</button>`
      : (c.filter === 'search' && c.filterKey && headerFilterUI)
      ? `<button type="button" class="col-filter-btn" title="搜索筛选" data-filter-ui="${headerFilterUI}" data-filter-col="${c.filterKey}" data-header-filter="${headerFilterUI}-${c.filterKey}">▼</button>`
      : '';
    html += `<th ${freezeStyle}><div class="th-with-filter"><span class="th-label">${escapeHtml(label)}</span>${filterBtn}</div></th>`;
  });
  html += '</tr></thead><tbody>';

  data.forEach((row, ri) => {
    const days = parseFloat(row.availableDays);
    const isShort = !isNaN(days) && days < 14;
    const expandId = (opts.expandPrefix || 'row') + '_' + (opts.offset || 0) + '_' + ri;

    html += `<tr ${isShort ? 'class="highlight-row"' : ''} onclick="selectRow(this)">`;
    html += `<td style="width:30px" onclick="toggleExpand('${expandId}', this);event.stopPropagation()">▶</td>`;
    cols.forEach((c, ci) => {
      const val = row[c.f] ?? '';
      const freezeStyle = c.freeze ? `class="frozen${ci === 0 ? ' frozen-corner' : ''}" style="left:${freezeOffsets[ci] || 0}px;z-index:${ci === 0 ? 9 : 8}"` : '';
      if (c.click === 'buyer') {
        const buyer = escapeHtml(val);
        const buyerJs = escapeJsString(val || '');
        const buyerClick = opts.clickHandler || 'OperationUI.showBuyerDetails';
        const inner = `<span class="clickable" onclick="${buyerClick}('${escapeJsString(row.channelSku || '')}', '${buyerJs}')">${buyer || '-'}</span>`;
        html += `<td ${freezeStyle}>${inner}</td>`;
      } else if (c.f === 'spotStock') {
        const skuJs = escapeJsString(row.channelSku || '');
        const shown = (val === '' || val === null || val === undefined)
          ? '-'
          : `<span class="clickable stock-link" onclick="showSpotStockDetails('${skuJs}')" title="点击查看供应商编码明细">${escapeHtml(val)}</span>`;
        html += `<td ${freezeStyle}>${shown}</td>`;
      } else if (c.click === 'shipJudge' && opts.skuClickHandler) {
        // v379：计划视图点 SKU 打开加单判断面板（熊亚鹏流程）
        const skuJs = escapeJsString(row.channelSku || '');
        html += `<td ${freezeStyle}><span class="clickable stock-link" onclick="${opts.skuClickHandler}('${skuJs}')" title="点击查看加单判断（催货/加发货分流）">${escapeHtml(val) || '-'}</span></td>`;
      } else if (c.edit && opts.editable) {
        html += `<td class="editable ${c.freeze ? 'frozen' : ''}" ${c.freeze ? `style="left:${freezeOffsets[ci] || 0}px;z-index:8"` : ''} onclick="${opts.editHandler || 'PurchaseUI.startEdit'}(${ri}, '${c.f}', this)" title="点击编辑">${escapeHtml(val) || '<span style="color:#ccc">点击编辑</span>'}</td>`;
      } else if (c.html) {
        html += `<td ${freezeStyle} title="">${val || '-'}</td>`;
      } else {
        html += `<td ${freezeStyle} title="${escapeHtml(val)}">${escapeHtml(val)}</td>`;
      }
    });
    html += '</tr>';

    // 展开行（默认隐藏）
    html += `<tr id="${expandId}" class="detail-row" style="display:none">`;
    html += `<td colspan="${totalCols}">`;
    html += '<div class="detail-grid">';
    html += '<div class="detail-section"><strong>基础信息</strong><div class="detail-fields">';
    expandable.basicInfo.forEach(c => {
      html += `<span class="detail-field"><label>${escapeHtml(c.l)}:</label> ${escapeHtml(row[c.f] ?? '')}</span>`;
    });
    html += '</div></div>';
    if (!opts.hideSalesData) {
      html += '<div class="detail-section"><strong>销量数据</strong><div class="detail-fields">';
      expandable.salesData.forEach(c => {
        html += `<span class="detail-field"><label>${escapeHtml(c.l)}:</label> ${escapeHtml(row[c.f] ?? '')}</span>`;
      });
      html += '</div></div>';
    }
    html += '</div>';
    html += '</td></tr>';
  });

  html += '</tbody></table></div>';
  return html;
}

function toggleExpand(id, cell) {
  const row = document.getElementById(id);
  if (!row) return;
  if (row.style.display === 'none') {
    row.style.display = 'table-row';
    cell.textContent = '▼';
    cell.classList.add('expanded');
  } else {
    row.style.display = 'none';
    cell.textContent = '▶';
    cell.classList.remove('expanded');
  }
}

// 表头筛选触发：数字筛选 / 多选筛选统一入口
function openHeaderFilter(btn, uiName, col, event) {
  // 防御：兼容事件委托和内联 handler 两种调用方式
  const ev = event || (typeof window !== 'undefined' && window.event);
  if (ev && ev.stopPropagation) { try { ev.stopPropagation(); } catch (_) {} }
  if (ev && ev.preventDefault) { try { ev.preventDefault(); } catch (_) {} }

  // 如果是从 data-* 触发，参数可能只传了 btn
  if (!uiName && btn) {
    uiName = btn.getAttribute('data-filter-ui');
    col = btn.getAttribute('data-filter-col');
  }
  if (!btn || !uiName || !col) {
    console.warn('[openHeaderFilter] missing params', { btn: !!btn, uiName, col });
    return;
  }

  const ui = (typeof UI_REGISTRY !== 'undefined' && UI_REGISTRY[uiName]) || window[uiName];
  if (!ui) {
    console.warn('[openHeaderFilter] UI not found', uiName);
    return;
  }
  console.log('[openHeaderFilter] open', uiName, col, { multi: ui._multiFilterCols, numeric: ui._numericFilterCols });

  // 多选筛选（状态/优先级/负责人/采购员等）
  if (ui._multiFilterCols && ui._multiFilterCols.includes(col) && typeof ui.openMultiFilterPanel === 'function') {
    console.log('[openHeaderFilter] opening multi panel', col);
    ui.openMultiFilterPanel(btn, col);
    return;
  }

  // 表头搜索筛选（显示名称/9月交期/采购备注/品类 等可输入关键词）
  if (ui._searchFilterCols && ui._searchFilterCols.includes(col) && typeof ui.openSearchFilterPanel === 'function') {
    ui.openSearchFilterPanel(btn, col);
    return;
  }

  // Excel 数字筛选（9月目标/剩余交付/9月可交数量 等）
  if (typeof ui.toggleFilterPanel === 'function') {
    const prefix = ({ PlanUI: 'plan', OperationUI: 'op', PurchaseUI: 'purchase', ForecastUI: 'ForecastUI' })[uiName] || '';
    if (!prefix) { console.warn('[openHeaderFilter] no prefix for', uiName); return; }
    // 自动创建缺失的数值面板（如采购页 202609/09/10目标、9月现货箱单），避免表头筛选点击无反应
    if (typeof ui.ensureFilterPanel === 'function') ui.ensureFilterPanel(col);
    const panel = document.getElementById(prefix + '-' + col + '-panel');
    if (!panel) { console.warn('[openHeaderFilter] panel not found', prefix + '-' + col + '-panel'); return; }
    // 关键修复：把面板挂到 body 下，彻底摆脱 offscreen-wrap 的 visibility:hidden / 定位 / 堆叠上下文影响，
    // 否则面板可能“看得见但点不到”（点击落不到面板上），表现为能弹出却没反应。
    if (panel.parentNode !== document.body) document.body.appendChild(panel);
    fitFilterPanel(panel, btn);
    // v353：数字/日期筛选面板不再「鼠标移开即关闭」——日期控件的原生日历弹出时鼠标必然离开面板，
    // 会导致面板瞬间消失、输入框失焦，回车和选日期都失效。改为点击面板外部关闭（见全局 click 监听）。
    panel.onmouseleave = null;
    // 强制重置 display，确保 toggleFilterPanel 判定为“需要打开”，避免面板一闪而过或没反应
    panel.style.display = 'none';
    // 同步输入框当前值并展开
    ui.toggleFilterPanel(col);
    return;
  }

  console.warn('[openHeaderFilter] no handler for', uiName, col, { multi: ui._multiFilterCols, numeric: ui._numericFilterCols });
}

// ===== 催更（全局函数） =====
function nagBuyer(channelSku, buyer, role, btn) {
  if (btn) { btn.disabled = true; btn.style.pointerEvents = 'none'; }
  const user = currentUserName || '匿名';
  if (Store.hasNagged(role, channelSku, buyer)) {
    showToast('已催更过这条记录了', 'warn');
    if (btn) {
      btn.classList.add('nagged');
      btn.removeAttribute('onclick');
      btn.textContent = '✓催';
      btn.title = '已催更';
    }
    return;
  }
  Store.addNag(role, channelSku, buyer, user);
  if (btn) {
    btn.classList.add('nagged');
    btn.disabled = true;
    btn.removeAttribute('onclick');
    btn.textContent = '✓催';
    btn.title = '已催更';
  }
  // 如果采购界面当前已打开，实时刷新其催更统计
  if (typeof PurchaseUI !== 'undefined' && PurchaseUI.userName) {
    PurchaseUI.renderNagCount();
  }
  // 刷新登录页排行榜（让催更王/人气王立刻反映；内部有元素存在性保护，非角色页调用也安全）
  renderLeaderboard('all');
  showToast('已催更：' + buyer + '（' + channelSku + '）', 'success');
}

// ===== 方案2：催更对象以供应商追踪表里的工厂采购员为准 =====
// 取某 SKU 在供应商追踪表里对应的所有工厂采购员（去重，支持一个字段含多人）
function getSupplierBuyersForSku(channelSku) {
  const skuNorm = normalizeText(channelSku || '');
  if (!skuNorm) return [];
  const supplierData = Store.getData('supplier') || [];
  const set = new Set();
  supplierData.forEach(r => {
    if (normalizeText(r.channelSku) === skuNorm && r.buyer) {
      String(r.buyer).split(/[,，、/\n]/).forEach(n => { n = n.trim(); if (n) set.add(n); });
    }
  });
  return [...set];
}

// 返回该 SKU 的催更状态：'all' 全部工厂采购员已催 / 'partial' 部分已催 / 'none' 都未催
// 若供应商追踪表里无该 SKU 的工厂采购员，则回退用列表显示的采购员（priorityBuyer）判断
function skuNagState(channelSku, priorityBuyer, role) {
  const buyers = getSupplierBuyersForSku(channelSku);
  console.log('[skuNagState]', { channelSku, role, priorityBuyer, factoryBuyers: buyers });
  if (buyers.length === 0) {
    return (priorityBuyer && Store.hasNagged(role, channelSku, normalizeText(priorityBuyer))) ? 'all' : 'none';
  }
  const all = buyers.every(b => Store.hasNagged(role, channelSku, normalizeText(b)));
  if (all) return 'all';
  const some = buyers.some(b => Store.hasNagged(role, channelSku, normalizeText(b)));
  return some ? 'partial' : 'none';
}

// 点击列表催更按钮：对该 SKU 在供应商追踪表里对应的所有工厂采购员发起催更
function nagSupplierBuyers(channelSku, role, btn, priorityBuyer) {
  if (btn) { btn.disabled = true; btn.style.pointerEvents = 'none'; }
  const user = currentUserName || '匿名';
  let buyers = getSupplierBuyersForSku(channelSku);
  console.log('[nagSupplierBuyers]', { channelSku, role, priorityBuyer, factoryBuyers: buyers });
  // 供应商追踪表里无工厂采购员时，回退催列表显示的采购员（列表有“采购员”列才会出现此按钮，所以一定有值）
  if (buyers.length === 0 && priorityBuyer) buyers = [priorityBuyer];
  if (buyers.length === 0) {
    if (btn) { btn.disabled = false; btn.style.pointerEvents = ''; }
    showToast('该 SKU 没有可催更的工厂采购员', 'warn');
    return;
  }
  let added = 0;
  const newlyNagged = [];
  buyers.forEach(b => {
    if (Store.hasNagged(role, channelSku, normalizeText(b))) return; // 已催过则跳过
    Store.addNag(role, channelSku, b, user);
    added++;
    newlyNagged.push(b);
  });
  if (btn) {
    const allDone = buyers.every(b => Store.hasNagged(role, channelSku, normalizeText(b)));
    if (allDone) {
      btn.classList.add('nagged');
      btn.textContent = '✓催';
      btn.title = '已催更该SKU对应的工厂采购员';
      btn.removeAttribute('onclick');
    } else {
      // 还有部分工厂采购员未催（新增的已记上，其余之前没催的仍可在再次点击时补齐）
      btn.disabled = false;
      btn.style.pointerEvents = '';
    }
  }
  // 立即重渲染当前工作台表格，确保按钮状态（✓催）从最新存储重新计算，避免“点了没变”的观感
  try {
    if (currentRole === 'plan' && typeof PlanUI !== 'undefined' && PlanUI.renderTable) PlanUI.renderTable();
    else if (currentRole === 'operation' && typeof OperationUI !== 'undefined' && OperationUI.renderTable) OperationUI.renderTable();
    else if (Screen.current === 'screen-purchase' && typeof PurchaseUI !== 'undefined' && PurchaseUI.refresh) PurchaseUI.refresh();
  } catch (e) { console.warn('[nagSupplierBuyers] 重渲染失败:', e); }
  if (typeof PurchaseUI !== 'undefined' && PurchaseUI.userName) PurchaseUI.renderNagCount();
  renderLeaderboard('all');
  if (added > 0) {
    showToast('已催更：' + newlyNagged.join('、') + '（' + channelSku + '）', 'success');
  } else {
    showToast('该 SKU 的工厂采购员均已催更过', 'warn');
  }
}


// ===== 字段类型校验（采购编辑用） =====
const FIELD_TYPES = {
  augDeliverable: 'number', sepDeliverable: 'number', octDeliverable: 'number',
  augDeliveryDate: 'date', sepDeliveryDate: 'date', octDeliveryDate: 'date',
  augRemark: 'text', sepRemark: 'text', octRemark: 'text',
  augSpotBox: 'text', sepSpotBox: 'text', octSpotBox: 'text',
};
function validateFieldInput(field, value) {
  const t = FIELD_TYPES[field] || 'text';
  const s = String(value).trim();
  if (!s) return { ok: true, normalized: '' };
  if (t === 'number') {
    if (!/^-?\d+(\.\d+)?$/.test(s)) return { ok: false, msg: '数量必须是数字' };
    return { ok: true, normalized: s };
  }
  if (t === 'date') {
    const year = 2026;
    // 已经是目标格式 2026/8/7 → 通过
    const m0 = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
    if (m0) return { ok: true, normalized: parseInt(m0[1]) + '/' + parseInt(m0[2]) + '/' + parseInt(m0[3]) };
    // 形如 8/9/26、8-9-26（默认2026年）
    const m0a = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2})$/);
    if (m0a) return { ok: true, normalized: '20' + parseInt(m0a[3]) + '/' + parseInt(m0a[1]) + '/' + parseInt(m0a[2]) };
    // 形如 8-7 或 8/7
    const m1 = s.match(/^(\d{1,2})[-\/](\d{1,2})$/);
    if (m1) return { ok: true, normalized: year + '/' + parseInt(m1[1]) + '/' + parseInt(m1[2]) };
    // 形如 9月7日
    const m2 = s.match(/^(\d{1,2})月(\d{1,2})日?$/);
    if (m2) return { ok: true, normalized: year + '/' + parseInt(m2[1]) + '/' + parseInt(m2[2]) };
    // 形如 2026年9月7日
    const m3 = s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?$/);
    if (m3) return { ok: true, normalized: parseInt(m3[1]) + '/' + parseInt(m3[2]) + '/' + parseInt(m3[3]) };
    // 纯数字（Excel日期序列号或1-31的日期）
    if (/^\d+(\.\d+)?$/.test(s)) {
      const n = parseFloat(s);
      if (n >= 39000 && n <= 60000) {
        const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
        return { ok: true, normalized: d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate() };
      }
      const month = field.startsWith('sep') ? 9 : (field.startsWith('oct') ? 10 : 8);
      if (n >= 1 && n <= 31) return { ok: true, normalized: year + '/' + month + '/' + n };
    }
    return { ok: false, msg: '日期格式不对（如 2026/8/7、8/7、8/9/26 或 9月7日）' };
  }
  return { ok: true, normalized: s };
}

// ===== 管理员界面 =====
const AdminUI = {
  async handleUpload(fileType, file) {
    if (!file) return;
    const statusEl = $('#status-' + fileType);
    statusEl.className = 'upload-status';
    statusEl.textContent = '正在解析...';
    debugLog('===== 开始上传: ' + fileType + ' | 文件: ' + file.name + ' | 大小: ' + (file.size / 1024).toFixed(1) + 'KB =====');
    // 显示调试面板
    const dp = $('#debug-panel');
    if (dp) dp.style.display = 'block';
    try {
      const result = await ExcelParser.parse(file, fileType);
      debugLog('[handleUpload] ' + fileType + ' 解析结果: ' + result.count + ' 条');

      // 上传防护：供应商表若某一品类占绝对多数，极可能是把某品类子表误当整表上传/合并，会污染其他行的品类字段
      if (fileType === 'supplier' && result.data.length > 15) {
        const catCount = {};
        result.data.forEach(r => {
          const c = normalizeText(rowCategoryOf(r) || r.category || '');
          if (c) catCount[c] = (catCount[c] || 0) + 1;
        });
        let topCat = '', topN = 0, total = 0;
        Object.entries(catCount).forEach(([c, n]) => { total += n; if (n > topN) { topN = n; topCat = c; } });
        if (total > 0 && topN / total > 0.85) {
          const ok = confirm('⚠️ 检测到这份供应商表约 ' + Math.round(topN / total * 100) + '% 都是「' + topCat + '」品类（共 ' + result.data.length + ' 条）。\n\n很可能误把某个品类子表当成整张供应商追踪表上传/合并，会把其他行的“品类”字段覆盖成「' + topCat + '」。\n\n如确认无误（整张表确实只有这一类）请点“确定”继续；否则点“取消”，并用“覆盖模式”重新上传完整供应商追踪表。');
          if (!ok) {
            statusEl.className = 'upload-status';
            statusEl.textContent = '已取消：疑似误传品类子表';
            showToast('已取消上传，请确认供应商表文件', 'error');
            return;
          }
        }
      }

      // 管理员上传的发货/需补订单始终以最新覆盖，不合并旧数据
      // （需补订单明确要求：上传即清除原数据，整份替换为本次上传内容）
      // 销量大表(sales) 走“增量合并”分支（见下方 fileType==='sales' 专门处理），不在此整表替换。
      const forceOverwrite = (fileType === 'delivery' || fileType === 'replenish');
      const overwrite = isOverwrite(fileType, forceOverwrite);

      let syncPromises = [];

      // 发货明细：以「第一版上传数据」为永久基线计算差异；第一版不存在时把本次设为第一版。
      if (fileType === 'delivery') {
        const first = Store.getDeliveryFirst();
        if (!first || Object.keys(first).length === 0) {
          Store.setDeliveryFirst(DeliveryMatcher.snapshot(result.data));
          // 同时把第一版原始数据作为隐藏类型同步云端，确保所有电脑拉取后基准一致
          syncPromises.push(Store.setData('delivery_first', result.data));
        }
        const diffMap = computeDeliveryDiffMap(result.data, Store.getDeliveryFirst());
        syncPromises.push(Store.setData('delivery_diff', diffMap));
      }

      if (fileType === 'sales') {
        // 销量大表：管理员可在上传前选择「增量更新」或「全部覆盖」。
        // 两种模式都只上传 SALES_SLIM_FIELDS 指定字段（压缩体积），区别在合并策略。
        const mode = document.querySelector('input[name="sales-upload-mode"]:checked')?.value || 'incremental';
        const slimNew = projectSalesSlim(result.data);
        if (mode === 'overwrite') {
          const ok = confirm('⚠️ 你选择了「全部覆盖」模式。\n\n这将清空云端已有的销量库存大表，并完全用本次上传的 ' + result.data.length + ' 条数据替换。\n其他电脑下次打开时会拉取这份新表，旧的增量记录不再保留。\n\n确定要继续吗？');
          if (!ok) {
            statusEl.className = 'upload-status';
            statusEl.textContent = '已取消：未覆盖云端销量表';
            showToast('已取消，未做任何修改', 'warn');
            return;
          }
          debugLog('[handleUpload] sales 全部覆盖：新 ' + slimNew.length + ' 条');
          syncPromises.push(Store.setData('sales', slimNew));
        } else {
          // 增量更新（默认）：按 salesKey 增量合并——同键行更新数据字段、新键行追加、旧数据里新表没有的行保留，
          // 再推送到云端（已去除 localOnly，自动分片同步）。projectSalesSlim 仅保留指定字段，压缩云端体积。
          const old = Store.getData('sales');
          const merged = mergeSalesIncremental(projectSalesSlim(old), slimNew);
          debugLog('[handleUpload] sales 增量合并：旧 ' + old.length + ' + 新 ' + result.data.length + ' => ' + merged.length);
          syncPromises.push(Store.setData('sales', merged));
        }
      } else if (fileType === 'ops_detail') {
        // 运营看板明细：管理员可选择「增量更新」或「全部覆盖」。
        // 两种模式都只上传 OPS_DETAIL_SLIM_FIELDS 指定字段，区别在合并策略。
        const mode = document.querySelector('input[name="ops-detail-upload-mode"]:checked')?.value || 'incremental';
        const slimNew = projectOpsDetailSlim(result.data);
        if (mode === 'overwrite') {
          const ok = confirm('⚠️ 你选择了「全部覆盖」模式。\n\n这将清空云端已有的运营看板明细，并完全用本次上传的 ' + result.data.length + ' 条数据替换。\n其他电脑下次打开时会拉取这份新表，旧的明细记录不再保留。\n\n确定要继续吗？');
          if (!ok) {
            statusEl.className = 'upload-status';
            statusEl.textContent = '已取消：未覆盖云端运营看板明细';
            showToast('已取消，未做任何修改', 'warn');
            return;
          }
          debugLog('[handleUpload] ops_detail 全部覆盖：新 ' + slimNew.length + ' 条');
          syncPromises.push(Store.setData('ops_detail', slimNew));
        } else {
          // 增量更新（默认）：按 opsDetailKey 增量合并，只更新 4 个库存/到货字段
          const old = Store.getData('ops_detail');
          const merged = mergeOpsDetailIncremental(projectOpsDetailSlim(old), slimNew);
          debugLog('[handleUpload] ops_detail 增量合并：旧 ' + old.length + ' + 新 ' + result.data.length + ' => ' + merged.length);
          syncPromises.push(Store.setData('ops_detail', merged));
        }
      } else if (fileType === 'est_sales') {
        // 预估销量表：管理员可选择「增量更新」或「全部覆盖」。
        // 两种模式都只上传 EST_SALES_SLIM_FIELDS 指定字段，区别在合并策略。
        const mode = document.querySelector('input[name="est-sales-upload-mode"]:checked')?.value || 'incremental';
        const slimNew = projectEstSalesSlim(result.data);
        if (mode === 'overwrite') {
          const ok = confirm('⚠️ 你选择了「全部覆盖」模式。\n\n这将清空云端已有的预估销量表，并完全用本次上传的 ' + result.data.length + ' 条数据替换。\n其他电脑下次打开时会拉取这份新表，旧的预估销量记录不再保留。\n\n确定要继续吗？');
          if (!ok) {
            statusEl.className = 'upload-status';
            statusEl.textContent = '已取消：未覆盖云端预估销量表';
            showToast('已取消，未做任何修改', 'warn');
            return;
          }
          debugLog('[handleUpload] est_sales 全部覆盖：新 ' + slimNew.length + ' 条');
          syncPromises.push(Store.setData('est_sales', slimNew));
        } else {
          // 增量更新（默认）：按 estSalesKey 增量合并，只更新预估销量字段
          const old = Store.getData('est_sales');
          const merged = mergeEstSalesIncremental(projectEstSalesSlim(old), slimNew);
          debugLog('[handleUpload] est_sales 增量合并：旧 ' + old.length + ' + 新 ' + result.data.length + ' => ' + merged.length);
          syncPromises.push(Store.setData('est_sales', merged));
        }
      } else if (fileType === 'forecast' || fileType === 'platform6') {
        // 预测工作台两表：管理员上传即整表覆盖（用户确认：重新上传初始值 = 覆盖运营在线修改的旧值）。
        // 预测主表按五键聚合 —— 同键多行时数值累加、文本取非空，避免重复 SKU 显示多行。
        // 6平台表是独立云端表，整表覆盖只影响它自己，不覆盖销量大表/预测主表。
        const label = { forecast: '预测主表', platform6: '6平台表' }[fileType];
        const ok = confirm('⚠️ 你正在上传「' + label + '」。\n\n本次上传将整表覆盖云端已有数据。' +
          (fileType === 'forecast' ? '\n运营此前在线修改的预测值也会被本次文件覆盖。' : '') +
          '\n\n确定继续吗？');
        if (!ok) {
          statusEl.className = 'upload-status';
          statusEl.textContent = '已取消：未覆盖云端' + label;
          showToast('已取消，未做任何修改', 'warn');
          return;
        }
        const agg = fileType === 'forecast' ? aggregateForecastRows(result.data) : result.data;
        debugLog('[handleUpload] ' + fileType + ' 整表覆盖：' + result.data.length + ' 行 → 聚合后 ' + agg.length + ' 行');
        // v342：重传预测主表=覆盖运营在线修改 → 一并清空云端各人的在线修改表（fcedit_*）
        if (fileType === 'forecast' && typeof Sync !== 'undefined' && Sync.enabled) {
          syncPromises.push(Sync.clearForecastEdits().catch(e => console.warn('[handleUpload] 清空在线修改失败', e)));
        }
        syncPromises.push(Store.setData(fileType, agg));
      } else if (overwrite && fileType !== 'supplier') {
        syncPromises.push(Store.setData(fileType, result.data));
      } else {
        const old = Store.getData(fileType);
        let merged;
        if (fileType === 'supplier') {
          // 给本次上传的每一行打上「批次标记」：_batchId（批次号）+ _uploadBy（上传人），
          // 供采购看板「只看我本次上传」过滤。合并时新表行的标记会覆盖旧表同名 SKU，
          // 旧表孤儿 SKU 保留原批次标记不变。
          const batchId = 'b_' + Date.now() + '_' + String(result.fileName || 'file').replace(/[^\w.\-]/g, '');
          const uploadBy = currentUserName || '';
          result.data = result.data.map(r => Object.assign({}, r, { _batchId: batchId, _uploadBy: uploadBy }));
          // 记录每个采购员「本次上传的 SKU key 集合」到 supplier_meta，按采购员姓名归集。
          // 采购看板优先用这个集合过滤，比单纯按 _batchId 更精确：可避免旧表孤儿行因 key 差异
          // 未被覆盖却仍带旧 buyer 而误显示的问题。
          try {
            const meta = Store.getData('supplier_meta') || {};
            const activeKeys = {};
            result.data.forEach(r => {
              const buyer = normalizeText(String(r.buyer || ''));
              if (!buyer) return;
              if (!activeKeys[buyer]) activeKeys[buyer] = new Set();
              activeKeys[buyer].add(OVERWRITE_KEYFN.supplier(r));
            });
            Object.entries(activeKeys).forEach(([buyer, set]) => {
              if (!meta[buyer]) meta[buyer] = {};
              meta[buyer].batchId = batchId;
              meta[buyer].uploadedAt = new Date().toISOString();
              meta[buyer].fileName = result.fileName || '';
              meta[buyer].count = set.size;
              meta[buyer].uploadBy = uploadBy;
              meta[buyer].activeKeys = [...set];
            });
            // 同时保留以 batchId 为键的全局批次信息，便于诊断
            meta[batchId] = { uploadedAt: new Date().toISOString(), fileName: result.fileName || '', count: result.data.length, uploadBy };
            syncPromises.push(Store.setData('supplier_meta', meta));
          } catch (e) { debugLog('[handleUpload] supplier_meta 记录失败: ' + (e && e.message)); }

          // 上传前先从云端找回采购员已填的交期/备注（按 SKU 关联），补回本地，
          // 避免换电脑/本地丢失时这些字段被新表覆盖掉。云端的采购字段来自各工作台手动编辑并同步回云端。
          let baseOld = old;
          try {
            const cloud = await pullSupplierCloudShort();
            if (cloud && cloud.length) {
              baseOld = mergeCloudPurchaseIntoLocal(old, cloud);
              debugLog('[handleUpload] supplier: 已从云端找回 ' + cloud.length + ' 条采购交期/备注并合并到本地');
            }
          } catch (e) { debugLog('[handleUpload] supplier 云端找回失败，降级用本地: ' + (e && e.message)); }
          // 供应商追踪表（以9月发货明细为底表，追踪表即权威数据源）：
          // ① 新旧表都有的 SKU：整行用新表覆盖，仅采购员手动填的 8/9/11月交期/可交数量/采购备注保留旧值；
          // ② 新表没有的孤儿 SKU：只保留身份字段 + 采购员手动字段，其余跟踪表字段清空。
          merged = mergeRecordsPreserve(baseOld, result.data, OVERWRITE_KEYFN.supplier, getProtectedFields('supplier'),
            { clearOrphan: true, keyFields: ['channel', 'channelSku', 'isFba', 'isCombo', 'country', 'buyer', 'supplier'] });
        } else {
          const protectedFields = getProtectedFields(fileType);
          merged = protectedFields && protectedFields.length
            ? mergeRecordsPreserve(old, result.data, OVERWRITE_KEYFN[fileType], protectedFields)
            : mergeRecords(old, result.data, OVERWRITE_KEYFN[fileType]);
        }
        debugLog('[handleUpload] ' + fileType + ' 合并更新：旧 ' + old.length + ' + 新 ' + result.data.length + ' => ' + merged.length + (fileType === 'supplier' ? '（供应商：并集合并，保留旧SKU）' : (getProtectedFields(fileType).length ? '（保留字段：' + getProtectedFields(fileType).join(',') + '）' : '')));
        syncPromises.push(Store.setData(fileType, merged));
      }
      if (fileType === 'sales' || fileType === 'delivery') {
        Store.setLastUploadDate(fileType);
      }
      // 所有上传类型都记录更新时间（用于列头标注如"供应商库存(8/7)"）
      Store._touchUpdate(fileType);

      const isLocal = !!(SYNC_TYPES.find(t => t.key === fileType) || {}).localOnly;
      if (result.count === 0) {
        statusEl.className = 'upload-status err';
        statusEl.textContent = '⚠️ 0条 - 查看下方日志';
        showToast('警告：' + fileType + ' 解析到0条数据，请查看解析日志', 'error');
      } else {
        statusEl.className = 'upload-status ok';
        statusEl.textContent = isLocal ? ('✓ ' + result.count + ' 条（已存本机）') : ('✓ ' + result.count + ' 条，正在同步云端...');
      }

      // 等待云端同步完成（发货/差异地图等已自动加入推送队列；当前无 localOnly 表，所有上传均推送）
      if (syncPromises.length) {
        try {
          await Promise.all(syncPromises);
          if (result.count > 0) statusEl.textContent = '✓ ' + result.count + ' 条（已同步云端）';
        } catch (syncErr) {
          const detail = (syncErr && (syncErr.message || syncErr.error_description || JSON.stringify(syncErr))) || '请检查同步配置';
          console.warn('[AdminUI] 云端同步失败', syncErr);
          statusEl.textContent = '✓ ' + result.count + ' 条（云端同步失败：' + String(detail).slice(0, 60) + '）';
        }
      }

      // 2026-08-17：人员名单改为完全手动维护，任何数据上传（销量/供应商/白名单/发货等）
      // 都不再自动提取或修改人员名单，避免上传新文件时把已配置好的人员清空/覆盖。
      // 如需从数据中提取人员，请管理员在「人员管理」中手动添加。
    Store.addHistory({ user: '管理员', role: 'admin', action: '上传文件', detail: fileType + ' (' + result.count + '条)' });
    if (fileType === 'delivery') fcUpdateDeliveryCardTitle(); // v381：上传后卡片标题跟着文件月份刷新
    this.updateDataStatus();
    this.renderUploadSummary();
    showToast('上传成功：' + result.count + ' 条');
  } catch (err) {
    debugLog('[handleUpload] ERROR: ' + err.message);
    debugLog('[handleUpload] stack: ' + (err.stack || '').slice(0, 300));
    statusEl.className = 'upload-status err';
    statusEl.textContent = '✗ ' + err.message;
    showToast('上传失败：' + err.message, 'error');
  }
},

  // 重置发货明细「增减基线」：把当前发货明细锁成新的  },

  // 切换销量大表上传模式说明
  onSalesModeChange(mode) {
    const desc = $('#sales-mode-desc');
    if (!desc) return;
    if (mode === 'overwrite') {
      desc.textContent = '清空云端已有销量库存大表，完全用本次上传的 ' + SALES_SLIM_FIELDS.length + ' 个字段替换（旧数据不再保留）。';
    } else {
      desc.textContent = '按 渠道+SKU+FBA+组合+PO+国家 合并；同键只更新销量/库存/目标等字段，旧表有而新表没有的行保留。';
    }
  },

  // 切换运营看板明细上传模式说明
  onOpsDetailModeChange(mode) {
    const desc = $('#ops-detail-mode-desc');
    if (!desc) return;
    if (mode === 'overwrite') {
      desc.textContent = '清空云端已有运营看板明细，完全用本次上传的数据替换（旧数据不再保留）。';
    } else {
      desc.textContent = '按 渠道+SKU+FBA+组合+PO+国家 与销量大表匹配；同键只更新这4个字段，旧数据保留。';
    }
  },

  // 切换预估销量上传模式说明
  onEstSalesModeChange(mode) {
    const desc = $('#est-sales-mode-desc');
    if (!desc) return;
    if (mode === 'overwrite') {
      desc.textContent = '清空云端已有预估销量表，完全用本次上传的数据替换（旧数据不再保留）。';
    } else {
      desc.textContent = '按 渠道+SKU+FBA+组合+国家 与销量大表匹配；同键只更新预估销量，旧数据保留。';
    }
  },

  // 重置发货明细「增减基线」：把当前发货明细锁成新的第一版永久基线，
  // 之后绿+/红- 都将对比这一版（不再对比更早的 8 月版）。同步云端，所有电脑一致。
  async resetDeliveryBaseline() {
    const cur = Store.getData('delivery');
    if (!cur || cur.length === 0) {
      showToast('当前没有发货明细数据，请先上传 9 月发货计划', 'error');
      return;
    }
    if (!confirm('确定将「当前发货明细」设为增减基线？\n\n设置后，绿+/红- 增减将对比这一版（不再对比更早的 8 月版），并同步到所有电脑。')) return;
    const snapshot = DeliveryMatcher.snapshot(cur);
    Store.setData('delivery_first', snapshot);                 // 自动同步云端
    const diffMap = computeDeliveryDiffMap(cur, snapshot);
    Store.setData('delivery_diff', diffMap);                   // 自动同步云端
    this.updateDataStatus();
    this.renderUploadSummary();
    try { refreshCurrentScreen(); } catch (e) { debugLog('[resetDeliveryBaseline] refresh err: ' + e.message); }
    showToast('已将当前发货明细设为增减基线 ✓（绿/红将对比这版 9 月数据）', 'success');
    debugLog('[resetDeliveryBaseline] done, rows=' + cur.length);
  },

  // 管理员清空全部需补订单（放在管理员后台，不在采购员面板）
  clearReplenish() {
    const all = Store.getData('replenish') || [];
    if (all.length === 0) { showToast('当前没有需补订单数据', 'error'); return; }
    if (!confirm('确定清空全部需补订单？此操作会删除所有需补订单数据，且会同步到云端，不可恢复。')) return;
    const count = all.length;
    Store.setData('replenish', []).then(() => {
      Store.addHistory({ user: '管理员', role: 'admin', action: '清空需补订单', detail: '清除 ' + count + ' 条' });
      this.updateDataStatus();
      this.renderUploadSummary();
      try { if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) { debugLog('[clearReplenish] refresh err: ' + e.message); }
      showToast('已清空需补订单，共清除 ' + count + ' 条', 'success');
    }).catch(err => {
      debugLog('[AdminUI.clearReplenish] 失败: ' + (err && err.message));
      showToast('清空失败，请重试', 'error');
    });
  },

  clearSupplier() {
    const all = Store.getData('supplier') || [];
    if (all.length === 0) { showToast('当前没有供应商追踪数据', 'error'); return; }
    if (!confirm('确定清空全部供应商追踪数据？此操作会删除所有供应商追踪数据，且会同步到云端，不可恢复。')) return;
    const count = all.length;
    Store.setData('supplier', []).then(() => {
      Store.addHistory({ user: '管理员', role: 'admin', action: '清空供应商追踪', detail: '清除 ' + count + ' 条' });
      this.updateDataStatus();
      this.renderUploadSummary();
      try { if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) { debugLog('[clearSupplier] refresh err: ' + e.message); }
      showToast('已清空供应商追踪，共清除 ' + count + ' 条', 'success');
    }).catch(err => {
      const detail = (err && (err.message || err.error_description || JSON.stringify(err))) || '未知错误';
      debugLog('[AdminUI.clearSupplier] 失败: ' + detail);
      showToast('清空失败：' + detail, 'error');
    });
  },

  // v305：管理后台「🗑️ 清空」按钮（预测主表 / 6平台表）——清空本地与云端，需重新上传
  clearUploadData(type) {
    const labels = { forecast: '预测主表', platform6: '6平台表' };
    const label = labels[type] || type;
    const all = Store.getData(type) || [];
    if (all.length === 0) { showToast('当前没有' + label + '数据', 'error'); return; }
    if (!confirm(`⚠️ 确定清空云端「${label}」？\n\n将删除全部 ${all.length} 条数据并同步到云端，不可恢复；清空后需重新上传文件。`)) return;
    const count = all.length;
    if (type === 'forecast' && typeof Sync !== 'undefined' && Sync.enabled) { try { Sync.clearForecastEdits(); } catch (e) {} }
    Store.setData(type, []).then(() => {
      // 清空后不再显示旧上传时间（与“未上传”一致）
      try {
        const u = Store.getUpdateTimes();
        delete u[type];
        Store._set('update_times', u);
        if (typeof Sync !== 'undefined' && Sync.enabled) Sync.push('update_times', u);
      } catch (e) { debugLog('[clearUploadData] 重置上传时间失败: ' + (e && e.message)); }
      const el = $('#status-' + type);
      if (el) { el.textContent = ''; el.className = 'upload-status'; }
      Store.addHistory({ user: '管理员', role: 'admin', action: '清空' + label, detail: '清除 ' + count + ' 条' });
      this.updateDataStatus();
      this.renderUploadSummary();
      try { if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) { debugLog('[clearUploadData] refresh err: ' + e.message); }
      showToast('已清空' + label + '，共清除 ' + count + ' 条', 'success');
    }).catch(err => {
      const detail = (err && (err.message || err.error_description || JSON.stringify(err))) || '未知错误';
      debugLog('[AdminUI.clearUploadData] 失败: ' + detail);
      showToast('清空失败：' + detail, 'error');
    });
  },

  // v364：管理员「沃尔玛目标」窗口——只放陈雨微的 1月发货目标，四键精确覆盖预测表对应行
  openWalmartModal() {
    const rows = Store.getData('walmart') || [];
    const ut = (Store.getUpdateTimes() || {}).walmart;
    const updTxt = ut ? new Date(ut).toLocaleString('zh-CN') : '未上传';
    const body = `
      <div style="font-size:13px;line-height:1.7">
        <p style="margin:0 0 10px">上传含 <strong>渠道 / 渠道SKU / 是否FBA / 是否组合 / 1月发货目标（T）</strong> 的 Excel。按这四键<strong>精确匹配</strong>（不做模糊包含），只覆盖<strong>陈雨微</strong>名下预测行的 1月目标；其他运营、其他渠道不受影响。</p>
        <p style="margin:0 0 12px;color:var(--text-muted)">当前云端：<strong>${rows.length}</strong> 条　|　上传时间：${escapeHtml(updTxt)}</p>
        <label class="file-label"><input type="file" accept=".xlsx,.xls,.xlsm" onchange="AdminUI.handleWalmartUpload(this.files[0])"><span class="btn-primary btn-sm">选择并上传 Excel</span></label>
        <div id="wm-upload-status" style="margin-top:10px;font-size:12px"></div>
        <div style="margin-top:18px;padding-top:12px;border-top:1px solid var(--border)">
          <button type="button" class="btn-sm" style="background:#dc3545;color:#fff;border-color:#dc3545" onclick="AdminUI.clearWalmart()">🛑 清空沃尔玛目标</button>
          <button type="button" class="btn-sm" style="margin-left:8px" onclick="Modal.close()">关闭</button>
        </div>
      </div>`;
    Modal.show('🛒 沃尔玛目标（管理员上传 · 陈雨微 1月）', body);
  },
  async handleWalmartUpload(file) {
    if (!file) return;
    const st = $('#wm-upload-status');
    if (st) { st.textContent = '正在解析...'; st.style.color = 'var(--text-muted)'; }
    try {
      const result = await ExcelParser.parse(file, 'walmart');
      const rows = result.data || [];
      if (!rows.length) throw new Error('未识别到「渠道/渠道SKU/是否FBA/是否组合/1月发货目标」列，或全部为空');
      const ok = confirm('⚠️ 本次上传将整表覆盖云端「沃尔玛目标」，共 ' + rows.length + ' 条。\n\n覆盖后预测工作台中陈雨微名下的 1月发货目标会按新值显示（四键精确匹配）。确定继续吗？');
      if (!ok) { if (st) st.textContent = '已取消'; return; }
      await Store.setData('walmart', rows);
      Store.addHistory({ user: '管理员', role: 'admin', action: '上传沃尔玛目标', detail: rows.length + ' 条（' + file.name + '）' });
      this.updateDataStatus();
      try { if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) {}
      showToast('✓ 沃尔玛目标已上传并同步云端（' + rows.length + ' 条）', 'success');
      this.openWalmartModal();
    } catch (err) {
      const msg = (err && (err.message || JSON.stringify(err))) || '未知错误';
      debugLog('[handleWalmartUpload] ' + msg);
      if (st) { st.textContent = '上传失败：' + msg; st.style.color = 'var(--danger)'; }
      showToast('上传失败：' + msg, 'error');
    }
  },
  clearWalmart() {
    const rows = Store.getData('walmart') || [];
    if (!rows.length) { showToast('当前没有沃尔玛目标数据', 'error'); return; }
    if (!confirm('⚠️ 确定清空云端「沃尔玛目标」全部 ' + rows.length + ' 条？\n\n清空后陈雨微名下的 1月发货目标将恢复为 6平台表的值。')) return;
    Store.setData('walmart', []).then(() => {
      Store.addHistory({ user: '管理员', role: 'admin', action: '清空沃尔玛目标', detail: '清除 ' + rows.length + ' 条' });
      this.updateDataStatus();
      try { if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) {}
      showToast('已清空沃尔玛目标', 'success');
      this.openWalmartModal();
    }).catch(err => {
      const detail = (err && (err.message || JSON.stringify(err))) || '未知错误';
      debugLog('[clearWalmart] ' + detail);
      showToast('清空失败：' + detail, 'error');
    });
  },

  // v310：管理员「年底备货量」窗口——上传 Excel 独立云端表，预测看板「公式建议」的扣减项
  openYearEndQtyModal() {
    const rows = Store.getData('year_end_qty') || [];
    const ut = (Store.getUpdateTimes() || {}).year_end_qty;
    const updTxt = ut ? new Date(ut).toLocaleString('zh-CN') : '未上传';
    const body = `
      <div style="font-size:13px;line-height:1.7">
        <p style="margin:0 0 10px">上传含 <strong>渠道SKU（或 SKU）</strong> 与 <strong>年底备货量</strong> 的 Excel；若同时含 渠道 / 是否FBA / 是否组合 / 是否PO产品 / 国家，则按六键精确匹配，否则按 SKU 兜底匹配。重复行自动求和。</p>
        <p style="margin:0 0 12px;color:var(--text-muted)">当前云端：<strong>${rows.length}</strong> 条　|　上传时间：${escapeHtml(updTxt)}</p>
        <label class="file-label"><input type="file" accept=".xlsx,.xls,.xlsm" onchange="AdminUI.handleYearEndQtyUpload(this.files[0])"><span class="btn-primary btn-sm">选择并上传 Excel</span></label>
        <div id="ye-upload-status" style="margin-top:10px;font-size:12px"></div>
        <div style="margin-top:18px;padding-top:12px;border-top:1px solid var(--border)">
          <button type="button" class="btn-sm" style="background:#dc3545;color:#fff;border-color:#dc3545" onclick="AdminUI.clearYearEndQty()">🗑️ 清空年底备货量</button>
          <button type="button" class="btn-sm" style="margin-left:8px" onclick="Modal.close()">关闭</button>
        </div>
      </div>`;
    Modal.show('🎯 年底备货量（管理员上传）', body);
  },
  async handleYearEndQtyUpload(file) {
    if (!file) return;
    const st = $('#ye-upload-status');
    if (st) { st.textContent = '正在解析...'; st.style.color = 'var(--text-muted)'; }
    try {
      const result = await ExcelParser.parse(file, 'year_end_qty');
      const rows = result.data || [];
      if (!rows.length) throw new Error('未识别到「渠道SKU/SKU」和「年底备货量」列，或全部为空');
      const ok = confirm('⚠️ 本次上传将整表覆盖云端「年底备货量」，共 ' + rows.length + ' 条。\n\n覆盖后预测看板「公式建议」会立即按新数量重算。确定继续吗？');
      if (!ok) { if (st) st.textContent = '已取消'; return; }
      await Store.setData('year_end_qty', rows);
      Store.addHistory({ user: '管理员', role: 'admin', action: '上传年底备货量', detail: rows.length + ' 条（' + file.name + '）' });
      this.updateDataStatus();
      try { if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) {}
      showToast('✓ 年底备货量已上传并同步云端（' + rows.length + ' 条）', 'success');
      this.openYearEndQtyModal();
    } catch (err) {
      const msg = (err && (err.message || JSON.stringify(err))) || '未知错误';
      debugLog('[handleYearEndQtyUpload] ' + msg);
      if (st) { st.textContent = '上传失败：' + msg; st.style.color = 'var(--danger)'; }
      showToast('上传失败：' + msg, 'error');
    }
  },
  clearYearEndQty() {
    const rows = Store.getData('year_end_qty') || [];
    if (!rows.length) { showToast('当前没有年底备货量数据', 'error'); return; }
    if (!confirm('⚠️ 确定清空云端「年底备货量」全部 ' + rows.length + ' 条？\n\n清空后「公式建议」将按备货量 0 重算。')) return;
    Store.setData('year_end_qty', []).then(() => {
      Store.addHistory({ user: '管理员', role: 'admin', action: '清空年底备货量', detail: '清除 ' + rows.length + ' 条' });
      this.updateDataStatus();
      try { if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) {}
      showToast('已清空年底备货量', 'success');
      this.openYearEndQtyModal();
    }).catch(err => {
      showToast('清空失败：' + ((err && err.message) || '未知错误'), 'error');
    });
  },

  // 重建批次索引：根据当前云端 supplier 数据，为每个采购员重算「本次上传 SKU 集合」(activeKeys)。
  // 解决“重新上传后采购看板仍显示旧 SKU”的问题——当 supplier_meta 里 activeKeys 缺失/损坏时一键修复，
  // 无需再次上传文件。逻辑：对每个 buyer，取 _batchId 最新批次的行集合；若全部无 _batchId，则退化为该 buyer 全量。
  async rebuildSupplierBatches() {
    const all = Store.getData('supplier') || [];
    if (all.length === 0) { showToast('当前没有供应商追踪数据', 'error'); return; }
    const meta = Store.getData('supplier_meta') || {};
    const byBuyer = {};
    all.forEach(r => {
      const b = normalizeText(String(r.buyer || ''));
      if (!b) return;
      if (!byBuyer[b]) byBuyer[b] = [];
      byBuyer[b].push(r);
    });
    const lines = [];
    let totalRebuilt = 0;
    Object.keys(byBuyer).forEach(b => {
      const rows = byBuyer[b];
      // 优先按 _batchId 最新批次
      const batchIds = [...new Set(rows.map(r => r._batchId).filter(Boolean))].sort().reverse();
      const lastBatch = batchIds[0] || '';
      let activeKeys;
      if (lastBatch) {
        activeKeys = rows.filter(r => r._batchId === lastBatch).map(r => OVERWRITE_KEYFN.supplier(r));
      } else {
        // 没有任何 _batchId，无法判断“本次上传”，退化为全量（保留历史）
        activeKeys = rows.map(r => OVERWRITE_KEYFN.supplier(r));
      }
      if (!meta[b]) meta[b] = {};
      meta[b].activeKeys = [...new Set(activeKeys)];
      meta[b].rebuiltAt = new Date().toISOString();
      totalRebuilt++;
      lines.push(`• ${b}：${meta[b].activeKeys.length} 个 SKU${lastBatch ? '（按最新批次）' : '（⚠️无批次，按全量）'}`);
    });
    try {
      await Store.setData('supplier_meta', meta);
      Store.addHistory({ user: '管理员', role: 'admin', action: '重建批次索引', detail: '覆盖 ' + totalRebuilt + ' 个采购员' });
      this.updateDataStatus();
      try { if (typeof refreshCurrentScreen === 'function') refreshCurrentScreen(); } catch (e) {}
      const msg = `已重建 ${totalRebuilt} 个采购员的批次索引：\n` + lines.join('\n');
      debugLog('[rebuildSupplierBatches] ' + msg);
      showToast('批次索引已重建（' + totalRebuilt + ' 人），请让采购员刷新采购看板', 'success');
      alert(msg);
    } catch (err) {
      const detail = (err && (err.message || JSON.stringify(err))) || '未知错误';
      debugLog('[rebuildSupplierBatches] 失败: ' + detail);
      showToast('重建失败：' + detail, 'error');
    }
  },


  renderUploadSummary() {
    const types = [
      { key: 'sales', label: '销量库存大表' }, { key: 'ops_detail', label: '运营看板明细' }, { key: 'est_sales', label: '预估销量' }, { key: 'ns_stock', label: 'NS库存差异' },
      { key: 'forecast', label: '预测主表' }, { key: 'platform6', label: '6平台表' }, { key: 'year_end_qty', label: '年底备货量' }, { key: 'walmart', label: '沃尔玛目标' }, { key: 'delivery', label: '发货交付明细' },
      // v340：只保留有上传卡片的表（去掉页面已无上传入口的 供应商库存 cancel / 需补订单 replenish）
      { key: 'supplier', label: '供应商追踪' },
      { key: 'goods', label: '货品表' },
      { key: 'whitelist', label: '白名单' },
    ];
    const html = types.map(t => {
      const c = Store.getData(t.key).length;
      return `<span style="color:${c > 0 ? 'var(--success)' : 'var(--danger)'}">${c > 0 ? '✓' : '✗'} ${t.label}: ${c}条</span>`;
    }).join('　|　');
    $('#upload-summary').innerHTML = '<strong>数据概览：</strong> ' + html;
  },

  updateDataStatus() {
    const total = ['sales', 'ops_detail', 'est_sales', 'ns_stock', 'forecast', 'platform6', 'year_end_qty', 'walmart', 'delivery', 'supplier', 'cancel', 'replenish', 'goods', 'whitelist'].reduce((s, t) => s + Store.getData(t).length, 0);
    const lastUpd = Store.getLastUpdateText();
    const el = $('#admin-data-status');
    if (el) el.innerHTML = `共 <strong>${total}</strong> 条　|　<span style="color:var(--text-muted)">最后更新: ${lastUpd}</span>`;
    this.renderUploadSummary();
    this.renderUpdateTimes();
  },

  renderUpdateTimes() {
    const u = Store.getUpdateTimes();
    const types = [
      { key: 'sales', label: '销量大表' }, { key: 'ops_detail', label: '运营看板明细' }, { key: 'est_sales', label: '预估销量' }, { key: 'ns_stock', label: 'NS库存差异' },
      { key: 'forecast', label: '预测主表' }, { key: 'platform6', label: '6平台表' }, { key: 'year_end_qty', label: '年底备货量' }, { key: 'walmart', label: '沃尔玛目标' }, { key: 'delivery', label: '发货交付' },
      // v340：只保留有上传卡片的表（去掉 供应商库存 / 需补订单）
      { key: 'supplier', label: '供应商追踪' },
      { key: 'goods', label: '货品表' },
      { key: 'whitelist', label: '白名单' },
    ];
    const el = $('#update-times-list');
    if (!el) return;
    el.innerHTML = types.map(t => {
      const t0 = u[t.key];
      const txt = t0 ? new Date(t0).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '未上传';
      return `<span style="display:inline-block;margin:2px 8px 2px 0;font-size:12px;color:${t0 ? 'var(--text)' : 'var(--text-muted)'}">${t.label}: <strong>${txt}</strong></span>`;
    }).join('');
  },

  renderPersonnel() {
    const p = Store.getPersonnel();
    // 拼音排序比较器：中文姓名按完整拼音 A-Z 排列（对同姓自动聚拢），对非中文按 locale 默认顺序
    const byPinyin = (a, b) => String(a || '').localeCompare(String(b || ''), 'zh-CN');
    const bindList = (arr, containerId, action, role, tagClass) => {
      const el = $('#' + containerId);
      if (!el) return;
      if (!arr || arr.length === 0) { el.innerHTML = '<span style="color:var(--text-muted);font-size:12px">暂无</span>'; return; }
      const sorted = [...arr].sort(byPinyin);
      el.innerHTML = sorted.map(name => `<span class="personnel-tag ${tagClass || ''}" title="点击删除" data-action="${action}" data-role="${role}" data-name="${escapeHtml(name)}">${escapeHtml(name)} ✕</span>`).join('');
      if (el._delegated) return;
      el._delegated = true;
      el.addEventListener('click', (e) => {
        const tag = e.target.closest('.personnel-tag');
        if (!tag) return;
        const a = tag.dataset.action;
        const r = tag.dataset.role;
        const name = tag.dataset.name;
        if (a === 'removePersonnel') this.removePersonnelByName(r, name);
        else if (a === 'removeAdmin') this.removeAdminByName(r, name);
      });
    };
    bindList(p.purchase, 'personnel-purchase', 'removePersonnel', 'purchase');
    bindList(p.plan, 'personnel-plan', 'removePersonnel', 'plan');
    bindList(p.operation, 'personnel-operation', 'removePersonnel', 'operation');
    bindList(p.forecast, 'personnel-forecast', 'removePersonnel', 'forecast');
    const admins = p.admins || {};
    bindList(admins.purchase, 'personnel-admin-purchase', 'removeAdmin', 'purchase', 'admin-tag');
    bindList(admins.plan, 'personnel-admin-plan', 'removeAdmin', 'plan', 'admin-tag');
    bindList(admins.operation, 'personnel-admin-operation', 'removeAdmin', 'operation', 'admin-tag');
    this.renderCategoryManagers();
    this.renderOperationLeaders();
  },

  removePersonnel(role, idx) {
    const p = Store.getPersonnel();
    const name = p[role][idx];
    p[role].splice(idx, 1);
    // v318：从预测名单删除时同步撤销全员只读权限
    if (role === 'forecast' && Array.isArray(p.forecastReadOnly)) {
      p.forecastReadOnly = p.forecastReadOnly.filter(n => normalizeText(n) !== normalizeText(name));
    }
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '删除人员', detail: role + ': ' + name });
    this.renderPersonnel();
  },

  // 按姓名删除（渲染顺序已按拼音排，索引不可靠）
  removePersonnelByName(role, name) {
    if (!name) return;
    const p = Store.getPersonnel();
    const idx = p[role].indexOf(name);
    if (idx < 0) return;
    p[role].splice(idx, 1);
    // v318：从预测名单删除时同步撤销全员只读权限
    if (role === 'forecast' && Array.isArray(p.forecastReadOnly)) {
      p.forecastReadOnly = p.forecastReadOnly.filter(n => normalizeText(n) !== normalizeText(name));
    }
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '删除人员', detail: role + ': ' + name });
    this.renderPersonnel();
  },

  batchAddPersonnel(role) {
    const names = $('#add-' + role + '-names').value.split('\n').map(n => n.trim()).filter(n => n);
    if (names.length === 0) { showToast('请输入姓名', 'error'); return; }
    const p = Store.getPersonnel();
    const set = new Set(p[role]);
    names.forEach(n => set.add(n));
    p[role] = [...set];
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '批量添加人员', detail: role + ': ' + names.join(', ') });
    $('#add-' + role + '-names').value = '';
    this.renderPersonnel();
    showToast('已添加 ' + names.length + ' 人（自动去重）');
  },

  batchDeletePersonnel(role) {
    const names = $('#add-' + role + '-names').value.split('\n').map(n => n.trim()).filter(n => n);
    if (names.length === 0) { showToast('请输入要删除的姓名', 'error'); return; }
    const p = Store.getPersonnel();
    const delSet = new Set(names);
    p[role] = p[role].filter(n => !delSet.has(n));
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '批量删除人员', detail: role + ': ' + names.join(', ') });
    $('#add-' + role + '-names').value = '';
    this.renderPersonnel();
    showToast('已删除');
  },

  addAdmin(role) {
    const input = $('#add-admin-' + role + '-name');
    const name = (input.value || '').trim();
    if (!name) { showToast('请输入管理员姓名', 'error'); return; }
    const p = Store.getPersonnel();
    if (!p.admins) p.admins = {};
    if (!Array.isArray(p.admins[role])) p.admins[role] = [];
    const set = new Set(p.admins[role]);
    set.add(name);
    p.admins[role] = [...set];
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '添加分页面管理员', detail: role + ': ' + name });
    input.value = '';
    this.renderPersonnel();
    showToast('已添加 ' + role + ' 管理员：' + name);
  },

  removeAdmin(role, idx) {
    const p = Store.getPersonnel();
    if (!p.admins || !Array.isArray(p.admins[role])) return;
    const name = p.admins[role][idx];
    p.admins[role].splice(idx, 1);
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '删除分页面管理员', detail: role + ': ' + name });
    this.renderPersonnel();
  },

  // 按姓名删除分页面管理员（渲染顺序已按拼音排，索引不可靠）
  removeAdminByName(role, name) {
    if (!name) return;
    const p = Store.getPersonnel();
    if (!p.admins || !Array.isArray(p.admins[role])) return;
    const idx = p.admins[role].indexOf(name);
    if (idx < 0) return;
    p.admins[role].splice(idx, 1);
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '删除分页面管理员', detail: role + ': ' + name });
    this.renderPersonnel();
  },

  // ===== 品类负责人管理 =====
  renderCategoryManagers() {
    const p = Store.getPersonnel();
    const list = p.categoryManagers || [];
    const el = $('#personnel-catmgr');
    if (el) {
      if (list.length === 0) { el.innerHTML = '<span style="color:var(--text-muted);font-size:12px">暂无</span>'; }
      else {
        el.innerHTML = list.map(m => {
          const cats = (m.categories || []).join('、');
          return `<span class="personnel-tag admin-tag" title="负责品类：${escapeHtml(cats)}" data-action="removeCategoryManager" data-name="${escapeHtml(m.name)}">
            ${escapeHtml(m.name)}（${escapeHtml(cats)}）<span style="cursor:pointer;margin-left:4px">✕</span>
          </span>`;
        }).join(' ');
      }
      if (!el._delegated) {
        el._delegated = true;
        el.addEventListener('click', (e) => {
          const tag = e.target.closest('.personnel-tag[data-action="removeCategoryManager"]');
          if (!tag) return;
          this.removeCategoryManager(tag.dataset.name);
        });
      }
    }
    // 预填可选品类（来自供应商追踪表已有的品类，帮助管理员准确填写）
    const dl = $('#catmgr-cat-options');
    if (dl) {
      const cats = [...new Set(Store.getData('supplier').map(r => (r.category || '').trim()).filter(Boolean))].sort();
      dl.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">`).join('');
    }
  },

  addCategoryManager() {
    const name = ($('#add-catmgr-name')?.value || '').trim();
    const catsRaw = ($('#add-catmgr-cats')?.value || '').trim();
    if (!name) { showToast('请输入品类负责人姓名', 'error'); return; }
    const categories = catsRaw.split(/[\n,，、;；]+/).map(s => s.trim()).filter(Boolean);
    if (categories.length === 0) { showToast('请输入负责的品类（多个用逗号/换行分隔）', 'error'); return; }
    const p = Store.getPersonnel();
    if (!Array.isArray(p.categoryManagers)) p.categoryManagers = [];
    const existing = p.categoryManagers.find(m => normalizeText(m.name) === normalizeText(name));
    if (existing) existing.categories = categories;
    else p.categoryManagers.push({ name, categories });
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '添加品类负责人', detail: name + ': ' + categories.join('、') });
    $('#add-catmgr-name').value = '';
    $('#add-catmgr-cats').value = '';
    this.renderCategoryManagers();
    showToast('已添加品类负责人：' + name);
  },

  removeCategoryManager(name) {
    const p = Store.getPersonnel();
    p.categoryManagers = (p.categoryManagers || []).filter(m => normalizeText(m.name) !== normalizeText(name));
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '删除品类负责人', detail: name });
    this.renderCategoryManagers();
  },

  // ===== v356：运营组长 → 组员（仅预测工作台生效）=====
  renderOperationLeaders() {
    const p = Store.getPersonnel();
    const list = p.operationLeaders || [];
    const el = $('#personnel-oplead');
    if (!el) return;
    if (!list.length) { el.innerHTML = '<span style="color:var(--text-muted);font-size:12px">暂无</span>'; return; }
    el.innerHTML = list.map(m => {
      const members = (m.members || []).join('、');
      return `<span class="personnel-tag admin-tag" title="组员：${escapeHtml(members)}（点击删除）" data-action="removeOperationLeader" data-name="${escapeHtml(m.name)}">
        ${escapeHtml(m.name)} → ${escapeHtml(members)}<span style="cursor:pointer;margin-left:4px">✕</span>
      </span>`;
    }).join(' ');
    if (!el._delegated) {
      el._delegated = true;
      el.addEventListener('click', (e) => {
        const tag = e.target.closest('.personnel-tag[data-action="removeOperationLeader"]');
        if (!tag) return;
        this.removeOperationLeader(tag.dataset.name);
      });
    }
  },

  addOperationLeader() {
    const name = ($('#add-oplead-name')?.value || '').trim();
    const raw = ($('#add-oplead-members')?.value || '').trim();
    if (!name) { showToast('请输入运营组长姓名', 'error'); return; }
    const members = [...new Set(raw.split(/[\n,，、;；]+/).map(s => s.trim()).filter(Boolean))];
    if (!members.length) { showToast('请输入组员姓名（多个用逗号或换行分隔）', 'error'); return; }
    const p = Store.getPersonnel();
    if (!Array.isArray(p.operationLeaders)) p.operationLeaders = [];
    const existing = p.operationLeaders.find(m => normalizeText(m.name) === normalizeText(name));
    if (existing) existing.members = members;
    else p.operationLeaders.push({ name, members });
    // 组长需要能登录预测工作台：自动加入预测名单（已存在则不重复）
    if (!Array.isArray(p.forecast)) p.forecast = [];
    if (!p.forecast.some(n => normalizeText(n) === normalizeText(name))) p.forecast.push(name);
    // 组长不能在全员只读名单里，否则无法编辑组员 SKU
    if (Array.isArray(p.forecastReadOnly)) {
      p.forecastReadOnly = p.forecastReadOnly.filter(n => normalizeText(n) !== normalizeText(name));
    }
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '设置运营组长', detail: name + ' → ' + members.join('、') });
    $('#add-oplead-name').value = '';
    $('#add-oplead-members').value = '';
    this.renderPersonnel();
    showToast('已设置组长：' + name + '（' + members.length + ' 名组员，已同步预测登录名单）');
  },

  removeOperationLeader(name) {
    const p = Store.getPersonnel();
    p.operationLeaders = (p.operationLeaders || []).filter(m => normalizeText(m.name) !== normalizeText(name));
    Store.setPersonnel(p);
    Store.addHistory({ user: '管理员', role: 'admin', action: '取消运营组长', detail: name });
    this.renderOperationLeaders();
  },

  clearAllData() {
    if (!confirm('⚠️ 确定要清除所有数据吗？此操作不可恢复！\n\n将清除：所有上传的Excel数据、人员名单、历史记录')) return;
    Store.clearAll();
    this.renderPersonnel();
    this.renderHistory();
    this.updateDataStatus();
    this.renderUploadSummary();
    ['sales', 'ops_detail', 'est_sales', 'ns_stock', 'forecast', 'platform6', 'year_end_qty', 'walmart', 'delivery', 'supplier', 'cancel', 'replenish', 'whitelist'].forEach(t => {
      const el = $('#status-' + t);
      if (el) { el.textContent = ''; el.className = 'upload-status'; }
    });
    Store.addHistory({ user: '管理员', role: 'admin', action: '清除所有数据', detail: '全量清除' });
    if (Sync.enabled) Sync.pushAll();
    showToast('所有数据已清除');
  },

  renderHistory() {
    const h = Store.getHistory();
    const search = ($('#history-search')?.value || '').toLowerCase();
    const filtered = search ? h.filter(e => JSON.stringify(e).toLowerCase().includes(search)) : h;
    const list = $('#history-list');
    if (filtered.length === 0) { list.innerHTML = '<p style="color:var(--text-muted)">暂无历史记录</p>'; return; }
    list.innerHTML = filtered.slice(0, 200).map(e => {
      const time = new Date(e.time).toLocaleString('zh-CN');
      return `<div class="history-item"><span class="h-time">${time}</span><span class="h-user">${escapeHtml(e.user)}</span><span class="h-action">${escapeHtml(e.action)}</span><span class="h-detail">${escapeHtml(e.detail || '')}</span></div>`;
    }).join('');
  },

  exportData() {
    try {
      Store.exportAll();
      Store.addHistory({ user: '管理员', role: 'admin', action: '导出数据', detail: '全量导出' });
      showToast('数据已导出');
    } catch (e) {
      console.error('[exportData] 导出失败:', e);
      showToast('导出失败: ' + (e.message || '未知错误'));
    }
  },

  async importData(file) {
    if (!file) return;
    try {
      const text = await file.text();
      Store.importAll(JSON.parse(text));
      Store.addHistory({ user: '管理员', role: 'admin', action: '导入数据', detail: '全量导入' });
      this.renderPersonnel(); this.renderHistory(); this.updateDataStatus();
      showToast('数据导入成功');
    } catch (err) { showToast('导入失败：' + err.message, 'error'); }
  },

  async saveSyncConfig() {
    const url = $('#supabase-url').value.trim();
    const key = $('#supabase-key').value.trim();
    if (url && key) {
      localStorage.setItem('skuv2_supabase', JSON.stringify({ url, key }));
      // 保存勾选的同步表格
      const sel = [];
      $$('#sync-type-list input[type=checkbox]').forEach(cb => { if (cb.checked) sel.push(cb.dataset.syncType); });
      SyncSel.save(sel);
      $('#sync-status').innerHTML = '<span style="color:var(--info)">✓ 已保存，正在连接云端...</span>';
      Sync.init();
      if (Sync.enabled) {
        const ok = await Sync.pushAll();
        if (!ok) {
          // pushAll 内部已显示具体错误
        }
      } else {
        $('#sync-status').innerHTML = '<span style="color:var(--danger)">✗ Supabase SDK 未加载或配置无效，请刷新页面</span>';
      }
    } else {
      $('#sync-status').innerHTML = '<span style="color:var(--danger)">请填写 URL 和 Key</span>';
    }
  },

  // Anon Key 眼睛切换：显示/隐藏明文
  toggleKeyVisibility() {
    const inp = $('#supabase-key');
    if (!inp) return;
    inp.type = (inp.type === 'password') ? 'text' : 'password';
  },

  // 渲染「选择要同步的表格」勾选列表（按已保存选择打勾）
  renderSyncTypeList() {
    const box = $('#sync-type-list');
    if (!box) return;
    const sel = SyncSel.load();
    box.innerHTML = SYNC_TYPES.filter(t => !t.hidden).map(t => {
      if (t.localOnly) {
        return '<label style="opacity:.7;cursor:not-allowed"><input type="checkbox" disabled' +
          (t.key === 'sales' ? ' checked' : '') + '> ' + t.label +
          ' <span style="font-size:11px;color:var(--text-muted)">（本机大表，不上云）</span></label>';
      }
      return '<label><input type="checkbox" data-sync-type="' + t.key + '"' + (sel.includes(t.key) ? ' checked' : '') + '> ' + t.label + '</label>';
    }).join('');
  },

  // 全选 / 全不选（不含本地大表）
  selectAllTypes(on) {
    $$('#sync-type-list input[type=checkbox]:not([disabled])').forEach(cb => { cb.checked = on; });
  },

  // 管理员：一键导出所有采购员的供应商追踪表（按采购员分 sheet）
  async exportAllSupplier() {
    await ensureXLSX();
    // 跟踪表视图全量导出（管理员视角，不受采购员过滤影响）
    const all = PurchaseUI.getDeliveryBasedData.call({ isAdmin: true });
    if (!all.length) { showToast('暂无供应商追踪数据', 'error'); return; }
    const cols = PURCHASE_TRACKING_EXPORT_COLS;
    const headers = cols.map(c => c.l);
    const aoa = [headers];
    all.forEach(r => {
      aoa.push(cols.map(c => {
        let v = r[c.f];
        if (c.f === 'displayName') v = v || r['ns名称'] || r['NS名称'] || '';
        if (v === undefined || v === null) return '';
        if (typeof v === 'string' && v.includes('<')) {
          const tmp = document.createElement('div');
          tmp.innerHTML = v;
          v = tmp.textContent || tmp.innerText || '';
        }
        return v;
      }));
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map(() => ({ wch: 16 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '采购跟踪表');
    xlsxWriteFile(wb, '全部采购供应商追踪_' + new Date().toISOString().slice(0, 10) + '.xlsx');
    Store.addHistory({ user: '管理员', role: 'admin', action: '导出所有采购供应商追踪表', detail: all.length + ' 条' });
    showToast('已导出 ' + all.length + ' 条（跟踪表）');
  }
};

// ===== 交付明细匹配器（为采购供应商追踪表提供 9月目标/交付数量/剩余交付） =====
const DeliveryMatcher = {
  joinKey(row) {
    return [row.channel, row.channelSku, row.isFba, row.isCombo, row.country]
      .map(v => normalizeText(String(v || ''))).join('|');
  },
  skuKey(row) { return normalizeText(String(row.channelSku || '')); },
  buildMap(data) {
    const joinMap = {};
    const skuMap = {};
    data.forEach(d => {
      const jk = this.joinKey(d);
      const sk = this.skuKey(d);
      if (!joinMap[jk]) joinMap[jk] = [];
      joinMap[jk].push(d);
      if (sk && !skuMap[sk]) skuMap[sk] = d;
    });
    return { joinMap, skuMap };
  },
  match(supplierRow, deliveryData) {
    if (!deliveryData || deliveryData.length === 0) return null;
    const { joinMap, skuMap } = this.buildMap(deliveryData);
    const jk = this.joinKey(supplierRow);
    const sk = this.skuKey(supplierRow);
    const rows = joinMap[jk] && joinMap[jk].length ? joinMap[jk] : (sk && skuMap[sk] ? [skuMap[sk]] : []);
    return rows[0] || null;
  },
  snapshot(data) {
    const map = {};
    if (!data || !data.length) return map;
    const { joinMap, skuMap } = this.buildMap(data);
    Object.keys(joinMap).forEach(jk => {
      const d = joinMap[jk][0];
      map[jk] = { augTarget: d.augTarget || '', deliveryQty: d.deliveryQty || '', remainingDelivery: d.remainingDelivery || '' };
    });
    Object.keys(skuMap).forEach(sk => {
      if (!map[sk])       map['sku:' + sk] = { augTarget: skuMap[sk].augTarget || '', deliveryQty: skuMap[sk].deliveryQty || '', remainingDelivery: skuMap[sk].remainingDelivery || '' };
    });
    return map;
  }
};


// 计算发货明细环比差异地图：key 为 joinKey / 'sku:'+skuKey，value 为 { augTargetDiff, deliveryQtyDiff, remainingDeliveryDiff }
// 管理员上传 delivery 时调用，结果存入 delivery_diff 并同步云端，所有电脑拉取后均可直接渲染增减标识。
function computeDeliveryDiffMap(currentData, prevMap) {
  const map = {};
  if (!currentData || !currentData.length) return map;
  const toNum = v => { const s = String(v || '').replace(/,/g, '').trim(); const n = parseFloat(s); return isNaN(n) ? null : n; };
  const { joinMap, skuMap } = DeliveryMatcher.buildMap(currentData);
  const getPrev = (jk, sk) => (prevMap && prevMap[jk]) || (sk && prevMap && prevMap['sku:' + sk]) || {};
  const diffVal = (cur, old) => {
    const c = toNum(cur), o = toNum(old);
    return (c !== null && o !== null && c !== o) ? c - o : 0;
  };
  Object.keys(joinMap).forEach(jk => {
    const d = joinMap[jk][0];
    const sk = DeliveryMatcher.skuKey(d);
    const p = getPrev(jk, sk);
    map[jk] = { augTargetDiff: diffVal(d.augTarget, p.augTarget), deliveryQtyDiff: diffVal(d.deliveryQty, p.deliveryQty), remainingDeliveryDiff: diffVal(d.remainingDelivery, p.remainingDelivery) };
  });
  Object.keys(skuMap).forEach(sk => {
    if (!map['sku:' + sk]) {
      const d = skuMap[sk];
      const p = (prevMap && prevMap['sku:' + sk]) || {};
      map['sku:' + sk] = { augTargetDiff: diffVal(d.augTarget, p.augTarget), deliveryQtyDiff: diffVal(d.deliveryQty, p.deliveryQty), remainingDeliveryDiff: diffVal(d.remainingDelivery, p.remainingDelivery) };
    }
  });
  return map;
}

// ===== 采购界面 =====
// 多选下拉组件（品类筛选全站统一）
// 用法：MultiSelectUI.init('id', options, selectedArr => { ... });
const MultiSelectUI = {
  _state: new Map(), // id -> Set(selected values)
  _onChange: new Map(),
  _placeholders: new Map(),
  _dirty: new Map(), // id -> boolean（选择有变化，关闭/确定时统一触发）
  _globalCloseBound: false,
  init(id, options, onChange, placeholder) {
    if (!this._state.has(id)) this._state.set(id, new Set());
    this._onChange.set(id, onChange);
    this._placeholders.set(id, placeholder || '选择品类');
    this._dirty.set(id, false);
    const el = document.getElementById(id);
    if (el && !el._msBound) {
      el.addEventListener('click', e => {
        const trigger = e.target.closest('.multi-select-trigger');
        const checkbox = e.target.closest('input[type="checkbox"]');
        const action = e.target.closest('[data-ms-action]');
        if (trigger) { this.toggleDropdown(id); e.stopPropagation(); }
        else if (checkbox) { e.stopPropagation(); this.toggle(id, checkbox.value, checkbox.checked); }
        else if (action) { e.stopPropagation(); this[action.dataset.msAction](id); }
      });
      el.addEventListener('input', e => {
        const search = e.target.closest('.multi-select-search');
        if (search) { this.filterOptions(id, search.value); e.stopPropagation(); }
      });
      el._msBound = true;
    }
    if (!this._globalCloseBound) {
      document.addEventListener('click', e => { if (!e.target.closest('.multi-select')) this.closeAll(); });
      this._globalCloseBound = true;
    }
    this.render(id, options || []);
  },
  render(id, options) {
    const el = document.getElementById(id);
    if (!el) return;
    const selected = this._state.get(id) || new Set();
    const optsHtml = options.map(opt => {
      const v = escapeHtml(opt);
      return `<label><input type="checkbox" value="${v}" ${selected.has(opt) ? 'checked' : ''}> ${v}</label>`;
    }).join('');
    const ph = this._placeholders.get(id) || '选择品类';
    const tagsHtml = selected.size
      ? [...selected].map(v => `<span class="multi-select-tag">${escapeHtml(v)}</span>`).join('')
      : `<span class="multi-select-placeholder">${escapeHtml(ph)}</span>`;
    el.innerHTML = `
      <div class="multi-select-trigger">
        <span class="multi-select-tags">${tagsHtml}</span>
        <span class="multi-select-arrow">▼</span>
      </div>
      <div class="multi-select-dropdown" id="${id}-dropdown">
        <div class="multi-select-search-wrap">
          <input type="text" class="multi-select-search" placeholder="搜索筛选...">
        </div>
        <div class="multi-select-actions">
          <button type="button" data-ms-action="selectAll">全选</button>
          <button type="button" data-ms-action="clear">清空</button>
          <button type="button" class="multi-select-confirm" data-ms-action="confirm">确定</button>
        </div>
        ${optsHtml}
      </div>`;
  },
  toggleDropdown(id) {
    const dd = document.getElementById(id + '-dropdown');
    if (!dd) return;
    const wasOpen = dd.classList.contains('open');
    this.closeAll();
    if (!wasOpen) dd.classList.add('open');
  },
  closeAll() {
    document.querySelectorAll('.multi-select-dropdown.open').forEach(d => {
      const id = d.id.replace(/-dropdown$/, '');
      d.classList.remove('open');
      this._flush(id);
    });
  },
  // 统一触发：关闭或点确定时只触发一次 onChange
  _flush(id) {
    if (this._dirty.get(id)) {
      this._dirty.set(id, false);
      const onChange = this._onChange.get(id);
      if (onChange) onChange([...(this._state.get(id) || new Set())]);
    }
  },
  confirm(id) {
    this._flush(id);
    const dd = document.getElementById(id + '-dropdown');
    if (dd) dd.classList.remove('open');
  },
  toggle(id, value, checked) {
    const set = this._state.get(id) || new Set();
    if (checked) set.add(value); else set.delete(value);
    this._state.set(id, set);
    this._dirty.set(id, true);
    this._updateTrigger(id);
  },
  _updateTrigger(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const selected = this._state.get(id) || new Set();
    const ph = this._placeholders.get(id) || '选择品类';
    const trigger = el.querySelector('.multi-select-trigger .multi-select-tags');
    if (trigger) trigger.innerHTML = selected.size
      ? [...selected].map(v => `<span class="multi-select-tag">${escapeHtml(v)}</span>`).join('')
      : `<span class="multi-select-placeholder">${escapeHtml(ph)}</span>`;
  },
  selectAll(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const options = [...el.querySelectorAll('.multi-select-dropdown input[type="checkbox"]')].map(cb => cb.value);
    this._state.set(id, new Set(options));
    el.querySelectorAll('.multi-select-dropdown input[type="checkbox"]').forEach(cb => cb.checked = true);
    this._dirty.set(id, true);
    this._updateTrigger(id);
  },
  clear(id) {
    this._state.set(id, new Set());
    const el = document.getElementById(id);
    if (el) {
      el.querySelectorAll('.multi-select-dropdown input[type="checkbox"]').forEach(cb => cb.checked = false);
      this._updateTrigger(id);
    }
    this._dirty.set(id, true);
  },
  getSelected(id) { return [...(this._state.get(id) || new Set())]; },
  setOptions(id, options) {
    const selected = this._state.get(id) || new Set();
    const newSelected = new Set([...selected].filter(s => options.includes(s)));
    this._state.set(id, newSelected);
    this.render(id, options);
  },
  // 下拉内搜索：按文本过滤可见的备选项（仅隐藏不匹配的 <label>，不改变已选状态，也不影响全选/清空）
  filterOptions(id, q) {
    const dd = document.getElementById(id + '-dropdown');
    if (!dd) return;
    const term = (q || '').trim().toLowerCase();
    dd.querySelectorAll('label').forEach(lbl => {
      const t = (lbl.textContent || '').toLowerCase();
      lbl.style.display = (!term || t.includes(term)) ? '' : 'none';
    });
  },
};

const PurchaseUI = {
  userName: '', currentPage: 0, replenishPage: 0, filteredData: [],
  replenishFilters: {}, replenishFilteredData: [],
  supplierUnfilledByFactory: {}, supplierReplenishByFactory: {},
  factoryFilter: null,
  pendingComboFilter: null, pendingFilter: null,
  augTargetFilter: null, deliveryQtyFilter: null, remainingDeliveryFilter: null,
  isAdmin: false,
  categories: [], activeTab: 'supplier', isCategoryManager: false,

  init(userName) {
    this.userName = userName;
    this.isAdmin = isRoleAdmin('purchase', userName);
    // 切换账号：清空富数据/我的数据缓存，避免沿用上一个账号的过滤结果
    this._myDataCache = null; this._myDataVersion = -1;
    this._richCache = null; this._richVersion = -1;
    this._catData = {}; this._catPage = {};
    this.currentPage = 0; this.replenishPage = 0;
    this.replenishFilters = {};
    this.factoryFilter = null;
    // 切换账号时重置数值/多选表头筛选，避免继承上一个账号的筛选状态
    PURCHASE_NUM_FILTERS.forEach(d => { this[d.prop] = null; });
    PURCHASE_MULTI_FILTERS.forEach(d => { this[d.prop] = new Set(); });
    // 品类负责人权限
    const mgr = getCategoryManager(userName);
    this.isCategoryManager = !!mgr;
    this.categories = (mgr && mgr.categories) ? mgr.categories.slice() : [];
    this.activeTab = 'supplier';
    this._showAllSupplier = false; // 默认只看本次上传批次
    const badge = this.isAdmin ? ` <span class="admin-badge">管理员</span>` : '';
    const catBadge = this.isCategoryManager ? ` <span class="admin-badge" style="background:#7c3aed">品类负责人</span>` : '';
    $('#purchase-username').innerHTML = escapeHtml(userName) + badge + catBadge;
    // 「显示全部历史批次」开关对非管理员显示（普通采购员/品类负责人默认只看本次上传）
    const toggleWrap = $('#purchase-batch-toggle-wrap');
    if (toggleWrap) toggleWrap.style.display = this.isAdmin ? 'none' : 'inline-block';
    const chk = $('#purchase-show-all');
    if (chk) { chk.checked = false; }
    this._updateBatchInfo();
    // 采购员筛选仅对管理员/品类负责人显示（普通采购只看自己，无需筛选）
    const buyerWrap = $('#purchase-buyer-filter-wrap');
    if (buyerWrap) buyerWrap.style.display = (this.isAdmin || this.isCategoryManager) ? 'inline-block' : 'none';
    this.renderCategoryTabs();
    renderPurchaseMarquee();
    this.renderLastUpdate();
    // 首次进入时，重表格渲染异步化：先让页面框架/用户名/筛选器显示出来，再渲染数据，避免点击“进入”后长时间白屏
    requestAnimationFrame(() => {
      this.renderSupplier(); this.renderReplenish(); this.renderAlerts(); this.renderNagCount();
    });
  },

  // 自动刷新专用：只重渲染数据，保留当前页码/搜索/筛选状态
  refresh() {
    if (!this.userName) return;
    this.isAdmin = isRoleAdmin('purchase', this.userName);
    const mgr = getCategoryManager(this.userName);
    this.isCategoryManager = !!mgr;
    this.categories = (mgr && mgr.categories) ? mgr.categories.slice() : [];
    const badge = this.isAdmin ? ` <span class="admin-badge">管理员</span>` : '';
    const catBadge = this.isCategoryManager ? ` <span class="admin-badge" style="background:#7c3aed">品类负责人</span>` : '';
    $('#purchase-username') && ($('#purchase-username').innerHTML = escapeHtml(this.userName) + badge + catBadge);
    const buyerWrap = $('#purchase-buyer-filter-wrap');
    if (buyerWrap) buyerWrap.style.display = (this.isAdmin || this.isCategoryManager) ? 'inline-block' : 'none';
    this.renderCategoryTabs();
    renderPurchaseMarquee();
    this.renderSupplier(); this.renderReplenish(); this.renderAlerts(); this.renderNagCount();
    this.renderLastUpdate();
    if (this.activeTab !== 'supplier' && this.activeTab !== 'replenish') {
      this.renderCategorySupplierBySafeId(this.activeTab);
    }
  },

  renderLastUpdate() {
    const el = $('#purchase-last-update');
    if (el) el.textContent = '数据更新: ' + Store.getLastUpdateText();
  },

  // 切换「显示全部历史批次」开关：重新渲染供应商主表 + 更新批次提示
  toggleShowAll(checked) {
    this._showAllSupplier = !!checked;
    this._updateBatchInfo();
    if (this.activeTab === 'supplier') this.renderSupplier();
    else if (this.activeTab === 'replenish') this.renderReplenish();
    else this.renderCategorySupplierBySafeId(this.activeTab);
  },

  // 在开关旁显示当前上传批次信息，优先从 supplier_meta[buyer].activeKeys 读取，
  // 让用户确认当前显示的是否为本次上传文件里的 SKU。
  _updateBatchInfo() {
    const el = $('#purchase-batch-info');
    if (!el) return;
    if (this.isAdmin) { el.textContent = ''; return; }
    const diag = this._filterDiag || {};
    if (this._showAllSupplier) { el.innerHTML = '<span style="color:#f59e0b">（当前：显示全部历史）</span>'; return; }
    const isCat = diag.isCategoryManager;
    const scopeLabel = '你名下';
    if (isCat) {
      // 品类负责人：跟踪表只看自己名下的 SKU；提示文案仍保留负责品类维度
      if (!diag.active && (!diag.mode || diag.mode === 'none')) {
        const cats = (diag.categories || []).join(' / ') || '';
        el.innerHTML = '<span style="color:#ef4444">（⚠️ 未识别到本次批次 · ' + cats + ' · ' + scopeLabel + '全部 ' + (diag.myTotal || '?') + ' 条）</span>';
        return;
      }
      const myTotal = diag.myTotal || '';
      const finalCount = diag.finalCount || '';
      const cats = (diag.categories || []).join(' / ') || '';
      el.innerHTML = `<span style="color:#22c55e">（本次批次 · ${cats} · ${scopeLabel}共 ${myTotal} 条，当前显示 ${finalCount} 条）</span>`;
      return;
    }
    const meta = Store.getData('supplier_meta') || {};
    const myMeta = meta[normalizeText(this.userName)] || {};
    const activeCount = (myMeta.activeKeys || []).length;
    if (!activeCount && (!diag.mode || diag.mode === 'none')) {
      el.innerHTML = '<span style="color:#ef4444">（⚠️ 未记录本次上传 SKU，当前显示' + scopeLabel + '全部 ' + (diag.myTotal || '?') + ' 条）</span>';
      return;
    }
    let d = myMeta.uploadedAt ? new Date(myMeta.uploadedAt) : null;
    const ts = d && !isNaN(d.getTime()) ? `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}` : '';
    const fn = myMeta.fileName ? `「${myMeta.fileName}」` : '';
    const myTotal = diag.myTotal || '';
    const finalCount = diag.finalCount || activeCount || '';
    el.innerHTML = `<span style="color:#22c55e">（本次上传：${fn}${ts} · ${activeCount} 条；${scopeLabel}共 ${myTotal} 条，当前显示 ${finalCount} 条）</span>`;
  },

  // ===== 品类负责人视图：在采购面板内为每个负责品类增加 Tab =====
  _safeCatId(cat) {
    return 'cat_' + encodeURIComponent(cat).replace(/%/g, '_');
  },

  // 两串的最长公共前缀
  _catLcp(a, b) {
    let i = 0;
    const A = String(a || ''), B = String(b || '');
    while (i < A.length && i < B.length && A[i] === B[i]) i++;
    return A.slice(0, i);
  },

  // 负责品类按公共词根聚类（词根≥2字才合并）：
  // 例：减震器及总成/减震器总成/减震器平衡杆/减震器平衡杆组合 → 合并为一个「减震器」组，共用一个 Tab/表
  // 聚类宇宙除「负责人配置的品类」外，还包含数据中实际出现的品类值（供应商追踪表/需补订单）——
  // 即使负责人只配了「减震器及总成」，数据里出现的「减震器总成/减震器平衡杆」等也会并入同一组，词根收敛为「减震器」
  _catGroups() {
    const cats = (this.categories || []).map(c => String(c).trim()).filter(Boolean);
    const groups = [];
    cats.forEach(cat => {
      let best = null, bestLen = 0;
      groups.forEach(g => {
        const lcp = this._catLcp(g.root, cat).length;
        if (lcp > bestLen) { best = g; bestLen = lcp; }
      });
      if (best && bestLen >= 2) {
        best.members.push(cat);
        best.root = best.members.reduce((acc, m) => this._catLcp(acc, m));
      } else {
        groups.push({ root: cat, members: [cat] });
      }
    });
    // 扩展：并入数据中实际出现的品类值（LCP≥2字才合并）
    const dataCats = new Set();
    (Store.getData('supplier') || []).forEach(r => {
      const c = String(rowCategoryOf(r) || '').trim();
      if (c) dataCats.add(c);
    });
    (Store.getData('replenish') || []).forEach(r => {
      const c = String(this._replenishRowCategory(r) || '').trim();
      if (c) dataCats.add(c);
    });
    dataCats.forEach(dc => {
      if (groups.some(g => g.members.includes(dc))) return;
      let best = null, bestLen = 0;
      groups.forEach(g => {
        const lcp = this._catLcp(g.root, dc).length;
        if (lcp > bestLen) { best = g; bestLen = lcp; }
      });
      if (best && bestLen >= 2) {
        best.members.push(dc);
        best.root = best.members.reduce((acc, m) => this._catLcp(acc, m));
      }
    });
    return groups;
  },

  _findCatGroup(safeId) {
    return this._catGroups().find(g => this._safeCatId(g.root) === safeId) || null;
  },

  renderCategoryTabs() {
    const tabsContainer = $('#purchase-cat-tabs');
    const contentsContainer = $('#purchase-cat-tab-contents');
    if (!tabsContainer || !contentsContainer) return;
    if (!this.isCategoryManager || this.categories.length === 0) {
      tabsContainer.innerHTML = '';
      contentsContainer.innerHTML = '';
      return;
    }
    // 若当前激活的 category 已被删除，回退到供应商追踪表
    const groups = this._catGroups();
    const validTabs = new Set(['supplier', 'replenish', ...groups.map(g => this._safeCatId(g.root))]);
    if (!validTabs.has(this.activeTab)) this.activeTab = 'supplier';

    let tabsHtml = '';
    let contentsHtml = '';
    groups.forEach(g => {
      const cat = g.root;
      const safeId = this._safeCatId(cat);
      const active = this.activeTab === safeId ? 'active' : '';
      const title = g.members.length > 1 ? `${escapeHtml(cat)}（含 ${g.members.length} 类）` : escapeHtml(cat);
      tabsHtml += `<div class="tab ${active}" data-cattab="${safeId}" onclick="PurchaseUI.switchTab('${safeId}')">📦 ${title}</div>`;
      contentsHtml += `<div id="pcat-tab-${safeId}" class="tab-content cat-tab-content ${active}">
        <div class="table-toolbar" style="display:flex;align-items:center;gap:12px">
          <button class="btn-sm" onclick="PurchaseUI.exportCategoryBySafeId('${safeId}')">⬇ 导出本表</button>
          <span id="pcat-count-${safeId}" class="cat-count" style="color:var(--text-muted);font-size:13px"></span>
        </div>
        <div id="pcat-table-${safeId}" class="data-table-wrap"></div>
        <div id="pcat-pagination-${safeId}" class="pagination-wrap"></div>

        <div class="cat-subsection" style="margin-top:22px;border-top:1px dashed var(--border,#ddd);padding-top:14px">
          <div class="table-toolbar" style="display:flex;align-items:center;gap:12px">
            <h4 style="margin:0">📋 该品类需补订单（原样）</h4>
            <button class="btn-sm" onclick="PurchaseUI.exportCategoryReplenish('${safeId}')">⬇ 导出需补订单</button>
            <span id="pcat-replenish-count-${safeId}" class="cat-count" style="color:var(--text-muted);font-size:13px"></span>
          </div>
          <div id="pcat-replenish-table-${safeId}" class="data-table-wrap"></div>
          <div id="pcat-replenish-pagination-${safeId}" class="pagination-wrap"></div>
        </div>
      </div>`;
    });
    tabsContainer.innerHTML = tabsHtml;
    contentsContainer.innerHTML = contentsHtml;
    // 根据当前激活 Tab 显隐品类内容容器，确保 flex 布局生效
    contentsContainer.classList.toggle('active', this.activeTab !== 'supplier' && this.activeTab !== 'replenish');
    const tabContents = $('#purchase-tab-contents');
    if (tabContents) tabContents.classList.toggle('cat-hidden', this.activeTab !== 'supplier' && this.activeTab !== 'replenish');
  },

  switchTab(tab) {
    this.activeTab = tab;
    const isCat = !(tab === 'supplier' || tab === 'replenish');
    const tabContents = $('#purchase-tab-contents');
    if (tabContents) tabContents.classList.toggle('cat-hidden', isCat);
    $$('#screen-purchase .tab').forEach(x => x.classList.remove('active'));
    $$('#screen-purchase .tab-content').forEach(c => c.classList.remove('active'));
    $$('#purchase-cat-tab-contents .cat-tab-content').forEach(c => c.classList.remove('active'));
    const catContainer = $('#purchase-cat-tab-contents');
    if (catContainer) catContainer.classList.remove('active');
    if (tab === 'supplier' || tab === 'replenish') {
      const tEl = $('#screen-purchase .tab[data-ptab="' + tab + '"]');
      if (tEl) tEl.classList.add('active');
      $('#ptab-' + tab).classList.add('active');
    } else {
      const tEl = $('#screen-purchase .tab[data-cattab="' + tab + '"]');
      if (tEl) tEl.classList.add('active');
      $('#pcat-tab-' + tab).classList.add('active');
      if (catContainer) catContainer.classList.add('active');
      this.renderCategorySupplierBySafeId(tab);
      this.renderCategoryReplenishBySafeId(tab);
    }
  },

  renderCategorySupplierBySafeId(safeId) {
    const g = this._findCatGroup(safeId);
    if (g) this.renderCategorySupplier(g.root);
  },

  // 取需补订单行的品类（从原始 _raw 列名「品类/类目/类别/category」中识别）
  _replenishRowCategory(row) {
    const raw = row && row._raw ? row._raw : {};
    if (raw['品类'] != null && String(raw['品类']).trim() !== '') return String(raw['品类']).trim();
    for (const k of Object.keys(raw)) {
      if (/品类|类目|类别|category/i.test(k) && raw[k] != null && String(raw[k]).trim() !== '') return String(raw[k]).trim();
    }
    if (row && row.category) return String(row.category);
    return '';
  },

  // 负责品类 → 需补订单品类：模糊包含匹配（词根法）
  // 例：负责品类「减震器」可匹配「减震器及总成」「减震器总成」「减震器平衡杆」等
  _catFuzzyMatch(cat, rowCat) {
    const a = normalizeText(cat);
    const b = normalizeText(rowCat);
    if (!a || !b) return false;
    if (a === b) return true;
    return a.includes(b) || b.includes(a);
  },

  renderCategoryReplenishBySafeId(safeId) {
    const g = this._findCatGroup(safeId);
    if (g) this.renderCategoryReplenish(g.root);
  },

  // 品类负责人品类 Tab 内的「需补订单」分表：显示该品类下全部需补订单，原样（按上传文件列）
  renderCategoryReplenish(cat) {
    const safeId = this._safeCatId(cat);
    const container = $('#pcat-replenish-table-' + safeId);
    if (!container) return;
    const all = (Store.getData('replenish') || []).filter(r => this._catFuzzyMatch(cat, this._replenishRowCategory(r)));
    // 列定义：用文件原始列名，工厂库存固定插在「补单月份」之后（无该列则不显示）
    let displayCols = [];
    if (all.length > 0) {
      const rawKeys = all[0]._raw ? Object.keys(all[0]._raw) : Object.keys(all[0]).filter(k => !k.startsWith('_'));
      displayCols = rawKeys.filter(k => k && !k.startsWith('_'));
    }
    displayCols = this._replenishInsertFactoryStockCol(displayCols);

    const countEl = $('#pcat-replenish-count-' + safeId);
    if (countEl) countEl.textContent = '共 ' + all.length + ' 条';
    if (all.length === 0) {
      container.innerHTML = '<p style="padding:20px;color:var(--text-muted)">该品类暂无需补订单</p>';
      const pg = $('#pcat-replenish-pagination-' + safeId); if (pg) pg.innerHTML = '';
      return;
    }
    if (!this._catReplenishPage) this._catReplenishPage = {};
    let page = this._catReplenishPage[safeId] || 0;
    const totalPages = Math.ceil(all.length / PAGE_SIZE);
    if (page >= totalPages) page = totalPages - 1;
    if (page < 0) page = 0;
    this._catReplenishPage[safeId] = page;
    const pageData = getPageData(all, page);
    let html = '<div class="table-scroll"><table class="data-table"><thead><tr>';
    displayCols.forEach(col => { html += `<th><span class="th-label">${escapeHtml(col)}</span></th>`; });
    html += '</tr></thead><tbody>';
    pageData.forEach(row => {
      html += '<tr>';
      displayCols.forEach(col => {
        const val = this._replenishGetCellValue(row, col);
        html += `<td title="${escapeHtml(val)}">${escapeHtml(val)}</td>`;
      });
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    setTableHTML(container, html);
    const pgEl = $('#pcat-replenish-pagination-' + safeId);
    if (pgEl) {
      if (totalPages <= 1) { pgEl.innerHTML = ''; }
      else {
        let ph = '<div class="pagination">';
        ph += `<button class="page-btn" ${page <= 0 ? 'disabled' : ''} onclick="PurchaseUI.goToCatReplenishPage('${safeId}',${page - 1})">上一页</button>`;
        const start = Math.max(0, page - 3), end = Math.min(totalPages, start + 7);
        for (let i = start; i < end; i++) {
          ph += `<button class="page-btn ${i === page ? 'active' : ''}" onclick="PurchaseUI.goToCatReplenishPage('${safeId}',${i})">${i + 1}</button>`;
        }
        ph += `<button class="page-btn" ${page >= totalPages - 1 ? 'disabled' : ''} onclick="PurchaseUI.goToCatReplenishPage('${safeId}',${page + 1})">下一页</button>`;
        ph += `<span class="page-info">第 ${page + 1}/${totalPages} 页 (共${all.length}条)</span>`;
        ph += '</div>';
        pgEl.innerHTML = ph;
      }
    }
  },

  goToCatReplenishPage(safeId, page) {
    if (!this._catReplenishPage) this._catReplenishPage = {};
    this._catReplenishPage[safeId] = page;
    const g = this._findCatGroup(safeId);
    if (g) this.renderCategoryReplenish(g.root);
  },

  // 导出某品类 Tab 下「需补订单」分表的全部数据（原样，含工厂库存列定位）
  async exportCategoryReplenish(safeId) {
    await ensureXLSX();
    const g = this._findCatGroup(safeId);
    if (!g) return;
    const cat = g.root;
    const all = (Store.getData('replenish') || []).filter(r => this._catFuzzyMatch(cat, this._replenishRowCategory(r)));
    if (all.length === 0) { showToast('该品类暂无需补订单可导出', 'error'); return; }
    let cols = [];
    const rawKeys = all[0]._raw ? Object.keys(all[0]._raw) : Object.keys(all[0]).filter(k => !k.startsWith('_'));
    cols = this._replenishInsertFactoryStockCol(rawKeys.filter(k => k && !k.startsWith('_')));
    const aoa = [cols];
    all.forEach(r => { aoa.push(cols.map(col => this._replenishGetCellValue(r, col) ?? '')); });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, String(cat).slice(0, 28) || '品类');
    const fname = '品类_' + cat + '_需补订单_' + new Date().toISOString().slice(0, 10) + '.xlsx';
    XLSX.writeFile(wb, fname);
    Store.addHistory({ user: this.userName, role: 'purchase', action: '导出品类需补订单', detail: cat + ' ' + all.length + ' 条' });
    showToast('已导出该品类需补订单 ' + all.length + ' 条');
  },

  // 单个品类 Tab：供应商追踪表中 category 匹配该品类的所有行（所有采购员），带催更按钮
  // 关键：分页渲染（每页 PAGE_SIZE 行），避免品类下几千行一次性塞入 DOM 导致打开极慢；并带版本缓存避免翻页重复全量计算
  renderCategorySupplier(cat) {
    const safeId = this._safeCatId(cat);
    const container = $('#pcat-table-' + safeId);
    if (!container) return;
    // 带版本缓存：supplier/delivery 未变时复用已匹配数据
    const ver = Store._purchaseVersion || 0;
    if (!this._catData) this._catData = {};
    let data = this._catData[safeId];
    if (!data || data._v !== ver) {
      const supplierAll = Store.getData('supplier');
      // 品类分表：只显示当前登录采购员/品类负责人自己名下的 SKU
      let all = supplierAll.filter(r => this._catFuzzyMatch(cat, rowCategoryOf(r)));
      if (this.userName) {
        all = all.filter(r => buyerExact(r.buyer, this.userName));
      }
      // 诊断：把当前 supplier 数据按品类汇总，方便排查“某品类数量不对”
      try {
        const dist = {};
        supplierAll.forEach(r => { const c = rowCategoryOf(r) || '(空白)'; dist[c] = (dist[c] || 0) + 1; });
        console.log('[renderCategorySupplier] 品类分布:', dist);
        console.log(`[renderCategorySupplier] ${cat} 匹配(仅自己) ${all.length}/${supplierAll.length}`);
      } catch (e) {}
      all = this.attachSalesMetrics(all);
      all._v = ver;
      this._catData[safeId] = all;
      data = all;
    }
    const countEl = $('#pcat-count-' + safeId);
    if (countEl) countEl.textContent = '共 ' + data.length + ' 条';
    if (data.length === 0) {
      container.innerHTML = '<p style="padding:24px;color:var(--text-muted)">该品类暂无供应商追踪数据</p>';
      const pg = $('#pcat-pagination-' + safeId); if (pg) pg.innerHTML = '';
      return;
    }
    if (!this._catPage) this._catPage = {};
    let page = this._catPage[safeId] || 0;
    const totalPages = Math.ceil(data.length / PAGE_SIZE);
    if (page >= totalPages) page = totalPages - 1;
    if (page < 0) page = 0;
    this._catPage[safeId] = page;
    const pageData = getPageData(data, page);
    // 品类负责人分表仅显示用户指定的列（v279：与跟踪表同步改为 11月 列）
    const CAT_TAB_FIELDS = new Set([
      'channel', 'channelSku', 'comboSku', 'supplier', 'supplierStatus',
      'octPendingBox', 'octSpotBox', 'octDeliverable', 'octDeliveryDate', 'octRemark'
    ]);
    const cols = [
      { f: 'category', l: '品类' },
      { f: 'buyer', l: '采购员', click: 'buyer' },
      ...COLS.supplier.filter(c => CAT_TAB_FIELDS.has(c.f)).map(c => ({ ...c, edit: false })),
    ];
    const html = renderExpandableTable(cols, pageData, {
      editable: false, expandPrefix: 'pcat-' + safeId, hideSalesData: true, role: 'purchase', headerFilterUI: 'PurchaseUI'
    });
    setTableHTML(container, html);
    // 分页栏
    const pgEl = $('#pcat-pagination-' + safeId);
    if (pgEl) {
      if (totalPages <= 1) { pgEl.innerHTML = ''; }
      else {
        let ph = '<div class="pagination">';
        ph += `<button class="page-btn" ${page <= 0 ? 'disabled' : ''} onclick="PurchaseUI.goToCatPage('${safeId}',${page - 1})">上一页</button>`;
        const start = Math.max(0, page - 3), end = Math.min(totalPages, start + 7);
        for (let i = start; i < end; i++) {
          ph += `<button class="page-btn ${i === page ? 'active' : ''}" onclick="PurchaseUI.goToCatPage('${safeId}',${i})">${i + 1}</button>`;
        }
        ph += `<button class="page-btn" ${page >= totalPages - 1 ? 'disabled' : ''} onclick="PurchaseUI.goToCatPage('${safeId}',${page + 1})">下一页</button>`;
        ph += `<span class="page-info">第 ${page + 1}/${totalPages} 页 (共${data.length}条)</span>`;
        ph += '</div>';
        pgEl.innerHTML = ph;
      }
    }
  },

  goToCatPage(safeId, page) {
    if (!this._catPage) this._catPage = {};
    this._catPage[safeId] = page;
    const g = this._findCatGroup(safeId);
    if (g) this.renderCategorySupplier(g.root);
  },

  // 导出某个品类负责人 Tab 下的全部数据（所有页，非当前页）
  exportCategoryBySafeId(safeId) {
    const g = this._findCatGroup(safeId);
    if (g) this.exportCategory(g.root);
  },

  async exportCategory(cat) {
    await ensureXLSX();
    let data = Store.getData('supplier').filter(r => this._catFuzzyMatch(cat, rowCategoryOf(r)));
    // 品类分表只导出当前登录用户自己名下的 SKU
    if (this.userName) {
      data = data.filter(r => buyerExact(r.buyer, this.userName));
    }
    data = this.attachSalesMetrics(data);
    if (data.length === 0) { showToast('该品类暂无数据可导出', 'error'); return; }
    const cols = [
      { f: 'category', l: '品类' },
      { f: 'buyer', l: '采购员' },
      ...COLS.supplier.filter(c => c.f !== 'buyer').map(c => ({ ...c, edit: false })),
    ];
    const aoa = [cols.map(c => c.l)];
    data.forEach(r => aoa.push(cols.map(c => {
      if (c.f === 'category') return rowCategoryOf(r);
      if (c.f === 'categoryDisplay') return r.categoryDisplay || rowCategoryOf(r);
      if (c.html) return r[c.filterField] != null ? r[c.filterField] : ''; // html 列导出纯数值，不带差异标记
      const v = r[c.f];
      return (v === undefined || v === null) ? '' : v;
    })));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, String(cat).slice(0, 28) || '品类');
    const fname = '品类_' + cat + '_' + new Date().toISOString().slice(0, 10) + '.xlsx';
    xlsxWriteFile(wb, fname);
    Store.addHistory({ user: this.userName, role: 'purchase', action: '导出品类表', detail: cat + ' ' + data.length + ' 条' });
    showToast('已导出『' + cat + '』' + data.length + ' 条');
  },

  changePassword() {
    const cur = Store.getPurchasePassword(this.userName);
    Modal.show('修改登录密码', `
      <div style="padding:8px 0">
        <p style="margin:0 0 12px;color:var(--text-muted);font-size:13px">采购员「${escapeHtml(this.userName)}」当前密码：${escapeHtml(cur)}</p>
        <input type="text" id="pwd-new" placeholder="请输入新密码" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:6px" autocomplete="off">
        <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end">
          <button class="btn-sm" onclick="Modal.close()">取消</button>
          <button class="btn-primary btn-sm" onclick="PurchaseUI.savePassword()">保存</button>
        </div>
      </div>`);
    setTimeout(() => $('#pwd-new')?.focus(), 50);
  },

  savePassword() {
    const val = ($('#pwd-new')?.value || '').trim();
    if (!val) { showToast('密码不能为空', 'error'); return; }
    Store.setPurchasePassword(this.userName, val); // 本地缓存
    // 同步云端：合并现有密码表后整体上传；云端不可达时静默失败（本地已生效）
    if (typeof Sync !== 'undefined' && Sync.enabled && Sync.client) {
      Sync.pushPurchasePassword(this.userName, val).catch(e => console.warn('[pwd] 云端同步失败，仅本地生效:', e && e.message));
    }
    Modal.close();
    showToast('密码已更新并同步云端，下次登录生效', 'success');
  },

  renderNagCount() {
    const nags = Store.getNags();
    const today = Store._todayKey();
    const yesterdayDate = new Date(today + 'T00:00:00+08:00');
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = Store._fmtBeijingDate(yesterdayDate);

    // 采购页只展示“当前采购员被催”的数据；计划和运营页仍展示团队全部；采购管理员看全部
    const isPurchase = typeof PurchaseUI !== 'undefined' && this === PurchaseUI && this.userName;
    let todayTotal = 0, yestTotal = 0;
    Object.entries(nags).forEach(([k, n]) => {
      // 采购页只统计“当前采购员(当事人)被催”的数据；buyer 为空的老记录也跳过，避免泄漏给所有采购
      if (isPurchase && !this.isAdmin && (!n.buyer || !nameMatches(n.buyer, this.userName))) return;
      const recDate = n.ts ? Store._dateKeyOf(n.ts) : n.date;
      if (recDate === today) todayTotal++;
      else if (recDate === yesterday) yestTotal++;
    });

    const el = $('#purchase-nag-board');
    if (el) {
      el.innerHTML = `
        <div class="nag-board">
          <div class="nag-board-item ${yestTotal > 0 ? 'warn' : 'none'}">
            <span class="nag-board-icon">🔔</span>
            <span class="nag-board-text">昨日催更 <strong>${yestTotal}</strong> 次</span>
          </div>
          <div class="nag-board-item ${todayTotal > 0 ? 'warn' : 'none'}">
            <span class="nag-board-icon">🔔</span>
            <span class="nag-board-text">今日催更 <strong>${todayTotal}</strong> 次</span>
          </div>
        </div>`;
    }
  },

  getMySupplierData() {
    const ver = Store._purchaseVersion || 0;
    if (this._myDataCache && this._myDataVersion === ver) return this._myDataCache;
    const data = Store.getData('supplier');
    let filtered = data;
    if (!this.isAdmin) {
      // 品类负责人主表与普通采购员一致：只看带自己名字的 SKU；
      // 其负责品类的全量供应商追踪表在其对应的“品类分表”中查看（renderCategorySupplier），
      // 不会把主表整体替换成负责品类，避免吞掉自己的采购 SKU。
      filtered = data.filter(r => buyerExact(r.buyer, this.userName));
    }
    // 兜底路径（未上传发货明细时）也要合并取消/退货表的供应商库存，避免采购页该列空白
    const cancelList = Store.getData('cancel') || [];
    const cJoin = {}, cSku = {};
    cancelList.forEach(c => {
      const jk = DeliveryMatcher.joinKey(c);
      if (jk && !cJoin[jk]) cJoin[jk] = [];
      if (jk) cJoin[jk].push(c);
      const sk = DeliveryMatcher.skuKey(c);
      if (sk && !cSku[sk]) cSku[sk] = [];
      if (sk) cSku[sk].push(c);
    });
    filtered = filtered.map(r => {
      const jk = DeliveryMatcher.joinKey(r);
      const sk = DeliveryMatcher.skuKey(r);
      const cRows = (jk && cJoin[jk]) || (sk && cSku[sk]) || [];
      const nums = cRows.map(x => parseFloat(x.cancelSupplierStock)).filter(v => !isNaN(v));
      return Object.assign({}, r, { cancelSupplierStock: nums.length ? nums.reduce((a, b) => a + b, 0) : '' });
    });
    this._myDataCache = filtered;
    this._myDataVersion = ver;
    return filtered;
  },

  // 采购页主表 = 供应商追踪表（supplier）本身，即用户上传的跟踪表为准。
  // 不再以「9月发货明细底表(delivery)」为底表。仅把 取消/退货表(cancel)的供应商库存、
  // 白名单(whitelist)的供应商/状态、货品表(goods)的品类 按 SKU 兜底补齐。
  getDeliveryBasedData() {
    let supplierData = Store.getData('supplier') || [];
    if (supplierData.length === 0) return [];
    // 修复旧版本解析数据中 category / displayName 为空、但 ns名称/NS名称 有值的问题，
    // 否则“显示名称”/“品类”会显示为空。
    supplierData = supplierData.map(r => {
      const cat = r.category || r['ns名称'] || r['NS名称'] || rowCategoryOf(r) || '';
      const disp = r.displayName || r['ns名称'] || r['NS名称'] || cat || rowCategoryOf(r) || '';
      const patch = {};
      if (cat && !r.category) patch.category = cat;
      if (disp && !r.displayName) patch.displayName = disp;
      return Object.keys(patch).length ? { ...r, ...patch } : r;
    });
    // 消除「仅大小写不同」的同一 SKU（如 M90413W 与 m90413w）造成的 key 冲突，
    // 避免采购备注/交期在合并或主表匹配时串行到另一个 SKU。
    const _supBefore = supplierData.length;
    supplierData = mergeCaseVariantRows(supplierData);
    const { joinMap: sJoin, skuMap: sSku } = DeliveryMatcher.buildMap(supplierData);
    const findSupplier = (dRow) => {
      const jk = DeliveryMatcher.joinKey(dRow);
      const skNorm = DeliveryMatcher.skuKey(dRow);
      let cand = (sJoin[jk] && sJoin[jk].length) ? sJoin[jk] : (skNorm && sSku[skNorm] ? [sSku[skNorm]] : []);
      if (cand.length > 1) {
        // 命中多行时，优先选 channelSku（大小写不敏感）真正一致的行，避免大小写变体串行
        const same = cand.filter(s => normalizeText(s.channelSku) === skNorm);
        if (same.length) cand = same;
      }
      return cand[0] || null;
    };
    // 白名单索引（按 SKU）：用于「供应商 / 供应商状态」兜底——
    // 跟踪表里没有这两列值时，用白名单按 SKU 匹配；白名单也没有就留空。
    const whitelist = Store.getData('whitelist') || [];
    const whitelistBySku = {};
    whitelist.forEach(r => {
      const sk = normalizeText(String(r.channelSku || ''));
      if (sk && !whitelistBySku[sk]) whitelistBySku[sk] = r;
    });
    const fillSupplierFromWhitelist = (merged) => {
      if (merged.supplier && merged.supplierStatus) return merged; // 两项都有，无需兜底
      const sk = normalizeText(String(merged.channelSku || ''));
      const wr = sk ? whitelistBySku[sk] : null;
      if (wr) {
        if (!merged.supplier) merged.supplier = wr.supplier || '';
        if (!merged.supplierStatus) merged.supplierStatus = wr.supplierStatus || '';
      }
      return merged;
    };
    // 货品表索引（按 SKU）：用于「品类」兜底——跟踪表/发货明细品类为空时，用货品表按 SKU 补齐；货品表也没有则留空。
    const goodsList = Store.getData('goods') || [];
    const goodsBySku = {};
    goodsList.forEach(r => {
      const sk = normalizeText(String(r.channelSku || ''));
      if (sk && !goodsBySku[sk]) goodsBySku[sk] = r;
    });
    const fillCategoryFromGoods = (merged) => {
      let cat = rowCategoryOf(merged);
      if (!cat) {
        const sk = normalizeText(String(merged.channelSku || ''));
        const gr = sk ? goodsBySku[sk] : null;
        if (gr && gr.category) { merged.category = gr.category; cat = gr.category; }
      }
      merged.categoryDisplay = cat || '';
      return merged;
    };
    // 供应商库存索引（来自取消/退货表 cancel）：按 joinKey + skuKey 双重索引，供采购页聚合显示。
    // 运营/计划页走 Merger.getMergedData() 已合并此数据，但采购页用本方法生成主表，需在此单独聚合，
    // 否则同一 SKU 在运营页有“供应商库存”量、采购页却为空。
    const cancelList = Store.getData('cancel') || [];
    const cancelJoinMap = {};
    const cancelSkuMap = {};
    cancelList.forEach(c => {
      const jk = DeliveryMatcher.joinKey(c);
      if (jk && !cancelJoinMap[jk]) cancelJoinMap[jk] = [];
      if (jk) cancelJoinMap[jk].push(c);
      const sk = DeliveryMatcher.skuKey(c);
      if (sk && !cancelSkuMap[sk]) cancelSkuMap[sk] = [];
      if (sk) cancelSkuMap[sk].push(c);
    });
    const attachCancelStock = (merged) => {
      const jk = DeliveryMatcher.joinKey(merged);
      const sk = DeliveryMatcher.skuKey(merged);
      const cRows = (jk && cancelJoinMap[jk]) || (sk && cancelSkuMap[sk]) || [];
      const nums = cRows.map(r => parseFloat(r.cancelSupplierStock)).filter(v => !isNaN(v));
      merged.cancelSupplierStock = nums.length ? nums.reduce((a, b) => a + b, 0) : '';
      return merged;
    };
    let rows = supplierData.map(sRow => {
      const merged = Object.assign({}, sRow);
      attachCancelStock(merged);
      fillSupplierFromWhitelist(merged);
      fillCategoryFromGoods(merged);
      if (!merged.displayName) merged.displayName = sRow.displayName || sRow['ns名称'] || sRow['NS名称'] || sRow.category || rowCategoryOf(sRow) || '';
      return merged;
    });
    // 组合SKU 兜底：发货明细里「是否组合」=是 且该行组合SKU 仍为空时，
    // 填本行的渠道SKU。仅填空时补，已填的不覆盖。
    for (const r of rows) {
      const ic = normalizeText(String(r.isCombo || ''));
      const comboLike = ic.includes('组合') || ['是', 'y', 'yes', 'true', '1'].includes(ic);
      if (comboLike && !String(r.comboSku || '').trim()) {
        r.comboSku = String(r.channelSku || '').trim() || '';
      }
    }
    // 确定性排序：云端重新同步后，supplier 在本地缓存里的数组顺序可能与云端不一致，
    // 若直接按数组顺序渲染，行会“重排跳动”。统一按 显示名称→渠道SKU→采购员 稳定排序，
    // 保证同一批数据无论来源顺序如何，渲染行序始终一致，消除云端刷新后的表格跳动。
    rows.sort((a, b) => {
      const ca = normalizeText(a.displayName || a.category || '');
      const cb = normalizeText(b.displayName || b.category || '');
      if (ca !== cb) return ca < cb ? -1 : 1;
      const sa = normalizeText(a.channelSku || '');
      const sb = normalizeText(b.channelSku || '');
      if (sa !== sb) return sa < sb ? -1 : 1;
      const ba = normalizeText(a.buyer || '');
      const bb = normalizeText(b.buyer || '');
      if (ba !== bb) return ba < bb ? -1 : 1;
      return 0;
    });

    // 权限过滤：默认只看「本次跟踪表里属于我的 SKU」；旧交期数据保留在云端，
    // 但采购前端默认隐藏。优先按 supplier_meta[buyer].activeKeys（本次上传的 SKU key 集合）过滤；
    // 没有 activeKeys 时退化为按 _batchId 取最新批次。开启「显示全部历史」时不过滤。
    // 品类负责人同样只看他自己的跟踪表数据；其「品类分表」在 renderCategorySupplier 中再按品类细分。
    if (!this.isAdmin) {
      const before = rows.length;
      const showAll = this._showAllSupplier;
      // 统一按 buyer 精确匹配：普通采购员 / 品类负责人都只看到自己的 SKU
      let myRows = rows.filter(r => buyerExact(r.buyer, this.userName));
      let activeKeys, filterMode;
      const meta = Store.getData('supplier_meta') || {};
      const myMeta = meta[normalizeText(this.userName)] || {};
      activeKeys = (myMeta.activeKeys && myMeta.activeKeys.length) ? myMeta.activeKeys : [];
      filterMode = 'activeKeys';
      if (!activeKeys.length) {
        const batchIds = [...new Set(myRows.map(r => r._batchId).filter(Boolean))].sort().reverse();
        const lastBatch = batchIds[0] || '';
        if (lastBatch) {
          activeKeys = myRows.filter(r => r._batchId === lastBatch).map(r => OVERWRITE_KEYFN.supplier(r));
          filterMode = 'lastBatch';
        } else {
          activeKeys = [];
          filterMode = 'none';
        }
      }
      // 诊断信息（供 _updateBatchInfo 在页面上显示）
      this._filterDiag = {
        buyer: this.userName,
        isCategoryManager: this.isCategoryManager,
        categories: this.categories.slice(),
        myTotal: myRows.length,
        active: activeKeys.length,
        mode: filterMode,
        showAll: !!showAll,
        finalCount: 0
      };
      if (!showAll && activeKeys.length) {
        const set = new Set(activeKeys);
        rows = myRows.filter(r => set.has(OVERWRITE_KEYFN.supplier(r)));
      } else {
        rows = myRows;
      }
      if (this._filterDiag) this._filterDiag.finalCount = rows.length;
      console.log(`[Purchase] ${this.userName} ${this.isCategoryManager ? '品类负责' : '采购员'}过滤(showAll=${!!showAll}, mode=${filterMode}, active=${activeKeys.length}): ${before} -> ${rows.length}`);
    }
    // 把销量大表(sales)的 9月交付字段匹配到供应商行（纯数值，无绿+/红- 差异），供采购主表展示
    rows = this.attachSalesMetrics(rows);
    return rows;
  },

  // 交付指标已匹配、带差异标记的“富数据”。仅在 delivery / supplier 真正变更时才重算，
  // 按键筛选 / 翻页 / 自动刷新（数据未变）直接复用缓存，避免反复全量重算导致卡顿。
  getMyRichData() {
    const ver = Store._purchaseVersion || 0;
    if (this._richCache && this._richVersion === ver) return this._richCache;
    const base = this.getDeliveryBasedData();
    const rich = base.map(r => {
      return Object.assign({}, r, {
        categoryDisplay: r.categoryDisplay || r.category || rowCategoryOf(r),
      });
    });
    const finalRich = rich;
    this._richCache = finalRich;
    this._richVersion = ver;
    return finalRich;
  },

  // 把销量大表(sales)的 9月交付字段（9月目标/交付数量/剩余交付）匹配到行并附加为纯数值。
  // 按 salesKey（渠道+渠道SKU+是否FBA+是否组合+是否PO产品+国家）匹配；并额外建立“去掉是否PO”的兜底索引，
  // 提高供应商行（可能缺是否PO）与销量大表的匹配率。不再生成绿+/红- 环比差异（需求：删除差异标记）。
  attachSalesMetrics(data) {
    const sales = Store.getData('sales') || [];
    const primaryMap = {}, fallbackMap = {};
    const pKey = r => [r.channel, r.channelSku, r.isFba, r.isCombo, r.isPo, r.country].map(v => normalizeText(String(v || ''))).join('|');
    const fKey = r => [r.channel, r.channelSku, r.isFba, r.isCombo, r.country].map(v => normalizeText(String(v || ''))).join('|');
    sales.forEach(s => {
      const pk = pKey(s); if (!primaryMap[pk]) primaryMap[pk] = s;
      const fk = fKey(s); if (!fallbackMap[fk]) fallbackMap[fk] = s;
    });
    const findSales = (row) => {
      const pk = pKey(row); if (primaryMap[pk]) return primaryMap[pk];
      const fk = fKey(row); return fallbackMap[fk] || null;
    };
    return data.map(row => {
      const s = findSales(row);
      return Object.assign({}, row, {
        augTarget: s ? (s.augTarget || '') : (row.augTarget || ''),
        deliveryQty: s ? (s.deliveryQty || '') : (row.deliveryQty || ''),
        remainingDelivery: s ? (s.remainingDelivery || '') : (row.remainingDelivery || ''),
      });
    });
  },

  clearSearch(id) {
    const el = $('#' + id);
    if (!el) return this.renderSupplier();
    if (el.classList.contains('multi-select')) {
      MultiSelectUI.clear(id);
    } else {
      el.value = '';
      if (id === 'purchase-search-sku') {
        el.placeholder = '🔍 搜索SKU';
        this.skuBatchSet = new Set();
      }
    }
    this.renderSupplier();
  },

  clearBuyerFilter() {
    const input = $('#purchase-search-buyer');
    if (input) input.value = '';
    this.renderSupplier();
  },

  // 搜索输入防抖：避免快速打字时每个字符都触发一次全量重渲染
  _searchTimer: null,
  onSearchInput() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = setTimeout(() => { this.renderSupplier(); }, 120);
  },

  renderSupplier() {
    // 交付指标已匹配的富数据（带版本缓存，按键/翻页/自动刷新未变更时直接复用）
    let data = this.getMyRichData();
    // SKU 搜索（顶部保留；显示名称/渠道/品类/供应商/采购员/状态等筛选均已迁至表头）
    const skuQ = ($('#purchase-search-sku')?.value || '').trim();
    if (skuQ) data = data.filter(r => normalizeText(r.channelSku).includes(normalizeText(skuQ)));
    // 批量 SKU 搜索（或关系，精确匹配）
    if (this.skuBatchSet && this.skuBatchSet.size > 0) {
      data = data.filter(r => this.skuBatchSet.has(normalizeText(r.channelSku)));
    }
    // 工厂筛选
    if (this.factoryFilter) {
      data = data.filter(r => String(r.supplier || '') === this.factoryFilter);
    }
    // 表头多选筛选（渠道/品类/供应商/目的国家/采购员/供应商状态/交期/备注）
    data = this.applyMultiFilters(data);
    // 表头数值筛选（9月目标/交付数量/剩余交付/202609-10目标/待交付箱单/现货箱单/8-11月可交数量）
    data = this.applyNumericFilters(data);
    this.filteredData = data;
    this.currentPage = Math.min(this.currentPage, Math.ceil(data.length / PAGE_SIZE) - 1);
    if (this.currentPage < 0) this.currentPage = 0;
    const pageData = getPageData(data, this.currentPage);
    const html = renderExpandableTable(COLS.supplier, pageData, {
      editable: true, offset: this.currentPage * PAGE_SIZE, expandPrefix: 'psup',
      editHandler: 'PurchaseUI.startEdit',
      hideSalesData: true, headerFilterUI: 'PurchaseUI'
    });
    setTableHTML('purchase-supplier-table', html);
    renderPagination('purchase-supplier-pagination', data.length, this.currentPage, 'PurchaseUI.goToPage');
    this.renderFactoryStats();
    this.renderFilterStates();
    PURCHASE_MULTI_FILTERS.forEach(d => this._hmUpdateHeaderState(d.col, 'PurchaseUI'));
  },

  jumpToUnfilled() {
    // 切换到供应商追踪表并只显示交期未填
    $$('#screen-purchase .tab').forEach(t => t.classList.remove('active'));
    $$('#screen-purchase .tab-content').forEach(c => c.classList.remove('active'));
    $('#screen-purchase .tab[data-ptab="supplier"]').classList.add('active');
    $('#ptab-supplier').classList.add('active');
    // 清空现有筛选，按交期为空筛选
    this.clearSearch('purchase-search-sku');
    this.factoryFilter = null;
    PURCHASE_MULTI_FILTERS.forEach(d => { this[d.prop] = new Set(); });
    PURCHASE_NUM_FILTERS.forEach(d => { this[d.prop] = null; });
    // 通过 renderSupplier 后高亮未填行
    this.renderSupplier();
    showToast('已定位到供应商追踪表交期未填数据');
  },

  jumpToReplenish() {
    $$('#screen-purchase .tab').forEach(t => t.classList.remove('active'));
    $$('#screen-purchase .tab-content').forEach(c => c.classList.remove('active'));
    $('#screen-purchase .tab[data-ptab="replenish"]').classList.add('active');
    $('#ptab-replenish').classList.add('active');
    this.renderReplenish();
    showToast('已切换到需补订单');
  },

  // ===== 工厂统计：右上角汇总 + 只显示今日被催过的工厂 =====
  renderFactoryStats() {
    const myData = this.getMySupplierData();
    const allSupplier = Store.getData('supplier');
    const nags = Store.getNags();
    const today = Store._todayKey();

    // 1) 统计今日被催工厂（按SKU+发起role去重）。工厂映射用全量供应商数据，
    // 保证“被催的是哪个工厂”一定显示，不依赖采购登录名是否恰好等于被催采购员。
    // 同一SKU被计划、运营分别催更，采购端应统计为多次。
    const nagFactoryCount = {};
    const nagFactorySkus = {};
    Object.entries(nags).forEach(([k, n]) => {
      const recDate = n.ts ? Store._dateKeyOf(n.ts) : n.date;
      if (recDate !== today) return;
      // 优先用值里的字段，旧数据兜底按 key 解析（兼容 sku||buyer 两段 / 历史 role||sku||buyer 三段）
      const parts = k.split(Store._nagSep);
      const channelSku = n.channelSku || (parts.length >= 2 ? parts[parts.length - 2] : parts[0]);
      const buyer = n.buyer || parts[parts.length - 1];
      const role = n.role || (parts.length >= 3 ? parts[0] : 'unknown');
      if (!channelSku || !buyer) return;
      // 采购工作台只统计"当前采购员"被催的工厂；管理员看全部
      if (!this.isAdmin && !buyerExact(buyer, this.userName)) return;
      const factories = [...new Set(allSupplier.filter(r => normalizeText(r.channelSku) === normalizeText(channelSku)).map(r => String(r.supplier || '').trim()).filter(Boolean))];
      factories.forEach(fac => {
        if (!nagFactorySkus[fac]) nagFactorySkus[fac] = new Set();
        const dedupeKey = channelSku + '|' + role;
        if (!nagFactorySkus[fac].has(dedupeKey)) {
          nagFactorySkus[fac].add(dedupeKey);
          nagFactoryCount[fac] = (nagFactoryCount[fac] || 0) + 1;
        }
      });
    });

    // 2) 统计交期未填工厂（按工厂统计SKU数）
    const unfilledByFactory = {};
    myData.forEach(r => {
      const fac = String(r.supplier || '').trim();
      if (!fac) return;
      const allEmpty = !r.sepDeliveryDate && !r.octDeliveryDate;
      if (allEmpty) unfilledByFactory[fac] = (unfilledByFactory[fac] || 0) + 1;
    });

    // 右上角汇总框
    const nagCountEl = $('#factory-nag-count');
    const unfilledCountEl = $('#factory-unfilled-count');
    if (nagCountEl) nagCountEl.textContent = String(Object.keys(nagFactoryCount).length);
    if (unfilledCountEl) unfilledCountEl.textContent = String(Object.keys(unfilledByFactory).length);

    // 下方只显示被催过的工厂 chip（仅供应商编号+次数）
    const factories = Object.keys(nagFactoryCount);
    if (factories.length === 0) {
      $('#purchase-factory-stats').innerHTML = '<span style="color:var(--text-muted);font-size:13px;padding:6px 14px">今日暂无被催工厂</span>';
      return;
    }
    const activeFactory = this.factoryFilter || '';
    const html = factories.sort((a, b) => nagFactoryCount[b] - nagFactoryCount[a]).map(f => {
      const count = nagFactoryCount[f];
      const isActive = activeFactory === f;
      const code = escapeHtml(f);
      return `<button class="factory-chip ${isActive ? 'active' : ''}" onclick="PurchaseUI.toggleFactoryFilter('${code.replace(/'/g, "\\'")}')" title="工厂编号：${code}\n今日被催 ${count} 次，点击筛选">
        <span class="factory-chip-code">${code}</span>
        <span class="factory-chip-badge danger">${count}</span>
      </button>`;
    }).join('');
    $('#purchase-factory-stats').innerHTML = html;
  },

  // 点击工厂：切换筛选（再点一次取消）
  toggleFactoryFilter(factoryName) {
    if (this.factoryFilter === factoryName) {
      this.factoryFilter = null;
    } else {
      this.factoryFilter = factoryName;
    }
    this.currentPage = 0;
    this.renderSupplier();
  },

  // ===== 导出用户上传的原始供应商追踪表（全部人：管理员导出全部，采购员仅自己；用 _raw 还原上传时的原始列） =====
  async exportSupplier() {
    await ensureXLSX();
    const all = Store.getData('supplier') || [];
    if (!all.length) { showToast('无数据可导出', 'error'); return; }
    // 还原"原始上传的供应商追踪表"：不过滤当前表格筛选，且用 _raw 原始列/值，未合并发货明细
    const data = this.isAdmin ? all : all.filter(r => buyerExact(r.buyer, this.userName));
    if (!data.length) { showToast('无数据可导出', 'error'); return; }
    const rawLike = data.filter(r => r && r._raw && Object.keys(r._raw).length);
    let headers, rows;
    if (rawLike.length === data.length) {
      // 按首次出现顺序收集上传时的原始列名，还原原始表结构
      const seen = [];
      data.forEach(r => { for (const k in r._raw) { if (!seen.includes(k)) seen.push(k); } });
      headers = seen;
      rows = data.map(r => headers.map(h => r._raw[h] != null ? r._raw[h] : ''));
    } else {
      // 兜底：部分行没有 _raw，回退到采购主表列定义
      const cols = COLS.supplier;
      headers = cols.map(c => c.l);
      rows = data.map(r => cols.map(c => {
        if (c.f === 'displayName') return r.displayName || r['ns名称'] || r['NS名称'] || '';
        if (c.html) return r[c.filterField] != null ? r[c.filterField] : '';
        const v = r[c.f];
        return v != null ? v : '';
      }));
    }
    const aoa = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map(() => ({ wch: 16 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '供应商追踪');
    xlsxWriteFile(wb, '供应商追踪_' + (this.isAdmin ? '全部' : this.userName) + '_' + new Date().toISOString().slice(0, 10) + '.xlsx');
    Store.addHistory({ user: this.userName, role: 'purchase', action: '导出原始供应商追踪', detail: data.length + ' 条' });
    showToast('已导出原始供应商追踪 ' + data.length + ' 条');
  },

  // ===== 采购页导出：直出用户上传的供应商追踪源文件（不做任何合并/富化/去重，行数=上传行数） =====
  // 采购页导出：导出“跟踪表视图”（与页面主表一致，含 merge 修复不再丢行）
  async exportPurchaseTracking() {
    await ensureXLSX();
    const data = this.getMyRichData();
    if (!data.length) { showToast('无数据可导出', 'error'); return; }
    const cols = PURCHASE_TRACKING_EXPORT_COLS;
    const headers = cols.map(c => c.l);
    const aoa = [headers];
    data.forEach(r => {
      aoa.push(cols.map(c => {
        let v = r[c.f];
        if (c.f === 'displayName') v = v || r['ns名称'] || r['NS名称'] || '';
        if (v === undefined || v === null) return '';
        if (typeof v === 'string' && v.includes('<')) {
          const tmp = document.createElement('div');
          tmp.innerHTML = v;
          v = tmp.textContent || tmp.innerText || '';
        }
        return v;
      }));
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map(() => ({ wch: 16 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '采购跟踪表');
    xlsxWriteFile(wb, '采购跟踪表_' + this.userName + '_' + new Date().toISOString().slice(0, 10) + '.xlsx');
    Store.addHistory({ user: this.userName, role: 'purchase', action: '导出采购跟踪表', detail: data.length + ' 条' });
    showToast('已导出采购跟踪表 ' + data.length + ' 条');
  },

  goToPage(page) { this.currentPage = page; this.renderSupplier(); },

  // 判断需补订单某列是否为数值列（按列名或采样值）
  _replenishIsNumericCol(col, rows) {
    const lower = col.toLowerCase();
    // 月份/时间类字段即使值是纯数字，也应按多选筛选处理，方便勾选和搜索
    if (lower.includes('月份') || lower.includes('month') || lower.includes('年月')) return false;
    // 工厂库存（上传文件自带列）是数值
    if (col === '工厂库存') return true;
    // 供应商列即使值看起来像数字（如 "95"），也按多选筛选处理（与渠道筛选一致）
    if ((lower.includes('供应商') || lower.includes('supplier')) && !/库存|交期|状态|数量/.test(lower)) return false;
    const numericNames = ['数量', 'qty', 'quantity', '下单数量', 'orderqty', 'order_qty', '金额', 'price'];
    if (numericNames.some(n => lower.includes(n))) return true;
    let sample = [];
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const r = rows[i];
      const v = r._raw ? r._raw[col] : r[normalizeText(col)];
      if (v !== '' && v !== null && v !== undefined) sample.push(v);
    }
    if (sample.length === 0) return false;
    return sample.every(v => !isNaN(parseFloat(String(v).replace(/,/g, ''))));
  },

  _replenishGetCellValue(row, col) {
    return row._raw ? row._raw[col] : (row[normalizeText(col)] ?? '');
  },

  // 工厂库存列仅在上传文件(需补订单.xlsx)自带该列时显示，固定插在「补单月份」之后（无该列则不显示，不再做取消订单表聚合兜底）
  _replenishInsertFactoryStockCol(cols) {
    if (!cols.includes('工厂库存')) return cols;
    const next = cols.filter(c => c !== '工厂库存');
    const idx = next.findIndex(c => String(c).includes('补单月份'));
    next.splice(idx === -1 ? next.length : idx + 1, 0, '工厂库存');
    return next;
  },

  _replenishToNum(v) {
    const s = String(v == null ? '' : v).replace(/,/g, '').trim();
    const n = parseFloat(s);
    return isNaN(n) ? null : n;
  },

  _replenishMatchesNumeric(rowVal, filter) {
    if (!filter || filter.op === 'all') return true;
    const a = this._replenishToNum(rowVal);
    if (a === null) return false;
    const v1 = parseFloat(filter.v1);
    if (isNaN(v1)) return false;
    switch (filter.op) {
      case 'eq': return a === v1;
      case 'neq': return a !== v1;
      case 'gt': return a > v1;
      case 'lt': return a < v1;
      case 'gte': return a >= v1;
      case 'lte': return a <= v1;
      case 'between': {
        const v2 = parseFloat(filter.v2);
        if (isNaN(v2)) return false;
        return Math.min(v1, v2) <= a && a <= Math.max(v1, v2);
      }
      default: return true;
    }
  },

  // SKU 搜索防抖（需补订单顶部搜索框）
  _replenishSearchTimer: null,
  onReplenishSearchInput() {
    if (this._replenishSearchTimer) clearTimeout(this._replenishSearchTimer);
    this._replenishSearchTimer = setTimeout(() => { this.renderReplenish(); }, 120);
  },

  clearReplenishSearch() {
    const input = $('#purchase-replenish-search-sku');
    if (input) input.value = '';
    this.skuBatchSet = new Set();
    this.renderReplenish();
  },

  renderReplenish() {
    const all = Store.getData('replenish');
    // 按采购员名筛选；管理员看全部
    // 非管理员只看自己名下的行；名下无数据时结果为空（不回退全量，避免权限逃逸）
    let filtered = all;
    if (!this.isAdmin) {
      filtered = all.filter(r => buyerExact(r.buyer, this.userName));
    }

    // 获取列定义（从第一行的_raw对象）
    let displayCols = [];
    if (filtered.length > 0) {
      const rawKeys = filtered[0]._raw ? Object.keys(filtered[0]._raw) : Object.keys(filtered[0]).filter(k => !k.startsWith('_'));
      displayCols = rawKeys.filter(k => k && !k.startsWith('_'));
    }
    // 工厂库存列：仅当上传文件自带该列时显示，固定插在「补单月份」之后（直接显示文件原值，不做聚合兜底）
    displayCols = this._replenishInsertFactoryStockCol(displayCols);

    // 顶部 SKU 搜索：优先匹配列名含"渠道SKU/SKU/sku"的列，否则匹配任意列
    const skuQ = ($('#purchase-replenish-search-sku')?.value || '').trim();
    if (skuQ && displayCols.length > 0) {
      const skuCols = displayCols.filter(c => /渠道sku|sku|SKU|渠道SKU|渠道Sku/i.test(c));
      const targetCols = skuCols.length > 0 ? skuCols : displayCols;
      const term = normalizeText(skuQ);
      filtered = filtered.filter(r => targetCols.some(c => normalizeText(String(this._replenishGetCellValue(r, c) || '')).includes(term)));
    }

    // 批量 SKU 搜索（或关系，精确匹配）
    if (this.skuBatchSet && this.skuBatchSet.size > 0 && displayCols.length > 0) {
      const skuCols = displayCols.filter(c => /渠道sku|sku|SKU|渠道SKU|渠道Sku/i.test(c));
      const targetCols = skuCols.length > 0 ? skuCols : displayCols;
      filtered = filtered.filter(r => targetCols.some(c => this.skuBatchSet.has(normalizeText(String(this._replenishGetCellValue(r, c) || '')))));
    }

    // 应用列筛选（支持多选 Set 与数值 {op,v1,v2}）
    Object.entries(this.replenishFilters).forEach(([col, val]) => {
      if (!val || !displayCols.includes(col)) return;
      if (val instanceof Set) {
        if (val.size > 0) {
          filtered = filtered.filter(r => {
            const rawVal = String(this._replenishGetCellValue(r, col) || '');
            return val.has(rawVal);
          });
        }
      } else if (typeof val === 'object' && val.op) {
        if (val.op !== 'all') {
          filtered = filtered.filter(r => {
            const rawVal = this._replenishGetCellValue(r, col);
            return this._replenishMatchesNumeric(rawVal, val);
          });
        }
      }
    });

    this.replenishFilteredData = filtered;
    this.replenishPage = Math.min(this.replenishPage, Math.ceil(filtered.length / PAGE_SIZE) - 1);
    if (this.replenishPage < 0) this.replenishPage = 0;

    if (filtered.length === 0) {
      $('#purchase-replenish-table').innerHTML = '<p style="padding:20px;color:var(--text-muted)">暂无数据</p>';
      renderPagination('purchase-replenish-pagination', 0, 0, 'PurchaseUI.goToReplenishPage');
      return;
    }

    // 渲染表格，表头加 ▼ 筛选按钮；渠道SKU/SKU 列的筛选已放到顶部搜索框，表头不再显示 ▼
    const colTypes = {};
    displayCols.forEach(col => { colTypes[col] = this._replenishIsNumericCol(col, filtered) ? 'numeric' : 'multi'; });
    const pageData = getPageData(filtered, this.replenishPage);
    let html = '<div class="table-scroll"><table class="data-table"><thead><tr>';
    displayCols.forEach(col => {
      const type = colTypes[col];
      const isSkuCol = /渠道sku|sku|SKU|渠道SKU|渠道Sku/i.test(col);
      const filterBtn = isSkuCol ? '' : `<button type="button" class="col-filter-btn" title="${type === 'numeric' ? '数字筛选' : '多选筛选'}" data-action="replenish-filter" data-col="${escapeHtml(col)}" data-type="${type}" data-header-filter="replenish-${escapeHtml(col)}">▼</button>`;
      html += `<th><div class="th-with-filter"><span class="th-label">${escapeHtml(col)}</span>${filterBtn}</div></th>`;
    });
    html += '</tr></thead><tbody>';
    pageData.forEach((row) => {
      html += '<tr>';
      displayCols.forEach(col => {
        const val = this._replenishGetCellValue(row, col);
        html += `<td title="${escapeHtml(val)}">${escapeHtml(val)}</td>`;
      });
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    setTableHTML('purchase-replenish-table', html);
    renderPagination('purchase-replenish-pagination', filtered.length, this.replenishPage, 'PurchaseUI.goToReplenishPage');
    // 更新已筛选按钮高亮
    displayCols.forEach(col => {
      if (/渠道sku|sku|SKU|渠道SKU|渠道Sku/i.test(col)) return;
      const val = this.replenishFilters[col];
      const active = (val instanceof Set && val.size > 0) || (val && typeof val === 'object' && val.op && val.op !== 'all');
      const btn = document.querySelector(`button[data-header-filter="replenish-${escapeHtml(col)}"]`);
      if (btn) {
        if (active) btn.classList.add('col-filter-active');
        else btn.classList.remove('col-filter-active');
      }
    });
  },

  openReplenishFilter(btn, col, type, event) {
    const ev = event || (typeof window !== 'undefined' && window.event);
    if (ev && ev.stopPropagation) { try { ev.stopPropagation(); } catch (_) {} }
    if (ev && ev.preventDefault) { try { ev.preventDefault(); } catch (_) {} }
    if (!col) {
      col = btn.getAttribute('data-col');
      type = btn.getAttribute('data-type');
    }
    if (type === 'numeric') this._replenishOpenNumericPanel(btn, col);
    else this._replenishOpenMultiPanel(btn, col);
  },

  _replenishClosePanel(col) {
    const panel = document.getElementById('replenish-' + col + '-panel');
    if (panel) panel.style.display = 'none';
  },

  _replenishOpenMultiPanel(btn, col) {
    const data = this.replenishFilteredData.length > 0 ? this.replenishFilteredData : Store.getData('replenish');
    const values = [...new Set(data.map(r => String(this._replenishGetCellValue(r, col) || '')).filter(Boolean))].sort();
    console.log('[replenishFilter] 列名=', col, '唯一值=', values.slice(0, 20), '总行数=', data.length);
    const selected = this.replenishFilters[col];
    const allChecked = !(selected instanceof Set) || selected.size === 0;
    const panelId = 'replenish-' + col + '-panel';
    let panel = document.getElementById(panelId);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = panelId;
      panel.className = 'excel-filter-panel';
      panel.style.display = 'none';
      panel.setAttribute('onclick', 'event.stopPropagation()');
      document.body.appendChild(panel);
    }
    panel.innerHTML = `
      <div class="excel-filter-header"><span>${escapeHtml(col)} 筛选</span><button type="button" class="btn-sm" onclick="event.stopPropagation(); PurchaseUI.clearReplenishFilter('${escapeHtml(col)}')">清空</button></div>
      <div class="excel-filter-search">
        <input type="text" id="replenish-${escapeHtml(col)}-search" placeholder="搜索选项…" autocomplete="off">
      </div>
      <div class="excel-filter-checklist" id="replenish-${escapeHtml(col)}-list">
        <label class="excel-filter-all"><input type="checkbox" data-action="all" ${allChecked ? 'checked' : ''}> 全部</label>
        ${values.map(v => {
          const checked = (selected instanceof Set && selected.has(v)) ? 'checked' : '';
          return `<label><input type="checkbox" value="${escapeHtml(v)}" ${checked}> ${escapeHtml(v)}</label>`;
        }).join('')}
      </div>
      <div class="excel-filter-actions"><button type="button" class="btn-primary btn-sm" onclick="event.stopPropagation(); PurchaseUI._replenishClosePanel('${escapeHtml(col)}')">确定</button></div>
    `;
    const allCb = panel.querySelector('input[data-action="all"]');
    const cbs = panel.querySelectorAll(`#replenish-${escapeHtml(col)}-list input[type="checkbox"]:not([data-action="all"])`);
    allCb.addEventListener('change', () => {
      this.replenishFilters[col] = new Set();
      cbs.forEach(cb => cb.checked = false);
      this.renderReplenish();
    });
    cbs.forEach(cb => {
      cb.addEventListener('change', () => {
        const set = new Set(selected instanceof Set ? selected : []);
        if (cb.checked) set.add(cb.value); else set.delete(cb.value);
        this.replenishFilters[col] = set;
        allCb.checked = set.size === 0;
        this.renderReplenish();
      });
    });
    const searchInput = panel.querySelector(`#replenish-${escapeHtml(col)}-search`);
    if (searchInput) searchInput.addEventListener('input', () => this._replenishFilterPanelOptions(col, searchInput.value));
    this._replenishShowPanel(panel, btn);
  },

  _replenishFilterPanelOptions(col, q) {
    const list = document.getElementById('replenish-' + col + '-list');
    if (!list) return;
    const term = (q || '').trim().toLowerCase();
    list.querySelectorAll('label').forEach(lbl => {
      const txt = (lbl.textContent || '').toLowerCase();
      lbl.style.display = (!term || txt.includes(term)) ? '' : 'none';
    });
  },

  _replenishOpenNumericPanel(btn, col) {
    const panelId = 'replenish-' + col + '-panel';
    let panel = document.getElementById(panelId);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = panelId;
      panel.className = 'excel-filter-panel';
      panel.style.display = 'none';
      panel.setAttribute('onclick', 'event.stopPropagation()');
      document.body.appendChild(panel);
    }
    const current = this.replenishFilters[col] || { op: 'all', v1: '', v2: '' };
    const html = buildNumericFilterHtml(
      'replenish', col,
      'PurchaseUI._replenishSetNumericOp',
      'PurchaseUI._replenishApplyNumericFilter',
      "PurchaseUI.clearReplenishFilter('" + col + "')",
      current.op, current.v1, current.v2
    );
    panel.innerHTML = html;
    panel.dataset.op = current.op || 'all';
    this._replenishShowPanel(panel, btn);
  },

  _replenishShowPanel(panel, btn) {
    fitFilterPanel(panel, btn);
    panel.onmouseleave = () => { panel.style.display = 'none'; panel.onmouseleave = null; };
  },

  _replenishSetNumericOp(col, op) {
    const panel = document.getElementById('replenish-' + col + '-panel');
    if (panel) {
      panel.dataset.op = op;
      panel.querySelectorAll('.nf-op-btn').forEach(b => b.classList.toggle('active', b.dataset.op === op));
    }
    const inputs = document.getElementById('replenish-' + col + '-inputs');
    const v2 = document.getElementById('replenish-' + col + '-v2');
    const and = document.getElementById('replenish-' + col + '-and');
    if (inputs) inputs.style.display = op === 'all' ? 'none' : 'flex';
    if (v2) v2.style.display = op === 'between' ? 'inline-block' : 'none';
    if (and) and.style.display = op === 'between' ? 'inline' : 'none';
    if (op === 'all') this._replenishApplyNumericFilter(col);
  },

  _replenishApplyNumericFilter(col) {
    const panel = document.getElementById('replenish-' + col + '-panel');
    let op = panel?.dataset?.op || 'all';
    const v1Raw = (document.getElementById('replenish-' + col + '-v1')?.value || '').trim();
    const v2Raw = (document.getElementById('replenish-' + col + '-v2')?.value || '').trim();
    if (op === 'all' && v1Raw !== '') op = 'eq';
    const f = op === 'all' ? null : { op, v1: v1Raw === '' ? null : parseFloat(v1Raw.replace(/,/g, '')), v2: v2Raw === '' ? null : parseFloat(v2Raw.replace(/,/g, '')) };
    this.replenishFilters[col] = f;
    if (panel) panel.style.display = 'none';
    this.renderReplenish();
  },

  setReplenishFilter(col, val) {
    this.replenishFilters[col] = val;
    this.replenishPage = 0;
    this.renderReplenish();
  },

  clearReplenishFilter(col) {
    delete this.replenishFilters[col];
    const panel = document.getElementById('replenish-' + col + '-panel');
    if (panel) {
      panel.style.display = 'none';
      panel.dataset.op = 'all';
      panel.querySelectorAll('.nf-op-btn').forEach(b => b.classList.toggle('active', b.dataset.op === 'all'));
    }
    this.renderReplenish();
  },

  clearReplenishFilters() {
    this.replenishFilters = {};
    this.replenishPage = 0;
    this.skuBatchSet = new Set();
    const input = document.getElementById('purchase-replenish-search-sku');
    if (input) input.value = '';
    document.querySelectorAll('[id^="replenish-"][id$="-panel"]').forEach(p => p.style.display = 'none');
    this.renderReplenish();
  },

  clearReplenish() {
    if (!confirm('确定清空需补订单？此操作会删除本账号可见的需补订单，且会同步到云端，不可恢复。')) return;
    const all = Store.getData('replenish');
    let remaining = [];
    if (this.isAdmin) {
      remaining = [];
    } else {
      remaining = all.filter(r => !buyerExact(r.buyer, this.userName));
    }
    Store.setData('replenish', remaining).then(() => {
      this.replenishFilters = {};
      this.replenishPage = 0;
      this.skuBatchSet = new Set();
      const input = document.getElementById('purchase-replenish-search-sku');
      if (input) input.value = '';
      document.querySelectorAll('[id^="replenish-"][id$="-panel"]').forEach(p => p.style.display = 'none');
      this.renderReplenish();
      this.renderAlerts();
      Store.addHistory({ user: this.userName, role: 'purchase', action: '清空需补订单', detail: `原 ${all.length} 条，清除 ${all.length - remaining.length} 条，剩余 ${remaining.length} 条` });
      showToast(`已清空需补订单，本次清除 ${all.length - remaining.length} 条`);
    }).catch(err => {
      console.warn('[PurchaseUI] 清空需补订单失败', err);
      showToast('清空失败，请重试', 'error');
    });
  },

  async exportReplenish() {
    await ensureXLSX();
    const data = this.replenishFilteredData;
    if (data.length === 0) { showToast('无数据可导出', 'error'); return; }
    const rawKeys = data[0]._raw ? Object.keys(data[0]._raw) : Object.keys(data[0]).filter(k => !k.startsWith('_'));
    // 与页面一致：工厂库存列仅当源数据自带时插在「补单月份」后，导出文件原值
    const cols = this._replenishInsertFactoryStockCol(rawKeys.filter(k => k && !k.startsWith('_')));
    const aoa = [cols];
    data.forEach(r => {
      aoa.push(cols.map(col => {
        const v = this._replenishGetCellValue(r, col);
        return v ?? '';
      }));
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '需补订单');
    xlsxWriteFile(wb, '需补订单_' + this.userName + '_' + new Date().toISOString().slice(0, 10) + '.xlsx');
    Store.addHistory({ user: this.userName, role: 'purchase', action: '导出需补订单', detail: data.length + ' 条' });
    showToast('已导出 ' + data.length + ' 条');
  },

  goToReplenishPage(page) { this.replenishPage = page; this.renderReplenish(); },

  renderAlerts() {
    const myData = this.getMySupplierData();
    const unfilled = myData.filter(r => !r.sepDeliveryDate && !r.octDeliveryDate);
    const replenish = Store.getData('replenish');
    const myReplenish = this.isAdmin ? replenish : replenish.filter(r => normalizeText(r.buyer) === normalizeText(this.userName));
    const filled = myData.length - unfilled.length;
    const html = `
      <div class="alert-cards">
        <div class="alert-card ${unfilled.length > 0 ? 'danger' : 'ok'}">
          <div class="alert-card-num">${unfilled.length}</div>
          <div class="alert-card-label">交期未填写</div>
        </div>
        <div class="alert-card ${myReplenish.length > 0 ? 'warn' : 'ok'}">
          <div class="alert-card-num">${myReplenish.length}</div>
          <div class="alert-card-label">需补订单</div>
        </div>
        <div class="alert-card ok">
          <div class="alert-card-num">${filled}/${myData.length}</div>
          <div class="alert-card-label">已填写</div>
        </div>
      </div>`;
    $('#purchase-alerts').innerHTML = html;
  },

  editingRow: null,
  startEdit(rowIdx, field, cell) {
    if (this.editingRow !== null) return;
    this.editingRow = rowIdx;
    const pageData = getPageData(this.filteredData, this.currentPage);
    const row = pageData[rowIdx];
    if (!row) return;
    const oldVal = row[field] || '';
    const ftype = FIELD_TYPES[field] || 'text';
    // 文本/数量/日期 不同的 input type + 提示
    let inputHtml;
    if (ftype === 'number') {
      inputHtml = `<input class="edit-input" type="number" value="${escapeHtml(oldVal)}" data-field="${field}" placeholder="数字" style="text-align:right">`;
    } else if (ftype === 'date') {
      inputHtml = `<input class="edit-input" type="text" value="${escapeHtml(oldVal)}" data-field="${field}" placeholder="填写后统一显示为 2026/8/7">`;
    } else {
      inputHtml = `<input class="edit-input" type="text" value="${escapeHtml(oldVal)}" data-field="${field}" placeholder="文本">`;
    }
    cell.innerHTML = inputHtml;
    const input = cell.querySelector('input');
    input.focus(); input.select();
    input.addEventListener('blur', () => {
      const check = validateFieldInput(field, input.value);
      if (!check.ok) {
        showToast('校验失败：' + check.msg, 'error');
        this.editingRow = null;
        this.renderSupplier();
        return;
      }
      this.saveEdit(row, field, oldVal, check.normalized);
      this.editingRow = null;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
      if (e.key === 'Escape') { cell.textContent = oldVal; this.editingRow = null; }
    });
  },

  saveEdit(row, field, oldVal, newVal) {
    const all = Store.getData('supplier');
    const idx = all.findIndex(r => r._row === row._row && normalizeText(r.channelSku) === normalizeText(row.channelSku) && normalizeText(r.supplier) === normalizeText(row.supplier));
    if (idx === -1) return;
    all[idx][field] = newVal;
    Store.setData('supplier', all);
    if (String(oldVal) !== String(newVal)) {
      Store.addHistory({ user: this.userName, role: 'purchase', action: '编辑字段', detail: `${row.channelSku}/${field}: "${oldVal}"→"${newVal}"` });
    }
    this.renderSupplier(); this.renderAlerts(); this.renderNagCount();
  },



  async batchUploadDates(file) {
    if (!file) return;
    try {
      const wb = await ExcelParser.readWorkbook(file);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = ExcelParser.getRows(sheet);
      if (rows.length < 2) { showToast('文件无数据', 'error'); return; }
      const hi = ExcelParser.detectHeaderRow(rows);
      const headers = rows[hi].map(c => normalizeText(c));

      // 用“导出列定义”建立表头->字段的映射，导出和上传使用同一份列名
      const headerToField = {};
      PURCHASE_TRACKING_EXPORT_COLS.forEach(c => { headerToField[normalizeText(c.l)] = c.f; });
      // 兜底：兼容老模板/旧列名
      const extraAliases = {
        '9月可交': 'sepDeliverable', '9月待交付箱单交期': 'sepDeliveryDate', '9月备注': 'sepRemark',
        '10月可交': 'octDeliverable', '10月待交付箱单交期': 'octDeliveryDate', '10月备注': 'octRemark',
        '11月可交': 'octDeliverable', '11月待交付箱单交期': 'octDeliveryDate', '11月备注': 'octRemark',
        '渠道sku': 'channelSku', 'sku': 'channelSku',
      };
      Object.entries(extraAliases).forEach(([h, f]) => { headerToField[normalizeText(h)] = f; });

      // 匹配列位置：SKU、供应商、采购员（采购员缺失时默认当前账号）
      const skuIdx = headers.findIndex(h => h === normalizeText('SKU') || h === normalizeText('渠道SKU') || h === normalizeText('渠道 SKU'));
      const supIdx = headers.findIndex(h => h === normalizeText('供应商'));
      const buyerIdx = headers.findIndex(h => h === normalizeText('采购员'));
      if (skuIdx === -1 || supIdx === -1) { showToast('Excel 缺少 SKU 或 供应商 列，无法匹配', 'error'); return; }

      const allSupplier = Store.getData('supplier');
      let updatedRows = 0, updatedFields = 0, skipped = 0;
      const monthForField = (f) => (f.startsWith('sep') || f.startsWith('oct')) ? M_NOW.month : 8;

      for (let i = hi + 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r.some(c => c !== '')) continue;
        const sku = String(r[skuIdx] || '').trim();
        const supplier = String(r[supIdx] || '').trim();
        const buyer = buyerIdx >= 0 ? String(r[buyerIdx] || '').trim() : this.userName;
        if (!sku || !supplier) { skipped++; continue; }

        const match = allSupplier.findIndex(s =>
          normalizeText(s.channelSku) === normalizeText(sku) &&
          normalizeText(s.supplier) === normalizeText(supplier) &&
          normalizeText(String(s.buyer || '')) === normalizeText(buyer || this.userName));
        if (match === -1) { skipped++; continue; }

        let rowChanged = false;
        headers.forEach((h, idx) => {
          const field = headerToField[h];
          if (!field) return;
          const val = r[idx];
          if (val === undefined || val === null || String(val).trim() === '') return;
          const newVal = field.endsWith('Date') ? excelDateToText(val, monthForField(field)) : val;
          if (String(allSupplier[match][field] || '') !== String(newVal || '')) {
            allSupplier[match][field] = newVal;
            updatedFields++;
            rowChanged = true;
          }
        });
        if (rowChanged) updatedRows++;
      }

      await Store.setData('supplier', allSupplier);
      // 显式 push 到云端：采购员批量填写后必须同步给其他电脑，不受“同步选择”勾选影响
      let cloudMsg = '';
      if (typeof Sync !== 'undefined' && Sync.enabled && Sync.client) {
        try {
          await Sync.push('supplier', allSupplier);
          cloudMsg = '，已同步云端';
        } catch (e) {
          console.warn('[PurchaseUI] 批量上传云端同步失败', e);
          cloudMsg = '，云端同步失败（已保留本地）';
        }
      }
      Store.addHistory({ user: this.userName, role: 'purchase', action: '批量上传交期', detail: `更新 ${updatedRows} 行 / ${updatedFields} 字段，跳过 ${skipped}` });
      this.renderSupplier(); this.renderAlerts();
      showToast(`批量更新：${updatedRows} 行${cloudMsg}`);
    } catch (err) { showToast('上传失败：' + err.message, 'error'); }
  }
};

// ===== 计划界面 =====
// ===== 通用表头多选筛选（状态/优先级/负责人/采购员等文本列）=====
// idPrefix: 'plan' / 'op'；filterDefs: [{ col, prop, field, label }]
function headerMultiSelectMixin(idPrefix, filterDefs, renderFnName, managerField) {
  const mixin = {};
  filterDefs.forEach(d => { mixin[d.prop] = new Set(); });
  mixin._multiFilterCols = filterDefs.map(d => d.col);

  mixin._hmGetSourceData = function () {
    let data = Merger.getMergedData();
    // 非管理员必须只看自己名下的数据：myData 为空时也要用空集，
    // 否则（旧写法 if (myData.length > 0) data = myData）名下无数据的账号会看到全量数据 —— 权限逃逸。
    if (!this.isAdmin && this.userName && managerField) {
      data = data.filter(r => nameMatches(r[managerField], this.userName));
    }
    return data;
  };

  mixin._hmFilterPanelOptions = function (col, q) {
    const list = document.getElementById(`${idPrefix}-${col}-list`);
    if (!list) return;
    const term = (q || '').trim().toLowerCase();
    // 搜索时始终保留“全部”选项，只过滤普通选项
    list.querySelectorAll('label:not(.excel-filter-all)').forEach(lbl => {
      const txt = (lbl.textContent || '').toLowerCase();
      lbl.style.display = (!term || txt.includes(term)) ? '' : 'none';
    });
  };

  mixin._hmUpdateHeaderState = function (col, uiName) {
    const def = filterDefs.find(d => d.col === col);
    const active = !!(def && this[def.prop] && this[def.prop].size > 0);
    const btn = document.querySelector(`button[data-header-filter="${uiName}-${col}"]`);
    if (btn) {
      if (active) btn.classList.add('col-filter-active');
      else btn.classList.remove('col-filter-active');
    }
  };

  mixin._hmClosePanel = function (col) {
    const panel = document.getElementById(`${idPrefix}-${col}-panel`);
    if (panel) panel.style.display = 'none';
  };

  mixin._hmRenderPanel = function (col) {
    const def = filterDefs.find(d => d.col === col);
    if (!def) return null;
    let data = this._hmGetSourceData();
    // 显示名称筛选选项必须与主表取值同源：主表(getDeliveryBasedData)显示名称优先取发货明细，
    // 故选项也用 getDeliveryBasedData 的 displayName（且为全量、不受权限过滤），
    // 否则选项与主表命名不一致会导致筛选大量失配、行数骤减。
    // 无 getDeliveryBasedData 的视图（如旧 OperationUI/PlanUI）回退到供应商表，保持原行为。
    if (def.field === 'displayName') {
      try {
        // PurchaseUI 有 getDeliveryBasedData，优先用它保证与主表同源；
        // OperationUI/PlanUI 没有该方法，继续用当前 data（Merger.getMergedData 的全量/权限后数据），
        // 不要回退到 Store.getData('supplier')（supplier 表 displayName 常为空，会导致选项只有“空白”）。
        const base = (typeof this.getDeliveryBasedData === 'function') ? this.getDeliveryBasedData() : data;
        data = base.map(r => ({ ...r, displayName: r.displayName || r['ns名称'] || r['NS名称'] || r.category || rowCategoryOf(r) || '' }));
      } catch (e) {}
    }
    const rawVals = data.map(r => r[def.field]);
    const hasBlank = rawVals.some(v => v == null || String(v).trim() === '');
    const values = [...new Set(rawVals.filter(v => v != null && String(v).trim() !== '').map(v => String(v).trim()))].sort();
    const selected = this[def.prop] || new Set();
    const allChecked = selected.size === 0;
    const panelId = `${idPrefix}-${col}-panel`;
    let panel = document.getElementById(panelId);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = panelId;
      panel.className = 'excel-filter-panel';
      panel.style.display = 'none';
      panel.setAttribute('onclick', 'event.stopPropagation()');
      document.body.appendChild(panel);
    }
    const listId = `${idPrefix}-${col}-list`;
    const uiName = ({ plan: 'PlanUI', op: 'OperationUI', purchase: 'PurchaseUI' })[idPrefix] || idPrefix;
    panel.innerHTML = `
      <div class="excel-filter-header"><span>${escapeHtml(def.label)} 筛选</span><button type="button" class="btn-sm" onclick="event.stopPropagation(); ${uiName}.clearMultiFilter('${col}')">清空</button></div>
      <div class="excel-filter-search">
        <input type="text" id="${idPrefix}-${col}-search" placeholder="搜索选项…" autocomplete="off">
      </div>
      <div class="excel-filter-checklist" id="${listId}">
        <label class="excel-filter-all"><input type="checkbox" data-action="all" ${allChecked ? 'checked' : ''}> 全部</label>
        ${hasBlank ? `<label><input type="checkbox" value="__BLANK__" ${selected.has('__BLANK__') ? 'checked' : ''}> <span class="excel-filter-blank">（空白/未填写）</span></label>` : ''}
        ${values.map(v => {
          const checked = selected.has(v) ? 'checked' : '';
          return `<label><input type="checkbox" value="${escapeHtml(v)}" ${checked}> ${escapeHtml(v)}</label>`;
        }).join('')}
      </div>
      <div class="excel-filter-actions"><button type="button" class="btn-primary btn-sm" onclick="event.stopPropagation(); ${uiName}._hmClosePanel('${col}')">确定</button></div>
    `;
    const searchInput = panel.querySelector(`#${idPrefix}-${col}-search`);
    if (searchInput) searchInput.addEventListener('input', () => this._hmFilterPanelOptions(col, searchInput.value));
    const allCb = panel.querySelector('input[data-action="all"]');
    const cbs = panel.querySelectorAll(`#${listId} input[type="checkbox"]:not([data-action="all"])`);
    allCb.addEventListener('change', () => {
      this[def.prop] = new Set();
      cbs.forEach(cb => cb.checked = false);
      this[renderFnName]();
      this._hmUpdateHeaderState(col, uiName);
    });
    cbs.forEach(cb => {
      cb.addEventListener('change', () => {
        const set = new Set(this[def.prop]);
        if (cb.checked) set.add(cb.value); else set.delete(cb.value);
        this[def.prop] = set;
        allCb.checked = set.size === 0;
        this[renderFnName]();
        this._hmUpdateHeaderState(col, uiName);
      });
    });
    return panel;
  };

  mixin.openMultiFilterPanel = function (btn, col) {
    const panel = this._hmRenderPanel(col);
    if (!panel) return;
    fitFilterPanel(panel, btn);
    // 鼠标移开弹框自动消失；但如果搜索框正在输入（有焦点），则不关闭，避免打断输入
    panel.onmouseleave = () => {
      const search = document.getElementById(`${idPrefix}-${col}-search`);
      if (search && search === document.activeElement) return;
      panel.style.display = 'none'; panel.onmouseleave = null;
    };
  };

  mixin.applyMultiFilters = function (data) {
    filterDefs.forEach(d => {
      const selected = this[d.prop];
      if (selected && selected.size > 0) {
        const set = new Set(selected);
        const wantBlank = set.has('__BLANK__');
        set.delete('__BLANK__');
        data = data.filter(r => {
          const raw = r[d.field];
          const isBlank = raw == null || String(raw).trim() === '';
          if (isBlank) return wantBlank;
          // 只选了“空白”时，非空白行应排除；同时选项值与数据值均用原始文本比较（避免 escapeHtml 导致 &<>" 不匹配）
          if (set.size === 0) return false;
          return set.has(String(raw).trim());
        });
      }
    });
    return data;
  };

  mixin.clearMultiFilter = function (col) {
    const def = filterDefs.find(d => d.col === col);
    if (def) this[def.prop] = new Set();
    this._hmClosePanel(col);
    this[renderFnName]();
    const uiName = ({ plan: 'PlanUI', op: 'OperationUI', purchase: 'PurchaseUI' })[idPrefix] || idPrefix;
    this._hmUpdateHeaderState(col, uiName);
  };

  mixin.clearAllMultiFilters = function () {
    filterDefs.forEach(d => this[d.prop] = new Set());
    this[renderFnName]();
  };

  return mixin;
}

// ===== 通用 Excel 数值筛选（计划/运营复用，采购页逻辑同构）=====
// idPrefix: 元素 id 前缀（'plan' / 'op'）；filterDefs: 筛选列定义；renderFnName: 应用后重渲染的方法名
// 统一的数字筛选面板 HTML（主表格与需补订单共用）：分段式运算符 + 数字输入框
// opHandler/applyHandler/clearHandler 为可点击时调用的函数名片段（如 'PlanUI.setFilterOp'）
function buildNumericFilterHtml(prefix, which, opHandler, applyHandler, clearHandler, currentOp, v1, v2, isDate) {
  const ops = isDate
    ? [['all', '全部'], ['gt', '晚于'], ['lt', '早于'], ['eq', '等于'], ['between', '介于']]
    : [['all', '全部'], ['gt', '大于'], ['lt', '小于'], ['eq', '等于'], ['between', '介于']];
  const opBtns = ops.map(([op, label]) =>
    `<button type="button" class="nf-op-btn${op === currentOp ? ' active' : ''}" data-op="${op}" onclick="${opHandler}('${which}','${op}')">${label}</button>`
  ).join('');
  const showInputs = currentOp && currentOp !== 'all';
  const showBetween = currentOp === 'between';
  return ''
    + `<div class="nf-op-group" id="${prefix}-${which}-ops">${opBtns}</div>`
    + `<div class="nf-inputs" id="${prefix}-${which}-inputs" style="display:${showInputs ? 'flex' : 'none'}">`
    +   `<input type="${isDate ? 'date' : 'number'}" id="${prefix}-${which}-v1" class="nf-input${isDate ? ' nf-date' : ''}"${isDate ? '' : ' placeholder="输入数值"'} value="${v1 != null ? v1 : ''}" onkeydown="if(event.key==='Enter'){event.preventDefault();event.stopPropagation();${applyHandler}('${which}');}">`
    +   `<span class="nf-and" id="${prefix}-${which}-and" style="display:${showBetween ? 'inline' : 'none'}">至</span>`
    +   `<input type="${isDate ? 'date' : 'number'}" id="${prefix}-${which}-v2" class="nf-input${isDate ? ' nf-date' : ''}"${isDate ? '' : ' placeholder="输入数值"'} value="${v2 != null ? v2 : ''}" style="display:${showBetween ? 'inline-block' : 'none'}" onkeydown="if(event.key==='Enter'){event.preventDefault();event.stopPropagation();${applyHandler}('${which}');}">`
    + `</div>`
    + `<div class="nf-actions">`
    +   `<button type="button" class="btn-sm nf-clear" onclick="${clearHandler}">清空</button>`
    +   `<button type="button" class="btn-primary btn-sm" onclick="${applyHandler}('${which}')">确定</button>`
    + `</div>`;
}

function numericFilterMixin(idPrefix, filterDefs, renderFnName) {
  const mixin = {};
  filterDefs.forEach(d => { mixin[d.prop] = null; });
  mixin._numericFilterCols = filterDefs.map(d => d.col);

  mixin._nfToNum = function (v) {
    const s = String(v == null ? '' : v).replace(/,/g, '').trim();
    const n = parseFloat(s);
    return isNaN(n) ? null : n;
  };
  mixin._nfMatches = function (rowVal, filter, isDate) {
    if (!filter || filter.op === 'all') return true;
    // v351：日期列按 yyyy-mm-dd 字符串比较（字典序即时间序），空白日期不参与筛选；
    // 区间允许只填一端（如「晚于 2027-01-01」或「介于 2027-01-01 至 空」）
    if (isDate) {
      const s = String(rowVal == null ? '' : rowVal).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
      const v1 = filter.v1 || '', v2 = filter.v2 || '';
      switch (filter.op) {
        case 'eq': return !!v1 && s === v1;
        case 'gt': return !!v1 && s > v1;
        case 'lt': return !!v1 && s < v1;
        case 'between': {
          if (!v1 && !v2) return true;
          const lo = v1 || '0000-00-00', hi = v2 || '9999-99-99';
          return s >= (lo <= hi ? lo : hi) && s <= (lo <= hi ? hi : lo);
        }
        default: return true;
      }
    }
    const a = this._nfToNum(rowVal);
    if (a === null) return false;
    const v1 = parseFloat(filter.v1);
    if (isNaN(v1)) return false;
    switch (filter.op) {
      case 'eq': return a === v1;
      case 'neq': return a !== v1;
      case 'gt': return a > v1;
      case 'lt': return a < v1;
      case 'gte': return a >= v1;
      case 'lte': return a <= v1;
      case 'between': {
        const v2 = parseFloat(filter.v2);
        if (isNaN(v2)) return false;
        return Math.min(v1, v2) <= a && a <= Math.max(v1, v2);
      }
      default: return true;
    }
  };
  // 在已有的文本/下拉筛选链之后调用，返回数值筛选后的数据
  mixin.applyNumericFilters = function (data) {
    filterDefs.forEach(d => {
      const flt = this[d.prop];
      if (flt && flt.op !== 'all') data = data.filter(r => {
        // v388：百分比列（售后率）先把源值统一成百分数（0.044 / 4.4 → 4.4）再比较，空值不参与筛选
        if (d.type === 'pct') {
          const raw = r[d.field];
          if (raw === '' || raw == null) return false;
          return this._nfMatches(String(fcRateNum(raw)), flt, false);
        }
        return this._nfMatches(r[d.field], flt, d.type === 'date');
      });
    });
    return data;
  };
  // 自动创建数值筛选面板（若不存在）：让表头 ▼ 在缺少预置 HTML 面板时也能正常工作，
  // 彻底消除“点表头筛选没反应”的问题（如采购页 202609/09/10目标、9月现货箱单 等未预置面板的列）。
  mixin.ensureFilterPanel = function (which) {
    const panelId = idPrefix + '-' + which + '-panel';
    let panel = document.getElementById(panelId);
    const def = filterDefs.find(d => d.col === which);
    if (!def) return null;
    const uiName = ({ plan: 'PlanUI', op: 'OperationUI', purchase: 'PurchaseUI' })[idPrefix] || idPrefix;
    const current = this[def.prop] || { op: 'all' };
    const html = buildNumericFilterHtml(
      idPrefix, which,
      uiName + '.setFilterOp',
      uiName + '.applyFilter',
      uiName + ".clearFilter('" + which + "')",
      current.op, current.v1, current.v2, def.type === 'date'
    );
    if (panel) {
      if (def.type === 'date') panel.style.minWidth = '380px';
      // 关键修复：如果 index.html 里还残留旧版预置面板（如下拉菜单式"等于(E)..."），
      // 直接替换成统一的新按钮式 HTML，让计划/运营页和采购页完全一致。
      panel.innerHTML = html;
      panel.dataset.op = current.op;
      if (def.type === 'pct') panel.querySelectorAll('.nf-input').forEach(el => { el.placeholder = '如 5 表示 5%'; });
      return panel;
    }
    panel = document.createElement('div');
    panel.id = panelId;
    panel.className = 'excel-filter-panel';
    panel.style.display = 'none';
    panel.setAttribute('onclick', 'event.stopPropagation()');
    if (def.type === 'date') panel.style.minWidth = '380px';
    panel.innerHTML = html;
    panel.dataset.op = current.op;
    if (def.type === 'pct') panel.querySelectorAll('.nf-input').forEach(el => { el.placeholder = '如 5 表示 5%'; });
    document.body.appendChild(panel);
    return panel;
  };
  mixin.toggleFilterPanel = function (which) {
    const panel = this.ensureFilterPanel(which);
    if (!panel) return;
    const willOpen = panel.style.display === 'none';
    document.querySelectorAll('.excel-filter-panel').forEach(p => p.style.display = 'none');
    if (willOpen) {
      panel.style.display = 'block';
      const def = filterDefs.find(d => d.col === which);
      const filter = def ? this[def.prop] : null;
      const op = filter ? filter.op : 'all';
      if (filter) {
        this._nfSetInputs(which, op);
        const v1 = document.getElementById(idPrefix + '-' + which + '-v1');
        const v2 = document.getElementById(idPrefix + '-' + which + '-v2');
        if (v1) v1.value = filter.v1 ?? '';
        if (v2) v2.value = filter.v2 ?? '';
      } else {
        this._nfSetInputs(which, 'all');
      }
      panel.querySelectorAll('.nf-op-btn').forEach(b => b.classList.toggle('active', b.dataset.op === op));
    }
  };
  mixin.setFilterOp = function (which, op) {
    const panel = document.getElementById(idPrefix + '-' + which + '-panel');
    if (panel) {
      panel.dataset.op = op;
      panel.querySelectorAll('.nf-op-btn').forEach(b => b.classList.toggle('active', b.dataset.op === op));
    }
    this._nfSetInputs(which, op);
    if (op === 'all') this.applyFilter(which);
  };
  mixin._nfSetInputs = function (which, op) {
    const inputsWrap = document.getElementById(idPrefix + '-' + which + '-inputs');
    const v1 = document.getElementById(idPrefix + '-' + which + '-v1');
    const v2 = document.getElementById(idPrefix + '-' + which + '-v2');
    const and = document.getElementById(idPrefix + '-' + which + '-and');
    if (!inputsWrap) return;
    inputsWrap.style.display = op === 'all' ? 'none' : 'flex';
    if (v2) v2.style.display = op === 'between' ? 'inline-block' : 'none';
    if (and) and.style.display = op === 'between' ? 'inline' : 'none';
    if (v1) v1.focus();
  };
  mixin.applyFilter = function (which) {
    const panel = document.getElementById(idPrefix + '-' + which + '-panel');
    let op = panel?.dataset?.op || 'all';
    const v1Raw = (document.getElementById(idPrefix + '-' + which + '-v1')?.value || '').trim();
    const v2Raw = (document.getElementById(idPrefix + '-' + which + '-v2')?.value || '').trim();
    // 容错：用户只填了数值却没选运算符时，默认按“等于”处理，避免点击确定后“没反应”
    if (op === 'all' && v1Raw !== '') op = 'eq';
    const def = filterDefs.find(d => d.col === which);
    const isDate = !!(def && def.type === 'date');
    const f = op === 'all' ? null : {
      op,
      v1: v1Raw === '' ? null : (isDate ? v1Raw : parseFloat(v1Raw.replace(/,/g, ''))),
      v2: v2Raw === '' ? null : (isDate ? v2Raw : parseFloat(v2Raw.replace(/,/g, '')))
    };
    if (def) this[def.prop] = f;
    if (panel) panel.style.display = 'none';
    this[renderFnName]();
  };
  mixin.clearFilter = function (which) {
    const def = filterDefs.find(d => d.col === which);
    if (def) this[def.prop] = null;
    const panel = document.getElementById(idPrefix + '-' + which + '-panel');
    if (panel) {
      panel.style.display = 'none';
      panel.dataset.op = 'all';
      panel.querySelectorAll('.nf-op-btn').forEach(b => b.classList.toggle('active', b.dataset.op === 'all'));
    }
    this[renderFnName]();
  };
  mixin.renderFilterStates = function () {
    const labelMap = { all: '全部', eq: '等于', neq: '不等于', gt: '大于', lt: '小于', gte: '大于等于', lte: '小于等于', between: '介于' };
    const fmt = f => {
      if (!f || f.op === 'all') return '全部';
      const sym = labelMap[f.op] || f.op;
      if (f.op === 'between') return sym + ' ' + (f.v1 ?? '') + '~' + (f.v2 ?? '');
      return sym + ' ' + (f.v1 ?? '');
    };
    filterDefs.forEach(d => {
      const el = document.getElementById(idPrefix + '-' + d.col + '-state');
      if (el) el.textContent = fmt(this[d.prop]);
    });
  };
  return mixin;
}



const PlanUI = {
  userName: '', currentPage: 0, filteredData: [], isAdmin: false,
  currentView: 'forecast', // v382：发货看板已下线，计划看板固定为预测视图
  _fcHomeParent: null, _fcHomeNext: null, // v380：预测 embed-body 的原始位置，切回时归位
  alertFilter: '', // v380/v382：预警快速筛选（在预测视图上生效，筛的是预测表）

  // v382：点击预警项→把对应的计划行算成 5 键集合交给预测表筛选（只影响计划看板嵌入态）；
  // 再点一次或点「清除预警筛选」还原。原发货看板已下线。
  applyAlertFilter(key) {
    this.alertFilter = (this.alertFilter === key) ? '' : key;
    this.currentPage = 0;
    this._syncForecastAlert();
    this.renderAlerts();
    if (typeof ForecastUI !== 'undefined' && ForecastUI.userName) {
      ForecastUI.currentPage = 0;
      ForecastUI.renderTable();
    }
  },

  // v382：清除预警筛选（skipRender=true 时由调用方自行重绘，如预测工具条「清除筛选」）
  clearAlertFilter(skipRender) {
    if (!this.alertFilter) return;
    this.alertFilter = '';
    this._syncForecastAlert();
    this.renderAlerts();
    if (!skipRender && typeof ForecastUI !== 'undefined' && ForecastUI.userName) {
      ForecastUI.currentPage = 0;
      ForecastUI.renderTable();
    }
  },

  // v382：把当前预警档位换算成 5 键集合（渠道SKU+渠道+是否组合+国家+是否FBA），写入 ForecastUI.planAlertKeys
  _syncForecastAlert() {
    if (typeof ForecastUI === 'undefined') return;
    const f = this.alertFilter;
    if (!f) { ForecastUI.planAlertKeys = null; ForecastUI.planAlertLabel = ''; return; }
    const labels = { urgent: '紧急缺货', warn: '缺货预警', low: '水位偏低', overCap: '超发货上限', scattered: '零散不发' };
    const keys = new Set();
    Merger.getMergedData().forEach(r => {
      const m = planShipMetrics(r);
      let hit = false;
      if (f === 'urgent') hit = m.level === '紧急缺货';
      else if (f === 'warn') hit = m.level === '缺货预警';
      else if (f === 'low') hit = m.level === '水位偏低';
      else if (f === 'overCap') hit = !!m.overCap;
      else if (f === 'scattered') hit = !!m.scattered;
      if (hit) { const k = fcFiveKey(r); if (k) keys.add(k); }
    });
    ForecastUI.planAlertKeys = keys;
    ForecastUI.planAlertLabel = labels[f] || '';
  },

  // v380：计划看板打开预测视图（v382 起是唯一视图）：把预测窗口的表格整块搬过来并强制只读，
  // ForecastUI 的 DOM id 全部保留（内联 onclick 跟着节点走），渲染逻辑零改动。
  switchView(view) {
    this.currentView = 'forecast';
    // 旧版遗留的双视图 tab（若页面是旧缓存仍带 tabs/ship 容器）保持兼容，不报错
    document.querySelectorAll('#plan-view-tabs .tab').forEach(t => {
      t.classList.toggle('active', t.getAttribute('data-pview') === 'forecast');
    });
    const ship = $('#plan-view-ship'), fcView = $('#plan-view-forecast'), body = $('#forecast-embed-body');
    if (ship) ship.style.display = 'none';
    if (fcView) fcView.style.display = 'flex';
    if (body) {
      if (!this._fcHomeParent && body.parentElement && body.parentElement.id !== 'plan-forecast-host') {
        this._fcHomeParent = body.parentElement;
        this._fcHomeNext = body.nextElementSibling;
      }
      const host = $('#plan-forecast-host');
      if (host && body.parentElement !== host) host.appendChild(body);
    }
    // 用计划人员身份初始化预测表（只读：隐藏操作列/写入口、看全部运营的预测）
    if (typeof ForecastUI !== 'undefined') {
      ForecastUI.userName = this.userName;
      ForecastUI.isAdmin = false;
      ForecastUI.embeddedReadOnly = true;
      ForecastUI._applyReadOnlyUi();
      const clr = $('#fc-clear-ship-total'); if (clr) clr.style.display = 'none';
      requestAnimationFrame(() => ForecastUI.renderTable());
    }
    this.renderAlerts();
  },

  // v382：把预测表整块还给预测工作台（离开计划看板/退出登录时由 Screen.show 调用），并清掉预警筛选与只读态
  releaseEmbed() {
    const body = $('#forecast-embed-body');
    if (body && this._fcHomeParent && body.parentElement !== this._fcHomeParent) {
      if (this._fcHomeNext && this._fcHomeNext.parentElement === this._fcHomeParent) this._fcHomeParent.insertBefore(body, this._fcHomeNext);
      else this._fcHomeParent.appendChild(body);
    }
    if (typeof ForecastUI !== 'undefined') {
      ForecastUI.embeddedReadOnly = false;
      ForecastUI.planAlertKeys = null;
      ForecastUI.planAlertLabel = '';
    }
    this.alertFilter = '';
  },

  init(userName) {
    this.userName = userName;
    this.isAdmin = isRoleAdmin('plan', userName);
    this.currentPage = 0;
    // 切换账号时重置数值筛选和多选表头筛选，避免继承上一个账号的筛选状态
    this.augTargetFilter = null; this.deliveryQtyFilter = null; this.remainingDeliveryFilter = null;
    this.sepOnShelfFilter = null; this.sepDeliverableFilter = null; this.nextBatchQtyFilter = null;
    this.shipQtyFilter = null; // v379：切换账号时重置建议发货量筛选
    this.alertFilter = ''; // v380/v382：切换账号时重置预警快速筛选
    this.currentView = 'forecast'; // v382：发货看板已下线
    PLAN_MULTI_FILTERS.forEach(d => this[d.prop] = new Set());
    const badge = this.isAdmin ? ` <span class="admin-badge">管理员</span>` : '';
    $('#plan-username').innerHTML = escapeHtml(userName) + badge;
    this.renderLastUpdate();
    // v382：直接进预测视图（原发货看板不再渲染），并同步预警筛选状态
    if (typeof ForecastUI !== 'undefined') { ForecastUI.planAlertKeys = null; ForecastUI.planAlertLabel = ''; }
    this.switchView('forecast');
  },

  // 自动刷新专用：只重渲染数据，保留当前页码/搜索/筛选状态
  refresh() {
    if (!this.userName) return;
    this.isAdmin = isRoleAdmin('plan', this.userName);
    const badge = this.isAdmin ? ` <span class="admin-badge">管理员</span>` : '';
    $('#plan-username') && ($('#plan-username').innerHTML = escapeHtml(this.userName) + badge);
    this._syncForecastAlert();
    this.renderAlerts();
    this.renderLastUpdate();
    // v380/v382：数据刷新后重绘预测表（预警筛选键集也随新数据重算）
    if (typeof ForecastUI !== 'undefined' && ForecastUI.userName) {
      requestAnimationFrame(() => ForecastUI.renderTable());
    }
  },

  renderLastUpdate() {
    const el = $('#plan-last-update');
    if (el) el.textContent = '数据更新: ' + Store.getLastUpdateText();
  },


  renderBuyerFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => nameMatches(r.planManager, this.userName));
    // priorityBuyer 字段可能本身是 "a, b" 形式，渲染选项时需拆分后再去重，避免同一人名出现多次
    const buyers = [...new Set(source.flatMap(r => String(r.priorityBuyer || '').split(/[,，、\/\n]/).map(x => x.trim()).filter(Boolean)))].sort();
    this.buyerOptions = new Set(buyers);
    const input = $('#plan-search-buyer');
    const list = $('#plan-search-buyer-list');
    const cur = input?.value || '';
    if (list) list.innerHTML = buyers.map(n => `<option value="${escapeHtml(n)}">`).join('');
    if (input) {
      if (cur && !this.buyerOptions.has(cur)) { input.value = ''; }
    }
  },

  renderPlanManagerFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => nameMatches(r.planManager, this.userName));
    const managers = [...new Set(source.map(r => r.planManager).filter(Boolean))].sort();
    this.planManagerOptions = new Set(managers);
    const input = $('#plan-search-planmanager');
    const list = $('#plan-search-planmanager-list');
    const cur = input?.value || '';
    if (list) list.innerHTML = managers.map(n => `<option value="${escapeHtml(n)}">`).join('');
    if (input) {
      if (cur && !this.planManagerOptions.has(cur)) { input.value = ''; }
    }
  },

  renderCategoryFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => nameMatches(r.planManager, this.userName));
    const categories = [...new Set(source.map(r => rowCategoryOf(r)).filter(Boolean))].sort();
    MultiSelectUI.setOptions('plan-category-multi', categories);
  },

  renderStatusFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => normalizeText(r.planManager) === normalizeText(this.userName));
    const statuses = [...new Set(source.map(r => r.salesStatus).filter(Boolean))].sort();
    const sel = $('#plan-filter-status');
    const cur = sel?.value || '';
    if (sel) {
      sel.innerHTML = '<option value="">全部状态</option>' + statuses.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      if (cur) sel.value = cur;
    }
  },

  renderPriorityFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => normalizeText(r.planManager) === normalizeText(this.userName));
    const priorities = [...new Set(source.map(r => r.priority).filter(Boolean))].sort();
    const sel = $('#plan-filter-priority');
    const cur = sel?.value || '';
    if (sel) {
      sel.innerHTML = '<option value="">全部优先级</option>' + priorities.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      if (cur) sel.value = cur;
    }
  },

  renderOverview() {
    // v382：发货看板已下线（DOM 已移除），原表格渲染整体跳过，保留函数兼容历史调用
    if (!$('#plan-table') || !$('#plan-view-ship')) return;
    let data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时结果为空（不能回退全量，否则权限逃逸）
    if (!this.isAdmin) data = data.filter(r => nameMatches(r.planManager, this.userName));

    // SKU搜索
    const skuSearch = ($('#plan-search-sku')?.value || '').trim();
    if (skuSearch) data = data.filter(r => normalizeText(r.channelSku).includes(normalizeText(skuSearch)));
    // 批量 SKU 搜索（或关系，精确匹配）
    if (this.skuBatchSet && this.skuBatchSet.size > 0) {
      data = data.filter(r => this.skuBatchSet.has(normalizeText(r.channelSku)));
    }

    // 表头多选筛选（状态/优先级/计划负责人/采购员/显示名称）
    data = this.applyMultiFilters(data);

    // v379：注入发货规则字段（建议发货量 / 发货建议标记），须在数值筛选之前，让「建议发货量」可筛选
    data = data.map(r => {
      const m = planShipMetrics(r);
      const tags = [];
      if (m.level === '紧急缺货' || m.level === '缺货预警') tags.push('<span class="ship-tag st-urgent">缺货</span>');
      if (m.priority === '优先发') tags.push('<span class="ship-tag st-first">优先发</span>');
      else if (m.priority === '缓发') tags.push('<span class="ship-tag st-slow">缓发</span>');
      if (m.scattered) tags.push('<span class="ship-tag st-scatter">零散不发</span>');
      if (m.overCap) tags.push('<span class="ship-tag st-cap">需审批</span>');
      return Object.assign({}, r, { _shipQty: m.shipQty > 0 ? m.shipQty : '', _shipTags: tags.join(' '), _shipLevel: m.level, _overCap: m.overCap, _scattered: m.scattered });
    });

    // v380：点击顶部预警项后的快速筛选（紧急/缺货/水位/超上限/零散）
    if (this.alertFilter) {
      const f = this.alertFilter;
      data = data.filter(r => {
        if (f === 'urgent') return r._shipLevel === '紧急缺货';
        if (f === 'warn') return r._shipLevel === '缺货预警';
        if (f === 'low') return r._shipLevel === '水位偏低';
        if (f === 'overCap') return !!r._overCap;
        if (f === 'scattered') return !!r._scattered;
        return true;
      });
    }

    // Excel 数值筛选（9月目标/交付数量/剩余交付/建议发货量）
    data = this.applyNumericFilters(data);

    // 排序：正常优先
    data = Merger.sortByStatus(data);
    this.filteredData = data;
    this.currentPage = Math.min(this.currentPage, Math.ceil(data.length / PAGE_SIZE) - 1);
    if (this.currentPage < 0) this.currentPage = 0;

    const pageData = getPageData(data, this.currentPage);
    const html = renderExpandableTable(COLS.plan, pageData, {
      offset: this.currentPage * PAGE_SIZE, expandPrefix: 'plan', role: 'plan',
      clickHandler: 'PlanUI.showBuyerDetails', skuClickHandler: 'PlanUI.showShipJudge', headerFilterUI: 'PlanUI'
    });
    setTableHTML('plan-table', html);
    renderPagination('plan-pagination', data.length, this.currentPage, 'PlanUI.goToPage');
    this.renderFilterStates();
    PLAN_MULTI_FILTERS.forEach(d => this._hmUpdateHeaderState(d.col, 'PlanUI'));
  },

  goToPage(page) { this.currentPage = page; this.renderOverview(); },

  clearBuyerFilter() {
    const input = $('#plan-search-buyer');
    if (input) input.value = '';
    this.renderOverview();
  },

  clearPlanManagerFilter() {
    const input = $('#plan-search-planmanager');
    if (input) input.value = '';
    this.renderOverview();
  },

  clearSkuFilter() {
    const input = $('#plan-search-sku');
    if (input) { input.value = ''; input.placeholder = '🔍 搜索SKU'; }
    this.skuBatchSet = new Set();
    this.renderOverview();
  },

  showBuyerDetails(channelSku, buyerName) { OperationUI.showBuyerDetails(channelSku, buyerName); },

  // v379：加单判断面板（据《发货计划规则汇总》熊亚鹏流程）
  // 运营提加单需求 → 本月发货目标够不够 → 够：催货；不够：运营填加单表 → 三种货源分流 → 25号节点导Noco目标
  showShipJudge(channelSku) {
    const key = normalizeText(channelSku);
    const row = Merger.getMergedData().find(r => normalizeText(r.channelSku) === key);
    if (!row) { showToast('未找到该 SKU 的计划数据', 'error'); return; }
    const m = planShipMetrics(row);
    const f = (v, unit) => (v === '' || v == null) ? '-' : escapeHtml(String(v)) + (unit || '');
    const now = new Date();
    const day = now.getDate();
    const daysTo25 = day <= 25 ? 25 - day : 0;
    const enough = m.target >= (isNaN(m.cap) ? Infinity : m.cap) && !isNaN(m.cap);
    const spot = planNum(row.spotStock) || 0;       // 国内仓现货（NS差异表 total）
    const supp = planNum(row.cancelSupplierStock) || 0; // 供应商现货
    const targetStr = f(row.augTarget), capStr = isNaN(m.cap) ? '-' : String(m.cap);

    let body = `<p style="margin:0 0 6px;color:var(--text-muted);font-size:13px">SKU <strong>${escapeHtml(row.channelSku)}</strong> · ${escapeHtml(row.displayName || '-')} · ${escapeHtml(row.channel || '-')}</p>`;
    body += '<div class="ship-judge-hero">'
      + `<div class="sj-card"><div class="sj-label">本月发货目标</div><div class="sj-val">${targetStr}</div></div>`
      + `<div class="sj-card"><div class="sj-label">发货上限（双倍月销）</div><div class="sj-val">${capStr}</div></div>`
      + `<div class="sj-card"><div class="sj-label">可售天数</div><div class="sj-val">${f(row.availableDays, ' 天')}</div></div>`
      + `<div class="sj-card"><div class="sj-label">建议发货量（150天水位）</div><div class="sj-val">${m.shipQty || 0}</div></div>`
      + '</div>';
    if (m.overCap) body += `<p style="color:#7e22ce;font-size:13px;margin:0 0 8px">🚨 本月目标已超双倍月销上限，继续加发需管理层审批（总经理／财务主管／计划主管／运营组长）。</p>`;

    body += '<div class="ship-judge-step ' + (enough ? 'ok' : 'no') + '">';
    if (enough) {
      body += '<h4>✅ 判断：本月目标已到达上限 → 催货</h4>'
        + '<p>• 物流：加急排柜，本月尽快发往海外</p>'
        + '<p>• 采购：跟催供应商尽快交货，本月尽快发往海外</p>'
        + `<p>依据：本月目标 ${targetStr} ≥ 发货上限 ${capStr}，且海外库存+在途充足。</p>`;
    } else {
      body += '<h4>⚠️ 判断：本月目标不够 → 运营填写加单表，按货源分流加发货</h4>';
      if (spot > 0) {
        body += '<p>① <strong>国内仓有多余现货</strong>（' + spot + ' 件）：与本月原发货目标一起发往海外。</p>';
      }
      if (supp > 0) {
        body += '<p>② <strong>供应商有多余现货</strong>（' + supp + ' 件）：与本月原发货目标一起发往海外。</p>';
      }
      if (spot <= 0 && supp <= 0) {
        body += '<p>③ <strong>国内仓与供应商均无现货</strong>：采购询问供应商交期 → 运营组长确认下单数量 → 采购下新单。</p>';
      }
      const hasSpot = spot > 0 || supp > 0;
      body += `<p>${hasSpot ? '现货随本月发：' : '下新单：'}${hasSpot
        ? '若本月 25 号前可装柜，导<b>本月</b>发货目标到 Noco'
        : '下月 25 号前可交货，导<b>下月</b>发货目标到 Noco'}。</p>`;
    }
    body += '</div>';

    // 数据核对提醒（贺晶：数据部库存/销量前后不一致，排货前先核）
    const diff = (Store.getData('delivery_diff') || {})[row._key];
    if (diff && ((diff.augTargetDiff || 0) !== 0 || (diff.deliveryQtyDiff || 0) !== 0)) {
      body += `<p style="font-size:12px;color:var(--warn,#b45309)">🔄 该行发货数据与基线有差异（目标 ${diff.augTargetDiff || 0} / 交付 ${diff.deliveryQtyDiff || 0}），排货前请先核对数据部库存/销量。</p>`;
    }
    // 25 号节点
    body += `<p style="font-size:12px;color:var(--text-muted);margin:10px 0 0">📅 ${daysTo25 > 0 ? '距本月 25 号装柜节点还有 ' + daysTo25 + ' 天' : '已过本月 25 号节点'}——及时导 Noco 本月／下月发货目标。</p>`;
    body += '<p style="font-size:11px;color:var(--text-muted);margin:6px 0 0">规则来源：《发货计划规则汇总》· 利润倒挂/高售后拦截、同SPU渠道分流、库龄180封顶需补 6平台表数据后启用。</p>';
    body += '<div style="margin-top:16px;text-align:right"><button class="btn-sm" onclick="Modal.close()">关闭</button></div>';
    Modal.show('📦 加单判断 · ' + row.channelSku, body);
  },

  renderAlerts() {
    const merged = Merger.getMergedData();
    const alerts = [];
    // v379：按文档分级预警——紧急(<14) / 预警(14-30) / 水位偏低(30-150)
    const buckets = { urgent: 0, warn: 0, low: 0, overCap: 0, scattered: 0 };
    merged.forEach(r => {
      const m = planShipMetrics(r);
      if (m.level === '紧急缺货') buckets.urgent++;
      else if (m.level === '缺货预警') buckets.warn++;
      else if (m.level === '水位偏低') buckets.low++;
      if (m.overCap) buckets.overCap++;
      if (m.scattered) buckets.scattered++;
    });
    const ac = (key) => this.alertFilter === key ? ' alert-item-active' : '';
    if (buckets.urgent > 0) alerts.push(`<span class="alert-item danger${ac('urgent')}" onclick="PlanUI.applyAlertFilter('urgent')" title="点击筛出这些SKU">🔴 紧急缺货: ${buckets.urgent} 个SKU可售&lt;14天</span>`);
    if (buckets.warn > 0) alerts.push(`<span class="alert-item danger${ac('warn')}" onclick="PlanUI.applyAlertFilter('warn')" title="点击筛出这些SKU">🟠 缺货预警: ${buckets.warn} 个SKU可售14-30天</span>`);
    if (buckets.low > 0) alerts.push(`<span class="alert-item warn${ac('low')}" onclick="PlanUI.applyAlertFilter('low')" title="点击筛出这些SKU">🟡 水位偏低: ${buckets.low} 个SKU可售30-150天（低于150天目标）</span>`);
    // v379：熊亚鹏——本月目标超双倍月销需管理层审批
    if (buckets.overCap > 0) alerts.push(`<span class="alert-item danger${ac('overCap')}" onclick="PlanUI.applyAlertFilter('overCap')" title="点击筛出这些SKU">🚨 超发货上限: ${buckets.overCap} 个SKU本月目标&gt;双倍月销，需管理层审批</span>`);
    // v379：吴思音——零散不足5件不单独发（P0 除外）
    if (buckets.scattered > 0) alerts.push(`<span class="alert-item warn${ac('scattered')}" onclick="PlanUI.applyAlertFilter('scattered')" title="点击筛出这些SKU">📦 零散不发: ${buckets.scattered} 个SKU水位缺口&lt;5件（P0除外）</span>`);
    if (this.alertFilter) alerts.push(`<span class="alert-item alert-clear" onclick="PlanUI.applyAlertFilter('')" title="清除预警筛选，显示全部">✕ 清除预警筛选</span>`);
    // v379：贺晶——数据部库存/销量前后不一致，排货前先核
    const diffMap = Store.getData('delivery_diff') || {};
    const diffCount = Object.keys(diffMap).filter(k => {
      const d = diffMap[k] || {};
      return (d.augTargetDiff || 0) !== 0 || (d.deliveryQtyDiff || 0) !== 0 || (d.remainingDeliveryDiff || 0) !== 0;
    }).length;
    if (diffCount > 0) alerts.push(`<span class="alert-item warn">🔄 数据异动: ${diffCount} 行发货数据与基线不一致，排货前请先核对</span>`);
    // v380：移除交期未填写/交期已填（计划看板不再展示交期），保留需补订单
    const replenish = Store.getData('replenish');
    if (replenish.length > 0) alerts.push(`<span class="alert-item warn">📝 需补订单: ${replenish.length} 条</span>`);
    $('#plan-alerts').innerHTML = alerts.join('') || '<span style="color:var(--text-muted);font-size:13px;padding:6px 14px">暂无预警</span>';

    // v380：采购交期未填 chips 已移除（下方行清空）
    const buyerEl = $('#plan-buyer-unfilled');
    if (buyerEl) buyerEl.innerHTML = '';
  },

  // v380：采购交期未填 chips 已移除（保留空方法兼容历史调用）
  renderBuyerUnfilled() {}
};

// ===== 运营界面 =====
const OperationUI = {
  userName: '', currentPage: 0, filteredData: [],

  init(userName) {
    this.userName = userName;
    this.isAdmin = isRoleAdmin('operation', userName);
    this.currentPage = 0;
    // 切换账号时重置数值筛选和多选表头筛选，避免继承上一个账号的筛选状态
    this.augTargetFilter = null; this.deliveryQtyFilter = null; this.remainingDeliveryFilter = null;
    this.sepOnShelfFilter = null; this.sepDeliverableFilter = null; this.nextBatchQtyFilter = null;
    OP_MULTI_FILTERS.forEach(d => this[d.prop] = new Set());
    const badge = this.isAdmin ? ` <span class="admin-badge">管理员</span>` : '';
    $('#op-username').innerHTML = escapeHtml(userName) + badge;
    this.renderChannelFilter();
    this.renderLastUpdate();
    renderOperationAnnouncement();
    // 异步渲染主表格，避免进入工作台时长时间白屏
    requestAnimationFrame(() => { this.renderTable(); });
  },

  // 自动刷新专用：只重渲染数据，保留当前页码/搜索/筛选状态
  refresh() {
    if (!this.userName) return;
    this.isAdmin = isRoleAdmin('operation', this.userName);
    const badge = this.isAdmin ? ` <span class="admin-badge">管理员</span>` : '';
    $('#op-username') && ($('#op-username').innerHTML = escapeHtml(this.userName) + badge);
    this.renderTable();
    this.renderLastUpdate();
    renderOperationAnnouncement();
  },


  renderOpManagerFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => nameMatches(r.opManager, this.userName));
    const managers = [...new Set(source.map(r => r.opManager).filter(Boolean))].sort();
    this.opManagerOptions = new Set(managers);
    const input = $('#op-search-opmanager');
    const list = $('#op-search-opmanager-list');
    const cur = input?.value || '';
    if (list) list.innerHTML = managers.map(n => `<option value="${escapeHtml(n)}">`).join('');
    if (input) {
      if (cur && !this.opManagerOptions.has(cur)) { input.value = ''; }
    }
  },

  renderCategoryFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => nameMatches(r.opManager, this.userName));
    const categories = [...new Set(source.map(r => rowCategoryOf(r)).filter(Boolean))].sort();
    MultiSelectUI.setOptions('op-category-multi', categories);
  },

  renderLastUpdate() {
    const el = $('#op-last-update');
    if (el) el.textContent = '数据更新: ' + Store.getLastUpdateText();
  },

  renderChannelFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const channels = [...new Set((this.isAdmin ? data : data.filter(r => nameMatches(r.opManager, this.userName))).map(r => r.channel).filter(Boolean))];
    const sel = $('#op-filter-channel');
    const cur = sel?.value || '';
    if (sel) {
      sel.innerHTML = '<option value="">全部渠道</option>' + channels.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
      if (cur) sel.value = cur;
    }
  },

  renderStatusFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => nameMatches(r.opManager, this.userName));
    const statuses = [...new Set(source.map(r => r.salesStatus).filter(Boolean))].sort();
    const sel = $('#op-filter-status');
    const cur = sel?.value || '';
    if (sel) {
      sel.innerHTML = '<option value="">全部状态</option>' + statuses.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      if (cur) sel.value = cur;
    }
  },

  renderPriorityFilter() {
    const data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时选项为空（不回退全量，避免权限逃逸）
    const source = this.isAdmin ? data : data.filter(r => nameMatches(r.opManager, this.userName));
    const priorities = [...new Set(source.map(r => r.priority).filter(Boolean))].sort();
    const sel = $('#op-filter-priority');
    const cur = sel?.value || '';
    if (sel) {
      sel.innerHTML = '<option value="">全部优先级</option>' + priorities.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      if (cur) sel.value = cur;
    }
  },

  renderTable() {
    let data = Merger.getMergedData();
    // 非管理员只看自己名下的行；名下无数据时结果为空（不能回退全量，否则权限逃逸）
    if (!this.isAdmin) data = data.filter(r => nameMatches(r.opManager, this.userName));

    const channelFilter = $('#op-filter-channel')?.value || '';
    if (channelFilter) data = data.filter(r => r.channel === channelFilter);

    // SKU搜索
    const skuSearch = ($('#op-search-sku')?.value || '').trim();
    if (skuSearch) data = data.filter(r => normalizeText(r.channelSku).includes(normalizeText(skuSearch)));
    // 批量 SKU 搜索（或关系，精确匹配）
    if (this.skuBatchSet && this.skuBatchSet.size > 0) {
      data = data.filter(r => this.skuBatchSet.has(normalizeText(r.channelSku)));
    }

    // 表头多选筛选（状态/优先级/运营负责人/采购员）
    data = this.applyMultiFilters(data);

    // Excel 数值筛选（9月目标/交付数量/剩余交付）
    data = this.applyNumericFilters(data);

    // 排序：正常优先 + 可售天数降序（整行排序，天数多的排前面）
    data = Merger.sortByStatus(data);
    data = data.sort((a, b) => {
      const aNormal = normalizeText(a.salesStatus).includes('正常') ? 0 : 1;
      const bNormal = normalizeText(b.salesStatus).includes('正常') ? 0 : 1;
      if (aNormal !== bNormal) return aNormal - bNormal;
      const aDays = parseFloat(a.availableDays);
      const bDays = parseFloat(b.availableDays);
      const aV = isNaN(aDays) ? -1 : aDays;
      const bV = isNaN(bDays) ? -1 : bDays;
      return bV - aV; // 降序：天数多的排前面
    });
    this.filteredData = data;
    this.currentPage = Math.min(this.currentPage, Math.ceil(data.length / PAGE_SIZE) - 1);
    if (this.currentPage < 0) this.currentPage = 0;

    const pageData = getPageData(data, this.currentPage);
    const html = renderExpandableTable(COLS.operation, pageData, {
      offset: this.currentPage * PAGE_SIZE, expandPrefix: 'op', role: 'op',
      clickHandler: 'OperationUI.showBuyerDetails', headerFilterUI: 'OperationUI'
    });
    setTableHTML('operation-table', html);
    renderPagination('operation-pagination', data.length, this.currentPage, 'OperationUI.goToPage');
    this.renderFilterStates();
    OP_MULTI_FILTERS.forEach(d => this._hmUpdateHeaderState(d.col, 'OperationUI'));
  },

  goToPage(page) { this.currentPage = page; this.renderTable(); },

  clearOpManagerFilter() {
    const input = $('#op-search-opmanager');
    if (input) input.value = '';
    this.renderTable();
  },

  clearSkuFilter() {
    const input = $('#op-search-sku');
    if (input) { input.value = ''; input.placeholder = '🔍 搜索SKU'; }
    this.skuBatchSet = new Set();
    this.renderTable();
  },

  showBuyerDetails(channelSku, buyerName) {
    if (!channelSku && !buyerName) return;
    const supplierData = Store.getData('supplier');
    const whitelist = Store.getData('whitelist');
    const skuNorm = normalizeText(channelSku);
    const supplierRows = supplierData.filter(r => normalizeText(r.channelSku) === skuNorm);
    const whitelistRows = whitelist.filter(r => normalizeText(r.channelSku) === skuNorm);

    let body = `<p style="margin-bottom:12px;color:var(--text-muted)">SKU: <strong>${escapeHtml(channelSku)}</strong>`;
    if (buyerName) body += ` | 采购负责人: <strong>${escapeHtml(buyerName)}</strong>`;
    body += '</p>';

    body += '<h4>供应商追踪 - 工厂/采购员明细</h4>';
    if (supplierRows.length > 0) {
      body += '<div class="table-scroll"><table class="data-table"><thead><tr><th>供应商</th><th>采购员</th><th>' + MONTH_NOW + '可交</th><th>' + MONTH_NOW + '交期</th></tr></thead><tbody>';
      supplierRows.forEach(r => {
        body += `<tr><td>${escapeHtml(r.supplier)}</td><td>${escapeHtml(r.buyer)}</td><td>${escapeHtml(r.octDeliverable)}</td><td>${escapeHtml(r.octDeliveryDate)}</td></tr>`;
      });
      body += '</tbody></table></div>';
    } else { body += '<p style="color:var(--text-muted)">暂无数据</p>'; }

    body += '<h4 style="margin-top:20px">白名单</h4>';
    if (whitelistRows.length > 0) {
      body += '<div class="table-scroll"><table class="data-table"><thead><tr><th>渠道SKU</th><th>供应商ID</th><th>供应类别</th><th>采购负责人</th><th>供应商状态</th><th>供应商交期(天)</th><th>供货类型（主供/备供）</th></tr></thead><tbody>';
      whitelistRows.forEach(r => {
        body += `<tr><td>${escapeHtml(r.channelSku || '')}</td><td>${escapeHtml(r.supplier || '')}</td><td>${escapeHtml(r.category || '')}</td><td>${escapeHtml(r.buyer || '')}</td><td>${escapeHtml(r.supplierStatus || '')}</td><td>${escapeHtml(r.leadTime || '')}</td><td>${escapeHtml(r.supplyType || '')}</td></tr>`;
      });
      body += '</tbody></table></div>';
    } else { body += '<p style="color:var(--text-muted)">暂无数据</p>'; }

    Modal.show('SKU: ' + channelSku + ' 的工厂/采购员明细', body);
  },

  // 导出当前运营登录用户看到的表（已按权限+所有筛选过滤，含全部分页行）
  async exportCurrent() {
    await ensureXLSX();
    // filteredData 是 renderTable 后当前登录用户可见、且已应用全部筛选的完整数据集（非仅当前页）
    const data = (this.filteredData && this.filteredData.length) ? this.filteredData : [];
    if (!data.length) { showToast('当前没有可导出的数据', 'error'); return; }
    const cols = COLS.operation;
    const aoa = [cols.map(c => c.l)];
    data.forEach(r => aoa.push(cols.map(c => {
      if (c.html) return r[c.filterField] != null ? r[c.filterField] : ''; // html 列导出纯数值/文本，不带差异标记
      const v = r[c.f];
      return (v === undefined || v === null) ? '' : v;
    })));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    const sheetName = ((this.userName || '运营') + (this.isAdmin ? '_管理员' : '') + '_看板').slice(0, 28);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    const fname = '运营看板_' + (this.userName || '') + '_' + new Date().toISOString().slice(0, 10) + '.xlsx';
    xlsxWriteFile(wb, fname);
    Store.addHistory({ user: this.userName, role: 'operation', action: '导出运营看板', detail: data.length + ' 条' });
    showToast('已导出当前表 ' + data.length + ' 条');
  }
};

// 点击运营看板「现货库存」数字：展示该 SKU 的供应商编码 / 采购负责人 / 呆滞件明细
function showSpotStockDetails(channelSku) {
  const skuNorm = normalizeText(channelSku || '');
  const rows = Store.getData('ns_stock').filter(r => normalizeText(r.sku || r.channelSku || '') === skuNorm);
  if (!rows.length) {
    Modal.show('SKU: ' + (channelSku || '-') + ' 的现货库存明细', '<p style="color:var(--text-muted)">暂无 NS 差异表数据</p>');
    return;
  }
  const byCode = {};
  rows.forEach(r => {
    const code = String(r.supplierCode || '').trim() || '（空）';
    if (!byCode[code]) byCode[code] = { code, qty: 0, buyers: new Set() };
    const qty = parseFloat(r.stockQty);
    if (!isNaN(qty)) byCode[code].qty += qty;
    if (r.buyer) byCode[code].buyers.add(String(r.buyer).trim());
  });
  const details = Object.values(byCode).sort((a, b) => a.code.localeCompare(b.code, 'zh-CN'));
  const total = details.reduce((sum, d) => sum + d.qty, 0);
  let body = `<p style="margin-bottom:12px;color:var(--text-muted)">SKU: <strong>${escapeHtml(channelSku || '-')}</strong>　|　现货库存合计: <strong>${escapeHtml(total)}</strong></p>`;
  body += '<div class="table-scroll"><table class="data-table"><thead><tr><th>供应商编码</th><th>采购负责人</th><th>现货库存（呆滞件）</th></tr></thead><tbody>';
  details.forEach(d => {
    body += `<tr><td>${escapeHtml(d.code)}</td><td>${escapeHtml([...d.buyers].join('、'))}</td><td>${escapeHtml(d.qty)}</td></tr>`;
  });
  body += '</tbody></table></div>';
  Modal.show('SKU: ' + (channelSku || '-') + ' 的现货库存明细', body);
}

// 计划/运营页接入 Excel 数值筛选（表头触发：9月目标、剩余交付）
const PLAN_OP_NUM_FILTERS = [
  { prop: 'augTargetFilter', col: 'aug-target', field: 'augTarget', label: MONTH_NOW + '目标(T-2)' },
  { prop: 'deliveryQtyFilter', col: 'delivery-qty', field: 'deliveryQty', label: '交付数量' },
  { prop: 'remainingDeliveryFilter', col: 'remaining-delivery', field: 'remainingDelivery', label: '剩余交付' },
  { prop: 'sepOnShelfFilter', col: 'sep-on-shelf', field: 'sepOnShelf', label: MONTH_NOW + '预计上架' },
  { prop: 'sepDeliverableFilter', col: 'sep-deliverable', field: 'sepDeliverable', label: MONTH_NOW + '可交数量' },
  { prop: 'nextBatchQtyFilter', col: 'next-batch-qty', field: 'nextBatchQty', label: '最近批次数量' },
  // v379：建议发货量数字筛选（计划视图，字段在 renderOverview 注入）
  { prop: 'shipQtyFilter', col: 'ship-qty', field: '_shipQty', label: '建议发货量' },
];
// v281：运营看板已移除「11月可交数量」，改筛新增的「现货库存」；计划看板保持不变
const OP_NUM_FILTERS = PLAN_OP_NUM_FILTERS
  .filter(d => d.prop !== 'sepDeliverableFilter' && d.prop !== 'shipQtyFilter') // v379：建议发货量仅计划视图有
  .concat([{ prop: 'spotStockFilter', col: 'spot-stock', field: 'spotStock', label: '现货库存' }]);
Object.assign(PlanUI, numericFilterMixin('plan', PLAN_OP_NUM_FILTERS, 'renderOverview'));
Object.assign(OperationUI, numericFilterMixin('op', OP_NUM_FILTERS, 'renderTable'));

// ===== 表头搜索筛选（运营/计划：显示名称/9月交期/采购备注；采购：品类）——可输入关键词实时过滤 =====
// 与多选/数值筛选同构：COLS 声明 filter:'search'，openHeaderFilter 路由到 openSearchFilterPanel
function searchFilterMixin(idPrefix, filterDefs, renderFnName) {
  const mixin = {};
  filterDefs.forEach(d => { mixin[d.prop] = ''; });
  mixin._searchFilterCols = filterDefs.map(d => d.col);
  mixin._searchFilterProps = filterDefs.map(d => d.prop);

  const uiNameOf = () => ({ plan: 'PlanUI', op: 'OperationUI', purchase: 'PurchaseUI' })[idPrefix] || idPrefix;

  mixin.openSearchFilterPanel = function (btn, col) {
    const def = filterDefs.find(d => d.col === col);
    if (!def) return;
    const uiName = uiNameOf();
    const panelId = `${idPrefix}-${col}-panel`;
    let panel = document.getElementById(panelId);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = panelId;
      panel.className = 'excel-filter-panel';
      panel.style.display = 'none';
      panel.setAttribute('onclick', 'event.stopPropagation()');
      document.body.appendChild(panel);
    }
    const cur = this[def.prop] || '';
    panel.innerHTML = `
      <div class="excel-filter-header"><span>${escapeHtml(def.label)} 搜索</span><button type="button" class="btn-sm" onclick="event.stopPropagation(); ${uiName}.clearSearchFilter('${col}')">清空</button></div>
      <div class="excel-filter-search">
        <input type="text" id="${idPrefix}-${col}-search" placeholder="输入关键词…" value="${escapeHtml(cur)}">
      </div>
      <div class="excel-filter-actions"><button type="button" class="btn-primary btn-sm" onclick="event.stopPropagation(); ${uiName}._searchClosePanel('${col}')">确定</button></div>
    `;
    const input = panel.querySelector(`#${idPrefix}-${col}-search`);
    input.addEventListener('input', () => {
      this[def.prop] = input.value;
      this[renderFnName]();
      this._searchUpdateHeaderState(col, uiName);
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') this._searchClosePanel(col); });
    fitFilterPanel(panel, btn);
    panel.onmouseleave = () => {
      if (input === document.activeElement) return;
      panel.style.display = 'none'; panel.onmouseleave = null;
    };
    setTimeout(() => input.focus(), 0);
  };

  mixin._searchClosePanel = function (col) {
    const panel = document.getElementById(`${idPrefix}-${col}-panel`);
    if (panel) panel.style.display = 'none';
  };

  mixin.applySearchFilters = function (data) {
    filterDefs.forEach(d => {
      const term = (this[d.prop] || '').trim().toLowerCase();
      if (term) data = data.filter(r => String(r[d.field] == null ? '' : r[d.field]).toLowerCase().includes(term));
    });
    return data;
  };

  mixin._searchUpdateHeaderState = function (col, uiName) {
    const def = filterDefs.find(d => d.col === col);
    const active = !!(def && this[def.prop] && (this[def.prop] || '').trim().length > 0);
    const btn = document.querySelector(`button[data-header-filter="${uiName}-${col}"]`);
    if (btn) {
      if (active) btn.classList.add('col-filter-active');
      else btn.classList.remove('col-filter-active');
    }
  };

  mixin.clearSearchFilter = function (col) {
    const def = filterDefs.find(d => d.col === col);
    if (def) this[def.prop] = '';
    const input = document.getElementById(`${idPrefix}-${col}-search`);
    if (input) input.value = '';
    this._searchClosePanel(col);
    this[renderFnName]();
    this._searchUpdateHeaderState(col, uiNameOf());
  };

  mixin.clearAllSearchFilters = function () {
    filterDefs.forEach(d => { this[d.prop] = ''; });
    this[renderFnName]();
  };

  return mixin;
}

// 计划/运营页接入表头多选筛选（状态/优先级/负责人/采购员）
const PLAN_MULTI_FILTERS = [
  { col: 'status', prop: 'statusFilter', field: 'salesStatus', label: '销售状态' },
  { col: 'priority', prop: 'priorityFilter', field: 'priority', label: '优先级' },
  { col: 'channel', prop: 'channelFilter', field: 'channel', label: '渠道' },
  { col: 'name', prop: 'nameFilter', field: 'displayName', label: '显示名称' },
  { col: 'country', prop: 'countryFilter', field: 'country', label: '目的国家' },
  { col: 'plan-manager', prop: 'planManagerFilter', field: 'planManager', label: '计划负责人' },
  { col: 'buyer', prop: 'buyerFilter', field: 'priorityBuyer', label: '采购员' },
  { col: 'stockout-date', prop: 'stockoutDateFilter', field: 'stockoutDate', label: '预计断货日期' },
  { col: 'next-batch-date', prop: 'nextBatchDateFilter', field: 'nextBatchDate', label: '最近批次预计到货日期' },
  { col: 'sep-delivery-date', prop: 'sepDeliveryDateFilter', field: 'sepDeliveryDate', label: MONTH_NOW + '交期' },
  { col: 'sep-remark', prop: 'sepRemarkFilter', field: 'sepRemark', label: MONTH_NOW + '采购备注' },
  { col: 'stock-health-status', prop: 'stockHealthStatusFilter', field: 'stockHealthStatus', label: '库存健康状态' },
];
const OP_MULTI_FILTERS = [
  { col: 'status', prop: 'statusFilter', field: 'salesStatus', label: '销售状态' },
  { col: 'priority', prop: 'priorityFilter', field: 'priority', label: '优先级' },
  { col: 'channel', prop: 'channelFilter', field: 'channel', label: '渠道' },
  { col: 'name', prop: 'nameFilter', field: 'displayName', label: '显示名称' },
  { col: 'country', prop: 'countryFilter', field: 'country', label: '目的国家' },
  { col: 'op-manager', prop: 'opManagerFilter', field: 'opManager', label: '运营负责人' },
  { col: 'buyer', prop: 'buyerFilter', field: 'priorityBuyer', label: '采购员' },
  { col: 'stockout-date', prop: 'stockoutDateFilter', field: 'stockoutDate', label: '预计断货日期' },
  { col: 'next-batch-date', prop: 'nextBatchDateFilter', field: 'nextBatchDate', label: '最近批次预计到货日期' },
  { col: 'stock-health-status', prop: 'stockHealthStatusFilter', field: 'stockHealthStatus', label: '库存健康状态' },
];
Object.assign(PlanUI, headerMultiSelectMixin('plan', PLAN_MULTI_FILTERS, 'renderOverview', 'planManager'));
Object.assign(OperationUI, headerMultiSelectMixin('op', OP_MULTI_FILTERS, 'renderTable', 'opManager'));

// 采购页接入表头多选筛选（渠道/品类/供应商/目的国家/采购员/供应商状态）
const PURCHASE_MULTI_FILTERS = [
  { col: 'channel', prop: 'channelFilter', field: 'channel', label: '渠道' },
  { col: 'name', prop: 'nameFilter', field: 'displayName', label: '显示名称' },
  { col: 'supplier', prop: 'supplierFilter', field: 'supplier', label: '供应商' },
  { col: 'country', prop: 'countryFilter', field: 'country', label: '目的国家' },
  { col: 'buyer', prop: 'buyerFilter', field: 'buyer', label: '采购员' },
  { col: 'supplier-status', prop: 'supplierStatusFilter', field: 'supplierStatus', label: '供应商状态' },
  { col: 'sup-is-combo', prop: 'supIsComboFilter', field: 'isCombo', label: '是否组合' },
  { col: 'sup-is-fba', prop: 'supIsFbaFilter', field: 'isFba', label: '是否FBA' },
  { col: 'oct-delivery-date', prop: 'octDeliveryDateFilter', field: 'octDeliveryDate', label: MONTH_NOW + '交期' },
  { col: 'oct-remark', prop: 'octRemarkFilter', field: 'octRemark', label: MONTH_NOW + '采购备注' },
];
Object.assign(PurchaseUI, headerMultiSelectMixin('purchase', PURCHASE_MULTI_FILTERS, 'renderSupplier'));
// 多选面板选项来源用采购自己的富数据（getMyRichData 中已计算好 categoryDisplay 等派生字段）
PurchaseUI._hmGetSourceData = function () {
  if (typeof this.getMyRichData === 'function') return this.getMyRichData();
  if (typeof this.getMySupplierData === 'function') return this.getMySupplierData();
  return Merger.getMergedData();
};

// 采购页接入表头数值筛选（202610-11目标/11月待交付箱单/11月现货箱单/11月可交数量；v267 移除 9月 类列）
const PURCHASE_NUM_FILTERS = [
  { prop: 'octTargetSupFilter', col: 'oct-target-sup', field: 'octTargetSup', label: '202610目标' },
  { prop: 'novTargetSupFilter', col: 'nov-target-sup', field: 'novTargetSup', label: '202611目标' },
  { prop: 'pendingComboFilter', col: 'pending-combo', field: 'octPendingBoxCombo', label: MONTH_NOW + '待交付箱单-组合配件' },
  { prop: 'pendingFilter', col: 'pending', field: 'octPendingBox', label: MONTH_NOW + '待交付箱单' },
  { prop: 'octSpotBoxFilter', col: 'oct-spot-box', field: 'octSpotBox', label: MONTH_NOW + '现货箱单' },
  { prop: 'octDeliverableFilter', col: 'oct-deliverable', field: 'octDeliverable', label: MONTH_NOW + '可交数量' },
];
Object.assign(PurchaseUI, numericFilterMixin('purchase', PURCHASE_NUM_FILTERS, 'renderSupplier'));

// （原表头搜索筛选已合并进多选筛选：每个多选面板顶部自带搜索框，既可列表勾选也可搜索）

// ===== 预测工作台 =====
// v296 列：按用户截图与 xlsm 模板调整——去掉提报月份/2611/2612；预估 2701–2712；
//     冻结到「预测备注」；覆盖时间节点显示短日期；「全部列」追加 6平台表回灌字段。
// v297：删除已在弹窗展示的字段列与历史列；平台/渠道/显示名称/大类/销售状态加表头筛选；
//     Excel 式框选数字求和（主表 + SKU 弹窗历史）。

// 预测看板中可按框选求和的数字字段（预估月 / 发货总量 / 历史月 / 数值型回灌字段）
const FC_NUM_FIELDS = new Set([
  'shipTotal', 'overseasTotal', 'inTransit', 'domesticStock', 'availableDays', 'availableDaysTransit',
  'augTarget', 'waitContainer', 'loading', 'waitShip', 'shipped', 'deliveryQty', 'remainingDelivery',
  'logisticsPending', 'nextMonthTarget', 'productionCycle', 'moq', 'boxSpec', 'companyProfit',
  // v381：交付明细月（1月(T)）7 列，来自整体交付明细 xlsx
  'nextWaitContainer', 'nextLoading', 'nextWaitShip', 'nextShipped', 'nextDeliveryQty', 'nextRemainingDelivery',
  'domesticOrder', 'afterSalesRate', 'fcYearEndQty', 'fcFormulaSuggest',
  'fcOverseasDays', 'fcAvailableDays', 'aged180Stock', 'p6OnShelfQty', // v378：上架数量支持框选求和
  '_shipQty', // v383：建议发货量（计划看板列）支持框选求和
  ...FUTURE_MONTHS.map(m => 'p' + m),
  ...HIST_MONTHS.map(m => 'h' + m), ...HIST2_MONTHS.map(m => 'h' + m),
]);
function fcIsNumField(f) { return FC_NUM_FIELDS.has(f); }

// ===== v365 单击单元格十字高亮（同行 + 同列，柔和淡色半透明）=====
const FcCrossHighlight = {
  cell: null,
  clear() {
    if (!this.cell) return;
    const tbl = this.cell.closest('table');
    if (tbl) tbl.querySelectorAll('td.fc-cross-line, td.fc-cross-active').forEach(td => td.classList.remove('fc-cross-line', 'fc-cross-active'));
    this.cell = null;
  },
  onClick(e) {
    const td = e.target.closest('td');
    if (!td || !td.closest('table.forecast-table') || !td.parentElement || !td.parentElement.parentElement
        || td.parentElement.parentElement.tagName !== 'TBODY' || e.target.closest('button')) {
      this.clear();
      return;
    }
    this.highlight(td);
  },
  highlight(td) {
    const tr = td.parentElement, tbody = tr && tr.parentElement;
    if (!tbody || tbody.tagName !== 'TBODY') return;
    this.clear();
    const ci = Array.from(tr.cells).indexOf(td);
    if (ci < 0) return;
    const rows = tbody.rows;
    for (let i = 0; i < rows.length; i++) {
      const c = rows[i].cells[ci];
      if (c && c !== td) c.classList.add('fc-cross-line');
    }
    for (let j = 0; j < tr.cells.length; j++) {
      const c = tr.cells[j];
      if (c && c !== td) c.classList.add('fc-cross-line');
    }
    td.classList.add('fc-cross-active');
    this.cell = td;
  }
};

// ===== v297 Excel 式框选数字求和 =====
// 在带 data-fcnum 的单元格上按住鼠标拖出矩形，选中格高亮，右下角实时显示 求和/计数/平均值。
// 单击（未拖动）不拦截，仍走原单元格编辑；拖动才进入框选模式。
const FcRangeSum = {
  container: null, startPt: null, selecting: false, moved: false,
  sumbar: null, lastRange: null,

  ensureBar() {
    let bar = document.getElementById('fc-range-sumbar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'fc-range-sumbar';
      document.body.appendChild(bar);
    }
    this.sumbar = bar;
    return bar;
  },

  hideBar() {
    if (this.sumbar) this.sumbar.style.display = 'none';
  },

  clearSelection() {
    document.querySelectorAll('.fc-range-sel').forEach(el => el.classList.remove('fc-range-sel'));
    document.querySelectorAll('.fc-range-in').forEach(el => el.classList.remove('fc-range-in'));
    document.body.classList.remove('fc-range-selecting');
    this.selecting = false; this.moved = false; this.container = null; this.startPt = null; this.startIdx = null;
  },

  // 在容器内框选 data-fcnum 单元格：预测主表按矩形，SKU 弹窗历史网格按月份连续区间
  paint(x1, y1, x2, y2) {
    if (!this.container) return;
    if (this.container.classList.contains('fc-hist-grid')) { this.paintHistRange(x2, y2); return; }
    const left = Math.min(x1, x2), right = Math.max(x1, x2);
    const top = Math.min(y1, y2), bottom = Math.max(y1, y2);
    const picked = [];
    this.container.querySelectorAll('[data-fcnum]').forEach(cell => {
      const r = cell.getBoundingClientRect();
      // v323：严格相交（避免矩形边界恰好贴合行/列时误带相邻格）
      if (!(r.right > left && r.left < right && r.bottom > top && r.top < bottom)) return;
      // v323：横向滚动时非冻结列会滑到冻结列下方，getBoundingClientRect 仍与选区重叠，
      // 但视觉上被冻结列遮住；用命中测试只保留最上层可见单元格，避免隐藏格被计入求和
      const ix = (Math.max(left, r.left) + Math.min(right, r.right)) / 2;
      const iy = (Math.max(top, r.top) + Math.min(bottom, r.bottom)) / 2;
      const topEl = document.elementFromPoint(ix, iy);
      if (!topEl || !cell.contains(topEl)) return;
      picked.push(cell);
    });
    this.applyPicked(picked);
  },

  // v304：SKU 弹窗历史销量 24 个月按 6 列折行排列，按「行优先连续区间」选——从起点格按月份顺序连续选到终点格
  // （例：2601 → 2607 = 2601~2607 共 7 个月；不再按矩形把两整行 12 格都选上）
  paintHistRange(x, y) {
    const items = Array.from(this.container.querySelectorAll('.fc-detail-item'));
    if (!items.length) return;
    // 鼠标所在（或离鼠标最近）的格子 = 终点
    let endIdx = -1, best = Infinity;
    items.forEach((it, i) => {
      const r = it.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : (x > r.right ? x - r.right : 0);
      const dy = y < r.top ? r.top - y : (y > r.bottom ? y - r.bottom : 0);
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; endIdx = i; }
    });
    if (endIdx < 0) return;
    const startIdx = (this.startIdx != null) ? this.startIdx : endIdx;
    const a = Math.min(startIdx, endIdx), b = Math.max(startIdx, endIdx);
    items.forEach((it, i) => it.classList.toggle('fc-range-in', i >= a && i <= b));
    const picked = [];
    for (let i = a; i <= b; i++) { const s = items[i].querySelector('[data-fcnum]'); if (s) picked.push(s); }
    this.applyPicked(picked);
  },

  // 统一处理选中高亮 + 右下角求和浮层
  applyPicked(picked) {
    const inSel = new Set(picked);
    if (this.container) this.container.querySelectorAll('[data-fcnum]').forEach(cell => {
      if (inSel.has(cell)) cell.classList.add('fc-range-sel');
      else cell.classList.remove('fc-range-sel');
    });
    let sum = 0, count = 0;
    picked.forEach(cell => {
      const n = parseFloat(String(cell.getAttribute('data-fcnum')).replace(/,/g, ''));
      if (!isNaN(n)) { sum += n; count++; }
    });
    this.lastRange = { sum, count };
    const bar = this.ensureBar();
    if (count > 0) {
      const avg = (sum / count);
      const fmt = (n) => Number.isInteger(n) ? String(n) : (Math.round(n * 100) / 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
      bar.innerHTML = `<div class="fc-sum-item"><label>求和</label><strong>${fmt(sum)}</strong></div>` +
        `<div class="fc-sum-item"><label>平均值</label><strong>${fmt(avg)}</strong></div>` +
        `<div class="fc-sum-item fc-sum-count">计数 ${count}</div>`;
      bar.style.display = 'flex';
    } else {
      bar.style.display = 'none';
    }
  },

  onDown(e) {
    // 只响应主键；起点是数字单元格或数字格所在的历史条目（弹窗格子小，宽松起点）
    if (e.button !== 0) return;
    let cell = e.target.closest('[data-fcnum]');
    if (!cell && e.target.closest('.fc-hist-grid')) cell = e.target.closest('.fc-detail-item');
    if (!cell) { this.clearSelection(); this.hideBar(); return; }
    // 找到承载框选的容器：主表表格 / 弹窗历史网格 / 弹窗其他平台预估表
    const scope = cell.closest('.forecast-table') || cell.closest('.fc-hist-grid') || cell.closest('.fc-oth-tbl');
    if (!scope) return;
    this.container = scope;
    this.startPt = { x: e.clientX, y: e.clientY };
    this.selecting = true; this.moved = false;
    this.lastRange = null;
    // v304：历史网格记录起点格子序号（连续区间选择用）
    this.startIdx = null;
    if (scope.classList.contains('fc-hist-grid')) {
      const items = Array.from(scope.querySelectorAll('.fc-detail-item'));
      const it = cell.closest('.fc-detail-item');
      this.startIdx = it ? items.indexOf(it) : null;
    }
  },

  onMove(e) {
    if (!this.selecting || !this.startPt) return;
    const dx = e.clientX - this.startPt.x, dy = e.clientY - this.startPt.y;
    if (!this.moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return; // v298：阈值降到2px，弹窗小格拖选更灵敏
    if (!this.moved) { this.moved = true; document.body.classList.add('fc-range-selecting'); FcCrossHighlight.clear(); }
    this.paint(this.startPt.x, this.startPt.y, e.clientX, e.clientY);
  },

  onUp() {
    if (!this.selecting) return;
    // 拖动过：抑制本次 click（避免误触发编辑），保留选中与求和浮层
    // v304：suppress 窗口延长到 350ms —— 松手后浏览器紧跟派发的 click 常在 setTimeout(0) 之后才到，
    //       之前会被全局 click 监听当成"点了空白"而清掉选区/浮层（跨格拖选一松手就没了）
    if (this.moved) {
      this.suppressClick = true;
      clearTimeout(this._supTimer);
      this._supTimer = setTimeout(() => { this.suppressClick = false; }, 350);
    } else {
      this.clearSelection(); this.hideBar();
    }
    this.selecting = false;
  },

  // 供 startEdit 调用：框选拖动后本次点击不算编辑
  shouldSuppressClick() { return !!this.suppressClick; },
};

// 全局绑定一次（拖拽框选）
document.addEventListener('mousedown', (e) => FcRangeSum.onDown(e));
document.addEventListener('mousemove', (e) => FcRangeSum.onMove(e));
document.addEventListener('mouseup', () => FcRangeSum.onUp());
document.addEventListener('click', (e) => {
  // v304：拖选松手带出的那次 click 不清选区/求和浮层
  if (FcRangeSum.suppressClick) return;
  // v365：单击预测表数据单元格 → 十字方向淡色高亮；点表外或按钮时清除
  FcCrossHighlight.onClick(e);
  // 点击非数字单元格、非求和浮层时清除框选
  if (!e.target.closest('[data-fcnum]') && !e.target.closest('#fc-range-sumbar')) {
    FcRangeSum.clearSelection(); FcRangeSum.hideBar();
  }
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && typeof FcCrossHighlight !== 'undefined') FcCrossHighlight.clear(); });

// Excel 日期序列号（如 46568）转短日期 yyyy-mm-dd；已是日期文本则原样返回。
function fcShortDate(v) {
  if (v === '' || v == null) return v;
  const s = String(v).trim();
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n >= 20000 && n <= 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
      return d.toISOString().slice(0, 10);
    }
  }
  return s;
}
// ===== v298 打标 / 格式化 =====
// 百分比字段：源值可能是 0.044（小数）也可能已是 4.4（百分数），统一显示成 "4.4%"。
const FC_PCT_FIELDS = new Set(['afterSalesRate', 'companyProfit']); // v387：公司级利润按百分比显示（两位小数）；v381 三列利润率已合并为一列
function fcPct(v) {
  if (v === '' || v == null) return v;
  const s = String(v).trim();
  if (s.includes('%')) return s;
  const n = parseFloat(s);
  if (isNaN(n)) return s;
  // 绝对值 <=1 视为小数比例（0.044 → 4.4%），否则视为已是百分数（4.4 → 4.4%）
  const pct = Math.abs(n) <= 1 ? n * 100 : n;
  return (Math.round(pct * 100) / 100) + '%';
}
// 取售后率数值（统一成百分数口径，如 0.044 / 4.4 → 4.4）
function fcRateNum(v) {
  const n = parseFloat(String(v ?? '').replace('%', ''));
  if (isNaN(n)) return 0;
  // 四舍五入消除 0.044*100=4.3999 的浮点误差，保证 4.4% 边界可达
  return Math.abs(n) <= 1 ? Math.round(n * 10000) / 100 : n;
}
// v300：其他品类（减震器/车盖之外）1.5倍品类售后率阈值表，单位 %。来源：运营给的品类售后率表。
// 无论哪个渠道，售后率 ≥ 对应阈值即打「高售后」。
const FC_AFTERSALES_THRESHOLDS = {
  '燃油泵': 3.79, '半轴': 6.25, '进气歧管': 5.57, '汽车大灯总成': 3.79,
  '汽车交流发电机': 7.16, '轮毂单元': 3.37, '分电器': 3.87, '化油器': 4.16,
  '改装大灯': 9.02, '空气流量传感器': 4.56, '后视镜': 3.50, '后保险杠': 6.15,
  '刹车组合': 6.17, '轮毂垫片': 3.82, '汽车尾灯M': 5.51, '汽车水泵': 3.34,
  '电子节气门阀体': 4.90, '转向器': 3.86, '鼓风机': 4.59, '气门室盖': 2.98,
  '脚踏板': 9.25, '排气歧管': 8.00, '水泵节温器组合': 4.89, '散热器风扇': 4.00,
  '控制臂': 2.47, '电动车窗开关': 12.33, '卡钳': 3.22, '手动工具': 1.94,
  '玻璃升降器': 3.77, '前保险杠': 4.51, '散热器': 3.86, '汽车尾灯': 12.94,
  '水泵组合': 6.21, '原装风扇': 3.18, '空气悬挂气泵': 10.07, '涡轮增压器': 8.79,
  '喷油嘴': 5.46, '燃油泵总成': 4.81, '行李架': 4.93, '汽车大灯总成汽车尾灯M组合': 2.30,
  '氧传感器': 7.17, 'EGR阀': 6.19, '凸轮轴位置传感器': 7.14, '转向助力泵': 5.30,
  '空调压缩机': 42.39, '高压油泵': 10.82, '后玻璃挡': 7.41, '气弹簧': 30.00,
  '拖车臂': 6.00, '点火线圈': 7.12, '差速器': 8.06, '散热管维修包': 6.62,
  '保险杠骨架': 6.25, 'ABS传感器': 2.64, '高性能燃油泵': 4.07, '传动轴': 2.50,
  'HID灯泡': 1.50, '变速箱线路板': 3.19, '怠速控制阀': 3.08, '脚垫': 28.57,
  '胎压检测传感器': 10.40, 'VVT阀': 5.84, '在线产品': 8.33, '碳罐排气电磁阀': 2.40,
  '退件产品': 0.00, '曲轴位置传感器': 150.00, '集风罩': 60.00, '尾门': 150.00,
  '汽车尾门电动撑杆': 9.38, '中冷器': 2.05, '氮氧传感器': 30.00, '雪橇固定架': 21.43,
  '尾喉': 3.78, '车顶水箱': 7.89, '碳罐电磁阀（碳罐清洗阀）': 4.29, '正时链条套件': 6.43,
  '门把手底座': 2.21, '拖车控制器': 3.57, '节气门阀体': 2.54, '进气管': 0.40,
  '机械油泵': 0.64
};
// 品类名 → 阈值：精确匹配优先；匹配不到再双向包含，取最具体的（最长的 key），避免"汽车尾灯"抢走"汽车尾灯M"
function fcCategoryThreshold(category) {
  const n = normalizeText(category);
  if (!n) return null;
  for (const k in FC_AFTERSALES_THRESHOLDS) {
    if (normalizeText(k) === n) return FC_AFTERSALES_THRESHOLDS[k];
  }
  let best = null, bestLen = 0;
  for (const k in FC_AFTERSALES_THRESHOLDS) {
    const nk = normalizeText(k);
    if (!nk) continue;
    if (n.includes(nk) || nk.includes(n)) {
      if (nk.length > bestLen) { bestLen = nk.length; best = FC_AFTERSALES_THRESHOLDS[k]; }
    }
  }
  return best;
}
// 高售后打标：按品类（displayName，列名「品类」）。
// ①减震器/车盖：按渠道区分——减震器 渠道1≥4.4%/非渠道1≥10%；车盖 渠道1≥8%/非渠道1≥16%
// ②其他品类：查 1.5 倍阈值表，不区分渠道（v300）
function fcHighAfterSales(row) {
  const name = normalizeText(row.displayName || '');
  const isShock = name.includes('减震器') || name.includes('减震');
  const isCover = name.includes('车盖');
  const rate = fcRateNum(row.afterSalesRate);
  if (isShock || isCover) {
    const ch = cleanChannelName(row.channel || '');
    const isCh1 = ch === '渠道1';
    const threshold = isShock ? (isCh1 ? 4.4 : 10) : (isCh1 ? 8 : 16);
    return rate >= threshold;
  }
  const th = fcCategoryThreshold(name);
  if (th == null) return false;
  // 阈值为 0（退件产品）时，只有确有售后率才标，避免空售后率被误标
  return th > 0 ? rate >= th : rate > 0;
}
// v332：滞销打标 —— 库龄大于180库存（T-2）有数值（>0）
function fcSlowMoving(row) {
  const n = fcNum(row.aged180Stock);
  return !isNaN(n) && n > 0;
}
// 负利润打标：v381 改看「公司级利润」——数值 < 0 即负利润（兼容带 % / 千分位）
// v387：物流负责人规则——FBA 统一周媛媛；车厢盖 统一董斌伟（陈雨微的沃尔玛车盖归陈雨微）；其余黄良耿
function fcLogisticsOwner(row) {
  const fba = String((row && row.isFba) == null ? '' : row.isFba).trim().toLowerCase();
  const isFba = fba === '是' || fba === 'y' || fba === 'yes' || fba === 'true' || fba === '1' || fba === 'fba';
  if (isFba) return '周媛媛';
  const cat = String((row && row.bigCategory) || '') + ' ' + String((row && row.displayName) || '');
  if (cat.indexOf('车厢') !== -1) {
    const op = String((row && row.opManager) || '').trim();
    if (op === '陈雨微') return '陈雨微'; // 陈雨微名下即沃尔玛车盖
    return '董斌伟';
  }
  return '黄良耿';
}
function fcNegativeProfit(row) {
  const n = parseFloat(String(row && row.companyProfit != null ? row.companyProfit : '').replace(/[,%\s]/g, ''));
  return !isNaN(n) && n < 0;
}
// 预测单元格显示值：覆盖时间节点转短日期；利润率/售后率转百分比
function fcCellDisplay(f, val) {
  if (f === 'p6OnShelfDate') return fcShortDate(val) || '-'; // v339：5 键未匹配上填 -
  if (f === 'p6OnShelfQty') return (val === '' || val == null) ? '-' : val; // v378：5 键未匹配上填 -
  if (f === 'coverNode' || f === 'p6StockoutDate') return fcShortDate(val);
  if (FC_PCT_FIELDS.has(f)) return fcPct(val);
  return val;
}

// ===== v301 预测工具：品类系数 + 逐月递推 =====
// 来源：桌面「品类系数.xlsx」/ sheet「各品类系数」。左侧渠道1 区块（H列大类 + K:W 系数），右侧渠道234 区块（X列大类 + AA:AM 系数）。
// 数组顺序 = FC_PRED_MONTHS ['2612', 2701..2712]（13 个月），对应 Excel K→W 与 AA→AM。
const FC_PRED_MONTHS = ['2612', ...FUTURE_MONTHS];
const FC_COEF_CH1 = {
  '车厢盖': [0.99, 0.84, 1.11, 1.24, 0.97, 1.00, 0.97, 0.98, 0.95, 0.98, 1.06, 1.06, 0.99],
  '保险杠': [0.95, 0.87, 1.12, 1.34, 1.00, 0.95, 0.89, 1.02, 1.00, 0.90, 1.00, 1.05, 0.95],
  '大灯':   [0.99, 1.01, 1.07, 1.19, 0.95, 0.96, 0.91, 1.05, 1.05, 1.01, 1.09, 1.05, 0.99],
  '鼓风机': [1.10, 1.10, 0.82, 1.06, 1.02, 1.23, 1.19, 0.95, 0.95, 0.97, 1.07, 0.95, 1.10],
  '后视镜': [1.03, 1.04, 1.06, 1.17, 0.93, 1.00, 0.96, 1.00, 1.08, 0.97, 1.08, 0.96, 1.03],
  '减震器': [0.91, 1.10, 1.18, 1.30, 0.90, 0.90, 0.98, 1.02, 1.08, 1.00, 1.10, 0.93, 0.91],
  '空流传感': [0.96, 1.10, 0.99, 1.13, 0.87, 1.00, 1.00, 0.98, 1.08, 0.90, 1.05, 0.96, 0.96],
  '控制臂': [0.90, 1.06, 1.00, 1.20, 0.95, 1.00, 1.08, 1.05, 1.05, 0.98, 1.02, 0.84, 0.90],
  '轮毂单元': [0.90, 1.10, 1.15, 1.35, 0.87, 1.05, 1.00, 1.03, 1.05, 0.98, 1.04, 0.88, 0.90],
  '散热器': [0.90, 1.00, 1.15, 1.30, 1.00, 1.02, 1.20, 1.11, 1.00, 0.90, 0.95, 0.95, 0.90],
  '尾灯':   [0.95, 1.14, 1.18, 1.10, 0.90, 0.99, 0.93, 1.08, 1.00, 0.97, 1.00, 0.95, 0.95],
  '行李架': [1.10, 0.84, 1.03, 1.30, 1.08, 1.21, 1.03, 0.96, 0.81, 0.79, 0.97, 1.06, 1.10],
  '氧传感': [0.89, 1.04, 1.10, 1.18, 0.89, 0.98, 0.80, 1.01, 1.20, 0.98, 0.90, 0.90, 0.89],
  '其他':   [0.93, 1.14, 1.07, 1.22, 0.93, 0.95, 0.93, 0.95, 1.00, 0.95, 0.98, 0.93, 0.93],
  '半轴':   [0.88, 1.10, 1.20, 1.30, 0.90, 0.90, 0.82, 1.09, 1.07, 1.01, 1.16, 0.86, 0.85],
};
const FC_COEF_CH234 = {
  'EG阀':     [0.90, 1.10, 1.20, 1.20, 0.90, 1.05, 0.95, 1.00, 1.00, 0.90, 1.10, 0.90, 0.90],
  '半轴':     [0.80, 1.20, 1.20, 1.50, 0.90, 1.00, 0.90, 1.00, 1.10, 1.00, 1.00, 0.95, 0.80],
  '保险杠':   [0.90, 0.90, 1.30, 1.20, 1.00, 1.00, 1.05, 0.90, 1.00, 1.00, 1.10, 1.10, 0.90],
  '玻璃升降器': [0.90, 1.10, 1.15, 1.20, 1.00, 0.95, 1.00, 1.10, 1.05, 1.05, 1.05, 0.95, 0.90],
  '车厢盖':   [0.90, 0.90, 1.15, 1.30, 1.00, 1.00, 1.10, 0.95, 1.00, 1.00, 1.15, 1.20, 0.90],
  '传感器':   [0.85, 1.20, 1.05, 1.40, 0.95, 0.90, 0.90, 0.95, 1.00, 0.95, 1.10, 1.10, 0.85],
  '点火线圈': [0.90, 1.10, 1.30, 1.15, 0.80, 1.00, 1.00, 1.00, 1.10, 1.05, 1.15, 1.05, 0.90],
  '分电器':   [0.95, 1.20, 1.10, 1.20, 1.00, 0.95, 1.10, 1.00, 0.95, 1.00, 0.95, 1.00, 0.95],
  '后视镜':   [1.10, 1.00, 1.10, 1.25, 0.90, 1.00, 1.00, 0.95, 1.15, 1.00, 1.20, 1.10, 1.10],
  '减震器':   [0.80, 1.00, 1.20, 1.40, 0.95, 0.95, 1.00, 1.05, 1.15, 1.00, 1.10, 1.00, 0.80],
  '卡钳':     [0.80, 1.20, 1.10, 1.40, 1.10, 0.98, 1.00, 0.90, 1.10, 1.10, 0.80, 1.00, 0.80],
  '控制臂':   [0.80, 1.10, 1.54, 1.50, 0.95, 0.95, 1.07, 1.00, 1.30, 1.10, 1.20, 1.10, 0.80],
  '轮毂垫片': [0.95, 1.00, 1.10, 1.30, 0.90, 1.15, 1.05, 1.15, 0.95, 1.10, 1.00, 1.00, 0.95],
  '大灯':     [0.95, 0.80, 1.25, 1.50, 0.95, 0.95, 1.05, 1.00, 1.05, 1.00, 1.05, 1.45, 0.95],
  '手动工具': [1.10, 0.95, 1.10, 1.30, 1.00, 0.90, 1.00, 1.00, 0.90, 1.00, 1.00, 0.95, 1.10],
  '散热器':   [0.80, 1.00, 1.10, 1.10, 1.00, 0.95, 1.10, 1.20, 1.05, 1.10, 1.50, 0.90, 0.80],
  '转向器':   [0.95, 1.20, 1.10, 1.30, 1.10, 1.00, 0.90, 1.00, 1.40, 0.90, 1.00, 1.20, 0.95],
  '其他':     [1.00, 0.90, 1.20, 1.30, 0.90, 1.00, 0.95, 1.00, 0.95, 0.90, 1.05, 1.10, 1.00],
};
// 按渠道取系数表：渠道1 → FC_COEF_CH1；渠道2/3/4（非渠道1）→ FC_COEF_CH234。
// 大类在对应区块找不到时按该区块的「其他」行系数（用户规则 v301）。
function fcPredictCoef(row) {
  const isCh1 = cleanChannelName(row.channel || '') === '渠道1';
  const table = isCh1 ? FC_COEF_CH1 : FC_COEF_CH234;
  const cat = String(row.bigCategory || '').trim();
  const ncat = normalizeText(cat);
  let key = null;
  if (ncat) { for (const k in table) { if (normalizeText(k) === ncat) { key = k; break; } } }
  return { isCh1, group: isCh1 ? '渠道1' : '渠道234', cat, usedKey: key || '其他', fallback: !key, coefs: table[key || '其他'] || null };
}
// v356：SKU 弹窗「淡旺季」摘要（不显示系数）——按同一张品类系数表取未来 12 个月 2701–2712，
// 系数最高月=旺季、最低月=淡季（并列都列出）；大类不在表内时沿用「其他」系数。
function fcSeasonSummary(row) {
  const info = fcPredictCoef(row);
  const coefs = info.coefs;
  if (!coefs) return '-';
  const pairs = FUTURE_MONTHS.map((m, i) => [m, coefs[i + 1]]);
  const max = Math.max(...pairs.map(p => p[1]));
  const min = Math.min(...pairs.map(p => p[1]));
  // v358：月份直接显示「3月」而不是「2703」
  const mLbl = m => parseInt(String(m).slice(-2), 10) + '月';
  const hi = pairs.filter(p => p[1] === max).map(p => mLbl(p[0])).join('、');
  const lo = pairs.filter(p => p[1] === min).map(p => mLbl(p[0])).join('、');
  const parts = [];
  if (max > 1) parts.push('旺季 ' + hi);
  if (min < 1) parts.push('淡季 ' + lo);
  return parts.length ? parts.join(' / ') : '平季';
}
// 默认预测序列：2612 = ROUND(2611历史销量 × 2612系数, 0)；之后每月 = ROUND(上月值 × 当月系数, 0)
function fcPredictDefaults(row, coefInfo) {
  const base = parseFloat(String(row.h2611 ?? '').replace(/,/g, ''));
  if (isNaN(base) || !coefInfo.coefs) return FC_PRED_MONTHS.map(() => '');
  const vals = []; let prev = base;
  coefInfo.coefs.forEach(k => { const v = Math.round(prev * k); vals.push(String(v)); prev = v; });
  return vals;
}

// v297：删除 5 个发货月列（2611/2612/2701/2702/2703-发货，用户已在看板移除）；平台/渠道加入多选筛选。
// ===== v370：断点自适应 =====
// 屏幕越窄，预测表列 min-width 下限按系数压缩（数字列/月份列可明显变窄）；
// 跨断点 resize 时由 init 注册的 resize 监听触发重渲染（见 ForecastUI._onResize）。
function fcDenseBucket() {
  const w = (typeof window !== 'undefined' && window.innerWidth) || 1400;
  if (w <= 560) return 'xs';
  if (w <= 820) return 'sm';
  if (w <= 1100) return 'md';
  if (w <= 1400) return 'lg';
  return 'xl';
}
function fcDenseFactor() {
  switch (fcDenseBucket()) {
    case 'xs': return 0.70;
    case 'sm': return 0.74;
    case 'md': return 0.80;
    case 'lg': return 0.88;
    default: return 1;
  }
}
// v302：平台/渠道解冻（不 sticky）；渠道SKU/运营负责人保留 freeze；2701–2712 标 month（仅全部列视图冻结）
// v385：列设置初始默认不勾选（首次打开且本机无列偏好记录时生效；用户手动勾选/全部显示后即以用户选择为准）
// 覆盖两项可售天数 + 库龄大于180库存 + 2612历史销量 + 12月/1月 发货与交付列（含发货目标与整个发货分组）
const FC_DEFAULT_HIDDEN_COLS = [
  'fcOverseasDays', 'fcAvailableDays', 'aged180Stock', 'h2612',
  'augTarget', 'waitContainer', 'loading', 'waitShip', 'shipped', 'deliveryQty', 'remainingDelivery', 'logisticsPending',
  'nextMonthTarget', 'nextWaitContainer', 'nextLoading', 'nextWaitShip', 'nextShipped', 'nextDeliveryQty', 'nextRemainingDelivery',
];
const FORECAST_COLS_CORE = [
  { f: 'platform', l: '平台', filter: 'multi', filterKey: 'platform' },
  { f: 'channel', l: '渠道', filter: 'multi', filterKey: 'channel' },
  { f: 'channelSku', l: '渠道SKU', freeze: true, click: 'sku' },
  { f: 'opManager', l: '运营负责人', freeze: true, filter: 'multi', filterKey: 'op-manager' },
  // v383：发货规则列（仅计划看板嵌入态显示）：优先级（原发货看板列迁回）
  { f: '_shipPriority', l: '优先级', embedOnly: true, filter: 'multi', filterKey: 'priority' },
  ...FUTURE_MONTHS.map(m => ({ f: 'p' + m, l: m, edit: true, month: true })),
  { f: 'forecastNote', l: '预测备注', edit: true },
  { f: 'coverNode', l: '覆盖时间节点', edit: true },
  // v383：发货规则列（仅计划看板嵌入态显示）：建议发货量（150天水位缺口）+ 发货建议标签
  { f: '_shipQty', l: '建议发货量', embedOnly: true, compact: true, filter: 'numeric', filterKey: 'ship-qty' },
  { f: '_shipTags', l: '发货建议', embedOnly: true, minW: 130 },
  { f: 'shipTotal', l: '发货总量', edit: true },
  { f: 'shipNote', l: '发货备注', edit: true },
];
// 6平台表回灌的补充列（全部列视图）—— v297 精简：删除已在弹窗展示的字段（FBA/组合/PO/国家/新品标记/
// 优先级/30d/加权月销/正常月销/接单可取消天数/最新gmw/国内处理）以及历史月份列（历史全放 SKU 弹窗）。
// 保留显示名称/大类/销售状态供筛选，其余为看板仍需要的库存/交付/利润字段。
// ===== v381：整体交付明细（delivery）月份识别 =====
// 传的明细是哪个月（表头「1月目标 / 1月发货目标」等，或 mapDelivery 写入的 deliveryMonth），识别不到返回 ''
function fcDeliveryMonth() {
  const rows = Store.getData('delivery') || [];
  if (!rows.length) return '';
  const r0 = rows[0] || {};
  if (r0.deliveryMonth) return String(r0.deliveryMonth);
  for (const k in r0) {
    if (k.startsWith('_')) continue;
    const m = String(k).match(/^(\d{1,2})月(?:发货)?目标/);
    if (m) return m[1] + '月';
  }
  return '';
}
// 预测表「交付明细月」那组列的月份：只认当月 / 下月（当前 1月）；没有有效明细时回退下月占位
function fcDetailColMonth() {
  const dm = fcDeliveryMonth();
  return (dm && (dm === MONTH_NEXT || dm === MONTH_NOW)) ? dm : MONTH_NEXT;
}
// 刷新「交付明细月」列标签：1月发货目标(T) / 1月待装柜(T) …（随上传文件月份变化，换月不用改代码）
function fcSyncDetailColLabels() {
  if (typeof FORECAST_COLS_ALL === 'undefined') return;
  const mon = fcDetailColMonth();
  FORECAST_COLS_ALL.forEach(c => { if (c.detailCol) c.l = mon + c.detailCol + '(T)'; });
}
// 管理员上传页「整体交付明细」卡片标题：显示上传文件所属月份（传 1 月明细 → 1月整体交付明细）
function fcUpdateDeliveryCardTitle() {
  const el = document.getElementById('delivery-card-title');
  if (el) el.textContent = (fcDeliveryMonth() || MONTH_NOW) + '整体交付明细';
}

const FORECAST_COLS_ALL = [
  ...FORECAST_COLS_CORE,
  // v352：货品ID / 计划名字仅计划人员（全员只读）登录时显示；计划名字取 6平台表 planManager
  { f: 'goodsId', l: '货品ID', filter: 'multi', filterKey: 'goods-id', planOnly: true },
  { f: 'planManager', l: '计划名字', filter: 'multi', filterKey: 'plan-name', planOnly: true },
  { f: 'displayName', l: '品类', filter: 'multi', filterKey: 'name' },
  // v357：大类挪到「品类」旁边，保留多选筛选
  { f: 'bigCategory', l: '大类', filter: 'multi', filterKey: 'big-category' },
  { f: 'salesStatus', l: '销售状态', filter: 'multi', filterKey: 'status', compact: true },
  // v302：采购员/计划负责人挪进 SKU 详情弹窗，主表删除这两列
  { f: 'overseasTotal', l: '海外仓总库存(T-2)' },
  { f: 'inTransit', l: '在途(T-2)' },
  { f: 'domesticStock', l: '国内实仓库存(T)' },
  // v328：列名「采购订单」= 未收订单 + 待审批订单（v322 起紧跟国内实仓库存）
  { f: 'domesticOrder', l: '采购订单' },
  // v378：采购订单后依次加可售天数（海外仓 / 海外仓+在途）→ 库龄大于180库存
  // → 最近批次上架数量 → 最近批次上架日期 → 断货日期（两列从断货日期后挪到其前面）
  // v363：可售天数两列加数字筛选
  { f: 'fcOverseasDays', l: '海外仓可售天数', compact: true, filter: 'numeric', filterKey: 'overseas-days' },
  { f: 'fcAvailableDays', l: '海外仓+在途可售天数', compact: true, filter: 'numeric', filterKey: 'available-days' },
  { f: 'aged180Stock', l: '库龄大于180库存(T-2)' },
  { f: 'p6OnShelfQty', l: '最近批次上架数量', compact: true, filter: 'numeric', filterKey: 'on-shelf-qty' },
  { f: 'p6OnShelfDate', l: '最近批次上架日期', filter: 'numeric', filterKey: 'on-shelf-date', filterType: 'date' },
  { f: 'fcStockoutDate', l: '断货日期', filter: 'numeric', filterKey: 'stockout-date', filterType: 'date' },
  { f: 'h2612', l: '2612(T-2)历史销量' }, // v346：以 6平台表为准
  { f: 'augTarget', l: MONTH_NOW + '发货目标', filter: 'numeric', filterKey: 'aug-target' },
  // v302：这 7 列做成 Excel 式分组（默认收起，点 ＋ 展开/－ 收起）；v385：列名不再带 (T-2)
  { f: 'waitContainer', l: MONTH_NOW + '待装柜', group: 'ship' },
  { f: 'loading', l: MONTH_NOW + '装柜中', group: 'ship' },
  { f: 'waitShip', l: MONTH_NOW + '待发货', group: 'ship' },
  { f: 'shipped', l: MONTH_NOW + '已发货', group: 'ship' },
  { f: 'deliveryQty', l: MONTH_NOW + '交付数量', group: 'ship' },
  { f: 'remainingDelivery', l: MONTH_NOW + '剩余交付', group: 'ship' },
  { f: 'logisticsPending', l: MONTH_NOW + '物流未处理', group: 'ship' },
  // v381：交付明细月（当前 1 月）7 列：1月发货目标(T) + 6 列分组收起（标签随上传文件月份自动刷新）
  { f: 'nextMonthTarget', l: MONTH_NEXT + '发货目标(T)', detailCol: '发货目标', filter: 'numeric', filterKey: 'next-target' },
  { f: 'nextWaitContainer', l: MONTH_NEXT + '待装柜(T)', group: 'shipNext', detailCol: '待装柜' },
  { f: 'nextLoading', l: MONTH_NEXT + '装柜中(T)', group: 'shipNext', detailCol: '装柜中' },
  { f: 'nextWaitShip', l: MONTH_NEXT + '待发货(T)', group: 'shipNext', detailCol: '待发货' },
  { f: 'nextShipped', l: MONTH_NEXT + '已发货(T)', group: 'shipNext', detailCol: '已发货' },
  { f: 'nextDeliveryQty', l: MONTH_NEXT + '交付数量(T)', group: 'shipNext', detailCol: '交付数量' },
  { f: 'nextRemainingDelivery', l: MONTH_NEXT + '剩余交付(T)', group: 'shipNext', detailCol: '剩余交付' },
  // v388：生产周期/起订量/箱规列收窄（原默认 90px 留白太开），数值列紧凑显示
  { f: 'productionCycle', l: '生产周期', compact: true, minW: 70 },
  { f: 'moq', l: '起订量', compact: true, minW: 58 },
  { f: 'boxSpec', l: '箱规', compact: true, minW: 58 },
  // v381：累计/实时/预估利润率三列合并成「公司级利润」一列；售后率紧跟其后
  { f: 'companyProfit', l: '公司级利润' },
  // v388：售后率支持表头数字筛选（按百分比数值，如输入 5 表示 5%）
  { f: 'afterSalesRate', l: '售后率', compact: true, minW: 66, filter: 'numeric', filterKey: 'after-sales' },
  { f: 'approvalNote', l: '陈总年底备货备注' },
  // v310/v311：剩余年底备货量 + 年底备货量公式两列（紧跟陈总年底备货备注后）
  // v331：剩余年底备货量 / 公式建议 加表头数字筛选（大于/小于/等于/介于）
  { f: 'fcYearEndQty', l: '剩余年底备货量', compact: true, minW: 76, filter: 'numeric', filterKey: 'year-end-qty' },
  // v324：公式备注（加单 / 暂缓，有呆滞风险 / 不加单…）加入表头多选筛选；公式建议是数值，走数字筛选
  { f: 'fcFormulaSuggest', l: '公式建议', compact: true, narrow: true, minW: 56, filter: 'numeric', filterKey: 'formula-suggest' },
  { f: 'fcFormulaNote', l: '公式备注', compact: true, narrow: true, minW: 96, filter: 'multi', filterKey: 'formula-note' },
];

// v314：SKU 详情弹窗销量趋势图（2025-1 – 2026-12 历史 + 2701–2712 在线实时预估，标历史最高/最低点与数值）
// v333：同一 SKU 同一渠道1 下，其他平台而且其他运营的在线预估（弹窗用；按 平台+运营 合并 2701–2712）
function fcCh1OtherPlatforms(row, allRows) {
  if (!row || cleanChannelName(row.channel) !== '渠道1') return [];
  const sku = normalizeText(String(row.channelSku || ''));
  if (!sku) return [];
  const selfPlat = normalizeText(String(row.platform || ''));
  const selfOp = normalizeText(String(row.opManager || ''));
  const groups = new Map();
  (allRows || []).forEach(r => {
    if (cleanChannelName(r.channel) !== '渠道1') return;
    if (normalizeText(String(r.channelSku || '')) !== sku) return;
    if (normalizeText(String(r.platform || '')) === selfPlat) return;
    if (!fcValidOpName(r.opManager)) return;
    if (normalizeText(String(r.opManager || '')) === selfOp) return;
    const key = normalizeText(String(r.platform || '')) + '|' + normalizeText(String(r.opManager || ''));
    let g = groups.get(key);
    if (!g) { g = { platform: r.platform || '', opManager: r.opManager || '', vals: {}, has: false }; groups.set(key, g); }
    FUTURE_MONTHS.forEach(m => {
      const v = fcNum(r['p' + m]);
      // 只有真正填了预估（>0）的平台/运营才算「有」，全 0 的不展示
      if (!isNaN(v)) { g.vals[m] = (g.vals[m] || 0) + v; if (v > 0) g.has = true; }
    });
  });
  return [...groups.values()].filter(g => g.has);
}

function fcHistTrendSvg(row, otherSeries) {
  const histMonths = HIST2_MONTHS.concat(HIST_MONTHS);
  const futMonths = FUTURE_MONTHS;
  const months = histMonths.concat(futMonths);
  const parseV = (v) => {
    const n = parseFloat(String(v ?? '').replace(/,/g, ''));
    return isNaN(n) ? null : n;
  };
  // v333：同 SKU 渠道1 其他平台运营的在线预估（灰虚线）——仅当传入且未来月有值才画
  const others = (Array.isArray(otherSeries) ? otherSeries : []).filter(s => s && s.vals)
    .map(s => ({
      label: s.platform ? (s.platform + (s.opManager ? ' · ' + s.opManager : '')) : (s.label || ''),
      series: futMonths.map((m, j) => ({ i: histMonths.length + j, m, v: parseV(s.vals[m]) }))
    }))
    .filter(s => s.series.some(d => d.v != null));
  const data = months.map((m, i) => ({
    m, i, fut: i >= histMonths.length,
    v: parseV(i < histMonths.length ? row['h' + m] : row['p' + m])
  }));
  const histNums = data.filter(d => !d.fut && d.v != null);
  const futNums = data.filter(d => d.fut && d.v != null);
  if (!histNums.length && !futNums.length && !others.length) return '<div class="fc-trend-empty">暂无历史销量及在线预估数据</div>';
  // 只画到最后一个有预估值的月份，避免右侧大片空白；至少覆盖 24 个历史月；v333 其他平台预估更远也覆盖
  const extraLast = others.reduce((mx, s) => {
    const last = s.series.filter(d => d.v != null).pop();
    return last ? Math.max(mx, last.i + 1) : mx;
  }, 0);
  const n = Math.max(histMonths.length, futNums.length ? futNums[futNums.length - 1].i + 1 : histMonths.length, extraLast);
  const shown = data.slice(0, n);
  const allNums = shown.filter(d => d.v != null).map(d => d.v);
  others.forEach(s => s.series.forEach(d => { if (d.v != null && d.i < n) allNums.push(d.v); }));
  if (!allNums.length) return '<div class="fc-trend-empty">暂无历史销量及在线预估数据</div>';
  const maxV = Math.max(...allNums);
  const minV = Math.min(...allNums);
  const W = 680, H = 162, L = 38, R = 16, T = 24, B = 24;
  const top = maxV > 0 ? maxV * 1.22 : 1;
  const bottom = minV < 0 ? minV * 1.15 : 0;
  const x = (i) => L + (W - L - R) * (n > 1 ? i / (n - 1) : 0.5);
  const y = (v) => T + (H - T - B) * (1 - (v - bottom) / (top - bottom));
  const baseY = y(Math.max(0, bottom));
  // 按连续有值的点分段画线/面积（缺月留断点）；未来段从最后一个历史点接续
  const toSegs = (pts) => {
    const segs = []; let cur = [];
    pts.forEach(d => {
      if (d.v != null) cur.push([x(d.i), y(d.v)]);
      else if (cur.length) { segs.push(cur); cur = []; }
    });
    if (cur.length) segs.push(cur);
    return segs;
  };
  const histSegs = toSegs(shown.filter(d => !d.fut));
  const lastHist = histNums.length ? histNums[histNums.length - 1] : null;
  const futPts = shown.filter(d => d.fut);
  if (lastHist && futPts.length && futPts[0].v != null) futPts.unshift(lastHist); // 2612 → 2701 连线
  const futSegs = toSegs(futPts);
  const drawSeries = (segs, color, fill, dashed, width) => {
    const lines = segs.map(pts => `<polyline points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dashed ? ' stroke-dasharray="5 3"' : ''}/>`).join('');
    const areas = segs.map(pts => {
      if (pts.length < 2) return '';
      const firstX = pts[0][0].toFixed(1), lastX = pts[pts.length - 1][0].toFixed(1);
      return `<polygon points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')} ${lastX},${baseY} ${firstX},${baseY}" fill="${fill}"/>`;
    }).join('');
    return areas + lines;
  };
  // v333：其他平台预估用灰虚线垫在自己的线下面
  const otherSvg = others.map(s => drawSeries(toSegs(s.series.filter(d => d.i < n)), '#94a3b8', 'rgba(148,163,184,0.06)', true, 1.6)).join('');
  const series = otherSvg +
    drawSeries(histSegs, '#2563eb', 'rgba(37,99,235,0.10)', false, 1.8) +
    drawSeries(futSegs, '#ea580c', 'rgba(234,88,12,0.10)', true, 2);
  const ticks = bottom < 0 ? [bottom, 0, maxV / 2, maxV] : [0, maxV / 2, maxV];
  const grid = ticks.map((v, i) => {
    const yy = y(v).toFixed(1);
    return `<line x1="${L}" y1="${yy}" x2="${W - R}" y2="${yy}" stroke="#e2e8f0" stroke-width="1"${i > 0 ? ' stroke-dasharray="3 3"' : ''}/>` +
      `<text x="${L - 6}" y="${(parseFloat(yy) + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#94a3b8">${Math.round(v)}</text>`;
  }).join('');
  const tickIdx = [0, 6, 12, 18, 23, 24, 30, 35].filter(i => i < n);
  if (n - 1 >= histMonths.length && !tickIdx.includes(n - 1)) tickIdx.push(n - 1);
  const xTicks = tickIdx.sort((a, b) => a - b).map(i => {
    const anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
    return `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}" font-size="9" fill="${i >= histMonths.length ? '#c2410c' : '#94a3b8'}">${months[i]}</text>`;
  }).join('');
  // 2612 / 2701 之间的竖向分界线（历史 vs 在线预估）
  const splitX = x(histMonths.length - 0.5);
  const divider = futNums.length ? `<line x1="${splitX.toFixed(1)}" y1="${T - 4}" x2="${splitX.toFixed(1)}" y2="${baseY}" stroke="#fdba74" stroke-width="1" stroke-dasharray="3 3"/>` : '';
  const dots = shown.filter(d => d.v != null).map(d => {
    const r = d.fut ? 2.8 : 2.2, fill = d.fut ? '#ea580c' : '#2563eb';
    return `<circle cx="${x(d.i).toFixed(1)}" cy="${y(d.v).toFixed(1)}" r="${r}" fill="${fill}" stroke="#fff" stroke-width="1"><title>${d.fut ? '在线预估' : '历史'} ${d.m}：${d.v}</title></circle>`;
  }).join('');
  // v333：其他平台预估灰点（带平台/运营 tooltip）
  const otherDots = others.map(s => s.series.filter(d => d.v != null && d.i < n).map(d =>
    `<circle cx="${x(d.i).toFixed(1)}" cy="${y(d.v).toFixed(1)}" r="2" fill="#94a3b8" stroke="#fff" stroke-width="0.8"><title>${escapeHtml(s.label)} 在线预估 ${d.m}：${d.v}</title></circle>`).join('')).join('');
  // v314/v315：历史最高/最低销量点与数值直接标在图上；最低排除当月（当月未过完，销量不全）
  const peak = histNums.length ? histNums.reduce((a, b) => b.v > a.v ? b : a) : null;  const curHistMonth = String(M_NOW.year).slice(-2) + MM(M_NOW.month);
  const troughPool = histNums.filter(d => d.m !== curHistMonth);
  const troughNums = troughPool.length ? troughPool : histNums;
  const trough = troughNums.length ? troughNums.reduce((a, b) => b.v < a.v ? b : a) : null;
  const markPoint = (d, text, color, dy) => {
    if (!d) return '';
    const cx = x(d.i).toFixed(1), cy = y(d.v).toFixed(1);
    const anchor = d.i <= 1 ? 'start' : (d.i >= n - 2 ? 'end' : 'middle');
    return `<circle cx="${cx}" cy="${cy}" r="4.2" fill="${color}" stroke="#fff" stroke-width="1.5"/>` +
      `<text x="${cx}" y="${(y(d.v) + dy).toFixed(1)}" text-anchor="${anchor}" font-size="10" font-weight="700" fill="${color}" stroke="#fff" stroke-width="3" paint-order="stroke">${text}</text>`;
  };
  const marks = (peak ? markPoint(peak, '峰值 ' + peak.v, '#dc2626', -10) : '') +
    (trough && (!peak || trough.i !== peak.i) ? markPoint(trough, '最低 ' + trough.v, '#059669', 15) : '');
  // v387：只保留「在线预估合计」，且只合计到 2707（历史最高/最低/近12月均值文字去掉，图上红绿点与标注仍在）
  // v394：下方加回「历史月均」（历史有值月份的简单平均，放右下角 summary 左侧）
  const futTo07 = futNums.filter(d => String(d.m) <= '2707');
  const futSum = futTo07.length ? futTo07.reduce((s, d) => s + d.v, 0) : null;
  const summary = futSum != null
    ? `在线预估合计 ${Math.round(futSum * 10) / 10}（${futTo07[0].m}–${futTo07[futTo07.length - 1].m}）`
    : '';
  const histAvg = histNums.length ? Math.round(histNums.reduce((s, d) => s + d.v, 0) / histNums.length * 10) / 10 : null;
  const histAvgText = histAvg != null ? `历史月均 ${histAvg}（${histNums[0].m}–${histNums[histNums.length - 1].m}）` : '';
  // v384：鼠标移动到节点/月份上显示浮层（历史销量（实际）+ 在线实时预估），替代浏览器原生 title
  // v385：同时显示明显十字亮标（当月竖带 + 竖向虚线 + 水平虚线 + 数据点大圆点，浮层只显示有值的那一行）
  const colStep = n > 1 ? (W - L - R) / (n - 1) : (W - L - R);
  const hitRects = shown.map(d => {
    const cx = x(d.i), rx = Math.max(L - 6, cx - colStep / 2), rw = Math.max(6, Math.min(W - R, cx + colStep / 2) - rx);
    const hv = (!d.fut && d.v != null) ? String(d.v) : '';
    const fv = (d.fut && d.v != null) ? String(d.v) : '';
    return `<rect class="fc-trend-hit" x="${rx.toFixed(1)}" y="${T - 8}" width="${rw.toFixed(1)}" height="${Math.max(8, baseY - T + 10).toFixed(1)}" fill="transparent" pointer-events="all" data-m="${escapeHtml(d.m)}" data-hist="${escapeHtml(hv)}" data-fut="${escapeHtml(fv)}" data-x="${cx.toFixed(1)}" data-y="${d.v != null ? y(d.v).toFixed(1) : ''}" data-futp="${d.fut ? '1' : ''}" onmouseenter="ForecastUI.fcTrendHover(event,this)" onmousemove="ForecastUI.fcTrendHover(event,this)" onmouseleave="ForecastUI.fcTrendLeave()"/>`;
  }).join('');
  const cross = `<g class="fc-trend-cross" style="display:none;pointer-events:none">
    <rect class="fc-cross-band" y="${T - 8}" height="${Math.max(8, baseY - T + 10).toFixed(1)}" fill="rgba(37,99,235,.12)"/>
    <line class="fc-cross-v" y1="${T - 12}" y2="${baseY}" stroke="#2563eb" stroke-width="1.4" stroke-dasharray="0"/>
    <line class="fc-cross-h" x1="${L}" x2="${W - R}" stroke="#2563eb" stroke-width="1.2" stroke-dasharray="4 3"/>
    <circle class="fc-cross-dot" r="4.2" fill="#2563eb" stroke="#fff" stroke-width="2"/>
  </g>`;
  return `<div class="fc-trend-wrap">
    <div class="fc-trend-legend"><span class="fc-leg-item"><i class="fc-leg-hist"></i>历史销量</span><span class="fc-leg-item"><i class="fc-leg-fc"></i>在线实时预估</span>${others.length ? '<span class="fc-leg-item"><i class="fc-leg-other"></i>其他平台预估（渠道1）</span>' : ''}</div>
    <div class="fc-trend-svg-scroll"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" preserveAspectRatio="xMidYMid meet" role="img" aria-label="历史销量与在线预估趋势图">${grid}${divider}${series}${xTicks}${dots}${otherDots}${marks}${cross}${hitRects}</svg><div class="fc-chart-tip" style="display:none"></div></div>
    <div class="fc-trend-summary"><span class="fc-ts-hist">${escapeHtml(histAvgText)}</span><span class="fc-ts-fut">${escapeHtml(summary)}</span></div>
  </div>`;
}

// v384：SKU 详情弹窗第 2 页——当月 / 次月「发货与交付情况」横向条形（采购：目标 vs 已交；物流：未处理+装柜+已发走）
function fcShipNum(v) {
  if (v === '' || v == null) return null;
  const n = parseFloat(String(v).replace(/,/g, ''));
  return isNaN(n) ? null : n;
}
function fcShipFmt(n) {
  if (n == null) return '—';
  return (Math.round(n * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 });
}
function fcShipDeliveryHtml(row) {
  const months = [
    {
      label: MONTH_NOW, tag: '', hasPending: true, hasTransfer: false,
      target: row.augTarget, delivery: row.deliveryQty, remaining: row.remainingDelivery,
      pending: row.logisticsPending, waitContainer: row.waitContainer, loading: row.loading,
      waitShip: row.waitShip, shipped: row.shipped,
      prevTransfer: '', logiTransfer: '',
    },
    {
      // v387：1月块补「上月未交转接 / 物流未处理转接」（来自交付明细 xlsx）
      label: MONTH_NEXT, tag: 'T', hasPending: false, hasTransfer: true,
      target: row.nextMonthTarget, delivery: row.nextDeliveryQty, remaining: row.nextRemainingDelivery,
      pending: '', waitContainer: row.nextWaitContainer, loading: row.nextLoading,
      waitShip: row.nextWaitShip, shipped: row.nextShipped,
      prevTransfer: row.nextPrevUnshipped, logiTransfer: row.nextLogiTransfer,
    },
  ];
  const blocks = months.map(mo => {
    const t = fcShipNum(mo.target), d = fcShipNum(mo.delivery), rem = fcShipNum(mo.remaining);
    const pend = mo.hasPending ? fcShipNum(mo.pending) : null;
    const wc = fcShipNum(mo.waitContainer), ld = fcShipNum(mo.loading), ws = fcShipNum(mo.waitShip), sh = fcShipNum(mo.shipped);
    const cabValues = [wc, ld, ws].filter(v => v != null);
    const cab = cabValues.length ? cabValues.reduce((a, b) => a + b, 0) : null; // 物流装柜 = 待装柜+装柜中+待发货
    const prevTr = mo.hasTransfer ? fcShipNum(mo.prevTransfer) : null;
    const logiTr = mo.hasTransfer ? fcShipNum(mo.logiTransfer) : null;
    const hasAny = [t, d, pend, cab, sh, prevTr, logiTr].some(v => v != null);
    const head = `<div class="fc-ship-mtitle">${mo.label} 发货与交付${mo.tag ? ` <span class="fc-ship-mtag">${mo.tag}</span>` : ''}</div>`;
    if (!hasAny) return `<div class="fc-ship-month">${head}<div class="fc-ship-empty">暂无 ${mo.label} 发货与交付数据（未上传对应交付明细或未匹配到此 SKU）</div></div>`;
    const logiSum = (pend || 0) + (cab || 0) + (sh || 0);
    const base = Math.max(t || 0, d || 0, logiSum, 1);
    const w = (v) => v == null ? 0 : Math.max(0, Math.min(100, (v / base) * 100));
    const sq = (cls) => `<i class="fc-sq ${cls}"></i>`;
    // 采购行：整条按目标/已交最大值为基准，蓝色=采购已交
    const buyRow = `<div class="fc-ship-rowline">
      <div class="fc-ship-cat">采购</div>
      <div class="fc-ship-barwrap"><div class="fc-ship-bar"><div class="fc-sb-seg fc-sb-buy" style="width:${w(d)}%" title="采购已交（交付数量）：${fcShipFmt(d)}"></div></div></div>
      <div class="fc-ship-legend">
        <span class="fc-ship-leg" title="本月发货目标：${fcShipFmt(t)}">${sq('fc-sq-outline')}<span>本月发货目标</span><b>${fcShipFmt(t)}</b></span>
        <span class="fc-ship-leg" title="采购已交：${fcShipFmt(d)}（供应商本月已交付数量）">${sq('fc-sq-buy')}<span>采购已交</span><b>${fcShipFmt(d)}</b></span>
        ${(prevTr != null && prevTr > 0) ? `<span class="fc-ship-leg" title="上月未交转接：${fcShipFmt(prevTr)}（上个月没交完、转到本月继续交的数量）">${sq('fc-sq-trnk')}<span>上月未交转接</span><b>${fcShipFmt(prevTr)}</b></span>` : ''}
      </div>
    </div>`;
    // 物流行：v385 不再单列「采购已交」图例——采购已交就是整条物流轨道（长度按采购已交占基准比例算），
    // 内部按 未处理 / 装柜 / 已发走 三段填满（三段之和 = 采购已交），配色换成 浅灰 / 琥珀 / 绿
    const logiRef = (d != null && d > 0) ? d : logiSum; // 物流条总长 = 采购已交（交付数量）
    const pctOfLogi = (v) => (v == null || logiSum <= 0) ? 0 : Math.max(0, Math.min(100, (v / logiSum) * 100));
    const segs = [];
    if (mo.hasPending) segs.push(`<div class="fc-sb-seg fc-sb-pend" style="width:${pctOfLogi(pend)}%" title="物流未处理：${fcShipFmt(pend)}（尚未处理的物流）"></div>`);
    segs.push(`<div class="fc-sb-seg fc-sb-cab" style="width:${pctOfLogi(cab)}%" title="物流装柜：${fcShipFmt(cab)}（正在装柜、待发货的量：待装柜+装柜中+待发货）"></div>`);
    segs.push(`<div class="fc-sb-seg fc-sb-ship" style="width:${pctOfLogi(sh)}%" title="本月已发走：${fcShipFmt(sh)}（已发货数量）"></div>`);
    const logiLegs = [
      mo.hasPending ? `<span class="fc-ship-leg" title="物流未处理：${fcShipFmt(pend)}">${sq('fc-sq-pend')}<span>物流未处理</span><b>${fcShipFmt(pend)}</b></span>` : '',
      (logiTr != null && logiTr > 0) ? `<span class="fc-ship-leg" title="物流未处理转接：${fcShipFmt(logiTr)}（上月物流没处理完、转到本月的量）">${sq('fc-sq-trnk')}<span>物流未处理转接</span><b>${fcShipFmt(logiTr)}</b></span>` : '',
      `<span class="fc-ship-leg" title="物流装柜：${fcShipFmt(cab)}（正在装柜、待发货的量）">${sq('fc-sq-cab')}<span>物流装柜</span><b>${fcShipFmt(cab)}</b></span>`,
      `<span class="fc-ship-leg" title="本月已发走：${fcShipFmt(sh)}（已发货数量）">${sq('fc-sq-ship')}<span>本月已发走</span><b>${fcShipFmt(sh)}</b></span>`,
    ].filter(Boolean).join('');
    const logiRow = `<div class="fc-ship-rowline">
      <div class="fc-ship-cat">物流</div>
      <div class="fc-ship-barwrap"><div class="fc-ship-bar fc-bar-track"><div class="fc-logi-track" style="width:${w(logiRef)}%" title="物流轨道长度 = 采购已交 ${fcShipFmt(d)}"><div class="fc-logi-segs">${segs.join('')}</div></div></div></div>
      <div class="fc-ship-legend">${logiLegs}</div>
    </div>`;
    const delivPct = (t != null && t > 0 && d != null) ? Math.round(d / t * 1000) / 10 : null;
    const shipPct = (t != null && t > 0 && sh != null) ? Math.round(sh / t * 1000) / 10 : null;
    const rate = delivPct != null ? (' · 交付进度 ' + delivPct + '%') : '';
    // v386：发货进度 = 已发货 / 本月发货目标；v387：落后交付进度时标黄/橙，缺口大时补「待发 N」
    let shipRateHtml = '';
    let pendingHtml = '';
    if (shipPct != null) {
      const lag = (delivPct != null) ? (delivPct - shipPct) : 0;
      const cls = lag >= 20 ? 'fc-rate-warn fc-rate-danger' : (lag >= 5 ? 'fc-rate-warn' : '');
      shipRateHtml = ` · <span class="${cls}" title="发货进度 = 已发货 / 本月发货目标">发货进度 ${shipPct}%</span>`;
      const pendingQty = (t != null && sh != null) ? Math.max(0, t - sh) : 0;
      if (pendingQty > 0 && lag >= 10) pendingHtml = ` · <span class="fc-rate-warn${lag >= 20 ? ' fc-rate-danger' : ''}" title="待发 = 本月发货目标 − 已发货">待发 ${fcShipFmt(pendingQty)}</span>`;
    }
    const sub = `<div class="fc-ship-note">剩余交付 ${fcShipFmt(rem)}${rate}${shipRateHtml}${pendingHtml}</div>`;
    return `<div class="fc-ship-month">${head}${buyRow}${logiRow}${sub}</div>`;
  }).join('');
  return `<div class="fc-ship-deliv">${blocks}</div>`;
}

const ForecastUI = {
  userName: '', filteredData: [], isAdmin: false,
  // v384：趋势图悬浮浮层（鼠标移到节点/月份 → 显示该月历史销量与实际、在线实时预估）
  fcTrendHover(ev, el) {
    const host = el && el.closest ? el.closest('.fc-trend-svg-scroll') : null;
    if (!host) return;
    let tip = host.querySelector('.fc-chart-tip');
    if (!tip) return;
    const m = el.getAttribute('data-m') || '';
    const hv = el.getAttribute('data-hist') || '';
    const fv = el.getAttribute('data-fut') || '';
    // v385：只显示有值的那一行——历史月只列历史销量（实际），未来月只列运营预测
    const tipRows = [];
    if (hv !== '') tipRows.push(`<div class="fc-chart-tip-row"><i class="fc-ct-dot fc-ct-hist"></i><span>历史销量</span><b>${escapeHtml(hv)}</b></div>`);
    if (fv !== '') tipRows.push(`<div class="fc-chart-tip-row"><i class="fc-ct-dot fc-ct-fut"></i><span>运营预测</span><b>${escapeHtml(fv)}</b></div>`);
    if (!tipRows.length) tipRows.push('<div class="fc-chart-tip-row fc-chart-tip-empty"><span>暂无数据</span></div>');
    tip.innerHTML = `<div class="fc-chart-tip-m">${escapeHtml(m)}</div>` + tipRows.join('');
    tip.style.display = 'block';
    // v385：十字亮标（当月竖带 + 竖线 + 数据点水平线 + 圆点）
    const cross = host.querySelector('.fc-trend-cross');
    const cx = parseFloat(el.getAttribute('data-x'));
    if (cross && !isNaN(cx)) {
      cross.style.display = '';
      const band = cross.querySelector('.fc-cross-band');
      if (band) { band.setAttribute('x', el.getAttribute('x')); band.setAttribute('width', el.getAttribute('width')); }
      const vline = cross.querySelector('.fc-cross-v');
      if (vline) { vline.setAttribute('x1', cx.toFixed(1)); vline.setAttribute('x2', cx.toFixed(1)); }
      const hline = cross.querySelector('.fc-cross-h');
      const dot = cross.querySelector('.fc-cross-dot');
      const cyRaw = el.getAttribute('data-y') || '';
      const cy = parseFloat(cyRaw);
      if (hline && dot && cyRaw !== '' && !isNaN(cy)) {
        const col = el.getAttribute('data-futp') ? '#ea580c' : '#2563eb';
        hline.style.display = ''; dot.style.display = '';
        hline.setAttribute('y1', cy.toFixed(1)); hline.setAttribute('y2', cy.toFixed(1));
        hline.setAttribute('stroke', col);
        dot.setAttribute('cx', cx.toFixed(1)); dot.setAttribute('cy', cy.toFixed(1));
        dot.setAttribute('fill', col);
      } else if (hline && dot) {
        hline.style.display = 'none'; dot.style.display = 'none';
      }
    }
    const rect = host.getBoundingClientRect();
    const px = ev.clientX - rect.left + host.scrollLeft;
    const py = ev.clientY - rect.top + host.scrollTop;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = px + 14, top = py - th - 12;
    if (left + tw > host.scrollWidth - 4) left = px - tw - 14;
    if (top < 0) top = py + 18;
    tip.style.left = Math.max(0, left) + 'px';
    tip.style.top = Math.max(0, top) + 'px';
  },
  fcTrendLeave() {
    document.querySelectorAll('.fc-chart-tip').forEach(t => { t.style.display = 'none'; });
    document.querySelectorAll('.fc-trend-cross').forEach(g => { g.style.display = 'none'; });
  },
  // v384：SKU 详情弹窗页签切换（第 1 页：关键属性+销量趋势；第 2 页：12月/1月发货与交付）
  skuDetailTab(i) {
    [0, 1].forEach(k => {
      const p = document.getElementById('fc-dt-pane-' + k);
      if (p) p.style.display = (k === i) ? '' : 'none';
    });
    document.querySelectorAll('.fc-dt-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-pane') === String(i)));
  },
  currentPage: 0, viewMode: 'core', skuSearch: '', editing: null, skuBatchSet: null,
  tagFilter: { profit: false, after: false, slow: false }, // v298/v332：负利润/高售后/滞销标签筛选（可同时开，取交集）
  shipGroupOpen: false, // v302：全部列视图 7 个发货/交付列分组（默认收起）
  shipNextGroupOpen: false, // v381：交付明细月（1月(T)）6 列分组（默认收起）
  _predict: null,       // v301：预测工具当前编辑状态 { key, row, coef, values }
  _hiddenCols: null,    // v330：列设置——各视图被隐藏的列（{ core:[f...], all:[f...] }，按账号存本机 localStorage，v359 起同步云端）
  _colPrefTimer: null,  // v359：本地改动防抖推送云端的定时器
  _colPrefLocalSeq: 0,  // v359：本地改动序号，防止云端异步回包覆盖刚做的本地操作
  _pickerOpen: false,
  _predictUndo: null,   // v303：上次「填入在线表」前的快照 { key, sku, prev:{p2701..p2712旧值}, at }，供弹窗撤回
  planAlertKeys: null,  // v382：计划看板点击预警后的筛选键集（5 键 Set），仅 embeddedReadOnly 时生效
  planAlertLabel: '',   // v382：当前预警筛选名称（紧急缺货/缺货预警/…），用于提示条

  init(userName) {
    this.userName = userName;
    this.embeddedReadOnly = false; // v380：从计划看板嵌入态复位（预测窗口按本人真实身份判定）
    this.planAlertKeys = null; this.planAlertLabel = ''; // v382：预测工作台不继承计划看板的预警筛选
    this._hiddenCols = null; this._pickerOpen = false; // v330：换账号重新读取本人的列显示偏好
    clearTimeout(this._colPrefTimer); this._colPrefTimer = null;
    const _panel = $('#fc-col-picker'); if (_panel) _panel.style.display = 'none';
    // v359：登录后从云端恢复该账号上次列设置（本机 localStorage 先秒开渲染，云值到达后覆盖）
    this._loadCloudColPref();
    this.isAdmin = isRoleAdmin('forecast', userName);
    this.currentPage = 0; this.editing = null;
    this._applyReadOnlyUi();
    this.renderLastUpdate();
    // v302：窗口尺寸变化时重算冻结列偏移；v370：跨断点（列宽系数变化）时整表重绘
    this._vpBucket = fcDenseBucket();
    if (!this._onResize) {
      this._onResize = () => {
        if (!this.userName) return;
        const b = fcDenseBucket();
        if (this._vpBucket && b !== this._vpBucket) { this._vpBucket = b; this.renderTable(); return; }
        this._vpBucket = b;
        this.applyFrozenOffsets();
      };
      window.addEventListener('resize', this._onResize);
    }
    // v342：旧版在线修改（主表行里的 _edited）先一次性迁成各人 fcedit_*，迁完再首帧渲染，避免闪一下旧值
    const doRender = () => requestAnimationFrame(() => this.renderTable());
    try {
      if (typeof Sync !== 'undefined' && Sync.enabled) {
        Sync.migrateLegacyForecastEdits().then(() => doRender()).catch(() => doRender());
        setTimeout(doRender, 4000); // 兜底：迁移慢/异常也不卡首屏
        return;
      }
    } catch (e) {}
    doRender();
  },

  // v318：全员只读身份的 UI 状态（隐藏清空发货总量按钮、显示只读徽章）
  _applyReadOnlyUi() {
    // v380：被计划看板嵌入时强制只读（计划人员即使不在 forecastReadOnly 名单也只读）
    this.isReadOnly = !!this.embeddedReadOnly || (!this.isAdmin && isForecastReadOnly(this.userName));
    const badgeEl = $('#forecast-username');
    if (badgeEl) {
      const badge = this.isAdmin ? ` <span class="admin-badge">管理员</span>`
        : (this.isReadOnly ? ` <span class="admin-badge" style="background:#64748b">只读·全员</span>` : '');
      badgeEl.innerHTML = escapeHtml(this.userName) + badge;
    }
    const clr = $('#fc-clear-ship-total');
    if (clr) clr.style.display = this.isReadOnly ? 'none' : '';
  },

  refresh() {
    if (!this.userName) return;
    this.isAdmin = isRoleAdmin('forecast', this.userName);
    this._applyReadOnlyUi();
    this._tryMigrateLegacy();
    this.renderTable();
    this.renderLastUpdate();
  },

  // v343：主表数据到位后再触发一次「旧版 _edited → 各人 fcedit_*」迁移（init 时常常还没拉到主表）
  _migrateTried: false,
  _tryMigrateLegacy() {
    if (this._migrateTried) return;
    if (typeof Sync === 'undefined' || !Sync.enabled) { this._migrateTried = true; return; }
    if (!(Store.getData('forecast') || []).length) return; // 主表还没数据，下次 refresh 再说
    this._migrateTried = true;
    Sync.migrateLegacyForecastEdits().then(ok => { if (ok) this.refresh(); }).catch(e => console.warn('[forecast] 在线修改迁移失败', e));
  },

  renderLastUpdate() {
    const el = $('#forecast-last-update');
    if (el) el.textContent = '数据更新: ' + Store.getLastUpdateText();
  },

  getData() {
    let data = buildForecastRows();
    // 非管理员只看自己名下的行；全员只读账号（计划三人等）看所有运营的预测
    // v321：实时判定只读身份（不依赖 init 时缓存的 isReadOnly），云端名单刚同步/旧缓存也能正确显示
    const ro = this.isReadOnly || !!this.embeddedReadOnly || isForecastReadOnly(this.userName);
    // v356：运营组长可见自己 + 组员的 SKU；普通运营仅自己
    if (!this.isAdmin && !ro && this.userName) {
      const visible = forecastVisibleOpNames(this.userName);
      data = data.filter(r => visible.some(n => nameMatches(r.opManager, n)));
    }
    const q = this.skuSearch.trim();
    if (q) data = data.filter(r => normalizeText(r.channelSku).includes(normalizeText(q)));
    if (this.skuBatchSet && this.skuBatchSet.size) data = data.filter(r => this.skuBatchSet.has(normalizeText(r.channelSku)));
    // v298：标签筛选（负利润/高售后，可同时开取交集）
    if (this.tagFilter.profit) data = data.filter(fcNegativeProfit);
    if (this.tagFilter.after) data = data.filter(fcHighAfterSales);
    if (this.tagFilter.slow) data = data.filter(fcSlowMoving); // v332：滞销
    // v382：计划看板预警点击筛选——只计划看板嵌入态生效，预测工作台（embeddedReadOnly=false）不受影响
    if (this.embeddedReadOnly && this.planAlertKeys) {
      data = data.filter(r => this.planAlertKeys.has(fcFiveKey(r)));
    }
    // v297：表头多选筛选（平台/渠道/显示名称/大类/销售状态）——与运营看板同款
    if (typeof this.applyMultiFilters === 'function') data = this.applyMultiFilters(data);
    // v331：表头数字筛选（剩余年底备货量 / 公式建议：大于/小于/等于/介于）
    if (typeof this.applyNumericFilters === 'function') data = this.applyNumericFilters(data);
    return data;
  },

  // v331：清除全部筛选（多选 + 标签 + 数字）；v382 计划看板嵌入态下同时清掉预警筛选
  clearAllFilters() {
    if (typeof this.clearAllNumFilters === 'function') this.clearAllNumFilters();
    if (typeof this.clearAllMultiFilters === 'function') this.clearAllMultiFilters();
    if (this.embeddedReadOnly && typeof PlanUI !== 'undefined' && PlanUI.alertFilter) PlanUI.clearAlertFilter(true);
    this.clearTagFilters();
  },
  // v331：数字筛选是否生效（用于表头 ▼ 高亮）
  _fcNumFilterActive(which) {
    const def = FORECAST_NUM_FILTERS.find(d => d.col === which);
    const f = def ? this[def.prop] : null;
    return !!(f && f.op && f.op !== 'all');
  },

  // v298：工具栏标签筛选按钮（可叠加）
  toggleTagFilter(tag) {
    if (!(tag in this.tagFilter)) return;
    this.tagFilter[tag] = !this.tagFilter[tag];
    this.currentPage = 0;
    // v332：三个标签按钮（负利润 / 高售后 / 滞销）统一同步高亮
    [['profit', '#fc-tag-profit'], ['after', '#fc-tag-after'], ['slow', '#fc-tag-slow']].forEach(([k, sel]) => {
      const el = $(sel);
      if (el) el.classList.toggle('active', !!this.tagFilter[k]);
    });
    this.renderTable();
  },
  clearTagFilters() {
    this.tagFilter = { profit: false, after: false, slow: false };
    ['#fc-tag-profit', '#fc-tag-after', '#fc-tag-slow'].forEach(sel => {
      const el = $(sel);
      if (el) el.classList.remove('active');
    });
    this.currentPage = 0;
    this.renderTable();
  },

  setViewMode(mode) {
    this.viewMode = mode;
    this.renderTable();
    if (this._pickerOpen) this._renderColPicker(); // v330：切换视图时列设置面板清单跟着换
  },

  // ---- v330：列设置（运营自选显示/隐藏列；按账号+视图存本机 localStorage，仅影响本人页面，不影响导出）----
  // 注意前缀不用 skuv2_：启动升级逻辑会清掉所有 skuv2_ 前缀 key，列显示偏好需长期保留
  _hiddenKey(mode) { return 'fc_colpref_' + mode + '_' + (this.userName || '_'); },
  _getHiddenCols(mode) {
    if (!this._hiddenCols) this._hiddenCols = {};
    if (this._hiddenCols[mode]) return this._hiddenCols[mode];
    const valid = new Set((mode === 'all' ? FORECAST_COLS_ALL : FORECAST_COLS_CORE).map(c => c.f));
    // v386：v385 的默认只有在「本机没存过」时才生效，老账号本机早存过旧偏好 → 默认没生效。
    // 改成按账号打标记：标记不是 v386 时，一律先把默认隐藏列套上并把标记写上（只做一次，之后用户自己的勾选为准）
    const markKey = 'fc_colpref_default_v_' + (this.userName || '_');
    let mark = '';
    try { mark = localStorage.getItem(markKey) || ''; } catch (e) { mark = ''; }
    if (mark !== 'v386') {
      this._hiddenCols[mode] = FC_DEFAULT_HIDDEN_COLS.filter(f => valid.has(f));
      if (!this._colDefaultPendingPush) {
        this._colDefaultPendingPush = true;
        try { localStorage.setItem(markKey, 'v386'); } catch (e) {}
        ['core', 'all'].forEach(m => { try { localStorage.setItem(this._hiddenKey(m), JSON.stringify(FC_DEFAULT_HIDDEN_COLS)); } catch (e) {} });
        // 稍后把新默认推到云端（等 Sync 就绪），并阻止本轮云端旧偏好覆盖本次默认
        setTimeout(() => { if (typeof Sync !== 'undefined' && Sync.enabled) this._pushMyColPref(); }, 2000);
      }
      return this._hiddenCols[mode];
    }
    let raw = null;
    try { raw = localStorage.getItem(this._hiddenKey(mode)); } catch (e) { raw = null; }
    let arr = [];
    if (raw == null) arr = FC_DEFAULT_HIDDEN_COLS.slice();
    else { try { arr = JSON.parse(raw || '[]'); } catch (e) { arr = []; } }
    if (!Array.isArray(arr)) arr = [];
    this._hiddenCols[mode] = arr.filter(f => valid.has(f));
    return this._hiddenCols[mode];
  },
  isColHidden(f, mode) { return this._getHiddenCols(mode || this.viewMode).includes(f); },
  _saveHiddenCols(mode) {
    try { localStorage.setItem(this._hiddenKey(mode), JSON.stringify(this._getHiddenCols(mode))); } catch (e) {}
    // v359：本机先立即写入，随后防抖把「我的」colpref_<姓名> 行推云端，换电脑登录同一账号自动恢复
    this._colPrefLocalSeq++;
    clearTimeout(this._colPrefTimer);
    this._colPrefTimer = setTimeout(() => { this._colPrefTimer = null; this._pushMyColPref(); }, 700);
  },
  async _pushMyColPref() {
    const user = this.userName;
    if (!user || typeof Sync === 'undefined' || !Sync.enabled || !Sync.client) return;
    const prefs = { core: this._getHiddenCols('core').slice(), all: this._getHiddenCols('all').slice() };
    try {
      await Sync.pushColPref(user, prefs);
      // 自己刚推过，下一轮清单签名变化时不必再拉回自己的行
      if (Sync._colprefSig) Sync._colprefSig = '';
    } catch (e) { debugLog('[Sync] 保存列设置到云端失败: ' + (e && e.message)); }
  },
  async _loadCloudColPref() {
    const user = this.userName;
    if (!user || typeof Sync === 'undefined' || !Sync.enabled || !Sync.client) return;
    // v386：先把新默认隐藏列套上（本账号首次进入），这样下面的云端旧偏好不会把默认顶掉
    try { this._getHiddenCols('core'); } catch (e) {}
    const seq = this._colPrefLocalSeq;
    try {
      const prefs = await Sync.pullMyColPref(user);
      if (seq !== this._colPrefLocalSeq || this.userName !== user) return; // 期间用户已在本机改动/换号
      if (!prefs || typeof prefs !== 'object') {
        // 旧版本机偏好一次性迁移上云（没有隐藏列则不写空行，避免无谓云端垃圾数据）
        const local = { core: this._getHiddenCols('core'), all: this._getHiddenCols('all') };
        if (local.core.length || local.all.length) this._pushMyColPref();
        return;
      }
      const norm = (arr, valid) => Array.isArray(arr)
        ? [...new Set(arr.filter(f => typeof f === 'string' && valid.has(f)))] : [];
      const cloud = {
        core: norm(prefs.core, new Set(FORECAST_COLS_CORE.map(c => c.f))),
        all: norm(prefs.all, new Set(FORECAST_COLS_ALL.map(c => c.f)))
      };
      const cur = { core: this._getHiddenCols('core'), all: this._getHiddenCols('all') };
      if (this._colDefaultPendingPush) return; // v386：本轮刚套用新默认，远端旧偏好不覆盖，稍后由本机推上去
      const same = ['core', 'all'].every(m =>
        cloud[m].length === cur[m].length && cloud[m].every((f, i) => f === cur[m][i]));
      if (same) return;
      this._hiddenCols = cloud;
      try {
        localStorage.setItem(this._hiddenKey('core'), JSON.stringify(cloud.core));
        localStorage.setItem(this._hiddenKey('all'), JSON.stringify(cloud.all));
      } catch (e) {}
      this.renderTable();
      if (this._pickerOpen) this._renderColPicker();
      showToast('已恢复「' + user + '」的云端列设置', 'info');
    } catch (e) { debugLog('[Sync] 恢复云端列设置失败: ' + (e && e.message)); }
  },
  setColVisible(f, visible) {
    const mode = this.viewMode;
    const list = this._getHiddenCols(mode);
    const idx = list.indexOf(f);
    if (!visible && idx === -1) list.push(f);
    if (visible && idx !== -1) list.splice(idx, 1);
    this._saveHiddenCols(mode);
    this.renderTable();
    const cnt = $('#fc-col-picker-count');
    if (cnt) {
      const baseList = (mode === 'all' ? FORECAST_COLS_ALL : FORECAST_COLS_CORE).filter(c => !c.embedOnly || this.embeddedReadOnly);
      const shownHidden = list.filter(f => baseList.some(c => c.f === f)).length;
      cnt.textContent = `已隐藏 ${shownHidden}/${baseList.length}`;
    }
  },
  showAllCols() {
    this._hiddenCols = this._hiddenCols || {};
    this._hiddenCols[this.viewMode] = [];
    this._saveHiddenCols(this.viewMode);
    this.renderTable();
    this._renderColPicker();
  },
  toggleColPicker(e) {
    if (e && e.stopPropagation) e.stopPropagation();
    const panel = $('#fc-col-picker');
    if (!panel) return;
    if (this._pickerOpen) { this.closeColPicker(); return; }
    this._pickerOpen = true;
    this._renderColPicker();
    panel.style.display = 'block';
    const btn = $('#fc-col-picker-btn'); if (btn) btn.classList.add('btn-primary');
    if (!this._onDocClickColPicker) {
      this._onDocClickColPicker = (ev) => {
        if (!this._pickerOpen) return;
        const p = $('#fc-col-picker'), b = $('#fc-col-picker-btn');
        if ((p && p.contains(ev.target)) || (b && b.contains(ev.target))) return;
        this.closeColPicker();
      };
      document.addEventListener('click', this._onDocClickColPicker);
      document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && this._pickerOpen) this.closeColPicker(); });
    }
  },
  closeColPicker() {
    this._pickerOpen = false;
    const panel = $('#fc-col-picker'); if (panel) panel.style.display = 'none';
    const btn = $('#fc-col-picker-btn'); if (btn) btn.classList.remove('btn-primary');
  },
  _renderColPicker() {
    const panel = $('#fc-col-picker'); if (!panel) return;
    fcSyncDetailColLabels(); // v381：列设置清单里的「1月…(T)」标签跟随上传月份
    const mode = this.viewMode;
    // v383：列设置同样隐藏 embedOnly（计划看板专属）列，避免预测工作台出现无效勾选项
    const base = (mode === 'all' ? FORECAST_COLS_ALL : FORECAST_COLS_CORE)
      .filter(c => !c.embedOnly || this.embeddedReadOnly);
    const hidden = this._getHiddenCols(mode);
    const hiddenCount = hidden.filter(f => base.some(c => c.f === f)).length;
    const items = base.map(c => {
      const on = !hidden.includes(c.f);
      return `<label title="${escapeHtml(c.l)}"><input type="checkbox" data-col="${escapeHtml(c.f)}" ${on ? 'checked' : ''} onchange="ForecastUI.setColVisible(this.getAttribute('data-col'), this.checked)"><span>${escapeHtml(c.l)}</span></label>`;
    }).join('');
    panel.innerHTML = `<div class="fc-col-picker-head"><strong>${mode === 'all' ? '全部列' : '精简'} · 列设置</strong><span id="fc-col-picker-count">已隐藏 ${hiddenCount}/${base.length}</span><button type="button" class="fc-col-picker-x" onclick="ForecastUI.closeColPicker()" title="关闭">✕</button></div>
      <div class="fc-col-picker-actions"><button type="button" class="btn-sm" onclick="ForecastUI.showAllCols()" title="清除本视图的隐藏设置，恢复显示全部列">全部显示</button><span>勾选=显示，取消=隐藏</span></div>
      <div class="fc-col-picker-list">${items}</div>
      <div class="fc-col-picker-note">仅影响你自己页面的显示（按账号存本机并同步云端，换电脑登录同账号自动恢复），不影响导出；精简/全部列分别记忆。</div>`;
  },

  renderTable() {
    const wrap = $('#forecast-table');
    if (!wrap) return;
    fcSyncDetailColLabels(); // v381：交付明细月列标签跟随上传月份（1月…(T)）
    // v323：表格重绘会清掉 .fc-range-sel 高亮，同步隐藏旧求和浮层，避免残留数值与新选区不符
    if (typeof FcRangeSum !== 'undefined') { FcRangeSum.clearSelection(); FcRangeSum.hideBar(); }
    if (typeof FcCrossHighlight !== 'undefined') FcCrossHighlight.clear();
    const data = this.getData();
    this.filteredData = data;
    this.currentPage = Math.min(this.currentPage, Math.max(0, Math.ceil(data.length / PAGE_SIZE) - 1));
    const pageData = getPageData(data, this.currentPage);
    // v330：列设置——按当前视图的隐藏清单过滤后再做发货分组收起
    const allBaseCols = this.viewMode === 'all' ? FORECAST_COLS_ALL : FORECAST_COLS_CORE;
    const hiddenSet = new Set(this._getHiddenCols(this.viewMode));
    // v352：货品ID / 计划名字只在计划人员（全员只读）登录时显示；v383：发货规则列只在计划看板嵌入态显示
    const baseCols = allBaseCols.filter(c => !hiddenSet.has(c.f) && (!c.planOnly || this.isReadOnly) && (!c.embedOnly || this.embeddedReadOnly));
    // 列设置按钮显示已隐藏数量
    const pickerBtn = $('#fc-col-picker-btn');
    if (pickerBtn) pickerBtn.textContent = hiddenSet.size ? `🧩 列设置（已隐藏 ${hiddenSet.size}）` : '🧩 列设置';
    let cols = baseCols;
    if (this.viewMode === 'all') {
      // v381：两个发货分组各自独立收起：ship=当月（12月发货/交付）7 列；shipNext=交付明细月（1月发货/交付）6 列
      const shipGroups = {
        ship: { open: !!this.shipGroupOpen, label: MONTH_NOW + '发货/交付', count: 7, key: '__shipGroup' },
        shipNext: { open: !!this.shipNextGroupOpen, label: fcDetailColMonth() + '发货/交付', count: 6, key: '__shipNextGroup' },
      };
      const collapsed = []; const added = {};
      baseCols.forEach(c => {
        const g = c.group && shipGroups[c.group];
        if (g) {
          if (!g.open) {
            if (!added[c.group]) {
              collapsed.push({ f: g.key, l: g.label, groupCollapsed: true, collapseGroup: c.group, groupCount: g.count });
              added[c.group] = true;
            }
          } else collapsed.push(c);
        } else collapsed.push(c);
      });
      cols = collapsed;
    }
    // v302：冻结列 = 操作（固定最左）+ 渠道SKU/运营负责人 + 全部列视图的 2701–2712；平台/渠道不冻结
    const isFrozen = (c) => !!(c.freeze || (this.viewMode === 'all' && c.month));
    // v370：按视口宽度压缩列 min-width 下限（宽屏系数 1，与原值一致；窄屏数字列/月份列变窄）
    const dense = fcDenseFactor();
    const dw = (v, floor) => Math.max(floor || 48, Math.round(v * dense));
    const opMinW = dw(86, 84);

    // 模式按钮状态
    const coreBtn = $('#forecast-mode-core'), allBtn = $('#forecast-mode-all');
    if (coreBtn) coreBtn.className = 'btn-sm' + (this.viewMode === 'core' ? ' btn-primary' : '');
    if (allBtn) allBtn.className = 'btn-sm' + (this.viewMode === 'all' ? ' btn-primary' : '');

    // v354：筛选后无数据也保留表头（列名 + 各列 ▼ 筛选按钮），只让表体显示空提示，
    // 方便单独点某一列的 ▼ 清掉该列筛选，而不必「清除所有筛选」
    let html = '<div class="table-scroll"><table class="forecast-table data-table"><thead><tr>';
    // v302：操作列冻结在最左；v318：全员只读账号不显示操作列（禁止打开可填入的预测工具）
    if (!this.isReadOnly) html += `<th class="frozen frozen-corner fc-op-col" style="left:0;min-width:${opMinW}px;z-index:13">操作</th>`;
    cols.forEach((c) => {
      const clsList = [];
      if (isFrozen(c)) clsList.push('frozen');
      if (c.compact) clsList.push('fc-compact');
      if (c.narrow) clsList.push('fc-narrow');
      if (c.groupCollapsed) clsList.push('fc-group-head');
      if ((c.group === 'ship' && c.f === 'waitContainer') || (c.group === 'shipNext' && c.f === 'nextWaitContainer')) clsList.push('fc-group-start');
      const st = [`min-width:${dw(c.minW || (c.groupCollapsed ? 104 : (c.edit ? 74 : 90)))}px`];
      if (isFrozen(c)) st.push('z-index:11'); // v304：高于普通表头（z-index:10），滚动时冻结列名不被盖
      const attr = `${clsList.length ? ` class="${clsList.join(' ')}"` : ''} style="${st.join(';')}"`;
      const cls = c.edit ? 'fc-edit' : (c.hist ? 'fc-hist' : '');
      // v331：多选筛选 / 数字筛选 统一按钮（数字筛选命中时按钮高亮）
      // v360：多选筛选激活时同样高亮（renderTable 重建表头后不丢高亮）
      const multiDef = c.filter === 'multi' && c.filterKey && FORECAST_MULTI_FILTERS.find(d => d.col === c.filterKey);
      const filterActive = (c.filter === 'numeric' && c.filterKey && this._fcNumFilterActive && this._fcNumFilterActive(c.filterKey))
        || !!(multiDef && this[multiDef.prop] && this[multiDef.prop].size > 0);
      const filterBtn = (c.filter && c.filterKey)
        ? `<button type="button" class="col-filter-btn${filterActive ? ' col-filter-active' : ''}" title="${c.filterType === 'date' ? '日期区间筛选' : (c.filter === 'numeric' ? '数字筛选' : '多选筛选')}" data-filter-ui="ForecastUI" data-filter-col="${c.filterKey}" data-header-filter="ForecastUI-${c.filterKey}">▼</button>` : '';
      if (c.groupCollapsed) {
        const cg = c.collapseGroup === 'shipNext' ? 'shipNext' : 'ship';
        const cgTitle = cg === 'shipNext' ? (fcDetailColMonth() + '待装柜/装柜中/待发货/已发货/交付数量/剩余交付') : (MONTH_NOW + '待装柜/装柜中/待发货/已发货/交付数量/剩余交付/物流未处理');
        html += `<th${attr} title="点击展开 ${c.groupCount || 7} 列：${escapeHtml(cgTitle)}"><button type="button" class="fc-group-toggle" onclick="ForecastUI.toggleShipGroup(event, '${cg}')" title="展开分组">＋</button><span class="fc-group-label">${escapeHtml(c.l)}</span></th>`;
      } else {
        const isGroupFirst = (c.group === 'ship' && c.f === 'waitContainer') || (c.group === 'shipNext' && c.f === 'nextWaitContainer');
        const groupBtn = isGroupFirst
          ? `<button type="button" class="fc-group-toggle" onclick="ForecastUI.toggleShipGroup(event, '${c.group === 'shipNext' ? 'shipNext' : 'ship'}')" title="收起分组">－</button>` : '';
        html += `<th${attr} title="${escapeHtml(c.l)}"><div class="th-with-filter">${groupBtn}<span class="${cls}">${escapeHtml(c.l)}</span>${filterBtn}</div></th>`;
      }
    });
    html += '</tr></thead><tbody>';

    pageData.forEach((row, ri) => {
      const key = row._key != null ? row._key : forecastKey(row);
      const keyJs = escapeJsString(key);
      html += '<tr>';
      if (!this.isReadOnly) html += `<td class="frozen frozen-corner fc-op-col" style="left:0;min-width:${opMinW}px"><button type="button" class="btn-sm fc-predict-btn" onclick="ForecastUI.openPredictTool('${keyJs}')" title="打开预测工具">🔮 预测</button></td>`;
      cols.forEach((c) => {
        if (c.groupCollapsed) {
          html += `<td class="fc-group-collapsed" title="${c.groupCount || 7} 列已收起，点表头 ＋ 展开">—</td>`;
          return;
        }
        // v298：框选求和用原始值（百分比字段显示值已带 %，不能用显示值求和）
        const rawVal = row[c.f] ?? '';
        const val = fcCellDisplay(c.f, rawVal);
        const clsList = [];
        if (isFrozen(c)) clsList.push('frozen');
        if (c.compact) clsList.push('fc-compact');
        if (c.narrow) clsList.push('fc-narrow');
        const isNumCell = fcIsNumField(c.f) && rawVal !== '' && rawVal != null && !isNaN(parseFloat(String(rawVal)));
        if (isNumCell) clsList.push('fc-range-cell');
        const st = [];
        if (isFrozen(c)) st.push(`min-width:${dw(c.edit ? 74 : 90)}px`, 'z-index:8');
        const tdAttr = `${clsList.length ? ` class="${clsList.join(' ')}"` : ''}${st.length ? ` style="${st.join(';')}"` : ''}${isNumCell ? ` data-fcnum="${escapeHtml(String(rawVal))}"` : ''}`;
        if (c.click === 'sku') {
          // v338：标签小字竖排叠放在 SKU 左侧（标签在 SKU 前面）
          const tagList = [];
          if (fcNegativeProfit(row)) tagList.push('<span class="fc-tag fc-tag-profit">负利润</span>');
          if (fcHighAfterSales(row)) tagList.push('<span class="fc-tag fc-tag-after">高售后</span>');
          if (fcSlowMoving(row)) tagList.push('<span class="fc-tag fc-tag-slow">滞销</span>');
          const tagHtml = tagList.length ? `<span class="fc-tags-col">${tagList.join('')}</span>` : '';
          html += `<td${tdAttr}><div class="fc-sku-wrap">${tagHtml}<span class="clickable stock-link" onclick="ForecastUI.showSkuDetails('${keyJs}')" title="点击查看关键属性 + 2025/2026 历史销量">${escapeHtml(val) || '-'}</span></div></td>`;
        } else if (c.edit && !this.isReadOnly) {
          const edited = row._edited && Object.prototype.hasOwnProperty.call(row._edited, c.f);
          const cellCls = edited ? 'editable fc-edited' : 'editable';
          html += `<td${tdAttr}><span class="${cellCls}" onclick="ForecastUI.startEdit(${ri}, '${c.f}', this)" title="点击编辑（自动保存云端）">${escapeHtml(val) || '<span style="color:#bbb">—</span>'}</span></td>`;
        } else if (c.f === '_shipTags') {
          // v383：发货建议标签（HTML 片段，内容由代码生成）
          html += `<td${tdAttr}>${val || ''}</td>`;
        } else {
          html += `<td${tdAttr} title="${escapeHtml(val)}">${escapeHtml(val)}</td>`;
        }
      });
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    // 空提示放在表格外（不随横向滚动），否则 colspan 跨全部列时文字会落在视口外看不见
    if (!pageData.length) html += `<div class="fc-empty-bar">暂无符合条件的数据 · 可点表头 ▼ 单独清除某一列筛选</div>`;
    // v308：保留横向/纵向滚动位置（点分组 ＋/－ 展开收起时不再跳回最左，编辑/筛选重渲染也不跳）
    setTableHTML(wrap, html);
    this.applyFrozenOffsets();
    const pg = $('#forecast-pagination');
    if (pg) renderPagination('forecast-pagination', data.length, this.currentPage, 'ForecastUI.goToPage');
  },

  // v302：冻结列按实际渲染宽度计算 left 偏移（操作列最左，平台/渠道不冻结可滚动）
  applyFrozenOffsets() {
    const wrap = $('#forecast-table');
    if (!wrap) return;
    const table = wrap.querySelector('table.forecast-table');
    if (!table) return;
    const ths = Array.from(table.querySelectorAll('thead tr:first-child th'));
    const leftMap = new Map();
    let acc = 0;
    ths.forEach((th, idx) => {
      if (!th.classList.contains('frozen')) return;
      th.style.left = acc + 'px';
      leftMap.set(idx, acc);
      acc += th.getBoundingClientRect().width;
    });
    table.querySelectorAll('tbody tr').forEach(tr => {
      const cells = tr.children;
      leftMap.forEach((left, idx) => { if (cells[idx]) cells[idx].style.left = left + 'px'; });
    });
  },

  toggleShipGroup(e, which) {
    if (e && e.stopPropagation) e.stopPropagation();
    // v309：展开/收起双保险保留滚动位置——先记旧位置，renderTable 内 setTableHTML 已还原一次，
    // 这里渲染后再立即 + 下一帧各还原一次，避免点击后浏览器焦点/布局异步把滚动条拉回最左/最上
    const sc = document.querySelector('#forecast-table .table-scroll');
    const sl = sc ? sc.scrollLeft : 0, st = sc ? sc.scrollTop : 0;
    // v381：ship=当月分组，shipNext=交付明细月（1月(T)）分组，各自独立开合
    if (which === 'shipNext') this.shipNextGroupOpen = !this.shipNextGroupOpen;
    else this.shipGroupOpen = !this.shipGroupOpen;
    this.renderTable();
    const restore = () => {
      const n = document.querySelector('#forecast-table .table-scroll');
      if (!n) return;
      n.scrollLeft = Math.min(sl, Math.max(0, n.scrollWidth - n.clientWidth));
      n.scrollTop = st;
    };
    restore();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restore);
  },

  // v309：一键清空「发货总量」——给有值的行写 _edited.shipTotal=''（覆盖底表值，页面显示 —），整表推云端保存
  clearShipTotal() {
    if (this.isReadOnly) { showToast('只读账号不能修改预测数据', 'error'); return; }
    const rows = buildForecastRows();
    if (!rows.length) { showToast('暂无预测数据', 'error'); return; }
    const hasValRows = rows.filter(r => String(r.shipTotal ?? '').trim() !== '');
    if (!hasValRows.length) { showToast('发货总量当前已为空，无需清空', 'info'); return; }
    if (typeof confirm === 'function' && !confirm(`确认一键清空全部行的「发货总量」？\n当前共 ${rows.length} 行，其中 ${hasValRows.length} 行有值，清空后该列全部显示「—」。\n会写入在线修改并同步云端，不可撤销；管理员重新上传预测主表可还原。`)) return;
    const mine = this._myEditMap(true);
    hasValRows.forEach(r => {
      if (!r._key) return;
      this._ensureMyRowEdit(mine, r._key).shipTotal = '';
    });
    this._persistMyEdits();
    Store.addHistory({ user: this.userName, role: 'forecast', action: '清空发货总量', detail: `清空 ${hasValRows.length} 行（共 ${rows.length} 行）` });
    showToast(`🧹 已清空发货总量 ${hasValRows.length} 行并同步云端`, 'success');
    this.refresh();
  },

  goToPage(p) { this.currentPage = p; this.renderTable(); },

  clearSkuFilter() {
    const input = $('#forecast-search-sku');
    if (input) { input.value = ''; input.placeholder = '🔍 搜索SKU'; }
    this.skuSearch = ''; this.skuBatchSet = null; this.currentPage = 0;
    this.renderTable();
  },

  onSkuSearch() {
    const input = $('#forecast-search-sku');
    this.skuSearch = input ? input.value : '';
    this.currentPage = 0;
    this.renderTable();
  },

  // ---- 在线编辑：点击单元格改值，失焦即保存并推云端 ----
  startEdit(rowIdx, field, cell) {
    if (this.isReadOnly) { showToast('只读账号不能修改预测数据', 'error'); return; }
    if (this.editing) return;
    if (typeof FcRangeSum !== 'undefined' && FcRangeSum.shouldSuppressClick()) return; // v297：框选拖动不触发编辑
    const pageData = getPageData(this.filteredData, this.currentPage);
    const row = pageData[rowIdx];
    if (!row) return;
    this.editing = true;
    const oldVal = fcCellDisplay(field, row[field] ?? '');
    const isNum = FUTURE_MONTHS.includes(field.replace(/^p/, '')) || ['afterSalesRate','estSales','shipTotal'].includes(field);
    cell.innerHTML = `<input class="edit-input" type="${isNum ? 'number' : 'text'}" value="${escapeHtml(oldVal)}" style="width:100%;min-width:70px">`;
    const input = cell.querySelector('input');
    input.focus(); input.select();
    const done = (save) => {
      if (!this.editing) return;
      this.editing = null;
      const nv = save ? input.value : oldVal;
      if (save) this.saveEdit(row, field, oldVal, nv);
      else this.renderTable();
    };
    input.addEventListener('blur', () => done(true));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { done(false); }
    });
  },

  // ===== v342：在线修改按人分开保存（只写/只推自己的 fcedit_<我> 行）=====
  // 以前是「谁改一格就把整张预测主表推上云」，两个人同时保存会互相覆盖；现在各写各的，互不影响。
  _myEditMap(create) {
    const all = fcGetAllEdits();
    const u = this.userName || '';
    if (!all[u] || typeof all[u] !== 'object' || Array.isArray(all[u])) { if (!create) return {}; all[u] = {}; }
    return all[u];
  },
  _ensureMyRowEdit(mine, k) {
    if (!mine[k] || typeof mine[k] !== 'object') mine[k] = {};
    return mine[k];
  },
  _persistMyEdits() {
    const all = fcGetAllEdits();
    const me = all[this.userName || ''] || {};
    Store._set('data_fcedits', all);
    try {
      if (typeof Sync !== 'undefined' && Sync.enabled) {
        Sync.pushForecastEdits(this.userName || '', me).catch(e => {
          console.warn('[forecast] 在线修改推送失败', e);
          showToast('云端同步失败：' + ((e && e.message) || e), 'error');
        });
      }
    } catch (e) { console.warn('[forecast] 在线修改推送异常', e); }
  },

  saveEdit(row, field, oldVal, newVal) {
    if (this.isReadOnly) { showToast('只读账号不能修改预测数据', 'error'); return; }
    // v356：组长可改自己+组员的行，普通运营与只读账号不得越权改别人的行
    if (!this.isAdmin) {
      const visible = forecastVisibleOpNames(this.userName);
      if (!visible.some(n => nameMatches(row.opManager, n))) { showToast('无权修改该运营的 SKU', 'error'); this.renderTable(); return; }
    }
    const base = Store.getData('forecast') || [];
    const k = row._key != null ? row._key : forecastKey(row);
    if (!base.some(r => forecastKey(r) === k)) { showToast('未找到原始行，保存失败', 'error'); this.renderTable(); return; }
    const mine = this._myEditMap(true);
    this._ensureMyRowEdit(mine, k)[field] = newVal;
    this._persistMyEdits(); // v342：只推我自己那一行在线修改
    if (String(oldVal) !== String(newVal)) {
      Store.addHistory({ user: this.userName, role: 'forecast', action: '编辑预测', detail: `${row.channelSku}/${field}: "${oldVal}"→"${newVal}"` });
    }
    showToast('✓ 已保存并同步云端', 'success');
    this.refresh();
  },

  // ---- SKU 点击弹窗：关键属性 + 2025/2026 历史（历史不占主表列宽）----
  showSkuDetails(key) {
    const allRows = buildForecastRows();
    const row = allRows.find(r => forecastKey(r) === key) || (this.filteredData || []).find(r => r._key === key);
    if (!row) return;
    // v333：同一 SKU + 渠道1 下其他平台（且其他运营）的在线预估（不含本运营）
    const ch1Others = fcCh1OtherPlatforms(row, allRows);
    // 公司级别销量 = 加权月销(T-2)*0.6 + 正常库存月销(T)*0.4（用户口径），两列来自6平台表。
    const ws = parseFloat(row.weightedSales) || 0, ms = parseFloat(row.monthlySales) || 0;
    const companySales = (ws * 0.6 + ms * 0.4).toFixed(1);
    // v307：白名单（云端 whitelist）按渠道SKU 匹配 —— 供应商ID / 供应商状态，匹配不到显示 '-'（同 SKU 多供应商用 / 连接去重）
    const skuNormWl = normalizeText(row.channelSku);
    const wlRows = skuNormWl ? (Store.getData('whitelist') || []).filter(r => normalizeText(r.channelSku) === skuNormWl) : [];
    const wlJoin = (arr) => {
      const out = [];
      arr.forEach(v => { const s = String(v == null ? '' : v).trim(); if (s && !out.includes(s)) out.push(s); });
      return out.join(' / ');
    };
    const wlSupplier = wlRows.length ? wlJoin(wlRows.map(r => r.supplier)) : '';
    const wlStatus = wlRows.length ? wlJoin(wlRows.map(r => r.supplierStatus)) : '';
    // 等级/30D/公司级别销量 是用户对 6平台表三列的业务叫法（priority / 30d(T-2) / 计算值）
    // v385：属性区重新排布——4 个关键指标（断货日期 / 公司级别销量 / 等级 / 30D）单独一行 KPI 卡，
    // 其余属性按 产品 / 履约 / 责任与供应商 三组紧凑键值行展示，不再一堆等大灰块
    // v387：断货日期 hover 显示可售天数；公司级别销量 hover 显示加权月销 / 正常库存月销
    // v388：悬停浮层直接带出实际数值（加权月销 / 正常库存月销；可售天数），不用占位符
    // v390：浮层改成白底卡片 + 两行明细（去掉 "= 计算结果"），样式更干净
    const fcTipNum = (v) => {
      if (v === '' || v == null) return '-';
      const n = parseFloat(String(v).replace(/,/g, ''));
      return isNaN(n) ? String(v) : String(Math.round(n * 100) / 100);
    };
    const hasDays = (row.fcAvailableDays !== '' && row.fcAvailableDays != null);
    // v393：浮层去掉重复标题，字更小更紧凑——可售天数就直接给值 + 一行小字口径；销量两项并列
    const stockoutTip = hasDays
      ? { rows: [['可售天数', `${row.fcAvailableDays} 天`], '海外仓+在途 ÷ 公司级日销'] }
      : { rows: [['可售天数', '暂无可用天数']] };
    const salesTip = {
      rows: [
        ['加权月销', fcTipNum(row.weightedSales), '× 0.6'],
        ['正常库存月销', fcTipNum(row.monthlySales), '× 0.4'],
      ],
    };
    const kpis = [
      ['断货日期', row.fcStockoutDate, stockoutTip],
      ['公司级别销量', companySales, salesTip],
      ['等级', row.priority, null],
      ['30D', row.sales30d, null],
    ];
    const attrGroups = [
      ['产品', [['品类', row.displayName], ['大类', row.bigCategory], ['淡旺季', fcSeasonSummary(row)], ['新品标记', row.isNewProduct], ['销售状态', row.salesStatus]]],
      ['属性', [['是否FBA', row.isFba], ['是否组合', row.isCombo], ['是否PO', row.isPo], ['国家', row.country], ['是否偏仓', row.isBiasWarehouse]]],
      ['负责人', [['采购负责人', row.priorityBuyer], ['计划负责人', row.planManager], ['物流负责人', fcLogisticsOwner(row), '物流负责人规则：FBA → 周媛媛；车厢盖 → 董斌伟（陈雨微的沃尔玛车盖 → 陈雨微）；其余 → 黄良耿'], ['供应商ID', wlSupplier], ['供应商状态', wlStatus]]],
    ];
    const hist = HIST2_MONTHS.concat(HIST_MONTHS).map(m => [m, row['h' + m]]);
    const fieldVal = (v) => (v === '' || v == null) ? '-' : escapeHtml(v);
    // v390：KPI 悬停提示改成结构化浮层卡片（DOM 子节点，跟随元素自动定位）
    // v393：无标题版（不重复 KPI 名）；rows 里的字符串 = 一行浅灰说明小字
    const renderKpiTip = (tip) => {
      if (!tip) return '';
      const rows = (tip.rows || []).map(r => {
        if (typeof r === 'string') return `<div class="fc-tip-note">${escapeHtml(r)}</div>`;
        const [l, v, mul] = r;
        return `<div class="fc-tip-row"><span class="fc-tip-l">${escapeHtml(String(l))}</span><b>${escapeHtml(String(v))}</b>${mul ? `<em>${escapeHtml(String(mul))}</em>` : ''}</div>`;
      }).join('');
      const title = tip.title ? `<div class="fc-tip-title">${escapeHtml(String(tip.title))}</div>` : '';
      return `<div class="fc-kpi-tip" role="tooltip">${title}${rows}</div>`;
    };
    const kpiHtml = kpis.map(([l, v, tip]) => `<div class="fc-kpi${tip ? ' fc-has-tip' : ''}"${tip ? ' tabindex="0"' : ''}><label>${l}</label><b>${fieldVal(v)}</b>${renderKpiTip(tip)}</div>`).join('');
    const groupsHtml = attrGroups.map(([title, list]) =>
      `<div class="fc-kv-group"><div class="fc-kv-title">${title}</div>` +
      list.map(([l, v, tip]) => `<div class="fc-kv-row"${tip ? ` title="${escapeHtml(tip)}"` : ''}><span>${l}</span><b>${fieldVal(v)}</b></div>`).join('') + '</div>').join('');
    // v297：历史格加 data-fcnum，容器加 fc-hist-grid，支持框选求和
    // v332：改为 25 年一行、26 年一行（12 列 × 2 行）
    const histHtml = `<div class="fc-hist-grid">` +
      hist.map(([m, v]) => {
        const num = (v !== '' && v != null && !isNaN(parseFloat(String(v)))) ? ` data-fcnum="${escapeHtml(String(v))}"` : '';
        return `<div class="fc-detail-item"><label>${m}</label><span${num}>${fieldVal(v)}</span></div>`;
      }).join('') + '</div>';
    // v333/v334：渠道1 同 SKU 其他平台运营的在线预估（历史销量下面，放平台 / 运营 / 2701–2707 各月预估；没有就不显示）
    const othMonths = FUTURE_MONTHS.slice(0, 7);
    const othHtml = ch1Others.length
      ? `<h4 style="margin:16px 0 8px;font-size:14px">渠道1 · 其他平台在线预估</h4>
        <div class="fc-oth-wrap"><table class="fc-oth-tbl"><thead><tr><th>平台</th><th>运营负责人</th>${othMonths.map(m => `<th style="text-align:right">${m}</th>`).join('')}</tr></thead><tbody>` +
        ch1Others.map(g => `<tr><td>${escapeHtml(g.platform || '-')}</td><td>${escapeHtml(g.opManager || '-')}</td>` +
          // v344：数字格加 data-fcnum，支持像主表一样框选后右下角求和（去掉 v342 的底部合计行）
          othMonths.map(m => {
            const v = g.vals[m];
            const num = v == null ? 0 : (Math.round(v * 10) / 10);
            return `<td data-fcnum="${num}" style="text-align:right;font-variant-numeric:tabular-nums">${num}</td>`;
          }).join('') + `</tr>`).join('') +
        `</tbody></table></div>`
      : '';
    // v386：标题行——渠道/负责人去掉中间的点，货品ID 从属性组挪到标题同一行
    const headHtml = `<div style="margin-bottom:10px;padding:10px 12px;background:var(--bg-subtle,#f1f5f9);border-radius:8px">
        <strong style="font-size:15px">${escapeHtml(row.channelSku || '-')}</strong>
        <span style="color:var(--text-muted);font-size:12px;margin-left:10px">${escapeHtml(row.channel || '')} ${escapeHtml(row.opManager || '')}</span>
        ${row.goodsId ? `<span class="fc-head-gid" style="color:var(--text-muted);font-size:12px;margin-left:10px" title="货品ID">ID ${escapeHtml(row.goodsId)}</span>` : ''}
        <!-- v349：仅当预估表与 6平台表运营不一致时，显示匹配前主表里的原运营名 -->
        ${row._origOpManager ? `<span style="color:var(--text-muted);font-size:11px;margin-left:10px">上一个预估运营：${escapeHtml(row._origOpManager)}</span>` : ''}
      </div>`;
    const pane0 = `
      <h4 class="fc-sec-title">关键指标</h4>
      <div class="fc-kpi-row">${kpiHtml}</div>
      <div class="fc-kv-groups">${groupsHtml}</div>
      <h4 class="fc-sec-title" style="margin-top:14px">历史销量 2025-1 – 2026-12 · 在线实时预估</h4>
      ${fcHistTrendSvg(row, ch1Others)}
      ${histHtml}
      <div class="fc-formula-line"><span>算法口径</span><span class="fc-bubble-wrap" tabindex="0">?<span class="fc-bubble">💡 公司级别销量 = 加权月销×0.6 + 正常库存月销×0.4<br>⏰ 断货日期 = 当天 + 可售天数；可售天数 = (海外仓总库存 + 在途) / 公司级日销<br>🛒 上架日期 = 可售天数 &lt; 30 ? 当天 + 60 : 断货日期</span></span></div>
      ${othHtml}`;
    // v384：弹窗分两页——第 1 页销量与属性，第 2 页当月/次月发货与交付（采购/物流条形图）
    const body = headHtml + `
      <div class="fc-dt-tabs">
        <button type="button" class="fc-dt-tab active" data-pane="0" onclick="ForecastUI.skuDetailTab(0)">📈 销量与属性</button>
        <button type="button" class="fc-dt-tab" data-pane="1" onclick="ForecastUI.skuDetailTab(1)">🚚 发货与交付（${MONTH_NOW} / ${MONTH_NEXT}）</button>
      </div>
      <div id="fc-dt-pane-0">${pane0}</div>
      <div id="fc-dt-pane-1" style="display:none">${fcShipDeliveryHtml(row)}</div>`;
    Modal.show('SKU 详情', body);
  },

  // ---- 行内预测工具：按品类系数逐月递推，运营可改默认值、自动跳数值，并一键填入在线表 2701–2712 ----
  openPredictTool(key) {
    if (this.isReadOnly) { showToast('只读账号不能修改预测数据', 'error'); return; }
    const row = buildForecastRows().find(r => forecastKey(r) === key) || (this.filteredData || []).find(r => r._key === key);
    if (!row) return;
    const coef = fcPredictCoef(row);
    this._predict = { key, row, coef, values: fcPredictDefaults(row, coef) };
    this.renderPredictModal();
  },

  renderPredictModal() {
    const s = this._predict;
    if (!s) return;
    const { row, coef } = s;
    const cells = FC_PRED_MONTHS.map((m, i) => `
      <div class="fc-predict-cell">
        <div class="fc-predict-month">${m}</div>
        <input id="fc-predict-val-${i}" class="fc-predict-input" type="number" step="1" inputmode="numeric" value="${escapeHtml(s.values[i] ?? '')}" oninput="ForecastUI.onPredictInput(${i}, this.value)" autocomplete="off">
        <div class="fc-predict-coef" title="当月系数">×${coef.coefs ? coef.coefs[i] : '-'}</div>
      </div>`).join('');
    const warn = coef.fallback
      ? `<span class="fc-predict-warn">大类「${escapeHtml(coef.cat || '空')}」在 ${coef.group} 区没有，按「其他」系数</span>`
      : `取系数：${coef.group} · ${escapeHtml(coef.usedKey)}`;
    // v303/v325：撤回按钮——仅当本次会话里对此行点过「填入在线表」或「恢复默认」时才可点，点后把 2701–2712 恢复为上次修改前的值
    const undo = (this._predictUndo && this._predictUndo.key === s.key) ? this._predictUndo : null;
    const undoAt = undo ? new Date(undo.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
    const undoHint = undo
      ? `<div class="fc-predict-undo-hint">🕘 已于 ${escapeHtml(undoAt)} 修改在线表，可点「撤回在线表修改」把本行 2701–2712 恢复为修改前的值。</div>`
      : '';
    const undoBtn = `<button class="btn-sm fc-predict-undo" onclick="ForecastUI.undoPredictApply()" title="${undo ? `把在线表本行 2701–2712 恢复为 ${escapeHtml(undoAt)} 修改前的值（其他列不受影响）` : '还没有可撤回的在线表修改：先点「填入在线表」或「恢复默认」，之后可在这里撤回'}"${undo ? '' : ' disabled'}>↩ 撤回在线表修改</button>`;
    const body = `
      <div class="fc-predict-head">
        <strong>${escapeHtml(row.channelSku || '-')}</strong>
        <span>${escapeHtml(row.channel || '-')} · 大类 ${escapeHtml(row.bigCategory || '-')} · 2611 历史销量 ${escapeHtml(row.h2611 ?? '-')}</span>
      </div>
      <div class="fc-predict-meta">${warn}</div>
      <div class="fc-predict-scroll"><div class="fc-predict-grid">${cells}</div></div>
      <p class="fc-predict-note">默认值：2612 = ROUND(2611 历史销量 × 当月系数, 0)，之后每月 = ROUND(上月值 × 当月系数, 0)。运营可改任意月份数值，后面的月份会自动按公式重算；确认后点「填入在线表」写回本行 2701–2712（自动保存云端）。</p>
      ${undoHint}
      <div class="fc-predict-actions">
        <button class="btn-sm" onclick="ForecastUI.resetPredictDefaults()" title="把在线表本行 2701–2712 恢复为管理员上传值（运营修改前），预测工具里的系数推算值不变">恢复默认</button>
        ${undoBtn}
        <button class="btn-sm" onclick="Modal.close()">关闭</button>
        <button class="btn-primary btn-sm" onclick="ForecastUI.applyPredictToRow()">✓ 填入在线表 2701–2712</button>
      </div>`;
    Modal.show('🔮 预测工具 · ' + (row.channelSku || ''), body);
  },

  // 运营改某一月 → 按公式把后面月份依次重算（2612→2701→…→2712）
  onPredictInput(idx, raw) {
    const s = this._predict;
    if (!s) return;
    s.values[idx] = raw;
    const n = parseFloat(String(raw).replace(/,/g, ''));
    if (isNaN(n) || !s.coef.coefs) return;
    let prev = n;
    for (let j = idx + 1; j < FC_PRED_MONTHS.length; j++) {
      const v = Math.round(prev * s.coef.coefs[j]);
      s.values[j] = String(v);
      prev = v;
      const el = document.getElementById('fc-predict-val-' + j);
      if (el) el.value = String(v);
    }
  },

  // v325：「恢复默认」= 把在线表本行 2701–2712 恢复成管理员上传值（清掉运营对这些月份的 _edited 并推云），
  // 只动这 12 个月，预测备注/发货总量等其他列与预测工具里的系数推算值都不动。
  resetPredictDefaults() {
    if (this.isReadOnly) { showToast('只读账号不能修改预测数据', 'error'); return; }
    const s = this._predict;
    if (!s) return;
    const all = Store.getData('forecast') || [];
    const k = s.row._key != null ? s.row._key : forecastKey(s.row);
    if (!all.some(r => forecastKey(r) === k)) { showToast('未找到原始行，恢复失败', 'error'); return; }
    const mine = this._myEditMap(false);
    const ed = mine[k];
    const prev = {};
    let changed = 0;
    if (ed && typeof ed === 'object') {
      FUTURE_MONTHS.forEach(m => {
        const f = 'p' + m;
        if (Object.prototype.hasOwnProperty.call(ed, f)) { prev[f] = ed[f]; delete ed[f]; changed++; }
      });
      if (!Object.keys(ed).length) delete mine[k];
    }
    if (!changed) { showToast('在线表 2701–2712 已是管理员上传值', 'info'); return; }
    // 留一份恢复前快照，使「↩ 撤回在线表修改」也能撤回这次恢复
    if (!(this._predictUndo && this._predictUndo.key === k)) {
      this._predictUndo = { key: k, sku: s.row.channelSku || '', prev, at: Date.now() };
    }
    this._persistMyEdits();
    Store.addHistory({ user: this.userName, role: 'forecast', action: '恢复上传值', detail: `${s.row.channelSku || ''}: 在线表 2701–2712 恢复为管理员上传值（${changed} 个月）` });
    showToast(`✓ 在线表 2701–2712 已恢复为管理员上传值（${changed} 个月），预测工具推算值不变`, 'success');
    this.refresh();
    this.renderPredictModal(); // 保持弹窗，系数推算值原样，撤回按钮可用
  },

  // 一键把工具里的 2701–2712 填入在线表本行（写 _edited，自动同步云端）；v303 填入前快照旧值供「撤回在线表修改」
  applyPredictToRow() {
    if (this.isReadOnly) { showToast('只读账号不能修改预测数据', 'error'); return; }
    const s = this._predict;
    if (!s) return;
    const all = Store.getData('forecast') || [];
    const k = s.row._key != null ? s.row._key : forecastKey(s.row);
    if (!all.some(r => forecastKey(r) === k)) { showToast('未找到原始行，保存失败', 'error'); return; }
    // 先筛出要写入的月份，没有可填值就直接报错（不写云端、也不记撤回快照）
    const entries = [];
    FUTURE_MONTHS.forEach((m, i) => {
      const v = String(s.values[i + 1] ?? '').trim();
      if (v !== '') entries.push(['p' + m, v]);
    });
    if (!entries.length) { showToast('没有可填入的数值', 'error'); return; }
    const mine = this._myEditMap(true);
    const ed = this._ensureMyRowEdit(mine, k);
    // 记录「填入前」本行 2701–2712 在（我的）在线修改里的原值（原本没改过的字段也记下"不存在"），撤回时原样还原；
    // 连续多次填入仍只保留最早那次快照，撤回一次即可回到最初状态
    if (!(this._predictUndo && this._predictUndo.key === k)) {
      const prev = {};
      FUTURE_MONTHS.forEach(m => {
        const f = 'p' + m;
        if (Object.prototype.hasOwnProperty.call(ed, f)) prev[f] = ed[f];
      });
      this._predictUndo = { key: k, sku: s.row.channelSku || '', prev, at: Date.now() };
    }
    entries.forEach(([f, v]) => { ed[f] = v; });
    const filled = entries.length;
    this._persistMyEdits();
    showToast(`✓ 已填入在线表 2701–2712（${filled} 个月）并同步云端，可点「撤回在线表修改」恢复`, 'success');
    this.refresh();
    this.renderPredictModal(); // v303：填入后保留弹窗，此时「撤回在线表修改」可点
  },

  // v303：撤回上一次「填入在线表」——只把本行 2701–2712 恢复为填入前的值，预测备注等其他列不动
  undoPredictApply() {
    if (this.isReadOnly) { showToast('只读账号不能修改预测数据', 'error'); return; }
    const u = this._predictUndo;
    if (!u) { showToast('没有可撤回的填入记录', 'error'); return; }
    const all = Store.getData('forecast') || [];
    if (!all.some(r => forecastKey(r) === u.key)) { showToast('未找到原始行，撤回失败', 'error'); return; }
    const mine = this._myEditMap(true);
    const ed = this._ensureMyRowEdit(mine, u.key);
    FUTURE_MONTHS.forEach(m => {
      const f = 'p' + m;
      if (Object.prototype.hasOwnProperty.call(u.prev, f)) ed[f] = u.prev[f];
      else delete ed[f];
    });
    if (!Object.keys(ed).length) delete mine[u.key]; // 没有其他在线修改时保持行结构干净
    this._persistMyEdits();
    Store.addHistory({ user: this.userName, role: 'forecast', action: '预测撤回', detail: `${u.sku || ''}: 撤回在线表修改，2701–2712 恢复为修改前` });
    this._predictUndo = null;
    showToast('↩ 已撤回：在线表 2701–2712 已恢复为修改前的值', 'success');
    this.refresh();
    if (this._predict) this.renderPredictModal();
  },

  // ---- 导出：运营/管理员填进 xlsm 模板；v327 计划只读账号导出当前搜索 SKU 的在线表全部列 ----
  // v361：组长导出可选范围（仅自己 / 全部行=自己+组员 / 仅修改过的行=自己+组员在线改过的，含组员自己改后的值）
  _fcLeaderExportBase() {
    const visible = forecastVisibleOpNames(this.userName);
    return buildForecastRows().filter(r => visible.some(n => nameMatches(r.opManager, n)));
  },
  _fcLeaderExportRows(scope) {
    const base = this._fcLeaderExportBase();
    if (scope === 'self') return base.filter(r => nameMatches(r.opManager, this.userName));
    // v361：修改过的行 = 自己 + 组员中任意人在线改过的行（r._edited 已由 fcBuildEditsIndex 合并全部人修改）
    if (scope === 'edited') return base.filter(r => r._edited && Object.keys(r._edited).length > 0);
    return base; // all：自己 + 组员全部行（不受页面筛选影响）
  },
  openExportScopeModal() {
    const counts = {
      self: this._fcLeaderExportRows('self').length,
      all: this._fcLeaderExportRows('all').length,
      edited: this._fcLeaderExportRows('edited').length,
    };
    const opts = [
      ['all', '全部行（自己 + 组员）', '导出权限内全部 SKU，不受当前页面筛选影响'],
      ['self', '仅自己名字的行', '只导出运营负责人为你本人的 SKU'],
      ['edited', '仅修改过的行（自己 + 组员）', '导出在线修改过的 SKU，组员自己改的取组员改后的值'],
    ];
    Modal.show('选择导出范围', `
      <p style="margin:0 0 12px;color:var(--text-muted);font-size:13px">导出为 xlsm 模板（保留宏）。请选择本次要包含的行范围：</p>
      <div style="display:flex;flex-direction:column;gap:10px">
        ${opts.map(([v, t, d], i) => `
          <label style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border:1px solid var(--border);border-radius:8px;cursor:pointer">
            <input type="radio" name="fc-export-scope" value="${v}" ${i === 0 ? 'checked' : ''} style="margin-top:3px">
            <span><strong>${t}</strong> <span style="color:var(--text-muted);font-size:12px">（${counts[v]} 行）</span><br><span style="color:var(--text-muted);font-size:12px">${d}</span></span>
          </label>`).join('')}
      </div>
      <div style="margin-top:16px;display:flex;gap:10px;justify-content:flex-end">
        <button type="button" class="btn-sm" onclick="Modal.close()">取消</button>
        <button type="button" class="btn-primary btn-sm" onclick="ForecastUI.confirmExportScope()">⬇️ 导出 xlsm</button>
      </div>`);
  },
  confirmExportScope() {
    const el = document.querySelector('input[name="fc-export-scope"]:checked');
    const scope = el ? el.value : 'all';
    Modal.close();
    return this._doExportXlsm(this._fcLeaderExportRows(scope), scope);
  },
  async exportAll() {
    // v327：计划只读账号按当前 SKU 搜索导出在线表全部列（无搜索则全部 SKU），不走 xlsm 宏模板
    if (this.isReadOnly || isForecastReadOnly(this.userName)) return this.exportReadOnlyOnlineTable();
    // v361：组长弹窗选范围；其他运营/管理员保持原一键导出
    if (!this.isAdmin && getOperationLeaderMembers(this.userName).length > 0) return this.openExportScopeModal();
    const all = this.isAdmin ? buildForecastRows() : this.getData();
    return this._doExportXlsm(all, 'all');
  },
  async _doExportXlsm(all, scope) {
    if (!all.length) { showToast('该范围暂无可导出的预测数据', 'error'); return; }
    // 运营在线改过的值优先，覆盖时间节点按短日期导出
    const getv = (r, f) => {
      const v = (r._edited && Object.prototype.hasOwnProperty.call(r._edited, f)) ? r._edited[f] : (r[f] ?? '');
      return (v === undefined || v === null) ? '' : (f === 'coverNode' ? fcShortDate(v) : v);
    };
    const aoa = all.map(r => FORECAST_EXPORT_COLS.map(c => getv(r, c.f)));
    try {
      const bytes = await fcBuildForecastXlsmBytes(aoa);
      const scopeLbl = ({ all: '全部行', self: '仅自己', edited: '仅修改行' })[scope] || '全部行';
      const fname = '销售预估_' + (scope === 'all' ? '运营在线' : scopeLbl) + '_' + new Date().toISOString().slice(0, 10) + '.xlsm';
      fcDownloadBytes(bytes, fname, 'application/vnd.ms-excel.sheet.macroEnabled.12');
      Store.addHistory({ user: this.userName, role: 'forecast', action: '导出预测全表', detail: all.length + ' 条（' + scopeLbl + '，模板 xlsm，保留宏）' });
      showToast('已导出 ' + all.length + ' 条（' + scopeLbl + '，模板 xlsm，启用宏即可生成结果）', 'success');
    } catch (e) {
      console.error('[exportAll] 生成 xlsm 模板失败', e);
      showToast('导出失败：' + ((e && e.message) || '未知错误'), 'error');
    }
  },

  // v327：计划只读账号导出——按当前 SKU 搜索（单条/批量）过滤，输出在线表全部列；
  // 没有搜索时默认导出全部 SKU。列顺序/显示值与看板「全部列」一致，不依赖 xlsm 宏模板。
  async exportReadOnlyOnlineTable() {
    let rows = buildForecastRows();
    const q = String(this.skuSearch || '').trim();
    if (q) rows = rows.filter(r => normalizeText(r.channelSku).includes(normalizeText(q)));
    const batch = this.skuBatchSet && this.skuBatchSet.size ? this.skuBatchSet : null;
    if (batch) rows = rows.filter(r => batch.has(normalizeText(r.channelSku)));
    if (!rows.length) { showToast('当前搜索没有可导出的预测数据', 'error'); return; }
    try {
      await ensureXLSX();
      const cols = FORECAST_COLS_ALL;
      const aoa = [cols.map(c => c.l)];
      rows.forEach(r => aoa.push(cols.map(c => {
        const v = fcCellDisplay(c.f, r[c.f]);
        return (v === undefined || v === null) ? '' : v;
      })));
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, '预测在线表');
      const fname = '预测在线表_' + (this.userName || '计划') + '_' + new Date().toISOString().slice(0, 10) + '.xlsx';
      XLSX.writeFile(wb, fname);
      Store.addHistory({ user: this.userName, role: 'forecast', action: '导出预测在线表', detail: `${rows.length} 条 × ${cols.length} 列${(q || batch) ? '（按搜索SKU）' : '（全部SKU）'}` });
      showToast(`已导出 ${rows.length} 条 × ${cols.length} 列（在线表全部列）`, 'success');
    } catch (e) {
      console.error('[exportReadOnlyOnlineTable] 导出失败', e);
      showToast('导出失败：' + ((e && e.message) || '未知错误'), 'error');
    }
  },
};

// v297：预测看板表头多选筛选（平台/渠道/显示名称/大类/销售状态）——复用运营看板同款 mixin
const FORECAST_MULTI_FILTERS = [
  { col: 'platform', prop: 'platformFilter', field: 'platform', label: '平台' },
  // v352：计划名字（6平台表 planManager，仅计划人员登录显示该列）
  { col: 'plan-name', prop: 'planNameFilter', field: 'planManager', label: '计划名字' },
  { col: 'channel', prop: 'channelFilter', field: 'channel', label: '渠道' },
  // v360：运营负责人多选筛选（选项按权限范围：组长=自己+组员，普通运营=自己，只读/管理员=全部）
  { col: 'op-manager', prop: 'opManagerFilter', field: 'opManager', label: '运营负责人' },
  { col: 'goods-id', prop: 'goodsIdFilter', field: 'goodsId', label: '货品ID' },
  { col: 'name', prop: 'nameFilter', field: 'displayName', label: '品类' },
  { col: 'big-category', prop: 'bigCategoryFilter', field: 'bigCategory', label: '大类' },
  { col: 'status', prop: 'statusFilter', field: 'salesStatus', label: '销售状态' },
  // v324：公式备注筛选（数据源为 buildForecastRows() 计算后的值）
  { col: 'formula-note', prop: 'formulaNoteFilter', field: 'fcFormulaNote', label: '公式备注' },
  // v383：优先级（计划看板专属列，来源 planShipMetrics）
  { col: 'priority', prop: 'priorityFilter', field: '_shipPriority', label: '优先级' },
];
// idPrefix 传 'ForecastUI'：mixin 内部据此拼全局对象名（面板 onclick 用 ForecastUI.clearMultiFilter），
// 拼面板 id 与 data-header-filter 前缀也统一为 ForecastUI-xxx，与表头渲染保持一致。
Object.assign(ForecastUI, headerMultiSelectMixin('ForecastUI', FORECAST_MULTI_FILTERS, 'renderTable'));
// v331：预测看板表头数字筛选（剩余年底备货量 / 公式建议）——复用与计划/运营同款数值面板
const FORECAST_NUM_FILTERS = [
  { col: 'year-end-qty', prop: 'yearEndQtyFilter', field: 'fcYearEndQty' },
  { col: 'formula-suggest', prop: 'formulaSuggestFilter', field: 'fcFormulaSuggest' },
  // v351/v352：断货日期、最近批次上架日期区间筛选（晚于/早于/等于/介于，yyyy-mm-dd）
  { col: 'stockout-date', prop: 'stockoutDateFilter', field: 'fcStockoutDate', type: 'date' },
  { col: 'on-shelf-date', prop: 'onShelfDateFilter', field: 'p6OnShelfDate', type: 'date' },
  // v378：最近批次上架数量数字筛选
  { col: 'on-shelf-qty', prop: 'onShelfQtyFilter', field: 'p6OnShelfQty' },
  // v363：海外仓可售天数 / 海外仓+在途可售天数（buildForecastRows 计算值，数值筛选）
  { col: 'overseas-days', prop: 'overseasDaysFilter', field: 'fcOverseasDays' },
  { col: 'available-days', prop: 'availableDaysFilter', field: 'fcAvailableDays' },
  // v383：建议发货量（计划看板专属列）
  { col: 'ship-qty', prop: 'shipQtyFilter', field: '_shipQty' },
  // v387：12月/1月 发货目标数字筛选
  { col: 'aug-target', prop: 'augTargetFilter', field: 'augTarget' },
  { col: 'next-target', prop: 'nextTargetFilter', field: 'nextMonthTarget' },
  // v388：售后率数字筛选（按百分比口径比较：源值可能是 0.044 也可能已是 4.4，统一换算成 4.4 再比）
  { col: 'after-sales', prop: 'afterSalesFilter', field: 'afterSalesRate', type: 'pct' },
];
Object.assign(ForecastUI, numericFilterMixin('ForecastUI', FORECAST_NUM_FILTERS, 'renderTable'));
ForecastUI.clearAllNumFilters = function () {
  FORECAST_NUM_FILTERS.forEach(d => { this[d.prop] = null; });
  document.querySelectorAll('.excel-filter-panel').forEach(p => {
    if (p.id && p.id.indexOf('ForecastUI-') === 0) { p.style.display = 'none'; p.dataset.op = 'all'; }
  });
};
// 预测看板数据源是 buildForecastRows()，且非管理员只看自己名下——不能用默认的 Merger.getMergedData()
ForecastUI._hmGetSourceData = function () {
  let data = buildForecastRows();
  // v321：只读全员账号（计划员）也看全部运营的筛选选项（原来误按本人 opManager 过滤 → 表头筛选项全空）
  const ro = this.isReadOnly || isForecastReadOnly(this.userName);
  // v356：组长筛选选项含自己 + 组员
  if (!this.isAdmin && !ro && this.userName) {
    const visible = forecastVisibleOpNames(this.userName);
    data = data.filter(r => visible.some(n => nameMatches(r.opManager, n)));
  }
  return data;
};
// 预测看板 srcdata 的 displayName 已在 buildForecastRows 投影好，无需 getDeliveryBasedData 兜底（mixin 内 try/catch 会回退到 data）

// UI 对象注册表：const 声明的对象不会挂到 window 上，故用注册表让 openHeaderFilter / 内联 onclick 能按名字取到
const UI_REGISTRY = { PlanUI, OperationUI, PurchaseUI, AdminUI, ForecastUI };
// 同时挂到 window，保证内联 onclick="PlanUI.xxx()" 等写法也能解析
window.PlanUI = PlanUI; window.OperationUI = OperationUI; window.PurchaseUI = PurchaseUI; window.AdminUI = AdminUI; window.ForecastUI = ForecastUI;

// ===== 登录与路由 =====
let currentRole = '';
let currentUserName = ''; // 当前登录用户名（全局唯一，解决切换角色后催更归属错误）
const roleLabels = { admin: '管理员', purchase: '采购', plan: '计划', operation: '运营', forecast: '预测' };

function handleRoleLogin(role) {
  if (role === 'purchase') {
    showToast('采购入口已关闭', 'warn');
    Screen.show('screen-role');
    return;
  }
  if (role === 'admin') {
    Screen.show('screen-admin-login');
    $('#admin-pwd').focus();
  } else {
    currentRole = role;
    const roleMap = { purchase: '采购', plan: '计划', operation: '运营', forecast: '预测' };
    $('#name-login-title').textContent = roleMap[role] || role;
    $('#name-login-error').textContent = '';
    $('#user-name-input').value = '';
    const pwdWrap = $('#user-pwd-wrap');
    const pwdInput = $('#user-pwd-input');
    if (pwdWrap) pwdWrap.style.display = role === 'purchase' ? 'block' : 'none';
    if (pwdInput) pwdInput.value = '';
    Screen.show('screen-name-login');
    setTimeout(() => $('#user-name-input').focus(), 50);
  }
}

function isRoleAdmin(role, name) {
  if (!name) return false;
  const nameNorm = normalizeText(name);
  const personnel = Store.getPersonnel();
  const admins = (personnel.admins && personnel.admins[role]) || [];
  return admins.some(n => normalizeText(n) === nameNorm);
}

// 获取品类负责人配置（姓名 + 负责的品类列表）
function getCategoryManager(name) {
  const p = Store.getPersonnel();
  const list = p.categoryManagers || [];
  return list.find(m => normalizeText(m.name) === normalizeText(name)) || null;
}

// v356：预测工作台的运营组长 → 组员名单（仅预测工作台生效；组长可看/改自己与组员的 SKU）
function getOperationLeaderMembers(name) {
  if (!name) return [];
  const n = normalizeText(name);
  const entry = (Store.getPersonnel().operationLeaders || []).find(m => normalizeText(m && m.name) === n);
  return entry && Array.isArray(entry.members) ? entry.members.filter(Boolean) : [];
}

function forecastVisibleOpNames(name) {
  if (!name) return [];
  return [name, ...getOperationLeaderMembers(name).filter(m => normalizeText(m) !== normalizeText(name))];
}

// v318：预测看板全员只读身份（计划人员等）——可看所有运营的预测，禁止在线编辑/清空/上传
function isForecastReadOnly(name) {
  if (!name) return false;
  if (typeof isRoleAdmin === 'function' && isRoleAdmin('forecast', name)) return false; // 管理员优先
  const list = (Store.getPersonnel().forecastReadOnly) || [];
  const n = normalizeText(name);
  return list.some(x => normalizeText(x) === n);
}

function checkNameInData(role, name) {
  const nameNorm = normalizeText(name);
  const personnel = Store.getPersonnel();
  const list = personnel[role] || [];
  if (list.length > 0 && list.some(n => normalizeText(n) === nameNorm)) return true;
  // 分页面管理员可直接登录对应工作台
  if (isRoleAdmin(role, name)) return true;

  const sales = Store.getData('sales');
  const supplier = Store.getData('supplier');
  const whitelist = Store.getData('whitelist');

  if (role === 'operation') return sales.some(r => nameMatches(r.opManager, name));
  if (role === 'plan') return sales.some(r => nameMatches(r.planManager, name));
  if (role === 'purchase') {
    return supplier.some(r => nameMatches(r.buyer, name)) ||
           sales.some(r => nameMatches(r.priorityBuyer, name)) ||
           whitelist.some(r => nameMatches(r.buyer, name));
  }
  if (role === 'forecast') {
    // v305：预测看板独立登录名单（人员管理 → 预测）；v318 增加全员只读名单（计划三人）
    if (isForecastReadOnly(name)) return true;
    if ((personnel.forecast || []).length > 0) return false;
    const p6 = Store.getData('platform6') || [];
    return p6.some(r => nameMatches(r.opManager, name));
  }
  return false;
}

// 进入对应工作台（抽取复用）
// 清空所有筛选/搜索框的 DOM 输入与数值筛选面板，确保切换账号（同一页面实例）时不互相遗留筛选条件
function clearAllFilterDomInputs() {
  const textIds = [
    'purchase-search-sku', 'purchase-search-channel', 'purchase-search-supplier', 'purchase-search-status',
    'purchase-replenish-search-sku',
    'plan-search-sku', 'plan-search-buyer', 'plan-filter-status',
    'op-search-sku', 'op-filter-status'
  ];
  textIds.forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  // 批量 SKU 检索集复位
  [PlanUI, OperationUI, PurchaseUI, ForecastUI].forEach(ui => { if (typeof ui !== 'undefined' && ui) ui.skuBatchSet = new Set(); });
  // 多选筛选复位，避免切换账号后沿用上一个账号的选中（v297：含预测看板）
  [PlanUI, OperationUI, PurchaseUI, ForecastUI].forEach(ui => {
    if (ui && ui.clearAllMultiFilters) ui.clearAllMultiFilters();
  });
  // v324：预测看板 SKU 搜索框复位——同时清掉内存里的 skuSearch（原来只清 DOM value，
  // 导致计划账号搜 SKU 后退出、换运营账号登录仍按旧 skuSearch 过滤，而搜索框是空的）
  const fcSearch = document.getElementById('forecast-search-sku');
  if (fcSearch) { fcSearch.value = ''; fcSearch.placeholder = '🔍 搜索SKU'; }
  if (typeof ForecastUI !== 'undefined' && ForecastUI) {
    ForecastUI.skuSearch = '';
    ForecastUI.currentPage = 0;
  }
  // v298：预测标签筛选复位
  // v298：预测标签筛选复位
  if (typeof ForecastUI !== 'undefined' && ForecastUI && ForecastUI.clearAllNumFilters) {
    ForecastUI.clearAllNumFilters(); // v331：预测数字筛选复位
  }
  if (typeof ForecastUI !== 'undefined' && ForecastUI.clearTagFilters) {
    ForecastUI.tagFilter = { profit: false, after: false, slow: false };
    ['fc-tag-profit', 'fc-tag-after', 'fc-tag-slow'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('active');
    });
  }
  // 数值筛选面板：关闭、清空输入、op 复位为 all
  document.querySelectorAll('.excel-filter-panel').forEach(p => p.style.display = 'none');
  ['purchase', 'plan', 'op'].forEach(prefix => {
    ['aug-target', 'pending', 'pending-combo', 'delivery-qty', 'remaining-delivery'].forEach(which => {
      const op = document.getElementById(prefix + '-' + which + '-op');
      if (op) op.value = 'all';
      const v1 = document.getElementById(prefix + '-' + which + '-v1');
      const v2 = document.getElementById(prefix + '-' + which + '-v2');
      if (v1) v1.value = '';
      if (v2) v2.value = '';
      const inputs = document.getElementById(prefix + '-' + which + '-inputs');
      if (inputs) inputs.style.display = 'none';
      const panel = document.getElementById(prefix + '-' + which + '-panel');
      if (panel) panel.dataset.op = 'all';
    });
  });
  // 采购工厂筛选按钮高亮复位
  document.querySelectorAll('[data-factory-filter]').forEach(b => b.classList.remove('active'));
}

function enterWorkbench(role, name) {
  if (role === 'purchase') {
    Screen.show('screen-role');
    return;
  }
  currentUserName = name;
  // 进入任一工作台前先清空筛选，保证每个账号从干净状态开始（不继承上一个账号的筛选）
  clearAllFilterDomInputs();
  if (role === 'purchase') {
    Screen.show('screen-purchase');
    PurchaseUI.init(name);
  } else if (role === 'plan') {
    Screen.show('screen-plan');
    PlanUI.init(name);
  } else if (role === 'operation') {
    Screen.show('screen-operation');
    OperationUI.init(name);
  } else if (role === 'forecast') {
    Screen.show('screen-forecast');
    ForecastUI.init(name);
  }
  // v287：进入工作台后才启动定时自动刷新 + 拉取共享元信息（角色选择页不需要，避免首屏并发请求）
  try { Sync.startAutoRefresh(25000); } catch (e) {}
  try { loadSharedMetaOnce(); } catch (e) {}
  try { preloadXLSXWhenIdle(); } catch (e) {}
  // 后台自动拉取云端数据（仅当本地无云端数据表时），不阻塞登录
  maybeAutoPull();
  // v389：每台电脑首次登录自动播放操作演示（走过/跳过一次后不再触发）
  try { Tour.autoStart(role); } catch (e) {}
}

function getRequiredUploads(role) {
  // 销量/发货均已改为管理员上传并云端同步，登录时不再强制要求本机上传任何本地大表。
  return [];
}

// 解析采购登录密码：云端密码表为准，云端不可达/无记录时回退本地缓存
async function resolvePurchasePassword(name) {
  const localPwd = Store.getPurchasePassword(name);
  if (typeof Sync !== 'undefined' && Sync.enabled && Sync.client) {
    try {
      // 优先快速拉取云端密码表，3 秒未返回则先用本地缓存继续登录，避免网络抖动时长时间卡死
      const map = await Sync._withTimeout(Sync._pullType('purchase_pwd'), 3000, '读取采购密码');
      if (map && typeof map === 'object') {
        // 云端已有密码表 → 以云端为准（缺失该姓名则默认 123）
        const p = map[normalizeText(name)];
        if (p != null) {
          const cloudPwd = String(p);
          // 若本地缓存与云端不一致，更新本地缓存以便下次秒开
          if (cloudPwd !== localPwd) Store.setPurchasePassword(name, cloudPwd);
          return cloudPwd;
        }
        return '123';
      }
    } catch (e) {
      debugLog('[pwd] 云端读取失败/超时，回退本地: ' + (e && e.message));
    }
  }
  return localPwd;
}

function handleNameLogin() {
  const name = $('#user-name-input').value.trim();
  if (!name) { $('#name-login-error').textContent = '请输入姓名'; $('#name-login-error').style.display = 'block'; return; }

  const btn = $('#btn-name-login');
  const setLoading = (loading) => {
    if (!btn) return;
    btn.disabled = loading;
    btn.textContent = loading ? '正在进入...' : '进入';
  };
  $('#name-login-error').style.display = 'none';

  // v292 目标：登录 1 秒内。核心策略 = 本地名单即时校验（零网络等待）+ 云端名单后台补拉。
  // 进入工作台的动作不再 await 任何网络请求。
  const doEnter = (bgSync) => {
    setLoading(false);
    enterWorkbench(currentRole, name);
    // 进入工作台后再后台静默补拉云端名单（仅供新电脑同步最新名单，不影响本次登录速度）
    if (bgSync) { try { ensureCloudNameSources(currentRole); } catch (e) {} }
  };

  // ① 本地名单命中 → 立即进入（同步，毫秒级）
  if (checkNameInData(currentRole, name)) { doEnter(true); return; }

  // ② 本地未命中：可能是新电脑首次登录、名单只在云端 → 短超时拉一次云端名单兜底
  setLoading(true);
  const hasSync = typeof Sync !== 'undefined' && Sync._withTimeout;
  let p = ensureCloudNameSources(currentRole);
  if (hasSync) p = Sync._withTimeout(p, 1800, '名单拉取');
  Promise.resolve(p).catch(() => {}).then(() => {
    if (checkNameInData(currentRole, name)) { doEnter(false); return; }
    $('#name-login-error').textContent = '姓名"' + name + '"不在' + roleLabels[currentRole] + '名单中，请检查后重新输入';
    $('#name-login-error').style.display = 'block';
    setLoading(false);
  });
}

function resetLoginButtonState() {
  const btn = $('#btn-name-login');
  if (!btn) return;
  btn.disabled = false;
  btn.textContent = '进入';
}

async function handleAdminLogin() {
  if ($('#admin-pwd').value === CONFIG.ADMIN_PASSWORD) {
    currentRole = 'admin';
    currentUserName = '';
    AdminUI.updateDataStatus();
    AdminUI.renderPersonnel();
    AdminUI.renderHistory();
    AdminUI.renderUploadSummary();
    const conf = localStorage.getItem('skuv2_supabase');
    if (conf) { try { const c = JSON.parse(conf); $('#supabase-url').value = c.url || ''; $('#supabase-key').value = c.key || ''; } catch (e) {} }
    AdminUI.renderSyncTypeList();
    Screen.show('screen-admin');
    // v389：管理员首次登录也播一次操作演示
    try { Tour.autoStart('admin'); } catch (e) {}
    // v287：管理员进入后台后才启动轮询/共享元信息/Excel 组件预加载（不影响角色选择页首屏）
    try { Sync.startAutoRefresh(25000); } catch (e) {}
    try { loadSharedMetaOnce(); } catch (e) {}
    try { preloadXLSXWhenIdle(); } catch (e) {}
    // 管理员：始终从云端恢复人员/数据并刷新界面（避免版本升级清空本地后界面不刷新）
    if (Sync.enabled) {
      Sync.pullAllWithGlobalProgress();
    }
  } else {
    showToast('密码错误，请重新输入', 'error');
  }
}

// 登录后若本地无任何数据，则在后台自动从云端拉取（不阻塞登录）。
// 这样其他人电脑点开链接、登录后就能立刻看到云端数据，无需手动操作。
function maybeAutoPull() {
  if (typeof Sync === 'undefined' || !Sync.enabled) return;
  // 关键修复：不再把 localOnly 的 sales 计入判断（否则本机一旦上传 sales 就永远跳过云端拉取，
  // 导致 cancel/delivery/whitelist 等云端表永不被拉到，表现为“供应商库存匹配不到”“交付列空白”）。
  // 改为：只要任一“云端可同步的关键表”在本机缺失，就后台全量补齐。
  // v319：只按当前角色真正需要的表判断缺失，不再因 delivery/goods 等无关表为空触发全量拉取
  const cloudTypes = roleSyncTypes(currentRole).filter(t => {
    const def = SYNC_TYPES.find(x => x.key === t);
    return !def || (!def.localOnly && !def.hidden);
  });
  const personnelHasData = (() => {
    const p = Store.getPersonnel();
    return (p.purchase || []).length || (p.plan || []).length || (p.operation || []).length || (p.forecast || []).length ||
      (p.admins && ((p.admins.purchase || []).length || (p.admins.plan || []).length || (p.admins.operation || []).length || (p.admins.forecast || []).length));
  })();
  const criticalMissing = cloudTypes.some(t => {
    if (t === 'personnel') return !personnelHasData;
    return Store.getData(t).length === 0;
  });
  if (criticalMissing) {
    debugLog('[Sync] 检测到本机缺失云端数据，后台自动全量补齐');
    // v345：首次登录随机错峰 0~3s，避免 40 台新机同一秒同时下载 34MB 大表
    setTimeout(() => Sync.pullAllWithGlobalProgress({ silent: true }), Math.round(Math.random() * 3000));
  }
}

// 从本地已上传的 sales/supplier/whitelist 提取负责人姓名，合并进云端同步的「人员名单」
// 这样其他电脑登录时即使本地没有销量大表，也能用云端人员名单校验姓名（运营/计划登录依赖销量表的负责人列）。
function syncPersonnelFromLocalData() {
  try {
    if (typeof Sync === 'undefined' || !Sync.enabled) return;
    const salesData = Store.getData('sales');
    const supplierData = Store.getData('supplier');
    const whitelist = Store.getData('whitelist');
    if (salesData.length === 0 && supplierData.length === 0 && whitelist.length === 0) return;
    const extracted = Merger.extractPersonnel(salesData, supplierData);
    const existing = Store.getPersonnel();
    ['purchase', 'plan', 'operation'].forEach(r => {
      const set = new Set([...(extracted[r] || []), ...(existing[r] || [])]);
      existing[r] = [...set];
    });
    whitelist.forEach(w => { if (w.buyer) existing.purchase.push(w.buyer); });
    existing.purchase = [...new Set(existing.purchase)];
    // 安全兜底：若合并后某角色数组为空，但合并前本地非空，则保留本地原数组，禁止清空
    const before = Store.getPersonnel();
    ['purchase', 'plan', 'operation'].forEach(r => {
      if ((existing[r] || []).length === 0 && (before[r] || []).length > 0) existing[r] = before[r];
    });
    Store.setPersonnel(existing); // 内部会推送到云端（若已启用且勾选同步）
    if (typeof AdminUI !== 'undefined' && AdminUI.renderPersonnel) AdminUI.renderPersonnel();
  } catch (e) {
    debugLog('[syncPersonnelFromLocalData] 失败: ' + (e && e.message));
  }
}

// 把云端拉到的「人员名单」合并进本地（用于登录校验/自动刷新/手动拉取）。
// 关键修复：按 updated_at 时间戳判断“哪边更新”。手动编辑会更新本地时间戳并推送到云端；
// 云端更新（包括从其他设备或数据库直接修改）时间戳更新时，才会覆盖本地。这样既能保证
// 数据上传不会自动改人员名单，又能让数据库侧的新修改在刷新后同步下来。
function applyPersonnelFromRemote(payload) {
  if (!payload || typeof payload !== 'object') return;
  const arr = x => Array.isArray(x) ? x : [];
  // 云端完全没有任何名单数据时，保留本地（避免首次使用/云端空副本清空本地名单）
  const cloudHasAny =
    arr(payload.purchase).length + arr(payload.plan).length + arr(payload.operation).length + arr(payload.forecast).length + arr(payload.forecastReadOnly).length > 0 ||
    arr(payload.categoryManagers).length > 0 || arr(payload.operationLeaders).length > 0 ||
    (payload.admins && (arr(payload.admins.purchase).length + arr(payload.admins.plan).length + arr(payload.admins.operation).length + arr(payload.admins.forecast).length) > 0);
  if (!cloudHasAny) return;
  // 云端权威：人员名单由管理员在云端维护，拉取时直接用云端覆盖本地。
  // 本地编辑会立即 push 到云端（见 Store.setPersonnel），因此本地修改不会丢失；
  // 而“云端改了就要同步下来 / 刷新后变回旧名单”的问题也能彻底解决。
  const out = {
    purchase: arr(payload.purchase),
    plan: arr(payload.plan),
    operation: arr(payload.operation),
    forecast: arr(payload.forecast),
    forecastReadOnly: arr(payload.forecastReadOnly),
    categoryManagers: arr(payload.categoryManagers),
    operationLeaders: arr(payload.operationLeaders),
    admins: {
      purchase: arr((payload.admins || {}).purchase),
      plan: arr((payload.admins || {}).plan),
      operation: arr((payload.admins || {}).operation),
      forecast: arr((payload.admins || {}).forecast),
    },
  };
  Store._set('personnel', out);
}

// 登录校验前，确保已从云端拉取「人员名单 / 白名单 / 供应商」等用于校验姓名的小表。
// 这些表体量小、云端同步快；拉取后登录校验不再依赖本机是否上传过销量大表。
async function ensureCloudNameSources(role) {
  if (typeof Sync === 'undefined' || !Sync.enabled || !Sync.client) return;
  const types = ['personnel', 'whitelist'];
  if (role === 'purchase') types.push('supplier');
  try {
    // 并发拉取人员名单/白名单/供应商等小表，整体限时 5 秒；任一失败/超时都不阻塞登录
    const jobs = types.filter(t => Sync.shouldSync(t)).map(t =>
      Sync._withTimeout(Sync._pullType(t), 5000, '拉取 ' + t).then(payload => ({ t, payload })).catch(err => {
        debugLog('[ensureCloudNameSources] ' + t + ' 拉取失败/超时: ' + (err && err.message));
        return { t, payload: null, err };
      })
    );
    const results = await Promise.all(jobs);
    let personnelChanged = false;
    for (const { t, payload } of results) {
      if (payload == null) continue;
      if (t === 'personnel') {
        // 并集合并，避免云端空数组覆盖清空本地名单
        applyPersonnelFromRemote(payload);
        personnelChanged = true;
      } else {
        Store._set('data_' + t, payload);
      }
    }
    // v321：名单同步后立即按最新只读身份重绘（计划员旧缓存没有 forecastReadOnly 时，登录即显示全量）
    if (personnelChanged) { try { refreshCurrentScreen(); } catch (e) {} }
  } catch (e) {
    debugLog('[ensureCloudNameSources] 拉取失败: ' + (e && e.message));
  }
}

// 根据当前角色刷新对应工作台视图
function refreshCurrentScreen() {
  if (currentRole === 'purchase' && PurchaseUI.userName) PurchaseUI.refresh();
  else if (currentRole === 'plan' && typeof PlanUI !== 'undefined') PlanUI.refresh();
  else if (currentRole === 'operation' && typeof OperationUI !== 'undefined') OperationUI.refresh();
  else if (currentRole === 'forecast' && typeof ForecastUI !== 'undefined') ForecastUI.refresh();
}

// 刷新页面后恢复之前的屏幕与登录状态（不强制跳回主页）
function restoreSession() {
  try {
    const lastScreen = sessionStorage.getItem('skuv2_last_screen');
    const lastRole = sessionStorage.getItem('skuv2_last_role');
    const lastUser = sessionStorage.getItem('skuv2_last_user');

    if (lastScreen === 'screen-admin' && sessionStorage.getItem('skuv2_admin_auth') === '1') {
      currentRole = 'admin';
      currentUserName = '';
      AdminUI.updateDataStatus();
      AdminUI.renderPersonnel();
      AdminUI.renderHistory();
      AdminUI.renderUploadSummary();
      const conf = localStorage.getItem('skuv2_supabase');
      if (conf) { try { const c = JSON.parse(conf); $('#supabase-url').value = c.url || ''; $('#supabase-key').value = c.key || ''; } catch (e) {} }
      AdminUI.renderSyncTypeList();
      Screen.show('screen-admin');
      try { Sync.startAutoRefresh(25000); } catch (e) {}
      try { loadSharedMetaOnce(); } catch (e) {}
      try { preloadXLSXWhenIdle(); } catch (e) {}
      if (Sync.enabled) Sync.pullAllWithGlobalProgress();
      return;
    }

    if (lastScreen === 'screen-admin-login') {
      Screen.show('screen-admin-login');
      return;
    }

    if (lastScreen === 'screen-name-login' && lastRole) {
      currentRole = lastRole;
      currentUserName = '';
      handleRoleLogin(lastRole);
      return;
    }

    if (['screen-purchase', 'screen-plan', 'screen-operation', 'screen-forecast'].includes(lastScreen) && lastRole && lastUser) {
      currentRole = lastRole;
      currentUserName = lastUser;
      enterWorkbench(lastRole, lastUser);
      return;
    }
  } catch (e) { console.error('[restoreSession]', e); }
  Screen.show('screen-role');
}

// ===== Tab 切换 =====
function setupTabs() {
  $$('#screen-admin .tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const t = tab.dataset.tab;
      $$('#screen-admin .tab').forEach(x => x.classList.remove('active'));
      $$('#screen-admin .tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active'); $('#tab-' + t).classList.add('active');
    });
  });
  $$('#screen-purchase .tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const pt = tab.dataset.ptab;
      const ct = tab.dataset.cattab;
      $$('#screen-purchase .tab').forEach(x => x.classList.remove('active'));
      $$('#screen-purchase .tab-content').forEach(c => c.classList.remove('active'));
      $$('#purchase-cat-tab-contents .cat-tab-content').forEach(c => c.classList.remove('active'));
      const catContainer = $('#purchase-cat-tab-contents');
      if (catContainer) catContainer.classList.remove('active');
      tab.classList.add('active');
      if (pt) $('#ptab-' + pt).classList.add('active');
      if (ct) {
        $('#pcat-tab-' + ct).classList.add('active');
        if (catContainer) catContainer.classList.add('active');
      }
    });
  });
}

// ===== 登录页动画 =====
function startRoleAnimation() {
  // 新主页无 splash 遮罩，直接进入即渲染全部排行榜
  renderLeaderboard('all');
}

// 首页 Hero 滚动到角色选择区
function scrollToRoles() {
  const el = $('#home-roles-section');
  if (el) el.scrollIntoView({ behavior: 'smooth' });
}

// ===== 初始化 =====
// ===== v287 首屏性能：把"角色选择页用不到"的云端请求/大组件下载推迟到浏览器空闲或进入工作台后 =====
// 角色选择页只需渲染本地 static HTML + 读取本地缓存的更新时间，不应发任何 Supabase 请求或下载 881KB 的 Excel 组件。
let _startupCloudLoaded = false;
function loadSharedMetaOnce() {
  if (_startupCloudLoaded) return;
  _startupCloudLoaded = true;
  try { loadUsageGuideFromCloud(); } catch (e) {}
  try { loadAnnouncementFromCloud(); } catch (e) {}
  try { loadOperationAnnouncementFromCloud(); } catch (e) {}
}
// 用函数声明（可提升），避免任何早期调用落在 const 初始化之前导致脚本中断
function _idle(fn) {
  if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 6000 });
  else setTimeout(fn, 2500);
}

let _bootstrapped = false;
function bootstrap() {
  if (_bootstrapped) return;
  _bootstrapped = true;
  // 页面加载时初始化 Sync（若内置/本地有配置则自动连云端），避免重复调用；登录后若本地无数据再后台自动拉取。
  Sync.init();
  // v321：尽早异步回填 IndexedDB 大表缓存到内存（登录时主表/6平台表可秒开）
  try { Store.preloadBigCache(); } catch (e) {}
  // 一次性清理：移除旧的「9月发货明细底表(delivery)」本地缓存，避免清完云端后被本地旧数据重新推回。
  // 仅执行一次（用 localStorage 标记），后续不受任何影响。
  try {
    if (!localStorage.getItem('skuv2_purge_delivery_v216')) {
      ['data_delivery', 'data_delivery_first', 'data_delivery_diff'].forEach(k => localStorage.removeItem('skuv2_' + k));
      try {
        const ut = JSON.parse(localStorage.getItem('skuv2_update_times') || '{}');
        delete ut['delivery']; delete ut['delivery_first']; delete ut['delivery_diff'];
        localStorage.setItem('skuv2_update_times', JSON.stringify(ut));
      } catch (e2) {}
      localStorage.setItem('skuv2_purge_delivery_v216', '1');
    }
  } catch (e) {}
  // 2026-08-17：人员名单改为手动维护，启动时不再从销量/供应商/白名单中自动提取人员
  // v287：角色选择页不启动 25 秒轮询、不发云端请求；这些只在进入工作台后按需启用（见 enterWorkbench）
  // 启动后拉取云端最新使用说明 / 公告：推迟到浏览器空闲，避免在角色页抢首屏带宽
  _idle(loadSharedMetaOnce);
  // v289：角色卡片点击改由 index.html 内联 window.__roleClick 处理（含 app.js 加载慢时的排队兜底），此处不再重复绑定，避免双触发。
  $('#btn-admin-login').addEventListener('click', handleAdminLogin);
  $('#admin-pwd').addEventListener('keydown', e => { if (e.key === 'Enter') handleAdminLogin(); });
  $('#btn-name-login').addEventListener('click', handleNameLogin);
  $('#user-name-input').addEventListener('keydown', e => { if (e.key === 'Enter') handleNameLogin(); });
  const pwdInput = $('#user-pwd-input');
  if (pwdInput) pwdInput.addEventListener('keydown', e => { if (e.key === 'Enter') handleNameLogin(); });
  $('#modal-overlay').addEventListener('click', e => { if (e.target.id === 'modal-overlay') Modal.close(); });
  // 表头筛选按钮：统一事件委托（避免 inline onclick 与委托双重触发导致数字面板先开后关）
  document.addEventListener('click', e => {
    const btn = e.target.closest('.col-filter-btn');
    if (!btn) return;
    const uiName = btn.getAttribute('data-filter-ui');
    const col = btn.getAttribute('data-filter-col');
    if (uiName && col) {
      // 阻止同一阶段其它 document 监听（尤其是下面的全局关闭面板）把刚打开的面板立即关掉
      e.stopImmediatePropagation();
      e.preventDefault();
      try {
        openHeaderFilter(btn, uiName, col, e);
      } catch (err) {
        console.error('[headerFilter] delegated click error', err);
      }
      return;
    }
    // 需补订单动态表头筛选
    if (btn.getAttribute('data-action') === 'replenish-filter') {
      e.stopImmediatePropagation();
      e.preventDefault();
      try {
        PurchaseUI.openReplenishFilter(btn, null, null, e);
      } catch (err) {
        console.error('[replenishFilter] delegated click error', err);
      }
    }
  });
  // 点击 Excel 筛选面板外部（且不是点 ▼ 按钮）时关闭所有面板
  document.addEventListener('click', e => {
    if (e.target.closest('.col-filter-btn') || e.target.closest('.excel-filter-panel')) return;
    $$('.excel-filter-panel').forEach(p => p.style.display = 'none');
  });
  // v381：发货明细卡片标题跟随「上传文件的月份」（传了 1 月明细 → 1月整体交付明细），认不出再回退系统当月
  fcUpdateDeliveryCardTitle();

  setupTabs();
  AdminUI.renderPersonnel();
  AdminUI.renderHistory();
  AdminUI.renderUploadSummary();
  // 每30秒更新一次排行榜（如果停留在角色选择页）
  setInterval(() => {
    const roleScreen = $('#screen-role');
    if (roleScreen && roleScreen.classList.contains('active')) renderLeaderboard('all');
  }, 30000);
  // 刷新后恢复之前的屏幕，不再强制跳回主页
  restoreSession();
}
window.bootstrap = bootstrap;
// v291：app.js 改为 CDN 动态加载，DOMContentLoaded 可能已过；兼容两种时机
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
