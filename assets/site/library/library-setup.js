(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const form = byId('setup');
  const field = name => form.elements.namedItem(name);
  const value = name => field(name).value.trim();
  const yesNo = checked => checked ? 'yes' : 'no';
  const shifts = byId('shifts');
  const floors = byId('floors');
  const plans = byId('plans');
  let currentStep = 1;
  const baseSchedule = [['Morning', '6 AM - 2 PM'], ['Afternoon', '2 PM - 10 PM'], ['Night', '10 PM - 6 AM'], ['Shift 4', '']];
  const presets = {
    split: { name: 'Half-day + full-day', count: 2, full: true, hours: '6 AM - 10 PM', allDay: false, plans: [
      ['Monthly Half Day', 600, 30, 'S1|S2'], ['Monthly Full Day', 1000, 30, 'FULL']
    ] },
    full: { name: 'Full-day only', count: 1, full: false, hours: '7 AM - 9 PM', allDay: false, plans: [
      ['Monthly Membership', 1000, 30, 'S1']
    ] },
    extended: { name: 'Extended hours', count: 3, full: true, hours: 'Open 24 hours', allDay: true, plans: [
      ['Monthly Half Day', 600, 30, 'S1|S2'], ['Monthly Night', 700, 30, 'S3'], ['Monthly Full Day', 1500, 30, 'FULL']
    ] }
  };
  const enrollmentFields = [
    ['RequireStudentPhoto', 'Student photo'], ['RequireFatherName', 'Parent or guardian name'],
    ['RequireDOB', 'Date of birth'], ['RequireEmail', 'Email address'], ['RequireAadhar', 'Aadhaar']
  ];

  function control(container, caption, input) {
    const label = document.createElement('label');
    label.append(caption, input);
    container.append(label);
    return input;
  }

  function input(container, caption, options) {
    return control(container, caption, Object.assign(document.createElement('input'), options));
  }

  function option(select, text, value) {
    select.add(new Option(text, value));
  }

  function addRow(container, title, onRemove) {
    const row = document.createElement('fieldset');
    row.className = 'row';
    const legend = document.createElement('legend');
    legend.textContent = title;
    const fields = document.createElement('div');
    fields.className = 'fields';
    row.append(legend, fields);
    if (onRemove) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'secondary remove';
      remove.textContent = `Remove ${title.toLowerCase()}`;
      remove.addEventListener('click', () => {
        row.remove();
        onRemove();
      });
      row.append(remove);
    }
    container.append(row);
    return fields;
  }

  function addFloor() {
    const fields = addRow(floors, 'Additional floor', updatePreview);
    input(fields, 'Floor name', { value: `Floor ${floors.children.length + 1}`, maxLength: 50, required: true });
    input(fields, 'Seats', { type: 'number', min: 1, max: 500, value: 20, required: true });
    updatePreview();
  }

  function addPlan([name, price, days, schedule] = ['', 0, 30, '']) {
    const fields = addRow(plans, 'Plan', updatePreview);
    input(fields, 'Plan name', { value: name, maxLength: 80, required: true });
    input(fields, 'Price (₹)', { type: 'number', min: 0, max: 1000000, step: .01, value: price, required: true });
    input(fields, 'Duration in days', { type: 'number', min: 1, max: 3650, value: days, required: true });
    const select = control(fields, 'Available for', document.createElement('select'));
    populateSchedules(select, schedule);
  }

  function scheduleOptions() {
    const count = Number(value('shiftCount'));
    const options = [['All offered schedules', '']];
    const shiftCodes = [];
    Array.from(shifts.children).slice(0, count).forEach((row, index) => {
      const code = `S${index + 1}`;
      const label = row.querySelector('input').value.trim() || `Shift ${index + 1}`;
      shiftCodes.push(code);
      options.push([label, code]);
    });
    if (count > 1) options.push(['Any timed shift', shiftCodes.join('|')]);
    if (count > 2) options.push(['First two shifts', 'S1|S2']);
    if (field('fullDay').checked) options.push([value('fullLabel') || 'Full Day', 'FULL']);
    return options;
  }

  function populateSchedules(select, selected = select.value) {
    const options = scheduleOptions();
    select.replaceChildren();
    options.forEach(([label, code]) => option(select, label, code));
    if (!options.some(([, code]) => code === selected)) option(select, 'Select an available schedule', selected);
    select.value = selected;
  }

  function syncScheduleControls() {
    const count = Number(value('shiftCount'));
    Array.from(shifts.children).forEach((row, index) => {
      row.hidden = index >= count;
      row.disabled = row.hidden;
    });
    byId('full-details').hidden = !field('fullDay').checked;
    byId('full-details').querySelectorAll('input').forEach(input => { input.disabled = !field('fullDay').checked; });
    plans.querySelectorAll('select').forEach(select => populateSchedules(select));
  }

  function applyPreset() {
    const preset = presets[value('preset')];
    field('timing').value = preset.hours;
    field('openAllDay').checked = preset.allDay;
    field('shiftCount').value = preset.count;
    field('fullDay').checked = preset.full;
    field('fullLabel').value = 'Full Day';
    field('fullTime').value = preset.hours;
    plans.replaceChildren();
    Array.from(shifts.children).forEach((row, index) => {
      const [label, time] = row.querySelectorAll('input');
      [label.value, time.value] = baseSchedule[index];
      if (preset.count === 1 && index === 0) [label.value, time.value] = ['Full Day', preset.hours];
    });
    syncScheduleControls();
    preset.plans.forEach(addPlan);
    byId('preset-status').textContent = `${preset.name} is loaded. Review the example prices and hours.`;
    updatePreview();
  }

  function rowValues(container) {
    return Array.from(container.children, row => Array.from(row.querySelectorAll('input, select'), el => el.value.trim()));
  }

  function readSetup() {
    const count = Number(value('shiftCount'));
    return {
      shiftRows: rowValues(shifts).slice(0, count),
      floorRows: rowValues(floors),
      planRows: rowValues(plans),
      fullDay: field('fullDay').checked
    };
  }

  function updatePreview() {
    const { shiftRows, floorRows, planRows, fullDay } = readSetup();
    const capacity = Number(value('capacity')) + floorRows.reduce((sum, [, seats]) => sum + Number(seats), 0);
    byId('preview').style.setProperty('--preview-color', value('brandColor'));
    byId('library-name').textContent = value('shopName') || 'Your library';
    byId('library-location').textContent = [value('city'), field('openAllDay').checked ? 'Open 24 hours' : value('timing')].filter(Boolean).join(' · ');
    const summary = byId('summary');
    summary.replaceChildren();
    const counts = [['Physical seats', capacity], ['Floors', 1 + floorRows.length]];
    shiftRows.forEach(([label], index) => counts.push([label || `Shift ${index + 1}`, capacity]));
    if (fullDay) counts.push([value('fullLabel') || 'Full Day', capacity]);
    counts.forEach(([label, total]) => {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.textContent = label;
      detail.textContent = total;
      row.append(term, detail);
      summary.append(row);
    });
    byId('capacity-note').textContent = fullDay ? 'A full-day booking takes that seat out of every shift.' : 'Capacity shown before any bookings.';
    const list = byId('plan-preview');
    list.replaceChildren();
    const scheduleLabels = new Map(scheduleOptions().map(([label, code]) => [code, label]));
    planRows.forEach(([name, price, days, code]) => {
      const item = document.createElement('li');
      item.textContent = `${name || 'Untitled plan'} · ₹${price || '0'} · ${days || '—'} days · ${scheduleLabels.get(code) || 'Schedule needs review'}`;
      list.append(item);
    });
    byId('export-status').textContent = '';
    byId('download-result').textContent = '';
    updateSetupRequest();
  }

  function showStep(step, focus = true) {
    currentStep = step;
    document.querySelectorAll('[data-setup-step]').forEach(panel => {
      panel.hidden = Number(panel.dataset.setupStep) !== step;
    });
    document.querySelectorAll('[data-step-indicator]').forEach(item => {
      const number = Number(item.dataset.stepIndicator);
      item.classList.toggle('done', number < step);
      if (number === step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    byId('wizard-back').hidden = step === 1;
    byId('wizard-next').hidden = step === 3;
    byId('wizard-actions').dataset.step = String(step);
    byId('wizard-next').textContent = step === 2 ? 'Review & download →' : 'Continue →';
    byId('step-caption').textContent = `Step ${step} of 3`;
    byId('export-status').textContent = '';
    if (focus) document.querySelector(`[data-setup-step="${step}"] .step-title`).focus();
  }

  function validateFields(container) {
    field('shopName').setCustomValidity(value('shopName') ? '' : 'Enter your library name.');
    const invalid = Array.from(container.querySelectorAll('input, select, textarea')).find(input => input.willValidate && !input.validity.valid);
    if (!invalid) return true;
    const panel = invalid.closest('[data-setup-step]');
    if (panel) showStep(Number(panel.dataset.setupStep), false);
    let ancestor = invalid.parentElement;
    while (ancestor && ancestor !== form) {
      if (ancestor.tagName === 'DETAILS') ancestor.open = true;
      ancestor = ancestor.parentElement;
    }
    invalid.focus();
    invalid.reportValidity();
    return false;
  }

  function validatedSetup() {
    if (!validateFields(form)) return null;
    const setup = readSetup();
    const error = validate(setup);
    if (error) {
      showStep(2);
      byId('export-status').textContent = error;
      return null;
    }
    return setup;
  }

  function nextStep() {
    if (currentStep === 1 && validateFields(document.querySelector('[data-setup-step="1"]'))) showStep(2);
    else if (currentStep === 2 && validatedSetup()) showStep(3);
  }

  function updateSetupRequest() {
    const { shiftRows, floorRows, planRows } = readSetup();
    const totalSeats = Number(value('capacity')) + floorRows.reduce((sum, [, seats]) => sum + Number(seats), 0);
    const contact = window.storeproHomepage && window.storeproHomepage.contactUrl;
    const recipient = typeof contact === 'string' && contact.startsWith('mailto:') ? contact.split('?')[0] : 'mailto:amitnegimca@gmail.com';
    const body = [
      'Hello StorePro, please help connect my spreadsheet to online enrollment and the library dashboard.', '',
      `Library: ${value('shopName')}`, `City: ${value('city') || 'Not supplied'}`,
      `Contact phone: ${value('phone') || value('whatsapp') || 'Not supplied'}`,
      'Edition: Spreadsheet (free during early access)', `Seats: ${totalSeats} across ${1 + floorRows.length} floor(s)`,
      `Shifts: ${shiftRows.map(([name, hours]) => `${name} (${hours})`).join(', ')}`,
      `Full-day option: ${field('fullDay').checked ? 'Yes' : 'No'}`,
      `Plans: ${planRows.slice(0, 8).map(([name, price, days]) => `${name}: INR ${price} / ${days} days`).join('; ')}`,
      '', 'I can attach my downloaded starter workbook. Please let me know the next steps.'
    ].join('\n');
    byId('request-setup').href = `${recipient}?subject=${encodeURIComponent('Library setup — ' + (value('shopName') || 'My library'))}&body=${encodeURIComponent(body)}`;
  }

  function downloadWorkbook() {
    const setup = validatedSetup();
    if (!setup) return;
    const status = byId('export-status');
    try {
      if (!window.XLSX || !window.StoreProLibraryWorkbook) throw new Error('Workbook tools unavailable');
      const workbook = window.StoreProLibraryWorkbook.build({
        configRows: configRows(setup), productRows: productsRows(setup), includeSamples: field('includeSamples').checked
      });
      const slug = value('shopName').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'my-library';
      window.XLSX.writeFile(workbook, `${slug}-StorePro.xlsx`, { compression: true });
      status.textContent = '';
      byId('download-result').textContent = 'Download started. Open the Start Here tab in your workbook for the next steps.';
    } catch (error) {
      status.textContent = 'The workbook could not be generated. Try reloading, or download the individual CSV files below.';
    }
  }

  function validate({ shiftRows, floorRows, planRows, fullDay }) {
    const requiredText = [value('shopName'), value('floorName'), ...floorRows.map(([name]) => name), ...shiftRows.map(([label]) => label)];
    if (requiredText.some(text => !text)) return 'Enter a name for the library, each floor, and each active shift.';
    if (floorRows.some(([name]) => /[|~]/.test(name))) return 'Remove | and ~ from additional floor names.';
    if (!planRows.length || planRows.some(([name]) => !name)) return 'Add at least one named membership plan.';
    const names = planRows.map(([name]) => name.toLowerCase());
    if (new Set(names).size !== names.length) return 'Use a different name for each plan.';
    const validSchedules = new Set(scheduleOptions().map(([, code]) => code));
    if (planRows.some(([, , , code]) => !validSchedules.has(code))) return 'Choose an available schedule for each plan.';
    const offered = shiftRows.map((_, index) => `S${index + 1}`);
    if (fullDay) offered.push('FULL');
    if (offered.some(shift => !planRows.some(([, , , code]) => !code || code.split('|').includes(shift)))) return 'Add at least one plan for each offered schedule.';
    return '';
  }

  function configRows({ shiftRows, floorRows, fullDay }) {
    const rows = [
      ['Key', 'Value'], ['ShopType', 'Library'], ['ShopName', value('shopName')], ['City', value('city')],
      ['Address', value('address')], ['Phone', value('phone').replace(/\D/g, '')],
      ['WhatsApp', value('whatsapp').replace(/\D/g, '')], ['Currency', '₹'], ['BrandColor', value('brandColor')],
      ['Open24x7', yesNo(field('openAllDay').checked)], ['Timing', value('timing')],
      ['Floor1Name', value('floorName')], ['SeatCapacity', value('capacity')],
      ['SeatPrefix', value('seatPrefix').toUpperCase()], ['SeatGridCols', value('gridCols')],
      ['Floors', floorRows.map(([name, seats], index) => `${index + 2}~${name}~${seats}~0`).join('|')],
      ['EnableShifts', 'yes'], ['ShiftCount', shiftRows.length],
      ['EnableFullDay', yesNo(fullDay)], ['RequireApproval', yesNo(field('approval').checked)],
      ['EnrollPolicy', value('instructions')], ['ReminderEnabled', 'no']
    ];
    shiftRows.forEach(([label, hours], index) => rows.push([`Shift${index + 1}Label`, label], [`Shift${index + 1}Time`, hours]));
    if (fullDay) rows.push(['FullDayLabel', value('fullLabel') || 'Full Day'], ['FullDayTime', value('fullTime')]);
    enrollmentFields.forEach(([key]) => rows.push([key, value(key)]));
    return rows;
  }

  function productsRows({ planRows }) {
    return [
      ['name', 'category', 'price', 'unit', 'description', 'stock', 'duration', 'shift'],
      ...planRows.map(([name, price, days, code]) => [name, 'Plans', Number(price), `${days} days`, '', 'available', `${days} days`, code])
    ];
  }

  function download(filename, makeRows) {
    const setup = validatedSetup();
    if (!setup) return;
    const status = byId('export-status');
    const rows = makeRows(setup);
    if (rows.some(row => row.some(cell => /^[=+@-]/.test(String(cell).trim())))) {
      status.textContent = 'Remove leading =, +, @ or - from exported text fields.';
      return;
    }
    const csv = rows.map(row => row.map(cell => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv + '\r\n'], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = `Download started: ${filename}.`;
  }

  baseSchedule.forEach(([label, hours], index) => {
    const fields = addRow(shifts, `Shift ${index + 1}`);
    input(fields, 'Shift name', { value: label, maxLength: 50, required: true });
    input(fields, 'Hours', { value: hours, maxLength: 60, required: true });
  });
  enrollmentFields.forEach(([key, caption]) => {
    const select = control(byId('enrollment-fields'), caption, document.createElement('select'));
    select.name = key;
    option(select, 'Hidden', 'no');
    option(select, 'Optional', 'optional');
    option(select, 'Required', 'yes');
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    nextStep();
  });
  form.addEventListener('input', event => {
    if (event.target.name === 'shopName') field('shopName').setCustomValidity('');
    if (event.target.name === 'preset') {
      applyPreset();
      return;
    }
    if (event.target.name === 'shiftCount' || event.target.name === 'fullDay' || event.target.name === 'fullLabel' || shifts.contains(event.target)) syncScheduleControls();
    updatePreview();
  });
  byId('wizard-next').addEventListener('click', nextStep);
  byId('wizard-back').addEventListener('click', () => showStep(currentStep - 1));
  byId('download-workbook').addEventListener('click', downloadWorkbook);
  byId('add-floor').addEventListener('click', addFloor);
  byId('add-plan').addEventListener('click', () => {
    addPlan();
    updatePreview();
  });
  byId('download-config').addEventListener('click', () => download('Config.csv', configRows));
  byId('download-products').addEventListener('click', () => download('Products.csv', productsRows));
  applyPreset();
  showStep(1, false);
})();
