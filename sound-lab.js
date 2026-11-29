(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const BAND_EDGES = [0,150,300,500,800,1200,2000,3500,6000,10000,16000,24000];
  const state = { fft: window.DEFAULT_FFT.map(([frequency,level]) => ({frequency,level})), source: 'Built-in corrected 11k straight pipe', plan: null, model: null, search: null, searchAbort: null, searchRunId: 0 };
  const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
  const fmt = (n,d=1) => Number.isFinite(n) ? n.toFixed(d) : '—';
  const val = id => Number($(id).value);
  const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dbEnergy = db => 10 ** (db / 10);
  const sum = xs => xs.reduce((a,b)=>a+b,0);
  const area = dMm => Math.PI * (dMm/1000) ** 2 / 4;
  function cWeight(f){const f2=f*f;const r=12200**2*f2/((f2+20.6**2)*(f2+12200**2));return 20*Math.log10(r)+0.06;}
  function spectrum(){const already=$('fft-weighting').value==='c';const bins=state.fft.map(x=>({frequency:x.frequency,level:x.level+(already?0:cWeight(x.frequency))}));const max=Math.max(...bins.map(x=>x.level));for(const b of bins){b.energy=dbEnergy(b.level-max);}const total=sum(bins.map(x=>x.energy));for(const b of bins)b.share=b.energy/total;return {bins,total,max};}
  function groups(bins,mode='useful'){
    const map=new Map();for(const b of bins){let lo,hi;if(mode==='300'){lo=Math.floor(b.frequency/300)*300;hi=lo+300;}else{let i=BAND_EDGES.findIndex((e,j)=>j<BAND_EDGES.length-1&&b.frequency>=e&&b.frequency<BAND_EDGES[j+1]);if(i<0)i=BAND_EDGES.length-2;lo=BAND_EDGES[i];hi=BAND_EDGES[i+1];}const key=`${lo}-${hi}`;if(!map.has(key))map.set(key,{lo,hi,label:`${lo.toLocaleString()}–${hi.toLocaleString()} Hz`,energy:0,count:0});const g=map.get(key);g.energy+=b.energy;g.count++;}return [...map.values()].sort((a,b)=>a.lo-b.lo);
  }
  function parseAudacity(text){
    const rows=[];let last=-Infinity;for(const line of text.replace(/^\uFEFF/,'').split(/\r?\n/)){const parts=line.trim().split(/[\t,;]+|\s{2,}/).filter(Boolean);if(parts.length<2)continue;const f=Number(parts[0].replace(/,/g,'')),l=Number(parts[1].replace(/,/g,''));if(!(f>0)||!Number.isFinite(l))continue;if(f<=last)throw Error('Frequencies must increase without duplicates. Export one Audacity spectrum.');rows.push({frequency:f,level:l});last=f;}if(rows.length<8)throw Error('The file needs at least eight frequency and level rows.');return rows;
  }
  function lineChart(container,series,opts={}){
    const w=900,h=280,p={l:55,r:20,t:18,b:37};const xMin=40,xMax=24000;const x=f=>p.l+(Math.log10(clamp(f,xMin,xMax))-Math.log10(xMin))/(Math.log10(xMax)-Math.log10(xMin))*(w-p.l-p.r);
    const all=series.flatMap(s=>s.data.map(a=>a[1]).filter(Number.isFinite));const yMin=opts.yMin??Math.floor(Math.min(...all,0)/10)*10,yMax=opts.yMax??Math.ceil(Math.max(...all,10)/10)*10;const y=v=>p.t+(yMax-v)/(yMax-yMin||1)*(h-p.t-p.b);
    const ticks=[50,100,200,500,1000,2000,5000,10000,20000];let svg=`<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">`;
    for(let i=0;i<=4;i++){const value=yMin+(yMax-yMin)*i/4;svg+=`<line class="grid" x1="${p.l}" y1="${y(value)}" x2="${w-p.r}" y2="${y(value)}"/><text x="${p.l-8}" y="${y(value)+4}" text-anchor="end">${fmt(value,0)}</text>`;}
    for(const f of ticks)svg+=`<line class="grid" x1="${x(f)}" y1="${p.t}" x2="${x(f)}" y2="${h-p.b}"/><text x="${x(f)}" y="${h-10}" text-anchor="middle">${f>=1000?`${f/1000}k`:f}</text>`;
    for(const s of series){const pts=s.data.filter(a=>a[0]>=xMin&&a[0]<=xMax&&Number.isFinite(a[1]));if(!pts.length)continue;svg+=`<polyline fill="none" stroke="${s.color}" stroke-width="${s.width||2.5}" ${s.dash?'stroke-dasharray="6 5"':''} points="${pts.map(a=>`${x(a[0]).toFixed(1)},${y(a[1]).toFixed(1)}`).join(' ')}"/>`;}
    svg+=`<line class="axis" x1="${p.l}" y1="${h-p.b}" x2="${w-p.r}" y2="${h-p.b}"/></svg>`;$(container).innerHTML=svg;
  }
  function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
  function updateStage1(){
    const {bins}=spectrum(), gs=groups(bins,$('band-width').value),total=sum(gs.map(g=>g.energy)),rank=[...gs].sort((a,b)=>b.energy-a.energy),peak=$('meter-type').value==='peak';
    const hasMeter=Number.isFinite(val('meter-db'))&&val('meter-db')>0;$('baseline-value').textContent=hasMeter?`${fmt(val('meter-db'))} dBC`:'Enter dBC';$('baseline-label').textContent=hasMeter?(peak?'External meter peak / maximum':'Matching-interval external LCeq'):'Matching meter reading required for stages 2 and 3';
    $('dominant-band').textContent=rank[0]?.label.replace(' Hz','')||'—';$('dominant-share').textContent=`${fmt(100*(rank[0]?.energy||0)/total)}% of exported C-weighted energy`;
    const ds=state.fft.slice(1).map((b,i)=>b.frequency-state.fft[i].frequency).sort((a,b)=>a-b);$('resolution').textContent=`${fmt(ds[Math.floor(ds.length/2)],2)} Hz`;$('frequency-range').textContent=`${fmt(state.fft[0].frequency,0)}–${fmt(state.fft.at(-1).frequency,0)} Hz exported`;
    $('calibration-note').textContent=peak?'A meter peak does not calibrate each FFT bin. Band percentages describe the averaged recording; later dBC outputs are scenarios anchored to this peak.':'Use LCeq from the same steady interval, position, and C weighting as the FFT. Band dBC estimates are then approximate because mic response and FFT scaling still matter.';
    const top=rank.slice(0,7);$('bands-list').innerHTML=top.map(g=>`<div class="bandrow"><span>${esc(g.label)}</span><div class="bartrack"><div class="barfill" style="width:${fmt(g.energy/rank[0].energy*100,1)}%"></div></div><b>${fmt(100*g.energy/total)}%</b></div>`).join('');
    const m=Math.max(...bins.map(b=>b.level));lineChart('spectrum-chart',[{data:bins.map(b=>[b.frequency,b.level-m]),color:'#e7a16a'}],{yMax:0,yMin:-80});
    $('opt-base').textContent=hasMeter?`${fmt(val('meter-db'))} dBC`:'—';$('opt-goal').textContent=`${fmt(val('goal-db'))} dBC`;
  }
  function optimize(fftGroups,baseline,goal,maxBands,maxCut){
    const total=sum(fftGroups.map(g=>g.energy)),targetRatio=10**((goal-baseline)/10),rank=[...fftGroups].sort((a,b)=>b.energy-a.energy);if(targetRatio>=1)return {cuts:new Map(),output:baseline,feasible:true,treated:0};
    const cap=clamp(Math.floor(maxBands),1,fftGroups.length),max=clamp(maxCut,0,60);let selected=null;
    for(let k=1;k<=cap;k++){const active=rank.slice(0,k),untreated=total-sum(active.map(g=>g.energy)),floor=untreated+sum(active.map(g=>g.energy*10**(-max/10)));if(floor<=targetRatio*total+1e-9){selected=active;break;}}
    const feasible=!!selected;selected ||= rank.slice(0,cap);const untreated=total-sum(selected.map(g=>g.energy));let cuts;
    if(feasible){let low=0,high=Math.max(...selected.map(g=>g.energy));for(let n=0;n<90;n++){const residual=(low+high)/2;const energy=untreated+sum(selected.map(g=>g.energy*10**(-clamp(10*Math.log10(g.energy/residual),0,max)/10)));if(energy>targetRatio*total)high=residual;else low=residual;}const residual=low;cuts=selected.map(g=>clamp(10*Math.log10(g.energy/residual),0,max));}
    else cuts=selected.map(()=>max);
    const cutMap=new Map(selected.map((g,i)=>[g.label,cuts[i]]));const output=baseline+10*Math.log10((untreated+sum(selected.map((g,i)=>g.energy*10**(-cuts[i]/10))))/total);
    return {cuts:cutMap,output,feasible,treated:selected.length};
  }
  function updateOptimizer(){
    const {bins}=spectrum(), gs=groups(bins),base=val('meter-db'),goal=val('goal-db'),n=val('max-bands'),cut=val('max-cut');if(!(base>0&&base<180)){state.plan=null;$('opt-result').textContent='—';$('opt-feasibility').textContent='Enter a matching external dBC reading in stage 1.';$('optimizer-list').innerHTML='<p class="note">The frequency shape is ready. Add its meter reading to calculate the required cuts.</p>';$('optimizer-chart').innerHTML='';return;}if(!Number.isFinite(goal)||!Number.isFinite(n)||!Number.isFinite(cut)){status('Enter valid optimizer controls.',true);return;}
    const plan=optimize(gs,base,goal,n,cut);state.plan={...plan,groups:gs,base,goal};$('opt-result').textContent=`${fmt(plan.output)} dBC`;$('opt-feasibility').textContent=plan.feasible?`${plan.treated} band${plan.treated===1?'':'s'} treated · ideal target reached`:'Goal out of range under these limits';
    const ordered=[...gs].sort((a,b)=>(plan.cuts.get(b.label)||0)-(plan.cuts.get(a.label)||0));$('optimizer-list').innerHTML=ordered.filter(g=>plan.cuts.has(g.label)).map(g=>`<div class="planrow"><span>${esc(g.label)}</span><div class="bartrack"><div class="barfill" style="width:${fmt((plan.cuts.get(g.label)||0)/Math.max(cut,1)*100,1)}%"></div></div><b>${fmt(plan.cuts.get(g.label))} dB</b></div>`).join('')||'<p class="note">The reference already meets this goal.</p>';
    const data=gs.map(g=>[(g.lo+g.hi)/2,plan.cuts.get(g.label)||0]);lineChart('optimizer-chart',[{data,color:'#e7a16a',width:4}],{yMin:0,yMax:Math.max(10,Math.ceil(cut/5)*5)});
  }
  function modelParams(){return {temp:val('gas-temp'),inlet:val('inlet-id'),outlet:val('outlet-id'),core:val('core-id'),shell:val('shell-id'),length:val('packed-length'),wall:val('core-wall'),open:val('open-area'),hole:val('hole-dia'),wool:val('wool-thickness'),fill:val('packing-factor'),packingPeak:val('packing-strength'),qOn:$('q-enabled').checked,qId:val('q-id'),qLength:val('q-length'),qQ:val('q-q'),hOn:$('h-enabled').checked,hNeck:val('h-neck-id'),hNeckLength:val('h-neck-length'),hCavity:val('h-cavity-id'),hCavityLength:val('h-cavity-length'),hQ:val('h-q')};}
  function model(bins,p){
    const numbers=Object.entries(p).filter(([k])=>!k.endsWith('On'));if(numbers.some(([,v])=>!Number.isFinite(v)))throw Error('Enter numbers for every muffler dimension.');if(numbers.some(([k,v])=>k!=='wool'&&k!=='packingPeak'&&k!=='fill'&&v<=0))throw Error('Dimensions and quality factors must be greater than zero.');
    const depth=(p.shell-p.core-2*p.wall)/2-p.wool;if(depth<=0)throw Error('Shell ID must leave positive Cerawool depth around the core and steel-wool barrier.');if(p.outlet>300||p.inlet>300||p.fill>1||p.open>70)throw Error('Check the outlet, fill, and perforation inputs.');
    const c=Math.sqrt(1.4*287.05*(p.temp+273.15)),rho=101325/(287.05*(p.temp+273.15));const mainZ=rho*c/area(p.inlet),qF=c/(4*p.qLength/1000),v=area(p.hCavity)*p.hCavityLength/1000,hF=c/(2*Math.PI)*Math.sqrt(area(p.hNeck)/(v*p.hNeckLength/1000));
    const knee=Math.max(450,c/(8*depth/1000));const packingScale=clamp(p.packingPeak*(p.length/520)**.65*(depth/34)**.4*(p.open/30)**.5*(3/p.hole)**.15*(p.fill/.7),0,30);
    const curves=bins.map(b=>{const f=b.frequency,omega=2*Math.PI*f;const power=(f/knee)**2.4,packing=packingScale*power/(1+power);
      let q=0,h=0;if(p.qOn){const zchar=rho*c/area(p.qId),r=zchar/(2*p.qQ),x=-zchar/Math.tan(2*Math.PI*f*p.qLength/1000/c);q=clamp(10*Math.log10(((1+mainZ*r/(2*(r*r+x*x)))**2+(mainZ*x/(2*(r*r+x*x)))**2)),0,30);}
      if(p.hOn){const inertance=rho*p.hNeckLength/1000/area(p.hNeck),r=2*Math.PI*hF*inertance/p.hQ,x=omega*inertance-rho*c*c/(omega*v);h=clamp(10*Math.log10(((1+mainZ*r/(2*(r*r+x*x)))**2+(mainZ*x/(2*(r*r+x*x)))**2)),0,30);}
      return {frequency:f,packing,q,h,total:packing+q+h,energy:b.energy,level:b.level};});
    const inputEnergy=sum(curves.map(x=>x.energy)),outEnergy=sum(curves.map(x=>x.energy*10**(-x.total/10))),overallCut=10*Math.log10(inputEnergy/outEnergy),output=val('meter-db')>0?val('meter-db')-overallCut:NaN;
    return {curves,c,rho,depth,knee,packingScale,qF,hF,v,overallCut,output,velocityRatio:area(p.inlet)/area(p.outlet)};
  }
  function diagram(p,m){
    const shellH=clamp(p.shell*1.02,72,135),coreH=clamp(p.core*.9,24,70),shellY=160-shellH/2,coreY=160-coreH/2,qColor=p.qOn?'#e7a16a':'#536c76',hColor=p.hOn?'#80b6c6':'#536c76';
    $('muffler-diagram').innerHTML=`<defs><pattern id="perf" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r="2.2" fill="#e7a16a"/></pattern><pattern id="wool" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 12L12 0" stroke="#8eaaa8" stroke-width="2"/></pattern></defs>
      <path d="M25 160H255M745 160H980" stroke="#9ab6be" stroke-width="${coreH}" fill="none"/>
      <rect x="255" y="${shellY}" width="490" height="${shellH}" rx="14" fill="#263a43" stroke="#90a8ae" stroke-width="3"/>
      <rect x="268" y="${shellY+9}" width="464" height="${shellH-18}" fill="url(#wool)" opacity=".45"/>
      <rect x="255" y="${coreY-5}" width="490" height="${coreH+10}" fill="#30444d" stroke="#a8c6c9" stroke-width="2"/>
      <rect x="261" y="${coreY-5}" width="478" height="${coreH+10}" fill="url(#perf)"/>
      <rect x="255" y="${coreY+5}" width="490" height="${coreH-10}" fill="#0b151b"/>
      <path d="M25 160H980" stroke="#e7a16a" stroke-width="2" stroke-dasharray="9 7"/>
      <path d="M125 ${coreY}V55H215" fill="none" stroke="${qColor}" stroke-width="16" stroke-linejoin="round"/><path d="M215 43V67" stroke="${qColor}" stroke-width="8"/>
      <path d="M850 ${coreY}V84" fill="none" stroke="${hColor}" stroke-width="16"/><rect x="782" y="26" width="136" height="58" rx="6" fill="#1a2d36" stroke="${hColor}" stroke-width="3"/>
      <text x="72" y="21" fill="${qColor}" font-size="14">EXTERNAL Q TUBE</text><text x="780" y="19" fill="${hColor}" font-size="14">EXTERNAL H CAVITY</text>
      <text x="25" y="220" fill="#a4b6bc" font-size="14">INLET ${fmt(p.inlet,0)} mm ID</text><text x="795" y="220" fill="#a4b6bc" font-size="14">OUTLET ${fmt(p.outlet,0)} mm ID</text>
      <text x="500" y="240" fill="#a4b6bc" font-size="14" text-anchor="middle">STRAIGHT-THROUGH PERFORATED CORE</text>
      <text x="500" y="272" fill="#edf1ee" font-size="15" text-anchor="middle">${fmt(p.length,0)} mm packed muffler · ${fmt(m.depth,0)} mm Cerawool depth</text>
      <text x="28" y="270" fill="${qColor}" font-size="14">${p.qOn?`${fmt(m.qF,0)} Hz · Ø${fmt(p.qId,0)} × ${fmt(p.qLength,0)} mm`:'Quarter-wave off'}</text>
      <text x="754" y="270" fill="${hColor}" font-size="14">${p.hOn?`${fmt(m.hF,0)} Hz · ${fmt(m.v*1000,2)} L`:'Helmholtz off'}</text>`;
  }
  function updateModel(){
    try{const p=modelParams(),{bins}=spectrum(),m=model(bins,p);state.model={params:p,...m};$('q-center').textContent=p.qOn?`${fmt(m.qF,0)} Hz`:'Off';$('h-center').textContent=p.hOn?`${fmt(m.hF,0)} Hz`:'Off';$('h-volume').textContent=`${fmt(m.v*1000,2)} L clear cavity`;$('model-output').textContent=Number.isFinite(m.output)?`${fmt(m.output)} dBC`:'—';$('model-goal').textContent=Number.isFinite(m.output)?`${fmt(m.overallCut)} dB modeled cut · ${m.output<=val('goal-db')?'at/below':'above'} ${fmt(val('goal-db'))} dBC goal`:`${fmt(m.overallCut)} dB modeled cut · enter matching dBC in stage 1`;
      const stride=Math.max(1,Math.floor(m.curves.length/240)),sample=m.curves.filter((_,i)=>i%stride===0||i===m.curves.length-1);lineChart('model-chart',[{data:sample.map(x=>[x.frequency,x.packing]),color:'#9bcaad'},{data:sample.map(x=>[x.frequency,x.q]),color:'#e7a16a'},{data:sample.map(x=>[x.frequency,x.h]),color:'#80b6c6'},{data:sample.map(x=>[x.frequency,x.total]),color:'#edf1ee',width:3.5}],{yMin:0,yMax:Math.max(20,Math.ceil(Math.max(...sample.map(x=>x.total))/10)*10)});
      const refMax=Math.max(...m.curves.map(x=>x.level));lineChart('output-chart',[{data:sample.map(x=>[x.frequency,x.level-refMax]),color:'#80b6c6',dash:true},{data:sample.map(x=>[x.frequency,x.level-refMax-x.total]),color:'#e7a16a'}],{yMin:-85,yMax:0});
      $('model-notes').innerHTML=`<p><b>Gas speed:</b> ${fmt(m.c,0)} m/s at ${fmt(p.temp,0)} °C, using an ideal-gas estimate. <b>Packing transition:</b> about ${fmt(m.knee,0)} Hz; maximum assigned high-frequency attenuation ${fmt(m.packingScale)} dB.</p><p><b>Flow geometry:</b> outlet-to-inlet area ratio ${fmt(1/m.velocityRatio,2)}; for equal mass flow, outlet velocity is approximately ${fmt(m.velocityRatio,2)}× inlet velocity. The tool assigns no sound reduction to outlet restriction because radiation and backpressure require a measured flow model.</p><p><b>Interpretation:</b> ${$('meter-type').value==='peak'?'The predicted overall level is a peak-anchored scenario, not a calibrated band peak prediction.':'The predicted overall level is an approximate LCeq scenario for the same operating condition.'} Resonator losses are idealized and summed independently; hot-flow interaction and the Cerawool absorption coefficient are unmeasured.</p>`;diagram(p,m);
    }catch(e){state.model=null;$('model-output').textContent='—';$('model-goal').textContent=e.message;$('model-chart').innerHTML='';$('output-chart').innerHTML='';$('model-notes').textContent='Correct the geometry to recalculate the sound scenario.';status(e.message,true);}
  }
  function download(name,text){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);}
  function exportPlan(){if(!state.plan)updateOptimizer();if(!state.plan)return;const p=state.plan;const lines=['band_lo_hz,band_hi_hz,relative_energy_share,ideal_cut_db,reference_dbc,goal_dbc,estimated_result_dbc,feasible',...p.groups.map(g=>[g.lo,g.hi,(g.energy/sum(p.groups.map(x=>x.energy))).toFixed(7),(p.cuts.get(g.label)||0).toFixed(3),p.base,p.goal,p.output.toFixed(2),p.feasible].join(','))];download('ideal-attenuation-plan.csv',lines.join('\r\n'));}
  function exportModel(){if(!state.model)return;const m=state.model,p=m.params,reference=val('meter-db')>0?val('meter-db'):'unavailable';const lines=[`# model=scenario; source=${state.source}; meter_type=${$('meter-type').value}; reference_dbc=${reference}; gas_temp_c=${p.temp}`, 'frequency_hz,packing_estimate_db,quarter_wave_ideal_db,helmholtz_ideal_db,combined_estimate_db,relative_input_db,relative_output_db',...m.curves.map(x=>[x.frequency,x.packing,x.q,x.h,x.total,x.level,x.level-x.total].map(n=>Number(n).toFixed(4)).join(','))];download('muffler-scenario-curve.csv',lines.join('\r\n'));}
  function clearSearch(){state.searchAbort?.abort();state.searchAbort=null;state.searchRunId++;state.search=null;$('search-results').innerHTML='';$('search-progress').hidden=true;$('search-run').disabled=false;$('search-stop').disabled=true;$('search-summary').textContent='Inputs changed. Optimize to compare modeled output and geometry.';}
  function drawSearchProgress(history,goal,total){
    const width=600,height=145,left=47,right=12,top=14,bottom=27;
    const values=history.map(x=>x.bestOutput),low=Math.floor(Math.min(goal,...values)-1),high=Math.ceil(Math.max(goal,...values)+1);
    const x=n=>left+(n/total)*(width-left-right),y=n=>top+(high-n)/(high-low)*(height-top-bottom);
    const points=history.map(item=>`${fmt(x(item.evaluated),1)},${fmt(y(item.bestOutput),1)}`).join(' ');
    $('search-progress-chart').innerHTML=`<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><line x1="${left}" y1="${y(goal)}" x2="${width-right}" y2="${y(goal)}" stroke="#9bcaad" stroke-dasharray="5 5"/><text x="${left-5}" y="${y(goal)+4}" text-anchor="end">${fmt(goal,1)}</text><polyline fill="none" stroke="#e7a16a" stroke-width="3" points="${points}"/><text x="${left}" y="${height-5}">0 trials</text><text x="${width-right}" y="${height-5}" text-anchor="end">${total} trials</text></svg>`;
  }
  async function runSearch(){
    clearSearch();const runId=state.searchRunId;
    try{
      const raw=$('search-seed').value.trim(),seed=Number(raw),count=val('search-count'),maxLength=val('search-max-length'),maxShell=val('search-max-shell'),reference=val('meter-db'),goal=val('search-goal'),params=modelParams();
      if(!raw||!Number.isSafeInteger(seed))throw Error('Enter a whole-number seed.');
      const {bins}=spectrum();model(bins,params);
      const limits={qIdMin:val('q-id-min'),qIdMax:val('q-id-max'),qLengthMin:val('q-length-min'),qLengthMax:val('q-length-max'),hNeckMin:val('h-neck-min'),hNeckMax:val('h-neck-max'),hNeckLengthMin:val('h-neck-length-min'),hNeckLengthMax:val('h-neck-length-max'),hCavityMin:val('h-cavity-min'),hCavityMax:val('h-cavity-max'),hCavityLengthMin:val('h-cavity-length-min'),hCavityLengthMax:val('h-cavity-length-max'),hVolumeMax:val('h-volume-max')};
      const controller=new AbortController();state.searchAbort=controller;const history=[];
      $('search-progress').hidden=false;$('search-progress-bar').value=0;$('search-best').textContent='—';$('search-gap').textContent='Searching geometry combinations…';$('search-count-progress').textContent='0 / 4800 trials';$('search-progress-chart').innerHTML='';$('search-run').disabled=true;$('search-stop').disabled=false;
      const onProgress=sample=>{if(runId!==state.searchRunId)return;history.push(sample);$('search-best').textContent=`${fmt(sample.bestOutput,2)} dBC`;$('search-gap').textContent=sample.bestOutput<=goal?`${fmt(goal-sample.bestOutput,2)} dB below ${fmt(goal)} dBC target`:`${fmt(sample.bestOutput-goal,2)} dB above ${fmt(goal)} dBC target`;$('search-count-progress').textContent=`${sample.evaluated} / ${sample.total} trials`;$('search-progress-bar').max=sample.total;$('search-progress-bar').value=sample.evaluated;drawSearchProgress(history,goal,sample.total);};
      const options=await window.SoundLabSearch.search({bins,params,reference,goal,seed,count,maxLength,maxShell,limits,model,onProgress,signal:controller.signal});
      if(runId!==state.searchRunId)return;
      state.search=options;
      const reached=options.filter(x=>x.meetsGoal).length;
      $('search-summary').textContent=`Seed ${seed} · ${options.length} distinct options · ${reached} modeled at or below ${fmt(goal)} dBC. All include a packed perforated muffler. Search scores favor reaching the goal, then a smaller package.`;
      $('search-results').innerHTML=options.map((x,i)=>{
        const p=x.params,branches=x.mode==='both'?'Quarter-wave + Helmholtz':x.mode==='quarter'?'Quarter-wave only':'Helmholtz only';
        return `<article class="search-card"><div class="search-card-head"><div><span class="overline">OPTION ${i+1} / ${esc(branches)}</span><h3>${esc(branches)}</h3></div><span>${x.meetsGoal?'GOAL MET':'ABOVE GOAL'}</span></div><div class="level">${fmt(x.output,2)} dBC</div><p class="goal-state ${x.meetsGoal?'meets':''}">${fmt(x.cut,2)} dB modeled reduction · ${x.meetsGoal?`${fmt(goal-x.output,2)} dB below`:`${fmt(x.output-goal,2)} dB above`} goal</p><dl class="search-specs"><div><dt>Packed muffler</dt><dd>${fmt(p.length,0)} mm × Ø${fmt(p.shell,0)} mm ID</dd></div><div><dt>Perforations / fill</dt><dd>${fmt(p.open,0)}% open · Ø${fmt(p.hole)} mm · ${fmt(p.fill,2)} fill</dd></div><div><dt>Quarter-wave</dt><dd>${p.qOn?`${fmt(x.qHz,0)} Hz · Ø${fmt(p.qId,0)} × ${fmt(p.qLength,0)} mm · Q ${fmt(p.qQ)}`:'Off'}</dd></div><div><dt>Helmholtz</dt><dd>${p.hOn?`${fmt(x.hHz,0)} Hz · ${fmt(x.cavityLiters,2)} L cavity Ø${fmt(p.hCavity,0)} × ${fmt(p.hCavityLength,0)} mm · neck Ø${fmt(p.hNeck,0)} × ${fmt(p.hNeckLength,0)} mm · Q ${fmt(p.hQ)}`:'Off'}</dd></div></dl><button class="secondary" type="button" data-apply-option="${i}">Load into model</button></article>`;
      }).join('');
      status(`${options.length} seeded muffler candidates generated. Their output is an experimental scenario estimate.`);
    }catch(e){if(runId!==state.searchRunId)return;state.search=null;$('search-results').innerHTML='';$('search-summary').textContent=e.message;status(e.message,e.message!=='Search stopped.');}
    finally{if(runId===state.searchRunId){state.searchAbort=null;$('search-run').disabled=false;$('search-stop').disabled=true;}}
  }
  function applySearch(index){
    const p=state.search?.[index]?.params;if(!p)return;
    const fields={shell:'shell-id',length:'packed-length',open:'open-area',hole:'hole-dia',fill:'packing-factor',qId:'q-id',qLength:'q-length',qQ:'q-q',hNeck:'h-neck-id',hNeckLength:'h-neck-length',hCavity:'h-cavity-id',hCavityLength:'h-cavity-length',hQ:'h-q'};
    for(const [key,id] of Object.entries(fields))$(id).value=p[key];
    $('q-enabled').checked=p.qOn;$('h-enabled').checked=p.hOn;updateModel();
    $('stage-3').scrollIntoView({behavior:'smooth',block:'start'});status(`Option ${index+1} loaded into the muffler model. Adjust its dimensions to explore the result.`);
  }
  function refresh(){try{clearSearch();const meter=val('meter-db');if(Number.isFinite(meter)&&meter!==0&&!(meter>0&&meter<180))throw Error('Enter an external C-weighted meter reading from 0 to 180 dBC.');updateStage1();updateOptimizer();updateModel();}catch(e){status(e.message,true);}}
  document.querySelectorAll('[data-stage]').forEach(tab=>tab.addEventListener('click',()=>{const n=Number(tab.dataset.stage);document.querySelectorAll('[data-stage]').forEach(t=>{const selected=t===tab;t.classList.toggle('active',selected);t.setAttribute('aria-selected',selected);t.tabIndex=selected?0:-1;});document.querySelectorAll('.stage').forEach(s=>s.hidden=s.id!==`stage-${n}`);if(n===3)updateModel();}));
  document.querySelector('.steps').addEventListener('keydown',e=>{if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;const tabs=[...document.querySelectorAll('[data-stage]')],i=tabs.indexOf(document.activeElement);if(i<0)return;e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?2:e.key==='ArrowRight'?(i+1)%3:(i+2)%3;tabs[j].click();tabs[j].focus();});
  $('fft-file').addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;try{const rows=parseAudacity(await f.text());state.fft=rows;state.source=f.name;$('meter-db').value='';$('source-kind').textContent='IMPORTED RECORDING';$('source-title').textContent=f.name;$('source-details').textContent=`${rows.length} Audacity bins · add matching dBC reading`;refresh();status(`${f.name}: ${rows.length} frequency rows loaded. Add its matching meter reading.`);}catch(err){status(err.message,true);}e.target.value='';});
  $('restore-default').addEventListener('click',()=>{state.fft=window.DEFAULT_FFT.map(([frequency,level])=>({frequency,level}));state.source='Built-in corrected 11k straight pipe';$('meter-db').value='121.1';$('meter-type').value='peak';$('fft-weighting').value='z';$('source-kind').textContent='BUILT-IN EXAMPLE';$('source-title').textContent='11k straight pipe';$('source-details').innerHTML='511 Audacity bins · 46.875 Hz spacing<br>Recorded external meter peak: 121.1 dBC';refresh();status('Built-in corrected 11k straight-pipe recording restored.');});
  $('optimize').addEventListener('click',()=>{updateOptimizer();status(state.plan?.feasible?'Ideal frequency cuts calculated.':'The goal cannot be reached within the selected band and cut limits.',!state.plan?.feasible);});
  $('goal-db').addEventListener('input',()=>{$('search-goal').value=$('goal-db').value;});
  $('search-goal').addEventListener('input',()=>{$('goal-db').value=$('search-goal').value;});
  $('search-run').addEventListener('click',runSearch);
  $('search-stop').addEventListener('click',()=>state.searchAbort?.abort());
  $('search-results').addEventListener('click',e=>{const button=e.target.closest('[data-apply-option]');if(button)applySearch(Number(button.dataset.applyOption));});
  $('export-plan').addEventListener('click',exportPlan);$('export-model').addEventListener('click',exportModel);
  document.querySelectorAll('input[type=number],select,input[type=checkbox]').forEach(el=>{el.addEventListener('input',refresh);el.addEventListener('change',refresh);});
  window.SoundLab={parseAudacity,cWeight,groups,optimize,model};refresh();
})();
