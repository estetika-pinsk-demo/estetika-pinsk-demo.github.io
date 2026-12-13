(()=>{
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const clips=document.querySelectorAll('video[data-file]');
 const intro=document.querySelector('.intro'), form=document.querySelector('#booking'), quick=document.querySelector('.quick');
 function float(){
   quick.hidden=intro.getBoundingClientRect().bottom>0 || (form.getBoundingClientRect().bottom>0 && form.getBoundingClientRect().top<innerHeight) || document.querySelector('.footer').getBoundingClientRect().top<innerHeight;
 }
 float();
  const visibility=new IntersectionObserver(update);
 const controls=[...document.querySelectorAll('main a,main summary,main button,.doctor-row a,.service a')];
 function avoidOverlap(){
   float();
   if(quick.hidden)return;
   const box=quick.getBoundingClientRect();
   quick.hidden=controls.some(c=>{
     const r=c.getBoundingClientRect();
     return r.bottom>box.top-6 && r.top<box.bottom+6 && r.right>box.left-6;
   });
 }
 let scheduled=false;
 function update(){
   if(scheduled)return;
   scheduled=true;
   requestAnimationFrame(()=>{scheduled=false;avoidOverlap()});
 }
 addEventListener('scroll',update,{passive:true});
 addEventListener('resize',update);
 [intro,form,document.querySelector('.footer')].forEach(el=>visibility.observe(el));
 const show=new IntersectionObserver(entries=>{
   for(const {target:v,isIntersecting} of entries){
     if(!isIntersecting){v.pause();continue}
     if(v.ended||reduce.matches||navigator.connection?.saveData)continue;
     if(!v.src)v.src=v.dataset.file;
     v.muted=true;
     v.play().catch(()=>v.classList.remove('running'));
   }
 },{threshold:.15});
 clips.forEach(v=>{
    v.onplaying=()=>v.classList.add('running');
    v.onended=()=>{if(v.classList.contains('film'))v.classList.remove('running')};
    show.observe(v);
 });
 reduce.addEventListener('change',()=>{if(reduce.matches)clips.forEach(v=>{v.pause();v.classList.remove('running')})});
 const room=document.querySelector('.room'), buttons=document.querySelectorAll('.rooms button');
 buttons.forEach((button,i)=>button.onclick=()=>{
   buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
   room.classList.toggle('office',!!i);
   room.setAttribute('aria-label',i?'Визуализация кабинета врача':'Визуализация зоны ожидания');
 });
 const calendars=document.querySelector('#slot-days>div');
 new MutationObserver(()=>{
   for(const btn of calendars.children){
     const day=new Date(btn.dataset.value+'T12:00:00Z');
     if(!isNaN(day))btn.dataset.caption=day.toLocaleDateString('ru',{day:'numeric',month:'short',timeZone:'UTC'});
     if(!isNaN(day))btn.dataset.weekday=day.toLocaleDateString('ru',{weekday:'short',timeZone:'UTC'});
   }
 }).observe(calendars,{childList:true});
})();

