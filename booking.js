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
  let checking = false;
  let receiptVersion = 0;
  let receiptTimer;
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
  }
  function ensureVisit() {
    if(!api || /^[a-f0-9-]{36}$/.test(visit ?? '')) return;
    visit=bookingId();
    try { localStorage.setItem('estetika:visit:v1',visit); } catch {}
  }

  async function bookingFetch(path,options={}) {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8000);
    const headers=new Headers(options.headers);
    if(api && visit && path.startsWith('/api/requests')) headers.set('x-estetika-visit',visit);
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
    submit.disabled = !selected || checking || sending;
    submit.textContent = sending ? 'Отправляем заявку…' : 'Отправить тестовую заявку';
  }
  function renderGroup(group, buttons) {
    const list=group.querySelector('div');
    const focused=document.activeElement;
    const previous=focused?.closest('button[data-value]');
    const hadFocus=group.contains(focused);
    const oldIndex=previous && list.contains(previous) ? Array.from(list.children).indexOf(previous) : -1;
    group.hidden=!buttons.length && !hadFocus;
    for(const control of buttons) control.setAttribute('aria-disabled',String(checking || sending));
    list.replaceChildren(...buttons);
    if(oldIndex<0) return;
    const same=buttons.find(control=>control.dataset.value===previous.dataset.value);
    const nearest=buttons[Math.min(oldIndex,buttons.length-1)];
    (same ?? nearest ?? group.querySelector('legend')).focus({preventScroll:true});
  }
  function renderChoices() {
    const dates = [...new Map(slots.map(slot=>[dayKey(slot.starts),dateFormatter.format(slot.starts)]))];
    if(!dates.some(([value])=>value===day)) day = dates[0]?.[0];
    const times = slots.filter(item=>dayKey(item.starts)===day);
    renderGroup(dayBox,dates.map(([key,label])=>button(label,key,key===day,()=>{
      if(checking || sending || key===day) return;
      resetReceipt();
      day=key;
      selected=null;
      renderChoices();
    })));
    renderGroup(timeBox,times.map(item=>{
      const time = timeFormatter.format(item.starts);
      return button(doctor.value ? time : time+' · '+names.get(item.doctor), item.id, Boolean(sameSlot(selected,item)), ()=>{
        if(checking || sending || sameSlot(selected,item)) return;
        resetReceipt();
        selected=item;
        renderChoices();
      });
    }));
    summary.hidden = !selected;
    summary.textContent = selected ? names.get(selected.doctor)+' · '+formatter.format(selected.starts) : '';
    syncSubmit();
  }
  function setChecking(value) {
    checking=value;
    for(const control of form.querySelectorAll('.slot-choices button')) {
      control.setAttribute('aria-disabled',String(checking || sending));
    }
    syncSubmit();
  }
  function queueRefresh(delay) {
    clearTimeout(refreshTimer);
    if(!document.hidden && formNearby) refreshTimer=setTimeout(()=>checking ? queueRefresh(1500) : refreshSchedule(),delay);
  }
  async function refreshSchedule() {
    if(sending) return queueRefresh(4000);
    const requestVersion = ++version;
    setChecking(true);
    slotStatus.textContent='Проверяем свободное время…';
    const query = new URLSearchParams({service:service.value});
    if (doctor.value) query.set('doctor', doctor.value);
    try {
      const response = await bookingFetch('/api/slots?' + query);
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (requestVersion !== version) return;
      const chosen=selected;
      slots=data.slots;
      checking=false;
      selected=slots.find(item=>sameSlot(item,chosen));
      renderChoices();
      slotStatus.textContent = chosen && !selected
        ? 'Выбранное время уже занято или прошло. Выберите другое свободное время.'
        : slots.length ? '' : 'Свободного времени пока нет. Расписание обновится автоматически.';
      queueRefresh(18000);
    } catch {
      if(requestVersion!==version) return;
      slots=[];
      selected=null;
      checking=false;
      renderChoices();
      slotStatus.textContent='Не удалось проверить расписание. Повторим проверку автоматически.';
      queueRefresh(6500);
    }
  }
  function load(refreshDoctors, preferredDoctor) {
    resetReceipt();
    clearTimeout(refreshTimer);
    if(refreshDoctors) {
      const available=doctorOptions.filter(option=>!option.value || option.dataset.services.split('|').includes(service.value));
      doctor.replaceChildren(...available);
      doctor.value=available.some(option=>option.value===preferredDoctor) ? preferredDoctor : '';
    }
    selected = null;
    slots=[];
    checking=true;
    renderChoices();
    refreshSchedule();
  }

  const deliveryLabels={
    pending:'Ожидаем подтверждения от Telegram.',
    retrying:'Telegram ещё не подтвердил уведомление. Повторяем отправку.',
    confirmed:'Telegram подтвердил отправку уведомления сотруднику.',
    unavailable:'Уведомление в Telegram сейчас недоступно.',
    unconfirmed:'Telegram не подтвердил отправку уведомления.',
  };
  function resetReceipt() {
    receiptVersion++;
    clearTimeout(receiptTimer);
    status.textContent='';
    delete status.dataset.state;
  }
  function receiptText(id,details,previous,delivery) {
    status.dataset.state='accepted';
    const title=previous ? 'Предыдущая заявка №'+id+' (тестовая).' : 'Тестовая заявка сохранена. №'+id+'.';
    status.textContent=[title,details,deliveryLabels[delivery]].filter(Boolean).join(' ');
  }
  async function checkReceipt(key,generation,previous,until) {
    let repeat=true;
    try {
      const response=await bookingFetch('/api/requests/'+encodeURIComponent(key));
      if(generation!==receiptVersion) return;
      if(response.status===404) return;
      if(!response.ok) throw new Error();
      const booking=await response.json();
      if(generation!==receiptVersion || !['accepted','completed','pending'].includes(booking.state)) return;
      const details=booking.doctor+' · '+formatter.format(booking.starts)+' (Пинск).';
      receiptText(booking.id,details,previous,booking.delivery);
      repeat=['pending','retrying'].includes(booking.delivery);
    } catch {}
    if(generation===receiptVersion && repeat && Date.now()<until) {
      receiptTimer=setTimeout(()=>checkReceipt(key,generation,previous,until),2500);
    }
  }
  function showSaved(id,key,details='') {
    resetReceipt();
    receiptText(id,details,false,'pending');
    try { localStorage.setItem(storageKey,key); } catch {}
    checkReceipt(key,receiptVersion,false,Date.now()+120000);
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
    if(sending) return;
    service.value = link.dataset.service;
    load(true,link.dataset.doctor);
  }));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(sending || checking || !selected || submit.disabled) return;
    ensureVisit();
    const chosen=selected;
    const fields={service:service.value,doctor:chosen.doctor,slot:chosen.id,starts:chosen.starts};
    const key=JSON.stringify(fields);
    if(active?.key!==key) active={key,id:bookingId()};
    sending=service.disabled=doctor.disabled=true;
    resetReceipt();
    setChecking(false);
    status.textContent='Сохраняем заявку…';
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
        setChecking(false);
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
  load(true,params.get('doctor'));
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
    try {
      const previous=localStorage.getItem(storageKey);
      if(previous) checkReceipt(previous,receiptVersion,true,Date.now()+120000);
    } catch {}
  }
}
