const reader=document.querySelector('#reader');
const part=selector=>reader.querySelector(selector);
const stage=part('.stage');
const front=part('.front');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let active=null;


export function openBook(volume,trigger,entry,body,links,bookmark,preview,afterClose){
  if(active)return;
  part('h2').textContent=entry.title;
  part('.book-meta').replaceChildren(entry.category+'　／　'+entry.region,bookmark);
  part('.entry-body').replaceChildren(...body);
  part('.entry-links').replaceChildren(...links);
  part('.right').classList.toggle('multiple',links.length>2);
  const art=getComputedStyle(volume);
  reader.style.setProperty('--art',art.getPropertyValue('--cover'));
  for(const target of reader.querySelectorAll('.plate,.crest')){
    const image=volume.querySelector(target.matches('.crest')?'.emblem':'.inlay');
    target.replaceChildren(...(image?[image.cloneNode()]:[]));
  }
  const face=volume.cloneNode(true);
  face.querySelector('[data-favorite]')?.removeAttribute('data-favorite');
  face.querySelectorAll('img').forEach(img=>img.loading='eager');
  front.replaceChildren(face);
  active={volume,face,trigger,preview,afterClose,tracks:[],closing:false};
  reader.showModal();
  part('.copy').scrollTop=0;
  part('.right').scrollTop=0;
  volume.style.visibility='hidden';
  runTransition();
  preview.startImages();
}

// Integrate the tangent along the sheet so its arc length stays constant.
// The spine leads, then the free edge catches up as the sheet settles.
function paperFrames(width,start,end,sections,closingAt){
  const samples=32;
  const step=width/sections;
  const frames=Array.from({length:sections},()=>[]);
  const shadows=Array.from({length:sections},()=>[]);
  for(let k=0;k<=samples;k++){
    const t=k/samples;
    const progress=t*t*(3-2*t);
    const offset=start+(end-start)*t;
    const bend=Math.sin(Math.PI*progress);
    // When interrupted, ease from the current shape into the opposite curl.
    // Closing runs from higher offsets to lower ones.
    const mix=closingAt==null?0:closingAt>=end?1:
      Math.min(1,Math.max(0,(closingAt-offset)/.105));
    const direction=1-2*mix*mix*(3-2*mix);
    let x=0,z=0;
    for(let n=0;n<sections;n++){
      const u=(n+.5)/sections;
      const angle=Math.PI*progress+direction*1.48*bend*(.5-u);
      const transform='translate3d('+x+'px,0,'+z+'px) rotateY('+(-angle)+'rad)';
      frames[n].push({offset,transform});
      const shade=.045+.07*Math.exp(-u*7)+.26*bend*(.5+.5*Math.cos(angle*2-1));
      shadows[n].push({offset,opacity:shade});
      x+=step*Math.cos(angle);
      z+=step*Math.sin(angle);
    }
  }
  return frames.flatMap((row,n)=>[row,shadows[n]]).map(track=>[
    {...track[0],offset:0},...track,{...track.at(-1),offset:1}
  ]);
}

function bendPaper(sheet,width,start,end,play){
  const sections=18;
  const step=width/sections;
  const frames=paperFrames(width,start,end,sections);
  const animations=[];
  for(let n=0;n<sections;n++){
    const strip=sheet.children[n]||sheet.appendChild(document.createElement('span'));
    strip.className='strip';
    const ink=strip.firstChild||strip.appendChild(document.createElement('i'));
    strip.style.width=(step+(n===sections-1?0:1))+'px';
    strip.style.backgroundSize=(width*1.17)+'px 122%';
    strip.style.backgroundPosition=(-(width*.085+n*step))+'px center';
    animations.push(play(strip,frames[2*n],'linear'),play(ink,frames[2*n+1],'linear'));
  }
  return closingAt=>{
    if(closingAt<=start)return;
    const reversed=paperFrames(width,start,end,sections,closingAt);
    animations.forEach((a,i)=>a.effect.setKeyframes(reversed[i]));
  };
}

// Measure once at each endpoint. The moving stage carries the spine,
// while the cover and its illustrated reverse turn about that spine.
function runTransition(){
  const state=active;
  clearTracks();
  const from=state.volume.getBoundingClientRect();
  const target=stage.getBoundingClientRect();
  const spread=getComputedStyle(part('.verso')).display!=='none';
  const container=part(spread?'.verso':'.right');
  if(state.preview.parentNode!==container){
    container.append(state.preview);
    const links=part('.entry-links');
    if(spread)part('.right').append(links);
    else part('.entry-body p').after(links);
  }
  const scale=from.width/target.width;
  const dx=from.left-target.left;
  const dy=from.top+from.height/2-target.top-target.height/2;
  state.face.style.width=from.width+'px';
  state.face.style.transform='scale('+(1/scale)+')';
  part('.verso').inert=part('.right').inert=true;

  const duration=reduced.matches?0:1180;
  function play(el,frames,easing='cubic-bezier(.38,0,.25,1)'){
    const a=el.animate(frames,{duration,fill:'both',easing});
    state.tracks.push(a);
    return a;
  }
  const move=(x,y,s)=>'translate('+x+'px,'+y+'px) scale('+s+')';
  const flight=play(stage,[
    {transform:move(dx,dy,scale)},
    {transform:move(spread?-target.width*.32:0,-18,Math.max(.91,scale*1.04)),offset:.42},
    {transform:move(0,-18,Math.max(.94,scale)),offset:.84},
    {transform:move(0,0,1),offset:.96},
    {transform:move(0,0,1)}
  ]);
  play(part('.hinge'),[
    {transform:'rotateY(0deg)'},{transform:'rotateY(0deg)',offset:.13},
    {transform:'rotateY(-180deg)',offset:.72},{transform:'rotateY(-180deg)'}
  ],'cubic-bezier(.35,0,.45,1)');
  state.turnBack=[];
  reader.querySelectorAll('.sheet').forEach((sheet,i)=>{
    const start=.245+i*.115;
    const end=start+.485;
    if(!duration)return;
    const changeBend=bendPaper(sheet,target.width-7,start,end,play);
    const stack=crossing=>[
      {offset:0,opacity:0,zIndex:3-i,visibility:'hidden'},
      {offset:.12,opacity:0,visibility:'visible'},{offset:.18,opacity:1},
      {offset:crossing,zIndex:3-i},
      {offset:crossing+.0001,zIndex:5+i},
      {offset:end-.045,opacity:1},
      {offset:end,opacity:0,visibility:'hidden'},
      {offset:1,opacity:0,zIndex:5+i,visibility:'hidden'}
    ];
    const layer=play(sheet,stack(start+(end-start)*.36),'linear');
    state.turnBack.push(closingAt=>{
      changeBend(closingAt);
      // Move the stack crossover with the leading edge, without jumping on cancel.
      const crossing=start+(end-start)*.64;
      if(closingAt>crossing)layer.effect.setKeyframes(stack(crossing));
    });
  });
  for(const content of reader.querySelectorAll('.right > *, .verso > *, .return')){
    play(content,[{opacity:0},{offset:.86,opacity:0},{offset:.97,opacity:1},{opacity:1}],'linear');
  }
  play(part('.right'),[
    {transform:'scaleY('+(target.width*1.41/target.height)+')',opacity:0},
    {opacity:0,offset:.12},{opacity:1,offset:.2},
    {transform:'scaleY(1)',offset:.68},{transform:'scaleY(1)'}
  ]);
  play(part('.shadow'),[{opacity:0},{opacity:.76,offset:.24},{opacity:0,offset:.83},{opacity:0}]);
  play(part('.shade'),[{opacity:0},{opacity:1,offset:.58},{opacity:1}]);
  flight.onfinish=()=>{
    if(state!==active||flight!==state.tracks[0])return;
    if(state.closing)restoreShelf();
    else part('.verso').inert=part('.right').inert=false;
  };
}

function clearTracks(){
  for(const a of active.tracks)a.cancel();
  active.tracks=[];
}

function reverseTracks(){
  active.closing=true;
  part('.verso').inert=part('.right').inert=true;
  const star=active.volume.querySelector('.star');
  active.face.querySelector('.star').setAttribute('aria-pressed',star.getAttribute('aria-pressed'));
  const flight=active.tracks[0];
  const closingAt=flight.currentTime/flight.effect.getTiming().duration;
  for(const turn of active.turnBack)turn(closingAt);
  for(const a of active.tracks){
    a.playbackRate=-1.24;
    a.play();
  }
}

export function closeBook(){
  if(!active||active.closing)return;
  if(reduced.matches||!active.tracks[0].currentTime){restoreShelf();return}
  reverseTracks();
}

export function restoreShelf(){
  if(!active)return;
  const {volume,trigger,afterClose}=active;
  clearTracks();
  volume.style.visibility='';
  reader.close();
  active.preview.stopImages();
  active.preview.remove();
  part('.right').append(part('.entry-links'));
  front.replaceChildren();
  part('.book-meta').replaceChildren();
  part('.entry-body').replaceChildren();
  part('.entry-links').replaceChildren();
  part('h2').textContent='';
  active=null;
  trigger.focus({preventScroll:true});
  afterClose();
}
function requestClose(){
  if(active&&!active.closing)history.back();
}
part('.return').onclick=requestClose;
part('.shade').onclick=requestClose;
reader.oncancel=event=>{event.preventDefault();requestClose()};
window.addEventListener('resize',()=>{
  if(!active)return;
  if(active.closing){restoreShelf();return}
  runTransition();
  for(const a of active.tracks)a.finish();
});
