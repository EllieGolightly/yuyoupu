// Three synthesized instruments. No samples, downloads or audio permissions are needed.
class RehearsalSound {
  constructor() { this.ctx = null; this.buses = {}; this.muted = {}; }
  async ready() {
    if (!this.ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) throw new Error("此浏览器不支持网页音频");
      this.ctx = new Audio();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 5;
      const volume = this.ctx.createGain();
      volume.gain.value = 0.7;
      compressor.connect(volume).connect(this.ctx.destination);
      this.master = compressor;
      this.resetBuses();
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return this.ctx;
  }
  resetBuses() {
    if (!this.ctx) return;
    for (const bus of Object.values(this.buses)) bus.disconnect();
    this.buses = {};
  }
  bus(part) {
    if (!this.buses[part]) {
      const bus = this.ctx.createGain();
      bus.gain.value = this.muted[part] ? 0 : 1;
      bus.connect(this.master); this.buses[part] = bus;
    }
    return this.buses[part];
  }
  mute(part, value) {
    this.muted[part] = value;
    if (this.buses[part]) this.buses[part].gain.setTargetAtTime(value ? 0 : 1, this.ctx.currentTime, .009);
  }
  note(part, midi, time, duration, level = 1, trackId = part) {
    const c = this.ctx, hz = 440 * 2 ** ((midi - 69) / 12), bass = part === 'bass';
    if (part==='strings' || part==='epiano') return this.keysAndStrings(part,hz,time,duration,level,trackId);
    const amp = c.createGain(), filter = c.createBiquadFilter();
    const live = duration === null;
    const end = time + (live ? 8 : Math.max(.065, duration)), finish = end + (bass ? .09 : .17);
    filter.type = 'lowpass'; filter.Q.value = .65;
    filter.frequency.setValueAtTime(bass ? 1300 : 4200, time);
    filter.frequency.exponentialRampToValueAtTime(bass ? 340 : 1100, end);
    amp.gain.setValueAtTime(.0001, time);
    const peak = (bass ? .33 : .21) * level;
    amp.gain.exponentialRampToValueAtTime(peak, time + .009);
    amp.gain.exponentialRampToValueAtTime(Math.max(.001,peak * (bass ? .65 : .24)), end);
    amp.gain.exponentialRampToValueAtTime(.0001, finish);
    filter.connect(amp).connect(this.bus(trackId));
    const main = c.createOscillator(), overtone = c.createOscillator(), blend = c.createGain();
    main.type = bass ? 'triangle' : 'sawtooth'; main.frequency.value = hz;
    overtone.type = 'sine'; overtone.frequency.value = bass ? hz : hz * 2.004;
    blend.gain.value = bass ? .68 : .33;
    main.connect(filter); overtone.connect(blend).connect(filter);
    for (const osc of [main, overtone]) { osc.start(time); osc.stop(finish + .02); }
    main.onended = () => { main.disconnect(); overtone.disconnect(); blend.disconnect(); filter.disconnect(); amp.disconnect(); };
    return () => {
      const release = Math.max(time + .016, c.currentTime);
      if (release >= finish) return;
      if (amp.gain.cancelAndHoldAtTime) amp.gain.cancelAndHoldAtTime(release);
      else {
        amp.gain.cancelScheduledValues(release);
        amp.gain.setValueAtTime(Math.max(.001, peak * .6), release);
      }
      amp.gain.setTargetAtTime(.0001, release, .025);
      main.stop(release + .14); overtone.stop(release + .14);
    };
  }
  keysAndStrings(type,hz,start,duration,level,trackId) {
    const c=this.ctx, strings=type==='strings', live=duration===null;
    const hold=live?90:Math.max(.045,duration);
    const end=start+hold, tail=strings?.2:.31;
    const amp=c.createGain(), filter=c.createBiquadFilter();
    const attack=strings?Math.min(.16,hold*.65):.006;
    const peak=(strings?.14:.26)*level;
    amp.gain.setValueAtTime(.0001,start);
    amp.gain.linearRampToValueAtTime(peak,start+attack);
    if(!strings)amp.gain.setTargetAtTime(peak*.17,start+attack,.48);
    filter.type='lowpass';filter.Q.value=strings?.85:.5;
    filter.frequency.setValueAtTime(strings?680:4200,start);
    filter.frequency.exponentialRampToValueAtTime(strings?2000:1600,start+(strings?attack:.23));
    amp.connect(filter).connect(this.bus(trackId));
    const carrier=c.createOscillator(), color=c.createOscillator(), mix=c.createGain();
    carrier.frequency.value=hz;
    if(strings){
      carrier.type='sawtooth';carrier.detune.value=-4;
      color.type='triangle';color.frequency.value=hz;color.detune.value=6;
      mix.gain.value=.65;color.connect(mix).connect(amp);
    }else{
      carrier.type='sine';color.type='sine';color.frequency.value=hz*2;
      mix.gain.setValueAtTime(hz*.88,start);
      mix.gain.exponentialRampToValueAtTime(Math.max(1,hz*.035),start+.26);
      color.connect(mix).connect(carrier.frequency);
    }
    carrier.connect(amp);carrier.start(start);color.start(start);
    const release=when=>{
      if(amp.gain.cancelAndHoldAtTime)amp.gain.cancelAndHoldAtTime(when);
      else{
        const after=when-start;
        const gain=after<attack?peak*after/attack:strings?peak:peak*(.17+.83*Math.exp(-(after-attack)/.48));
        amp.gain.cancelScheduledValues(when);amp.gain.setValueAtTime(Math.max(.0001,gain),when);
      }
      amp.gain.setTargetAtTime(.0001,when,tail/5);
      carrier.stop(when+tail);color.stop(when+tail);
    };
    if(live){carrier.stop(end+tail);color.stop(end+tail);}else release(end);
    carrier.onended=()=>{carrier.disconnect();color.disconnect();mix.disconnect();filter.disconnect();amp.disconnect();};
    return ()=>{const now=Math.max(start+.008,c.currentTime);if(now<end)release(now);};
  }
  drum(kind, time, trackId='drums') {
    const c = this.ctx, bus = this.bus(trackId);
    if (kind === 0) {
      const osc=c.createOscillator(), env=c.createGain();
      osc.frequency.setValueAtTime(135,time); osc.frequency.exponentialRampToValueAtTime(47,time+.095);
      env.gain.setValueAtTime(.0001,time);env.gain.exponentialRampToValueAtTime(.72,time+.003);env.gain.exponentialRampToValueAtTime(.0001,time+.29);
      osc.connect(env).connect(bus);osc.start(time);osc.stop(time+.3);
      osc.onended=()=> {osc.disconnect();env.disconnect();};return;
    }
    const src=c.createBufferSource(), filter=c.createBiquadFilter(), env=c.createGain();
    src.buffer=this.noise;
    const hat=kind===2, length=hat?.07:.16;
    filter.type=hat?'highpass':'bandpass';filter.frequency.value=hat?6500:1750;filter.Q.value=hat?.65:.85;
    env.gain.setValueAtTime(hat?.15:.42,time);env.gain.exponentialRampToValueAtTime(.0001,time+length);
    src.connect(filter).connect(env).connect(bus);src.start(time);src.stop(time+length+.008);
    src.onended=()=>{src.disconnect();filter.disconnect();env.disconnect();};
    if (!hat) {
      const tone=c.createOscillator(), gain=c.createGain();tone.type='triangle';tone.frequency.value=180;
      gain.gain.setValueAtTime(.21,time);gain.gain.exponentialRampToValueAtTime(.0001,time+.09);
      tone.connect(gain).connect(bus);tone.start(time);tone.stop(time+.1);tone.onended=()=>{tone.disconnect();gain.disconnect();};
    }
  }
}
