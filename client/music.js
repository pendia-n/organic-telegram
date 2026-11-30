export function score(style) {
  const ride=style==='ride', beat=ride?.28:.223;
  const chords=ride?[[45,52,57],[41,48,53],[48,55,60],[43,50,55]]:[[38,45,50],[39,46,51],[36,43,48],[41,48,53]];
  const melody=ride?[0,2,1,2,1,0,2,1]:[0,0,1,0,2,1,0,1];
  let audio,bus,loop,next=0,index=0,enabled=true,playing=false;
  function tone(note,level,at,duration,wave){
    const osc=audio.createOscillator(), gain=audio.createGain();
    osc.type=wave;osc.frequency.value=440*2**((note-69)/12);
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.exponentialRampToValueAtTime(level,at+.016);
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    osc.connect(gain).connect(bus);osc.start(at);osc.stop(at+duration+.01);
  }
  function schedule(){
    if(audio.state!=='running')return;
    if(next<audio.currentTime)next=audio.currentTime+.04;
    while(next<audio.currentTime+.18){
      const chord=chords[Math.floor(index/8)%4],part=index%8;
      if(part%2===0)tone(chord[0]-12,.20,next,beat*1.7,'sine');
      if(part===0||part===4)for(const note of chord)tone(note,.040,next,beat*3.7,'triangle');
      if(ride||part%3!==2)tone(chord[melody[part]]+12,.105,next,beat*.9,'triangle');
      tone(part%2===0?31:77,.045,next,beat*.19,'sine');
      next+=beat;index++;
    }
  }
  function start(){
    playing=true;
    if(!enabled||loop)return;
    const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;
    if(!Audio)return;
    if(!audio){audio=new Audio();bus=audio.createGain();bus.connect(audio.destination);}
    bus.gain.value=.28;
    void audio.resume().catch(()=>{});
    loop=setInterval(schedule,75);
  }
  function pause(){
    playing=false;clearInterval(loop);loop=null;
    if(bus)bus.gain.value=0;
  }
  return {start,pause,toggle(){const wasPlaying=playing;enabled=!enabled;if(!enabled)pause();if(wasPlaying)start();return enabled;}};
}
