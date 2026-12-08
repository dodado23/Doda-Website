(()=>{
  const gate=document.querySelector('#demo-password-gate');
  const form=document.querySelector('#demo-password-form');
  const input=document.querySelector('#demo-password-input');
  const error=document.querySelector('#demo-password-error');
  const unlock=()=>{
    document.body.classList.remove('demo-locked');
    gate.remove();
    if(decodeURIComponent(location.hash.slice(1)).toLowerCase()==='sidequest_guestform'){
      document.querySelector('.sidequest-guestform-route').click();
    }else if(location.hash)window.dispatchEvent(new Event('hashchange'));
  };
  if(decodeURIComponent(location.hash.slice(1)).toLowerCase()==='playground'){
    document.body.classList.remove('demo-locked');
    gate.remove();
    document.querySelector('.playground-route').click();
    return;
  }
  if(decodeURIComponent(location.hash.slice(1)).toLowerCase()==='sidequest_guestform'){
    unlock();
    return;
  }
  try{if(sessionStorage.getItem('doda-github-demo-unlocked')==='yes'){unlock();return;}}catch{}
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(input.value==='SIDEQUEST'){
      try{sessionStorage.setItem('doda-github-demo-unlocked','yes');}catch{}
      unlock();
    }else{error.textContent='Incorrect password. Try again.';input.select();}
  });
  input.focus();
})();
