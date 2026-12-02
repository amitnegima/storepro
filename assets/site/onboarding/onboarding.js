(() => {
  'use strict';

  const form = document.querySelector('#onboarding-form');
  if (!form) return;

  const schemaVersion = 1;
  const storageKey = 'storepro:vendor-onboarding:v1';
  const maxPlans = 12;
  const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const planFields = ['name', 'price', 'duration'];
  const verticals = {
    studyLibrary: {
      steps: ['business', 'location', 'plans', 'review'],
      exportSetup: downloadLibraryWorkbook,
      example: {
        fields: {
          businessName: 'Study Point Library',
          slug: 'study-point-demo',
          description: 'A quiet study space with dedicated desks, reliable Wi-Fi and room to focus.',
          contactName: 'Demo Owner',
          phone: '+91 90000 00000',
          email: 'owner@example.com',
          address: '12 Example Road',
          city: 'Srinagar, Uttarakhand',
          openingTime: '06:00',
          closingTime: '22:00',
          seatCount: '40'
        },
        facilities: ['Wi-Fi', 'Power outlets', 'Drinking water'],
        plans: [
          { name: 'Day Pass', price: '75', duration: '1' },
          { name: 'Monthly Membership', price: '1000', duration: '30' }
        ]
      }
    }
  };
  const verticalId = form.dataset.vertical || 'studyLibrary';
  const vertical = verticals[verticalId];
  if (!vertical) return;

  const steps = vertical.steps;
  const panels = new Map(Array.from(form.querySelectorAll('[data-step-panel]'), panel => [panel.dataset.stepPanel, panel]));
  const nav = Array.from(document.querySelectorAll('[data-go-step]'));
  const planList = form.querySelector('[data-plan-list]');
  const planTemplate = form.querySelector('[data-plan-template]');
  const addPlanButton = form.querySelector('[data-action="add-plan"]');
  const fields = Array.from(form.querySelectorAll('input[name], textarea[name], select[name]')).filter(control => control.name !== 'facilities');
  const facilityFields = Array.from(form.querySelectorAll('[name="facilities"]'));
  const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 });

  let step = steps[0];
  let exported = false;
  let slugEdited = false;
  let isExample = false;

  const getField = name => form.elements.namedItem(name);
  const getValue = name => getField(name)?.value.trim() || '';
  const planRows = () => Array.from(planList.children);
  const planControls = (row, name) => row.querySelector(`[data-plan-field="${name}"]`);

  function setText(selector, value) {
    for (const node of document.querySelectorAll(selector)) {
      if (node.textContent !== value) node.textContent = value;
    }
  }

  function setHidden(selector, hidden) {
    for (const node of document.querySelectorAll(selector)) node.hidden = hidden;
  }

  function setStatus(message, state = '') {
    setHidden('[data-form-status]', !message);
    for (const node of document.querySelectorAll('[data-form-status]')) node.dataset.state = state;
    setText('[data-form-status]', message);
  }

  function readDraft() {
    return {
      schemaVersion,
      verticalId,
      step,
      exported,
      slugEdited,
      isExample,
      fields: Object.fromEntries(fields.map(field => [field.name, field.type === 'checkbox' ? field.checked : field.value])),
      facilities: facilityFields.filter(field => field.checked).map(field => field.value),
      plans: planRows().map(row => Object.fromEntries(planFields.map(name => [name, planControls(row, name).value])))
    };
  }

  function loadDraft() {
    try {
      const draft = JSON.parse(localStorage.getItem(storageKey));
      if (draft?.schemaVersion === schemaVersion && draft.verticalId === verticalId) return draft;
    } catch (error) {
      // The current form remains usable if browser storage is blocked or damaged.
    }
    return null;
  }

  function saveDraft() {
    const status = document.querySelector('[data-save-status]');
    try {
      localStorage.setItem(storageKey, JSON.stringify(readDraft()));
      if (status) status.dataset.state = 'saved';
      setText('[data-save-status]', 'Saved on this device');
      return true;
    } catch (error) {
      if (status) status.dataset.state = 'error';
      setText('[data-save-status]', 'Draft could not be saved');
      return false;
    }
  }

  function applyDraft(draft) {
    for (const field of fields) {
      const value = draft.fields?.[field.name];
      field.removeAttribute('aria-invalid');
      if (field.type === 'checkbox') field.checked = value === true;
      else field.value = typeof value === 'string' ? value : '';
    }
    for (const field of facilityFields) field.checked = Array.isArray(draft.facilities) && draft.facilities.includes(field.value);

    planList.replaceChildren();
    const plans = Array.isArray(draft.plans) && draft.plans.length ? draft.plans.slice(0, maxPlans) : [{}];
    for (const plan of plans) addPlan(plan);
    slugEdited = draft.slugEdited === true;
    isExample = draft.isExample === true;
    exported = draft.exported === true;
  }

  function addPlan(plan = {}) {
    const row = planTemplate.content.firstElementChild.cloneNode(true);
    for (const name of planFields) {
      const value = plan?.[name];
      const control = planControls(row, name);
      if (typeof value === 'string') control.value = value;
    }
    planList.append(row);
    updatePlanActions();
    return row;
  }

  function updatePlanActions() {
    const rows = planRows();
    rows.forEach((row, index) => {
      const remove = row.querySelector('[data-remove-plan]');
      remove.disabled = rows.length === 1;
      remove.setAttribute('aria-label', `Remove plan ${index + 1}`);
    });
    addPlanButton.disabled = rows.length >= maxPlans;
  }

  function isOpenAllDay() {
    return getField('openAllDay')?.checked === true;
  }

  function syncHours() {
    const allDay = isOpenAllDay();
    for (const name of ['openingTime', 'closingTime']) getField(name).disabled = allDay;
    setHidden('[data-hours-fields]', allDay);
  }

  function makeSlug(value) {
    return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
  }

  function validateStep(target) {
    const panel = panels.get(target);
    const businessName = getField('businessName');
    const slug = getField('slug');
    const phone = getField('phone');
    const close = getField('closingTime');
    businessName.setCustomValidity(getValue('businessName') ? '' : 'Enter your business name.');

    const slugValue = getValue('slug');
    const slugValid = slugPattern.test(slugValue) && slugValue === slug.value && slugValue.length <= 40;
    slug.setCustomValidity(slugValid ? '' : 'Use up to 40 lowercase letters or numbers separated by single hyphens.');
    const phoneValue = getValue('phone');
    const digits = phoneValue.replace(/\D/g, '');
    const phoneValid = /^\+?[\d\s()-]+$/.test(phoneValue) && digits.length >= 7 && digits.length <= 15;
    phone.setCustomValidity(phoneValid ? '' : 'Enter a phone number with 7 to 15 digits.');
    close.setCustomValidity(!isOpenAllDay() && close.value && close.value === getValue('openingTime')
      ? 'Choose different opening and closing times, or select Open 24 hours.' : '');

    for (const name of ['address', 'city']) {
      const field = getField(name);
      field.setCustomValidity(field.value && !getValue(name) ? 'Enter text in this field.' : '');
    }

    if (target === 'plans') {
      const names = new Set();
      for (const row of planRows()) {
        const field = planControls(row, 'name');
        const name = field.value.trim().toLowerCase();
        const message = !name ? 'Enter a name for this plan.' : names.has(name) ? 'Use a different name for each plan.' : '';
        field.setCustomValidity(message);
        names.add(name);
      }
    }

    return Array.from(panel.querySelectorAll('input, select, textarea')).find(control => control.willValidate && !control.validity.valid);
  }

  function updateProgress() {
    const complete = new Set(steps.slice(0, -1).filter(item => !validateStep(item)));
    if (exported && complete.size === steps.length - 1) complete.add('review');
    setText('[data-step-count]', `Step ${steps.indexOf(step) + 1} of ${steps.length}`);
    setText('[data-progress-label]', `${complete.size} of ${steps.length} complete`);
    for (const progress of document.querySelectorAll('[data-progress-value]')) {
      progress.max = steps.length;
      progress.value = complete.size;
    }
    for (const button of nav) {
      const target = button.dataset.goStep;
      button.dataset.complete = complete.has(target);
      button.classList.toggle('is-complete', complete.has(target));
      if (target === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      setText(`[data-step-status="${target}"]`, complete.has(target) ? 'Complete' : target === step ? 'In progress' : 'Pending');
    }
  }

  function hoursLabel() {
    if (isOpenAllDay()) return 'Open 24 hours';
    const start = getValue('openingTime');
    const end = getValue('closingTime');
    if (!start || !end) return '';
    return `${start}–${end}${end < start ? ' next day' : ''}`;
  }

  function selectedFacilities() {
    return facilityFields.filter(field => field.checked).map(field => field.value);
  }

  function filledPlans() {
    return planRows().map(row => Object.fromEntries(planFields.map(name => [name, planControls(row, name).value.trim()])));
  }

  function displayPlan(plan) {
    const details = [];
    if (plan.price !== '') details.push(currency.format(Number(plan.price)));
    if (plan.duration !== '') details.push(durationLabel(plan.duration));
    return details.join(' · ');
  }

  function durationLabel(value) {
    const days = Number(value);
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }

  function renderList(node, values, placeholder, render) {
    const children = values.map(value => {
      const item = document.createElement('li');
      render(item, value);
      return item;
    });
    if (!children.length) {
      const empty = document.createElement('li');
      empty.className = 'preview-empty';
      empty.textContent = placeholder;
      children.push(empty);
    }
    node.replaceChildren(...children);
  }

  function updatePreview() {
    const values = {
      businessName: getValue('businessName') || 'Your study library',
      description: getValue('description') || 'Your library description will appear here.',
      city: getValue('city') || 'Your location',
      address: getValue('address') || 'Your address',
      hours: hoursLabel() || 'Your opening hours',
      phone: getValue('phone') || 'Your contact number',
      seatCount: getValue('seatCount') ? `${getValue('seatCount')} seats` : 'Seat capacity',
      slug: getValue('slug') || 'your-library'
    };
    for (const [name, value] of Object.entries(values)) setText(`[data-preview="${name}"]`, value);
    for (const node of document.querySelectorAll('[data-preview-facilities]')) {
      renderList(node, selectedFacilities(), 'Your facilities', (item, facility) => { item.textContent = facility; });
    }
    for (const node of document.querySelectorAll('[data-preview-plans]')) {
      renderList(node, filledPlans().filter(plan => plan.name), 'Your membership plans', (item, plan) => {
        const name = document.createElement('strong');
        const details = document.createElement('span');
        name.textContent = plan.name;
        details.textContent = displayPlan(plan);
        item.append(name, details);
      });
    }
  }

  function updateReview() {
    const rows = [
      ['Business name', getValue('businessName')],
      ['Website slug', getValue('slug')],
      ['Location', [getValue('address'), getValue('city')].filter(Boolean).join(', ')],
      ['Public phone', getValue('phone')],
      ['Owner contact (private draft)', [getValue('contactName'), getValue('email')].filter(Boolean).join(' · ')],
      ['Hours', hoursLabel()],
      ['Seats', getValue('seatCount')],
      ['Plans', filledPlans().filter(plan => plan.name).map(plan => `${plan.name} (${displayPlan(plan)})`).join(', ')],
      ['Facilities', selectedFacilities().join(', ')]
    ];
    for (const summary of document.querySelectorAll('[data-review-summary]')) {
      summary.replaceChildren(...rows.filter(([, value]) => value).map(([label, value]) => {
        const row = document.createElement('div');
        const term = document.createElement('dt');
        const definition = document.createElement('dd');
        term.textContent = label;
        definition.textContent = value;
        row.append(term, definition);
        return row;
      }));
    }
  }

  function renderStep(target, focus = true) {
    step = target;
    for (const [name, panel] of panels) panel.hidden = name !== step;
    setHidden('[data-action="back"]', step === steps[0]);
    setHidden('[data-action="next"]', step === 'review');
    setHidden('[data-action="export"]', step !== 'review');
    setHidden('[data-example-note]', !isExample);
    if (step === 'review') updateReview();
    updateProgress();
    if (focus) panels.get(step).querySelector('h2').focus();
  }

  function showError(target, control) {
    renderStep(target, false);
    control.setAttribute('aria-invalid', 'true');
    setStatus(control.validationMessage, 'error');
    control.focus();
    control.reportValidity();
  }

  function verifyBefore(target) {
    for (const earlier of steps.slice(0, steps.indexOf(target))) {
      const invalid = validateStep(earlier);
      if (invalid) {
        showError(earlier, invalid);
        return false;
      }
    }
    return true;
  }

  function goTo(target) {
    if (!steps.includes(target) || target === step) return;
    setStatus('');
    if (steps.indexOf(target) > steps.indexOf(step) && !verifyBefore(target)) return;
    renderStep(target);
    saveDraft();
  }

  function hasDraftDetails() {
    const draft = readDraft();
    return Object.values(draft.fields).some(value => value === true || (typeof value === 'string' && value.trim()))
      || draft.facilities.length > 0
      || draft.plans.some(plan => Object.values(plan).some(value => value.trim()));
  }

  function useExample() {
    if (hasDraftDetails() && !window.confirm('Replace the details in this draft with the Study Point example?')) return;
    applyDraft({ ...vertical.example, isExample: true, slugEdited: true });
    syncHours();
    updatePreview();
    renderStep(steps[0]);
    saveDraft();
    setStatus('');
  }

  function clearExample() {
    if (!isExample || !window.confirm('Start a fresh draft and discard the current example details?')) return;
    applyDraft({});
    syncHours();
    updatePreview();
    renderStep(steps[0]);
    saveDraft();
    setStatus('Fresh draft started.');
  }

  function downloadLibraryWorkbook() {
    const timing = hoursLabel();
    const phone = getValue('phone').replace(/\D/g, '');
    const configRows = [
      ['Key', 'Value'], ['ShopType', 'Library'], ['ShopName', getValue('businessName')],
      ['Slug', getValue('slug')], ['About', getValue('description')], ['City', getValue('city')],
      ['Address', getValue('address')], ['Phone', phone], ['Currency', '₹'], ['BrandColor', '#2563eb'],
      ['Timing', timing], ['Open24x7', isOpenAllDay() ? 'yes' : 'no'],
      ['Floor1Name', 'Main Floor'], ['SeatCapacity', Number(getValue('seatCount'))],
      ['SeatPrefix', 'S'], ['SeatGridCols', 8], ['EnableShifts', 'yes'], ['ShiftCount', 1],
      ['Shift1Label', 'Full Day'], ['Shift1Time', timing], ['EnableFullDay', 'no'],
      ['RequireApproval', 'yes'], ['ReminderEnabled', 'no'], ['RequireStudentPhoto', 'no'],
      ['RequireFatherName', 'no'], ['RequireDOB', 'no'], ['RequireEmail', 'no'], ['RequireAadhar', 'no'],
      ...selectedFacilities().map((facility, index) => [`Chip${index + 1}`, facility])
    ];
    const productRows = [
      ['name', 'category', 'price', 'unit', 'description', 'stock', 'duration', 'shift'],
      ...filledPlans().map(plan => {
        const duration = durationLabel(plan.duration);
        return [plan.name, 'Plans', Number(plan.price), duration, '', 'available', duration, 'S1'];
      })
    ];
    const workbook = window.StoreProLibraryWorkbook.build({ configRows, productRows, includeSamples: false });
    window.XLSX.writeFile(workbook, `${getValue('slug')}-StorePro.xlsx`, { compression: true });
  }

  function exportSetup() {
    if (!verifyBefore('review')) return;
    if (isExample && !window.confirm('This draft uses the Study Point example. Download it as a sample workbook?')) return;
    try {
      vertical.exportSetup();
      exported = true;
      updateProgress();
      saveDraft();
      setStatus('Workbook download started. Open the Start Here tab for setup instructions.');
    } catch (error) {
      setStatus('The workbook could not be created. Reload this page and try again.', 'error');
    }
  }

  function changeDraft() {
    exported = false;
    setStatus('');
    updateProgress();
    for (const control of form.querySelectorAll('[aria-invalid="true"]')) {
      if (!control.willValidate || control.validity.valid) control.removeAttribute('aria-invalid');
    }
    updatePreview();
    saveDraft();
  }

  form.addEventListener('input', event => {
    const field = event.target;
    if (field.name === 'businessName' && !slugEdited) getField('slug').value = makeSlug(field.value);
    if (field.name === 'slug') slugEdited = Boolean(field.value.trim());
    syncHours();
    changeDraft();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    goTo(steps[steps.indexOf(step) + 1]);
  });

  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-go-step], [data-action], [data-remove-plan]');
    if (!trigger) return;
    if (trigger.hasAttribute('data-go-step')) {
      goTo(trigger.dataset.goStep);
      return;
    }
    if (trigger.hasAttribute('data-remove-plan')) {
      const row = trigger.closest('[data-plan-list] > *');
      if (planRows().length <= 1) return;
      const focusRow = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      updatePlanActions();
      planControls(focusRow, 'name').focus();
      changeDraft();
      return;
    }
    const actions = {
      next: () => {
        if (trigger.type !== 'submit') goTo(steps[steps.indexOf(step) + 1]);
      },
      back: () => goTo(steps[steps.indexOf(step) - 1]),
      demo: useExample,
      'clear-demo': clearExample,
      export: exportSetup,
      save: () => {
        if (saveDraft()) setStatus('Draft saved on this device.');
        else setStatus('Keep this tab open. Your browser did not save the draft.', 'error');
      },
      'add-plan': () => {
        if (planRows().length >= maxPlans) return;
        planControls(addPlan(), 'name').focus();
        changeDraft();
      }
    };
    if (Object.hasOwn(actions, trigger.dataset.action)) actions[trigger.dataset.action]();
  });

  const saved = loadDraft();
  applyDraft(saved || {});
  syncHours();
  updatePreview();
  let initialStep = steps[0];
  if (saved && steps.includes(saved.step)) {
    const earlier = steps.slice(0, steps.indexOf(saved.step));
    initialStep = earlier.find(item => validateStep(item)) || saved.step;
    setText('[data-save-status]', 'Saved on this device');
  }
  renderStep(initialStep, false);
})();
