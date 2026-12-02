(() => {
  const contact = document.querySelector('[data-contact-email]');
  if (contact) contact.href = window.storeproHomepage.contactUrl;

  const contents = document.querySelector('.info-toc');
  if (!contents) return;
  const list = contents.querySelector('ul');
  document.querySelectorAll('.info-policy section[id] > h2').forEach(heading => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '#' + heading.parentElement.id;
    link.textContent = heading.textContent;
    item.append(link);
    list.append(item);
  });
  contents.open = window.matchMedia('(min-width: 701px)').matches;
  contents.hidden = !list.childElementCount;
})();
