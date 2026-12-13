(()=>{
 if (!('IntersectionObserver' in window)) return;
 const hero=document.querySelector('.intro'), call=document.querySelector('.mobile-call');
 if(hero && call){
   const watch=new IntersectionObserver(entries=>{
     for(const e of entries){
       if(e.target===hero) hero.classList.toggle('in-view',e.isIntersecting);
       else call.classList.toggle('is-at-form',e.isIntersecting);
     }
   });
   watch.observe(hero);
   watch.observe(document.querySelector('#booking'));
 }
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 if(reduced.matches || !Element.prototype.animate)return;
 const observer=new IntersectionObserver(entries=>{
   let order=0;
   for(const {target,isIntersecting} of entries){
     if(!isIntersecting) continue;
     observer.unobserve(target);
     if(reduced.matches || target.matches(':focus-within,:target') || target.getBoundingClientRect().top<0)continue;
     const delay=Math.min(3,order++)*90;
     const options={duration:520,delay,easing:'cubic-bezier(.19,.75,.22,1)',fill:'backwards'};
     const motion=target.animate([{opacity:0,translate:'0 22px'},{opacity:1,translate:'0 0'}],options);
     const icon=target.querySelector('svg');
     const drawing=icon?.animate([{opacity:0,transform:'scale(.7) translateY(8px)'},{opacity:1,transform:'none'}],{...options,delay:delay+120});
     target.addEventListener('focusin',()=>{motion.cancel();drawing?.cancel()},{once:true});
   }
 },{rootMargin:'0px 0px -3%'});
 document.querySelectorAll('.proof,.section-head,.service,.doctor-row,.booking-grid>div,.visit-grid>div,.price-list>div,.faq details,.location-grid>div,.article-page article>*,.footer').forEach(el=>observer.observe(el));
})();
