(() => {
  if (window.storeProHomeSlug === undefined) return;
  const slug = window.storeProHomeSlug;
  const detailsView = window.storeProHomeView === 'details';
  const autoView = window.storeProHomeView === 'auto';
  const configSlug = window.storeProEntitySlug(slug);
  let config = Object.hasOwn(window.StoreProEntities, configSlug) ? window.StoreProEntities[configSlug] : null;
  const get = id => document.getElementById('entity-' + id);
  const directoryLinks = document.querySelectorAll('[data-directory]');
  const productionSubdomain = location.hostname.endsWith('.storepro.in') && location.hostname !== 'www.storepro.in';
  const localSubdomain = location.hostname.endsWith('.localhost');
  if (productionSubdomain || localSubdomain) {
    const directory = productionSubdomain ? 'https://storepro.in/' : location.protocol + '//localhost' + (location.port ? ':' + location.port : '') + '/';
    directoryLinks.forEach(link => {
      link.href = directory + (link.hash || '');
    });
  }

  const categories = {
    grocery: ['Grocery', 'Browse products', 'grocery'],
    pharmacy: ['Pharmacy', 'Browse products', 'pharmacy'],
    bakery: ['Bakery', 'Browse products', 'bakery'],
    meatshop: ['Meat shop', 'Browse products', 'meat'],
    hardware: ['Hardware', 'Browse products', 'hardware'],
    restaurant: ['Restaurant', 'View menu', 'restaurant'],
    fastfood: ['Fast food', 'View menu', 'fastfood'],
    cafe: ['Café', 'View menu', 'cafe'],
    dhaba: ['Dhaba', 'View menu', 'dhaba'],
    library: ['Study library', 'View membership', 'library'],
    study: ['Study space', 'View membership', 'library'],
    coaching: ['Coaching centre', 'Visit business', 'library'],
    salon: ['Salon', 'View services', 'other'],
    service: ['Service provider', 'Contact provider', 'hardware'],
    person: ['Community member', 'Contact', 'other']
  };

  function safeUrl(value, fromConfig = false) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      return ['http:', 'https:'].includes(url.protocol) ||
        (fromConfig && url.protocol === 'file:' && location.protocol === 'file:') ? url : null;
    } catch {
      return null;
    }
  }

  function node(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function openTenantHome() {
    location.replace('tenant-home.html' + location.search + location.hash);
  }

  function render(listing) {
    const type = config?.theme === 'study' ? 'library' : config?.theme === 'food' ? 'fastfood' : listing?.type;
    const presentation = config || (Object.hasOwn(window.StoreProCategoryHomepages, type) ? window.StoreProCategoryHomepages[type] : null);
    const [category, actionLabel, icon] = Object.hasOwn(categories, type)
      ? categories[type]
      : ['Local business', 'Visit business', 'other'];
    const name = config?.name || listing.shop;
    const city = config?.city || listing?.city;
    const address = config?.address || listing?.address;
    const description = config?.description || listing?.tagline;
    const action = (type === 'service' || type === 'person') ? null : safeUrl(presentation?.action?.page || listing?.actionUrl, Boolean(presentation?.action?.page));
    const logo = safeUrl(config?.logo || listing?.publicPhoto || listing?.logo, Boolean(config?.logo));
    const hero = safeUrl(presentation?.hero, true);

    if (action && presentation?.action && action.origin === location.origin) action.searchParams.set('store', listing?.slug || slug);
    document.title = name + (detailsView ? ' — Details & Reviews' : '') + ' | StorePro';
    if (description) document.querySelector('meta[name="description"]').content = description;
    document.body.dataset.entityTheme = presentation?.theme || 'default';
    get('name').textContent = name;
    get('category').textContent = [config?.category || category, city].filter(Boolean).join(' · ');
    get('summary').textContent = description || '';
    get('summary').hidden = !description;
    get('icon').querySelector('use').setAttribute('href', 'assets/site/business-icons.svg#' + icon);

    if (logo) {
      const image = get('logo');
      image.addEventListener('load', () => { image.hidden = false; });
      image.src = logo.href;
    }
    if (hero && !detailsView) {
      const image = get('hero-image');
      image.addEventListener('load', () => {
        image.hidden = false;
        get('icon').hidden = true;
      });
      image.src = hero.href;
    }

    document.querySelectorAll('[data-action]').forEach(link => {
      // A misconfigured URL pointing back to the current profile would strand the visitor.
      if (!action || action.href.split('#')[0] === location.href.split('#')[0]) return;
      if (link.classList.contains('entity-visit-action') && !presentation?.scenes?.length) return;
      link.href = action.href;
      link.textContent = presentation?.action?.label || actionLabel;
      link.hidden = false;
    });
    const actionNote = get('action-note');
    const orderOptions = listing?.fulfillment.map(option => option === 'delivery' ? 'Delivery' : 'Pickup').join(' or ');
    const note = presentation?.action?.note || (type === 'meatshop' ? orderOptions : '');
    if (note && !document.querySelector('.entity-intro [data-action]').hidden) {
      actionNote.textContent = note;
      actionNote.hidden = false;
    }

    const facts = config?.facts ? [...config.facts] : [];
    if ((type === 'service' || type === 'person') && listing?.serviceArea) facts.push(['Service area', listing.serviceArea]);
    if (!detailsView && listing?.rating) {
      const reviews = listing.reviewCount ? ' · ' + listing.reviewCount + (listing.reviewCount === 1 ? ' review' : ' reviews') : '';
      facts.push(['Rating', listing.rating.toFixed(1) + ' / 5' + reviews]);
    }
    if (!config && orderOptions) facts.push(['Order options', orderOptions]);
    const factList = get('facts');
    facts.forEach(([label, value]) => {
      const item = document.createElement('div');
      item.append(node('dt', label), node('dd', value));
      factList.append(item);
    });
    factList.hidden = !facts.length;

    if (presentation?.highlights?.length) {
      get('section-title').textContent = presentation.sectionTitle;
      presentation.highlights.forEach(([title, detail]) => {
        const item = document.createElement('div');
        item.append(node('h3', title), node('p', detail));
        get('highlight-list').append(item);
      });
      get('highlights').hidden = false;
    }
    if (address || city) {
      get('address').textContent = address || city;
      get('location').hidden = false;
      if (address) {
        const directions = get('directions');
        directions.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name + ' ' + address);
        directions.hidden = false;
      }
    }

    get('status').hidden = true;
    get('profile').hidden = false;
    if (detailsView) {
      document.body.dataset.entityView = 'details';
      get('story').hidden = true;
      get('info-hero').hidden = false;
      get('shop-home').href = 'home.html?store=' + encodeURIComponent(slug) + (presentation ? '' : '&view=business');
      get('info-name').textContent = name;
      get('info-category').textContent = get('category').textContent;
      get('info-summary').textContent = description || '';
      get('info-summary').hidden = !description;
      window.StoreProEntityDetails.start({ name, slug, listing, matches: config?.aliases || [] });
      return;
    }
    for (const link of document.querySelectorAll('[data-details-link]')) {
      link.href = 'home.html?store=' + encodeURIComponent(slug) + '&view=details';
      link.hidden = false;
    }
    if (hero && presentation?.scenes?.length > 1) {
      const scenes = !config && description
        ? presentation.scenes.map((scene, index) => index ? scene : { ...scene, description })
        : presentation.scenes;
      window.StoreProEntityMotion?.start(scenes, presentation.motionLayout, hero.href);
    }
  }

  async function load() {
    const message = get('status').querySelector('p');
    const retry = get('retry');
    retry.hidden = true;
    if (!/^[a-z0-9-]+$/.test(slug)) {
      if (autoView) return openTenantHome();
      message.textContent = 'Business not found. Explore StorePro to find a business.';
      return;
    }
    if (config) {
      render(null);
      return;
    }
    message.textContent = 'Loading business details…';
    try {
      const listings = await window.StoreProPublicRegistry.load();
      const listing = listings.find(entry => entry.slug === slug || entry.subdomain === slug);
      if (listing?.configSlug) config = window.StoreProEntities[listing.configSlug];
      if (autoView && !config && listing?.type !== 'meatshop') return openTenantHome();
      if (!listing) {
        message.textContent = 'Business not found. Explore StorePro to find another business.';
        return;
      }
      const shopName = listing.type === 'meatshop'
        ? await window.StoreProPublicRegistry.loadShopName(listing).catch(() => '')
        : '';
      render(shopName ? { ...listing, shop: shopName } : listing);
    } catch {
      if (autoView) return openTenantHome();
      message.textContent = 'Could not load this business. Check your connection and try again.';
      retry.hidden = false;
    }
  }

  get('retry').addEventListener('click', load);
  load();
})();
