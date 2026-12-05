/* Leitura do código de barras da DANFE (Code-128, 44 dígitos) a partir de uma foto. Sem IA: só decodificação. */
window.NFScan = (function(){
  function dvOk(k){
    if(!/^\d{44}$/.test(k)) return false;
    var w=[2,3,4,5,6,7,8,9],s=0;
    for(var i=42,j=0;i>=0;i--,j++) s+=(+k[i])*w[j%8];
    var r=s%11, dv=r<2?0:11-r;
    return dv===+k[43];
  }
  function loadImg(file){
    return new Promise(function(ok,bad){
      var u=URL.createObjectURL(file), im=new Image();
      im.onload=function(){ok(im)}; im.onerror=function(){bad(new Error('img'))}; im.src=u;
    });
  }
  function canvasFrom(im,maxSide,rot,crop){
    var sw=im.naturalWidth||im.width, sh=im.naturalHeight||im.height;
    var sx=0,sy=0;
    if(crop){ sx=Math.round(sw*crop[0]); sy=Math.round(sh*crop[1]); sw=Math.round(sw*crop[2]); sh=Math.round(sh*crop[3]); }
    var sc=maxSide<10?maxSide:Math.min(1,maxSide/Math.max(sw,sh)), w=Math.round(sw*sc), h=Math.round(sh*sc);
    var c=document.createElement('canvas'), x=c.getContext('2d',{willReadFrequently:true});
    if(rot%180){c.width=h;c.height=w}else{c.width=w;c.height=h}
    x.translate(c.width/2,c.height/2); x.rotate(rot*Math.PI/180);
    x.drawImage(im,sx,sy,sw,sh,-w/2,-h/2,w,h);
    return c;
  }
  function pick(texts){
    for(var i=0;i<texts.length;i++){var d=String(texts[i]||'').replace(/\D/g,''); if(dvOk(d)) return d;}
    return null;
  }
  async function tryNative(c){
    if(!('BarcodeDetector' in window)) return null;
    try{ var bd=new BarcodeDetector({formats:['code_128']}); var r=await bd.detect(c); return pick(r.map(function(b){return b.rawValue})); }catch(e){return null}
  }
  var prepared=false;
  function zx(){
    var Z=window.ZXingWASM; if(!Z) return null;
    if(!prepared){ prepared=true; Z.prepareZXingModule({overrides:{locateFile:function(p,pre){return p.endsWith('.wasm')?new URL('zxing_reader.wasm',location.href).href:pre+p}},fireImmediately:true}); }
    return Z;
  }
  var OPT={formats:['Code128','ITF'],tryHarder:true,tryRotate:true,tryInvert:false,maxNumberOfSymbols:4};
  async function tryWasm(input){
    var Z=zx(); if(!Z) return null;
    try{ var r=await Z.readBarcodes(input,OPT); return pick(r.map(function(b){return b.text})); }catch(e){ console.warn('zxing',e); return null }
  }
  // Deixa o leitor pronto (baixa e compila o WebAssembly) antes do primeiro uso.
  function warm(){ var Z=zx(); if(Z){ try{ var c=document.createElement('canvas'); c.width=c.height=8; Z.readBarcodes(c.getContext('2d').getImageData(0,0,8,8),OPT).catch(function(){}); }catch(e){} } }
  function idata(c){ return c.getContext('2d').getImageData(0,0,c.width,c.height); }
  async function tryCanvas(c){ return (await tryNative(c)) || (await tryWasm(idata(c))); }
  // Foto: começa por uma versão menor (rápida); só se falhar tenta maior, recortes e a foto inteira.
  async function fromFile(file){
    var im=await loadImg(file), k;
    var plan=[[null,1800],[[0,0,1,.5],1600],[null,2600],[[.3,0,.7,.4],2],[[0,0,1,.5],2400]];
    for(var pl of plan){ k=await tryCanvas(canvasFrom(im,pl[1],0,pl[0])); if(k) return k; }
    return await tryWasm(file);
  }
  // Câmera ao vivo: lê a faixa central do vídeo várias vezes por segundo.
  function liveOk(){ return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  async function startLive(video, onKey, onStatus){
    var stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
    video.srcObject=stream; video.setAttribute('playsinline',''); video.muted=true; await video.play();
    try{ var tr=stream.getVideoTracks()[0], cap=tr.getCapabilities&&tr.getCapabilities(); if(cap&&cap.focusMode&&cap.focusMode.indexOf('continuous')>=0) tr.applyConstraints({advanced:[{focusMode:'continuous'}]}); }catch(e){}
    var parar=false, c=document.createElement('canvas'), x=c.getContext('2d',{willReadFrequently:true}), n=0;
    (async function loop(){
      while(!parar){
        var vw=video.videoWidth, vh=video.videoHeight;
        if(vw&&vh){
          // alterna entre a faixa central (rápido) e o quadro inteiro
          var full=(n++%3===2), sy=full?0:vh*.3, sh=full?vh:vh*.4, sc=Math.min(1,1400/vw);
          c.width=Math.round(vw*sc); c.height=Math.round(sh*sc);
          x.drawImage(video,0,sy,vw,sh,0,0,c.width,c.height);
          var k=await tryCanvas(c);
          if(k&&!parar&&onKey(k)!==false){ stop(); return; }
        }
        await new Promise(function(z){setTimeout(z,60)});
      }
    })();
    function stop(){ parar=true; stream.getTracks().forEach(function(t){t.stop()}); video.srcObject=null; }
    return stop;
  }
  // Decompõe a chave de acesso (layout oficial da NF-e)
  var UF={11:'RO',12:'AC',13:'AM',14:'RR',15:'PA',16:'AP',17:'TO',21:'MA',22:'PI',23:'CE',24:'RN',25:'PB',26:'PE',27:'AL',28:'SE',29:'BA',31:'MG',32:'ES',33:'RJ',35:'SP',41:'PR',42:'SC',43:'RS',50:'MS',51:'MT',52:'GO',53:'DF'};
  function parse(k){
    return { chave:k, uf:UF[k.slice(0,2)]||k.slice(0,2), ano:2000+ +k.slice(2,4), mes:+k.slice(4,6),
      cnpj:k.slice(6,20), modelo:k.slice(20,22), serie:String(+k.slice(22,25)), numero:String(+k.slice(25,34)) };
  }
  return {dvOk:dvOk, fromFile:fromFile, parse:parse, warm:warm, startLive:startLive, liveOk:liveOk};
})();
