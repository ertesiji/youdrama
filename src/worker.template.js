const APP_HTML = __INDEX_HTML__.replace('</body>', '<script>' + __INTEGRATION__ + '</script></body>');
const MANIFEST = __MANIFEST__;
const SERVICE_WORKER = __SERVICE_WORKER__;
const ICON = __ICON__;

const json = (data, status, headers) => new Response(JSON.stringify(data), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}) });
const text = (body, type, status, headers) => new Response(body, { status: status || 200, headers: Object.assign({ 'Content-Type': type || 'text/plain; charset=utf-8' }, headers || {}) });
const now = () => Math.floor(Date.now() / 1000);
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
const randomToken = (n) => { const bytes = new Uint8Array(n || 32); crypto.getRandomValues(bytes); return b64url(bytes); };
const sha256 = async value => b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
const safeText = (v, max) => String(v == null ? '' : v).replace(/[<>"']/g, '').replace(new RegExp(String.fromCharCode(96), 'g'), '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max || 500);
const COOKIE = '__Host-youdrama_session';
const DEMO_DEFAULT = {enabled:true,channels:[],maxVideos:1000};
async function readSetting(env,key,fallback){const row=await env.DB.prepare('SELECT value FROM settings WHERE key=?').bind(key).first();if(!row)return fallback;try{return JSON.parse(row.value);}catch(_){return fallback;}}
async function readDemoCatalog(env){const cfg=await readSetting(env,'demoCatalogConfig',DEMO_DEFAULT);if(!cfg.enabled)return [];const saved=await readSetting(env,'demoCatalog',{items:[]});return Array.isArray(saved.items)?saved.items:[];}
function parseChannelInput(input){const raw=String(input||'').trim();if(/^UC[A-Za-z0-9_-]{22}$/.test(raw))return {type:'id',value:raw};const channel=raw.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/i);if(channel)return {type:'id',value:channel[1]};const handle=raw.match(/youtube\.com\/@([^/?#]+)/i);if(handle)return {type:'forHandle',value:handle[1]};if(raw.startsWith('@'))return {type:'forHandle',value:raw.slice(1)};const user=raw.match(/youtube\.com\/user\/([^/?#]+)/i);if(user)return {type:'forUsername',value:user[1]};throw new Error('Masukkan URL channel YouTube, @handle, atau Channel ID UC...');}
function parseYouTubeVideoId(input){const raw=String(input||'').trim();if(/^[A-Za-z0-9_-]{11}$/.test(raw))return raw;try{const u=new URL(raw);if(['youtu.be','www.youtu.be'].includes(u.hostname))return u.pathname.split('/').filter(Boolean)[0]||'';if(['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(u.hostname)){if(u.searchParams.get('v'))return u.searchParams.get('v');const m=u.pathname.match(/\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);return m?m[1]:'';}}catch(_){}return '';}
async function syncDemoCatalog(env,channels,maxVideos){if(!env.YOUTUBE_API_KEY)throw new Error('YOUTUBE_API_KEY belum dikonfigurasi di Cloudflare Worker Secrets.');const items=[],seen=new Set(),limit=Math.max(1,Math.min(1000,Number(maxVideos)||1000));for(const raw of channels.slice(0,10)){const channelLimit=Math.ceil(limit/Math.min(channels.length,10));let fetchedForChannel=0;const parsed=parseChannelInput(raw);const cu=new URL('https://www.googleapis.com/youtube/v3/channels');cu.search=new URLSearchParams({part:'contentDetails,snippet',[parsed.type]:parsed.value,key:env.YOUTUBE_API_KEY}).toString();const cr=await fetch(cu),cd=await cr.json();if(!cr.ok||cd.error)throw new Error(cd.error?.message||'Gagal membaca channel YouTube.');const ch=cd.items?.[0];if(!ch)continue;const playlist=ch.contentDetails?.relatedPlaylists?.uploads;if(!playlist)continue;let pageToken='';let pages=0;while(items.length<limit&&fetchedForChannel<channelLimit&&pages<20){const pu=new URL('https://www.googleapis.com/youtube/v3/playlistItems');const params={part:'snippet',maxResults:'50',playlistId:playlist,key:env.YOUTUBE_API_KEY};if(pageToken)params.pageToken=pageToken;pu.search=new URLSearchParams(params).toString();const pr=await fetch(pu),pd=await pr.json();if(!pr.ok||pd.error)throw new Error(pd.error?.message||'Gagal membaca daftar video channel.');for(const entry of pd.items||[]){const s=entry.snippet||{},vid=s.resourceId?.videoId,title=s.title||'';if(!vid||seen.has(vid)||/^(deleted|private) video$/i.test(title))continue;seen.add(vid);items.push({id:vid,videoId:vid,title:safeText(title,180),description:safeText(s.description,500),thumbnail:s.thumbnails?.high?.url||s.thumbnails?.medium?.url||'https://i.ytimg.com/vi/'+vid+'/hqdefault.jpg',channelTitle:s.channelTitle||ch.snippet?.title||'YouTube',category:'Drama China',source_type:'youtube',source_url:'https://www.youtube.com/watch?v='+vid});fetchedForChannel++;if(items.length>=limit||fetchedForChannel>=channelLimit)break;}pageToken=pd.nextPageToken||'';pages++;if(!pageToken)break;}}
const ids=items.map(x=>x.videoId),allowed=new Set();for(let i=0;i<ids.length;i+=50){const vu=new URL('https://www.googleapis.com/youtube/v3/videos');vu.search=new URLSearchParams({part:'status',id:ids.slice(i,i+50).join(','),key:env.YOUTUBE_API_KEY}).toString();const vr=await fetch(vu),vd=await vr.json();if(!vr.ok||vd.error)throw new Error(vd.error?.message||'Gagal memeriksa status embed video.');for(const v of vd.items||[])if(v.status?.embeddable===true&&v.status?.privacyStatus==='public')allowed.add(v.id);}
const playable=items.filter(x=>allowed.has(x.videoId));await env.DB.prepare("INSERT INTO settings(key,value,updated_at) VALUES('demoCatalog',?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify({items:playable,channels,updatedAt:new Date().toISOString()})).run();await env.DB.prepare("INSERT INTO settings(key,value,updated_at) VALUES('demoCatalogConfig',?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify({enabled:true,channels,maxVideos:limit})).run();return playable;}
const setCookie = token => COOKIE + '=' + (token || '') + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + (token ? '604800' : '0');
const getCookie = request => (request.headers.get('Cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
const sameOrigin = request => { const origin = request.headers.get('Origin'); return !origin || origin === new URL(request.url).origin; };
const bodyJson = async request => { const length = Number(request.headers.get('Content-Length') || 0); if (length > 100000) throw new Error('Payload terlalu besar'); return request.json(); };
const passwordHash = async (password, salt) => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return b64url(bits);
};
const equal = (a,b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let n=0; for(let i=0;i<a.length;i++) n |= a.charCodeAt(i)^b.charCodeAt(i); return n===0; };
async function adminFor(request, env) {
  const token = getCookie(request); if (!token) return null;
  return await env.DB.prepare('SELECT s.admin_id,u.email FROM sessions s JOIN admin_users u ON u.id=s.admin_id WHERE s.id_hash=? AND s.expires_at>?').bind(await sha256(token), now()).first();
}
async function audit(env, admin, action, entity, id) {
  await env.DB.prepare('INSERT INTO audit_logs(admin_id,action,entity_type,entity_id) VALUES(?,?,?,?)').bind(admin ? admin.admin_id : null, action, entity || null, id || null).run();
}
async function api(request, env, url) {
  const path=url.pathname, method=request.method;
  if(!sameOrigin(request)) return json({error:'Origin tidak diizinkan.'},403);
  if(path==='/api/health' && method==='GET') return json({ok:true,service:'YouDrama API',database:!!env.DB,storage:'D1 + external media URLs',time:new Date().toISOString()});
  if(path==='/api/admin/status' && method==='GET') {
    const row=await env.DB.prepare('SELECT COUNT(*) AS total FROM admin_users').first();
    return json({needsSetup:Number(row.total||0)===0,setupAvailable:!!env.ADMIN_SETUP_TOKEN});
  }
  if(path==='/api/admin/bootstrap' && method==='POST') {
    if(!env.ADMIN_SETUP_TOKEN) return json({error:'ADMIN_SETUP_TOKEN belum dikonfigurasi di Cloudflare Worker Secrets.'},503);
    const count=await env.DB.prepare('SELECT COUNT(*) AS total FROM admin_users').first();
    if(Number(count.total||0)!==0) return json({error:'Admin pertama sudah dibuat.'},409);
    const body=await bodyJson(request);
    if(!equal(String(body.token||''),env.ADMIN_SETUP_TOKEN)) return json({error:'Kode aktivasi salah.'},403);
    const email=String(body.email||'').trim().toLowerCase(), password=String(body.password||'');
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>200) return json({error:'Email tidak valid atau password minimal 12 karakter.'},400);
    const id=crypto.randomUUID(), salt=randomToken(16), hash=await passwordHash(password,salt);
    await env.DB.prepare('INSERT INTO admin_users(id,email,password_hash,password_salt) VALUES(?,?,?,?)').bind(id,email,hash,salt).run();
    const token=randomToken(), created=now();
    await env.DB.prepare('INSERT INTO sessions(id_hash,admin_id,expires_at,created_at) VALUES(?,?,?,?)').bind(await sha256(token),id,created+604800,created).run();
    await audit(env,{admin_id:id},'admin.bootstrap','admin',id);
    return json({ok:true,email},201,{'Set-Cookie':setCookie(token)});
  }
  if(path==='/api/admin/login' && method==='POST') {
    const body=await bodyJson(request), email=String(body.email||'').trim().toLowerCase(), password=String(body.password||'');
    const ip=request.headers.get('CF-Connecting-IP')||'unknown', key=await sha256(ip+':'+email);
    let attempt=await env.DB.prepare('SELECT attempts,window_started,blocked_until FROM login_attempts WHERE key=?').bind(key).first();
    if(attempt && Number(attempt.blocked_until)>now()) return json({error:'Terlalu banyak percobaan. Coba lagi 15 menit.'},429);
    if(!attempt || now()-Number(attempt.window_started)>900) {
      await env.DB.prepare('INSERT OR REPLACE INTO login_attempts(key,attempts,window_started,blocked_until) VALUES(?,0,?,0)').bind(key,now()).run();
      attempt={attempts:0};
    }
    const user=await env.DB.prepare('SELECT id,email,password_hash,password_salt FROM admin_users WHERE email=? COLLATE NOCASE').bind(email).first();
    const computed=await passwordHash(password||'invalid',user?user.password_salt:'dummy-salt');
    if(!user || !equal(computed,user.password_hash)) {
      const tries=Number(attempt.attempts||0)+1, blocked=tries>=8?now()+900:0;
      await env.DB.prepare('INSERT OR REPLACE INTO login_attempts(key,attempts,window_started,blocked_until) VALUES(?,?,?,?)').bind(key,tries,now(),blocked).run();
      return json({error:'Email atau password salah.'},401);
    }
    await env.DB.prepare('DELETE FROM login_attempts WHERE key=?').bind(key).run();
    const token=randomToken(), created=now();
    await env.DB.prepare('INSERT INTO sessions(id_hash,admin_id,expires_at,created_at) VALUES(?,?,?,?)').bind(await sha256(token),user.id,created+604800,created).run();
    await env.DB.prepare('UPDATE admin_users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?').bind(user.id).run();
    await audit(env,{admin_id:user.id},'admin.login','admin',user.id);
    return json({ok:true,email:user.email},200,{'Set-Cookie':setCookie(token)});
  }
  if(path==='/api/admin/logout' && method==='POST') {
    const token=getCookie(request); if(token) await env.DB.prepare('DELETE FROM sessions WHERE id_hash=?').bind(await sha256(token)).run();
    return json({ok:true},200,{'Set-Cookie':setCookie('')});
  }
  if(path==='/api/admin/me' && method==='GET') {
    const admin=await adminFor(request,env); return json({authenticated:!!admin,email:admin?admin.email:null});
  }
  if(path==='/api/catalog-config' && method==='GET') {
    const row=await env.DB.prepare("SELECT value FROM settings WHERE key='catalogConfig'").first();
    return json({catalogConfig:row?JSON.parse(row.value):{keywords:['Drama China Sub Indo','Drama China pendek full episode','FTV Indonesia full movie'],sources:['youtube','dailymotion','archive'],layout:'grid',target:1000}},200,{'Cache-Control':'public, max-age=60'});
  }
  if(path==='/api/dramas' && method==='GET') {
    const rows=await env.DB.prepare("SELECT d.*,(SELECT COUNT(*) FROM episodes e WHERE e.drama_id=d.id AND e.status='published' AND e.rights_status='verified') AS episode_count FROM dramas d WHERE d.status='published' AND d.rights_status='verified' ORDER BY d.is_featured DESC,d.sort_order ASC,d.created_at DESC LIMIT 1000").all();
    return json({items:rows.results},200,{'Cache-Control':'public, max-age=60, s-maxage=120'});
  }
  if(path.startsWith('/api/dramas/') && path.endsWith('/episodes') && method==='GET') {
    const id=decodeURIComponent(path.split('/')[3]||'');
    const rows=await env.DB.prepare("SELECT id,episode_number,title,synopsis,source_type,source_url,source_video_id,duration_seconds FROM episodes WHERE drama_id=? AND status='published' AND rights_status='verified' ORDER BY episode_number").bind(id).all();
    return json({items:rows.results});
  }
  if(path==='/api/demo-catalog' && method==='GET') {
    const items=await readDemoCatalog(env);return json({items,source:'demo',enabled:items.length>0},200,{'Cache-Control':'public, max-age=30'});
  }
  if(path==='/api/discover' && method==='GET') {
    const q=safeText(url.searchParams.get('q'),120)||'Drama China Sub Indo';
    const sources=(url.searchParams.get('sources')||'youtube,dailymotion,archive').split(',').filter(x=>['youtube','dailymotion','archive'].includes(x));
    const tasks=[];
    if(sources.includes('youtube'))tasks.push((async()=>{if(!env.YOUTUBE_API_KEY)throw new Error('YOUTUBE_API_KEY belum dikonfigurasi');const u=new URL('https://www.googleapis.com/youtube/v3/search');u.search=new URLSearchParams({part:'snippet',maxResults:'50',q,type:'video',videoEmbeddable:'true',safeSearch:'moderate',key:env.YOUTUBE_API_KEY}).toString();const r=await fetch(u),d=await r.json();if(!r.ok||d.error)throw new Error(d.error?.message||'YouTube API error');return(d.items||[]).filter(x=>x.id?.videoId).map(x=>({id:x.id.videoId,videoId:x.id.videoId,title:safeText(x.snippet?.title,180),description:safeText(x.snippet?.description,400),thumbnail:x.snippet?.thumbnails?.high?.url||x.snippet?.thumbnails?.medium?.url||'',provider:'YouTube',source_type:'youtube',source_url:'https://www.youtube.com/watch?v='+x.id.videoId,category:'Drama China'}));})());
    if(sources.includes('dailymotion'))tasks.push((async()=>{const u=new URL('https://api.dailymotion.com/videos');u.search=new URLSearchParams({search:q,limit:'30',fields:'id,title,description,thumbnail_720_url,url,duration'});const r=await fetch(u),d=await r.json();if(!r.ok)throw new Error('Dailymotion API error');return(d.list||[]).map(x=>({id:'dm_'+x.id,title:safeText(x.title,180),description:safeText(x.description,400),thumbnail:x.thumbnail_720_url||'',provider:'Dailymotion',source_type:'external',source_url:'https://www.dailymotion.com/video/'+x.id,category:'Drama & FTV'}));})());
    if(sources.includes('archive'))tasks.push((async()=>{const u=new URL('https://archive.org/advancedsearch.php');u.search=new URLSearchParams({q:'('+q.replace(/[+]/g,' ')+') AND mediatype:(movies)',fl:'identifier,title,description',rows:'30',page:'1',output:'json'});const r=await fetch(u),d=await r.json();return(d.response?.docs||[]).map(x=>({id:'ia_'+x.identifier,title:safeText(x.title,180),description:safeText(x.description,400),thumbnail:'https://archive.org/services/img/'+encodeURIComponent(x.identifier),provider:'Internet Archive',source_type:'external',source_url:'https://archive.org/details/'+encodeURIComponent(x.identifier),category:'Film & FTV'}));})());
    const settled=await Promise.allSettled(tasks),items=[],errors=[];for(const result of settled){if(result.status==='fulfilled')items.push(...result.value);else errors.push(String(result.reason?.message||'Provider gagal'));}
    const unique=Array.from(new Map(items.filter(x=>x.title).map(x=>[x.id,x])).values());
    const youtubeUnavailable=errors.some(error=>/youtube|quota|YOUTUBE_API_KEY/i.test(error));
    if(unique.length&&!youtubeUnavailable)return json({items:unique,providers:sources,errors,meta:{count:unique.length}},200,{'Cache-Control':'private, max-age=60'});
    const demo=await readDemoCatalog(env);return json({items:demo,providers:sources,errors,fallback:true,meta:{count:demo.length}},200,{'Cache-Control':'private, max-age=30'});
  }
  if(path==='/api/youtube/search' && method==='GET') {
    if(!env.YOUTUBE_API_KEY) return json({error:'YouTube API belum dikonfigurasi. Tambahkan YOUTUBE_API_KEY pada Worker Secrets.'},503);
    const q=safeText(url.searchParams.get('q'),120); if(q.length<2) return json({error:'Kata pencarian minimal 2 karakter.'},400);
    const yt=new URL('https://www.googleapis.com/youtube/v3/search');
    yt.search=new URLSearchParams({part:'snippet',maxResults:'20',q:q,type:'video',videoEmbeddable:'true',key:env.YOUTUBE_API_KEY}).toString();
    const response=await fetch(yt), data=await response.json();
    if(!response.ok||data.error) return json({error:data.error&&data.error.message?data.error.message:'YouTube API gagal.'},502);
    return json({items:(data.items||[]).map(item=>({videoId:item.id&&item.id.videoId,title:safeText(item.snippet&&item.snippet.title),description:safeText(item.snippet&&item.snippet.description,300),thumbnail:item.snippet&&item.snippet.thumbnails&&(item.snippet.thumbnails.high||item.snippet.thumbnails.medium)?(item.snippet.thumbnails.high||item.snippet.thumbnails.medium).url:''})).filter(x=>x.videoId)},200,{'Cache-Control':'private, max-age=30'});
  }
  if(path.startsWith('/api/admin/')) {
    const admin=await adminFor(request,env); if(!admin) return json({error:'Sesi admin tidak valid. Silakan login kembali.'},401);
    if(path==='/api/admin/dramas' && method==='GET') {
      const rows=await env.DB.prepare('SELECT * FROM dramas ORDER BY created_at DESC LIMIT 1000').all(); return json({items:rows.results});
    }
    if(path==='/api/admin/dramas' && method==='POST') {
      const body=await bodyJson(request), title=safeText(body.title,160), category=safeText(body.category,80);
      const sourceType=['youtube','licensed_embed','external'].includes(body.source_type)?body.source_type:'youtube';
      let sourceId=safeText(body.source_video_id,80);const sourceUrl=String(body.source_url||'').trim();
      if(!title||!category||!sourceUrl) return json({error:'Judul, kategori, dan URL sumber wajib diisi.'},400);
      if(sourceType==='youtube'){sourceId=parseYouTubeVideoId(sourceId||sourceUrl);if(!/^[A-Za-z0-9_-]{11}$/.test(sourceId))return json({error:'ID/URL video YouTube tidak valid.'},400);}
      let parsed; try{parsed=new URL(sourceUrl);}catch{return json({error:'URL sumber tidak valid.'},400);}
      const allowed=sourceType==='youtube'?['youtube.com','www.youtube.com','youtu.be','youtube-nocookie.com','www.youtube-nocookie.com']:['youtube.com','www.youtube.com','youtu.be','player.vimeo.com','vimeo.com','archive.org','www.archive.org','dailymotion.com','www.dailymotion.com','dai.ly'];
      if(parsed.protocol!=='https:'||!allowed.includes(parsed.hostname)) return json({error:'Domain sumber belum masuk daftar embed yang diizinkan.'},400);
      const rights=body.rights_status==='verified'?'verified':'pending', status=rights==='verified'&&body.status==='published'?'published':'draft', id=crypto.randomUUID();
      await env.DB.prepare('INSERT INTO dramas(id,title,category,synopsis,poster_url,source_type,source_url,source_video_id,rights_status,status) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,title,category,safeText(body.synopsis,2000),safeText(body.poster_url,500),sourceType,sourceUrl,sourceId,rights,status).run();
      await audit(env,admin,'drama.create','drama',id); return json({ok:true,id,status,rights_status:rights},201);
    }
    const match=path.match(/^\/api\/admin\/dramas\/([^/]+)$/);
    if(match && method==='PATCH') {
      const id=decodeURIComponent(match[1]), body=await bodyJson(request), old=await env.DB.prepare('SELECT * FROM dramas WHERE id=?').bind(id).first();
      if(!old) return json({error:'Drama tidak ditemukan.'},404);
      const rights=body.rights_status==='verified'?'verified':old.rights_status;
      const status=body.status==='published'&&rights==='verified'?'published':(body.status||old.status);
      await env.DB.prepare('UPDATE dramas SET rights_status=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(rights,status,id).run();
      await audit(env,admin,'drama.update','drama',id); return json({ok:true});
    }
    if(match && method==='DELETE') {
      const id=decodeURIComponent(match[1]); await env.DB.prepare('DELETE FROM dramas WHERE id=?').bind(id).run();
      await audit(env,admin,'drama.delete','drama',id); return json({ok:true});
    }
    const episodeListMatch=path.match(/^\/api\/admin\/dramas\/([^/]+)\/episodes$/);
    if(episodeListMatch && method==='GET') {
      const dramaId=decodeURIComponent(episodeListMatch[1]);
      const rows=await env.DB.prepare('SELECT * FROM episodes WHERE drama_id=? ORDER BY episode_number').bind(dramaId).all();
      return json({items:rows.results});
    }
    if(episodeListMatch && method==='POST') {
      const dramaId=decodeURIComponent(episodeListMatch[1]), body=await bodyJson(request);
      const drama=await env.DB.prepare('SELECT id FROM dramas WHERE id=?').bind(dramaId).first();
      if(!drama) return json({error:'Drama tidak ditemukan.'},404);
      const number=Math.max(1,Math.floor(Number(body.episode_number)||0)), title=safeText(body.title,160), sourceUrl=String(body.source_url||'').trim();
      const sourceType=['youtube','licensed_embed','external'].includes(body.source_type)?body.source_type:'youtube';
      const sourceVideoId=sourceType==='youtube'?parseYouTubeVideoId(body.source_video_id||sourceUrl):safeText(body.source_video_id,100);
      if(sourceType==='youtube'&&!/^[A-Za-z0-9_-]{11}$/.test(sourceVideoId))return json({error:'ID/URL video YouTube tidak valid.'},400);
      if(!number||!title||!sourceUrl) return json({error:'Nomor episode, judul, dan URL sumber wajib diisi.'},400);
      let parsed; try { parsed=new URL(sourceUrl); } catch(e) { return json({error:'URL sumber tidak valid.'},400); }
      const allowed=['youtube.com','www.youtube.com','youtu.be','youtube-nocookie.com','www.youtube-nocookie.com','player.vimeo.com','vimeo.com','archive.org','www.archive.org','dailymotion.com','www.dailymotion.com','dai.ly'];
      if(parsed.protocol!=='https:'||!allowed.includes(parsed.hostname)) return json({error:'Domain sumber belum diizinkan.'},400);
      const rights=body.rights_status==='verified'?'verified':'pending';
      const status=rights==='verified'&&body.status==='published'?'published':'draft', id=crypto.randomUUID();
      await env.DB.prepare('INSERT INTO episodes(id,drama_id,episode_number,title,synopsis,source_type,source_url,source_video_id,duration_seconds,rights_status,status) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,dramaId,number,title,safeText(body.synopsis,2000),sourceType,sourceUrl,sourceVideoId,Math.max(0,Number(body.duration_seconds)||0),rights,status).run();
      await audit(env,admin,'episode.create','episode',id);
      return json({ok:true,id,status,rights_status:rights},201);
    }
    const episodeMatch=path.match(/^\/api\/admin\/episodes\/([^/]+)$/);
    if(episodeMatch && method==='PATCH') {
      const id=decodeURIComponent(episodeMatch[1]), body=await bodyJson(request), old=await env.DB.prepare('SELECT * FROM episodes WHERE id=?').bind(id).first();
      if(!old) return json({error:'Episode tidak ditemukan.'},404);
      const rights=body.rights_status==='verified'?'verified':old.rights_status;
      const status=body.status==='published'&&rights==='verified'?'published':(body.status||old.status);
      await env.DB.prepare('UPDATE episodes SET rights_status=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(rights,status,id).run();
      await audit(env,admin,'episode.update','episode',id);
      return json({ok:true});
    }
    if(episodeMatch && method==='DELETE') {
      const id=decodeURIComponent(episodeMatch[1]);
      await env.DB.prepare('DELETE FROM episodes WHERE id=?').bind(id).run();
      await audit(env,admin,'episode.delete','episode',id);
      return json({ok:true});
    }
    if(path==='/api/admin/settings/catalog' && method==='GET') {
      const storedCatalogConfig=await readSetting(env,'catalogConfig',{keywords:['Drama China Sub Indo','Drama China pendek full episode'],sources:['youtube','dailymotion','archive'],layout:'grid',target:1000});
      const catalogConfig=Object.assign({},storedCatalogConfig,{sources:(storedCatalogConfig.sources||[]).filter(x=>['youtube','dailymotion','archive'].includes(x))});
      const demoCatalogConfig=await readSetting(env,'demoCatalogConfig',DEMO_DEFAULT);const demo=await readSetting(env,'demoCatalog',{items:[]});
      return json({catalogConfig,demoCatalogConfig,demoCatalogCount:Array.isArray(demo.items)?demo.items.length:0});
    }
    if(path==='/api/admin/settings/catalog' && method==='PUT') {
      const body=await bodyJson(request),c=body.catalogConfig||{},d=body.demoCatalogConfig||{};
      const keywords=Array.isArray(c.keywords)?c.keywords.map(x=>safeText(x,120)).filter(Boolean).slice(0,30):[];
      const sources=Array.isArray(c.sources)?c.sources.filter(x=>['youtube','dailymotion','archive'].includes(x)):['youtube','dailymotion','archive'];
      const config={keywords:Array.from(new Set(keywords)),sources:Array.from(new Set(sources)),layout:['grid','carousel','list','slider','editorial'].includes(c.layout)?c.layout:'grid',target:Math.max(100,Math.min(1000,Number(c.target)||1000))};
      const demoConfig={enabled:d.enabled!==false,channels:Array.isArray(d.channels)?d.channels.map(x=>safeText(x,250)).filter(Boolean).slice(0,10):[],maxVideos:Math.max(1,Math.min(1000,Number(d.maxVideos)||1000))};
      await env.DB.prepare("INSERT INTO settings(key,value,updated_at) VALUES('catalogConfig',?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify(config)).run();
      await env.DB.prepare("INSERT INTO settings(key,value,updated_at) VALUES('demoCatalogConfig',?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify(demoConfig)).run();
      await audit(env,admin,'settings.catalog.update','settings','catalogConfig');return json({ok:true,catalogConfig:config,demoCatalogConfig:demoConfig});
    }
    if(path==='/api/admin/catalog/sync-demo' && method==='POST') {
      const body=await bodyJson(request),channels=Array.isArray(body.channels)?body.channels.map(x=>safeText(x,250)).filter(Boolean).slice(0,10):[];
      if(!channels.length)return json({error:'Masukkan URL atau @handle channel YouTube.'},400);
      try{const items=await syncDemoCatalog(env,channels,body.maxVideos);await audit(env,admin,'catalog.demo.sync','settings','demoCatalog');return json({ok:true,count:items.length,items:items.slice(0,5)});}
      catch(error){return json({error:error.message||'Sinkronisasi katalog demo gagal.'},502);}
    }
    if(path==='/api/admin/settings' && method==='GET') {
      const row=await env.DB.prepare("SELECT value FROM settings WHERE key='adConfig'").first();
      return json({adConfig:row?JSON.parse(row.value):{enabled:true,berandaCount:2,cuplikanFreq:5,customCode:''}});
    }
    if(path==='/api/admin/settings' && method==='PUT') {
      const body=await bodyJson(request), a=body.adConfig||{};
      const config={enabled:!!a.enabled,berandaCount:Math.max(0,Math.min(10,Number(a.berandaCount)||0)),cuplikanFreq:Math.max(0,Math.min(20,Number(a.cuplikanFreq)||0)),customCode:''};
      await env.DB.prepare("INSERT INTO settings(key,value,updated_at) VALUES('adConfig',?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify(config)).run();
      await audit(env,admin,'settings.ads.update','settings','adConfig'); return json({ok:true,adConfig:config});
    }
    return json({error:'Endpoint admin tidak ditemukan.'},404);
  }
  return null;
}

export default {
  async fetch(request,env,ctx) {
    const url=new URL(request.url);
    try {
      if(url.pathname.startsWith('/api/')) return (await api(request,env,url))||json({error:'Endpoint tidak ditemukan.'},404);
      if(url.pathname.startsWith('/d/')) {
        const sharedId=decodeURIComponent(url.pathname.slice(3)).slice(0,100);
        const drama=await env.DB.prepare("SELECT title,synopsis,poster_url,source_video_id,id FROM dramas WHERE (source_video_id=? OR id=?) AND status='published' AND rights_status='verified' LIMIT 1").bind(sharedId,sharedId).first();
        const queryTitle=url.searchParams.get('title')||'Drama pilihan YouDrama';
        const queryType=url.searchParams.get('type')==='youtube'?'youtube':'external';
        const querySource=url.searchParams.get('source')||'';
        const safeExternal=(()=>{try{const u=new URL(querySource);return u.protocol==='https:'&&['youtube.com','www.youtube.com','youtu.be','www.dailymotion.com','dailymotion.com','archive.org','www.archive.org'].includes(u.hostname)?u.href:'';}catch(_){return '';}})();
        const videoId=/^[A-Za-z0-9_-]{11}$/.test(sharedId)?sharedId:'';
        if(!drama&&!videoId&&!safeExternal) return text('Drama tidak ditemukan.','text/plain; charset=utf-8',404);
        const rawTitle=drama?.title||queryTitle;
        const title=String(rawTitle).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
        const rawDesc=drama?.synopsis||('Tonton '+rawTitle+' sekarang di YouDrama. Temukan drama pilihan, lanjutkan episode favoritmu, dan bagikan keseruannya!');
        const desc=String(rawDesc).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c])).slice(0,300);
        const rawImage=drama?.poster_url||url.searchParams.get('thumb')||(videoId?'https://i.ytimg.com/vi/'+videoId+'/hqdefault.jpg':'');
        const image=/^https:\/\//i.test(rawImage)?rawImage:'https://youdrama.visitmybio.xyz/icon.svg';
        const target='/?watch='+encodeURIComponent(drama?.source_video_id||sharedId)+'&title='+encodeURIComponent(rawTitle)+'&type='+encodeURIComponent(drama?.source_type==='youtube'?'youtube':'external')+'&source='+encodeURIComponent(drama?.source_url||safeExternal)+'&thumb='+encodeURIComponent(image);
        const canonical=url.origin+url.pathname+url.search;
        const page='<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+' | YouDrama</title><meta name="description" content="'+desc+'"><link rel="canonical" href="'+canonical+'"><meta property="og:type" content="video.other"><meta property="og:site_name" content="YouDrama"><meta property="og:title" content="'+title+' — Tonton Sekarang di YouDrama"><meta property="og:description" content="Jangan lewatkan '+title+'! Tonton drama pilihanmu di YouDrama. Buka sekarang, lanjutkan cerita, dan nikmati setiap episodenya."><meta property="og:url" content="'+canonical+'"><meta property="og:image" content="'+image+'"><meta property="og:image:alt" content="'+title+' — YouDrama"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+title+' — YouDrama"><meta name="twitter:description" content="Tonton '+title+' sekarang di YouDrama. Buka dan lanjutkan drama favoritmu!"><meta name="twitter:image" content="'+image+'"><meta http-equiv="refresh" content="2;url='+target+'"><style>body{margin:0;background:#09090b;color:white;font:16px system-ui;display:grid;min-height:100vh;place-items:center;text-align:center}.card{max-width:420px;padding:28px}.card img{width:100%;border-radius:18px;aspect-ratio:16/9;object-fit:cover}.btn{display:inline-block;margin-top:18px;padding:14px 24px;border-radius:30px;background:#ec4899;color:white;text-decoration:none;font-weight:800}</style></head><body><main class="card"><img src="'+image+'" alt="'+title+'"><h1>'+title+'</h1><p>Drama pilihanmu menunggu. Buka YouDrama dan mulai menonton sekarang.</p><a class="btn" href="'+target+'">TONTON SEKARANG</a></main><script>setTimeout(()=>location.replace('+JSON.stringify(target)+'),1200)</script></body></html>';
        return text(page,'text/html; charset=utf-8',200,{'Cache-Control':'public, max-age=60'});
      }
      if(url.pathname==='/manifest.webmanifest') return text(MANIFEST,'application/manifest+json; charset=utf-8');
      if(url.pathname==='/sw.js') return text(SERVICE_WORKER,'application/javascript; charset=utf-8',200,{'Service-Worker-Allowed':'/','Cache-Control':'no-cache'});
      if(url.pathname==='/icon.svg') return text(ICON,'image/svg+xml; charset=utf-8',200,{'Cache-Control':'public, max-age=86400'});
      if(url.pathname==='/'||url.pathname==='/index.html') return text(APP_HTML,'text/html; charset=utf-8',200,{'Cache-Control':'no-cache'});
      return text('Not found','text/plain; charset=utf-8',404);
    } catch(error) {
      console.error('YouDrama request error:',error);
      return json({error:'Terjadi kesalahan server. Silakan coba kembali.'},500);
    }
  }
};