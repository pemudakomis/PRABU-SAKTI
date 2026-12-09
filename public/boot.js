(function () {
  var p = location.pathname || '/';
  if (p === '/admin' || p.indexOf('/admin/') === 0) return;
  window.__PRABU_BOOT__ = fetch('/api/seo?type=bootstrap')
    .then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    })
    .then(function (d) {
      if (d && Array.isArray(d.articles) && d.articles.length) {
        var h = null;
        var sizesAttr =
          '(min-width: 1280px) 728px, (min-width: 1024px) 58vw, calc(100vw - 2rem)';
        if (p === '/') {
          h =
            d.articles.find(function (a) {
              return a.isHeadline;
            }) ||
            d.articles.find(function (a) {
              return a.contentOrigin !== 'ORGANIZATION';
            }) ||
            d.articles[0];
        } else if (p.indexOf('/berita/') === 0) {
          var artSlug = decodeURIComponent(p.slice('/berita/'.length).replace(/\/+$/, ''));
          h = d.articles.find(function (a) {
            return a.slug === artSlug;
          });
          sizesAttr =
            '(min-width: 1280px) 780px, (min-width: 1024px) 64vw, calc(100vw - 2rem)';
        }
        var u = h && h.featuredImageUrl;
        if (u && /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(u)) {
          var m = u.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.*)$/i);
          if (
            m &&
            m[2] &&
            !/^(?:[^/]*,[^/]*\/|(?:w|h|c|f|q|g|ar|dpr|e|t|fl|bo|b|co|l|u|o|r|x|y|z|a)_[^/]+\/)/i.test(
              m[2]
            )
          ) {
            var l = document.createElement('link');
            l.rel = 'preload';
            l.as = 'image';
            l.fetchPriority = 'high';
            l.href = m[1] + 'f_auto,q_auto:good,c_limit,w_768/' + m[2];
            l.imageSrcset = [480, 720, 960, 1200]
              .map(function (w) {
                return m[1] + 'f_auto,q_auto:good,c_limit,w_' + w + '/' + m[2] + ' ' + w + 'w';
              })
              .join(', ');
            l.imageSizes = sizesAttr;
            document.head.appendChild(l);
          }
        }
      }
      return d;
    })
    .catch(function () {
      return null;
    });
})();
