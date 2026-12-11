const demoSlotTimes = function demoSlotTimes(now) {
  const minute=60_000, day=1440*minute, minsk=180*minute;
  const first=Math.floor((now+minsk)/day)*day;
  const times=[];
  for(let i=0;i<7;i++) {
    const date=first+i*day;
    const weekday=new Date(date).getUTCDay();
    if(weekday===0) continue;
    for(const offset of weekday===6 ? [630,780] : [630,780,900]) {
      const time=date-minsk+offset*minute;
      if(time>now) times.push(time);
    }
  }
  return times;
};
{
  const form = document.querySelector('#demo-form');
  const { service, doctor } = form.elements;
  const submit = form.querySelector('button[type="submit"]');
  const status = form.querySelector('.status');
  const slotStatus = document.querySelector('#slot-status');
  const dayBox = document.querySelector('#slot-days');
  const timeBox = document.querySelector('#slot-times');
  const summary = document.querySelector('#slot-summary');
  const doctorOptions = Array.from(doctor.options);
  const names = new Map(doctorOptions.map(option=>[option.value,option.text]));
  const formatter = new Intl.DateTimeFormat('ru-BY', {dateStyle:'full', timeStyle:'short', timeZone:'Europe/Minsk'});
  const dateFormatter = new Intl.DateTimeFormat('ru-BY', {weekday:'short', month:'long', day:'numeric', timeZone:'Europe/Minsk'});
  const timeFormatter = new Intl.DateTimeFormat('ru-BY', {hour:'2-digit', minute:'2-digit', timeZone:'Europe/Minsk'});
  const dayKey = starts => new Date(starts + 3 * 3600000).toISOString().slice(0,10);
  const sameSlot = (a,b) => a && b && a.doctor===b.doctor && a.starts===b.starts;
  const storageKey = 'estetika:booking:v1';
  const nativeKey = 'estetika:submit:v1';
  const api = form.dataset.bookingApi ?? '';
  let visit, selected, active, day, refreshTimer;
  let slots = [];
  let version = 0;
  let sending = false;
  let formNearby = false;

  function bookingId() {
    if(typeof crypto.randomUUID==='function') return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;
    bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }
  if(api) {
    try { visit=localStorage.getItem('estetika:visit:v1'); } catch {}
    if(!/^[a-f0-9-]{36}$/.test(visit ?? '')) {
      visit=bookingId();
      try { localStorage.setItem('estetika:visit:v1',visit); } catch {}
    }
  }

  async function bookingFetch(path,options={}) {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8000);
    const headers=new Headers(options.headers);
    if(api && path.startsWith('/api/requests')) headers.set('x-estetika-visit',visit);
    try {
      return await fetch(api+path,{...options,headers,signal:controller.signal,...(api ? {credentials:'omit'} : {})});
    } finally { clearTimeout(timeout); }
  }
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
      return button(doctor.value ? time : time+' · '+names.get(item.doctor), item.id ?? item.doctor+':'+item.starts, Boolean(sameSlot(selected,item)), ()=>{
        selected = item;
        renderChoices();
        timeBox.querySelector('[aria-pressed="true"]')?.focus();
      });
    }));
    summary.hidden = !selected;
    summary.textContent = selected ? names.get(selected.doctor)+' · '+formatter.format(selected.starts) : '';
    syncSubmit();
  }
  function provisionalSlots() {
    const doctors=doctor.value ? [doctor.value] : Array.from(doctor.options).map(option=>option.value).filter(Boolean);
    return demoSlotTimes(Date.now()).flatMap(starts=>doctors.map(doctor=>({doctor,starts})));
  }
  function queueRefresh(delay) {
    clearTimeout(refreshTimer);
    if(!document.hidden && formNearby) refreshTimer=setTimeout(()=>refreshSchedule(),delay);
  }
  async function refreshSchedule() {
    if(sending) return queueRefresh(4000);
    const requestVersion = ++version;
    const query = new URLSearchParams({service:service.value});
    if (doctor.value) query.set('doctor', doctor.value);
    try {
      const response = await bookingFetch('/api/slots?' + query);
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (requestVersion !== version) return;
      const chosen=selected;
      slots=data.slots;
      selected=slots.find(item=>sameSlot(item,chosen));
      renderChoices();
      slotStatus.textContent = chosen && !selected
        ? 'Выбранное время уже занято или прошло. Выберите другое свободное время.'
        : slots.length ? '' : 'Свободного времени пока нет. Расписание обновится автоматически.';
      queueRefresh(18000);
    } catch {
      if(requestVersion!==version) return;
      slotStatus.textContent = 'Показано деморасписание. Проверим, свободно ли время, при отправке заявки.';
      queueRefresh(6500);
    }
  }
  function load(refreshDoctors, preferredDoctor) {
    if(refreshDoctors) {
      const available=doctorOptions.filter(option=>!option.value || option.dataset.services.split('|').includes(service.value));
      doctor.replaceChildren(...available);
      doctor.value=available.some(option=>option.value===preferredDoctor) ? preferredDoctor : '';
    }
    selected = null;
    slots=provisionalSlots();
    slotStatus.textContent = 'Сверяем свободное время…';
    renderChoices();
    refreshSchedule();
  }

  function showSaved(id,key,details='') {
    status.dataset.state='accepted';
    status.textContent='Тестовая заявка №'+id+' отправлена.'+(details ? ' '+details : '')+' Можно выбрать другое время для следующей заявки.';
    try { localStorage.setItem(storageKey,key); } catch {}
  }
  async function restoreBooking(key) {
    if(!key) return;
    try {
      const response=await bookingFetch('/api/requests/'+encodeURIComponent(key));
      if(!response.ok || sending || status.textContent) return;
      const booking=await response.json();
      if(booking.state==='accepted') showSaved(booking.id,key,booking.doctor+' · '+formatter.format(booking.starts)+' (Пинск).');
    } catch {}
  }
  function nativeSubmit(fields,requestId) {
    try { sessionStorage.setItem(nativeKey,requestId); } catch {}
    const fallback=document.createElement('form');
    fallback.hidden=true;
    fallback.method='post';
    fallback.action=api+'/api/booking-form';
    for(const [name,value] of Object.entries({...fields,requestId,visit})) {
      const input=document.createElement('input');
      input.type='hidden';
      input.name=name;
      input.value=value;
      fallback.append(input);
    }
    document.body.append(fallback);
    fallback.submit();
  }

  service.addEventListener('change', () => load(true));
  doctor.addEventListener('change', () => load(false));
  document.querySelectorAll('[data-service]').forEach(link => link.addEventListener('click', () => {
    service.value = link.dataset.service;
    load(true,link.dataset.doctor);
  }));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(sending || !selected || submit.disabled) return;
    const chosen=selected;
    const fields={service:service.value,doctor:chosen.doctor,starts:chosen.starts};
    const key=JSON.stringify(fields);
    if(active?.key!==key) active={key,id:bookingId()};
    sending=service.disabled=doctor.disabled=true;
    delete status.dataset.state;
    syncSubmit();
    status.textContent='Отправляем заявку…';
    let navigating=false;
    try {
      const response=await bookingFetch('/api/requests',{
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...fields,requestId:active.id}),
      });
      const result=await response.json();
      if(!response.ok) {
        status.textContent=result.error ?? 'Не удалось сохранить заявку. Попробуйте ещё раз.';
        if(response.status===409) {
          slots=slots.filter(item=>!sameSlot(item,chosen));
          selected=null;
          renderChoices();
        }
        return;
      }
      showSaved(result.id,active.id,names.get(chosen.doctor)+' · '+formatter.format(chosen.starts)+' (Пинск).');
      active=null;
      slots=slots.filter(item=>!sameSlot(item,chosen));
      selected=null;
      renderChoices();
    } catch {
      if(api) {
        status.textContent='Повторяем отправку…';
        nativeSubmit(fields,active.id);
        navigating=true;
      } else {
        status.textContent='Не удалось получить ответ. Можно повторить отправку.';
      }
    } finally {
      if(!navigating) {
        sending=service.disabled=doctor.disabled=false;
        syncSubmit();
        queueRefresh(800);
      }
    }
  });

  if('IntersectionObserver' in window) {
    const observer=new IntersectionObserver(([entry])=>{
      formNearby=entry.isIntersecting;
      queueRefresh(500);
    },{rootMargin:'160px'});
    observer.observe(form);
  } else formNearby=true;
  document.addEventListener('visibilitychange',()=>queueRefresh(250));

  const params=new URLSearchParams(location.search);
  if([...service.options].some(option=>option.value===params.get('service'))) service.value=params.get('service');
  const nativeResult=params.get('demo-result'), nativeRequest=params.get('demo-request');
  if(nativeResult) {
    try {
      const pending=sessionStorage.getItem(nativeKey);
      sessionStorage.removeItem(nativeKey);
      if(pending && pending===nativeRequest) {
        if(nativeResult==='saved' && /^\d+$/.test(params.get('demo-number')??'')) showSaved(params.get('demo-number'),nativeRequest);
        else if(nativeResult==='occupied') status.textContent='Выбранное время уже занято или прошло. Выберите другое свободное время.';
        else if(nativeResult==='limited') status.textContent='Слишком много попыток. Попробуйте позже.';
        else status.textContent='Не удалось отправить заявку. Попробуйте позже или позвоните в клинику.';
      }
    } catch {}
    for(const key of ['demo-result','demo-request','demo-number']) params.delete(key);
    history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+location.hash);
  } else {
    try { restoreBooking(localStorage.getItem(storageKey)); } catch {}
  }
  load(true,params.get('doctor'));
}
