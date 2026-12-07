'use strict';
const SEQ=['K','M','U','R','E','S','N','A','P','T','L','W','I','.','J','Z','=','F','O','Y',',','V','G','5','/','Q','9','2','H','3','8','B','?','4','7','C','1','D','6','0','X'];
const CODE={A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..','0':'-----','1':'.----','2':'..---','3':'...--','4':'....-','5':'.....','6':'-....','7':'--...','8':'---..','9':'----.','.':'.-.-.-',',':'--..--','?':'..--..','/':'-..-.','=':'-...-'};
const ids=['startLesson','endLesson','count','lengthMode','charWpm','effWpm','tone','gapMode','delay','prosigns','readCharGap','readWordGap','readRate','readBeep','cwVolume'];const $=id=>document.getElementById(id);let noiseSource=null,noiseGain=null,noiseTimer=null,noiseEnabled=false,noiseVariation=1;let scheduled=[],audioEnd=0,markers=[];let ctx=null,osc=null,gain=null,cwMasterGain=null,groups=[],events=[],cursor=0,offset=0,startedAt=0,timer=null,playing=false,paused=false,done=false,token=0,completed=0,settings=null;
const excluded=()=>[...document.querySelectorAll('#exclusions input:checked')].map(e=>e.value);
function alphabet(){let first=+$('startLesson').value,last=+$('endLesson').value;if(first<1||last>40||first>last)return [];return SEQ.slice(first===1?0:first,last+1).filter(c=>!excluded().includes(c));}
function updateAlphabet(){$('alphabet').textContent=alphabet().join(' ')||'–';}
function save(){const obj={};ids.forEach(id=>obj[id]=$(id).type==='checkbox'?$(id).checked:$(id).value);obj.excluded=excluded();obj.noiseEnabled=noiseEnabled;try{localStorage.setItem('cw-mobile-test-settings',JSON.stringify(obj));}catch(e){}}
function load(){try{const x=JSON.parse(localStorage.getItem('cw-mobile-test-settings')||'{}');ids.forEach(id=>{if(x[id]!==undefined){if($(id).type==='checkbox')$(id).checked=!!x[id];else $(id).value=x[id];}});document.querySelectorAll('#exclusions input').forEach(e=>e.checked=(x.excluded||[]).includes(e.value));noiseEnabled=!!x.noiseEnabled;}catch(e){}updateNoiseUI();updateAlphabet();}
function setCwVolume(){const v=Math.max(0,Math.min(100,Number($('cwVolume').value)||0));$('cwVolumeValue').textContent=v+' %';if(cwMasterGain&&ctx)cwMasterGain.gain.setTargetAtTime(v/500,ctx.currentTime,0.012);}
function updateNoiseUI(){const v=Number($('noiseVolume').value);$('noiseVolumeValue').textContent=v+' %';$('noiseToggle').textContent=noiseEnabled?'Rauschen: Ein':'Rauschen: Aus';$('noiseToggle').setAttribute('aria-pressed',String(noiseEnabled));$('noiseToggle').classList.toggle('primary',noiseEnabled);updateNoiseGain();}
function updateNoiseGain(){if(!noiseGain||!ctx)return;const v=Math.max(0,Math.min(100,Number($('noiseVolume').value)||0));noiseGain.gain.setTargetAtTime((v/100)*0.20*noiseVariation,ctx.currentTime,.07);}
function stopNoise(){if(noiseTimer!==null){clearInterval(noiseTimer);noiseTimer=null;}if(noiseSource){try{noiseSource.stop();}catch(e){}try{noiseSource.disconnect();}catch(e){}noiseSource=null;}if(noiseGain){try{noiseGain.disconnect();}catch(e){}noiseGain=null;}}
function startNoise(){stopNoise();if(!noiseEnabled||!ctx||!playing||paused)return;
 const length=Math.floor(ctx.sampleRate*3),buffer=ctx.createBuffer(1,length,ctx.sampleRate),data=buffer.getChannelData(0);
 for(let i=0;i<length;i++)data[i]=Math.random()*2-1;
 const source=ctx.createBufferSource();source.buffer=buffer;source.loop=true;
 const high=ctx.createBiquadFilter();high.type='highpass';high.frequency.value=230;
 const low=Array.from({length:5},()=>{const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=2000;f.Q.value=Math.SQRT1_2;return f;});
 noiseGain=ctx.createGain();noiseGain.gain.value=0;
 source.connect(high);let previous=high;for(const filter of low){previous.connect(filter);previous=filter;}previous.connect(noiseGain);noiseGain.connect(ctx.destination);
 noiseSource=source;noiseVariation=1;updateNoiseGain();source.start();
 noiseTimer=setInterval(()=>{if(!ctx||!noiseGain)return;noiseVariation=Math.max(.65,Math.min(1.25,noiseVariation+(Math.random()-.5)*.16));updateNoiseGain();},300);
}
function integer(id,min,max){const n=Number($(id).value);if(!Number.isInteger(n)||n<min||n>max)throw Error(`${id}: Wert muss zwischen ${min} und ${max} liegen.`);return n;}
function config(){const first=integer('startLesson',1,40),last=integer('endLesson',1,40);if(first>last)throw Error('Startlektion darf nicht größer als Endlektion sein.');const count=integer('count',1,500),eff=integer('effWpm',3,60),tone=integer('tone',300,1200),delay=integer('delay',0,10);let char=integer('charWpm',5,60);if(eff>char){char=eff;$('charWpm').value=char;}const abc=alphabet();if(!abc.length)throw Error('Keine Zeichen verfügbar.');return {abc,count,char,eff,tone,delay,prosigns:$('prosigns').checked,gapMode:$('gapMode').value,lengthMode:$('lengthMode').value};}
function generate(s){return Array.from({length:s.count},()=>{const n=s.lengthMode==='random'?2+Math.floor(Math.random()*6):Number(s.lengthMode);return Array.from({length:n},()=>s.abc[Math.floor(Math.random()*s.abc.length)]).join('');});}
function addTone(out,code,dot,letterGap,after=0){for(let i=0;i<code.length;i++){out.push({duration:(code[i]==='-'?3:1)*dot,tone:true});if(i<code.length-1)out.push({duration:dot,tone:false});}if(after)out.push({duration:after,tone:false});}
function makeEvents(s){const dot=1.2/s.char;const ratio=s.char/s.eff;const extra=Math.max(0,(50*ratio-31)/19);const letterGap=3*extra*dot,wordGap=(s.gapMode==='standard'?7:7*extra)*dot;let ev=[];const gap=t=>ev.push({duration:t,tone:false});if(s.delay)gap(s.delay);if(s.prosigns){for(const ch of 'VVV'){addTone(ev,CODE[ch],dot,letterGap,letterGap);}addTone(ev,CODE['='],dot,letterGap,wordGap);}
 groups.forEach((group,index)=>{if(index>0)gap(wordGap);ev.push({duration:0,tone:false,groupStart:index});for(let i=0;i<group.length;i++)addTone(ev,CODE[group[i]],dot,letterGap,i<group.length-1?letterGap:0);ev.push({duration:0,tone:false,complete:index+1});});if(s.prosigns){gap(.65);addTone(ev,'.-.-.',dot,0,0);}return ev;}
function setStatus(msg){$('status').textContent=msg;}
function controls(){if(typeof updateReadControls==='function')updateReadControls();$('pause').disabled=!playing;$('pause').textContent=paused?'▶ Fortsetzen':'⏸ Pause';$('repeat').disabled=!groups.length;$('show').disabled=!groups.length;}
function stopAudio(){if(timer!==null){clearTimeout(timer);timer=null;}if(ctx){const t=ctx.currentTime;for(const n of scheduled){try{if(n.start>t){n.osc.stop(t);}else{n.gain.gain.cancelAndHoldAtTime(t);n.gain.gain.linearRampToValueAtTime(0,t+.005);n.osc.stop(t+.005);}}catch(e){try{n.osc.stop(t);}catch(e){}}}}scheduled=[];markers=[];audioEnd=0;}
function stop(){stopReading();token++;stopAudio();stopNoise();playing=false;paused=false;controls();}
function reveal(){if(!groups.length)return;$('solution').textContent=groups.join('  ').replace(/((?:\S+\s+){6})/g,'$1\n');}
function complete(){stop();done=true;completed=groups.length;$('counter').textContent=`${completed} / ${groups.length}`;$('bar').style.width='100%';setStatus('Übung abgeschlossen');reveal();updateReadControls();}
function progress(){ $('counter').textContent=`${completed} / ${groups.length}`;$('bar').style.width=`${groups.length?100*completed/groups.length:0}%`;}
// Bei Fortsetzen die zuletzt nicht vollständig gesendete Gruppe wiederholen.
// Einleitung VVV = wird immer unmittelbar davor neu gesendet.
function resumeFromGroup(){
 const index=Math.min(completed,groups.length-1);
 const start=events.findIndex(e=>e.groupStart===index);
 if(start<0)return;
 const dot=1.2/settings.char;
 const ratio=settings.char/settings.eff;
 const extra=Math.max(0,(50*ratio-31)/19);
 const letterGap=3*extra*dot;
 const wordGap=(settings.gapMode==='standard'?7:7*extra)*dot;
 const intro=[];
 for(const ch of 'VVV')addTone(intro,CODE[ch],dot,letterGap,letterGap);
 addTone(intro,CODE['='],dot,letterGap,wordGap);
 // Die noch ausstehenden Events bleiben unverändert, einschließlich der Gruppenenden.
 events=intro.concat(events.slice(start));
 cursor=0;
}
function playNext(myToken){if(myToken!==token||!playing||paused)return;
 if(!audioEnd)audioEnd=ctx.currentTime+.08;
 const tick=()=>{if(myToken!==token||!playing||paused)return;
 const now=ctx.currentTime;
 while(markers.length&&markers[0].time<=now){completed=markers.shift().complete;progress();}
 if(cursor<events.length&&audioEnd<now)audioEnd=now+.02;
 while(cursor<events.length&&audioEnd<now+.6){const e=events[cursor++];
 if(e.complete){markers.push({time:audioEnd,complete:e.complete});continue;}
 if(e.duration<=0)continue;
 if(e.tone){const start=audioEnd,end=start+e.duration,o=ctx.createOscillator(),g=ctx.createGain(),r=Math.min(.005,e.duration/3);
 o.type='sine';o.frequency.value=settings.tone;o.connect(g);g.connect(cwMasterGain);
 const up=new Float32Array(33),down=new Float32Array(33);for(let i=0;i<33;i++){up[i]=(1-Math.cos(Math.PI*i/32))/2;down[i]=1-up[i];}
 g.gain.setValueAtTime(0,start);for(let i=1;i<=32;i++)g.gain.linearRampToValueAtTime(up[i],start+r*i/32);g.gain.setValueAtTime(1,end-r);for(let i=1;i<=32;i++)g.gain.linearRampToValueAtTime(down[i],end-r+r*i/32);
 const n={osc:o,gain:g,start};scheduled.push(n);o.onended=()=>{o.disconnect();g.disconnect();scheduled=scheduled.filter(x=>x!==n);};o.start(start);o.stop(end);}
 audioEnd+=e.duration;}
 if(cursor>=events.length&&now>=audioEnd){complete();return;}
 timer=setTimeout(tick,25);
 };tick();}
async function begin(reuse=false){let s;try{s=reuse?settings:config();if(!s)throw Error('Bitte zuerst eine Übung starten.');}catch(e){setStatus(e.message);return;}stop();settings=s;if(!reuse)groups=generate(s);events=makeEvents(s);cursor=0;completed=0;done=false;progress();$('solution').textContent='Die Zeichen erscheinen nach Abschluss der Übung.';updateReadControls();save();try{ctx=ctx||new (window.AudioContext||window.webkitAudioContext)();await ctx.resume();if(!cwMasterGain){cwMasterGain=ctx.createGain();cwMasterGain.gain.value=0;cwMasterGain.connect(ctx.destination);}setCwVolume();}catch(e){setStatus('Audio konnte nicht gestartet werden.');return;}playing=true;paused=false;startNoise();controls();setStatus('CW-Ausgabe läuft');const myToken=token;playNext(myToken);}
function pauseResume(){if(!playing)return;if(!paused){paused=true;while(markers.length&&markers[0].time<=ctx.currentTime){completed=markers.shift().complete;progress();}stopAudio();stopNoise();setStatus('Pausiert');}else{resumeFromGroup();paused=false;startNoise();setStatus('CW-Ausgabe läuft – VVV = und Gruppe erneut');playNext(token);}controls();}
$('start').addEventListener('click',()=>begin(false));$('repeat').addEventListener('click',()=>begin(true));$('pause').addEventListener('click',pauseResume);$('show').addEventListener('click',()=>{reveal();setStatus(playing?'Lösung vorzeitig angezeigt':done?'Übung abgeschlossen':'Lösung angezeigt');});document.querySelectorAll('input,select').forEach(e=>e.addEventListener('change',()=>{updateAlphabet();save();}));
function syncTempo(id){const e=Number($('effWpm').value),c=Number($('charWpm').value);if(!Number.isInteger(e)||!Number.isInteger(c)||e<3||e>60||c<5||c>60)return;if(e>c){if(id==='charWpm')$('effWpm').value=String(c);else $('charWpm').value=String(e);}save();}for(const id of ['effWpm','charWpm']){for(const event of ['change','blur'])$(id).addEventListener(event,()=>syncTempo(id));}
$('cwVolume').addEventListener('input',()=>{setCwVolume();save();});
$('noiseToggle').addEventListener('click',()=>{noiseEnabled=!noiseEnabled;updateNoiseUI();if(playing&&!paused)startNoise();else stopNoise();save();});
$('noiseVolume').addEventListener('input',()=>{updateNoiseUI();save();});


// Offline-friendly iOS speech synthesis; only the actual exercise groups are read.
const spoken={A:'Alfa',B:'Bravo',C:'Charlie',D:'Delta',E:'Echo',F:'Foxtrot',G:'Golf',H:'Hotel',I:'India',J:'Juliett',K:'Kilo',L:'Lima',M:'Mike',N:'November',O:'Oscar',P:'Papa',Q:'Quebec',R:'Romeo',S:'Sierra',T:'Tango',U:'Uniform',V:'Victor',W:'Whiskey',X:'X-ray',Y:'Yankee',Z:'Zulu','0':'Null','1':'Eins','2':'Zwei','3':'Drei','4':'Vier','5':'Fünf','6':'Sechs','7':'Sieben','8':'Acht','9':'Neun','.':'Punkt',',':'Komma','=':'Ist gleich','?':'Fragezeichen','/':'Schrägstrich',':':'Doppelpunkt','-':'Bindestrich','+':'Pluszeichen','@':'At-Zeichen'};
// Eine einzige deutschsprachige Systemstimme für alle Zeichen verwenden.
// So erfolgt kein hörbarer Stimmenwechsel zwischen ICAO-Wörtern und Sonderzeichen.
let readVoice=null;
function chooseReadVoice(){
 if(!('speechSynthesis'in window))return;
 const voices=window.speechSynthesis.getVoices();
 const german=voices.filter(v=>/^de([-_]|$)/i.test(v.lang));
 readVoice=german.find(v=>v.localService&&/^de[-_]AT$/i.test(v.lang)) ||
           german.find(v=>v.localService) || german[0] || null;
}
if('speechSynthesis'in window){chooseReadVoice();window.speechSynthesis.addEventListener?.('voiceschanged',chooseReadVoice);}
let readItems=[],readPos=0,readActive=false,readPaused=false,readGeneration=0,readTimer=null,readOsc=null,readGain=null;
function updateReadControls(){const available=done&&!playing&&groups.length>0&&('speechSynthesis'in window);$('readStart').disabled=!available||readActive;$('readAgain').disabled=!available||readActive;$('readPause').disabled=!readActive;$('readPause').textContent=readPaused?'▶ Fortsetzen':'⏸ Pause';$('readStop').disabled=!readActive;}
function clearReadTimer(){if(readTimer!==null){clearTimeout(readTimer);readTimer=null;}if(readOsc){try{readOsc.stop();}catch(e){}try{readOsc.disconnect();}catch(e){}readOsc=null;}if(readGain){try{readGain.disconnect();}catch(e){}readGain=null;}}
function stopReading(){readGeneration++;clearReadTimer();if('speechSynthesis'in window)window.speechSynthesis.cancel();readActive=false;readPaused=false;if($('readStatus'))$('readStatus').textContent='Vorlesen bereit.';if($('readStart'))updateReadControls();}
function readWait(ms,gen){readTimer=setTimeout(()=>{readTimer=null;readNext(gen);},ms);}
function readPip(gen){try{const ac=ctx||(ctx=new (window.AudioContext||window.webkitAudioContext)());ac.resume().catch(()=>{});const t=ac.currentTime;readOsc=ac.createOscillator();readGain=ac.createGain();readOsc.frequency.value=Number($('tone').value)||700;readOsc.type='sine';readGain.gain.setValueAtTime(0,t);readGain.gain.linearRampToValueAtTime(.22,t+.008);readGain.gain.setValueAtTime(.22,t+.09);readGain.gain.linearRampToValueAtTime(0,t+.11);readOsc.connect(readGain);readGain.connect(ac.destination);readOsc.start(t);readOsc.stop(t+.11);}catch(e){}readWait(125,gen);}
function readNext(gen){if(gen!==readGeneration||!readActive||readPaused)return;if(readPos>=readItems.length){readActive=false;$('readStatus').textContent='Vorlesen abgeschlossen.';updateReadControls();return;}const item=readItems[readPos++];if(item==='gap'){$('readStatus').textContent='Gruppenwechsel';if($('readBeep').value==='on'){readPip(gen);}else{readWait(0,gen);}return;}if(item==='wordgap'){readWait(Math.max(0,Number($('readWordGap').value)||0)*1000,gen);return;}
const utter=new SpeechSynthesisUtterance(spoken[item]||item);utter.lang='de-DE';if(readVoice)utter.voice=readVoice;utter.rate=Number($('readRate').value)||1;utter.onend=()=>{if(gen!==readGeneration||!readActive||readPaused)return;readWait(Math.max(0,Number($('readCharGap').value)||0)*1000,gen);};utter.onerror=()=>{if(gen===readGeneration&&readActive&&!readPaused)readWait(50,gen);};$('readStatus').textContent='Vorlesen: '+(spoken[item]||item);window.speechSynthesis.speak(utter);
}
function startReading(){chooseReadVoice();if(!done||playing||!groups.length||!('speechSynthesis'in window))return;stopReading();readItems=[];groups.forEach((g,i)=>{if(i)readItems.push('gap','wordgap');for(const ch of g)readItems.push(ch);});readPos=0;readActive=true;readPaused=false;const gen=readGeneration;updateReadControls();readNext(gen);}
function pauseReading(){if(!readActive)return;if(!readPaused){readPaused=true;clearReadTimer();window.speechSynthesis.cancel();readPos=Math.max(0,readPos-1);$('readStatus').textContent='Vorlesen pausiert.';}else{readPaused=false;readNext(readGeneration);}updateReadControls();}
$('readStart').addEventListener('click',startReading);$('readAgain').addEventListener('click',startReading);$('readPause').addEventListener('click',pauseReading);$('readStop').addEventListener('click',stopReading);

// Initialize only after speech state has been declared.
load();setCwVolume();controls();
// Offline playback remains independent from the update check.
if('serviceWorker' in navigator && location.protocol==='https:'){
  let updateAccepted=false, checking=false;
  const banner=$('updateBanner'),apply=$('applyUpdate'),message=$('updateText');
  const offer=reg=>{
    if(!reg.waiting||!navigator.serviceWorker.controller)return;
    message.textContent='Eine neue Testversion ist verfügbar.';
    banner.classList.remove('hidden');
    apply.disabled=false;
    apply.onclick=()=>{
      if(playing||readActive){
        message.textContent='Bitte zuerst die laufende Übung bzw. das Vorlesen beenden und dann erneut aktualisieren.';
        return;
      }
      updateAccepted=true;
      apply.disabled=true;
      message.textContent='Neue Version wird aktiviert …';
      reg.waiting.postMessage({type:'SKIP_WAITING'});
    };
  };
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(updateAccepted)location.reload();
  });
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
    const watch=worker=>{
      if(!worker)return;
      worker.addEventListener('statechange',()=>{
        if(worker.state==='installed'||worker.state==='activated')offer(reg);
      });
    };
    watch(reg.installing);
    reg.addEventListener('updatefound',()=>watch(reg.installing));
    const check=async()=>{
      if(!navigator.onLine||checking)return;
      checking=true;
      try{
        await reg.update();
      }catch(e){
        // Offline mode continues without interrupting playback.
      }finally{
        checking=false;
        offer(reg); // Also handle updates already waiting before this page opened.
      }
    };
    offer(reg);
    check();
    window.addEventListener('online',check);
    window.addEventListener('focus',check);
    window.addEventListener('pageshow',check);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  }).catch(()=>{});
}
