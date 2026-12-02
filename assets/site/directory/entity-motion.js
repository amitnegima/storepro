(() => {
  const pinMode = matchMedia('(min-height: 650px) and (prefers-reduced-motion: no-preference)');
  const clamp = value => Math.min(1, Math.max(0, value));

  function start(scenes, layout, hero) {
    const story = document.getElementById('entity-story');
    const stage = document.getElementById('entity-stage');
    const visual = document.getElementById('entity-visual');
    const title = document.getElementById('entity-scene-title');
    const description = document.getElementById('entity-scene-description');
    const controls = document.getElementById('entity-scene-links');
    const cover = document.getElementById('entity-hero-image');
    const icon = document.getElementById('entity-icon');
    const layers = [];
    let current = -1;
    let frame = 0;
    let lastProgress;

    function setScene(index) {
      if (current === index) return;
      if (current >= 0) {
        layers[current].removeAttribute('data-current');
        layers[current].setAttribute('data-exiting', '');
        controls.children[current].removeAttribute('aria-current');
      }
      current = index;
      const scene = scenes[index];
      layers[index].removeAttribute('data-exiting');
      layers[index].setAttribute('data-current', '');
      controls.children[index].setAttribute('aria-current', 'step');
      icon.hidden = !layers[index].hidden;
      story.style.setProperty('--scene-paper', scene.tone);
      title.textContent = scene.title;
      description.textContent = scene.description;
    }

    function paint() {
      frame = 0;
      if (!pinMode.matches) return;
      const travel = story.offsetHeight - stage.offsetHeight;
      const top = parseFloat(getComputedStyle(stage).top);
      const progress = clamp((top - story.getBoundingClientRect().top) / Math.max(1, travel));
      if (progress === lastProgress) return;
      lastProgress = progress;
      const position = progress * scenes.length;
      const index = Math.min(scenes.length - 1, Math.floor(position));
      const beat = position - index;
      const easedBeat = beat * beat * (3 - 2 * beat);
      setScene(index);
      controls.style.setProperty('--scene-progress', (.12 + beat * .88).toFixed(3));
      // The picture moves behind the fixed frame as the visitor advances the chapter.
      visual.style.setProperty('--scene-y', (-easedBeat * 3.2).toFixed(2) + '%');
      visual.style.setProperty('--scene-scale', (1.04 + easedBeat * .11).toFixed(3));
    }

    function schedule() {
      if (!frame && pinMode.matches) frame = requestAnimationFrame(paint);
    }

    scenes.forEach((scene, index) => {
      const photo = scene.image || hero;
      if (index === 0 && !scene.subject) {
        layers.push(cover);
      } else {
        const image = new Image();
        image.alt = '';
        image.hidden = true;
        image.decoding = 'async';
        image.fetchPriority = index === 0 ? 'high' : 'low';
        if (scene.subject) image.dataset.subject = '';
        image.addEventListener('load', () => {
          image.hidden = false;
          if (current === index) icon.hidden = true;
        });
        if (scene.subject) {
          image.addEventListener('error', () => {
            delete image.dataset.subject;
            image.src = photo;
          }, { once: true });
        }
        image.src = scene.subject || photo;
        visual.append(image);
        layers.push(image);
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-controls', 'entity-scene-copy');
      const preview = new Image();
      preview.alt = '';
      preview.decoding = 'async';
      preview.fetchPriority = 'low';
      preview.addEventListener('error', () => { preview.hidden = true; });
      preview.src = photo;
      const label = document.createElement('span');
      label.textContent = scene.label;
      button.append(preview, label);
      button.addEventListener('click', () => {
        if (current === index) return;
        if (!pinMode.matches) {
          setScene(index);
          return;
        }
        const travel = story.offsetHeight - stage.offsetHeight;
        const top = parseFloat(getComputedStyle(stage).top);
        const target = window.scrollY + story.getBoundingClientRect().top - top;
        const progress = index ? (index + .18) / scenes.length : 0;
        window.scrollTo({ top: target + travel * progress, behavior: 'auto' });
        lastProgress = undefined;
        schedule();
      });
      controls.append(button);
    });
    controls.addEventListener('keydown', event => {
      const index = Array.from(controls.children).indexOf(event.target);
      if (index < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const count = controls.children.length;
      const targets = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      const target = controls.children[targets[event.key]];
      target.focus({ preventScroll: true });
      target.click();
    });
    cover.addEventListener('load', () => { icon.hidden = !layers[current].hidden; });

    story.classList.add('entity-story');
    if (layout) story.dataset.layout = layout;
    document.getElementById('entity-scene-copy').hidden = false;
    document.getElementById('entity-scenes').hidden = false;
    setScene(0);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    pinMode.addEventListener('change', () => {
      lastProgress = undefined;
      visual.style.removeProperty('--scene-y');
      visual.style.removeProperty('--scene-scale');
      controls.style.removeProperty('--scene-progress');
      schedule();
    });
    schedule();
  }

  window.StoreProEntityMotion = { start };
})();
