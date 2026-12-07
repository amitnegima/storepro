// Public, customer-facing details shared by the directory and entity pages.
// Use registry slugs as keys. Keep staff routes and private settings out of this file.
window.StoreProEntities = Object.freeze({
  'study-point-library': {
    aliases: ['study-point'],
    theme: 'study',
    motionLayout: 'room',
    name: 'The Study Point Library',
    category: 'Study library',
    city: 'Srinagar',
    address: 'Aithana Band Road, Daang Road, Srinagar, Uttarakhand 246174',
    description: 'A quiet reading room in Srinagar for exam preparation, daily study and uninterrupted work.',
    hero: 'assets/site/onboarding/study-library-cover.jpg',
    logo: 'logo-study-point-mark.svg',
    action: { label: 'Enroll now', page: 'enroll.html', note: 'Open 24 hours' },
    scenes: [
      {
        label: 'Reading room', title: 'Room to focus.',
        description: 'A quiet reading room in Srinagar for exam prep and everyday study.',
        tone: '#e7e9dc'
      },
      {
        label: 'Your seat', title: 'Find your spot.',
        description: 'See available seats and choose the one that works for you.',
        image: 'assets/site/directory/scenes/library-desk.webp', tone: '#eee4d2'
      },
      {
        label: 'Study hours', title: 'Make time to study.',
        description: 'Compare full-day and half-day shifts when you choose a membership.',
        image: 'assets/site/directory/scenes/library-evening.webp', tone: '#e1e6e9'
      }
    ],
    facts: [
      ['Hours', 'Open 24 hours'],
      ['Membership', 'Choose a plan and shift'],
      ['Seating', 'Select an available seat']
    ],
    sectionTitle: 'Find a study routine that fits',
    highlights: [
      ['A quiet place to focus', 'Settle in for reading, exam preparation or a long study session.'],
      ['Full-day and half-day shifts', 'Compare membership plans and available shifts when you enroll.'],
      ['Choose your seat', 'See which seats are available for your chosen shift before you submit your enrollment.']
    ]
  },
  'shri-balaji-fast-food-corner': {
    aliases: [],
    theme: 'food',
    motionLayout: 'showcase',
    name: 'Shri Balaji Fast Food Corner',
    category: 'Fast food',
    city: 'Gurugram',
    address: 'Shop No. 4, Surat Nagar Phase 1, Opp. Zara Aavaas, Gurugram 122001',
    description: 'Momos, noodles and street-food favourites in Surat Nagar. Browse the menu and build your order online.',
    hero: 'assets/retail/storefront/balaji-street-food.webp',
    fulfillment: ['delivery', 'pickup'],
    action: { label: 'Order now', page: 'fastfood.html', note: 'Delivery or pickup' },
    scenes: [
      {
        label: 'Street food', title: 'Surat Nagar favourites.',
        description: 'Explore the menu, from crisp fried momos to wok-tossed noodles.',
        subject: 'assets/site/directory/scenes/food-crispy-plate.webp', tone: '#fff4ed'
      },
      {
        label: 'Veg momos', title: 'Steamed veg momos.',
        description: 'Soft, pleated dumplings with a vegetable filling.',
        image: 'assets/site/directory/scenes/food-momos.webp',
        subject: 'assets/site/directory/scenes/food-steamed-plate.webp', tone: '#fff0e5'
      },
      {
        label: 'Hakka noodles', title: 'Hakka-style noodles.',
        description: 'Stir-fried noodles with vegetables. Browse the menu for more noodle dishes.',
        image: 'assets/site/directory/scenes/food-noodles.webp',
        subject: 'assets/site/directory/scenes/food-noodles-bowl.webp', tone: '#fff3de'
      }
    ],
    facts: [
      ['On the menu', 'Momos, noodles and more'],
      ['Order options', 'Delivery or pickup'],
      ['Delivery', 'Check your address at checkout']
    ],
    sectionTitle: 'From the menu',
    highlights: [
      ['Veg momos', 'Steamed vegetable dumplings.'],
      ['Hakka noodles', 'Stir-fried Hakka-style noodles.'],
      ['Chilli garlic noodles', 'Noodles tossed with chilli and garlic.']
    ]
  }
});

window.storeProEntitySlug = function (value) {
  const slug = String(value || '').trim().toLowerCase();
  const entities = window.StoreProEntities;
  return Object.hasOwn(entities, slug)
    ? slug
    : Object.keys(entities).find(key => entities[key].aliases.includes(slug)) || slug;
};

window.storeProCategoryType = function (value) {
  const type = String(value || '').trim().toLowerCase();
  const compact = type.replace(/[\s_-]+/g, '');
  if (/^(service|services|serviceprovider|serviceproviders)$/.test(compact)) return 'service';
  if (/^(person|communityperson|communityfigure)$/.test(compact)) return 'person';
  if (/^(meat(shops?|stores?)?|butcher(y|shops?)?|(?:fish|chicken|mutton|poultry|seafood)(shops?|stores?)?)$/.test(compact)) return 'meatshop';
  return type === 'libraryv2' ? 'library' : type || 'other';
};

window.StoreProCategoryHomepages = Object.freeze({
  meatshop: {
    theme: 'meat',
    hero: 'assets/site/directory/scenes/meat-counter.webp',
    action: { label: 'Browse products', page: 'meatshop.html' },
    scenes: [
      {
        label: 'At the counter', title: 'Shop the counter.',
        description: 'Browse the catalogue for available cuts, pack sizes and prices.',
        tone: '#F9EEF0'
      },
      {
        label: 'Your order', title: 'Plan your order.',
        description: 'Choose your items in the catalogue and check the available pickup or delivery options.',
        image: 'assets/site/directory/scenes/meat-order.webp', tone: '#F5E8E7'
      }
    ],
    sectionTitle: 'Before you order',
    highlights: [
      ['Cuts and pack sizes', 'Check each product for its available cuts, sizes and preparation options.'],
      ['Pickup and delivery', 'The storefront shows the options available for your order.']
    ]
  }
});
