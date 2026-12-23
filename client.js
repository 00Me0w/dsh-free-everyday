window.__ModuleLoader__.load({
  id: 'dsh-free-everyday',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;

    const NS = 'dsh-free-everyday';
    const API = `/api/${NS}`;
    const PROVIDER_ID = 'free-everyday';
    const POLL_MS = 15000;

    const zh = {
      'nav.entry': '每日免费模型',
      'panel.title': '每日免费模型',
      'panel.subtitle': '一个 provider，多家免费渠道',
      'tab.usage': '额度',
      'tab.models': '模型',
      'tab.connect': '接入',
      'usage.calls': '本地调用',
      'usage.callsHint': '本机今日调用次数，跨日自动归零',
      'usage.events': '限流与错误事件',
      'usage.eventsHint': '按渠道与模型归因的最近失败',
      'usage.noEvents': '暂无事件',
      'usage.remaining': '剩余',
      'usage.local': '本机 {n} 次',
      'usage.permanent': '永久免费',
      'usage.unlimited': '不限量',
      'usage.dragHint': '拖动 ≡ 调整渠道顺序',
      'models.title': '接入为 DSH 模型',
      'models.hint': '勾选的模型会出现在模型选择器；仅收录免费模型',
      'models.catalogError': '目录未拉取（{err}）',
      'models.empty': '该渠道没有模型',
      'connect.title': '接入',
      'connect.hint': '密钥由 DSH 凭据服务保存',
      'connect.key': 'API Key',
      'connect.save': '保存',
      'connect.clear': '清除',
      'connect.saved': '已保存',
      'connect.cleared': '已清除',
      'connect.configured': '已配置',
      'connect.notConfigured': '未配置',
      'connect.reading': '读取中…',
      'connect.accountId': 'Cloudflare Account ID',
      'connect.accountHint': 'dash.cloudflare.com 右侧栏可见',
      'connect.endpointMissing': '缺少 Account ID，端点未接通',
      'common.loading': '加载中…',
      'common.on': '启用',
      'common.off': '停用',
      'common.refresh': '刷新目录',
      'common.refreshing': '刷新中…',
      'tag.free': '免费',
      'tag.recommended': '推荐',
      'models.selectAll': '全选',
      'models.selectNone': '取消全选',
      'connect.verify': '验令牌',
      'connect.verifying': '验证中…',
      'connect.verifyValid': '✓ 有效',
      'connect.verifyInvalid': '✗ 无效',
      'connect.verifyError': '验证失败',
      'usage.tokens': '{n} token',
      'usage.link': '链接',
      'usage.linkHint': '打开官方站点',
      'pill.refreshOk': '刷新成功',
      'pill.refreshPartial': '刷新失败（{n} 个渠道）',
      'pill.refreshFail': '刷新失败',
      'models.excluded': '已自动剔除 {n} 个上游不可用模型',
      'models.restore': '恢复',
      'models.restoreAll': '全部恢复',
      'models.search': '搜索模型（名称或 id）',
      'models.clear': '清除',
      'models.noMatch': '没有匹配的模型',
      'models.updated': '目录更新于',
      'models.justNow': '刚刚',
      'models.minAgo': '{n} 分钟前',
      'models.hrAgo': '{n} 小时前',
      'models.selectNew': '勾选新增 {n}',
      'models.newHint': '上游新发现、尚未勾选的免费模型',
      'tag.new': '新',
      'usage.totalCalls': '今日调用',
      'usage.totalTokens': '今日 token',
      'usage.rateHint': '今日成功 {ok} 次 / 失败 {fail} 次',
      'usage.copyDiag': '一键复制诊断',
      'usage.copyOne': '复制这条',
      'usage.copied': '已复制',
    };
    const en = {
      'nav.entry': 'Everyday-free models',
      'panel.title': 'Everyday-free models',
      'panel.subtitle': 'One provider, several free channels',
      'tab.usage': 'Usage',
      'tab.models': 'Models',
      'tab.connect': 'Connect',
      'usage.calls': 'Local calls',
      'usage.callsHint': 'Calls made today from this machine, resets across days',
      'usage.events': 'Rate limits and errors',
      'usage.eventsHint': 'Recent failures attributed by channel and model',
      'usage.noEvents': 'No events',
      'usage.remaining': 'remaining',
      'usage.local': 'local {n}',
      'usage.permanent': 'permanently free',
      'usage.unlimited': 'unmetered',
      'usage.dragHint': 'Drag ≡ to reorder channels',
      'models.title': 'Connect as DSH models',
      'models.hint': 'Checked models appear in the picker; free models only',
      'models.catalogError': 'Catalog not fetched ({err})',
      'models.empty': 'This channel has no models',
      'connect.title': 'Connect',
      'connect.hint': 'Keys are stored by the DSH credential service',
      'connect.key': 'API key',
      'connect.save': 'Save',
      'connect.clear': 'Clear',
      'connect.saved': 'Saved',
      'connect.cleared': 'Cleared',
      'connect.configured': 'Configured',
      'connect.notConfigured': 'Not configured',
      'connect.reading': 'Reading…',
      'connect.accountId': 'Cloudflare Account ID',
      'connect.accountHint': 'Visible on the dash.cloudflare.com right sidebar',
      'connect.endpointMissing': 'Account ID missing, endpoint not wired',
      'common.loading': 'Loading…',
      'common.on': 'Enabled',
      'common.off': 'Disabled',
      'common.refresh': 'Refresh catalog',
      'common.refreshing': 'Refreshing…',
      'tag.free': 'free',
      'tag.recommended': 'recommended',
      'models.selectAll': 'Select all',
      'models.selectNone': 'Select none',
      'connect.verify': 'Verify',
      'connect.verifying': 'Verifying…',
      'connect.verifyValid': '✓ valid',
      'connect.verifyInvalid': '✗ invalid',
      'connect.verifyError': 'Verify failed',
      'usage.tokens': '{n} tokens',
      'usage.link': 'link',
      'usage.linkHint': 'Open official site',
      'pill.refreshOk': 'Refreshed',
      'pill.refreshPartial': 'Refresh failed ({n} channels)',
      'pill.refreshFail': 'Refresh failed',
      'models.excluded': '{n} model(s) auto-removed (no upstream provider)',
      'models.restore': 'Restore',
      'models.restoreAll': 'Restore all',
      'models.search': 'Search models (name or id)',
      'models.clear': 'Clear',
      'models.noMatch': 'No matching models',
      'models.updated': 'Catalog updated',
      'models.justNow': 'just now',
      'models.minAgo': '{n} min ago',
      'models.hrAgo': '{n} h ago',
      'models.selectNew': 'Select new ({n})',
      'models.newHint': 'Newly discovered free models not selected yet',
      'tag.new': 'new',
      'usage.totalCalls': 'calls today',
      'usage.totalTokens': 'tokens today',
      'usage.rateHint': '{ok} ok / {fail} failed today',
      'usage.copyDiag': 'Copy diagnostics',
      'usage.copyOne': 'Copy this',
      'usage.copied': 'Copied',
    };

    /**
     * 主题语义色：全部取 DSH 自己的 CSS 变量（--dsw-alias-*），深色/浅色自动跟随。
     * 注意：--dsw-alias-text / --dsw-alias-accent 并不存在，早先的写法其实一直在用 fallback，
     * 所以浅色主题下会显得突兀。这里统一换成真实存在的 token。
     */
    const C = {
      label: 'var(--dsw-alias-label-primary, inherit)',
      sub: 'var(--dsw-alias-label-secondary, rgba(127,127,127,0.9))',
      tertiary: 'var(--dsw-alias-label-tertiary, rgba(127,127,127,0.7))',
      link: 'var(--dsw-alias-link, #4c8dff)',
      ok: 'var(--dsw-alias-state-success-primary, #3fa06a)',
      err: 'var(--dsw-alias-state-error-primary, #d05a5a)',
      warn: 'var(--dsw-alias-state-warn-primary, #d99a3a)',
      card: 'var(--dsw-alias-card-fill, rgba(127,127,127,0.08))',
      stroke: 'var(--dsw-alias-border-l1, rgba(127,127,127,0.18))',
      strokeSoft: 'var(--dsw-alias-border-l2, rgba(127,127,127,0.12))',
      fill: 'var(--dsw-alias-bg-mask-1, rgba(127,127,127,0.12))',
      hover: 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.10))',
      radius: 'var(--dsw-radius-md, 10px)',
      radiusSm: 'var(--dsw-radius-sm, 6px)',
    };

    const s = {
      wrap: { padding: '14px 6px', fontSize: 13, color: C.label },
      head: { fontSize: 15, fontWeight: 600, marginBottom: 2 },
      sub: { fontSize: 11, color: C.tertiary, marginBottom: 10 },
      tabs: { display: 'flex', gap: 2, borderBottom: `1px solid ${C.strokeSoft}`, marginBottom: 14, alignItems: 'flex-end' },
      tab: (active) => ({
        padding: '6px 12px', fontSize: 13, cursor: 'pointer', background: 'transparent', border: 'none',
        color: active ? C.label : C.tertiary, fontWeight: active ? 600 : 400,
        borderBottom: active ? `2px solid ${C.link}` : '2px solid transparent',
        marginBottom: -1,
      }),
      card: { background: C.card, border: `1px solid ${C.strokeSoft}`, borderRadius: C.radius, padding: '10px 12px', marginBottom: 12 },
      cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, cursor: 'pointer', userSelect: 'none' },
      cardLeft: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 },
      caret: (open) => ({ fontSize: 11, color: C.tertiary, display: 'inline-block', transform: open ? 'none' : 'rotate(-90deg)', transition: 'transform .12s' }),
      cardTitle: { fontSize: 13, fontWeight: 600 },
      cardHint: { fontSize: 11, color: C.tertiary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
      cardBody: { marginTop: 8 },
      row: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '7px 4px', borderTop: `1px solid ${C.strokeSoft}` },
      name: { fontWeight: 500, whiteSpace: 'nowrap' },
      tag: { fontSize: 10, padding: '1px 6px', borderRadius: 999, background: C.fill, color: C.sub },
      greenTag: { fontSize: 10, padding: '1px 6px', borderRadius: 999, background: `color-mix(in srgb, ${C.ok} 18%, transparent)`, color: C.ok },
      num: { fontSize: 12, color: C.sub, whiteSpace: 'nowrap' },
      muted: { fontSize: 11, color: C.tertiary },
      btn: { padding: '4px 10px', fontSize: 12, borderRadius: C.radiusSm, border: `1px solid ${C.stroke}`, background: 'transparent', color: C.label, cursor: 'pointer' },
      btnOn: { padding: '3px 10px', fontSize: 11, borderRadius: 999, border: `1px solid ${C.ok}`, background: `color-mix(in srgb, ${C.ok} 14%, transparent)`, color: C.label, cursor: 'pointer' },
      btnOff: { padding: '3px 10px', fontSize: 11, borderRadius: 999, border: `1px solid ${C.stroke}`, background: 'transparent', color: C.tertiary, cursor: 'pointer' },
      input: { flex: 1, minWidth: 120, padding: '4px 8px', fontSize: 12, borderRadius: C.radiusSm, border: `1px solid ${C.stroke}`, background: C.fill, color: C.label },
      event: { fontSize: 11, color: C.sub, padding: '3px 0', display: 'flex', gap: 8, alignItems: 'baseline' },
      checkboxRow: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '3px 0' },
      dragHandle: { cursor: 'grab', color: C.tertiary, fontSize: 15, padding: '0 4px', userSelect: 'none', lineHeight: 1 },
      dragHint: { fontSize: 10, color: C.tertiary, marginBottom: 4 },
      // 胶囊 + 刷新气泡：气泡绝对定位浮在胶囊上方，不挤压输入框布局。
      pillWrap: { position: 'relative', display: 'inline-flex', alignItems: 'center' },
      pill: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px 8px', fontSize: 12, borderRadius: 999, background: C.fill, color: C.label, whiteSpace: 'nowrap', cursor: 'pointer', transition: 'opacity 120ms' },
      toast: (kind) => ({
        position: 'absolute', bottom: 'calc(100% + 8px)', left: '50%', transform: 'translateX(-50%)',
        padding: '5px 10px', fontSize: 11, lineHeight: 1.3, borderRadius: 8, whiteSpace: 'nowrap',
        background: kind === 'ok' ? 'var(--dsw-alias-state-success-primary, #3fa06a)' : 'var(--dsw-alias-state-error-primary, #d05a5a)',
        color: '#fff',
        boxShadow: '0 4px 14px rgba(0,0,0,0.28)', pointerEvents: 'none', zIndex: 40,
      }),
      // 额度页「链接 / 本机 / 配额」：三列固定宽度栅格，整张表纵向对齐。
      // 之前用 space-between + 可变宽度的“本机 N 次 · X token”，导致 链接 二字逐行漂移。
      rightGrid: { display: 'grid', gridTemplateColumns: '58px 118px 84px', columnGap: 8, alignItems: 'center', flexShrink: 0 },
      linkCell: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4,
        width: 58, height: 22, flexShrink: 0, textDecoration: 'none', cursor: 'pointer',
        color: C.link, fontSize: 11, lineHeight: 1,
      },
      linkGlyph: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: 18, height: 18, borderRadius: 5, fontSize: 13, lineHeight: 1, fontWeight: 600,
        background: `color-mix(in srgb, ${C.link} 14%, transparent)`,
      },
      localCell: { fontSize: 12, color: C.sub, whiteSpace: 'nowrap', textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis' },
      quotaCell: { fontSize: 12, color: C.sub, whiteSpace: 'nowrap', textAlign: 'right' },
      // 已剔除模型（上游无可用 provider）区块。
      excludedBox: { marginBottom: 8, padding: '6px 8px', borderRadius: 8, background: `color-mix(in srgb, ${C.warn} 10%, transparent)`, border: `1px solid color-mix(in srgb, ${C.warn} 30%, transparent)` },
      excludedHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11, color: C.warn, marginBottom: 4 },
      excludedRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11, padding: '2px 0', minWidth: 0, color: C.sub },
      // 「新增模型」提示：上游新上架的免费模型（默认不进选择器，需手动勾选）。
      newTag: { fontSize: 10, padding: '1px 6px', borderRadius: 999, background: `color-mix(in srgb, ${C.link} 18%, transparent)`, color: C.link },
      btnNew: { padding: '3px 9px', fontSize: 11, borderRadius: 999, border: `1px solid ${C.link}`, background: `color-mix(in srgb, ${C.link} 14%, transparent)`, color: C.label, cursor: 'pointer' },
      // 成功率条：成功绿 / 失败红，按比例分两段。
      rateBar: { display: 'flex', height: 4, width: 46, borderRadius: 999, overflow: 'hidden', background: C.fill, flexShrink: 0 },
      rateText: { fontSize: 11, color: C.sub, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
      // 额度页顶部「今日合计」两宫格。
      summary: {
        display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginBottom: 12,
        padding: '10px 12px', borderRadius: C.radius, background: C.card, border: `1px solid ${C.strokeSoft}`,
      },
      summaryCell: { display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center', minWidth: 0 },
      summaryLabel: { fontSize: 10, color: C.tertiary, whiteSpace: 'nowrap' },
      summaryValue: { fontSize: 17, fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
    };

    async function fetchJson(url, opts) {
      const res = await fetch(url, opts);
      return res.json();
    }
    function useSnapshot() {
      const [snap, setSnap] = useState(null);
      const load = useCallback(async () => {
        try { setSnap(await fetchJson(`${API}/snapshot`, { cache: 'no-store' })); }
        catch { setSnap({ ok: false, error: 'fetch failed' }); }
      }, []);
      useEffect(() => { load(); const t = setInterval(load, POLL_MS); return () => clearInterval(t); }, [load]);
      return [snap, load];
    }
    async function post(path, body) {
      return fetchJson(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    }

    function providerOf(c) { const p = c && c.provider; return typeof p === 'string' && p !== '' ? p : undefined; }
    function selectedOf(proj) { const src = proj || {}; return providerOf(src.next) ?? providerOf(src.lastUsed); }
    function modelOf(proj) { const src = proj || {}; return (src.next && src.next.model) || (src.lastUsed && src.lastUsed.model) || undefined; }

    function Section({ title, hint, right, defaultOpen = true, children, dragProps }) {
      const [open, setOpen] = useState(defaultOpen);
      return h('div', { style: s.card },
        h('div', { style: s.cardHead, onClick: () => setOpen((v) => !v) },
          h('div', { style: s.cardLeft },
            dragProps ? h('span', { style: s.dragHandle, title: '拖动排序', ...dragProps }, '≡') : null,
            h('span', { style: s.caret(open) }, '▾'),
            h('span', { style: s.cardTitle }, title),
            hint ? h('span', { style: s.cardHint }, hint) : null),
          right ? h('div', { onClick: (e) => e.stopPropagation() }, right) : null),
        open ? h('div', { style: s.cardBody }, children) : null);
    }

    /** HTML5 拖拽排序：返回给每行的 handle 与 drop 属性。 */
    function useDragReorder(onCommit) {
      const dragFrom = useRef(null);
      return {
        handle(index) {
          return {
            draggable: true,
            onDragStart: (e) => { dragFrom.current = index; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', ''); } catch {} },
            onDragEnd: () => { dragFrom.current = null; },
          };
        },
        drop(index) {
          return {
            onDragOver: (e) => { if (dragFrom.current !== null) e.preventDefault(); },
            onDrop: (e) => {
              e.preventDefault();
              const from = dragFrom.current;
              dragFrom.current = null;
              if (from === null || from === index) return;
              onCommit(from, index);
            },
          };
        },
      };
    }

    function Pill(props) {
      const [snap, reload] = useSnapshot();
      const selection = props.useProjection ? props.useProjection('modelSelection') : undefined;
      const modelId = modelOf(selection);
      const isOurs = selectedOf(selection) === PROVIDER_ID;
      // toast：{ kind:'ok'|'err', text }，2 秒后自动消失。
      const [toast, setToast] = useState(null);
      const [busy, setBusy] = useState(false);
      const toastTimer = useRef(null);
      const flash = useCallback((kind, text) => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
        setToast({ kind, text });
        toastTimer.current = setTimeout(() => setToast(null), 2200);
      }, []);
      useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
      const refresh = useCallback(async (withToast) => {
        if (busy) return;
        setBusy(true);
        try {
          const r = await post('/quota', {});
          await reload();
          if (withToast) {
            if (r && r.ok) flash('ok', tt('pill.refreshOk'));
            else if (r && Array.isArray(r.failed) && r.failed.length) flash('err', tt('pill.refreshPartial').replace('{n}', String(r.failed.length)));
            else flash('err', tt('pill.refreshFail'));
          }
        } catch {
          if (withToast) flash('err', tt('pill.refreshFail'));
        } finally { setBusy(false); }
      }, [busy, reload, flash]);
      // 切换到本插件的模型时（含切换期间 modelId 变化）静默刷新一次官方额度。
      useEffect(() => {
        if (isOurs && modelId) refresh(false);
      }, [modelId, isOurs]);
      if (!isOurs) return null;
      const channels = (snap && snap.channels) || [];
      const channel = channels.find((c) => (c.models || []).some((m) => m.id === modelId || `${c.id}::${m.id}` === modelId)) || null;
      if (!channel) return null;
      const q = channel.quota;
      let text;
      let exhausted = false;
      if (q && q.kind === 'magicube' && typeof q.available === 'number') {
        exhausted = q.available <= 0;
        text = `${channel.displayName} · ${q.available} 魔粒 · 本地 ${channel.localToday} 次`;
      } else if (q && q.kind === 'requests' && typeof q.remaining === 'number') {
        exhausted = q.remaining <= 0;
        text = `${channel.displayName} · 剩余 ${q.remaining} 次 · 本地 ${channel.localToday} 次`;
      } else {
        text = `${channel.displayName} · 本地 ${channel.localToday} 次`;
      }
      return h('span', { style: s.pillWrap },
        toast ? h('span', { style: s.toast(toast.kind) }, toast.text) : null,
        h('span', {
          style: { ...s.pill, color: exhausted ? '#e37a7a' : 'inherit', opacity: busy ? 0.6 : 1 },
          title: `${channel.displayName}（点击刷新额度）`,
          onClick: () => refresh(true),
        }, text));
    }

    function fmtTokens(n) {
      if (!n || n <= 0) return '0';
      if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
      if (n >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
      return String(n);
    }

    function quotaText(channel, tt) {
      const q = channel.quota;
      if (q && q.kind === 'requests' && typeof q.remaining === 'number') return `${tt('usage.remaining')} ${q.remaining} 次`;
      if (q && q.kind === 'magicube' && typeof q.available === 'number') return `${q.available} 魔粒`;
      if (channel.quotaKind === 'none') return tt('usage.permanent');
      if (channel.configured === null) return tt('connect.reading');
      if (!channel.configured) return tt('connect.notConfigured');
      if (q && q.error) return q.error;
      return tt('usage.unlimited');
    }

    /**
     * 渠道成功率：今日 成功/失败 计数 + 细条形比例条。
     * 没有任何调用时不渲染，避免一排空占位。
     */
    function rateOf(c, tt) {
      const ok = c.okToday || 0;
      const fail = c.failToday || 0;
      const total = ok + fail;
      if (total === 0) return null;
      const pct = Math.round((ok / total) * 100);
      const tone = pct >= 90 ? C.ok : pct >= 60 ? C.warn : C.err;
      return h('span', {
        style: { display: 'inline-flex', alignItems: 'center', gap: 5, marginLeft: 6 },
        title: tt('usage.rateHint').replace('{ok}', String(ok)).replace('{fail}', String(fail)),
      },
        h('span', { style: s.rateBar },
          h('span', { style: { width: `${pct}%`, background: C.ok } }),
          h('span', { style: { flex: 1, background: C.err } })),
        h('span', { style: { ...s.rateText, color: tone } }, `${pct}%`));
    }

    function UsageTab({ snap, reload, tt }) {
      const channels = snap.channels || [];
      const commit = useCallback(async (from, to) => {
        const ids = channels.map((c) => c.id);
        const next = [...ids];
        const [m] = next.splice(from, 1);
        next.splice(to, 0, m);
        await post('/order', { order: next });
        reload();
      }, [channels, reload]);
      const drag = useDragReorder(commit);
      // 复制反馈：点「一键复制诊断」后短暂显示「已复制」。
      const [copied, setCopied] = useState(false);
      const doCopyDiag = () => {
        copyDiagnostics(snap, tt);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      };

      // 今日合计：所有渠道累加，给一个不用逐行加的心智锚点。
      const totalCalls = channels.reduce((n, c) => n + (c.localToday || 0), 0);
      const totalTokens = channels.reduce((n, c) => n + (c.localTokens || 0), 0);

      return h('div', null,
        h('div', { style: s.summary },
          h('div', { style: s.summaryCell },
            h('div', { style: s.summaryLabel }, tt('usage.totalCalls')),
            h('div', { style: s.summaryValue }, String(totalCalls))),
          h('div', { style: s.summaryCell },
            h('div', { style: s.summaryLabel }, tt('usage.totalTokens')),
            h('div', { style: s.summaryValue }, fmtTokens(totalTokens)))),
        h(Section, { title: tt('usage.calls'), hint: tt('usage.callsHint') },
          h('div', { style: s.dragHint }, tt('usage.dragHint')),
          channels.map((c, i) => h('div', { key: c.id, style: s.row, ...drag.drop(i) },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, flex: 1 } },
              h('span', { style: s.dragHandle, ...drag.handle(i) }, '≡'),
              h('span', { style: s.name }, c.displayName),
              h('span', { style: { ...s.tag, marginLeft: 4 } }, c.label),
              rateOf(c, tt),
              c.enabled === false ? h('span', { style: { ...s.muted, marginLeft: 4 } }, tt('common.off')) : null),
            // 「链接 / 本机 / 配额」：固定宽度三列栅格，保证每行的 链接、本机次数、额度 逐行纵向对齐。
            // 整条链接（文字 + ↗ 图标）都可点击，新标签页打开获取 Key / 领魔粒页面。
            h('div', { style: s.rightGrid },
              c.linkUrl
                ? h('a', {
                    href: c.linkUrl,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    title: c.linkHint || tt('usage.linkHint'),
                    style: s.linkCell,
                    onClick: (e) => { e.stopPropagation(); e.preventDefault(); window.open(c.linkUrl, '_blank', 'noopener,noreferrer'); },
                  },
                  h('span', null, tt('usage.link')),
                  h('span', { style: s.linkGlyph }, '↗'))
                : h('span', { style: s.linkCell }, ''),
              h('span', {
                style: s.localCell,
                title: `${tt('usage.local').replace('{n}', String(c.localToday))} · ${tt('usage.tokens').replace('{n}', fmtTokens(c.localTokens))}`,
              }, `${tt('usage.local').replace('{n}', String(c.localToday))} · ${tt('usage.tokens').replace('{n}', fmtTokens(c.localTokens))}`),
              h('span', { style: s.quotaCell }, quotaText(c, tt)))))),

        h(Section, { title: tt('usage.events'), hint: tt('usage.eventsHint'), defaultOpen: false },
          (snap.events || []).length === 0
            ? h('div', { style: s.muted }, tt('usage.noEvents'))
            : h('div', null,
                h('div', { style: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginBottom: 6 } },
                  copied ? h('span', { style: { fontSize: 11, color: C.ok } }, tt('usage.copied')) : null,
                  h('button', {
                    style: { ...s.btn, padding: '2px 9px', fontSize: 11 },
                    onClick: doCopyDiag,
                  }, tt('usage.copyDiag'))),
                (snap.events || []).slice(0, 15).map((e, i) => h('div', { key: i, style: s.event },
                  h('span', { style: { color: C.tertiary } }, (e.at || '').slice(11, 19)),
                  h('span', null, e.channel || ''),
                  h('span', { style: { color: C.sub } }, e.model || ''),
                  h('span', { style: { fontWeight: 500, color: C.err } }, e.code || ''),
                  h('button', {
                    style: { ...s.btn, padding: '0 6px', fontSize: 10, marginLeft: 'auto' },
                    title: tt('usage.copyOne'),
                    onClick: () => copyText(formatEvent(e)),
                  }, '⧉'))))));
    }

    function freeTag(tt) { return h('span', { style: s.greenTag }, tt('tag.free')); }

    /** 复制到剪贴板：优先 clipboard API，失败退化为隐藏 textarea（WebView 里更可靠）。 */
    function copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
          return true;
        }
      } catch {}
      return fallbackCopy(text);
    }
    function fallbackCopy(text) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        return Boolean(ok);
      } catch { return false; }
    }

    /** 单条事件的诊断文本（时间、渠道、模型、错误码、原始信息）。 */
    function formatEvent(e) {
      return [
        `time    : ${e.at || ''}`,
        `channel : ${e.channel || ''}`,
        `model   : ${e.model || ''}`,
        `code    : ${e.code || ''}`,
        e.status ? `status  : ${e.status}` : null,
        e.message ? `message : ${e.message}` : null,
      ].filter(Boolean).join('\n');
    }

    /** 一键复制全部诊断：插件版本 + 渠道配置 + 最近事件，便于贴给我排查。 */
    function copyDiagnostics(snap, tt) {
      const channels = snap.channels || [];
      const lines = [
        `plugin   : dsh-free-everyday`,
        `provider : ${snap.providerId || ''}`,
        `order    : ${(snap.order || []).join(' > ')}`,
        `date     : ${snap.countsDate || ''}`,
        '',
        '--- channels ---',
      ];
      for (const c of channels) {
        const q = c.quota || {};
        const qt = q.kind === 'magicube' ? `magicube ${q.available ?? '?'}/${q.total ?? '?'}`
          : q.kind === 'requests' ? `requests rem ${q.remaining ?? '?'}/${q.limit ?? '?'}`
          : q.error ? `error ${q.error}` : 'n/a';
        lines.push([
          c.id.padEnd(16),
          `enabled=${c.enabled !== false}`,
          `configured=${c.configured}`,
          `models=${(c.models || []).length}`,
          `selected=${(c.selected || []).length}`,
          `excluded=${(c.excluded || []).length}`,
          `ok=${c.okToday || 0}/fail=${c.failToday || 0}`,
          `quota=${qt}`,
          c.catalogError ? `catalogError=${c.catalogError}` : null,
        ].filter(Boolean).join(' '));
      }
      lines.push('', '--- recent events ---');
      for (const e of (snap.events || []).slice(0, 15)) lines.push(formatEvent(e).replace(/\n/g, ' | '));
      return copyText(lines.join('\n'));
    }

    /** 相对时间：目录更新于多久之前。 */
    function ago(iso, tt) {
      if (!iso) return '';
      const ms = Date.now() - new Date(iso).getTime();
      if (!Number.isFinite(ms) || ms < 0) return '';
      const min = Math.floor(ms / 60000);
      if (min < 1) return tt('models.justNow');
      if (min < 60) return tt('models.minAgo').replace('{n}', String(min));
      const hr = Math.floor(min / 60);
      return tt('models.hrAgo').replace('{n}', String(hr));
    }

    function ModelsTab({ snap, reload, tt }) {
      const channels = snap.channels || [];
      const [query, setQuery] = useState('');
      const q = query.trim().toLowerCase();
      const match = (m) => q === '' || String(m.id).toLowerCase().includes(q) || String(m.name || '').toLowerCase().includes(q);
      const commit = useCallback(async (from, to) => {
        const ids = channels.map((c) => c.id);
        const next = [...ids];
        const [m] = next.splice(from, 1);
        next.splice(to, 0, m);
        await post('/order', { order: next });
        reload();
      }, [channels, reload]);
      const drag = useDragReorder(commit);

      const toggleChannel = async (c) => { await post('/channel', { channel: c.id, enabled: !c.enabled }); reload(); };
      const toggleModel = async (c, id) => {
        const cur = Array.isArray(c.selected) ? c.selected : (c.models || []).map((m) => m.id);
        const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
        await post('/models', { channel: c.id, selected: next });
        reload();
      };
      const toggleAll = async (c) => {
        const all = (c.models || []).map((m) => m.id);
        const cur = Array.isArray(c.selected) ? c.selected : all;
        const allSelected = cur.length === all.length;
        await post('/models', { channel: c.id, selected: allSelected ? [] : all });
        reload();
      };
      /** 把该渠道「上游新发现但还没勾选」的模型一次性勾上。 */
      const selectNew = async (c) => {
        const cur = Array.isArray(c.selected) ? c.selected : [];
        const fresh = (c.models || []).filter((m) => !m.recommended && !cur.includes(m.id)).map((m) => m.id);
        if (fresh.length === 0) return;
        await post('/models', { channel: c.id, selected: [...cur, ...fresh] });
        reload();
      };

      return h('div', { style: s.card },
        h('div', { style: s.cardHead },
          h('div', { style: s.cardLeft }, h('span', { style: s.cardTitle }, tt('models.title'))),
          h('span', { style: s.muted }, tt('models.hint'))),
        h('div', { style: { marginBottom: 8 } }),
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 } },
          h('input', {
            type: 'search',
            value: query,
            placeholder: tt('models.search'),
            style: { ...s.input, flex: 1 },
            onChange: (e) => setQuery(e.target.value),
          }),
          query ? h('button', { style: { ...s.btn, padding: '3px 9px' }, onClick: () => setQuery('') }, tt('models.clear')) : null),
        channels.map((c, i) => {
          const selected = Array.isArray(c.selected) ? c.selected : (c.models || []).map((m) => m.id);
          const allSelected = selected.length === (c.models || []).length && (c.models || []).length > 0;
          // 「新模型」= 上游动态发现（recommended=false）且还没勾选。选择器只显示已勾选的，
          // 所以这里要显式提示并给一键勾选，否则新上架的免费模型永远不会自己冒出来。
          const freshIds = (c.models || []).filter((m) => !m.recommended && !selected.includes(m.id)).map((m) => m.id);
          const shown = (c.models || []).filter(match);
          // 搜索时把命中的渠道自动展开，避免还要逐个点开找。
          const forceOpen = q !== '' && shown.length > 0;
          if (q !== '' && shown.length === 0) return null;
          return h('div', { key: `${c.id}:${forceOpen ? 'q' : ''}`, ...drag.drop(i) },
            h(Section, {
              title: c.displayName,
              hint: `[${c.label}] · ${selected.length}/${(c.models || []).length}`,
              defaultOpen: forceOpen,
              dragProps: drag.handle(i),
              right: h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                freshIds.length > 0
                  ? h('button', { style: s.btnNew, onClick: () => selectNew(c), title: tt('models.newHint') }, tt('models.selectNew').replace('{n}', String(freshIds.length)))
                  : null,
                h('button', { style: s.btn, onClick: () => toggleAll(c) }, allSelected ? tt('models.selectNone') : tt('models.selectAll')),
                h('button', { style: c.enabled === false ? s.btnOff : s.btnOn, onClick: () => toggleChannel(c) }, c.enabled === false ? tt('common.off') : tt('common.on'))),
            },
              c.discoveredAt ? h('div', { style: { ...s.muted, marginBottom: 4, fontSize: 10 } }, `${tt('models.updated')} ${ago(c.discoveredAt, tt)}`) : null,
              c.catalogError && c.catalogError !== '0' ? h('div', { style: { ...s.muted, color: '#e2a24a', marginBottom: 4 } }, tt('models.catalogError').replace('{err}', c.catalogError)) : null,
              (c.excluded || []).length > 0
                ? h('div', { style: s.excludedBox },
                    h('div', { style: s.excludedHead },
                      h('span', null, tt('models.excluded').replace('{n}', String((c.excluded || []).length))),
                      h('button', {
                        style: { ...s.btn, padding: '2px 8px', fontSize: 11 },
                        onClick: async () => { await post('/unblock', { channel: c.id }); reload(); },
                      }, tt('models.restoreAll'))),
                    (c.excluded || []).map((x) => h('div', { key: x.id, style: s.excludedRow },
                      h('span', { style: { opacity: 0.8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, x.id),
                      h('button', {
                        style: { ...s.btn, padding: '1px 7px', fontSize: 10, flexShrink: 0 },
                        onClick: async () => { await post('/unblock', { channel: c.id, model: x.id }); reload(); },
                      }, tt('models.restore')))))
                : null,
              shown.length === 0
                ? h('div', { style: s.muted }, q ? tt('models.noMatch') : tt('models.empty'))
                : shown.map((m) => h('label', { key: m.id, style: s.checkboxRow },
                    h('input', { type: 'checkbox', checked: selected.includes(m.id), onChange: () => toggleModel(c, m.id) }),
                    h('span', null, m.name || m.id),
                    freeTag(tt),
                    !m.recommended && !selected.includes(m.id) ? h('span', { style: s.newTag }, tt('tag.new')) : null,
                    m.recommended ? h('span', { style: s.tag }, tt('tag.recommended')) : null,
                    m.contextWindow ? h('span', { style: s.muted }, `${Math.round(m.contextWindow / 1024)}K`) : null))));
        }));
    }

    function ConnectTab({ snap, reload, tt }) {
      const channels = snap.channels || [];
      const [accountId, setAccountId] = useState('');
      const [acctHint, setAcctHint] = useState(null);
      // 快照里的 Account ID 是脱敏的；输入框永远从空开始，占位符显示已配置的脱敏值。
      const accountMasked = snap.cloudflareAccountIdMasked || '';

      return h('div', { style: s.card },
        h('div', { style: s.cardHead },
          h('div', { style: s.cardLeft }, h('span', { style: s.cardTitle }, tt('connect.title'))),
          h('span', { style: s.muted }, tt('connect.hint'))),
        h('div', { style: { marginBottom: 8 } }),
        channels.map((c) => {
          const needAccount = c.needsAccountId;
          return h(Section, {
            key: c.id,
            title: c.displayName,
            hint: `[${c.label}]`,
            defaultOpen: false,
            right: h('span', { style: { fontSize: 11, opacity: 0.7 } },
              c.configured === null ? tt('connect.reading') : c.configured ? tt('connect.configured') : tt('connect.notConfigured')),
          },
            h(ConnectRow, {
              channel: c,
              reload,
              tt,
              accountId: needAccount ? accountId : null,
              setAccountId: needAccount ? setAccountId : null,
              accountMasked: needAccount ? accountMasked : '',
              onAccountSaved: needAccount ? (hint) => setAcctHint(hint) : null,
              accountHint: needAccount ? acctHint : null,
            }));
        }));
    }

    function ConnectRow({ channel, reload, tt, accountId, setAccountId, accountMasked, onAccountSaved, accountHint }) {
      const [value, setValue] = useState('');
      const [busy, setBusy] = useState(false);
      const [hint, setHint] = useState(null);
      const [verifying, setVerifying] = useState(false);
      const [verifyResult, setVerifyResult] = useState(null);

      const verify = async () => {
        setVerifying(true); setVerifyResult(null);
        try {
          const r = await post('/probe', { channel: channel.id });
          if (r && r.valid) setVerifyResult({ tone: 'ok', text: tt('connect.verifyValid') });
          else if (r && r.ok === false && !r.valid) setVerifyResult({ tone: 'bad', text: tt('connect.verifyInvalid') + ': ' + (r.message || '') });
          else setVerifyResult({ tone: 'warn', text: tt('connect.verifyInvalid') + ': ' + (r.message || '') });
        } catch {
          setVerifyResult({ tone: 'warn', text: tt('connect.verifyError') });
        } finally {
          setVerifying(false);
        }
      };

      const save = async () => {
        setBusy(true); setHint(null);
        const r = await post('/key', { channel: channel.id, value });
        setHint(r && r.ok ? tt('connect.saved') : (r && r.error) || 'failed');
        if (r && r.ok) { setValue(''); reload(); }
        setBusy(false);
      };
      const clear = async () => {
        setBusy(true); setHint(null);
        const r = await post('/key/forget', { channel: channel.id });
        setHint(r && r.ok ? tt('connect.cleared') : (r && r.error) || 'failed');
        if (r && r.ok) reload();
        setBusy(false);
      };
      const saveAccount = async () => {
        const r = await post('/account', { cloudflareAccountId: accountId });
        if (onAccountSaved) onAccountSaved(r && r.ok ? tt('connect.saved') : (r && r.error) || 'failed');
        if (r && r.ok) reload();
      };

      const state = channel.configured === null ? tt('connect.reading') : channel.configured ? tt('connect.configured') : tt('connect.notConfigured');

      return h('div', null,
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 } },
          h('span', { style: s.muted }, channel.credentialRef),
          h('span', { style: { fontSize: 11, opacity: 0.7 } }, state)),
        channel.endpointReady === false && channel.needsAccountId
          ? h('div', { style: { fontSize: 11, color: '#e0a944', marginBottom: 4 } }, tt('connect.endpointMissing'))
          : null,
        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
          h('input', { type: 'password', style: s.input, placeholder: tt('connect.key'), value, onChange: (e) => setValue(e.target.value), disabled: busy }),
          h('button', { style: s.btn, onClick: save, disabled: busy }, busy ? '…' : tt('connect.save')),
          h('button', { style: s.btn, onClick: clear, disabled: busy }, tt('connect.clear')),
          h('button', { style: s.btn, onClick: verify, disabled: verifying }, verifying ? tt('connect.verifying') : tt('connect.verify')),
          hint ? h('span', { style: { fontSize: 11, opacity: 0.7 } }, hint) : null),
        verifyResult ? h('div', { style: { fontSize: 11, marginTop: 4, color: verifyResult.tone === 'ok' ? '#5cc78a' : verifyResult.tone === 'bad' ? '#e37a7a' : '#e2a24a' } }, verifyResult.text) : null,
        accountId !== null
          ? h('div', { style: { marginTop: 8 } },
              h('div', { style: { fontSize: 11, opacity: 0.55, marginBottom: 4 } }, tt('connect.accountId')),
              h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                h('input', { style: s.input, value: accountId, onChange: (e) => setAccountId(e.target.value), placeholder: accountMasked || 'xxxxxxxx' }),
                h('button', { style: s.btn, onClick: saveAccount }, tt('connect.save')),
                accountHint ? h('span', { style: { fontSize: 11, opacity: 0.7 } }, accountHint) : null))
          : null);
    }

    function Panel(props) {
      const tt = (k) => { try { return (props.tt && props.tt(k)) || k; } catch { return k; } };
      const [snap, reload] = useSnapshot();
      const [tab, setTab] = useState('usage');
      const body = !snap
        ? h('div', { style: s.muted }, tt('common.loading'))
        : tab === 'usage'
          ? h(UsageTab, { snap, reload, tt })
          : tab === 'models'
            ? h(ModelsTab, { snap, reload, tt })
            : h(ConnectTab, { snap, reload, tt });

      return h('div', { style: s.wrap },
        h('div', { style: s.head }, tt('panel.title')),
        h('div', { style: s.sub }, tt('panel.subtitle')),
        h('div', { style: s.tabs },
          ['usage', 'models', 'connect'].map((key) => h('button', { key, style: s.tab(tab === key), onClick: () => setTab(key) }, tt(`tab.${key}`))),
          h('div', { style: { marginLeft: 'auto', marginRight: 4, marginBottom: 4 } },
            h('button', { style: s.btn, onClick: async () => { await post('/refresh', {}); reload(); } }, snap && snap.refreshing ? tt('common.refreshing') : tt('common.refresh')))),
        body);
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          try { return ctx.locale.register(NS, { zh, en }); } catch { return () => {}; }
        }, `${NS}: dictionaries`);
        let translate = (k) => k;
        try { translate = ctx.locale.bind(NS); } catch {}
        const tt = (k) => { try { return translate(k); } catch { return k; } };
        const disposers = [];
        try {
          disposers.push(ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section', id: NS, order: 30, label: () => tt('nav.entry'), locale: NS,
            inject: () => ({ tt, localeSubscribe: ctx.locale.subscribe.bind(ctx.locale) }),
          }, Panel)));
        } catch (e) { console.warn(`[${NS}] settings.section failed:`, e); }
        try {
          disposers.push(ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
            name: 'conversation.input.right', id: `${NS}-pill`, locale: NS, order: 4,
            inject: () => ({ tt }),
          }, Pill)));
        } catch (e) { console.warn(`[${NS}] pill failed:`, e); }
        ctx.effect(() => () => { for (const d of disposers.splice(0)) { try { d(); } catch {} } }, `${NS}: ui mounts`);
      },
    };
  },
});