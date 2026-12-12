const canvas=document.querySelector('#scene');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2.5));
renderer.setSize(innerWidth,innerHeight);
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.setClearColor(0x000000,0);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(36,innerWidth/innerHeight,.1,100);
camera.position.set(0,0,12);
scene.add(new THREE.HemisphereLight(0xffffff,0x222222,1.15));
const key=new THREE.DirectionalLight(0xffffff,1.0);key.position.set(-4,6,8);scene.add(key);
const fill=new THREE.DirectionalLight(0xffffff,.22);fill.position.set(5,-3,-5);scene.add(fill);
const group=new THREE.Group();scene.add(group);
const cursorFollow=new THREE.Group();group.add(cursorFollow);
const modelRoot=new THREE.Group();cursorFollow.add(modelRoot);
const muteModelRaycaster=new THREE.Raycaster();
const modelMaterials=[];
const forYouWireframeMeshes=[];
function setForYouWireframe(enabled){
  forYouWireframeMeshes.forEach(({surface,outline,edges,wireframe})=>{
    surface.colorWrite=!enabled;
    surface.needsUpdate=true;
    outline.visible=!enabled;
    edges.visible=!enabled;
    wireframe.visible=enabled;
  });
}
function updatePlaygroundAppearance(variation,color){
  const isWire=variation==='wireframe';
  forYouWireframeMeshes.forEach(({surface,outline,edges,wireframe})=>{
    surface.color.set(color);
    surface.colorWrite=!isWire;
    surface.needsUpdate=true;
    outline.visible=variation==='outline';
    edges.visible=variation==='outline' || variation==='faceted';
    wireframe.visible=isWire;
    outline.material.color.set(variation==='outline'?color:0x000000);
    edges.material.color.set(variation==='faceted'?color:0x000000);
    wireframe.material.color.set(color);
  });
}
const clock=new THREE.Clock();
const spinAxis=new THREE.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize();
const playgroundSettings={speed:1,x:spinAxis.x,y:spinAxis.y,z:spinAxis.z,scale:1,zoom:1};
const playgroundAxis=new THREE.Vector3();
const eventsSpinAxis=new THREE.Vector3().crossVectors(spinAxis,new THREE.Vector3(0,1,0));
if(eventsSpinAxis.lengthSq()<1e-4)eventsSpinAxis.set(1,0,0).cross(spinAxis);
eventsSpinAxis.normalize();
let pointerX=0,pointerY=0;
addEventListener('pointermove',event=>{if(event.pointerType==='mouse'){pointerX=(event.clientX/innerWidth-.5)*2;pointerY=(event.clientY/innerHeight-.5)*2;}},{passive:true});
addEventListener('pointerleave',()=>{pointerX=0;pointerY=0;},{passive:true});
const modelLoader = new THREE.GLTFLoader();

function showModel(gltf) {
  const model=gltf.scene;
  const meshes=[];
  model.traverse(node=>{if(node.isMesh)meshes.push(node);});
  for(const node of meshes){
    node.material=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.9,metalness:0,flatShading:true,side:THREE.DoubleSide});
    const surface=node.material;
    surface.userData.frostAmount={value:0};
    surface.onBeforeCompile=shader=>{
      shader.uniforms.uFrostAmount=surface.userData.frostAmount;
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float uFrostAmount;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat frostGrain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);\ndiffuseColor.rgb *= mix(1.0, 0.88 + frostGrain * 0.16, uFrostAmount);');
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.64, uFrostAmount);');
    };
    modelMaterials.push(surface);
    // Back-face outline adds weight without writing depth, avoiding z-fighting.
    const outline=new THREE.Mesh(node.geometry,new THREE.MeshBasicMaterial({color:0x000000,side:THREE.BackSide,depthTest:true,depthWrite:false}));
    outline.scale.multiplyScalar(1.12);
    outline.renderOrder=1;
    node.renderOrder=2;
    node.add(outline);
    // Keep the model's visible facet creases crisp on top of the white faces.
    const edgeGeometry=new THREE.EdgesGeometry(node.geometry,18);
    const edgeMaterial=new THREE.LineBasicMaterial({color:0x000000,depthTest:true,depthWrite:false,toneMapped:false});
    const edges=new THREE.LineSegments(edgeGeometry,edgeMaterial);
    edges.renderOrder=3;
    node.add(edges);
    const wireframe=new THREE.LineSegments(new THREE.WireframeGeometry(node.geometry),new THREE.LineBasicMaterial({color:0xffffff,depthTest:true,depthWrite:false,toneMapped:false}));
    wireframe.renderOrder=4;
    node.add(wireframe);
    forYouWireframeMeshes.push({surface,outline,edges,wireframe});
  }
  modelRoot.add(model);
  setForYouWireframe(document.body.classList.contains('for-you-screen')||document.body.classList.contains('events-screen'));
  const bounds=new THREE.Box3().setFromObject(model);
  const center=bounds.getCenter(new THREE.Vector3());
  const size=bounds.getSize(new THREE.Vector3());
  model.position.sub(center);
  modelRoot.scale.setScalar(2.2/Math.max(size.x,size.y,size.z));
  layout();
}

function reportModelError(error) {
  console.error('Could not load Practice.glb', error);
}

if (location.protocol === 'file:') {
  // Browsers restrict fetch() for local files opened directly from Finder.
  const previewScript = document.createElement('script');
  previewScript.src = 'models/local-preview.js';
  previewScript.onerror = reportModelError;
  document.head.append(previewScript);
} else {
  modelLoader.load('models/Practice.glb', showModel, undefined, reportModelError);
}

const transitionRumble = document.querySelector('#ep-rumble');
const paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
requestAnimationFrame(()=>requestAnimationFrame(()=>document.body.classList.remove('home-model-booting')));
let groupBaseX=0,viewportModelStartX=0,leftProgress=0,leftTarget=0,leftStartProgress=0,leftElapsed=0,socialsMotionActive=false,forYouMotionActive=false,eventsMotionActive=false,eventsSpinElapsed=0,frostedGlassProgress=0,frostedGlassBlending=false;
function modelXAtProgress(progress){
  const pixelsPerWorld=innerHeight*camera.zoom/(2*camera.position.z*Math.tan(camera.fov*Math.PI/360));
  const trackListX=Math.max(-innerWidth*0.25+200,innerWidth*0.28-3300);
  const epMobile=document.body.classList.contains('white-screen')&&innerWidth/innerHeight<.8;
  const workMobile=document.body.classList.contains('work-screen')&&innerWidth/innerHeight<.8;
  const playground=document.body.classList.contains('playground-screen');
  const targetX=playground?innerWidth*0.5:epMobile?innerWidth*.30:(workMobile?innerWidth*.2:((forYouMotionActive||eventsMotionActive)?innerWidth*0.5:(socialsMotionActive?innerWidth*0.5-100:trackListX)));
  const screenX=viewportModelStartX+(targetX-viewportModelStartX)*progress;
  return (screenX-innerWidth/2)/pixelsPerWorld;
}
function modelYForCurrentPage(mobile){
  if(document.body.classList.contains('playground-screen'))return 0;
  if((document.body.classList.contains('white-screen')||socialsMotionActive)&&mobile){
    const pixelsPerWorld=innerHeight*camera.zoom/(2*camera.position.z*Math.tan(camera.fov*Math.PI/360));
    const topThirdY=innerHeight/(6*pixelsPerWorld);
    const progress=Math.max(0,Math.min(1,leftProgress));
    return -.2+(topThirdY+.2)*progress;
  }
  return mobile?(forYouMotionActive?0:-.2):0;
}
function layout(){
  const w=innerWidth,h=innerHeight,aspect=w/h;
  renderer.setSize(w,h);camera.aspect=aspect;camera.updateProjectionMatrix();
  const mobile=aspect<.8;
  camera.position.z=mobile?13:12;
  const workMobile=innerWidth/innerHeight<.8&&document.body.classList.contains('work-screen');
  camera.zoom=(document.body.classList.contains('playground-screen')?8.1*0.5333333333:8.1*(1+((workMobile?0.7:(socialsMotionActive?2.2:(eventsMotionActive?0.8:(forYouMotionActive?0:0.6)))))*leftProgress));
  camera.updateProjectionMatrix();
  viewportModelStartX=w*0.70;
  const basePixelsPerWorld=h*8.1/(2*camera.position.z*Math.tan(camera.fov*Math.PI/360));
  groupBaseX=(viewportModelStartX-w/2)/basePixelsPerWorld;
  group.position.set(modelXAtProgress(leftProgress),modelYForCurrentPage(mobile),0);
  const epMobile=document.body.classList.contains('white-screen')&&mobile;
  group.scale.setScalar((epMobile?0.58:(document.body.classList.contains('work-screen')&&mobile?0.56:(mobile ? 0.9 : 1.0)))*(forYouMotionActive ? 1-0.5515*leftProgress : (eventsMotionActive ? 1+0.12*leftProgress : 1)));
}
addEventListener('resize',layout);layout();
function frame(){
  requestAnimationFrame(frame);
  const delta=clock.getDelta();
  if(siteAudioToggle&&modelRoot.children.length){
    const rect=siteAudioToggle.getBoundingClientRect();
    const sampleX=rect.left+rect.width/2, sampleY=rect.top+rect.height/2;
    muteModelRaycaster.setFromCamera(new THREE.Vector2(sampleX/innerWidth*2-1,1-sampleY/innerHeight*2),camera);
    const modelUnderMute=muteModelRaycaster.intersectObject(modelRoot,true).some(hit=>hit.object.isMesh&&hit.object.visible);
    const modelIsLight=!document.body.classList.contains('socials-screen')&&!document.body.classList.contains('work-screen')&&!document.body.classList.contains('releases-screen');
    siteAudioToggle.classList.toggle('model-behind-light',modelUnderMute&&modelIsLight);
  }
  const frostTarget=document.body.classList.contains('white-screen')&&document.body.classList.contains('song-hover')?1:0;
  if(frostTarget&&!frostedGlassBlending){
    frostedGlassBlending=true;
    modelMaterials.forEach(material=>{material.transparent=true;material.depthWrite=false;material.needsUpdate=true;});
  }
  frostedGlassProgress+=(frostTarget-frostedGlassProgress)*(1-Math.exp(-7*delta));
  modelMaterials.forEach(material=>{
    material.userData.frostAmount.value=frostedGlassProgress;
    material.opacity=1-0.52*frostedGlassProgress;
  });
  if(!frostTarget&&frostedGlassProgress<0.005&&frostedGlassBlending){
    frostedGlassBlending=false;
    modelMaterials.forEach(material=>{material.opacity=1;material.transparent=false;material.depthWrite=true;material.needsUpdate=true;});
  }
  if(!paused){
    if(eventsMotionActive&&leftTarget===1)eventsSpinElapsed=Math.min(eventsSpinElapsed+delta,2.4);
    const eventMoveProgress=eventsMotionActive&&leftTarget===1?Math.min(eventsSpinElapsed/2.4,1):1;
    const spinSlowdown=eventMoveProgress*eventMoveProgress*eventMoveProgress*(eventMoveProgress*(eventMoveProgress*6-15)+10);
    const spinSpeed=.132+9*(1-spinSlowdown);
    const inPlayground=document.body.classList.contains('playground-screen');
    if(inPlayground){
      playgroundAxis.set(playgroundSettings.x,playgroundSettings.y,playgroundSettings.z);
      if(playgroundAxis.lengthSq()>0)group.rotateOnAxis(playgroundAxis.normalize(),delta*.132*playgroundSettings.speed);
    }else group.rotateOnAxis(eventsMotionActive?eventsSpinAxis:spinAxis,delta*spinSpeed);
    const follow=1-Math.exp(-5*delta);
    cursorFollow.rotation.x+=( -pointerY*.055-cursorFollow.rotation.x)*follow;
    cursorFollow.rotation.y+=( pointerX*.075-cursorFollow.rotation.y)*follow;
    if(leftProgress!==leftTarget){
      leftElapsed=Math.min(leftElapsed+delta,1.6);
      const t=leftElapsed/1.6;
      const eased=t*t*t*(t*(t*6-15)+10);
      leftProgress=leftStartProgress+(leftTarget-leftStartProgress)*eased;
    }
    const targetZoom=inPlayground?4.32*playgroundSettings.zoom:8.1*(1+(socialsMotionActive?2.2:(eventsMotionActive?0.8:(forYouMotionActive?0:0.6)))*leftProgress);
    if(Math.abs(camera.zoom-targetZoom)>0.0001){camera.zoom=targetZoom;camera.updateProjectionMatrix();}
    const mobile=innerWidth/innerHeight<.8;
    group.position.set(modelXAtProgress(leftProgress),modelYForCurrentPage(mobile),0);
    const epMobile=document.body.classList.contains('white-screen')&&mobile;
    group.scale.setScalar((epMobile?0.58:(mobile ? 0.9 : 1.0))*(forYouMotionActive ? 1-0.5515*leftProgress : (eventsMotionActive ? 1+0.12*leftProgress : 1)));
    if(inPlayground)group.scale.multiplyScalar(playgroundSettings.scale);
    if(leftTarget===0&&leftProgress===0){socialsMotionActive=false;forYouMotionActive=false;eventsMotionActive=false;group.position.set(modelXAtProgress(0),modelYForCurrentPage(mobile),0);}
  }
  renderer.render(scene,camera);
}
requestAnimationFrame(frame);
let forYouArtworkTimer;
function waitForForYouModel(){
  if(!document.body.classList.contains('for-you-screen'))return;
  if(leftTarget===1&&leftProgress>=0.5){
    forYouArtworkTimer=setTimeout(()=>{if(document.body.classList.contains('for-you-screen'))document.body.classList.add('for-you-artwork-visible');},0);
    return;
  }
  requestAnimationFrame(waitForForYouModel);
}
const forYouAudio=document.querySelector('#for-you-audio');
const forYouAudioVolume=0.6;
let forYouAudioFadeFrame=0;
let forYouTrackAudioActive=false;
let forYouTrackAudioGeneration=0;
let forYouTrackAudioHasStarted=false;
let forYouTrackAudioFadeFrame=0;
const forYouTrackAudio=document.querySelector('#for-you-track-audio');
forYouTrackAudio.volume=0;
forYouAudio.volume=forYouAudioVolume;
function fadeOutForYouAudio(){
  cancelAnimationFrame(forYouAudioFadeFrame);
  const startVolume=forYouAudio.volume;
  const startedAt=performance.now();
  const fade=now=>{
    const progress=Math.min((now-startedAt)/3000,1);
    forYouAudio.volume=startVolume*(1-progress);
    if(progress<1){forYouAudioFadeFrame=requestAnimationFrame(fade);return;}
    forYouAudio.pause();
    forYouAudio.currentTime=0;
    forYouAudio.volume=forYouAudioVolume;
    forYouAudioFadeFrame=0;
  };
  forYouAudioFadeFrame=requestAnimationFrame(fade);
}
function setForYouTrackAudioActive(active){
  if(active===forYouTrackAudioActive)return;
  forYouTrackAudioActive=active;
  cancelAnimationFrame(forYouTrackAudioFadeFrame);
  const generation=++forYouTrackAudioGeneration;
  const trackAudio=forYouTrackAudio;
  const startVolume=trackAudio.volume;
  const targetVolume=active?0.357:0;
  const startedAt=performance.now();
  if(active){
    if(!forYouTrackAudioHasStarted){trackAudio.currentTime=36;forYouTrackAudioHasStarted=true;}
    trackAudio.play().catch(error=>console.warn('For You track audio could not start:',error));
  }
  const fade=now=>{
    if(generation!==forYouTrackAudioGeneration)return;
    const progress=Math.min((now-startedAt)/1400,1);
    const eased=progress*progress*(3-2*progress);
    trackAudio.volume=startVolume+(targetVolume-startVolume)*eased;
    if(progress<1){forYouTrackAudioFadeFrame=requestAnimationFrame(fade);return;}
    forYouTrackAudioFadeFrame=0;
    if(!active)trackAudio.pause();
  };
  forYouTrackAudioFadeFrame=requestAnimationFrame(fade);
}
const realLifeTrackAudio=document.querySelector('#real-life-track-audio');
let realLifeAudioFadeFrame=0;
let realLifeAudioGeneration=0;
let realLifeAudioActive=false;
let realLifeAudioHasStarted=false;
realLifeTrackAudio.volume=0;
function setRealLifeAudioActive(active){
  if(active===realLifeAudioActive)return;
  realLifeAudioActive=active;
  cancelAnimationFrame(realLifeAudioFadeFrame);
  const generation=++realLifeAudioGeneration;
  const startVolume=realLifeTrackAudio.volume;
  const targetVolume=active?0.476:0;
  const startedAt=performance.now();
  if(active){
    if(!realLifeAudioHasStarted){
      realLifeTrackAudio.currentTime=62;
      realLifeAudioHasStarted=true;
    }
    realLifeTrackAudio.play().catch(error=>console.warn('Real Life audio could not start:',error));
  }
  const fade=now=>{
    if(generation!==realLifeAudioGeneration)return;
    const progress=Math.min((now-startedAt)/1400,1);
    const eased=progress*progress*(3-2*progress);
    realLifeTrackAudio.volume=startVolume+(targetVolume-startVolume)*eased;
    if(progress<1){realLifeAudioFadeFrame=requestAnimationFrame(fade);return;}
    realLifeAudioFadeFrame=0;
    if(!active)realLifeTrackAudio.pause();
  };
  realLifeAudioFadeFrame=requestAnimationFrame(fade);
}
document.querySelector('.home-for-you-button').addEventListener('click',()=>{
  if(document.body.classList.contains('for-you-screen'))return;
  cancelAnimationFrame(forYouAudioFadeFrame);
  forYouAudioFadeFrame=0;
  forYouAudio.volume=forYouAudioVolume;
  forYouAudio.currentTime=0;
  forYouAudio.play().catch(error=>console.warn('For You audio could not start:',error));
  clearTimeout(forYouArtworkTimer);
  document.body.classList.remove('for-you-artwork-visible');
  socialsMotionActive=false;
  forYouMotionActive=true;
  document.body.classList.add('for-you-screen');
  setForYouWireframe(true);
  requestAnimationFrame(waitForForYouModel);
  leftStartProgress=leftProgress;
  leftElapsed=0;
  leftTarget=1;
  if(paused){leftProgress=1;camera.zoom=8.1;camera.updateProjectionMatrix();group.position.set(modelXAtProgress(leftProgress),0,0);group.scale.setScalar((innerWidth/innerHeight<.8?0.9:1)*0.4485);}
});
document.querySelectorAll('.event-toggle').forEach(toggle=>{
  toggle.addEventListener('click',()=>{
    const item=toggle.closest('.event-item');
    const panel=document.getElementById(toggle.getAttribute('aria-controls'));
    const expanded=item.classList.toggle('expanded');
    toggle.setAttribute('aria-expanded',String(expanded));
    panel.setAttribute('aria-hidden',String(!expanded));
    panel.inert=!expanded;
    if(toggle.getAttribute('aria-controls')==='sidequest-2-details')document.body.classList.toggle('sidequest-expanded',expanded);
  });
});
const pastEventsToggle=document.querySelector('.past-events-toggle');
const pastEvents=document.getElementById('past-events');
function setPastEventsOpen(open){
  pastEventsToggle.setAttribute('aria-expanded',String(open));
  pastEvents.setAttribute('aria-hidden',String(!open));
  pastEvents.inert=!open;
  if(!open)collapseShows(pastEvents);
}
pastEventsToggle.addEventListener('click',()=>setPastEventsOpen(pastEvents.inert));
function collapseEventDetails(){
  setPastEventsOpen(false);
  collapseShows(document);
}
function collapseShows(container){
  document.body.classList.remove('sidequest-expanded');
  container.querySelectorAll('.event-item.expanded').forEach(item=>{
    item.classList.remove('expanded');
    const toggle=item.querySelector('.event-toggle');
    const panel=document.getElementById(toggle.getAttribute('aria-controls'));
    toggle.setAttribute('aria-expanded','false');
    panel.setAttribute('aria-hidden','true');
    panel.inert=true;
  });
}
document.querySelector('.events-button').addEventListener('click',()=>{
  socialsMotionActive=false;
  forYouMotionActive=false;
  eventsMotionActive=true;
  eventsSpinElapsed=0;
  document.body.classList.add('events-screen');
  setForYouWireframe(true);
  leftStartProgress=leftProgress;
  leftElapsed=0;
  leftTarget=1;
  if(paused){leftProgress=1;camera.zoom=8.1*1.8;camera.updateProjectionMatrix();group.position.x=modelXAtProgress(leftProgress);group.scale.setScalar((innerWidth/innerHeight<.8?0.9:1)*1.12);}
});
const interfaceClickAudio=document.querySelector('#interface-click-audio');
interfaceClickAudio.volume=1;
const siteAudioToggle=document.querySelector('.site-audio-toggle');
let siteAudioMuted=false;
try{siteAudioMuted=localStorage.getItem('doda-site-audio-muted')==='true';}catch{}
function applySiteAudioMute(){
  document.querySelectorAll('audio:not(#interface-click-audio):not(#home-button-audio)').forEach(audio=>audio.muted=siteAudioMuted);
  siteAudioToggle.classList.toggle('is-muted',siteAudioMuted);
  siteAudioToggle.setAttribute('aria-pressed',String(siteAudioMuted));
  siteAudioToggle.setAttribute('aria-label',siteAudioMuted?'Unmute site audio':'Mute site audio');
  siteAudioToggle.title=siteAudioMuted?'Unmute site audio':'Mute site audio';
}
applySiteAudioMute();
siteAudioToggle.addEventListener('click',()=>{
  siteAudioMuted=!siteAudioMuted;
  try{localStorage.setItem('doda-site-audio-muted',String(siteAudioMuted));}catch{}
  applySiteAudioMute();
  if(document.body.classList.contains('sidequest-guestform-screen')&&!siteAudioMuted){
    forYouAudio.play().catch(error=>console.warn('For You audio could not start:',error));
  }
});
function playInterfaceClickSound(){
  interfaceClickAudio.pause();
  interfaceClickAudio.currentTime=0;
  interfaceClickAudio.play().catch(error=>console.warn('Interface click sound could not start:',error));
}
document.addEventListener('click',event=>{
  if(event.target.closest('.track-list'))return;
  if(!event.target.closest('.brand-logo, .social-links .social-link, .track-list button, .track-links a, .for-you-streaming a, .event-ticket, .guest-signup-form button[type="submit"], #guestform-submit-more'))return;
  playInterfaceClickSound();
},true);
const homeButtonAudio=document.querySelector('#home-button-audio');
homeButtonAudio.volume=0.56;
document.querySelectorAll('.home-intro-row .test-button, .home-actions .test-button').forEach(button=>{
  button.addEventListener('click',event=>{
    if(!event.isTrusted)return;
    homeButtonAudio.pause();
    homeButtonAudio.currentTime=0;
    homeButtonAudio.play().catch(error=>console.warn('Home button sound could not start:',error));
  });
});
function playTransitionRumble() {
  if (paused || siteAudioMuted || leftProgress >= 1) return;
  transitionRumble.currentTime = 0;
  transitionRumble.play().catch(error => console.warn('Transition sound could not start:', error));
}
document.querySelector('.ep-button').addEventListener('click',()=>{
  playTransitionRumble();
  socialsMotionActive=false;
  document.body.classList.add('white-screen');
  clearInterval(obfuscationTimer);
  scrambleTrackLabels();
  obfuscationTimer=setInterval(scrambleTrackLabels,90);
  leftStartProgress=leftProgress;
  leftElapsed=0;
  leftTarget=1;
  if(paused){leftProgress=1;camera.zoom=8.1*1.6;camera.updateProjectionMatrix();group.position.set(modelXAtProgress(leftProgress),modelYForCurrentPage(innerWidth/innerHeight<.8),0);group.scale.setScalar(innerWidth/innerHeight<.8?0.58:1);}
  clearTimeout(trackListRevealTimer);
  trackList.inert=true;
  trackListRevealTimer=setTimeout(()=>{
    if(document.body.classList.contains('white-screen')){
      trackList.inert=false;
      document.body.classList.add('track-list-ready');
    }
  },1500);
});
document.querySelector('.releases-button').addEventListener('click',()=>{
  socialsMotionActive=false;
  forYouMotionActive=false;
  eventsMotionActive=false;
  document.body.classList.add('releases-screen');
  document.body.classList.remove('real-life-hover','for-you-hover','song-hover','track-heading-hover');
});
const crazyEasterEgg=document.querySelector('.crazy-easter-egg');
const crazyFanartOverlay=document.querySelector('.crazy-fanart-overlay');
const crazyFanartClose=document.querySelector('.crazy-fanart-close');
function closeCrazyFanart(){
  document.body.classList.remove('crazy-fanart-open');
  crazyFanartOverlay.setAttribute('aria-hidden','true');
  crazyEasterEgg.focus();
}
crazyEasterEgg.addEventListener('click',event=>{
  event.preventDefault();
  event.stopPropagation();
  document.body.classList.add('crazy-fanart-open');
  crazyFanartOverlay.setAttribute('aria-hidden','false');
  crazyFanartClose.focus();
});
crazyFanartClose.addEventListener('click',closeCrazyFanart);
crazyFanartOverlay.addEventListener('click',event=>{if(event.target===crazyFanartOverlay)closeCrazyFanart();});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&document.body.classList.contains('crazy-fanart-open'))closeCrazyFanart();
});
document.querySelectorAll('.release-toggle').forEach(toggle=>{
  toggle.addEventListener('click',()=>{
    const card=toggle.closest('.release-card');
    document.querySelectorAll('.release-card.expanded').forEach(otherCard=>{
      if(otherCard===card)return;
      otherCard.classList.remove('expanded');
      const otherToggle=otherCard.querySelector('.release-toggle');
      const otherPanel=document.getElementById(otherToggle.getAttribute('aria-controls'));
      otherToggle.setAttribute('aria-expanded','false');
      otherPanel.setAttribute('aria-hidden','true');
      otherPanel.inert=true;
    });
    const panel=document.getElementById(toggle.getAttribute('aria-controls'));
    const expanded=card.classList.toggle('expanded');
    toggle.setAttribute('aria-expanded',String(expanded));
    panel.setAttribute('aria-hidden',String(!expanded));
    panel.inert=!expanded;
  });
});
function collapseReleaseCards(){
  document.body.classList.remove('crazy-fanart-open');
  crazyFanartOverlay.setAttribute('aria-hidden','true');
  document.querySelectorAll('.release-card.expanded').forEach(card=>{
    card.classList.remove('expanded');
    const toggle=card.querySelector('.release-toggle');
    const panel=document.getElementById(toggle.getAttribute('aria-controls'));
    toggle.setAttribute('aria-expanded','false');
    panel.setAttribute('aria-hidden','true');
    panel.inert=true;
  });
}
document.querySelector('.socials-button').addEventListener('click',()=>{
  playTransitionRumble();
  socialsMotionActive=true;
  document.body.classList.add('socials-screen');
  leftStartProgress=leftProgress;
  leftElapsed=0;
  leftTarget=1;
  if(paused){leftProgress=1;camera.zoom=8.1*3.2;camera.updateProjectionMatrix();group.position.set(modelXAtProgress(leftProgress),modelYForCurrentPage(innerWidth/innerHeight<.8),0);}
});
document.querySelector('.work-button').addEventListener('click',()=>{
  playTransitionRumble();
  socialsMotionActive=true;
  document.body.classList.add('work-screen');
  setForYouWireframe(false);
  leftStartProgress=leftProgress;
  leftElapsed=0;
  leftTarget=1;
  if(paused){leftProgress=1;camera.zoom=8.1*3.2;camera.updateProjectionMatrix();group.position.set(modelXAtProgress(leftProgress),modelYForCurrentPage(innerWidth/innerHeight<.8),0);}
});
const workInfoPage=document.querySelector('.work-info-page');
const workTosPage=document.querySelector('.work-tos-page');
const workPortfolioPage=document.querySelector('.work-portfolio-page');
const workOrdersPage=document.querySelector('.work-orders-page');
document.querySelector('.work-info-button').addEventListener('click',event=>{
  event.stopPropagation();
  document.body.classList.add('work-info-screen');
  workInfoPage.setAttribute('aria-hidden','false');
});
function closeWorkPanel(){
  document.body.classList.remove('work-info-screen','work-tos-screen','work-portfolio-screen','work-orders-screen');
  workInfoPage.setAttribute('aria-hidden','true');
  workTosPage.setAttribute('aria-hidden','true');
  workPortfolioPage.setAttribute('aria-hidden','true');
  workOrdersPage.setAttribute('aria-hidden','true');
}
document.querySelectorAll('.work-panel-back').forEach(button=>button.addEventListener('click',event=>{
  event.stopPropagation();
  closeWorkPanel();
}));
document.addEventListener('pointerdown',event=>{
  if((!document.body.classList.contains('work-info-screen')&&!document.body.classList.contains('work-tos-screen')&&!document.body.classList.contains('work-portfolio-screen')&&!document.body.classList.contains('work-orders-screen'))||event.target.closest('.work-info-page,.work-tos-page,.work-portfolio-page,.work-orders-page'))return;
  closeWorkPanel();
},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeWorkPanel();});
document.querySelector('.work-tos-button').addEventListener('click',event=>{
  event.stopPropagation();
  document.body.classList.add('work-tos-screen');
  workTosPage.setAttribute('aria-hidden','false');
});
document.querySelector('.work-portfolio-button').addEventListener('click',event=>{
  event.stopPropagation();
  document.body.classList.add('work-portfolio-screen');
  workPortfolioPage.setAttribute('aria-hidden','false');
});
const workPortfolioCreditFilter=document.querySelector('#work-portfolio-credit-filter');
const workPortfolioCards=[...workPortfolioPage.querySelectorAll('.work-portfolio-card')];
const workPortfolioReducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
workPortfolioCreditFilter.addEventListener('change',()=>{
  const selectedCredit=workPortfolioCreditFilter.value;
  workPortfolioCards.forEach(card=>{
    const matches=selectedCredit==='all'||card.dataset.credits.split(/\s+/).includes(selectedCredit);
    clearTimeout(card.portfolioFilterTimer);
    if(matches){
      const wasHidden=card.hidden;
      card.hidden=false;
      card.classList.remove('is-filter-hidden');
      if(wasHidden&&!workPortfolioReducedMotion){
        card.classList.add('is-filter-hidden');
        requestAnimationFrame(()=>requestAnimationFrame(()=>card.classList.remove('is-filter-hidden')));
      }
    }else if(!card.hidden){
      if(workPortfolioReducedMotion){
        card.hidden=true;
        card.classList.remove('is-filter-hidden');
      }else{
        card.classList.add('is-filter-hidden');
        card.portfolioFilterTimer=setTimeout(()=>{
          const latestCredit=workPortfolioCreditFilter.value;
          const stillFiltered=latestCredit!=='all'&&!card.dataset.credits.split(/\s+/).includes(latestCredit);
          if(stillFiltered)card.hidden=true;
          card.classList.remove('is-filter-hidden');
        },250);
      }
    }
  });
});
document.querySelector('.work-orders-button').addEventListener('click',event=>{
  event.stopPropagation();
  document.body.classList.add('work-orders-screen');
  workOrdersPage.setAttribute('aria-hidden','false');
});
const ordersForm=document.querySelector('#orders-form');
const ordersFormStatus=document.querySelector('#orders-form-status');
const ordersSubmissionEndpoint='https://script.google.com/macros/s/AKfycby0P-cjfnx9Mqf3ROzeloFRJ9DfCUtILLeGyQPjjMr5nTjArC8cs0B5ME6zl4b3Gn8DOg/exec';
const orderCommissionInputs=ordersForm.querySelectorAll('input[name="commissionType"]');
const orderCommissionSections=ordersForm.querySelectorAll('[data-commission-section]');
function syncOrderCommissionSections(){
  const selected=ordersForm.querySelector('input[name="commissionType"]:checked')?.value||'';
  orderCommissionSections.forEach(section=>{
    const active=section.dataset.commissionSection===selected;
    section.hidden=!active;
    section.querySelectorAll('input').forEach(input=>{input.disabled=!active;input.required=active;});
  });
}
orderCommissionInputs.forEach(input=>input.addEventListener('change',syncOrderCommissionSections));
syncOrderCommissionSections();
ordersForm.addEventListener('submit',event=>{
  event.preventDefault();
  if(!ordersForm.checkValidity()){
    ordersForm.reportValidity();
    return;
  }
  if(!ordersSubmissionEndpoint){
    ordersFormStatus.textContent='The spreadsheet connection is not deployed yet.';
    return;
  }
  const submitButton=ordersForm.querySelector('button[type="submit"]');
  submitButton.disabled=true;
  ordersFormStatus.textContent='Sending…';
  ordersForm.action=ordersSubmissionEndpoint;
  ordersForm.method='post';
  ordersForm.target='orders-response-frame';
  const requestIdField=ordersForm.querySelector('[name="requestId"]');
  const requestId=window.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;
  requestIdField.value=requestId;
  let responseTimedOut=false;
  const responseTimeout=setTimeout(()=>{
    responseTimedOut=true;
    window.removeEventListener('message',receiveOrderResult);
    submitButton.disabled=false;
    ordersFormStatus.textContent='No confirmation came back from the spreadsheet. Please try again.';
  },15000);
  const receiveOrderResult=event=>{
    if(event.data?.type!=='doda-orders-result'||event.data?.requestId!==requestId)return;
    clearTimeout(responseTimeout);
    window.removeEventListener('message',receiveOrderResult);
    if(responseTimedOut)return;
    submitButton.disabled=false;
    if(event.data.ok){
      ordersForm.reset();
      syncOrderCommissionSections();
      ordersFormStatus.textContent='Thanks for submitting! Your commission request has been received.';
    }else{
      ordersFormStatus.textContent=event.data.message||'Could not save your request. Please check the fields and try again.';
    }
  };
  window.addEventListener('message',receiveOrderResult);
  HTMLFormElement.prototype.submit.call(ordersForm);
});
document.querySelector('.brand-logo').addEventListener('click',event=>{
  if(document.body.classList.contains('sidequest-guestform-screen'))return;
  if(document.body.classList.contains('white-screen')||document.body.classList.contains('socials-screen')||document.body.classList.contains('work-screen')||document.body.classList.contains('for-you-screen')||document.body.classList.contains('events-screen')||document.body.classList.contains('releases-screen')||document.body.classList.contains('sidequest-guestform-screen')){
    transitionRumble.pause();
    setHomeAudioCreditsMode(false);
    socialsMotionActive=document.body.classList.contains('socials-screen')||document.body.classList.contains('work-screen');
    forYouMotionActive=document.body.classList.contains('for-you-screen');
    eventsMotionActive=document.body.classList.contains('events-screen');
    if(document.body.classList.contains('white-screen')){
      clearInterval(obfuscationTimer);
      setRealLifeAudioActive(false);
      setForYouTrackAudioActive(false);
      trackEntries.forEach(entry=>{
        entry.classList.remove('expanded');
        entry.querySelector('.track-toggle').setAttribute('aria-expanded','false');
        entry.querySelector('.track-links').setAttribute('aria-hidden','true');
        entry.querySelector('.track-links').inert=true;
      });
    }
    document.body.classList.remove('white-screen');
    document.body.classList.remove('socials-screen');
    document.body.classList.remove('work-screen');
    document.body.classList.remove('work-info-screen');
    workInfoPage.setAttribute('aria-hidden','true');
    document.body.classList.remove('work-tos-screen');
    workTosPage.setAttribute('aria-hidden','true');
    document.body.classList.remove('work-portfolio-screen');
    workPortfolioPage.setAttribute('aria-hidden','true');
    document.body.classList.remove('work-orders-screen');
    workOrdersPage.setAttribute('aria-hidden','true');
    collapseEventDetails();
    document.body.classList.remove('events-screen');
    collapseReleaseCards();
    document.body.classList.remove('releases-screen');
    document.body.classList.remove('sidequest-guestform-screen');
    sidequestGuestPage.setAttribute('aria-hidden','true');
    document.title='\u200B';
    clearTimeout(forYouArtworkTimer);
    if(document.body.classList.contains('for-you-screen')||document.body.classList.contains('sidequest-guestform-screen'))fadeOutForYouAudio();
    document.body.classList.remove('for-you-screen','for-you-artwork-visible');
    setForYouWireframe(false);
    document.body.classList.remove('for-you-hover');
    document.body.classList.remove('real-life-hover');
    document.body.classList.remove('song-hover','track-heading-hover');
    document.body.classList.remove('track-list-ready');
    clearTimeout(trackListRevealTimer);
    trackList.inert=true;
    leftStartProgress=leftProgress;
    leftElapsed=0;
    leftTarget=0;
    if(paused){leftProgress=0;camera.zoom=8.1;camera.updateProjectionMatrix();group.position.x=modelXAtProgress(leftProgress);group.scale.setScalar(innerWidth/innerHeight<.8?0.9:1);socialsMotionActive=false;forYouMotionActive=false;eventsMotionActive=false;}
  }else if(document.body.classList.contains('logo-info-screen')){
    clearTimeout(logoInfoTimer);
    setHomeAudioCreditsMode(false);
    document.body.classList.remove('logo-info-screen','logo-intro-screen');
    document.querySelector('.home-actions').inert=false;
    document.querySelector('.home-intro-row').inert=false;
    return;
  }else if(document.body.classList.contains('logo-intro-screen')){
    return;
  }else{
    setHomeAudioCreditsMode(true);
    document.body.classList.add('logo-intro-screen');
    clearTimeout(logoInfoTimer);
    logoInfoTimer=setTimeout(()=>document.body.classList.add('logo-info-screen'),850);
    document.querySelector('.home-actions').inert=true;
    document.querySelector('.home-intro-row').inert=true;
    return;
  }
  event.currentTarget.animate(
    [{transform:'scale(1)'},{transform:'scale(1.06)'},{transform:'scale(1)'}],
    {duration:400,easing:'cubic-bezier(.2,.8,.2,1)'}
  );
});
const trackList=document.querySelector('.track-list');
const obfuscatedTracks=[...document.querySelectorAll('.obfuscated-track')];
let trackListRevealTimer;
let obfuscationTimer;
function scrambleTrackLabels(){
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789#$%&*+-?';
  obfuscatedTracks.forEach(track=>{
    const original=track.dataset.originalLabel;
    track.textContent=[...original].map(char=>char===' '?' ':alphabet[Math.floor(Math.random()*alphabet.length)]).join('');
  });
}
trackList.querySelectorAll('button, .track-links a').forEach(button=>{
  button.addEventListener('mouseenter',()=>{if(document.body.classList.contains('white-screen'))document.body.classList.add('song-hover');});
  button.addEventListener('mouseleave',()=>{if(!button.closest('.track-entry')?.classList.contains('expanded'))document.body.classList.remove('song-hover');});
  button.addEventListener('focus',()=>{if(document.body.classList.contains('white-screen'))document.body.classList.add('song-hover');});
  button.addEventListener('blur',()=>{if(!button.closest('.track-entry')?.classList.contains('expanded'))document.body.classList.remove('song-hover');});
});
trackList.querySelectorAll('button, .track-links a').forEach(button=>{
  if(button.querySelector('.obfuscated-track'))return;
  button.addEventListener('mouseenter',()=>{if(document.body.classList.contains('white-screen'))document.body.classList.add('track-heading-hover');});
  button.addEventListener('mouseleave',()=>{if(!trackEntries?.some(entry=>entry.classList.contains('expanded')))document.body.classList.remove('track-heading-hover');});
  button.addEventListener('focus',()=>{if(document.body.classList.contains('white-screen'))document.body.classList.add('track-heading-hover');});
  button.addEventListener('blur',()=>{if(!trackEntries?.some(entry=>entry.classList.contains('expanded')))document.body.classList.remove('track-heading-hover');});
});
const realLifeButton=trackList.querySelector('.real-life-toggle');
const realLifeTrackEntry=realLifeButton.closest('.track-entry');
const realLifeLinks=trackList.querySelector('#real-life-streaming-links');
const forYouButton=document.querySelector('.for-you-button');
const trackEntries=[...trackList.querySelectorAll('.track-entry')];
const trackHoverSuppressed=new WeakSet();
function releaseTrackHoverSuppression(entry){
  if(!entry.matches(':hover')&&!entry.contains(document.activeElement))trackHoverSuppressed.delete(entry);
}
function updateTrackBackgrounds(){
  const realLifeExpanded=realLifeTrackEntry.classList.contains('expanded');
  const forYouEntry=forYouButton.closest('.track-entry');
  const forYouExpanded=forYouEntry.classList.contains('expanded');
  const anyExpanded=trackEntries.some(entry=>entry.classList.contains('expanded'));
  const hoveredControl=[...trackList.querySelectorAll('button:hover, .track-links a:hover')].some(control=>!control.closest('.track-entry')||!trackHoverSuppressed.has(control.closest('.track-entry')));
  const focusedControl=[...trackList.querySelectorAll('button:focus, .track-links a:focus')].some(control=>!control.closest('.track-entry')||!trackHoverSuppressed.has(control.closest('.track-entry')));
  const realLifeHovered=!trackHoverSuppressed.has(realLifeTrackEntry)&&(realLifeTrackEntry.matches(':hover')||realLifeTrackEntry.contains(document.activeElement));
  const forYouHovered=!trackHoverSuppressed.has(forYouEntry)&&(forYouEntry.matches(':hover')||forYouEntry.contains(document.activeElement));
  document.body.classList.toggle('real-life-hover',realLifeExpanded||(!anyExpanded&&realLifeHovered));
  document.body.classList.toggle('for-you-hover',forYouExpanded||(!anyExpanded&&forYouHovered));
  document.body.classList.toggle('song-hover',anyExpanded||!!hoveredControl||!!focusedControl);
  document.body.classList.toggle('track-heading-hover',anyExpanded||!!hoveredControl||!!focusedControl);
  const epPage=document.body.classList.contains('white-screen');
  setRealLifeAudioActive(epPage&&(realLifeExpanded||realLifeHovered));
  setForYouTrackAudioActive(epPage&&(forYouExpanded||forYouHovered));
}
trackEntries.forEach(entry=>{
  const toggle=entry.querySelector('.track-toggle');
  const links=entry.querySelector('.track-links');
  toggle.addEventListener('click',()=>{
    const expanded=toggle.getAttribute('aria-expanded')!=='true';
    trackEntries.forEach(other=>{
      const otherToggle=other.querySelector('.track-toggle');
      const otherLinks=other.querySelector('.track-links');
      if(other!==entry){
          if(other.classList.contains('expanded'))trackHoverSuppressed.add(other);
        other.classList.remove('expanded');
        otherToggle.setAttribute('aria-expanded','false');
        otherLinks.setAttribute('aria-hidden','true');
        otherLinks.inert=true;
      }
    });
      if(expanded)trackHoverSuppressed.delete(entry);
      else trackHoverSuppressed.add(entry);
    toggle.setAttribute('aria-expanded',String(expanded));
    entry.classList.toggle('expanded',expanded);
    links.setAttribute('aria-hidden',String(!expanded));
    links.inert=!expanded;
    updateTrackBackgrounds();
  });
  entry.addEventListener('mouseenter',updateTrackBackgrounds);
  entry.addEventListener('mouseleave',()=>{releaseTrackHoverSuppression(entry);updateTrackBackgrounds();});
  entry.addEventListener('focusin',updateTrackBackgrounds);
  entry.addEventListener('focusout',()=>{releaseTrackHoverSuppression(entry);updateTrackBackgrounds();});
});
trackList.addEventListener('click',event=>{
  const clickedEntry=event.target.closest('.track-entry');
  const clickedTrack=event.target.closest('button');
  if(!clickedTrack||clickedEntry)return;
  trackEntries.forEach(entry=>{
    if(entry.classList.contains('expanded'))trackHoverSuppressed.add(entry);
    entry.classList.remove('expanded');
    entry.querySelector('.track-toggle').setAttribute('aria-expanded','false');
    entry.querySelector('.track-links').setAttribute('aria-hidden','true');
    entry.querySelector('.track-links').inert=true;
  });
  updateTrackBackgrounds();
});
const sidequestGuestRouteButton=document.querySelector('.sidequest-guestform-route');
const sidequestGuestPage=document.querySelector('.sidequest-guestform-page');
const sidequestGuestLockCard=document.querySelector('#guestform-lock-card');
const sidequestGuestUnlockedContent=document.querySelector('#guestform-unlocked-content');
const sidequestGuestPasswordForm=document.querySelector('#guestform-password-form');
const sidequestGuestPasswordInput=document.querySelector('#guestform-password-input');
const sidequestGuestPasswordError=document.querySelector('#guestform-password-error');
const guestSignupForm=document.querySelector('#guest-signup-form');
const guestSignupStatus=document.querySelector('#guest-signup-status');
const guestformThanks=document.querySelector('#guestform-thanks');
const guestformSubmitMore=document.querySelector('#guestform-submit-more');
const guestSignupEndpoint='https://script.google.com/macros/s/AKfycbycy3_NOlryJvCaDCqcsIP2A-fky79IbywNG7SPR_U0jf3hXcouvSGxiVj_JhCfOys9/exec';
const sidequestGuestPasswordHash='5fe42d64fe53e1fadecc6a868f260640de07bf1276462cfc147e5f542989a8fb';
function syncSidequestGuestAccess(){
  let unlocked=false;
  try{unlocked=sessionStorage.getItem('doda-sidequest-guestform-unlocked')==='yes';}catch{}
  sidequestGuestLockCard.hidden=unlocked;
  sidequestGuestUnlockedContent.hidden=!unlocked;
  sidequestGuestPasswordError.textContent='';
}
sidequestGuestRouteButton.addEventListener('click',()=>{
  socialsMotionActive=false;
  forYouMotionActive=false;
  eventsMotionActive=false;
  document.body.classList.add('sidequest-guestform-screen');
  document.title='\u200B';
  sidequestGuestPage.setAttribute('aria-hidden','false');
  setForYouWireframe(false);
  syncSidequestGuestAccess();
  cancelAnimationFrame(forYouAudioFadeFrame);
  forYouAudioFadeFrame=0;
  forYouAudio.volume=forYouAudioVolume;
  forYouAudio.play().catch(error=>console.warn('For You audio could not start:',error));
});
sidequestGuestPasswordForm.addEventListener('submit',async event=>{
  event.preventDefault();
  playInterfaceClickSound();
  sidequestGuestPasswordError.textContent='';
  forYouAudio.play().catch(error=>console.warn('For You audio could not start:',error));
  try{
    const bytes=new TextEncoder().encode(sidequestGuestPasswordInput.value);
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const enteredHash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    if(enteredHash===sidequestGuestPasswordHash){
      try{sessionStorage.setItem('doda-sidequest-guestform-unlocked','yes');}catch{}
      sidequestGuestPasswordInput.value='';
      syncSidequestGuestAccess();
      return;
    }
    sidequestGuestPasswordError.textContent='Incorrect password. Try again.';
    sidequestGuestPasswordInput.select();
  }catch{
    sidequestGuestPasswordError.textContent='Password check unavailable in this browser.';
  }
});
guestformSubmitMore.addEventListener('click',()=>{
  guestformThanks.hidden=true;
  guestSignupForm.hidden=false;
  guestSignupForm.querySelector('select').focus();
});
guestSignupForm.addEventListener('submit',event=>{
  event.preventDefault();
  const submission=new FormData(guestSignupForm);
  const guestNames=String(submission.get('guestNames')||'').split(/\r?\n/).map(name=>name.trim()).filter(Boolean);
  if(submission.get('guestType')==='Free Guest'&&guestNames.length!==1){
    guestSignupStatus.textContent='A free guest submission can include one guest name.';
    return;
  }
  if(!guestSignupEndpoint){
    guestSignupStatus.textContent='The signup form is ready; spreadsheet submission still needs to be connected.';
    return;
  }
  const submitButton=guestSignupForm.querySelector('button[type="submit"]');
  submitButton.disabled=true;
  guestSignupStatus.textContent='Sending…';
  fetch(guestSignupEndpoint,{method:'POST',mode:'no-cors',body:new URLSearchParams(submission)})
    .then(()=>{
      guestSignupForm.reset();
      guestSignupForm.hidden=true;
      guestformThanks.hidden=false;
      guestformSubmitMore.focus();
    })
    .catch(()=>{guestSignupStatus.textContent='Could not send your signup. Please try again.';})
    .finally(()=>{submitButton.disabled=false;});
});

let logoInfoTimer;
let hashRouteTransition=false;
let hashRouteTimer=0;
const homeRoutes={
  'for-you':'.home-for-you-button',
  ep:'.ep-button',
  releases:'.releases-button',
  events:'.events-button',
  links:'.socials-button',
  work:'.work-button',
  sidequest_guestform:'.sidequest-guestform-route',
  playground:'.playground-route'
};
const pageHashButtons=Object.fromEntries(Object.entries(homeRoutes).map(([key,selector])=>[key,document.querySelector(selector)]));
function activeHomeRoute(){
  if(document.body.classList.contains('white-screen'))return 'ep';
  if(document.body.classList.contains('for-you-screen'))return 'for-you';
  if(document.body.classList.contains('releases-screen'))return 'releases';
  if(document.body.classList.contains('events-screen'))return 'events';
  if(document.body.classList.contains('socials-screen'))return 'links';
  if(document.body.classList.contains('work-screen'))return 'work';
  if(document.body.classList.contains('sidequest-guestform-screen'))return 'sidequest_guestform';
  if(document.body.classList.contains('playground-screen'))return 'playground';
  return '';
}
function currentHashRoute(){return decodeURIComponent(location.hash.slice(1)).toLowerCase();}
function syncPageFromHash(){
  const requestedRoute=currentHashRoute();
  const activeRoute=activeHomeRoute();
  clearTimeout(hashRouteTimer);
  if(requestedRoute===activeRoute)return;
  if(!requestedRoute){
    if(activeRoute){
      hashRouteTransition=true;
      document.querySelector('.brand-logo').click();
      hashRouteTimer=setTimeout(()=>{hashRouteTransition=false;},1700);
    }
    return;
  }
  const destination=pageHashButtons[requestedRoute];
  if(!destination)return;
  if(activeRoute){
    hashRouteTransition=true;
    document.querySelector('.brand-logo').click();
    hashRouteTimer=setTimeout(()=>{
      hashRouteTransition=false;
      if(currentHashRoute()===requestedRoute)destination.click();
    },1700);
  }else destination.click();
}
Object.entries(pageHashButtons).forEach(([route,button])=>{
  button.addEventListener('click',()=>{
    const nextHash=`#${route}`;
    if(location.hash!==nextHash)history.pushState(null,'',`${location.pathname}${location.search}${nextHash}`);
  });
});
document.querySelector('.brand-logo').addEventListener('click',()=>{
  if(document.body.classList.contains('sidequest-guestform-screen'))return;
  if(!hashRouteTransition&&location.hash)history.replaceState(null,'',`${location.pathname}${location.search}`);
});
window.addEventListener('hashchange',syncPageFromHash);
const homePageAudio=document.querySelector('#home-page-audio');
const homePageAudioSecondary=document.querySelector('#home-page-audio-secondary');
const homePageAudioDecks=[homePageAudio,homePageAudioSecondary];
const homePageAudioVolume=0.6;
const workLinksAudio = document.querySelector('#work-links-audio');
workLinksAudio.volume = homePageAudioVolume;

function syncWorkLinksAudio() {
  const screens = document.body.classList;
  const active = screens.contains('work-screen') || screens.contains('socials-screen');
  if (active) {
    if (workLinksAudio.paused) {
      workLinksAudio.play().catch(error => {
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
          console.warn('Work and Links soundtrack could not start:', error);
        }
      });
    }
  } else if (!workLinksAudio.paused) {
    workLinksAudio.pause();
    workLinksAudio.currentTime = 0;
  }
}

new MutationObserver(syncWorkLinksAudio).observe(document.body, { attributes: true, attributeFilter: ['class'] });
// A direct visit may need the first user gesture to unlock browser audio.
window.addEventListener('click', syncWorkLinksAudio);
window.addEventListener('keydown', syncWorkLinksAudio);
syncWorkLinksAudio();
let homePageAudioFadeFrame=0;
let homePageAudioGeneration=0;
let homePageAudioStarting=false;
let homePageAudioWanted=null;
let homePageAudioMasterVolume=0;
let homePageAudioActiveDeck=0;
let homePageAudioMix=[1,0];
let homePageAudioLoopTimer=0;
let homePageAudioCrossfadeFrame=0;
let homePageAudioCrossfading=false;
let homePageAudioFirstBoot=true;
// Keep native looping enabled as a background-tab fallback: throttled timers
// can miss the custom crossfade window when the browser is not focused.
homePageAudioDecks.forEach(audio=>{audio.loop=true;audio.volume=0;});
function applyHomePageAudioMix(){
  homePageAudioDecks.forEach((audio,index)=>audio.volume=homePageAudioMasterVolume*homePageAudioMix[index]);
}
function isMainHomeScreen(){
  return !['white-screen','socials-screen','work-screen','for-you-screen','events-screen','sidequest-guestform-screen','playground-screen'].some(screen=>document.body.classList.contains(screen));
}
const homeControlSections=[document.querySelector('.home-intro-row'),document.querySelector('.home-actions')];
function syncHomeControlAvailability(){
  const homeActive=isMainHomeScreen()&&!document.body.classList.contains('logo-intro-screen')&&!document.body.classList.contains('logo-info-screen');
  homeControlSections.forEach(section=>section.inert=!homeActive);
}
new MutationObserver(syncHomeControlAvailability).observe(document.body,{attributes:true,attributeFilter:['class']});
syncHomeControlAvailability();
function setHomeAudioCreditsMode(){/* Keep the home soundtrack on its direct, reliable media-element output. */}
function fadeHomePageAudio(targetVolume,shouldPlay,generation){
  cancelAnimationFrame(homePageAudioFadeFrame);
  const startVolume=homePageAudioMasterVolume;
  const startedAt=performance.now();
  const fadeDuration=homePageAudioFirstBoot&&shouldPlay?2200:1500;
  const fade=now=>{
    if(generation!==homePageAudioGeneration)return;
    const progress=Math.min((now-startedAt)/fadeDuration,1);
    const eased=progress*progress*(3-2*progress);
    homePageAudioMasterVolume=startVolume+(targetVolume-startVolume)*eased;
    applyHomePageAudioMix();
    if(progress<1){homePageAudioFadeFrame=requestAnimationFrame(fade);return;}
    homePageAudioFadeFrame=0;
    if(shouldPlay)homePageAudioFirstBoot=false;
    if(!shouldPlay)homePageAudioDecks.forEach(audio=>audio.pause());
  };
  homePageAudioFadeFrame=requestAnimationFrame(fade);
}
function stopHomePageAudioLoopMonitor(){
  clearInterval(homePageAudioLoopTimer);
  homePageAudioLoopTimer=0;
  cancelAnimationFrame(homePageAudioCrossfadeFrame);
  homePageAudioCrossfadeFrame=0;
  homePageAudioCrossfading=false;
}
function startHomePageAudioLoopMonitor(){
  clearInterval(homePageAudioLoopTimer);
  homePageAudioLoopTimer=setInterval(()=>{
    if(!homePageAudioWanted||homePageAudioCrossfading)return;
    const current=homePageAudioDecks[homePageAudioActiveDeck];
    const nextIndex=1-homePageAudioActiveDeck;
    const next=homePageAudioDecks[nextIndex];
    if(!Number.isFinite(current.duration)||current.duration<=0)return;
    const remaining=current.duration-current.currentTime;
    if(remaining>1.25)return;
    homePageAudioCrossfading=true;
    next.pause();
    next.currentTime=0;
    homePageAudioMix[nextIndex]=0;
    applyHomePageAudioMix();
    const transitionMs=Math.max(120,Math.min(1200,remaining*1000));
    next.play().then(()=>{
      const startedAt=performance.now();
      const blend=now=>{
        if(!homePageAudioCrossfading)return;
        const progress=Math.min((now-startedAt)/transitionMs,1);
        const angle=progress*Math.PI/2;
        homePageAudioMix[homePageAudioActiveDeck]=Math.cos(angle);
        homePageAudioMix[nextIndex]=Math.sin(angle);
        applyHomePageAudioMix();
        if(progress<1){homePageAudioCrossfadeFrame=requestAnimationFrame(blend);return;}
        current.pause();
        current.currentTime=0;
        homePageAudioMix[homePageAudioActiveDeck]=0;
        homePageAudioMix[nextIndex]=1;
        next.loop=true;
        homePageAudioActiveDeck=nextIndex;
        homePageAudioCrossfading=false;
        homePageAudioCrossfadeFrame=0;
        applyHomePageAudioMix();
      };
      homePageAudioCrossfadeFrame=requestAnimationFrame(blend);
    }).catch(()=>{
      current.loop=true;
      clearInterval(homePageAudioLoopTimer);
      homePageAudioLoopTimer=0;
      homePageAudioCrossfading=false;
      homePageAudioMix[nextIndex]=0;
      applyHomePageAudioMix();
    });
  },100);
}
function syncHomePageAudio(){
  const eventsOpen = document.body.classList.contains('events-screen');
  const shouldPlay = isMainHomeScreen() || eventsOpen;
  if(shouldPlay===homePageAudioWanted&&(!shouldPlay||homePageAudioDecks.some(audio=>!audio.paused)||homePageAudioStarting))return;
  homePageAudioWanted=shouldPlay;
  cancelAnimationFrame(homePageAudioFadeFrame);
  const generation=++homePageAudioGeneration;
  if(!shouldPlay){
    stopHomePageAudioLoopMonitor();
    if(homePageAudioDecks.some(audio=>!audio.paused))fadeHomePageAudio(0,false,generation);
    return;
  }
  if(!homePageAudioDecks.some(audio=>!audio.paused)){
    homePageAudioActiveDeck=0;
    homePageAudioMix=[1,0];
    homePageAudioMasterVolume=0;
    applyHomePageAudioMix();
    homePageAudioStarting=true;
    homePageAudioDecks.forEach((audio,index)=>{audio.loop=true;if(index!==homePageAudioActiveDeck){audio.pause();audio.currentTime=0;}});
    homePageAudioDecks[homePageAudioActiveDeck].play().then(()=>{
      homePageAudioStarting=false;
      if(generation!==homePageAudioGeneration||!homePageAudioWanted){homePageAudioDecks[homePageAudioActiveDeck].pause();return;}
      startHomePageAudioLoopMonitor();
      fadeHomePageAudio(homePageAudioVolume,true,generation);
    }).catch(()=>{homePageAudioStarting=false;});
  }else {
    startHomePageAudioLoopMonitor();
    fadeHomePageAudio(homePageAudioVolume,true,generation);
  }
}
new MutationObserver(syncHomePageAudio).observe(document.body,{attributes:true,attributeFilter:['class']});
window.addEventListener('pointerdown',syncHomePageAudio,{passive:true});
window.addEventListener('keydown',syncHomePageAudio);
homePageAudio.addEventListener('canplay',syncHomePageAudio);
window.addEventListener('pageshow',syncHomePageAudio);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    homePageAudioDecks.forEach(audio=>audio.loop=true);
    return;
  }
  syncHomePageAudio();
});
syncHomePageAudio();


const playgroundPage=document.querySelector('.playground-page');
const playgroundRouteButton=document.querySelector('.playground-route');
function openPlayground(){
  document.body.classList.remove('playground-unlocked');
  socialsMotionActive=false;
  leftStartProgress=leftProgress;leftElapsed=0;leftTarget=1;
  document.body.classList.add('playground-screen');
  playgroundPage.hidden=false;
  playgroundPage.setAttribute('aria-hidden','false');
  playgroundPage.hidden=false;
}
playgroundRouteButton.addEventListener('click',openPlayground);
if(currentHashRoute()==='playground')openPlayground();
document.querySelector('.playground-password-form').addEventListener('submit',event=>{
  event.preventDefault();
  const passwordInput=document.querySelector('#playground-password');
  if(passwordInput.value==='dodaplayground'){
    passwordInput.value='';
    playgroundPage.hidden=true;
    playgroundPage.setAttribute('aria-hidden','true');
    document.body.classList.add('playground-unlocked');
  }else{
    document.querySelector('.playground-error').textContent='Incorrect password.';
    passwordInput.select();
  }
});

const playgroundControls=document.createElement('section');
playgroundControls.className='playground-controls';
playgroundControls.setAttribute('aria-label','Model controls');
const playgroundControlsToggle=document.createElement('button');
playgroundControlsToggle.type='button';
playgroundControlsToggle.className='playground-controls-toggle';
playgroundControlsToggle.textContent='Hide controls';
playgroundControlsToggle.addEventListener('click',()=>{
  playgroundControls.classList.toggle('is-collapsed');
  const collapsed=playgroundControls.classList.contains('is-collapsed');
  playgroundControlsToggle.textContent=collapsed?'Show controls':'Hide controls';
  playgroundControlsToggle.setAttribute('aria-expanded',String(!collapsed));
});
playgroundControlsToggle.setAttribute('aria-expanded','true');
playgroundControls.append(playgroundControlsToggle);
const appearanceRow=document.createElement('label');
appearanceRow.className='playground-appearance-control';
const appearanceCaption=document.createElement('span');appearanceCaption.textContent='Shader';
const appearanceSelect=document.createElement('select');
[['standard','Standard'],['faceted','Faceted edges'],['outline','Outline'],['wireframe','Wireframe']].forEach(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;appearanceSelect.append(option);});
appearanceRow.append(appearanceCaption,appearanceSelect);playgroundControls.append(appearanceRow);
const colorRow=document.createElement('label');colorRow.className='playground-appearance-control';
const colorCaption=document.createElement('span');colorCaption.textContent='Model colour';
const colorInput=document.createElement('input');colorInput.type='color';colorInput.value='#ffffff';colorInput.title='Model colour';
colorRow.append(colorCaption,colorInput);playgroundControls.append(colorRow);
const updateAppearance=()=>updatePlaygroundAppearance(appearanceSelect.value,colorInput.value);
appearanceSelect.addEventListener('input',updateAppearance);colorInput.addEventListener('input',updateAppearance);
const controlDefinitions=[['speed','Rotation speed',0,10,.05],['x','X direction',-1,1,.01],['y','Y direction',-1,1,.01],['z','Z direction',-1,1,.01],['scale','Scale',.1,3,.05],['zoom','Zoom',.25,3,.05]];
controlDefinitions.forEach(([key,label,min,max,step])=>{
  const row=document.createElement('label');
  const caption=document.createElement('span');
  caption.textContent=label;
  const output=document.createElement('output');
  const input=document.createElement('input');
  input.type='range';input.min=min;input.max=max;input.step=step;input.value=playgroundSettings[key];
  const update=()=>{playgroundSettings[key]=Number(input.value);output.value=Number(input.value).toFixed(2);};
  input.addEventListener('input',update);update();
  row.append(caption,output,input);playgroundControls.append(row);
});
document.body.append(playgroundControls);
syncPageFromHash();
