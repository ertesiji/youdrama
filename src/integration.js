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
  const categories = ['CEO & Romantis', 'Kerajaan & Wuxia', 'Balas Dendam', 'Sub Indo Full', 'Fantasi'];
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

  window.fetchDramasFromYouTube = async function(customQuery) {
    const query = customQuery || (document.getElementById('search-input') && document.getElementById('search-input').value) || 'Drama China pendek';
    const loading = document.getElementById('loading-grid');
    if (loading) loading.classList.remove('hidden');
    try {
      const result = await api('/api/youtube/search?q=' + encodeURIComponent(query));
      const items = (result.items || []).map(function(item, index) {
        return {
          id: clean(item.videoId), title: clean(item.title), category: categories[index % categories.length],
          episodes: 'YouTube', views: 'Hasil pencarian', thumbnail: item.thumbnail, desc: clean(item.description),
          source_type: 'youtube', source_url: 'https://www.youtube.com/watch?v=' + encodeURIComponent(item.videoId)
        };
      });
      if (items.length) state.dramas = items;
      renderAllViews();
      showToast('Hasil pencarian YouTube berhasil dimuat.', 'success');
    } catch (error) { showToast(error.message, 'warning'); await loadCatalog(); }
    finally { if (loading) loading.classList.add('hidden'); }
  };

  function addAdminSourceFields() {
    const grid = document.querySelector('#admin-view-dramas .grid');
    if (!grid || document.getElementById('adm-source-type')) return;
    grid.insertAdjacentHTML('beforeend',
      '<select id="adm-source-type" class="bg-brand-black border border-white/15 rounded-xl px-3 py-2 text-xs text-white"><option value="youtube">YouTube</option><option value="licensed_embed">Embed berlisensi</option><option value="external">Sumber eksternal berizin</option></select>' +
      '<input id="adm-source-url" type="url" placeholder="URL video/embed berizin" class="bg-brand-black border border-white/15 rounded-xl px-3 py-2 text-xs text-white">' +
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
        addAdminSourceFields();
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
        addAdminSourceFields();
        await loadAdminCatalog();
      } else {
        if (status.needsSetup && !status.setupAvailable) showToast('Atur ADMIN_SETUP_TOKEN di Cloudflare Worker Secrets terlebih dahulu.', 'warning');
        showAdminAuth(status.needsSetup);
      }
    } catch (error) { showToast(error.message, 'error'); }
  };
  window.closeAdminDashboard = function() { originalCloseAdmin(); };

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
        source_url: sourceUrl, rights_status: rights ? 'verified' : 'pending',
        status: rights ? 'published' : 'draft'
      }) });
      document.getElementById('adm-new-id').value = '';
      document.getElementById('adm-new-title').value = '';
      document.getElementById('adm-source-url').value = '';
      document.getElementById('adm-rights-confirm').checked = false;
      await loadAdminCatalog(); await loadCatalog();
      showToast(rights ? 'Drama dipublikasikan.' : 'Drama disimpan sebagai draft.', 'success');
    } catch (error) { showToast(error.message, 'error'); }
  };

  window.renderAdminDramaTable = function() {
    const tbody = document.getElementById('admin-drama-table');
    if (!tbody) return;
    const items = state.adminDramas || [];
    tbody.innerHTML = items.map(function(d) {
      return '<tr class="hover:bg-white/5"><td class="px-4 py-3"><div class="font-semibold text-white">' + clean(d.title) + '</div><div class="text-[10px] text-gray-500">' + clean(d.source_type) + ' • ' + clean(d.rights_status) + '</div></td>' +
      '<td class="px-4 py-3"><span class="text-[10px] text-brand-pinkLight">' + clean(d.category) + '</span></td><td class="px-4 py-3 hidden sm:table-cell text-[10px] text-gray-400">' + clean(d.status) + '</td>' +
      '<td class="px-4 py-3 text-right space-x-1">' + (d.rights_status !== 'verified' ? '<button data-publish="' + clean(d.id) + '" class="px-2 py-1 rounded bg-emerald-600/20 text-emerald-300 text-[10px]">Verifikasi & Terbitkan</button>' : '') +
      '<button data-delete="' + clean(d.id) + '" class="px-2 py-1 rounded bg-red-500/15 text-red-300 text-[10px]">Hapus</button></td></tr>';
    }).join('') || '<tr><td colspan="4" class="p-5 text-center text-gray-400">Belum ada data drama.</td></tr>';
    tbody.querySelectorAll('[data-delete]').forEach(function(button) {
      button.onclick = async function() {
        if (!confirm('Hapus drama ini beserta episode?')) return;
        try { await api('/api/admin/dramas/' + encodeURIComponent(button.dataset.delete), { method: 'DELETE' }); await loadAdminCatalog(); await loadCatalog(); }
        catch (error) { showToast(error.message, 'error'); }
      };
    });
    tbody.querySelectorAll('[data-publish]').forEach(function(button) {
      button.onclick = async function() {
        if (!confirm('Konfirmasi bahwa kamu memiliki hak/izin tayang untuk video ini?')) return;
        try { await api('/api/admin/dramas/' + encodeURIComponent(button.dataset.publish), { method: 'PATCH', body: JSON.stringify({ rights_status: 'verified', status: 'published' }) }); await loadAdminCatalog(); await loadCatalog(); }
        catch (error) { showToast(error.message, 'error'); }
      };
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

  window.addEventListener('DOMContentLoaded', function() {
    if (!document.querySelector('link[rel=\"manifest\"]')) { const manifest = document.createElement('link'); manifest.rel = 'manifest'; manifest.href = '/manifest.webmanifest'; document.head.appendChild(manifest); }
    if (!document.querySelector('link[rel=\"icon\"]')) { const icon = document.createElement('link'); icon.rel = 'icon'; icon.href = '/icon.svg'; document.head.appendChild(icon); }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function(error){ console.warn('PWA service worker:', error); });
    loadCatalog();
  });
})();