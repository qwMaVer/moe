import { useState, useRef, useEffect } from 'react'
import Waveform from './Waveform.jsx'

const uid = () => Math.random().toString(36).slice(2,9)

const DEMO_POSTS = [
  { id:'1', title:'Стол + рот = бэнгер', author:'lil_mic', likes: 128, plays: 432, tracks: 4, time:'2ч назад', color:'#FF3B30', avatar:'🥁' },
  { id:'2', title:'Кухонный дрилл', author:'beat_tap', likes: 89, plays: 210, tracks: 5, time:'5ч назад', color:'#00D084', avatar:'🍳' },
  { id:'3', title:'Только хлопки', author:'shhh', likes: 203, plays: 892, tracks: 3, time:'1д назад', color:'#FFD60A', avatar:'👏' },
]

const SOUND_TYPES = [
  { id:'kick', name:'КИК', desc:'стук по столу', icon:'🥁', hint:'Бах как бочка', color:'#FF3B30' },
  { id:'snare', name:'ХЛОПОК', desc:'хлоп ладошками', icon:'👏', hint:'Хлоп!', color:'#FF7A00' },
  { id:'hihat', name:'ЦОК', desc:'цок языком', icon:'👅', hint:'Цок-цок', color:'#FFD60A' },
  { id:'clap', name:'ЩЕЛЧОК', desc:'щелк пальцами', icon:'🫰', hint:'Щелк!', color:'#00D084' },
  { id:'bass', name:'БАС', desc:'гудение ртом', icon:'🔊', hint:'Бууу-м', color:'#7B61FF' },
  { id:'voice', name:'ГОЛОС', desc:'зачитай / спой', icon:'🎤', hint:'Твой голос', color:'#30D5FF' },
]

const TYPE_CONTROLS = {
  kick: [ { key:'bass', label:'Тяжесть', sub:'басит или плоский' }, { key:'punch', label:'Удар', sub:'мягко → жёстко' }, ],
  snare: [ { key:'crack', label:'Треск', sub:'глухо → звонко' }, { key:'reverb', label:'Эхо', sub:'сухо → комната' }, ],
  hihat: [ { key:'sharp', label:'Звонкость', sub:'тихо → резко' }, { key:'hiss', label:'Шипение', sub:'чисто → грязно' }, ],
  clap: [ { key:'width', label:'Ширина', sub:'одиночный → толпа' }, { key:'reverb', label:'Эхо', sub:'сухо → зал' }, ],
  bass: [ { key:'depth', label:'Глубина', sub:'высоко → низко' }, { key:'drive', label:'Рык', sub:'чисто → хрип' }, ],
  voice: [ { key:'reverb', label:'Эхо', sub:'без эха → зал' }, { key:'pitch', label:'Высота', sub:'низко → высоко' }, { key:'delay', label:'Повтор', sub:'без повтора → эхо' }, ],
}

export default function App(){
  const [tab, setTab] = useState('studio')
  const [bpm, setBpm] = useState(96)
  const [bars, setBars] = useState(4)
  const [tracks, setTracks] = useState([
    { id: uid(), type:'kick', name:'КИК — стук по столу', icon:'🥁', buffer:null, url:null, volume: 0.85, muted:false, solo:false, _fx:{bass:50,punch:50} },
    { id: uid(), type:'snare', name:'ХЛОПОК — хлопок', icon:'👏', buffer:null, url:null, volume: 0.85, muted:false, solo:false, _fx:{crack:50,reverb:20} },
    { id: uid(), type:'hihat', name:'ЦОК — цок языком', icon:'👅', buffer:null, url:null, volume: 0.85, muted:false, solo:false, _fx:{sharp:50,hiss:30} },
  ])
  const [isPlaying, setIsPlaying] = useState(false)
  const [soloPlayId, setSoloPlayId] = useState(null)
  const [recordingId, setRecordingId] = useState(null)
  const [micError, setMicError] = useState(null)
  const [feed, setFeed] = useState(DEMO_POSTS)
  const [battlePair, setBattlePair] = useState([DEMO_POSTS[0], DEMO_POSTS[1]])
  const [showPublish, setShowPublish] = useState(false)
  const [publishTitle, setPublishTitle] = useState('')
  const [metronome, setMetronome] = useState(false)
  const [showPicker, setShowPicker] = useState(false)
  const [expandedId, setExpandedId] = useState(null)
  const [playhead, setPlayhead] = useState(0)

  const audioCtxRef = useRef(null)
  const sourcesRef = useRef([])
  const gainNodesRef = useRef({})
  const recorderRef = useRef(null)
  const streamRef = useRef(null)

  const getCtx = () => {
    if(!audioCtxRef.current) audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)()
    if(audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume()
    return audioCtxRef.current
  }
  const loopDuration = (bars * 4 * 60) / bpm
  const colorForType = (t) => SOUND_TYPES.find(s=>s.id===t)?.color || '#7B61FF'
  const createReverb = (ctx, seconds=1.2, decay=2) => {
    const rate = ctx.sampleRate
    const len = rate * seconds
    const impulse = ctx.createBuffer(2, len, rate)
    for(let c=0;c<2;c++){
      const ch = impulse.getChannelData(c)
      for(let i=0;i<len;i++) ch[i] = (Math.random()*2-1) * Math.pow(1 - i/len, decay)
    }
    const conv = ctx.createConvolver()
    conv.buffer = impulse
    return conv
  }

  const updateTrack = (id, patch) => setTracks(t => t.map(x => x.id===id ? {...x, ...patch} : x))
  const updateFx = (id, key, val) => setTracks(t => t.map(x => x.id===id ? {...x, _fx:{...x._fx, [key]:val}} : x))
  const removeTrack = (id) => {
    setTracks(t => t.filter(x=>x.id!==id))
    setExpandedId(e=> e===id ? null : e)
    if(isPlaying) stopAll()
  }
  const addTrackByType = (typeId) => {
    const tpl = SOUND_TYPES.find(s=>s.id===typeId)
    const fxDefaults = {}
    ;(TYPE_CONTROLS[typeId]||[]).forEach(c=> fxDefaults[c.key]=50)
    setTracks(t => [...t, { id: uid(), type:typeId, name:`${tpl.name} — ${tpl.desc}`, icon:tpl.icon, buffer:null, url:null, volume:0.85, muted:false, solo:false, _fx: fxDefaults }])
    setShowPicker(false)
  }

  const startRecord = async (id) => {
    setMicError(null)
    try{
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation:false, noiseSuppression:false, autoGainControl:false } })
      streamRef.current = stream
      const ctx = getCtx()
      const rec = new MediaRecorder(stream)
      const chunks = []
      rec.ondataavailable = e => chunks.push(e.data)
      rec.onstop = async () => {
        const blob = new Blob(chunks, { type:'audio/webm' })
        const url = URL.createObjectURL(blob)
        const arrBuf = await blob.arrayBuffer()
        try{
          const decoded = await ctx.decodeAudioData(arrBuf.slice(0))
          updateTrack(id, { buffer: decoded, url, blob })
        }catch{
          updateTrack(id, { url, blob, buffer:null })
        }
        stream.getTracks().forEach(t=>t.stop())
        setRecordingId(null)
      }
      recorderRef.current = rec
      setRecordingId(id)
      rec.start()
      setTimeout(()=> { if(rec.state==='recording') rec.stop() }, loopDuration*1000 + 80)
    }catch(e){
      setMicError('Нет доступа к микрофону. Разреши в браузере.')
    }
  }
  const stopRecord = () => {
    if(recorderRef.current && recorderRef.current.state==='recording') recorderRef.current.stop()
  }

  // playhead animation like FL Studio
  useEffect(()=>{
    if(!isPlaying) { setPlayhead(0); return }
    let raf, start = performance.now()
    const tick = (now) => {
      const elapsed = (now - start) / 1000
      const p = (elapsed % loopDuration) / loopDuration
      setPlayhead(p)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return ()=> cancelAnimationFrame(raf)
  }, [isPlaying, loopDuration])

  const buildAndPlay = (list) => {
    const ctx = getCtx()
    stopAll()
    if(list.length===0){
      if(metronome) playMetronome(ctx)
      setIsPlaying(true)
      return
    }
    list.forEach(tr=>{
      const src = ctx.createBufferSource()
      src.buffer = tr.buffer
      src.loop = true
      if(tr.type==='voice' && tr._fx?.pitch !== undefined){
        const p = (tr._fx.pitch - 50)/50
        src.playbackRate.value = 1 + p*0.45
      }
      let last = src
      const fx = tr._fx || {}
      if(tr.type==='kick'){
        const f = ctx.createBiquadFilter(); f.type='lowshelf'; f.frequency.value=140; f.gain.value=(fx.bass-50)/2.5
        last.connect(f); last=f
        if((fx.punch||50) > 55){
          const comp = ctx.createDynamicsCompressor(); comp.threshold.value=-24; comp.knee.value=12; comp.ratio.value= 2 + (fx.punch-50)/10; comp.attack.value=0.003; comp.release.value=0.15
          last.connect(comp); last=comp
        }
      }
      if(tr.type==='bass'){
        const f = ctx.createBiquadFilter(); f.type='lowshelf'; f.frequency.value=110; f.gain.value=(fx.depth-50)/2
        last.connect(f); last=f
        if((fx.drive||50)>50){
          const ws = ctx.createWaveShaper(); const amt=(fx.drive-50)/1.5; ws.curve = new Float32Array(441).map((_,i)=>{ const x=(i/220.5)-1; return Math.tanh(x*(1+amt/40)) }); ws.oversample='2x'
          last.connect(ws); last=ws
        }
      }
      if(tr.type==='hihat'){
        const f = ctx.createBiquadFilter(); f.type='highshelf'; f.frequency.value=3200; f.gain.value=(fx.sharp-50)/2.2
        last.connect(f); last=f
        const lp = ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value= 9000 - (fx.hiss-50)*60; lp.Q.value=0.7
        last.connect(lp); last=lp
      }
      if(tr.type==='snare' || tr.type==='clap'){
        const f = ctx.createBiquadFilter(); f.type='peaking'; f.frequency.value=1800; f.Q.value=0.9; f.gain.value=( (fx.crack ?? fx.width ?? 50)-50)/2.5
        last.connect(f); last=f
      }
      const reverbVal = fx.reverb ?? -1
      if(reverbVal > 20){
        const conv = createReverb(ctx, 0.6 + reverbVal/80, 2.2)
        const wet = ctx.createGain(); wet.gain.value = (reverbVal-20)/140
        const dry = ctx.createGain(); dry.gain.value = 1
        const merger = ctx.createGain(); merger.gain.value = 1
        last.connect(dry).connect(merger)
        last.connect(conv).connect(wet).connect(merger)
        last = merger
      }
      const gain = ctx.createGain()
      gain.gain.value = tr.volume
      last.connect(gain).connect(ctx.destination)
      gainNodesRef.current[tr.id] = gain
      src.start(0)
      sourcesRef.current.push(src)
    })
    if(metronome) playMetronome(ctx)
    setIsPlaying(true)
  }

  const playAll = () => {
    const anySolo = tracks.some(t=>t.solo)
    const active = tracks.filter(t=>t.buffer && !t.muted && (!anySolo || t.solo))
    setSoloPlayId(null)
    buildAndPlay(active)
  }
  const playSoloTrack = (id) => {
    const tr = tracks.find(t=>t.id===id)
    if(!tr?.buffer) return
    setSoloPlayId(id)
    buildAndPlay([tr])
  }
  const playMetronome = (ctx) => {
    const interval = 60000 / bpm
    const id = setInterval(()=>{
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.frequency.value = 1400
      g.gain.setValueAtTime(0.45, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime+0.07)
      osc.connect(g).connect(ctx.destination)
      osc.start(); osc.stop(ctx.currentTime+0.07)
    }, interval)
    sourcesRef.current.push({ stop: ()=> clearInterval(id) })
  }
  const stopAll = () => {
    sourcesRef.current.forEach(s=>{ try{ s.stop ? s.stop() : s.stop?.() }catch{} })
    sourcesRef.current=[]
    setIsPlaying(false)
    setSoloPlayId(null)
  }
  useEffect(()=>{
    Object.entries(gainNodesRef.current).forEach(([id, gain])=>{
      const tr = tracks.find(t=>t.id===id)
      if(tr) gain.gain.value = tr.muted ? 0 : tr.volume
    })
  }, [tracks])
  useEffect(()=>()=>{ stopAll(); streamRef.current?.getTracks().forEach(t=>t.stop()) },[])

  const canPublish = tracks.some(t=>t.buffer)
  const publish = () => {
    if(!publishTitle.trim()) return
    const newPost = { id: uid(), title: publishTitle, author:'ты', likes: 0, plays: 0, tracks: tracks.filter(t=>t.buffer).length, time:'сейчас', color:'#7B61FF', avatar:'🔥' }
    setFeed(f=>[newPost, ...f])
    setBattlePair([newPost, feed[0]])
    setShowPublish(false); setPublishTitle(''); setTab('feed')
  }
  const vote = (winnerId) => {
    setFeed(f=> f.map(p=> p.id===winnerId ? {...p, likes:p.likes+1} : p))
    const shuffled = [...feed].sort(()=>Math.random()-0.5)
    setBattlePair([shuffled[0], shuffled[1] || shuffled[0]])
  }

  const totalBeats = bars*4

  return (
    <div style={{ minHeight:'100vh', background:'#0a0a0b', color:'#fff' }}>
      <div style={{ position:'sticky', top:0, zIndex:20, background:'#0a0a0b', borderBottom:'1px solid #1c1c1f', padding:'12px 14px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div style={{ width:34, height:34, background:'#FF3B30', borderRadius:9, display:'grid', placeItems:'center', fontWeight:800, fontSize:14 }}>◉</div>
          <div><div style={{ fontWeight:900, fontSize:16, lineHeight:1 }}>MIC BEAT</div><div style={{ fontSize:10, opacity:0.5, letterSpacing:0.6 }}>FL-стайл • только микрофон</div></div>
        </div>
        <div style={{ display:'flex', gap:6 }}>
          <button onClick={()=> setTab('studio')} style={tabBtn(tab==='studio')}>СТУДИЯ</button>
          <button onClick={()=> setTab('feed')} style={tabBtn(tab==='feed')}>ЛЕНТА</button>
          <button onClick={()=> setTab('battle')} style={tabBtn(tab==='battle')}>БАТЛ ⚔️</button>
        </div>
      </div>

      {tab==='studio' && (
        <div style={{ maxWidth:1150, margin:'0 auto', padding:'14px 12px 40px' }}>
          {/* ТРАНСПОРТ - как в FL */}
          <div style={{ background:'#111114', border:'1px solid #232326', borderRadius:16, padding:12, display:'flex', flexWrap:'wrap', gap:10, alignItems:'center', justifyContent:'space-between' }}>
            <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              {!isPlaying ? <button onClick={playAll} style={{ ...cta, background:'#00D084', color:'#000', padding:'12px 22px', fontSize:15 }}>▶ PLAY</button>
               : <button onClick={stopAll} style={{ ...cta, background:'#FF3B30', padding:'12px 22px' }}>■ STOP</button>}
              <div style={{ background:'#0a0a0b', border:'1px solid #1e1e22', borderRadius:10, padding:'6px 10px', display:'flex', gap:8, alignItems:'center' }}>
                <span style={{fontSize:10, opacity:0.5, fontWeight:800}}>СКОРОСТЬ</span>
                <button onClick={()=> setBpm(v=> Math.max(60,v-5))} style={sBtn}>−</button>
                <span style={{ fontFamily:'JetBrains Mono', fontWeight:900, minWidth:36, textAlign:'center' }}>{bpm}</span>
                <button onClick={()=> setBpm(v=> Math.min(180,v+5))} style={sBtn}>+</button>
              </div>
              <div style={{ display:'flex', gap:4 }}>
                {[2,4,8].map(b=> <button key={b} onClick={()=> setBars(b)} style={{ ...pill, background: bars===b ? '#FFD60A' : '#1e1e22', color: bars===b ? '#000' : '#fff' }}>{b} такта</button>)}
              </div>
            </div>
            <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              <label style={{ display:'flex', gap:6, alignItems:'center', background:'#0a0a0b', border:'1px solid #1e1e22', borderRadius:999, padding:'7px 10px', fontSize:12, cursor:'pointer' }}>
                <input type="checkbox" checked={metronome} onChange={e=> setMetronome(e.target.checked)} /> стук
              </label>
              <span style={{ fontSize:11, opacity:0.4 }}>1 круг = {loopDuration.toFixed(1)}с • {totalBeats} ударов</span>
              <button onClick={()=> canPublish && setShowPublish(true)} style={{ ...cta, background: canPublish ? '#7B61FF' : '#222', opacity: canPublish ? 1 : 0.5 }}>↑ Выложить</button>
            </div>
          </div>

          {micError && <div style={{ marginTop:10, background:'#2b1414', border:'1px solid #5a2222', color:'#ff8a8a', padding:8, borderRadius:8, fontSize:12 }}>{micError}</div>}

          {/* FL STUDIO PLAYLIST */}
          <div style={{ marginTop:14, background:'#16161a', border:'1px solid #232326', borderRadius:16, overflow:'hidden' }}>
            {/* таймлайн как в FL */}
            <div style={{ display:'flex', borderBottom:'1px solid #232326', background:'#0f0f12' }}>
              <div style={{ width:190, minWidth:190, borderRight:'1px solid #232326', padding:'8px 10px', fontSize:10, opacity:0.4, fontWeight:800, letterSpacing:0.6 }}>ДОРОЖКИ</div>
              <div style={{ flex:1, position:'relative', display:'flex', height:28, alignItems:'center', padding:'0 8px', gap:0, overflow:'hidden' }}>
                {Array.from({length: totalBeats}).map((_,i)=>(
                  <div key={i} style={{ flex:1, borderLeft: i%4===0 ? '1px solid #333' : '1px solid #1e1e22', paddingLeft:4, fontSize:10, opacity: i%4===0 ? 0.7 : 0.3, fontFamily:'JetBrains Mono' }}>
                    {i%4===0 ? (i/4+1) : '·'}
                  </div>
                ))}
                {/* playhead */}
                {isPlaying && <div style={{ position:'absolute', left: `${playhead*100}%`, top:0, bottom:0, width:2, background:'#FF3B30', boxShadow:'0 0 8px #FF3B30', pointerEvents:'none' }} />}
              </div>
            </div>

            {/* дорожки блоками */}
            <div style={{ display:'flex', flexDirection:'column', gap:1, background:'#232326' }}>
              {tracks.map(tr=>{
                const isExp = expandedId===tr.id
                const controls = TYPE_CONTROLS[tr.type] || []
                const isSoloPlaying = soloPlayId===tr.id && isPlaying
                const isActiveInMix = isPlaying && !isSoloPlaying && !tr.muted && (!tracks.some(x=>x.solo) || tr.solo) && !!tr.buffer
                const dimmed = tr.muted || (tracks.some(x=>x.solo) && !tr.solo)
                return (
                  <div key={tr.id} style={{ display:'flex', background:'#111114', opacity: dimmed ? 0.45 : 1 }}>
                    {/* левый микшер как в FL */}
                    <div style={{ width:190, minWidth:190, borderRight:'1px solid #232326', padding:'8px 8px', display:'flex', flexDirection:'column', gap:6, background: isExp ? '#0f0f12' : '#111114' }}>
                      <div style={{ display:'flex', gap:6, alignItems:'center' }}>
                        <div style={{ width:30, height:30, borderRadius:8, background: tr.buffer ? colorForType(tr.type) : '#1e1e22', display:'grid', placeItems:'center', fontSize:14, border: recordingId===tr.id ? '2px solid #FF3B30' : 'none' }}>{tr.icon}</div>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontWeight:900, fontSize:11, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{tr.name.split('—')[0]}</div>
                          <div style={{ fontSize:10, opacity:0.5 }}>{SOUND_TYPES.find(s=>s.id===tr.type)?.desc}</div>
                        </div>
                        <button onClick={()=> setExpandedId(isExp?null:tr.id)} style={{ ...mini, background: isExp ? '#7B61FF' : '#1e1e22', color:'#fff' }}>{isExp?'∧':'∨'}</button>
                      </div>
                      <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                        <button title="Мут" onClick={()=> updateTrack(tr.id,{muted:!tr.muted})} style={{ ...mini, background: tr.muted ? '#FF3B30' : '#1e1e22', color:'#fff', flex:1, fontSize:10 }}>M</button>
                        <button title="Соло" onClick={()=> updateTrack(tr.id,{solo:!tr.solo})} style={{ ...mini, background: tr.solo ? '#FFD60A' : '#1e1e22', color: tr.solo ? '#000' : '#fff', flex:1, fontSize:10 }}>S</button>
                        <button title="Слушать только эту" onClick={()=> isSoloPlaying ? stopAll() : playSoloTrack(tr.id)} disabled={!tr.buffer} style={{ ...mini, background: isSoloPlaying ? '#00D084' : '#1e1e22', color: isSoloPlaying ? '#000' : tr.buffer ? '#fff' : '#555', flex:1, fontSize:10 }}>{isSoloPlaying ? '■' : '▶'}</button>
                        <button onClick={()=> removeTrack(tr.id)} style={{ ...mini, background:'#1e1e22', color:'#888' }}>🗑</button>
                      </div>
                      <div style={{ display:'flex', gap:6, alignItems:'center' }}>
                        {recordingId===tr.id ? <button onClick={stopRecord} style={{ flex:1, background:'#FF3B30', color:'#fff', border:'none', borderRadius:8, padding:'6px', fontWeight:900, fontSize:11, cursor:'pointer' }}>■ СТОП</button>
                        : <button onClick={()=> startRecord(tr.id)} style={{ flex:1, background:'#fff', color:'#000', border:'none', borderRadius:8, padding:'6px', fontWeight:900, fontSize:11, cursor:'pointer' }}>● REC</button>}
                        <span style={{ fontSize:10, opacity:0.4 }}>VOL</span>
                        <input type="range" min="0" max="1" step="0.02" value={tr.volume} onChange={e=> updateTrack(tr.id,{volume:parseFloat(e.target.value)})} style={{ width:60, accentColor: colorForType(tr.type) }} />
                      </div>
                      {isExp && (
                        <div style={{ marginTop:4, background:'#0a0a0b', border:'1px solid #1e1e22', borderRadius:10, padding:8, display:'flex', flexDirection:'column', gap:8 }}>
                          {controls.map(c=>(
                            <div key={c.key}>
                              <div style={{ display:'flex', justifyContent:'space-between', fontSize:10 }}><span style={{fontWeight:800}}>{c.label}</span><span style={{opacity:0.4}}>{c.sub}</span></div>
                              <input type="range" min="0" max="100" value={tr._fx?.[c.key] ?? 50} onChange={e=> updateFx(tr.id,c.key, parseInt(e.target.value))} style={{ width:'100%', accentColor: colorForType(tr.type) }} />
                            </div>
                          ))}
                          <div style={{ fontSize:9, opacity:0.3 }}>Крутилки применятся после перезапуска PLAY</div>
                        </div>
                      )}
                    </div>

                    {/* правый плейлист блок как в FL */}
                    <div style={{ flex:1, background:'repeating-linear-gradient(90deg, #111114 0 1px, transparent 1px 40px)', position:'relative', padding:'8px 8px', display:'flex', alignItems:'center', minHeight:72, overflow:'hidden' }}>
                      {/* вертикальные линии тактов */}
                      <div style={{ position:'absolute', inset:0, display:'flex', pointerEvents:'none' }}>
                        {Array.from({length: totalBeats}).map((_,i)=> <div key={i} style={{ flex:1, borderLeft: i%4===0 ? '1px solid #2a2a2e' : '1px dashed #1e1e22' }} />)}
                      </div>
                      {/* playhead */}
                      {isPlaying && <div style={{ position:'absolute', left: `calc(8px + ${playhead} * (100% - 16px))`, top:0, bottom:0, width:2, background:'#FF3B30', opacity:0.9, pointerEvents:'none', zIndex:2 }} />}

                      {!tr.buffer ? (
                        <div style={{ position:'relative', zIndex:1, width:'100%', height:56, border:'1px dashed #2a2a2e', borderRadius:10, display:'grid', placeItems:'center', fontSize:11, opacity:0.35, background:'rgba(255,255,255,0.02)' }}>
                          пусто — нажми ● REC
                          {recordingId===tr.id && <span style={{ color:'#FF3B30', fontWeight:900, marginLeft:8 }}>● идёт запись {loopDuration.toFixed(1)}с</span>}
                        </div>
                      ) : (
                        <div style={{ position:'relative', zIndex:1, width:'100%', height:56, background: colorForType(tr.type), borderRadius:10, padding:'4px 6px', display:'flex', alignItems:'center', gap:6, boxShadow: (isActiveInMix || isSoloPlaying) ? `0 0 12px ${colorForType(tr.type)}88` : 'none', border: isSoloPlaying ? '2px solid #fff' : '1px solid rgba(0,0,0,0.2)' }}>
                          <div style={{ flex:1, height:48, background:'rgba(0,0,0,0.25)', borderRadius:7, overflow:'hidden', padding:'2px' }}>
                            <Waveform buffer={tr.buffer} isPlaying={isActiveInMix || isSoloPlaying} color="#fff" height={44} />
                          </div>
                          <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                            <button onClick={()=> playSoloTrack(tr.id)} style={{ background: isSoloPlaying ? '#000' : 'rgba(0,0,0,0.35)', color:'#fff', border:'none', borderRadius:7, width:30, height:30, cursor:'pointer', fontWeight:900 }}>{isSoloPlaying ? '■' : '▶'}</button>
                            <span style={{ fontSize:9, opacity:0.9, textAlign:'center', fontWeight:800 }}>{tr.buffer.duration.toFixed(1)}с</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            <div style={{ padding:'10px 12px', background:'#0f0f12', borderTop:'1px solid #232326', display:'flex', gap:8 }}>
              <button onClick={()=> setShowPicker(true)} style={{ flex:1, padding:'12px', borderRadius:12, border:'2px dashed #2a2a2e', background:'transparent', color:'#fff', fontWeight:900, cursor:'pointer' }}>+ ДОБАВИТЬ ДОРОЖКУ</button>
              <div style={{ alignSelf:'center', fontSize:11, opacity:0.3, maxWidth:220 }}>Блоки как в FL Studio — каждая дорожка друг под другом. Красная линия — бегунок.</div>
            </div>
          </div>

          <div style={{ marginTop:10, background:'#FFD60A', color:'#000', borderRadius:10, padding:'8px 10px', fontSize:12, fontWeight:700, textAlign:'center' }}>💡 Нажми ▶ на блоке чтобы послушать только эту дорожку. ▶ PLAY — слушать весь бит.</div>
        </div>
      )}

      {tab==='feed' && (
        <div style={{ maxWidth:640, margin:'0 auto', padding:'18px 16px 40px' }}>
          <h2 style={{ fontSize:18, fontWeight:900 }}>ЛЕНТА</h2>
          <div style={{ opacity:0.5, fontSize:12 }}>Что сделали другие только микрофоном</div>
          <div style={{ marginTop:12, display:'flex', flexDirection:'column', gap:8 }}>
            {feed.map(p=>(
              <div key={p.id} style={{ background:'#111114', border:'1px solid #232326', borderRadius:14, padding:12, display:'flex', gap:10, alignItems:'center' }}>
                <div style={{ width:40, height:40, borderRadius:10, background:p.color, display:'grid', placeItems:'center' }}>{p.avatar}</div>
                <div style={{flex:1}}><div style={{fontWeight:900, fontSize:13}}>{p.title}</div><div style={{fontSize:11, opacity:0.5}}>@{p.author} • {p.tracks} слоя</div></div>
                <button onClick={()=> setFeed(f=> f.map(x=> x.id===p.id ? {...x, likes:x.likes+1} : x))} style={{ background:'#1e1e22', border:'1px solid #2a2a2e', color:'#fff', borderRadius:8, padding:'6px 8px', fontWeight:900, cursor:'pointer' }}>▲ {p.likes}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab==='battle' && (
        <div style={{ maxWidth:820, margin:'0 auto', padding:'18px 16px 40px' }}>
          <h2 style={{ fontSize:18, fontWeight:900, textAlign:'center' }}>БАТЛ ⚔️</h2>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginTop:12 }}>
            {battlePair.map(p=>(
              <div key={p.id} style={{ background:'#111114', border:'1px solid #232326', borderRadius:16, padding:12, textAlign:'center' }}>
                <div style={{ width:48, height:48, borderRadius:12, background:p.color, display:'grid', placeItems:'center', margin:'0 auto' }}>{p.avatar}</div>
                <div style={{fontWeight:900, marginTop:6, fontSize:13}}>{p.title}</div>
                <button onClick={()=> vote(p.id)} style={{ marginTop:8, width:'100%', padding:'8px', borderRadius:10, background:'#7B61FF', color:'#fff', border:'none', fontWeight:900, cursor:'pointer' }}>ГОЛОС</button>
              </div>
            ))}
          </div>
          <button onClick={()=> { const sh=[...feed].sort(()=>Math.random()-0.5); setBattlePair([sh[0], sh[1]]) }} style={{ margin:'12px auto 0', display:'block', background:'#1e1e22', color:'#fff', border:'1px solid #2a2a2e', padding:'7px 12px', borderRadius:8, cursor:'pointer' }}>↻ Новый батл</button>
        </div>
      )}

      {showPicker && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.6)', display:'grid', placeItems:'center', zIndex:40, padding:16 }} onClick={()=> setShowPicker(false)}>
          <div onClick={e=> e.stopPropagation()} style={{ background:'#111114', border:'1px solid #2a2a2e', borderRadius:18, padding:14, width:'100%', maxWidth:480 }}>
            <div style={{ fontWeight:900 }}>Что добавим?</div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginTop:10 }}>
              {SOUND_TYPES.map(s=>(
                <button key={s.id} onClick={()=> addTrackByType(s.id)} style={{ background:'#0a0a0b', border:'1px solid #232326', borderRadius:12, padding:'10px', color:'#fff', cursor:'pointer', textAlign:'left' }}>
                  <div style={{ fontSize:18 }}>{s.icon}</div><div style={{ fontWeight:900, fontSize:12 }}>{s.name}</div><div style={{ fontSize:11, opacity:0.5 }}>{s.desc}</div>
                </button>
              ))}
            </div>
            <button onClick={()=> setShowPicker(false)} style={{ marginTop:10, width:'100%', padding:8, borderRadius:8, background:'#1e1e22', color:'#fff', border:'1px solid #2a2a2e', cursor:'pointer' }}>Отмена</button>
          </div>
        </div>
      )}

      {showPublish && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.7)', display:'grid', placeItems:'center', zIndex:50, padding:16 }}>
          <div style={{ background:'#111114', border:'1px solid #2a2a2e', borderRadius:16, padding:14, width:'100%', maxWidth:380 }}>
            <div style={{ fontWeight:900 }}>Выложить бит</div>
            <input value={publishTitle} onChange={e=> setPublishTitle(e.target.value)} placeholder="Название" style={{ marginTop:10, width:'100%', background:'#0a0a0b', border:'1px solid #232326', borderRadius:10, padding:'10px', color:'#fff', outline:'none' }} />
            <div style={{ display:'flex', gap:8, marginTop:10 }}>
              <button onClick={()=> setShowPublish(false)} style={{ flex:1, padding:8, borderRadius:8, background:'#1e1e22', color:'#fff', border:'1px solid #2a2a2e', cursor:'pointer' }}>Отмена</button>
              <button onClick={publish} disabled={!publishTitle.trim()} style={{ flex:1, padding:8, borderRadius:8, background: publishTitle.trim() ? '#7B61FF' : '#222', color:'#fff', border:'none', fontWeight:900, cursor:'pointer' }}>ВЫЛОЖИТЬ</button>
            </div>
          </div>
        </div>
      )}
      <style>{`@keyframes pulse{0%{opacity:1}50%{opacity:0.4}100%{opacity:1}} @keyframes wavePulse{0%{opacity:0.3}50%{opacity:0.08}100%{opacity:0.3}}`}</style>
    </div>
  )
}
function tabBtn(a){ return { padding:'7px 10px', borderRadius:9, border: a?'1px solid #fff':'1px solid #232326', background: a?'#fff':'#111114', color: a?'#000':'#fff', fontWeight:800, fontSize:11, cursor:'pointer' } }
const sBtn = { width:28, height:28, borderRadius:7, border:'1px solid #2a2a2e', background:'#1e1e22', color:'#fff', fontWeight:800, cursor:'pointer' }
const pill = { padding:'6px 9px', borderRadius:10, fontWeight:800, fontSize:11, cursor:'pointer', border:'1px solid transparent' }
const cta = { padding:'10px 14px', borderRadius:10, border:'none', color:'#fff', fontWeight:800, cursor:'pointer', fontSize:12 }
const mini = { width:28, height:28, borderRadius:7, border:'1px solid #2a2a2e', fontWeight:800, cursor:'pointer', display:'grid', placeItems:'center', fontSize:11 }
