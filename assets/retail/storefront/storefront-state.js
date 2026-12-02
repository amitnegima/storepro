/* Render a useful destination when a storefront link cannot open a tenant. */
(function () {
  function showStorefrontState({ title, message, retry = false, actions }) {
    const directory = location.hostname.endsWith('.storepro.in') ? 'https://storepro.in/' : '/';
    const page = document.createElement('main');
    page.className = 'storefront-state';
    page.setAttribute('aria-labelledby', 'storefront-state-title');

    const card = document.createElement('div');
    card.className = 'storefront-state-card';

    const mark = document.createElement('img');
    mark.src = '/assets/brand/storepro-public-mark.svg';
    mark.alt = '';
    mark.width = 48;
    mark.height = 48;

    const heading = document.createElement('h1');
    heading.id = 'storefront-state-title';
    heading.tabIndex = -1;
    heading.textContent = title;

    const copy = document.createElement('p');
    copy.textContent = message;

    const links = document.createElement('div');
    links.className = 'storefront-state-actions';
    if (retry) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Try again';
      button.addEventListener('click', () => location.reload());
      links.append(button);
    }
    for (const [label, href] of actions ?? [['Browse local businesses', directory]]) {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = label;
      links.append(link);
    }

    card.append(mark, heading, copy, links);
    page.append(card);
    document.querySelector('.storefront-state')?.remove();
    document.body.append(page);
    document.body.classList.add('storefront-state-visible');
    heading.focus({ preventScroll: true });
  }

  window.showStorefrontState = showStorefrontState;
})();
