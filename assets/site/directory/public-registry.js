(() => {
  const sheetId = '1U1T-OS6xx3xRRn2O7KoTw8NE6C-IwrQs6r88sACpejo';
  let pending;
  let requestId = 0;

  function parseDate(value) {
    if (!value) return null;
    const gviz = value.match(/^Date\((\d{4}),(\d+),(\d+)\)/);
    const local = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    const iso = value.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    const date = gviz ? new Date(+gviz[1], +gviz[2], +gviz[3])
      : local ? new Date(+local[3], +local[2] - 1, +local[1])
      : iso ? new Date(+iso[1], +iso[2] - 1, +iso[3])
      : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function parseListings(response) {
    if (!Array.isArray(response?.table?.cols) || !Array.isArray(response.table.rows)) {
      throw new Error('The StorePro registry is unavailable.');
    }
    const columns = response.table.cols.map(column => (column.label || '').toLowerCase().replace(/\s+/g, ''));
    return response.table.rows.flatMap(row => {
      const fields = Object.fromEntries(columns.map((name, i) => [name, String(row.c?.[i]?.v ?? '').trim()]));
      if (!fields.slug || /^(no|false|0|inactive)$/i.test(fields.active) || /^(no|false|0)$/i.test(fields.public)) return [];
      const slug = fields.slug.toLowerCase();
      const subdomain = (fields.subdomain || '').toLowerCase();
      const configSlug = [slug, subdomain].map(window.storeProEntitySlug)
        .find(key => Object.hasOwn(window.StoreProEntities, key));
      const config = configSlug ? window.StoreProEntities[configSlug] : null;
      const type = window.storeProCategoryType(fields.shoptype || fields.type || fields.category);
      const isCommunity = type === 'service' || type === 'person';
      const communityFeatured = isCommunity && /^(yes|true|1)$/i.test(fields.communityfeatured) && /^(yes|true|1)$/i.test(fields.public) && /^(yes|true|1)$/i.test(fields.publicconsent);
      const fallbackUrl = /^[a-z0-9-]+$/.test(subdomain)
        ? 'https://' + subdomain + '.storepro.in/'
        : (document.location?.protocol === 'file:' ? 'https://storepro.in/' : 'index.html') + '?store=' + encodeURIComponent(slug);
      const createdAt = parseDate(fields.createdat);
      const rating = Number(fields.rating);
      const reviewCount = Number(fields.reviewcount);
      const fulfillment = ['delivery', 'pickup'].filter(option => {
        const value = fields[option] || fields[option + 'available'];
        return value ? /^(yes|true|1)$/i.test(value) : config?.fulfillment?.includes(option);
      });

      return [{
        slug, subdomain, configSlug, type,
        publicPhone: isCommunity ? (fields.publicphone || '') : '',
        publicWhatsapp: isCommunity ? (fields.publicwhatsapp || '') : '',
        serviceArea: isCommunity ? (fields.servicearea || '') : '',
        communityFeatured, publicPhoto: communityFeatured ? (fields.publicphoto || '') : '',
        sheetId: /^[a-z0-9_-]+$/i.test(fields.sheetid || '') ? fields.sheetid : '',
        shop: fields.shopname || config?.name || fields.slug,
        city: fields.city || config?.city || '',
        address: fields.address || config?.address || '',
        logo: fields.logo || config?.logo || '',
        tagline: fields.tagline || config?.description || '',
        brandColor: fields.brandcolor || '',
        url: 'home.html?store=' + encodeURIComponent(slug) + (isCommunity ? '&view=details' : configSlug ? '' : '&view=business'),
        actionUrl: fields.url || fallbackUrl,
        verified: /^(yes|true)$/i.test(fields.verified),
        featured: /^(yes|true)$/i.test(fields.featured),
        isNew: Boolean(createdAt && createdAt.getTime() <= Date.now() && Date.now() - createdAt.getTime() < 14 * 86400000),
        acceptingOrders: !/^(no|false|0)$/i.test(fields.acceptingorders || ''),
        rating: rating > 0 && rating <= 5 ? rating : 0,
        reviewCount: Number.isSafeInteger(reviewCount) && reviewCount > 0 ? reviewCount : 0,
        fulfillment, createdAt
      }];
    });
  }

  function load() {
    if (pending) return pending;
    pending = querySheet(sheetId, 'Stores', 1).then(parseListings).catch(error => {
      pending = undefined;
      throw error;
    });
    return pending;
  }

  function querySheet(id, sheet, headers, query) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const callback = '__storeProPublicRegistry' + ++requestId;
      const timer = setTimeout(fail, 8000);

      function cleanUp() {
        clearTimeout(timer);
        script.remove();
        delete window[callback];
      }

      function fail() {
        cleanUp();
        reject(new Error('The StorePro registry is unavailable.'));
      }

      window[callback] = response => {
        cleanUp();
        if (Array.isArray(response?.table?.rows)) resolve(response);
        else reject(new Error('The public business information is unavailable.'));
      };
      script.onerror = fail;
      script.src = 'https://docs.google.com/spreadsheets/d/' + id
        + '/gviz/tq?tqx=out:json;responseHandler:' + callback + '&sheet=' + sheet + '&headers=' + headers
        + (query ? '&tq=' + encodeURIComponent(query) : '') + '&_t=' + Date.now();
      document.head.append(script);
    });
  }

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const publicKeys = /^(address|timing|open24x7|hours(mon|tue|wed|thu|fri|sat|sun)|phone|whatsapp|googlemapsurl|maplink|rating|ratingcount|review[1-5](name|stars|text|date))$/;

  async function loadShopName(listing) {
    if (!/^[a-z0-9_-]+$/i.test(listing?.sheetId || '')) return '';
    const response = await querySheet(listing.sheetId, 'Config', 0, "select A, B where lower(A) = 'shopname'");
    const row = response.table.rows.find(({ c }) => String(c?.[0]?.v ?? '').trim().toLowerCase() === 'shopname');
    return String(row?.c?.[1]?.v ?? '').trim();
  }

  async function loadDetails(listing) {
    if (!/^[a-z0-9_-]+$/i.test(listing?.sheetId || '')) return null;
    // The tenant sheet already has a customer-facing Config tab. Request only the display fields.
    const query = "select A, B where lower(A) matches '" + publicKeys.source + "'";
    const response = await querySheet(listing.sheetId, 'Config', 0, query);
    const fields = {};
    for (const row of response.table.rows) {
      const [keyCell, valueCell] = row.c || [];
      const key = String(keyCell?.v ?? '').trim().toLowerCase();
      if (!publicKeys.test(key)) continue;
      const numeric = /^(phone|whatsapp|rating(count)?|review[1-5]stars)$/.test(key);
      fields[key] = String((numeric ? valueCell?.v : valueCell?.f) ?? valueCell?.v ?? '').trim();
    }
    const reviews = [];
    for (let index = 1; index <= 5; index++) {
      const prefix = 'review' + index;
      const name = fields[prefix + 'name'];
      const text = fields[prefix + 'text'];
      const stars = Number(fields[prefix + 'stars']);
      if (!name || !text && !(stars >= 1 && stars <= 5)) continue;
      reviews.push({ name, text, stars: stars >= 1 && stars <= 5 ? stars : 0, date: fields[prefix + 'date'] });
    }
    const rating = Number(fields.rating);
    const count = Number(fields.ratingcount);
    return {
      reviews,
      rating: rating > 0 && rating <= 5 ? rating : listing.rating,
      reviewCount: rating > 0 && rating <= 5 ? (Number.isSafeInteger(count) && count > 0 ? count : 0) : listing.reviewCount,
      address: fields.address,
      timing: /^(yes|true|1)$/i.test(fields.open24x7 || '') ? 'Open 24 hours' : fields.timing,
      hours: days.flatMap(day => fields['hours' + day.toLowerCase()] ? [[day, fields['hours' + day.toLowerCase()]]] : []),
      phone: fields.phone,
      whatsapp: fields.whatsapp,
      maps: fields.maplink || fields.googlemapsurl,
      moreReviews: fields.googlemapsurl
    };
  }

  window.StoreProPublicRegistry = { load, loadDetails, loadShopName };
})();
