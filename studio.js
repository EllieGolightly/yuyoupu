'use strict';
const $ = id => document.getElementById(id);
const paths={
  play:'<path d="m6 3 13 9-13 9z"/>',pause:'<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>',
  back:'<path d="M5 5v14m13-13L8 12l10 6z"/>',loop:'<path d="m16 2 4 4-4 4M4 12V9a3 3 0 0 1 3-3h12M8 22l-4-4 4-4m12-2v3a3 3 0 0 1-3 3H5"/>',
  record:'<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>',tempo:'<path d="m9 3-5 18h15L14 3zm2 11 8-9M7 17h9"/>',
  library:'<path d="M4 4h4v15H4zm7 0h3v15h-3zm5 2 3-1 3 13-3 1z"/>',
  sliders:'<path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10M10 3v6m4 0v6m-8 0v6"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4m0 3v.1"/>',
  music:'<path d="M9 17V6l10-2v11M9 9l10-2"/><ellipse cx="6" cy="17" rx="3" ry="2"/><ellipse cx="16" cy="15" rx="3" ry="2"/>',
  pencil:'<path d="m4 16 11-11 4 4L8 20l-5 1zm10-10 4 4"/>',undo:'<path d="M9 5 4 10l5 5M5 10h8a6 6 0 0 1 6 6v2"/>',redo:'<path d="m15 5 5 5-5 5m4-5h-8a6 6 0 0 0-6 6v2"/>',
  pointer:'<path d="m4 3 5 17 3-7 7-3z"/>',tracks:'<path d="M3 5h13M7 11h14M3 17h12"/>',
  sound:'<path d="m3 9 4 0 5-4v14l-5-4H3zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  silent:'<path d="m3 9 4 0 5-4v14l-5-4H3zm13 0 5 6m0-6-5 6"/>',
  x:'<path d="m6 6 12 12m0-12L6 18"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6 8l1 12h10l1-12m-8 3v6m4-6v6"/>'
};
function icon(name){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
let songs=[],song,lastDeleted=null,emptyLibrary=false;
try{
  const data=readLibrary();songs=data.songs;lastDeleted=data.lastDeleted??null;
  song=songs.find(s=>s.id===data.current)||songs[0];
  emptyLibrary=!song&&data.current===null;
}catch{}
if(!song)song=createSong(!emptyLibrary);
const version=()=>song.versions[song.active];
const totalSteps=()=>version().bars*PER_BAR;
let activeId=version().tracks[0]?.id,selectedId=null,brush=brushFor(),layering=false,page=0;
const activeTrack=()=>version().tracks.find(t=>t.id===activeId);
const currentNote=()=>activeTrack()?.notes?.find(n=>n.id===selectedId);
const pageStart=()=>page*PAGE_BARS*PER_BAR;
const pageSize=()=>Math.min(PAGE_BARS*PER_BAR,totalSteps()-pageStart());
let undo=[],redo=[],playing=false,armed=false,loop=true,pausedStep=0;
let originTime=0,originStep=0,nextStep=0,timer,frame,playEpoch=0;
const held=new Map(),sound=new RehearsalSound();
const tickTime=()=>30/version().tempo;
const rawPosition=()=>playing?originStep+(sound.ctx.currentTime-originTime)/tickTime():pausedStep;
const wrap=n=>((n%totalSteps())+totalSteps())%totalSteps();
const btn=(text,fn,cls='')=>{const b=document.createElement('button');b.textContent=text;b.className=cls;b.onclick=fn;return b;};
function writeLibrary(data){
  localStorage.setItem(STORE,JSON.stringify(data));
  songs=data.songs;lastDeleted=data.lastDeleted??null;
  $('saveState').innerHTML='<span></span>已存本机';
}
function save(current=song){
  try{
    const data=readLibrary(),index=data.songs.findIndex(s=>s.id===current.id);
    // A tab still showing an old score must not recreate a deleted entry.
    if(index<0&&songs.some(s=>s.id===current.id))return false;
    if(index<0)data.songs.push(current);else data.songs[index]=current;
    data.current=current.id;writeLibrary(data);
    return true;
  }catch{if(current===song)$('saveState').textContent='本次未存盘';return false;}
}
function remember(){undo.push(JSON.stringify(song));if(undo.length>80)undo.shift();redo=[];}
function changed(){save();render();}
function deselect(){selectedId=null;layering=false;}
function repairView(){
  if(!activeTrack()){activeId=version().tracks[0]?.id;brush=brushFor();deselect();}
  pausedStep=clamp(pausedStep,0,totalSteps()-1);
  page=clamp(page,0,Math.ceil(version().bars/PAGE_BARS)-1);
  if(!currentNote() || currentNote().s>=totalSteps())deselect();
}
function travel(from,to){
  if(!from.length)return;
  stop();to.push(JSON.stringify(song));Object.assign(song,JSON.parse(from.pop()));deselect();repairView();changed();
}
function flash(msg){const box=$('toast');box.textContent=msg;box.classList.add('show');clearTimeout(flash.t);flash.t=setTimeout(()=>box.classList.remove('show'),1800);}
function voice(track,n,time,duration){
  const root=pitchOf(track.type,n),intervals=CHORDS[n.chord]||[0];
  const strum=track.type==='guitar'?.012:0;
  const releases=intervals.map((offset,i)=>sound.note(track.type,root+offset,time+strum*i,duration,intervals.length>1?.57:1,track.id));
  return ()=>releases.forEach(release=>release());
}
function audition(track,notes){
  if(!Array.isArray(notes))notes=[notes];
  const snapshot=clone(notes);
  sound.ready().then(c=>snapshot.forEach(n=>voice(track,n,c.currentTime+.012,Math.min(1.6,n.len*tickTime())))).catch(()=>flash('无法启用音频'));
}
function tapDrum(track,k){sound.ready().then(c=>sound.drum(k,c.currentTime+.01,track.id)).catch(()=>flash('无法启用音频'));}
function schedule(){
  const now=sound.ctx.currentTime,stepTime=tickTime(),total=totalSteps();
  while(originTime+(nextStep-originStep)*stepTime<now+.11){
    if(!loop && nextStep>=total)break;
    const time=originTime+(nextStep-originStep)*stepTime,step=wrap(nextStep);
    if(time>=now-.025){
      const when=Math.max(time,now);
      for(const track of version().tracks){
        if(track.muted)continue;
        if(track.type==='drums')track.hits.forEach((row,k)=>{if(row.includes(step))sound.drum(k,when,track.id);});
        else for(const n of track.notes)if(n.s===step)voice(track,n,when,Math.min(n.len,total-step)*stepTime*.94);
      }
    }
    nextStep++;
  }
}
function cursor(n){
  const p=clamp(n,0,totalSteps()-.001),offset=p-pageStart();
  $('playhead').hidden=offset<0||offset>=pageSize();
  $('playhead').style.left=clamp(offset/pageSize()*100,0,100)+'%';
  $('position').textContent=String(Math.floor(p/PER_BAR)+1).padStart(2,'0')+' : '+String(Math.floor(p%PER_BAR/2)+1).padStart(2,'0');
}
function animate(){
  if(!playing)return;
  const pos=Math.max(0,rawPosition());
  if(!loop&&pos>=totalSteps()){stop(0);return;}
  const tick=wrap(pos),nextPage=Math.floor(tick/(PAGE_BARS*PER_BAR));
  if(page!==nextPage){page=nextPage;deselect();render();}
  cursor(tick);frame=requestAnimationFrame(animate);
}
function transportUI(){
  $('play').innerHTML=icon(playing?'pause':'play')+'<b>'+(playing?'暂停':'播放')+'</b>';
  $('play').setAttribute('aria-label',playing?'暂停':'播放');
  $('record').classList.toggle('recording',armed);$('record').setAttribute('aria-pressed',String(armed));
  $('loop').classList.toggle('active',loop);$('loop').setAttribute('aria-pressed',String(loop));
}
async function play(){
  if(!version().tracks.length){flash('先添加一条音轨');return;}
  const epoch=++playEpoch;
  try{await sound.ready();}catch{flash('无法启用音频，请检查浏览器的声音权限');return;}
  if(epoch!==playEpoch||playing)return;
  playing=true;originStep=pausedStep;originTime=sound.ctx.currentTime+.035;nextStep=Math.ceil(originStep);
  transportUI();schedule();timer=setInterval(schedule,28);animate();
}
function stop(at){
  finishHeld();pausedStep=at??(playing?wrap(Math.max(0,rawPosition())):pausedStep);
  playing=false;playEpoch++;clearInterval(timer);cancelAnimationFrame(frame);sound.resetBuses();
  const nextPage=Math.floor(pausedStep/(PAGE_BARS*PER_BAR));
  if(page!==nextPage){page=nextPage;render();}
  cursor(pausedStep);transportUI();
}
function seek(step){const resume=playing;stop(step);if(resume)play();}
function setVersion(key){
  if(song.active===key)return;
  const resume=playing,step=Math.floor(wrap(Math.max(0,rawPosition())));stop(step);
  if(!song.versions[key]){remember();song.versions[key]=clone(version());flash('已把 A 版复制到 B 版');}
  song.active=key;deselect();repairView();changed();if(resume)play();
}
function changeBars(bars){
  if(bars===version().bars)return;
  const resume=playing,shorter=bars<version().bars;
  stop();remember();version().bars=bars;
  if(pausedStep>=totalSteps())pausedStep=0;
  page=Math.floor(pausedStep/(PAGE_BARS*PER_BAR));repairView();changed();
  if(shorter)flash('已缩短播放范围；调长可找回后面的小节');
  if(resume)play();
}
function chooseTrack(track){
  if(activeId!==track.id){finishHeld();activeId=track.id;brush=brushFor();deselect();}
  render();
}
function selectNote(track,n){
  if(activeId!==track.id)finishHeld();
  activeId=track.id;selectedId=n.id;brush={...n};layering=false;
  render();audition(track,n);
}
function setBrush(values,preview=true){
  const track=activeTrack(),n=currentNote();if(!track||track.type==='drums')return;
  if(n)remember();
  Object.assign(brush,values);
  if(n){
    Object.assign(n,values);
    if('len' in values){n.len=clamp(n.len,1,totalSteps()-n.s);brush.len=n.len;}
    save();
  }
  render();if(preview)audition(track,brush);
}
function setDegree(d,preview=true){
  const track=activeTrack(),n=currentNote();
  if(!layering||!n){setBrush({d,chord:''},preview);return;}
  const source={...brush,d,chord:''};
  const existing=track.notes.find(t=>t.s===n.s&&!t.chord&&pitchOf(track.type,t)===pitchOf(track.type,source));
  if(!existing){remember();putNote(track,n.s,source,totalSteps());}
  layering=false;changed();
  if(preview)audition(track,track.notes.filter(t=>t.s===n.s));
}
function place(track,s){
  chooseTrack(track);remember();const n=putNote(track,s,brush,totalSteps());
  selectedId=n.id;brush={...n};layering=false;changed();audition(track,n);
}
function remove(){
  if(!currentNote())return;
  remember();activeTrack().notes=activeTrack().notes.filter(n=>n.id!==selectedId);deselect();changed();
}
function toggleHit(track,k,s,preview=true){
  remember();const row=track.hits[k],i=row.indexOf(s);
  if(i<0){row.push(s);row.sort((a,b)=>a-b);if(preview)tapDrum(track,k);}else row.splice(i,1);
  changed();
}
function beatFromPointer(ev,el){const r=el.getBoundingClientRect();return pageStart()+clamp(Math.floor((ev.clientX-r.left)/r.width*pageSize()),0,pageSize()-1);}
function pitchText(n){return (n.acc===1?'♯':n.acc===-1?'♭':'')+(n.chord||n.d)+(n.oct>0?'̇'.repeat(n.oct):'̣'.repeat(-n.oct));}
const durationChoices=[[1,'半拍'],[2,'1 拍'],[4,'2 拍'],[8,'4 拍']];
function makeTrackLabel(track){
  const label=document.createElement('div'),spec=INSTRUMENTS[track.type];
  label.className='track-label '+track.type+(activeId===track.id?' selected':'');
  const pick=btn('',()=>chooseTrack(track),'track-pick');
  pick.setAttribute('aria-label','编辑'+track.name);pick.setAttribute('aria-pressed',String(activeId===track.id));
  const image=document.createElement('img');image.alt='';image.src='assets/'+spec.image+'.png';
  const copy=document.createElement('span'),title=document.createElement('b'),sub=document.createElement('small');
  title.textContent=track.name;sub.textContent=spec.en;copy.append(title,sub);pick.append(image,copy);
  const mute=btn('',()=>{remember();track.muted=!track.muted;sound.mute(track.id,track.muted);changed();},'mute'+(track.muted?' muted':''));
  mute.innerHTML=icon(track.muted?'silent':'sound');mute.title=(track.muted?'取消静音':'静音')+track.name;
  mute.setAttribute('aria-label',mute.title);mute.setAttribute('aria-pressed',String(track.muted));label.append(pick,mute);
  return label;
}
function noteElement(track,n,layout,lane){
  const start=pageStart(),end=start+pageSize();
  const left=Math.max(start,n.s),right=Math.min(end,n.s+n.len);
  const e=btn(pitchText(n),ev=>{ev.stopPropagation();selectNote(track,n);},'event'+(track.id===activeId&&n.id===selectedId?' chosen':''));
  e.dataset.noteId=n.id;e.setAttribute('aria-label',track.name+' '+pitchText(n)+'，第'+(n.s+1)+'格，'+n.len/2+'拍');
  e.style.left=(left-start)/pageSize()*100+'%';
  e.style.width='calc('+(right-left)/pageSize()*100+'% - 4px)';
  e.style.top=(layout.count>1?6+layout.rows.get(n.id)*22:clamp(39-(n.d-1)*4-n.oct*6,4,41))+'px';
  if(n.s+n.len>end)return e;
  const grip=document.createElement('span');grip.className='resize';grip.title='拖动改变时值';
  grip.onpointerdown=ev=>{
    ev.stopPropagation();ev.preventDefault();const startX=ev.clientX,old=n.len,w=lane.getBoundingClientRect().width;
    let newLen=old;grip.setPointerCapture(ev.pointerId);
    grip.onpointermove=me=>{
      newLen=clamp(old+Math.round((me.clientX-startX)/w*pageSize()),1,totalSteps()-n.s);
      e.style.width='calc('+(Math.min(end,n.s+newLen)-left)/pageSize()*100+'% - 4px)';
    };
    grip.onpointerup=()=>{grip.onpointermove=null;if(newLen!==old){remember();n.len=newLen;}activeId=track.id;selectedId=n.id;brush={...n};layering=false;changed();};
    grip.onpointercancel=()=>{grip.onpointermove=null;renderTimeline();};
  };
  grip.onclick=ev=>ev.stopPropagation();e.appendChild(grip);return e;
}
function renderTimeline(){
  const box=$('trackContents'),ruler=$('ruler'),start=pageStart(),visible=pageSize(),end=start+visible;
  box.replaceChildren();ruler.replaceChildren();
  for(let s=start;s<end;s+=PER_BAR)ruler.appendChild(btn(String(s/PER_BAR+1).padStart(2,'0'),()=>seek(s)));
  $('pager').hidden=version().bars<=PAGE_BARS;
  $('pagePrev').disabled=page===0;$('pageNext').disabled=end>=totalSteps();
  $('pageLabel').textContent=(start/PER_BAR+1)+'–'+end/PER_BAR+' / '+version().bars;
  $('emptyTracks').hidden=version().tracks.length>0;
  for(const track of version().tracks){
    const label=makeTrackLabel(track),lane=document.createElement('div');
    lane.className='lane '+track.type+(track.muted?' muted':'');lane.dataset.trackId=track.id;
    lane.style.backgroundSize=[PER_BAR,2,1,16].map(n=>n/visible*100+'% 100%').join(',');
    lane.onclick=ev=>{
      const s=beatFromPointer(ev,lane);
      if(track.type==='drums'){
        const y=(ev.clientY-lane.getBoundingClientRect().top)/lane.clientHeight;
        chooseTrack(track);toggleHit(track,clamp(2-Math.floor(y*3),0,2),s);
      }else place(track,s);
    };
    if(track.type==='drums'){
      track.hits.forEach((row,k)=>row.filter(s=>s>=start&&s<end).forEach(s=>{
        const h=btn('',ev=>{ev.stopPropagation();chooseTrack(track);toggleHit(track,k,s);},'hit kind'+k);
        h.style.cssText='left:calc('+(s-start)/visible*100+'% + 3px);width:calc('+100/visible+'% - 6px);top:'+(43-k*16)+'px';
        h.setAttribute('aria-label',kit[k]+' 第'+(s+1)+'格，点击移除');lane.appendChild(h);
      }));
    }else{
      const layout=layoutNotes(track,start,end);
      label.style.height=lane.style.height=Math.max(64,layout.count*22+12)+'px';
      layout.visible.forEach(n=>lane.appendChild(noteElement(track,n,layout,lane)));
    }
    box.append(label,lane);
  }
}
function renderInspector(){
  const track=activeTrack();$('inspector').hidden=!track;if(!track)return;
  const drum=track.type==='drums',n=currentNote();
  $('inspector').className='inspector panel '+track.type;$('insTitle').textContent=track.name+(drum?'节奏台':'演奏台');
  $('pitched').hidden=drum;$('percussion').hidden=!drum;
  $('removeNote').hidden=$('clearSelect').hidden=!n;
  $('editState').textContent=drum?'每格半拍':n?'第 '+(Math.floor(n.s/PER_BAR)+1)+' 小节':'待放入音符';
  $('timelineTip').textContent=drum?'点鼓点格子添加或移除，三行依次为踩镲、军鼓、底鼓':'点空格放音符，选中后可以叠音或改时值';
  if(drum){renderDrums(track);return;}
  $('oct').textContent=brush.oct>0?'+'+brush.oct:String(brush.oct);$('octDown').disabled=brush.oct<=-2;$('octUp').disabled=brush.oct>=2;
  $('accidental').textContent=brush.acc===1?'♯':brush.acc===-1?'♭':'♮';$('accidental').classList.toggle('changed',brush.acc!==0);
  [...$('keys').children].forEach((b,i)=>b.classList.toggle('on',i===brush.d-1));
  [...$('lengths').children].forEach((b,i)=>b.classList.toggle('on',durationChoices[i][0]===brush.len));
  $('chords').parentElement.hidden=track.type==='bass';[...$('chords').children].forEach(b=>b.classList.toggle('on',b.textContent===brush.chord));
  $('layerRow').hidden=!n;
  if(n){
    const siblings=track.notes.filter(t=>t.s===n.s);
    $('stack').setAttribute('aria-pressed',String(layering));$('stackHint').textContent=layering?'点一个简谱音加到同一拍':siblings.length>1?'同拍音符':'';
    const group=$('sameStep');group.replaceChildren();
    if(siblings.length>1)for(const sibling of siblings){
      const key=btn(pitchText(sibling),()=>selectNote(track,sibling),sibling===n?'on':'');
      key.setAttribute('aria-label','选中同拍音符 '+pitchText(sibling));group.appendChild(key);
    }
  }
}
function renderDrums(track){
  const grid=$('drumGrid'),start=pageStart(),size=pageSize();grid.replaceChildren();
  grid.style.gridTemplateColumns='47px repeat('+size+',minmax(12px,1fr))';
  [2,1,0].forEach(k=>{
    grid.appendChild(btn(kit[k],()=>tapDrum(track,k),'drum-caption'));
    for(let s=start;s<start+size;s++){
      const hit=track.hits[k].includes(s),b=btn('',()=>toggleHit(track,k,s),'drum-step'+(hit?' on':'')+(s%PER_BAR===0?' barstart':''));
      b.setAttribute('aria-label',kit[k]+' 第'+(s+1)+'格');b.setAttribute('aria-pressed',String(hit));grid.appendChild(b);
    }
  });
}
function render(){
  $('songName').textContent=song.name;$('tempo').value=version().tempo;$('bars').value=version().bars;
  for(const t of version().tracks)if(sound.muted[t.id]!==t.muted)sound.mute(t.id,t.muted);
  for(const key of ['A','B']){const b=$('ver'+key);b.classList.toggle('on',song.active===key);b.setAttribute('aria-pressed',String(song.active===key));}
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
  $('play').disabled=$('record').disabled=version().tracks.length===0;
  renderTimeline();renderInspector();transportUI();cursor(playing?wrap(Math.max(0,rawPosition())):pausedStep);
}
function finishKey(d){
  const entry=held.get(d);if(!entry)return;held.delete(d);entry.release?.();
  if(entry.recorded){
    const elapsed=Math.max(0,rawPosition()-entry.start),len=clamp(Math.round(elapsed),1,totalSteps()-entry.s);
    remember();putNote(entry.track,entry.s,{...entry.n,len},totalSteps());changed();
  }
  $('keys').children[d-1]?.classList.remove('pressed');
}
function finishHeld(){for(const d of [...held.keys()])finishKey(d);}
function keyDown(d){
  const track=activeTrack();if(!track||held.has(d))return;
  if(track.type==='drums'){
    if(d<=3){
      const s=wrap(Math.round(rawPosition()));
      if(armed&&playing&&!track.hits[d-1].includes(s))toggleHit(track,d-1,s);else tapDrum(track,d-1);
    }return;
  }
  const n={...brush,d,chord:''},entry={recorded:armed&&playing,track,n};
  if(entry.recorded){entry.start=Math.max(0,rawPosition());entry.s=wrap(Math.round(entry.start));}
  else if(layering){setDegree(d,true);return;}
  else setBrush({d,chord:''},false);
  held.set(d,entry);
  sound.ready().then(c=>{
    if(held.get(d)===entry)entry.release=voice(track,n,c.currentTime+.007,null);
    else voice(track,n,c.currentTime+.007,.08);
  }).catch(()=>flash('无法启用音频'));
  $('keys').children[d-1].classList.add('pressed');
}
function openModal(title){$('modalTitle').textContent=title;$('modalBody').replaceChildren();$('modal').showModal();return $('modalBody');}
function loadSong(next,alreadySaved=false){
  stop(0);song=next;activeId=version().tracks[0]?.id;deselect();brush=brushFor();armed=false;undo=[];redo=[];page=0;
  if(!alreadySaved)save();
  render();
}
function openRemainingSong(data){
  const next=data.songs.find(s=>s.id===data.current)||data.songs[0];
  loadSong(next||createSong(false),true);
  if(!next)$('saveState').textContent='空白曲谱';
}
window.addEventListener('storage',event=>{
  if(event.key!==STORE||!event.newValue)return;
  const data=readLibrary();
  const lostCurrent=songs.some(s=>s.id===song.id)&&!data.songs.some(s=>s.id===song.id);
  if(lostCurrent)openRemainingSong(data);
  songs=data.songs;lastDeleted=data.lastDeleted??null;
  if($('modal').open&&$('modalTitle').textContent==='我的曲谱')showLibrary();
});
function downloadScore(s){
  const blob=new Blob([serializeScore(s)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=(s.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim()||'鱼有谱')+'.yyp.json';
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function importScoreFile(file){
  return file.text().then(text=>{
    const next=parseScore(text);
    const names=new Set([...songs,...readLibrary().songs].map(s=>s.name));
    if(names.has(next.name)){
      const base=next.name;
      let n=1;
      do{next.name=base+'（副本'+(n===1?'':' '+n)+'）';n++;}while(names.has(next.name));
    }
    if(!save(next))throw new Error('无法保存这份曲谱，请检查浏览器的可用存储空间。');
    loadSong(next,true);$('modal').close();flash('已导入「'+next.name+'」');
  });
}
function changeLibraryEntry(id,restore=false){
  try{
    finishHeld();
    const data=readLibrary();
    if(restore){
      const removed=data.lastDeleted;
      if(removed?.song.id!==id){showLibrary();return;}
      data.songs.splice(removed.index,0,removed.song);
      data.current=id;delete data.lastDeleted;
      writeLibrary(data);loadSong(removed.song,true);
    }else{
      const index=data.songs.findIndex(s=>s.id===id);
      if(index<0){showLibrary();return;}
      const [removed]=data.songs.splice(index,1);
      data.lastDeleted={song:removed,index};
      if(data.current===id||song.id===id)data.current=data.songs[0]?.id??null;
      writeLibrary(data);
      if(song.id===id)openRemainingSong(data);
    }
    showLibrary();
  }catch{
    const notice=$('modalBody').querySelector('[role="alert"]');
    if(notice)notice.textContent='无法保存更改，请检查浏览器存储后重试。';
  }
}
function confirmScoreRemoval(s){
  const body=openModal('删除曲谱'),prompt=document.createElement('p');
  prompt.textContent='删除「'+s.name+'」及其 A/B 版本？你可以在曲谱列表撤销最近一次删除。';
  const actions=document.createElement('div');actions.className='library-actions';
  const cancel=btn('取消',showLibrary,'action');
  actions.append(cancel,btn('确认删除',()=>changeLibraryEntry(s.id),'action delete-confirm'));
  const status=document.createElement('p');status.className='import-error';status.setAttribute('role','alert');
  body.append(prompt,actions,status);cancel.focus();
}
function showLibrary(){
  const b=openModal('我的曲谱');for(const s of songs){
    const entry=document.createElement('div');entry.className='library-entry';
    const row=btn('',()=>{loadSong(s);$('modal').close();},'lib-row');
    const title=document.createElement('strong');title.textContent=s.name;const meta=document.createElement('small');meta.textContent=s.id===song.id?'当前曲谱':'打开';row.append(title,meta);
    const download=btn('导出',()=>downloadScore(s),'score-export');
    const remove=btn('删除',()=>confirmScoreRemoval(s),'score-export score-delete');
    remove.setAttribute('aria-label','删除「'+s.name+'」');
    download.setAttribute('aria-label','导出「'+s.name+'」');entry.append(row,download,remove);b.appendChild(entry);
  }
  if(lastDeleted){
    const id=lastDeleted.song.id;
    const recovery=document.createElement('div');recovery.className='score-recovery';
    const message=document.createElement('span');message.textContent='已删除「'+lastDeleted.song.name+'」';
    recovery.append(message,btn('撤销删除',()=>changeLibraryEntry(id,true),'score-export'));b.appendChild(recovery);
  }
  const actions=document.createElement('div');actions.className='library-actions';
  const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.hidden=true;
  const status=document.createElement('p');status.className='import-error';status.setAttribute('role','alert');
  const openFile=btn('导入曲谱',()=>input.click(),'action');
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    openFile.disabled=true;status.textContent='';
    try{await importScoreFile(file);}
    catch(error){status.textContent=error.message||'无法导入，请重新选择曲谱文件。';}
    finally{input.value='';openFile.disabled=false;}
  };
  actions.append(btn('＋ 新建空白曲谱',()=>{loadSong(createSong(false));$('modal').close();rename();},'action'),openFile);
  b.append(actions,input,status);
}
function rename(){
  const b=openModal('修改曲名'),input=document.createElement('input');input.className='dialog-input';input.maxLength=40;input.value=song.name;input.setAttribute('aria-label','曲名');b.appendChild(input);
  const commit=()=>{const name=input.value.trim();if(!name){input.focus();return;}if(name!==song.name){remember();song.name=name;changed();}$('modal').close();};
  b.appendChild(btn('保存曲名',commit,'action'));input.onkeydown=e=>{if(e.key==='Enter')commit();};input.select();
}
function previewInstrument(type){
  const track={id:'preview',type};
  if(type==='drums'){tapDrum(track,1);return;}
  audition(track,{...brushFor(),d:1,chord:type==='bass'?'':'C',len:4});
}
function showInstruments(edit=false){
  const current=activeTrack(),b=openModal(edit?'音轨设置':'添加音轨');
  for(const [type,spec] of Object.entries(INSTRUMENTS)){
    if(edit && ((current.type==='drums')!==(type==='drums')))continue;
    const row=document.createElement('div');row.className='instrument-item';
    const img=document.createElement('img');img.alt='';img.src='assets/'+spec.image+'.png';
    const copy=document.createElement('div');copy.className='instrument-copy';
    const name=document.createElement('strong');name.textContent=spec.name;
    const hint=document.createElement('small');hint.textContent=spec.hint;copy.append(name,hint);
    const preview=btn('试听',()=>previewInstrument(type),'preview-tone');preview.setAttribute('aria-label','试听'+spec.name);
    const isCurrent=edit&&current.type===type;
    const action=btn(edit?(isCurrent?'当前音色':'换用'):'加入',()=>{
      finishHeld();remember();
      const others=version().tracks.filter(t=>t!==current || !edit);
      const next=makeTrack(type,others);
      if(edit){
        current.type=type;current.name=next.name;activeId=current.id;
        // Existing notes, including custom intervals and chord voicings, stay on this track.
      }else{version().tracks.push(next);activeId=next.id;}
      deselect();brush=brushFor();changed();$('modal').close();
    });
    action.disabled=isCurrent;action.setAttribute('aria-label',(edit?'换用':'加入')+spec.name);row.append(img,copy,preview,action);b.appendChild(row);
  }
  if(edit)b.appendChild(btn('移除「'+current.name+'」音轨',()=>{
    const resume=playing;stop();remember();version().tracks=version().tracks.filter(t=>t!==current);
    deselect();repairView();if(!activeTrack())armed=false;changed();$('modal').close();flash('音轨已移除，可点撤销找回');
    if(resume&&activeTrack())play();
  },'track-remove'));
}
$('helpBtn').onclick=()=>{
  const b=openModal('怎么玩');b.className='guide';
  for(const message of [
    '点「添加音轨」挑乐器，同一种可以加好几轨。点音轨名切换演奏台，小喇叭单独静音。演奏台右上角的设置可以换音色或移除整轨。',
    '乐曲可选 1–32 小节。每页显示四小节，箭头可以翻页。缩短会暂时收起后面的音符和鼓点，调长就能接着编辑。',
    '先点简谱选音，再点时间线空格放入。选中已有音符可以改音高、八度、时值，或点「删除音符」。按 × 结束选中。',
    '想同时弹 1 和 3？先选中 1，再点「＋ 叠音」和 3。点同拍音符的小按钮，可以单独调整或删除其中一个。快捷和弦也能直接放进旋律轨。',
    '点圆形录入键播放，用数字键 1–7 或按住屏幕琴键弹奏。可以同时按多个音，松手时分别记录时值。鼓组用 1、2、3 敲底鼓、军鼓和踩镲。',
    '第一次点 B 会复制 A，之后两个版本的轨道、小节和音符独立保存。「我的曲谱」可以新建空白作品。'
  ]){const p=document.createElement('p');p.textContent=message;b.appendChild(p);}
};
$('modal').addEventListener('close',()=>{$('modalBody').className='';});$('modalClose').onclick=()=>$('modal').close();
$('modal').addEventListener('click',e=>{if(e.target===$('modal')&&!e.target.matches(':hover'))$('modal').close();});
$('studioNav').onclick=()=>{if($('modal').open)$('modal').close();$('timeline').scrollIntoView({block:'nearest'});};
$('libraryNav').onclick=showLibrary;$('renameBtn').onclick=rename;
$('addTrack').onclick=()=>showInstruments();$('trackSettings').onclick=()=>showInstruments(true);
for(let n=1;n<=MAX_BARS;n++)$('bars').appendChild(new Option(n+' 小节',String(n)));
$('bars').onchange=e=>changeBars(Number(e.target.value));
function pageTo(i){deselect();seek(i*PAGE_BARS*PER_BAR);render();}
$('pagePrev').onclick=()=>pageTo(page-1);$('pageNext').onclick=()=>pageTo(page+1);
$('stack').onclick=()=>{layering=!layering;renderInspector();};
$('play').onclick=()=>playing?stop():play();$('restart').onclick=()=>seek(0);
$('loop').onclick=()=>{const s=wrap(Math.max(0,rawPosition()));loop=!loop;if(playing)seek(s);transportUI();};
$('record').onclick=()=>{if(armed)finishHeld();armed=!armed;transportUI();if(armed){flash(activeTrack()?.type==='drums'?'录入中，用 1–3 敲鼓':'录入中，按住数字键 1–7 演奏');if(!playing)play();}};
$('tempo').onchange=()=>{
  const input=$('tempo');if(!input.value){input.value=version().tempo;return;}
  const value=clamp(Math.round(Number(input.value)),45,200);if(!Number.isFinite(value))return;
  if(value===version().tempo){input.value=value;return;}const resume=playing;stop();remember();version().tempo=value;changed();if(resume)play();
};
$('undo').onclick=()=>travel(undo,redo);$('redo').onclick=()=>travel(redo,undo);
$('verA').onclick=()=>setVersion('A');$('verB').onclick=()=>setVersion('B');
$('clearSelect').onclick=()=>{deselect();render();};$('removeNote').onclick=remove;
$('octDown').onclick=()=>setBrush({oct:clamp(brush.oct-1,-2,2)});$('octUp').onclick=()=>setBrush({oct:clamp(brush.oct+1,-2,2)});
$('accidental').onclick=()=>setBrush({acc:brush.acc===0?1:brush.acc===1?-1:0,chord:''});
for(let i=1;i<=7;i++){
  const b=btn('',ev=>{if(ev.detail===0)setDegree(i);});b.innerHTML='<b>'+i+'</b><small>'+SOL[i-1]+'</small>';b.setAttribute('aria-label','简谱 '+i+' '+SOL[i-1]);
  b.onpointerdown=ev=>{if(ev.button!==0)return;b.setPointerCapture(ev.pointerId);keyDown(i);};
  b.onpointerup=b.onpointercancel=()=>finishKey(i);$('keys').appendChild(b);
}
durationChoices.forEach(([n,label])=>$('lengths').appendChild(btn(label,()=>setBrush({len:n}))));
Object.keys(CHORDS).forEach(name=>$('chords').appendChild(btn(name,()=>setBrush({chord:name,d:ROOT[name],acc:0}))));
window.addEventListener('keydown',e=>{
  if(e.isComposing||$('modal').open||e.target.matches('input,textarea,select,[contenteditable=true]'))return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)travel(redo,undo);else travel(undo,redo);return;}
  if(e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;
  if(/^[1-7]$/.test(e.key)){e.preventDefault();keyDown(Number(e.key));}
  else if(e.code==='Space'){e.preventDefault();playing?stop():play();}
  else if(e.key==='Delete'||e.key==='Backspace'){if(currentNote()){e.preventDefault();remove();}}
  else if(e.key==='Escape'){deselect();render();}
});
window.addEventListener('keyup',e=>{if(/^[1-7]$/.test(e.key))finishKey(Number(e.key));});
window.addEventListener('blur',finishHeld);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop();});
render();if(emptyLibrary)$('saveState').textContent='空白曲谱';else save();cursor(0);
