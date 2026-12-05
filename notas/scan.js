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
  // Leitor nativo do celular (Android/Chrome): cria uma vez só e reaproveita.
  var det=null, detOk=null;
  async function nativo(){
    if(detOk!==null) return detOk?det:null;
    try{ if('BarcodeDetector' in window){ var f=await BarcodeDetector.getSupportedFormats(); if(f.indexOf('code_128')>=0){ det=new BarcodeDetector({formats:['code_128']}); detOk=true; return det; } } }catch(e){}
    detOk=false; return null;
  }
  async function tryNative(c){
    var d=await nativo(); if(!d) return null;
    try{ var r=await d.detect(c); return pick(r.map(function(b){return b.rawValue})); }catch(e){return null}
  }
  var prepared=false;
  function zx(){
    var Z=window.ZXingWASM; if(!Z) return null;
    if(!prepared){ prepared=true; Z.prepareZXingModule({overrides:{locateFile:function(p,pre){return p.endsWith('.wasm')?new URL('zxing_reader.wasm',location.href).href:pre+p}},fireImmediately:true}); }
    return Z;
  }
  var OPT={formats:['Code128','ITF'],tryHarder:true,tryRotate:true,tryInvert:false,maxNumberOfSymbols:4};
  // rápido: só Code-128 deitado, sem as tentativas extras (é o que mais pesava no celular)
  var RAPIDO={formats:['Code128'],tryHarder:false,tryRotate:false,tryInvert:false,tryDownscale:false,maxNumberOfSymbols:1};
  async function tryWasm(input,opt){
    var Z=zx(); if(!Z) return null;
    try{ var r=await Z.readBarcodes(input,opt||OPT); return pick(r.map(function(b){return b.text})); }catch(e){ console.warn('zxing',e); return null }
  }
  // Deixa o leitor pronto (baixa e compila o WebAssembly) antes do primeiro uso.
  function warm(){ var Z=zx(); if(Z){ try{ var c=document.createElement('canvas'); c.width=c.height=8; Z.readBarcodes(c.getContext('2d').getImageData(0,0,8,8),OPT).catch(function(){}); }catch(e){} } }
  function idata(c){ return c.getContext('2d').getImageData(0,0,c.width,c.height); }
  async function tryCanvas(c){ return (await tryNative(c)) || (await tryWasm(idata(c))); }
  // Foto: começa por uma versão menor (rápida); só se falhar tenta maior, recortes e a foto inteira.
  async function fromFile(file){
    var im=await loadImg(file), k;
    // primeiro as tentativas rápidas; só depois as demoradas
    var c1=canvasFrom(im,1800,0,null);
    k=(await tryNative(c1))||(await tryWasm(idata(c1),RAPIDO)); if(k) return k;
    var plan=[[null,1800],[[0,0,1,.5],1600],[null,2600],[[.3,0,.7,.4],2],[[0,0,1,.5],2400]];
    for(var pl of plan){ k=await tryCanvas(canvasFrom(im,pl[1],0,pl[0])); if(k) return k; }
    return await tryWasm(file);
  }
  // Câmera ao vivo: lê a faixa central do vídeo várias vezes por segundo.
  function liveOk(){ return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  async function startLive(video, onKey, opts){
    opts=opts||{};
    var stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
    video.srcObject=stream; video.setAttribute('playsinline',''); video.muted=true; await video.play();
    var tr=stream.getVideoTracks()[0], cap={};
    try{ cap=(tr.getCapabilities&&tr.getCapabilities())||{}; if(cap.focusMode&&cap.focusMode.indexOf('continuous')>=0) tr.applyConstraints({advanced:[{focusMode:'continuous'}]}); }catch(e){}
    var parar=false, c=document.createElement('canvas'), x=c.getContext('2d',{willReadFrequently:true}), n=0, temNativo=!!(await nativo());
    (async function loop(){
      while(!parar){
        var vw=video.videoWidth, vh=video.videoHeight;
        if(vw&&vh&&!(opts.pausado&&opts.pausado())){
          // só a faixa da moldura amarela que aparece na tela (o vídeo é cortado para caber na caixa)
          var bw=video.clientWidth||vw, bh=video.clientHeight||vh, sc0=Math.max(bw/vw,bh/vh);
          var visW=bw/sc0, visH=bh/sc0, ox=(vw-visW)/2, oy=(vh-visH)/2;
          var sx=ox+visW*.03, sw=visW*.94, sy=oy+visH*.18, sh=visH*.64;
          var sc=Math.min(1,1280/sw);
          c.width=Math.round(sw*sc); c.height=Math.round(sh*sc);
          x.drawImage(video,sx,sy,sw,sh,0,0,c.width,c.height);
          var k=null, i=n++;
          if(temNativo&&i%2===0) k=await tryNative(c);
          else k=await tryWasm(idata(c), i%6===5?{formats:['Code128'],tryHarder:true,tryRotate:false,tryInvert:false,maxNumberOfSymbols:1}:RAPIDO);
          if(k&&!parar&&onKey(k)!==false){ stop(); return; }
          await new Promise(function(z){setTimeout(z,10)});
        } else await new Promise(function(z){setTimeout(z,120)});
      }
    })();
    function stop(){ parar=true; stream.getTracks().forEach(function(t){t.stop()}); video.srcObject=null; }
    stop.lanterna=cap.torch?function(on){ return tr.applyConstraints({advanced:[{torch:!!on}]}); }:null;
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
