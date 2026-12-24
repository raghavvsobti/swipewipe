// Where the download buttons go. This is the only file to edit when a download address changes.
// A button takes part with data-download="<name>". Its href in the page is the backup when GitHub does not answer.
//   tag + file  the newest GitHub release whose tag and file name match (looked up on every visit)
//   page: true  open that release's page instead of the file
//   url         a fixed address, no lookup. Set it to pin a build or to move to a store.
window.APP_DOWNLOADS = {
  repo: 'raghavvsobti/swipewipe',
  links: {
    // The Android workflow pushes each build over the last one on the "apk" branch, so this address never changes.
    android: { url: 'https://github.com/raghavvsobti/swipewipe/raw/apk/SwipeWipe.apk' },
    // Two Mac files per release (Apple Silicon and Intel), so the button opens the release page.
    mac: { tag: /^desktop-v/, file: /\.dmg$/, page: true },
    windows: { tag: /^desktop-v/, file: /\.exe$/ },
    ios: { tag: /^ios-v/, file: /\.ipa$/ },
  },
};

(function () {
  var c = window.APP_DOWNLOADS;
  function each(key, fn) { document.querySelectorAll('[data-download="' + key + '"]').forEach(fn); }
  function set(key, url) { each(key, function (a) { a.href = url; }); }
  var lookup = Object.keys(c.links).filter(function (key) {
    if (c.links[key].url) set(key, c.links[key].url);
    return !c.links[key].url;
  });
  if (!lookup.length) return;
  fetch('https://api.github.com/repos/' + c.repo + '/releases?per_page=30', { headers: { Accept: 'application/vnd.github+json' } })
    .then(function (r) { if (!r.ok) throw new Error('GitHub ' + r.status); return r.json(); })
    .then(function (list) {
      list = list.filter(function (r) { return !r.draft; })
        .sort(function (a, b) { return Date.parse(b.published_at) - Date.parse(a.published_at); });
      lookup.forEach(function (key) {
        var want = c.links[key];
        for (var i = 0; i < list.length; i++) {
          var file = want.tag.test(list[i].tag_name) && list[i].assets.filter(function (x) { return want.file.test(x.name); })[0];
          if (!file) continue;
          var url = want.page ? list[i].html_url : file.browser_download_url;
          if (url.indexOf('https://github.com/' + c.repo + '/') !== 0) return;
          set(key, url);
          document.dispatchEvent(new CustomEvent('app-download', { detail: { key: key, url: url, tag: list[i].tag_name, mb: Math.round(file.size / 1e6) } }));
          return;
        }
      });
    })
    .catch(function () {}); // GitHub did not answer: every button keeps the address written in the page.
})();
