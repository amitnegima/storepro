(() => {
  const get = id => document.getElementById('entity-' + id);
  const dayNames = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
  const ratings = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function link(id, href) {
    if (!href) return;
    const item = get(id);
    item.href = href;
    item.hidden = false;
  }

  function webUrl(value) {
    try {
      const url = new URL(value);
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function phoneDigits(value) {
    const digits = String(value || '').replace(/[+ ()-]/g, '');
    return /^\d{7,15}$/.test(digits) ? digits : '';
  }

  function displayRating(rating, count) {
    const message = get('rating');
    const parts = [];
    if (rating > 0) parts.push(ratings.format(rating) + ' out of 5');
    if (count > 0) parts.push(count.toLocaleString('en-IN') + (count === 1 ? ' review' : ' reviews'));
    message.textContent = parts.join(' · ');
    message.hidden = !parts.length;
  }

  function displayReviews(reviews) {
    const list = get('review-list');
    list.replaceChildren(...reviews.map(review => {
      const row = document.createElement('li');
      const heading = element('h3', review.name);
      heading.dir = 'auto';
      row.append(heading);
      const meta = [
        review.stars ? ratings.format(review.stars) + ' out of 5' : '',
        review.date
      ].filter(Boolean).join(' · ');
      if (meta) row.append(element('small', meta));
      if (review.text) {
        const quote = element('blockquote', review.text);
        quote.dir = 'auto';
        row.append(quote);
      }
      return row;
    }));
    list.hidden = !reviews.length;
  }

  function displayContact(info, name) {
    const hours = get('hours');
    hours.replaceChildren(...info.hours.map(([day, time]) => {
      const row = document.createElement('div');
      row.append(element('dt', dayNames[day]), element('dd', time));
      return row;
    }));
    hours.hidden = !info.hours.length;
    const timing = get('timing');
    timing.textContent = info.timing || '';
    timing.hidden = !info.timing;
    const phone = phoneDigits(info.phone);
    const whatsapp = phoneDigits(info.whatsapp);
    link('call', phone && 'tel:' + (String(info.phone).trim().startsWith('+') || phone.length > 10 ? '+' : '') + phone);
    link('whatsapp', whatsapp && 'https://wa.me/' + whatsapp);
    get('contact-panel').hidden = !info.hours.length && !info.timing && !phone && !whatsapp;

    const address = info.address;
    if (address) {
      get('address').textContent = address;
      get('location').hidden = false;
    }
    const directions = webUrl(info.maps) || (address
      ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name + ' ' + address) : '');
    if (directions) get('location').hidden = false;
    link('directions', directions);
  }

  function start({ name, slug, listing, matches }) {
    get('review-panel').hidden = false;
    if (['service', 'person'].includes(listing?.type)) get('call').textContent = 'Call provider';
    const status = get('review-status');
    const retry = get('review-retry');

    async function load() {
      status.textContent = 'Loading ratings and reviews…';
      retry.hidden = true;
      try {
        const shop = listing || (await window.StoreProPublicRegistry.load()).find(entry =>
          entry.configSlug === slug || entry.slug === slug || entry.subdomain === slug || matches.includes(entry.subdomain));
        displayRating(shop?.rating, shop?.reviewCount);
        const fallback = ['service', 'person'].includes(shop?.type) ? { hours: [], timing: '', phone: shop.publicPhone, whatsapp: shop.publicWhatsapp, address: shop.address } : null;
        if (fallback) displayContact(fallback, name);
        const info = await window.StoreProPublicRegistry.loadDetails(shop);
        if (info) {
          if (fallback) { info.phone = info.phone || fallback.phone; info.whatsapp = info.whatsapp || fallback.whatsapp; info.address = info.address || fallback.address; }
          displayRating(info.rating, info.reviewCount);
          displayReviews(info.reviews);
          displayContact(info, name);
          link('more-reviews', webUrl(info.moreReviews));
        }
        status.textContent = info?.reviews.length ? '' : 'No written reviews have been published here yet.';
      } catch {
        status.textContent = 'Additional shop information is temporarily unavailable.';
        retry.hidden = false;
      }
    }

    retry.addEventListener('click', load);
    load();
  }
  window.StoreProEntityDetails = { start };
})();
