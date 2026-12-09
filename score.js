// A version owns its arrangement. Notes keep their identity even when their onset is shared.
const INSTRUMENTS = {
  guitar: {name:'吉他', en:'GUITAR', image:'guitar', hint:'拨弦清亮，适合旋律和扫弦'},
  bass: {name:'贝斯', en:'BASS', image:'bass', hint:'温暖低音，托住节奏'},
  drums: {name:'鼓组', en:'DRUMS', image:'drums', hint:'底鼓、军鼓和踩镲'},
  strings: {name:'合成弦乐', en:'STRINGS', image:'strings', hint:'缓缓起音，带一点弓弦的涩感'},
  epiano: {name:'电钢琴', en:'E-PIANO', image:'epiano', hint:'清亮琴槌，柔和余音'}
};
const PER_BAR = 8, PAGE_BARS = 4, MAX_BARS = 32;
const STORE = 'yuyoupu.studio.v2', LEGACY_STORE = 'yuyoupu.studio.v1';
const SCALE = [0,2,4,5,7,9,11], SOL = ['Do','Re','Mi','Fa','Sol','La','Si'];
const CHORDS = {C:[0,4,7],Dm:[0,3,7],Em:[0,3,7],F:[0,4,7],G:[0,4,7],Am:[0,3,7]};
const ROOT = {C:1,Dm:2,Em:3,F:4,G:5,Am:6};
const kit = ['底鼓','军鼓','踩镲'];
const clone = value => JSON.parse(JSON.stringify(value));
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const newId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);
const brushFor = () => ({d:1, len:2, oct:0, acc:0, chord:''});
const pitchOf = (type,n) => (type==='bass'?36:60) + SCALE[n.d-1] + 12*n.oct + n.acc;

function makeTrack(type, existing=[]) {
  const name=INSTRUMENTS[type].name, used=new Set(existing.map(t=>t.name));
  let label=name;
  for(let i=2;used.has(label);i++)label=name+' '+i;
  const track={id:newId(),type,name:label,muted:false};
  if(type==='drums')track.hits=[[],[],[]];else track.notes=[];
  return track;
}
function createSong(demo) {
  const tracks=['guitar','bass','drums'].map(type=>makeTrack(type));
  if(demo){
    const note=([s,len,d,oct=0])=>({id:newId(),s,len,d,oct,acc:0,chord:''});
    tracks[0].notes=[[0,3,3],[3,1,5],[4,3,6],[8,2,5],[10,2,3],[12,3,2],[16,3,1],[19,1,3],[20,2,5],[23,1,6],[24,3,5],[28,4,3]].map(note);
    tracks[1].notes=[[0,4,1],[6,2,5,-1],[8,4,6,-1],[14,2,3],[16,4,4],[22,2,1],[24,4,5],[28,2,2],[30,2,5,-1]].map(note);
    tracks[2].hits=[[0,4,8,14,16,20,24,30],[4,12,20,28],[0,2,4,6,8,10,12,14,16,18,20,22,24,26,28,30,31]];
  }
  return {id:newId(),name:demo?'午后摇摇游':'未命名曲谱',active:'A',versions:{A:{tempo:104,bars:4,tracks},B:null}};
}
function upgradeVersion(v) {
  if(!v)return null;
  if(Array.isArray(v.tracks))return v;
  const tracks=['guitar','bass','drums'].map(type=>{
    const track=makeTrack(type);
    // Identical legacy instruments in A and B are still the same logical track.
    track.id=type;
    if(type==='drums')track.hits=v.drums;
    else track.notes=v[type].map(note=>({...note,id:newId()}));
    return track;
  });
  return {tempo:v.tempo,bars:4,tracks};
}
function readLibrary(){
  const raw=localStorage.getItem(STORE)??localStorage.getItem(LEGACY_STORE);
  if(!raw)return {songs:[]};
  const data=JSON.parse(raw);
  for(const s of data.songs)for(const key of ['A','B'])s.versions[key]=upgradeVersion(s.versions[key]);
  return data;
}

const SCORE_FORMAT = 'yuyoupu-score';
function serializeScore(song){
  return JSON.stringify({format:SCORE_FORMAT,version:1,song},null,2);
}
function parseScore(text){
  const invalid=()=>{throw new Error('曲谱数据不完整，请重新导出后再试。');};
  const within=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
  const named=value=>typeof value==='string'&&value.trim().length>0;
  let file;
  try{file=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw new Error('文件无法读取，请选择鱼有谱导出的 JSON 曲谱。');}
  if(file?.format!==SCORE_FORMAT)throw new Error('请选择鱼有谱导出的 .yyp.json 曲谱。');
  if(file.version!==1)throw new Error('当前排练室不支持这份曲谱的文件版本。');
  const source=file.song, maxSteps=MAX_BARS*PER_BAR;
  if(!source||!named(source.name)||!['A','B'].includes(source.active)||!source.versions?.A||!source.versions[source.active])invalid();
  const trackIds=new Map();
  function decodeNote(n){
    if(!n||!within(n.s,0,maxSteps-1)||!within(n.len,1,maxSteps-n.s)||!within(n.d,1,7))invalid();
    const {s,len,d,oct=0,acc=0,chord=''}=n;
    if(!within(oct,-2,2)||!within(acc,-1,1)||typeof chord!=='string'||(chord&&!Object.hasOwn(CHORDS,chord)))invalid();
    return {id:newId(),s,len,d,oct,acc,chord};
  }
  function decodeVersion(v){
    if(!v||!within(v.tempo,45,200)||!within(v.bars,1,MAX_BARS)||!Array.isArray(v.tracks))invalid();
    const seen=new Set();
    const tracks=v.tracks.map(t=>{
      if(!t||typeof t.type!=='string'||!Object.hasOwn(INSTRUMENTS,t.type)||!named(t.name)||!named(t.id)||seen.has(t.id)||typeof t.muted!=='boolean')invalid();
      seen.add(t.id);
      if(!trackIds.has(t.id))trackIds.set(t.id,newId());
      const track={id:trackIds.get(t.id),type:t.type,name:t.name,muted:t.muted};
      if(t.type==='drums'){
        if(!Array.isArray(t.hits)||t.hits.length!==kit.length)invalid();
        track.hits=t.hits.map(row=>{
          if(!Array.isArray(row)||!row.every(s=>within(s,0,maxSteps-1)))invalid();
          return [...new Set(row)].sort((a,b)=>a-b);
        });
      }else{
        if(!Array.isArray(t.notes))invalid();
        track.notes=t.notes.map(decodeNote);
      }
      return track;
    });
    return {tempo:v.tempo,bars:v.bars,tracks};
  }
  return {id:newId(),name:source.name,active:source.active,versions:{
    A:decodeVersion(source.versions.A),B:source.versions.B==null?null:decodeVersion(source.versions.B)
  }};
}
function putNote(track,s,source,total){
  const {d,oct,acc,chord}=source;
  const len=clamp(source.len,1,total-s);
  const existing=track.notes.find(n=>n.s===s && pitchOf(track.type,n)===pitchOf(track.type,source) && n.chord===chord);
  if(existing){existing.len=len;return existing;}
  const event={id:newId(),s,len,d,oct,acc,chord};
  track.notes.push(event);
  track.notes.sort((a,b)=>a.s-b.s || pitchOf(track.type,b)-pitchOf(track.type,a));
  return event;
}
// Allocate independent screen rows wherever notes overlap, including sustained notes from the previous page.
function layoutNotes(track,start,end){
  const visible=track.notes.filter(n=>n.s<end && n.s+n.len>start)
    .sort((a,b)=>a.s-b.s || pitchOf(track.type,b)-pitchOf(track.type,a));
  const ends=[],rows=new Map();
  for(const note of visible){
    let row=ends.findIndex(stop=>stop<=note.s);
    if(row<0)row=ends.length;
    ends[row]=note.s+note.len; rows.set(note.id,row);
  }
  return {visible,rows,count:ends.length};
}
