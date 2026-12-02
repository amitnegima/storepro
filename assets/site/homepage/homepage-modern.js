(() => {
  const config = window.storeproHomepage;
  document.querySelectorAll('[data-config-href]').forEach(link => {
    link.href = config[link.dataset.configHref];
  });
  const heading = document.querySelector('h1');
  heading.replaceChildren();
  config.heroTitle.forEach((line, index) => {
    if (index) heading.append(document.createElement('br'));
    const text = document.createElement(index === 1 ? 'em' : 'span');
    text.textContent = line;
    heading.append(text);
  });
  document.querySelector('.lead').textContent = config.heroDescription;

  const showSolutions = config.showOtherBusinesses && config.solutions.length > 0;
  document.querySelector('#businesses').hidden = !showSolutions;
  document.querySelector('[data-solutions-nav]').hidden = !showSolutions;
  const solutions = document.querySelector('.business-list');
  solutions.replaceChildren();
  config.solutions.forEach(solution => {
    const link = document.createElement('a');
    link.href = solution.href;
    const copy = document.createElement('div');
    const name = document.createElement('strong');
    const description = document.createElement('span');
    name.textContent = solution.name;
    description.textContent = solution.description;
    copy.append(name, description);
    const arrow = document.createElement('span');
    arrow.textContent = '→';
    arrow.setAttribute('aria-hidden', 'true');
    link.append(copy, arrow);
    solutions.append(link);
  });

  const menu = document.querySelector('.menu-toggle');
  const navigation = document.querySelector('#main-navigation');
  menu.hidden = false;
  document.documentElement.classList.add('has-navigation');
  function closeMenu() {
    menu.setAttribute('aria-expanded', 'false');
    navigation.classList.remove('is-open');
  }
  menu.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(open));
    navigation.classList.toggle('is-open', open);
  });
  navigation.addEventListener('click', event => {
    if (event.target.closest('a')) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menu.focus();
    }
  });
})();
