(() => {
  const dialog=document.getElementById('detailDialog');let frame=null,panel=null,trigger=null;
  function stop(){frame?.remove();frame=null;if(panel)panel.hidden=true;trigger?.setAttribute('aria-expanded','false');}
  function mount(anime,container){
    stop();panel=null;trigger=null;if(anime?.id!==99750)return;
    const section=document.createElement('section');section.className='pancreas-secret';
    const button=document.createElement('button');button.type='button';button.className='pancreas-secret-button';button.id='pancreasSecretButton';button.textContent='it hurts so much';button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','pancreasSecretSong');trigger=button;
    panel=document.createElement('div');panel.id='pancreasSecretSong';panel.className='pancreas-song-panel';panel.hidden=true;
    const heading=document.createElement('div');heading.className='pancreas-song-heading';const title=document.createElement('span');title.textContent='wifiskeleton · lovefool demo';const close=document.createElement('button');close.type='button';close.textContent='Zastavit';close.setAttribute('aria-label','Zastavit skladbu');close.addEventListener('click',stop);heading.append(title,close);
    const slot=document.createElement('div');slot.className='pancreas-song-slot';
    const fallback=document.createElement('button');fallback.type='button';fallback.className='pancreas-song-fallback';fallback.textContent='Otevřít na YouTube ↗';fallback.addEventListener('click',()=>window.animeHub.openSecretSong().catch(()=>{fallback.textContent='YouTube nelze otevřít. Zkus to znovu.';}));
    panel.append(heading,slot,fallback);
    button.addEventListener('click',()=>{
      if(frame){stop();return;}
      document.getElementById('nativeVideo')?.pause();panel.hidden=false;button.setAttribute('aria-expanded','true');
      frame=document.createElement('iframe');frame.id='pancreasSongFrame';frame.title='wifiskeleton — lovefool demo';frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
      frame.src='https://www.youtube-nocookie.com/embed/umxHibi0M8E?autoplay=1&playsinline=1&rel=0';
      panel.scrollIntoView({block:'center',behavior:'instant'});slot.append(frame);
    });
    section.append(button,panel);container.append(section);
  }
  dialog.addEventListener('close',stop);window.addEventListener('beforeunload',stop);
  const searchTitle=value=>/^i\s+will\s+eat\s+your\s+pancreas[.!?]*$/i.test(value)?'I Want to Eat Your Pancreas':value;
  window.matyxSecret={mount,stop,searchTitle};
})();
