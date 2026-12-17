/* YouDrama integration layer: keeps the original UI and connects it to the secure API. */
(function () {
  const api = async function(path, options) {
    options = options || {};
    const headers = Object.assign({}, options.headers || {});
    if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const response = await fetch(path, Object.assign({ credentials: 'same-origin' }, options, { headers }));
    const data = await response.json().catch(function(){ return {}; });
    if (!response.ok) throw new Error(data.error || 'Permintaan gagal (' + response.status + ')');
    return data;
  };
  const clean = function(value) {
    return String(value == null ? '' : value).replace(/[<>"']/g, '').replace(new RegExp(String.fromCharCode(96), 'g'), '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 500);
  };
  const originalOpenAdmin = window.openAdminDashboard;
  const originalCloseAdmin = window.closeAdminDashboard;
  const originalSyncAdminFields = window.syncAdminFields;
  const originalOpenVideo = window.openVideoModal;
  const originalRenderFeed = window.renderCuplikanFeed;

  const originalHomeRenderer = window.renderBerandaGrid;
  function installHomeSectionStyles() {
    if (document.getElementById('yd-home-section-styles')) return;
    const style = document.createElement('style');
    style.id = 'yd-home-section-styles';
    style.textContent = `
      #yd-home-sections .yd-section-title{font-size:clamp(15px,1.35vw,20px);font-weight:800;color:#fff;display:flex;align-items:center;gap:9px}
      #yd-home-sections .yd-section-title:before{content:"";width:4px;height:20px;border-radius:8px;background:#ec4899;display:inline-block}
      #yd-home-sections .yd-section-subtitle{font-size:11px;color:#9ca3af;margin:4px 0 13px 13px}
      #yd-home-sections .yd-rail{display:flex;gap:14px;overflow-x:auto;padding:2px 1px 12px;scroll-snap-type:x mandatory;scrollbar-width:thin;scrollbar-color:#3f3f46 transparent}
      #yd-home-sections .yd-rail>article{flex:0 0 min(43%,460px);scroll-snap-align:start}
      #yd-home-sections .yd-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      #yd-home-sections .yd-list{display:flex;flex-direction:column;gap:9px}
      #yd-home-sections .yd-list>article{display:grid;grid-template-columns:116px minmax(0,1fr);min-height:88px;flex-direction:row}
      #yd-home-sections .yd-list>article>div:first-child{height:100%;min-height:88px;aspect-ratio:auto}
      #yd-home-sections .yd-list>article>div:first-child img{height:100%;min-height:88px;object-fit:cover}
      #yd-home-sections .yd-list>article>div:last-child{padding:9px 11px;min-width:0}
      #yd-home-sections .yd-list>article h3{font-size:12px;line-height:1.45}
      #yd-home-sections .yd-section{min-width:0}
      @media(min-width:768px){
        #yd-home-sections .yd-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
        #yd-home-sections .yd-rail>article{flex-basis:calc((100% - 14px)/2)}
        #yd-home-sections .yd-list>article{grid-template-columns:150px minmax(0,1fr);min-height:104px}
        #yd-home-sections .yd-list>article>div:first-child,#yd-home-sections .yd-list>article>div:first-child img{min-height:104px}
      }
      @media(max-width:480px){
        #yd-home-sections .yd-rail>article{flex-basis:82%}
        #yd-home-sections .yd-list>article{grid-template-columns:104px minmax(0,1fr)}
      }
    `;
    document.head.appendChild(style);
  }
  function renderHomeSections(searchFilter) {
    if (typeof originalHomeRenderer !== 'function') return;
    originalHomeRenderer(searchFilter || '');
    const source = document.getElementById('beranda-grid');
    const host = document.getElementById('yd-home-sections');
    if (!source || !host) return;
    installHomeSectionStyles();
    const sourceItems = Array.from(source.children).filter(function(node){ return node.nodeType === 1; });
    const cards = sourceItems.filter(function(node){ return node.tagName === 'ARTICLE'; });
    const adSlots = sourceItems.filter(function(node){ return node.tagName !== 'ARTICLE'; });
    const makeSection = function(title, subtitle, layout, items) {
      if (!items.length) return null;
      const section = document.createElement('section');
      section.className = 'yd-section';
      const heading = document.createElement('h3');
      heading.className = 'yd-section-title';
      heading.textContent = title;
      const note = document.createElement('p');
      note.className = 'yd-section-subtitle';
      note.textContent = subtitle;
      const body = document.createElement('div');
      body.className = layout;
      items.forEach(function(card){ body.appendChild(card.cloneNode(true)); });
      section.appendChild(heading);
      section.appendChild(note);
      section.appendChild(body);
      return section;
    };
    host.innerHTML = '';
    if (!cards.length) {
      const empty = source.firstElementChild;
      if (empty) host.appendChild(empty.cloneNode(true));
      return;
    }
    [
      makeSection('Sorotan Pilihan', 'Geser untuk melihat rekomendasi dari hasil pencarian saat ini.', 'yd-rail', cards.slice(0, 8)),
      makeSection('Jelajahi Semua Drama', 'Koleksi lengkap dalam tampilan poster yang mudah dipindai.', 'yd-grid', cards.concat(adSlots)),
      makeSection('Daftar Drama', 'Tampilan ringkas untuk menemukan judul dengan cepat.', 'yd-list', cards.slice(0, 12))
    ].filter(Boolean).forEach(function(section){ host.appendChild(section); });
  }
  window.renderBerandaGrid = renderHomeSections;
  const categories = ['CEO & Romantis', 'Kerajaan & Wuxia', 'Balas Dendam', 'Sub Indo Full', 'Fantasi'];
  function youtubeEmbedUrl(rawId){const id=extractYouTubeId(String(rawId||''));return 'https://www.youtube.com/embed/'+encodeURIComponent(id)+'?autoplay=1&mute=1&playsinline=1&rel=0&controls=1&enablejsapi=1&origin='+encodeURIComponent(window.location.origin);}
  try { localStorage.removeItem('yt_cdrama_api_key'); localStorage.removeItem('yt_cdrama_ads'); } catch (_) {}
  if (typeof state !== 'undefined') { state.apiKey = ''; if (state.adConfig) state.adConfig.customCode = ''; }

  async function loadCatalog() {
    try {
      const result = await api('/api/dramas');
      if (Array.isArray(result.items) && result.items.length) {
        state.dramas = result.items.map(function(d) {
          return {
            id: clean(d.source_video_id || d.id), recordId: d.id, title: clean(d.title),
            category: clean(d.category), episodes: d.episode_count ? d.episode_count + ' Episode' : 'Drama',
            views: 'YouDrama', thumbnail: d.poster_url || (d.source_video_id ? 'https://i.ytimg.com/vi/' + encodeURIComponent(d.source_video_id) + '/hqdefault.jpg' : ''),
            desc: clean(d.synopsis), source_type: d.source_type, source_url: d.source_url
          };
        });
        renderAllViews();
      }
    } catch (error) { console.warn('API belum siap; katalog demo tetap digunakan.', error); }
  }

  window.fetchDramasFromYouTube = async function(customQuery, silent) {
    const query = customQuery || (document.getElementById('search-input') && document.getElementById('search-input').value) || state.searchQuery || 'Drama China pendek';
    const loading = document.getElementById('loading-grid'); if (loading) loading.classList.remove('hidden');
    try {
      let cfg={sources:['youtube','dailymotion','archive']};
      try { const saved=await api('/api/catalog-config'); cfg=saved.catalogConfig||cfg; } catch(_){}
      const result=await api('/api/discover?q='+encodeURIComponent(query)+'&sources='+encodeURIComponent((cfg.sources||[]).join(',')));
      let items=(result.items||[]).map(function(item,index){const vid=item.source_type==='youtube'?(item.videoId||item.source_video_id||item.id):item.id;return {id:clean(vid),title:clean(item.title),category:clean(item.category||categories[index%categories.length]),episodes:item.provider||item.channelTitle||'Sumber eksternal',views:item.year||'Hasil pencarian',thumbnail:item.thumbnail||'',desc:clean(item.description),source_type:item.source_type||'youtube',source_url:item.source_url||('https://www.youtube.com/watch?v='+encodeURIComponent(vid)),source_video_id:item.source_type==='youtube'?clean(vid):''};}).filter(function(item){return item.id;});
      const usedDemo=!!result.fallback;
      if(items.length) state.dramas=items;
      renderAllViews();
      openSharedDramaFromUrl();
      const badge=document.getElementById('api-badge-clips');if(badge)badge.textContent=usedDemo?'Katalog Demo • '+items.length+' video':items.length+' hasil • '+(result.providers||[]).join(', ');
      if(!silent)showToast(usedDemo?'API gagal/kuota habis. Katalog Demo ditampilkan.':items.length+' hasil ditemukan.',items.length?'success':'warning');
      if(result.errors&&result.errors.length)console.warn('Provider search:',result.errors);
    } catch(error){
      try{const demo=await api('/api/demo-catalog');const items=(demo.items||[]).map(function(item){const id=clean(item.videoId||item.source_video_id||item.id);return {id,title:clean(item.title),category:clean(item.category||categories[0]),episodes:clean(item.channelTitle||'Katalog Demo'),views:'Katalog Demo',thumbnail:item.thumbnail||'',desc:clean(item.description),source_type:'youtube',source_url:'https://www.youtube.com/watch?v='+encodeURIComponent(id),source_video_id:id};}).filter(function(x){return x.id;});if(items.length){state.dramas=items;renderAllViews();openSharedDramaFromUrl();const badge=document.getElementById('api-badge-clips');if(badge)badge.textContent='Katalog Demo • '+items.length+' video';if(!silent)showToast('API gagal. Katalog Demo ditampilkan.','warning');}else{if(!silent)showToast(error.message,'warning');await loadCatalog();}}catch(_){if(!silent)showToast(error.message,'warning');await loadCatalog();}
    }
    finally{if(loading)loading.classList.add('hidden');}
  };


  window.openVideoModal = function(dramaId) {
    const drama = state.dramas.find(function(item){ return item.id === dramaId; });
    const videoId=drama&&(drama.source_video_id||extractYouTubeId(drama.id||drama.source_url||''));
    if(drama&&drama.source_type==='youtube'&&/^[A-Za-z0-9_-]{11}$/.test(videoId)){
      originalOpenVideo(videoId);
      const iframe=document.getElementById('modal-iframe');if(iframe){iframe.loading='eager';iframe.referrerPolicy='strict-origin-when-cross-origin';iframe.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';}
    }else{originalOpenVideo(dramaId);}
    if (drama) loadPublicEpisodes(drama);
    if (drama && drama.source_type && drama.source_type !== 'youtube') {
      const iframe = document.getElementById('modal-iframe');
      if (iframe) iframe.src = drama.source_url;
    }
  };
  function openSharedDramaFromUrl() {
    if (window.__ydAutoWatchHandled) return;
    const id = new URLSearchParams(window.location.search).get('watch');
    if (!id) return;
    let drama = state.dramas.find(function(item){ return item.id === id || item.source_video_id === id; });
    if (!drama) {
      const params = new URLSearchParams(window.location.search);
      const type = params.get('type') === 'external' ? 'external' : 'youtube';
      const source = params.get('source') || (type === 'youtube' ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(id) : '');
      drama = {id:id,title:params.get('title')||'Drama pilihan YouDrama',category:'Drama Pilihan',episodes:'YouDrama',views:'Dibagikan',thumbnail:params.get('thumb')||(type==='youtube'?'https://i.ytimg.com/vi/'+encodeURIComponent(id)+'/hqdefault.jpg':''),desc:'Lanjutkan drama yang dibagikan melalui YouDrama.',source_type:type,source_url:source,source_video_id:type==='youtube'?id:''};
      state.dramas.unshift(drama);
    }
    window.__ydAutoWatchHandled = true;
    window.openVideoModal(drama.id);
  }

  async function loadPublicEpisodes(drama) {
    const desc = document.getElementById('modal-desc');
    if (!desc || !drama || !drama.recordId) return;
    let holder = document.getElementById('yd-public-episodes');
    if (!holder) {
      holder = document.createElement('div');
      holder.id = 'yd-public-episodes';
      holder.className = 'mt-3 space-y-2';
      desc.insertAdjacentElement('afterend', holder);
    }
    holder.innerHTML = '<p class="text-xs text-gray-400">Memuat daftar episode...</p>';
    try {
      const result = await api('/api/dramas/' + encodeURIComponent(drama.recordId) + '/episodes');
      const items = result.items || [];
      holder.innerHTML = items.length
        ? '<p class="text-xs font-bold text-white">Daftar Episode</p>' + items.map(function(ep){
            return '<button data-play-episode="' + clean(ep.id) + '" class="w-full text-left rounded-lg bg-white/5 hover:bg-brand-pink/20 px-3 py-2 text-xs text-gray-200">Episode ' + ep.episode_number + ' — ' + clean(ep.title) + '</button>';
          }).join('')
        : '';
      holder.querySelectorAll('[data-play-episode]').forEach(function(btn){
        btn.onclick = function(){
          const ep = items.find(function(item){ return item.id === btn.dataset.playEpisode; });
          if (!ep) return;
          const iframe = document.getElementById('modal-iframe');
          if (iframe) { const videoId=ep.source_video_id||extractYouTubeId(ep.source_url||''); iframe.src=ep.source_type==='youtube'&&/^[A-Za-z0-9_-]{11}$/.test(videoId)?youtubeEmbedUrl(videoId):ep.source_url; }
        };
      });
    } catch (error) { holder.innerHTML = ''; console.warn('Episode list:', error); }
  }
  window.renderCuplikanFeed = function() {
    originalRenderFeed();
    document.querySelectorAll('.snap-item').forEach(function(slide,index) {
      const drama = state.dramas[index], iframe = slide.querySelector('.cuplikan-iframe');
      if (drama && iframe && drama.source_type && drama.source_type !== 'youtube') {
        iframe.setAttribute('data-src', drama.source_url);
        if (index < 2) iframe.src = drama.source_url;
      }
    });
  };

  function addAdminSourceFields() {
    const grid = document.querySelector('#admin-view-dramas .grid');
    if (!grid || document.getElementById('adm-source-type')) return;
    grid.insertAdjacentHTML('beforeend',
      '<select id="adm-source-type" class="bg-brand-black border border-white/15 rounded-xl px-3 py-2 text-xs text-white"><option value="youtube">YouTube</option><option value="licensed_embed">Embed berlisensi</option><option value="external">Sumber eksternal berizin</option></select>' +
      '<input id="adm-source-url" type="url" placeholder="URL video/embed berizin" class="bg-brand-black border border-white/15 rounded-xl px-3 py-2 text-xs text-white">' +
      '<input id="adm-poster-url" type="url" placeholder="URL poster/thumbnail HTTPS (opsional)" class="bg-brand-black border border-white/15 rounded-xl px-3 py-2 text-xs text-white">' +
      '<label class="sm:col-span-2 lg:col-span-4 flex items-start gap-2 text-[11px] text-gray-300"><input id="adm-rights-confirm" type="checkbox" class="mt-0.5 accent-pink-500"><span>Saya memastikan memiliki hak/izin untuk menayangkan video ini atau sumber menyediakan embed resmi.</span></label>' +
      '<p class="sm:col-span-2 lg:col-span-4 text-[10px] text-amber-300">Video yang belum dikonfirmasi hak tayangnya disimpan sebagai draft dan tidak tampil ke publik.</p>');
  }

  function showAdminAuth(needsSetup) {
    document.getElementById('youdrama-auth-modal') && document.getElementById('youdrama-auth-modal').remove();
    const modal = document.createElement('div');
    modal.id = 'youdrama-auth-modal';
    modal.className = 'fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4';
    modal.innerHTML =
      '<form id="youdrama-auth-form" class="w-full max-w-md bg-brand-card border border-brand-pink/40 rounded-2xl p-6 shadow-2xl space-y-4">' +
      '<div class="flex items-center justify-between"><div><p class="text-brand-pink text-xs font-bold tracking-widest">YOUDRAMA SECURE</p><h2 class="text-xl font-extrabold text-white">' + (needsSetup ? 'Aktivasi Admin Pertama' : 'Login Admin') + '</h2></div><button type="button" id="yd-auth-close" class="w-9 h-9 rounded-full bg-white/5 text-gray-300">✕</button></div>' +
      '<p class="text-xs text-gray-400">' + (needsSetup ? 'Buat akun pemilik pertama. Kode aktivasi hanya digunakan sekali.' : 'Masuk untuk mengelola katalog, episode, dan monetisasi.') + '</p>' +
      (needsSetup ? '<input id="yd-setup-token" type="password" autocomplete="off" required placeholder="Kode aktivasi satu kali" class="w-full bg-brand-black border border-white/15 rounded-xl px-4 py-3 text-sm text-white">' : '') +
      '<input id="yd-admin-email" type="email" autocomplete="username" required placeholder="Email admin" class="w-full bg-brand-black border border-white/15 rounded-xl px-4 py-3 text-sm text-white">' +
      '<input id="yd-admin-password" type="password" autocomplete="' + (needsSetup ? 'new-password' : 'current-password') + '" minlength="12" required placeholder="' + (needsSetup ? 'Password (minimal 12 karakter)' : 'Password') + '" class="w-full bg-brand-black border border-white/15 rounded-xl px-4 py-3 text-sm text-white">' +
      '<p id="yd-auth-error" class="hidden text-xs text-red-300"></p><button class="w-full py-3 rounded-xl bg-brand-pink hover:bg-brand-pinkDark text-white font-bold text-sm">' + (needsSetup ? 'Buat Akun Admin' : 'Masuk Dashboard') + '</button>' +
      '<p class="text-[10px] text-gray-500 text-center">Sesi HttpOnly • Password di-hash di server</p></form>';
    document.body.appendChild(modal);
    document.getElementById('yd-auth-close').onclick = function(){ modal.remove(); };
    document.getElementById('youdrama-auth-form').onsubmit = async function(event) {
      event.preventDefault();
      const errorEl = document.getElementById('yd-auth-error');
      const body = {
        email: document.getElementById('yd-admin-email').value.trim(),
        password: document.getElementById('yd-admin-password').value
      };
      if (needsSetup) body.token = document.getElementById('yd-setup-token').value;
      try {
        await api(needsSetup ? '/api/admin/bootstrap' : '/api/admin/login', { method: 'POST', body: JSON.stringify(body) });
        modal.remove();
        originalOpenAdmin();
        addAdminSourceFields(); addCatalogAdminSettings();
        await loadAdminCatalog();
        showToast('Login admin berhasil.', 'success');
      } catch (error) { errorEl.textContent = error.message; errorEl.classList.remove('hidden'); }
    };
  }

  async function loadAdminCatalog() {
    try {
      const result = await api('/api/admin/dramas');
      state.adminDramas = result.items || [];
      window.renderAdminDramaTable();
      syncAdminFields();
    } catch (error) { showToast(error.message, 'error'); }
  }

  window.openAdminDashboard = async function() {
    try {
      const status = await api('/api/admin/status');
      const session = await api('/api/admin/me');
      if (session.authenticated) {
        originalOpenAdmin();
        addAdminSourceFields(); addCatalogAdminSettings();
        await loadAdminCatalog();
      } else {
        if (status.needsSetup && !status.setupAvailable) showToast('Atur ADMIN_SETUP_TOKEN di Cloudflare Worker Secrets terlebih dahulu.', 'warning');
        showAdminAuth(status.needsSetup);
      }
    } catch (error) { showToast(error.message, 'error'); }
  };
  window.closeAdminDashboard = async function() { try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); } catch (_) {} originalCloseAdmin(); };

  window.adminAddDrama = async function() {
    const sourceType = (document.getElementById('adm-source-type') || {}).value || 'youtube';
    const sourceId = clean((document.getElementById('adm-new-id') || {}).value);
    const title = clean((document.getElementById('adm-new-title') || {}).value);
    const category = (document.getElementById('adm-new-cat') || {}).value || 'Drama China';
    const sourceUrl = (document.getElementById('adm-source-url') || {}).value.trim() || (sourceType === 'youtube' ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(sourceId) : '');
    const rights = !!(document.getElementById('adm-rights-confirm') || {}).checked;
    if (!sourceId || !title || !sourceUrl) return showToast('Lengkapi ID, judul, dan URL sumber.', 'warning');
    try {
      await api('/api/admin/dramas', { method: 'POST', body: JSON.stringify({
        title: title, category: category, source_type: sourceType,
        source_video_id: sourceType === 'youtube' ? sourceId : '',
        source_url: sourceUrl, poster_url: clean((document.getElementById('adm-poster-url') || {}).value), rights_status: rights ? 'verified' : 'pending',
        status: rights ? 'published' : 'draft'
      }) });
      document.getElementById('adm-new-id').value = '';
      document.getElementById('adm-new-title').value = '';
      document.getElementById('adm-source-url').value = ''; document.getElementById('adm-poster-url').value = '';
      document.getElementById('adm-rights-confirm').checked = false;
      await loadAdminCatalog(); await loadCatalog();
      showToast(rights ? 'Drama dipublikasikan.' : 'Drama disimpan sebagai draft.', 'success');
    } catch (error) { showToast(error.message, 'error'); }
  };

  async function openEpisodeManager(dramaId) {
    try {
      const result = await api('/api/admin/dramas/' + encodeURIComponent(dramaId) + '/episodes');
      const modal = document.createElement('div');
      modal.className = 'fixed inset-0 z-[115] bg-black/85 flex items-center justify-center p-3';
      modal.innerHTML = '<div class="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-brand-card border border-brand-pink/40 rounded-2xl p-5 space-y-4"><div class="flex justify-between items-center"><h3 class="font-bold text-white">Kelola Episode</h3><button id="yd-episode-close" class="text-gray-300">✕</button></div><div id="yd-episode-list" class="space-y-2"></div><form id="yd-episode-form" class="space-y-2 border-t border-white/10 pt-4"><input id="yd-episode-number" type="number" min="1" required placeholder="Nomor episode" class="w-full bg-brand-black border border-white/15 rounded-lg p-2 text-sm text-white"><input id="yd-episode-title" required placeholder="Judul episode" class="w-full bg-brand-black border border-white/15 rounded-lg p-2 text-sm text-white"><input id="yd-episode-url" type="url" required placeholder="URL video/embed HTTPS" class="w-full bg-brand-black border border-white/15 rounded-lg p-2 text-sm text-white"><label class="flex gap-2 text-xs text-gray-300"><input id="yd-episode-rights" type="checkbox"> Saya memiliki hak/izin tayang</label><button class="w-full bg-brand-pink rounded-lg p-2 text-white text-sm font-bold">Tambah Episode</button></form></div>';
      document.body.appendChild(modal);
      document.getElementById('yd-episode-close').onclick = function(){ modal.remove(); };
      const list = document.getElementById('yd-episode-list');
      list.innerHTML = (result.items || []).map(function(ep){
        return '<div class="flex justify-between gap-2 bg-brand-black rounded-lg p-2 text-xs"><span class="text-white">Ep ' + ep.episode_number + ' — ' + clean(ep.title) + ' <small class="text-gray-500">(' + clean(ep.status) + ')</small></span><button data-ep-delete="' + clean(ep.id) + '" class="text-red-300">Hapus</button></div>';
      }).join('') || '<p class="text-xs text-gray-400">Belum ada episode.</p>';
      list.querySelectorAll('[data-ep-delete]').forEach(function(btn){
        btn.onclick = async function(){
          if(!confirm('Hapus episode ini?')) return;
          await api('/api/admin/episodes/' + encodeURIComponent(btn.dataset.epDelete),{method:'DELETE'});
          modal.remove(); openEpisodeManager(dramaId);
        };
      });
      document.getElementById('yd-episode-form').onsubmit = async function(event){
        event.preventDefault();
        const number=Number(document.getElementById('yd-episode-number').value), title=document.getElementById('yd-episode-title').value.trim(), sourceUrl=document.getElementById('yd-episode-url').value.trim(), rights=document.getElementById('yd-episode-rights').checked;
        try {
          const videoId=extractYouTubeId(sourceUrl);
          if(!/^[A-Za-z0-9_-]{11}$/.test(videoId))throw new Error('Gunakan URL video YouTube yang valid.');
          await api('/api/admin/dramas/' + encodeURIComponent(dramaId) + '/episodes',{method:'POST',body:JSON.stringify({episode_number:number,title:title,source_url:'https://www.youtube.com/watch?v='+videoId,source_video_id:videoId,source_type:'youtube',rights_status:rights?'verified':'pending',status:rights?'published':'draft'})});
          modal.remove(); openEpisodeManager(dramaId); showToast('Episode berhasil ditambahkan.', 'success');
        } catch(error){ showToast(error.message,'error'); }
      };
    } catch(error){ showToast(error.message,'error'); }
  }

  window.renderAdminDramaTable = function() {
    const tbody=document.getElementById('admin-drama-table');
    if(!tbody) return;
    const items=state.adminDramas||[];
    tbody.innerHTML=items.map(function(d){
      return '<tr class="hover:bg-white/5"><td class="px-4 py-3"><div class="font-semibold text-white">'+clean(d.title)+'</div><div class="text-[10px] text-gray-500">'+clean(d.source_type)+' • '+clean(d.rights_status)+'</div></td>'+
      '<td class="px-4 py-3"><span class="text-[10px] text-brand-pinkLight">'+clean(d.category)+'</span></td><td class="px-4 py-3 hidden sm:table-cell text-[10px] text-gray-400">'+clean(d.status)+'</td>'+
      '<td class="px-4 py-3 text-right space-x-1"><button data-episodes="'+clean(d.id)+'" class="px-2 py-1 rounded bg-brand-pink/20 text-brand-pinkLight text-[10px]">Episode</button>'+
      (d.rights_status!=='verified'?'<button data-publish="'+clean(d.id)+'" class="px-2 py-1 rounded bg-emerald-600/20 text-emerald-300 text-[10px]">Verifikasi & Terbitkan</button>':'')+
      '<button data-delete="'+clean(d.id)+'" class="px-2 py-1 rounded bg-red-500/15 text-red-300 text-[10px]">Hapus</button></td></tr>';
    }).join('')||'<tr><td colspan="4" class="p-5 text-center text-gray-400">Belum ada data drama.</td></tr>';
    tbody.querySelectorAll('[data-episodes]').forEach(function(btn){btn.onclick=function(){openEpisodeManager(btn.dataset.episodes);};});
    tbody.querySelectorAll('[data-delete]').forEach(function(btn){
      btn.onclick=async function(){if(!confirm('Hapus drama ini beserta episode?'))return;try{await api('/api/admin/dramas/'+encodeURIComponent(btn.dataset.delete),{method:'DELETE'});await loadAdminCatalog();await loadCatalog();}catch(error){showToast(error.message,'error');}};
    });
    tbody.querySelectorAll('[data-publish]').forEach(function(btn){
      btn.onclick=async function(){if(!confirm('Konfirmasi bahwa kamu memiliki hak/izin tayang untuk video ini?'))return;try{await api('/api/admin/dramas/'+encodeURIComponent(btn.dataset.publish),{method:'PATCH',body:JSON.stringify({rights_status:'verified',status:'published'})});await loadAdminCatalog();await loadCatalog();}catch(error){showToast(error.message,'error');}};
    });
  };

  window.saveAdminAdSettings = async function() {
    const config = {
      enabled: document.getElementById('adm-ads-enabled').checked,
      berandaCount: Math.max(0, Math.min(10, Number(document.getElementById('adm-ads-beranda-count').value) || 0)),
      cuplikanFreq: Math.max(0, Math.min(20, Number(document.getElementById('adm-ads-cuplikan-freq').value) || 0)),
      customCode: ''
    };
    try {
      await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ adConfig: config }) });
      state.adConfig = config; renderBerandaGrid(); syncAdminFields(); showToast('Pengaturan iklan tersimpan.', 'success');
    } catch (error) { showToast(error.message, 'error'); }
  };


  async function loadCatalogAdminSettings(){
    try{
      const data=await api('/api/admin/settings/catalog'),c=data.catalogConfig||{},d=data.demoCatalogConfig||{};
      const host=document.getElementById('yd-catalog-settings');if(!host)return;
      host.querySelector('#yd-keywords').value=(c.keywords||[]).join('\n');
      host.querySelector('#yd-layout').value=c.layout||'grid';
      host.querySelector('#yd-target').value=c.target||1000;
      host.querySelectorAll('[data-source]').forEach(x=>x.checked=(c.sources||[]).includes(x.dataset.source));
      host.querySelector('#yd-demo-enabled').checked=d.enabled!==false;
      host.querySelector('#yd-demo-channels').value=(d.channels||[]).join('\n');
      host.querySelector('#yd-demo-limit').value=d.maxVideos||1000;
      host.querySelector('#yd-demo-count').textContent=(data.demoCatalogCount||0)+' video tersimpan';
    }catch(e){showToast(e.message,'error');}
  }
  window.saveCatalogAdminSettings=async function(){
    const host=document.getElementById('yd-catalog-settings');
    const cfg={keywords:host.querySelector('#yd-keywords').value.split(/\n|,/).map(x=>x.trim()).filter(Boolean),layout:host.querySelector('#yd-layout').value,target:Number(host.querySelector('#yd-target').value),sources:Array.from(host.querySelectorAll('[data-source]:checked')).map(x=>x.dataset.source)};
    const demoCatalogConfig={enabled:host.querySelector('#yd-demo-enabled').checked,channels:host.querySelector('#yd-demo-channels').value.split(/\n|,/).map(x=>x.trim()).filter(Boolean),maxVideos:Number(host.querySelector('#yd-demo-limit').value)||1000};
    try{await api('/api/admin/settings/catalog',{method:'PUT',body:JSON.stringify({catalogConfig:cfg,demoCatalogConfig})});state.searchQuery=cfg.keywords[0]||'Drama China Sub Indo';showToast('Pengaturan katalog tersimpan.','success');window.fetchDramasFromYouTube(state.searchQuery,true);}catch(e){showToast(e.message,'error');}
  };
  window.syncDemoCatalogFromChannels=async function(){
    const host=document.getElementById('yd-catalog-settings');if(!host)return;
    const channels=host.querySelector('#yd-demo-channels').value.split(/\n|,/).map(x=>x.trim()).filter(Boolean);
    const maxVideos=Number(host.querySelector('#yd-demo-limit').value)||1000;
    if(!channels.length){showToast('Masukkan URL/@handle channel Cici Drama dan Semesta Drama terlebih dahulu.','warning');return;}
    const button=host.querySelector('#yd-demo-sync');button.disabled=true;button.textContent='Mengimpor video channel...';
    try{const result=await api('/api/admin/catalog/sync-demo',{method:'POST',body:JSON.stringify({channels,maxVideos})});host.querySelector('#yd-demo-count').textContent=(result.count||0)+' video tersimpan';showToast('Katalog Demo diperbarui: '+(result.count||0)+' video.','success');}
    catch(e){showToast(e.message,'error');}
    finally{button.disabled=false;button.textContent='Sinkronkan Semua Video Channel';}
  };
  function addCatalogAdminSettings(){
    const section=document.getElementById('admin-view-settings');if(!section||document.getElementById('yd-catalog-settings'))return;
    const host=document.createElement('div');host.id='yd-catalog-settings';host.className='bg-brand-card border border-white/10 rounded-2xl p-5 space-y-4';
    host.innerHTML='<div><h3 class="font-bold text-white">Mesin Katalog Global</h3><p class="text-xs text-gray-400 mt-1">Kelola keyword pencarian, sumber video, dan tampilan beranda.</p></div><label class="block text-xs text-white">Keyword pencarian (satu per baris)<textarea id="yd-keywords" rows="4" class="mt-2 w-full bg-brand-black border border-white/15 rounded-xl p-3 text-sm text-white" placeholder="Drama China Sub Indo\nDrama China pendek full episode"></textarea></label><div class="grid sm:grid-cols-2 gap-3"><label class="text-xs text-white">Target katalog<input id="yd-target" type="number" min="100" max="1000" value="1000" class="mt-2 w-full bg-brand-black border border-white/15 rounded-xl p-3 text-white"></label><label class="text-xs text-white">Tampilan beranda<select id="yd-layout" class="mt-2 w-full bg-brand-black border border-white/15 rounded-xl p-3 text-white"><option value="grid">Grid</option><option value="carousel">Carousel</option><option value="list">List</option><option value="slider">Slider</option><option value="editorial">Editorial</option></select></label></div><div class="grid grid-cols-2 gap-2 text-xs text-gray-200"><label><input data-source="youtube" type="checkbox" checked> YouTube</label><label><input data-source="dailymotion" type="checkbox" checked> Dailymotion</label><label><input data-source="archive" type="checkbox" checked> Internet Archive</label></div><div class="border-t border-white/10 pt-4 space-y-3"><div class="flex items-center justify-between gap-2"><div><h3 class="font-bold text-white">Default Katalog Demo</h3><p class="text-[11px] text-gray-400 mt-1">Ditampilkan otomatis jika API gagal, kuota habis, atau pencarian kosong.</p></div><label class="text-xs text-white flex items-center gap-2"><input id="yd-demo-enabled" type="checkbox" checked> Aktif</label></div><label class="block text-xs text-white">Channel YouTube (satu URL atau @handle per baris)<textarea id="yd-demo-channels" rows="3" class="mt-2 w-full bg-brand-black border border-white/15 rounded-xl p-3 text-sm text-white" placeholder="URL channel Cici Drama\nURL channel Semesta Drama"></textarea></label><div class="grid sm:grid-cols-2 gap-3 items-end"><label class="text-xs text-white">Maksimal video<input id="yd-demo-limit" type="number" min="1" max="1000" value="1000" class="mt-2 w-full bg-brand-black border border-white/15 rounded-xl p-3 text-white"></label><div class="text-xs text-gray-300" id="yd-demo-count">0 video tersimpan</div></div><div class="flex flex-wrap gap-2"><button id="yd-demo-sync" onclick="syncDemoCatalogFromChannels()" class="px-4 py-2.5 rounded-xl bg-brand-pink text-white text-xs font-bold">Sinkronkan Semua Video Channel</button><button onclick="saveCatalogAdminSettings()" class="px-4 py-2.5 rounded-xl bg-white/10 text-white text-xs font-bold">Simpan Pengaturan</button></div><p class="text-[10px] text-amber-300">Hanya video publik yang mengizinkan pemutaran melalui embed YouTube yang disimpan.</p></div><button onclick="saveCatalogAdminSettings()" class="px-5 py-2.5 rounded-xl bg-brand-pink text-white text-xs font-bold">Simpan Pengaturan Katalog</button>';
    section.appendChild(host);loadCatalogAdminSettings();
  }

  window.syncAdminFields = function() {
    originalSyncAdminFields();
    const keyField = document.getElementById('adm-api-key');
    if (keyField) { keyField.value = 'Dikelola aman melalui Cloudflare Worker Secrets'; keyField.readOnly = true; }
  };
  window.saveAdminApiSettings = function() {
    const query = (document.getElementById('adm-api-query') || {}).value || 'Drama China Sub Indo Full Episode';
    state.searchQuery = query.trim();
    try { localStorage.setItem('yt_cdrama_query', state.searchQuery); } catch (_) {}
    showToast('Kata kunci tersimpan. API key dikelola melalui Cloudflare Worker Secrets.', 'success');
    fetchDramasFromYouTube(state.searchQuery);
  };
  window.resetAdminApiSettings = function() {
    const query = document.getElementById('adm-api-query');
    if (query) query.value = 'Drama China Sub Indo Full Episode';
    window.saveAdminApiSettings();
  };

  window.addEventListener('DOMContentLoaded', function() {
    if (!document.querySelector('link[rel=\"manifest\"]')) { const manifest = document.createElement('link'); manifest.rel = 'manifest'; manifest.href = '/manifest.webmanifest'; document.head.appendChild(manifest); }
    if (!document.querySelector('link[rel=\"icon\"]')) { const icon = document.createElement('link'); icon.rel = 'icon'; icon.href = '/icon.svg'; document.head.appendChild(icon); }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function(error){ console.warn('PWA service worker:', error); });
    const oldSearch = document.getElementById('search-input');
    if (oldSearch) {
      const search = oldSearch.cloneNode(true);
      oldSearch.replaceWith(search);
      let searchTimer;
      search.addEventListener('input', function(event) {
        clearTimeout(searchTimer);
        const value = event.target.value.trim();
        searchTimer = setTimeout(function() {
          if (value.length >= 2) window.fetchDramasFromYouTube(value);
          else loadCatalog();
        }, 450);
      });
    }
    api('/api/catalog-config').then(function(saved){
      const cfg=saved.catalogConfig||{};
      let hasLocalQuery=false;
      try{hasLocalQuery=!!localStorage.getItem('yt_cdrama_query');localStorage.removeItem('yd_home_layout');}catch(_){}
      state.searchQuery=hasLocalQuery?localStorage.getItem('yt_cdrama_query'):((cfg.keywords||[])[0]||'Drama China pendek Sub Indo');
      window.fetchDramasFromYouTube(state.searchQuery,true);
    }).catch(function(){
      try{state.searchQuery=localStorage.getItem('yt_cdrama_query')||'Drama China pendek Sub Indo';}catch(_){state.searchQuery='Drama China pendek Sub Indo';}
      window.fetchDramasFromYouTube(state.searchQuery,true);
    });
  });
})();