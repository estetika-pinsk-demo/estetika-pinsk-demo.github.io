{
  const intro = document.querySelector('.intro');
  const screen = intro.querySelector('.intro-screen');
  const media = intro.querySelector('.intro-media');
  const video = media.querySelector('video');
  const pinnedLayout = matchMedia('(min-width: 900px) and (min-height: 640px) and (scripting: enabled)');

  const motionAllowed = matchMedia('(prefers-reduced-motion: no-preference)');
  const playButton = media.querySelector('.intro-play');

  function startInlineMotion() {
    let stopped = false;
    let watchdog;
    let observer;
    const fallback = () => {
      if(stopped) return;
      media.classList.remove('has-motion');
      playButton.hidden = false;
    };
    const playing = () => {
      clearTimeout(watchdog);
      media.classList.add('has-motion');
      playButton.hidden = true;
    };
    const play = () => {
      video.muted = true;
      if(!video.hasAttribute('src')) video.src = video.dataset.src;
      else if(video.error) video.load();
      clearTimeout(watchdog);
      watchdog=setTimeout(fallback,4500);
      const result=video.play();
      if(result) result.catch(fallback);
    };
    video.addEventListener('playing',playing);
    video.addEventListener('error',fallback);
    playButton.addEventListener('click',play);
    if('IntersectionObserver' in window) {
      observer=new IntersectionObserver(([entry])=>{
        if(!entry.isIntersecting) return;
        observer.disconnect();
        play();
      });
      observer.observe(media);
    } else play();
    return () => {
      stopped=true;
      clearTimeout(watchdog);
      observer?.disconnect();
      video.removeEventListener('playing',playing);
      video.removeEventListener('error',fallback);
      playButton.removeEventListener('click',play);
      playButton.hidden=true;
      media.classList.remove('has-motion');
      video.removeAttribute('src');
      video.load();
    };
  }

  let stopInlineMotion;
  function syncMotion() {
    if(motionAllowed.matches && !pinnedLayout.matches) {
      if(!stopInlineMotion) stopInlineMotion=startInlineMotion();
    } else if(stopInlineMotion) {
      stopInlineMotion();
      stopInlineMotion=null;
    }
  }
  for(const query of [motionAllowed,pinnedLayout]) {
    if(query.addEventListener) query.addEventListener('change',syncMotion);
    else query.addListener(syncMotion);
  }
  syncMotion();

  if (window.gsap && window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
    gsap.matchMedia().add('(min-width: 900px) and (min-height: 640px) and (scripting: enabled) and (prefers-reduced-motion: no-preference)', () => {
      const playhead = { progress: 0 };
      const frame = 1 / Number(video.dataset.fps);

      function syncFrame() {
        if (video.readyState < 2 || video.seeking || !Number.isFinite(video.duration)) return;
        const lastFrame = Math.max(0, Math.round(video.duration / frame) - 1);
        const time = Math.round(playhead.progress * lastFrame) * frame;
        if (Math.abs(video.currentTime - time) >= frame / 2) {
          video.currentTime = time;
        } else {
          media.classList.add('has-motion');
        }
      }

      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        video.preload = 'auto';
        video.src = video.dataset.src;
      });
      observer.observe(media);

      function showPoster() {
        media.classList.remove('has-motion');
      }
      video.addEventListener('loadeddata', syncFrame);
      video.addEventListener('seeked', syncFrame);
      video.addEventListener('error', showPoster);

      gsap.to(playhead, {
        progress: 1,
        ease: 'none',
        onUpdate() {
          screen.style.setProperty('--intro-progress', playhead.progress);
          syncFrame();
        },
        scrollTrigger: {
          trigger: intro,
          start: 'top top',
          end: () => '+=' + (intro.offsetHeight - screen.offsetHeight),
          scrub: 0.2,
        },
      });

      const refresh = () => ScrollTrigger.refresh();
      window.addEventListener('hashchange', refresh);
      return () => {
        observer.disconnect();
        video.removeEventListener('loadeddata', syncFrame);
        video.removeEventListener('seeked', syncFrame);
        video.removeEventListener('error', showPoster);
        window.removeEventListener('hashchange', refresh);
        screen.style.removeProperty('--intro-progress');
        showPoster();
        video.removeAttribute('src');
        video.load();
      };
    });
  }
}
