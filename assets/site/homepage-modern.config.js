/* Public settings maintained by the site owner. */
window.storeproHomepage = {
  heroTitle: ['More time for', 'your community.', 'Less time on paperwork.'],
  heroDescription: 'Bring enrollments, seats, renewals, and fee tracking together in one simple place.',
  contactUrl: 'mailto:amitnegimca@gmail.com?subject=StorePro%20for%20my%20library',
  exampleUrl: 'https://study-point.storepro.in/enroll.html',
  defaultTheme: 'system', // 'light', 'dark', or 'system'
  accents: {}, // Optional per-theme UI overrides. The platform defaults are in assets/brand/tokens.css.
  motion: {
    enabled: true, // The device's reduced-motion preference always takes priority.
    entranceDuration: 560,
    stagger: 60,
    distance: 16,
    chartDuration: 700,
    interactionDuration: 180,
    themeDuration: 200
  },
  showOtherBusinesses: true,
  solutions: [
    { name: 'Study libraries', description: 'Start with a free spreadsheet workbook', href: 'library-setup.html' },
    { name: 'Grocery & local shops', description: 'Explore storefront signup', href: 'signup.html' },
    { name: 'Restaurants & cafés', description: 'Explore storefront signup', href: 'signup.html' },
    { name: 'Fast food & dhabas', description: 'Explore storefront signup', href: 'signup.html' },
    { name: 'Browse local shops', description: 'Find a store in the StorePro directory', href: 'index.html' }
  ]
};
