{
  const form = document.querySelector('#demo-form');
  const { service, doctor } = form.elements;
  const submit = form.querySelector('button[type="submit"]');
  const status = form.querySelector('.status');
  const slotStatus = document.querySelector('#slot-status');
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
    if(!visit) {
      visit=crypto.randomUUID();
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
  let names = new Map();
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
    const alreadyBooked = ['pending','accepted'].includes(bookingState);
    submit.disabled = !selected || sending || alreadyBooked;
    submit.textContent = alreadyBooked ? 'Заявка уже отправлена' : 'Отправить тестовую заявку';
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
    selected = null;
    slots = [];
    renderChoices();
    slotStatus.textContent = 'Проверяем свободное время…';
    const query = new URLSearchParams({service:service.value});
    if (!refreshDoctors && doctor.value) query.set('doctor', doctor.value);
    try {
      const response = await bookingFetch('/api/slots?' + query);
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (requestVersion !== version) return;
      if (refreshDoctors) {
        doctor.replaceChildren(new Option('Любой врач',''),...data.doctors.map(d => new Option(d.name, d.id)));
        if (data.doctors.some(d => d.id === preferredDoctor)) doctor.value = preferredDoctor;
      }
      names = new Map(data.doctors.map(d=>[d.id,d.name]));
      slots = data.slots.filter(s => !doctor.value || s.doctor === doctor.value);
      renderChoices();
      slotStatus.textContent = slots.length ? '' : 'Подходящего времени пока нет. Можно выбрать другого врача или позвонить в клинику.';
    } catch {
      if (requestVersion === version) slotStatus.textContent = 'Не удалось загрузить расписание. Попробуйте выбрать услугу ещё раз.';
    }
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
          accepted:'Тестовая заявка №'+booking.id+' отправлена. '+details+' В этом браузере можно оставить одну активную заявку. При реальной записи детали визита согласуют по телефону.',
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
  document.querySelectorAll('[data-service]').forEach(link => link.addEventListener('click', () => {
    service.value = link.dataset.service;
    load(true, link.dataset.doctor);
  }));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !selected || submit.disabled) return;
    const fields = {service:service.value, doctor:selected.doctor, slot:selected.id};
    const key = JSON.stringify(fields);
    if (active?.key !== key) active = {key, id:crypto.randomUUID()};
    sending = submit.disabled = service.disabled = doctor.disabled = true;
    status.textContent = 'Отправляем заявку…';
    try {
      const response = await bookingFetch('/api/requests', {
        method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify({...fields, requestId:active.id}),
      });
      const result = await response.json();
      if (!response.ok) {
        status.textContent = result.error;
        if(result.requestId) follow(result.requestId);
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
