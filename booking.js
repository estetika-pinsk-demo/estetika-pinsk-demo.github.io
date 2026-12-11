{
  const form = document.querySelector('#demo-form');
  const { service, doctor } = form.elements;
  const submit = form.querySelector('button[type="submit"]');
  const status = form.querySelector('.status');
  const slotStatus = document.querySelector('#slot-status');
  const retry = document.querySelector('#slot-retry');
  const doctorOptions = Array.from(doctor.options);
  const names = new Map(doctorOptions.map(option=>[option.value,option.text]));

  function bookingId() {
    if(typeof crypto.randomUUID==='function') return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;
    bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }
  const dayBox = document.querySelector('#slot-days');
  const timeBox = document.querySelector('#slot-times');
  const summary = document.querySelector('#slot-summary');
  const formatter = new Intl.DateTimeFormat('ru-BY', {dateStyle:'full', timeStyle:'short', timeZone:'Europe/Minsk'});
  const dateFormatter = new Intl.DateTimeFormat('ru-BY', {weekday:'short', month:'long', day:'numeric', timeZone:'Europe/Minsk'});
  const timeFormatter = new Intl.DateTimeFormat('ru-BY', {hour:'2-digit', minute:'2-digit', timeZone:'Europe/Minsk'});
  const dayKey = starts => new Date(starts + 3 * 3600000).toISOString().slice(0,10);
  const storageKey = 'estetika:booking:v1';
  const api = form.dataset.bookingApi ?? '';
  let visit;
  if(api) {
    try { visit=localStorage.getItem('estetika:visit:v1'); } catch {}
    if(!/^[a-f0-9-]{36}$/.test(visit ?? '')) {
      visit=bookingId();
      try { localStorage.setItem('estetika:visit:v1',visit); } catch {}
    }
  }
  function bookingFetch(path, options = {}) {
    if(!api) return fetch(path,options);
    const headers=new Headers(options.headers);
    if(path.startsWith('/api/requests')) headers.set('x-estetika-visit',visit);
    return fetch(api+path,{...options,headers,credentials:'omit'});
  }
  let version = 0;
  let active;
  let bookingKey;
  let bookingState;
  let sending = false;
  let selected;
  let slots = [];
  let day;

  function button(label,value,pressed,onClick) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.dataset.value = value;
    element.setAttribute('aria-pressed',String(pressed));
    element.addEventListener('click',onClick);
    return element;
  }
  function syncSubmit() {
    submit.disabled = !selected || sending;
    submit.textContent = sending ? 'Отправляем заявку…' : 'Отправить тестовую заявку';
  }
  function renderChoices() {
    const dates = [...new Map(slots.map(slot=>[dayKey(slot.starts),dateFormatter.format(slot.starts)]))];
    if(!dates.some(([value])=>value===day)) day = dates[0]?.[0];
    const times = slots.filter(item=>dayKey(item.starts)===day);
    dayBox.hidden = !dates.length;
    timeBox.hidden = !times.length;
    dayBox.querySelector('div').replaceChildren(...dates.map(([key,label])=>button(label,key,key===day,()=>{
      day=key;
      selected=null;
      renderChoices();
      dayBox.querySelector('[aria-pressed="true"]')?.focus();
    })));
    timeBox.querySelector('div').replaceChildren(...times.map(item=>{
      const time = timeFormatter.format(item.starts);
      return button(doctor.value ? time : time+' · '+names.get(item.doctor), item.id, selected?.id===item.id, ()=>{
        selected = item;
        renderChoices();
        timeBox.querySelector('[aria-pressed="true"]')?.focus();
      });
    }));
    summary.hidden = !selected;
    summary.textContent = selected ? names.get(selected.doctor)+' · '+formatter.format(selected.starts) : '';
    syncSubmit();
  }

  async function load(refreshDoctors, preferredDoctor) {
    const requestVersion = ++version;
    if(refreshDoctors) {
      const available=doctorOptions.filter(option=>!option.value || option.dataset.services.split('|').includes(service.value));
      doctor.replaceChildren(...available);
      doctor.value=available.some(option=>option.value===preferredDoctor) ? preferredDoctor : '';
    }
    retry.hidden = true;
    selected = null;
    slots = [];
    renderChoices();
    slotStatus.textContent = 'Проверяем свободное время…';
    const query = new URLSearchParams({service:service.value});
    if (doctor.value) query.set('doctor', doctor.value);
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),10000);
    try {
      const response = await bookingFetch('/api/slots?' + query,{signal:controller.signal});
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (requestVersion !== version) return;
      slots = data.slots.filter(s => !doctor.value || s.doctor === doctor.value);
      renderChoices();
      slotStatus.textContent = slots.length ? '' : 'Подходящего времени пока нет. Можно выбрать другого врача или позвонить в клинику.';
    } catch {
      if (requestVersion === version) {
        slotStatus.textContent = 'Расписание временно не загрузилось. Выбор врача доступен. Попробуйте обновить расписание.';
        retry.hidden = false;
      }
    } finally { clearTimeout(timeout); }
  }
  async function checkBooking() {
    const key=bookingKey;
    if(!key) return;
    try {
      const response=await bookingFetch('/api/requests/'+encodeURIComponent(key));
      if(key!==bookingKey) return;
      if(response.status===404){
        bookingKey=bookingState=null;
        try { localStorage.removeItem(storageKey); } catch {}
        return;
      }
      if(!response.ok) return;
      const booking=await response.json();
      if(key!==bookingKey) return;
      if(booking.state!==bookingState || !status.dataset.state) {
        bookingState=booking.state;
        status.dataset.state=bookingState;
        const details=booking.doctor+' · '+formatter.format(booking.starts)+' (Пинск).';
        const byState={
          pending:'Тестовая заявка №'+booking.id+' отправлена. '+details,
          accepted:'Тестовая заявка №'+booking.id+' отправлена. '+details+' Можно выбрать другое время для следующей заявки. При реальной записи детали визита согласуют по телефону.',
          rejected:'Выберите другое свободное время.',
          expired:'Срок ожидания истёк. Выберите другое свободное время.',
          completed:'Время тестового визита прошло.',
        };
        status.textContent=byState[bookingState]??'';
        if(['rejected','expired','completed'].includes(bookingState)) load(false);
      }
    } catch { /* Leave the last confirmed state visible during a network failure. */ }
    finally { syncSubmit(); }
  }
  function follow(key) {
    bookingKey=key;
    bookingState=null;
    delete status.dataset.state;
    try { localStorage.setItem(storageKey,key); } catch {}
    checkBooking();
  }
  service.addEventListener('change', () => load(true));
  doctor.addEventListener('change', () => load(false));
  retry.addEventListener('click', () => load(false));
  document.querySelectorAll('[data-service]').forEach(link => link.addEventListener('click', () => {
    service.value = link.dataset.service;
    load(true, link.dataset.doctor);
  }));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !selected || submit.disabled) return;
    const fields = {service:service.value, doctor:selected.doctor, slot:selected.id};
    const key = JSON.stringify(fields);
    if (active?.key !== key) active = {key, id:bookingId()};
    sending = service.disabled = doctor.disabled = true;
    syncSubmit();
    status.textContent = 'Отправляем заявку…';
    try {
      const response = await bookingFetch('/api/requests', {
        method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify({...fields, requestId:active.id}),
      });
      const result = await response.json();
      if (!response.ok) {
        status.textContent = result.error;
        if (response.status === 409) await load(false);
        return;
      }
      status.textContent = 'Тестовая заявка №' + result.id + ' отправлена.';
      follow(active.id);
      bookingState='accepted';
      active = null;
      await load(false);
    } catch {
      status.textContent = 'Не удалось получить ответ. Можно повторить отправку.';
    } finally {
      sending = service.disabled = doctor.disabled = false;
      syncSubmit();
    }
  });
  const preselect=new URLSearchParams(location.search);
  if([...service.options].some(option=>option.value===preselect.get('service'))) service.value=preselect.get('service');
  load(true,preselect.get('doctor'));
  try { const saved=localStorage.getItem(storageKey); if(saved) follow(saved); } catch {}
}
