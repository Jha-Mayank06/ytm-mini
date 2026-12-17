/* YT Music Mini - floating mini player with controls + search.
   Runs inside the music.youtube.com page (MAIN world) so it can use the
   page's own player, login and search endpoint. */
(() => {
  if (window.__ytmMini) return;
  window.__ytmMini = true;

  // ---------- helpers ----------
  const $ = (s) => document.querySelector(s);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.assign(n, props);
    kids.forEach((k) => n.append(k));
    return n;
  };

  // ---------- player state + controls ----------
  function getState() {
    const video = $('video');
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    const art = md && md.artwork && md.artwork.length ? md.artwork[md.artwork.length - 1].src : '';
    const title = (md && md.title) || ($('ytmusic-player-bar .title') || {}).textContent || 'Nothing playing';
    const artist = (md && md.artist) || '';
    return {
      title: title.trim(),
      artist: artist.trim(),
      art,
      paused: video ? video.paused : true,
      time: video ? video.currentTime : 0,
      duration: video && isFinite(video.duration) ? video.duration : 0,
    };
  }
  const clickBar = (sel) => { const b = $('ytmusic-player-bar ' + sel); if (b) b.click(); };
  const togglePlay = () => clickBar('#play-pause-button');
  const next = () => clickBar('.next-button');
  const prev = () => clickBar('.previous-button');
  const seek = (frac) => { const v = $('video'); if (v && isFinite(v.duration)) v.currentTime = frac * v.duration; };

  function playVideo(id) {
    const app = $('ytmusic-app');
    const endpoint = { watchEndpoint: { videoId: id } };
    try {
      if (app && typeof app.navigate_ === 'function') app.navigate_(endpoint);
      else if (app && typeof app.navigate === 'function') app.navigate(endpoint);
    } catch (e) { /* fall through to the check below */ }
    // If the in-page navigation did not take, do a normal page load.
    setTimeout(() => {
      if (new URLSearchParams(location.search).get('v') !== id) {
        location.href = '/watch?v=' + encodeURIComponent(id);
      }
    }, 2000);
  }

  // ---------- search (YT Music's own endpoint, same origin) ----------
  const SONGS_FILTER = 'EgWKAQIIAWoKEAkQBRAKEAMQBA==';

  function getContext() {
    const c = window.ytcfg;
    const ctx = c && c.get ? c.get('INNERTUBE_CONTEXT') : null;
    return ctx || { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240101.01.00', hl: 'en' } };
  }

  function collect(node, out) {
    if (!node || typeof node !== 'object') return;
    if (node.musicResponsiveListItemRenderer) { out.push(node.musicResponsiveListItemRenderer); return; }
    for (const k in node) collect(node[k], out);
  }

  function parseResults(json) {
    const items = [];
    collect(json, items);
    const results = [];
    for (const it of items) {
      const id =
        (it.playlistItemData && it.playlistItemData.videoId) ||
        (((((it.overlay || {}).musicItemThumbnailOverlayRenderer || {}).content || {}).musicPlayButtonRenderer || {}).playNavigationEndpoint || {}).watchEndpoint?.videoId;
      if (!id) continue;
      const cols = it.flexColumns || [];
      const runs = (i) => (((cols[i] || {}).musicResponsiveListItemFlexColumnRenderer || {}).text || {}).runs || [];
      const title = runs(0).map((r) => r.text).join('');
      const sub = runs(1).map((r) => r.text).filter((t) => t.trim() !== '•').join(' ').trim();
      const thumbs = (((it.thumbnail || {}).musicThumbnailRenderer || {}).thumbnail || {}).thumbnails || [];
      results.push({ id, title, sub, thumb: thumbs.length ? thumbs[0].url : '' });
    }
    return results;
  }

  async function search(q) {
    const c = window.ytcfg;
    const key = c && c.get ? c.get('INNERTUBE_API_KEY') : '';
    const url = '/youtubei/v1/search?prettyPrint=false' + (key ? '&key=' + encodeURIComponent(key) : '');
    const r = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ context: getContext(), query: q, params: SONGS_FILTER }),
    });
    if (!r.ok) throw new Error('Search failed (' + r.status + ')');
    return parseResults(await r.json());
  }

  // ---------- mini window UI ----------
  const CSS = `
    *{box-sizing:border-box;margin:0}
    body{font:13px system-ui,Segoe UI,sans-serif;background:#0f0f10;color:#f1f1f1;display:flex;flex-direction:column;height:100vh;overflow:hidden}
    .now{display:flex;gap:12px;padding:12px;align-items:center}
    .art{width:72px;height:72px;border-radius:8px;background:#222 center/cover;flex:none}
    .meta{min-width:0;flex:1}
    .title{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .artist{color:#aaa;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .bar{height:4px;background:#333;margin:0 12px;border-radius:2px;cursor:pointer}
    .bar i{display:block;height:100%;width:0;background:#ff2d55;border-radius:2px}
    .ctl{display:flex;justify-content:center;gap:14px;padding:10px}
    .ctl button{width:42px;height:42px;border-radius:50%;border:0;background:#242426;color:#fff;font-size:16px;cursor:pointer}
    .ctl button:hover{background:#34343a}
    .ctl .main{background:#fff;color:#000;width:48px;height:48px}
    .sbox{padding:0 12px 8px}
    .sbox input{width:100%;padding:9px 11px;border-radius:8px;border:1px solid #333;background:#1a1a1c;color:#fff;outline:none}
    .sbox input:focus{border-color:#ff2d55}
    .list{flex:1;overflow:auto;padding:0 6px 8px}
    .row{display:flex;gap:10px;align-items:center;padding:6px;border-radius:8px;cursor:pointer}
    .row:hover{background:#1f1f22}
    .row img{width:40px;height:40px;border-radius:5px;object-fit:cover;background:#222;flex:none}
    .row .t{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .row .s{color:#999;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .row div{min-width:0}
    .msg{color:#888;text-align:center;padding:14px}
  `;

  async function openMini() {
    if (!('documentPictureInPicture' in window)) {
      alert('This browser does not support the floating mini window (Document Picture-in-Picture).');
      return;
    }
    if (window.documentPictureInPicture.window) { window.documentPictureInPicture.window.focus(); return; }

    const pip = await window.documentPictureInPicture.requestWindow({ width: 360, height: 520 });
    const d = pip.document;
    d.head.append(el('style', { textContent: CSS }));

    const art = el('div', { className: 'art' });
    const title = el('div', { className: 'title' });
    const artist = el('div', { className: 'artist' });
    const fill = el('i');
    const bar = el('div', { className: 'bar' }, fill);
    const bPrev = el('button', { textContent: '⏮', title: 'Previous' });
    const bPlay = el('button', { textContent: '▶', title: 'Play / Pause', className: 'main' });
    const bNext = el('button', { textContent: '⏭', title: 'Next' });
    const input = el('input', { type: 'search', placeholder: 'Search songs…' });
    const list = el('div', { className: 'list' });

    d.body.append(
      el('div', { className: 'now' }, art, el('div', { className: 'meta' }, title, artist)),
      bar,
      el('div', { className: 'ctl' }, bPrev, bPlay, bNext),
      el('div', { className: 'sbox' }, input),
      list
    );

    bPrev.onclick = prev;
    bNext.onclick = next;
    bPlay.onclick = togglePlay;
    bar.onclick = (e) => seek(e.offsetX / bar.clientWidth);

    const showMsg = (t) => { list.replaceChildren(el('div', { className: 'msg', textContent: t })); };
    let token = 0;
    async function runSearch() {
      const q = input.value.trim();
      if (!q) { list.replaceChildren(); return; }
      const mine = ++token;
      showMsg('Searching…');
      try {
        const res = await search(q);
        if (mine !== token) return;
        if (!res.length) return showMsg('No songs found.');
        list.replaceChildren(
          ...res.map((r) => {
            const row = el('div', { className: 'row' },
              el('img', { src: r.thumb, alt: '' }),
              el('div', {}, el('div', { className: 't', textContent: r.title }), el('div', { className: 's', textContent: r.sub }))
            );
            row.onclick = () => playVideo(r.id);
            return row;
          })
        );
      } catch (e) {
        if (mine === token) showMsg(e.message || 'Search failed.');
      }
    }
    let timer;
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 350); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(timer); runSearch(); } });

    const refresh = () => {
      const s = getState();
      title.textContent = s.title;
      artist.textContent = s.artist;
      art.style.backgroundImage = s.art ? 'url("' + s.art + '")' : '';
      bPlay.textContent = s.paused ? '▶' : '⏸';
      fill.style.width = s.duration ? (s.time / s.duration) * 100 + '%' : '0';
    };
    refresh();
    const iv = setInterval(refresh, 500);
    pip.addEventListener('pagehide', () => clearInterval(iv));
    input.focus();
  }

  // ---------- launch button + shortcut ----------
  const btn = el('button', { textContent: '🎵 Mini', title: 'Open floating mini player (Alt+M)' });
  Object.assign(btn.style, {
    position: 'fixed', right: '16px', bottom: '96px', zIndex: 99999, padding: '8px 14px',
    borderRadius: '20px', border: '0', background: '#ff2d55', color: '#fff', font: '600 13px system-ui',
    cursor: 'pointer', boxShadow: '0 2px 10px rgba(0,0,0,.4)',
  });
  btn.onclick = () => openMini().catch((e) => console.error('[YT Music Mini]', e));
  document.body.append(btn);

  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'm') openMini().catch((er) => console.error('[YT Music Mini]', er));
  });
})();
