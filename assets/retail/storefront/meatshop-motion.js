(() => {
  const story = document.getElementById('meatStory');
  const stage = document.getElementById('meatStoryStage');
  const dock = document.getElementById('meatStoryDock');
  const steps = document.getElementById('meatStorySteps');
  const title = document.getElementById('meatStoryTitle');
  const description = document.getElementById('meatStoryDescription');
  const caption = document.getElementById('meatHeroCaption');
  const header = document.querySelector('.shop-meat .hdr');
  const frames = Array.from(story.querySelectorAll('.meat-story-frame'));
  const photos = frames.map(frame => frame.querySelector('img'));
  const firstPhoto = photos[0];
  const counterImage = firstPhoto.getAttribute('src');
  const motionPreference = matchMedia('(min-height: 680px) and (prefers-reduced-motion: no-preference)');
  const desktop = matchMedia('(min-width: 701px)');

  const sceneCopy = [
    {
      en: ['Counter', 'At the counter', 'Explore the shop’s categories, cuts and product details.'],
      hi: ['काउंटर', 'काउंटर पर', 'दुकान की श्रेणियाँ, कट और उत्पाद देखें।']
    },
    {
      en: ['Your cut', 'Pick your cut and weight', 'Choose a weight preset or enter the quantity you need.'],
      hi: ['आपका कट', 'कट और वज़न चुनें', 'दिया गया वज़न चुनें या अपनी ज़रूरत के हिसाब से भरें।']
    },
    {
      en: ['Your order', 'Plan your order', 'Review your cart and check the pickup and delivery options.'],
      hi: ['आपका ऑर्डर', 'अपना ऑर्डर तैयार करें', 'कार्ट देखें और पिकअप या डिलीवरी के विकल्प जाँचें।']
    }
  ];
  const sceneStops = [0, .50, .92];
  const clamp = number => Math.max(0, Math.min(1, number));
  const smooth = number => number * number * (3 - 2 * number);
  let active = -1;
  let top = 0;
  let pinned = false;
  let scrollMotion = false;
  let manualScroll = null;
  let raf = 0;
  let previous = -1;

  function updateCaption() {
    caption.hidden = active === 0 && firstPhoto.dataset.tenantImage === 'true';
    caption.textContent = document.documentElement.lang === 'hi' ? 'चित्र केवल उदाहरण हैं' : 'Illustrative imagery';
  }

  function updateCopy() {
    const language = document.documentElement.lang === 'hi' ? 'hi' : 'en';
    sceneCopy.forEach((scene, index) => {
      steps.children[index].lastElementChild.textContent = scene[language][0];
    });
    const [, heading, detail] = sceneCopy[Math.max(0, active)][language];
    title.textContent = heading;
    description.textContent = detail;
    updateCaption();
  }

  function setActive(index) {
    if (active === index) return;
    if (active >= 0) steps.children[active].removeAttribute('aria-current');
    active = index;
    steps.children[index].setAttribute('aria-current', 'step');
    updateCopy();
  }

  function showStatic(index) {
    setActive(index);
    for (let i = 0; i < frames.length; i++) {
      frames[i].style.opacity = i === index ? '1' : '0';
      frames[i].style.removeProperty('--shot-scale');
      frames[i].style.removeProperty('--shot-y');
    }
    frames[1].style.removeProperty('--tray-y');
    frames[1].style.removeProperty('--tray-tilt');
    steps.style.removeProperty('--story-completion');
  }

  function paint() {
    raf = 0;
    if (!scrollMotion) return;
    if (manualScroll !== null) {
      if (Math.abs(window.scrollY - manualScroll) < 32) return;
      manualScroll = null;
    }
    const availableScroll = document.documentElement.scrollHeight - window.innerHeight;
    const travel = pinned ? story.offsetHeight - stage.offsetHeight : Math.min(stage.offsetHeight * .58, availableScroll);
    const progress = clamp((top - story.getBoundingClientRect().top) / Math.max(1, travel));
    if (Math.abs(progress - previous) < .0001) return;
    previous = progress;

    // Keep each shot steady before blending to its neighbour. The tray moves
    // separately from the photographic scenes to give the change some depth.
    const position = progress * (frames.length - 1);
    const from = Math.min(frames.length - 2, Math.floor(position));
    const to = from + 1;
    const blend = smooth(clamp((position - from - .20) / .60));
    setActive(blend >= .5 ? to : from);
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const distance = Math.min(1, Math.abs(i - position));
      frame.style.opacity = i === to ? String(blend) : i === from && blend < 1 ? '1' : '0';
      frame.style.setProperty('--shot-scale', ((pinned ? 1.10 : 1.055) - .05 * distance).toFixed(3));
      frame.style.setProperty('--shot-y', ((i - position) * 1.6).toFixed(2) + '%');
    }
    frames[1].style.setProperty('--tray-y', ((1 - position) * 8).toFixed(2) + '%');
    frames[1].style.setProperty('--tray-tilt', ((position - 1) * 11 - 3).toFixed(2) + 'deg');
    steps.style.setProperty('--story-completion', String(clamp(progress * 3 - active) * .86 + .14));
  }

  function schedule() {
    if (scrollMotion && !raf) raf = requestAnimationFrame(paint);
  }

  function measure() {
    top = header.offsetHeight;
    story.style.setProperty('--meat-pin-top', top + 'px');
    const nextPinned = motionPreference.matches && !desktop.matches && stage.offsetHeight + top + 8 <= window.innerHeight;
    const nextMotion = nextPinned || (motionPreference.matches && desktop.matches);
    story.classList.toggle('is-meat-pinned', nextPinned);
    if (scrollMotion && !nextMotion) showStatic(active);
    if (pinned !== nextPinned || scrollMotion !== nextMotion) manualScroll = null;
    pinned = nextPinned;
    scrollMotion = nextMotion;
    previous = -1;
    schedule();
  }

  function select(index) {
    if (!pinned) {
      if (scrollMotion) manualScroll = window.scrollY;
      previous = -1;
      showStatic(index);
      return;
    }
    const travel = story.offsetHeight - stage.offsetHeight;
    const start = window.scrollY + story.getBoundingClientRect().top - top;
    window.scrollTo({ top: Math.max(0, start + travel * sceneStops[index]), behavior: 'auto' });
    previous = -1;
    schedule();
  }

  photos.forEach((photo, index) => {
    if (photo.dataset.src) {
      photo.decoding = 'async';
      photo.addEventListener('error', () => {
        frames[index].classList.remove('meat-story-frame-cut');
        photo.src = counterImage;
      }, { once: true });
      photo.src = photo.dataset.src;
    }
    frames[index].hidden = false;

    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-controls', 'meatStoryCopy');
    const thumb = document.createElement('img');
    thumb.alt = '';
    thumb.src = photo.src;
    thumb.addEventListener('error', () => { thumb.src = counterImage; }, { once: true });
    button.append(thumb, document.createElement('span'));
    button.addEventListener('click', () => select(index));
    steps.append(button);
  });

  steps.addEventListener('keydown', event => {
    const index = Array.from(steps.children).indexOf(event.target);
    if (index < 0 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const count = steps.children.length;
    const targets = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    const target = targets[event.key];
    steps.children[target].focus({ preventScroll: true });
    select(target);
  });

  document.addEventListener('meat:hero', () => {
    steps.querySelector('img').src = firstPhoto.src;
    updateCaption();
  });
  document.addEventListener('meat:language', updateCopy);
  story.classList.add('is-enhanced');
  dock.hidden = false;
  showStatic(0);
  measure();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', measure);
  motionPreference.addEventListener('change', measure);
  desktop.addEventListener('change', measure);
  const layout = new ResizeObserver(measure);
  layout.observe(stage);
  layout.observe(header);
})();
