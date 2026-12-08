/* Interactive busts use the same positions, normals and materials with either renderer. */
(() => {
  "use strict";
  const TAU = Math.PI * 2;
  const source = new URL(".", document.currentScript.src);
  const variants = new Set(["amina", "malik", "vera", "lev", "irina"]);
  const models = new Map();
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const colorBytes = rgb => rgb.map(value => Math.round(clamp(value, 0, 1) * 255));
  const suitColors={amina:[38,66,69],malik:[46,56,71],vera:[52,60,78],lev:[45,61,73],irina:[51,62,70]};

  function unpack(encoded, Type) {
    const raw = atob(encoded);
    const bytes = Uint8Array.from(raw, character => character.charCodeAt(0));
    return new Type(bytes.buffer);
  }

  function prepare(model) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const meshes = model.meshes.map(part => {
      const positions = Float32Array.from(unpack(part.positions, Int16Array), value => value / 10000);
      for (let i = 0; i < positions.length; i++) {
        const axis = i % 3;
        min[axis] = Math.min(min[axis], positions[i]);
        max[axis] = Math.max(max[axis], positions[i]);
      }
      const color = colorBytes(part.color || [.65, .65, .65]);
      const colors = part.vertexColors ? unpack(part.vertexColors, Uint8Array) : new Uint8Array(positions.length);
      if (!part.vertexColors) for (let i = 0; i < colors.length; i += 3) colors.set(color, i);
      return {
        positions, colors, photoUV:part.photoUV?unpack(part.photoUV,Uint16Array):null,
        vertexAlpha:part.vertexAlpha?unpack(part.vertexAlpha,Uint8Array):null,cutout:part.cutout,
        normals: Float32Array.from(unpack(part.normals, Int8Array), value => value / 127),
        indices: unpack(part.indices, part.indexBytes === 4 ? Uint32Array : Uint16Array),
        gloss: part.gloss ?? .25,
        skin: /skin|derm|face|neck|ear|nose|lip|eyelid/i.test(part.name || "") ? 1 : 0
      };
    });
    const center = min.map((v, i) => (v + max[i]) / 2);
    const scale = 1.94 / Math.max(max[1] - min[1], (max[0] - min[0]) * .84, .001);
    for (const mesh of meshes) {
      for (let i = 0; i < mesh.positions.length; i++) {
        mesh.positions[i] = (mesh.positions[i] - center[i % 3]) * scale;
      }
    }
    return meshes;
  }

  function loadModel(id) {
    if (models.has(id)) return models.get(id);
    const pending = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("assets/models/" + id + ".js", source);
      script.onload = () => {
        try {
          resolve(prepare(window.CYGNUS_MODELS[id]));
          delete window.CYGNUS_MODELS[id];
        }
        catch (error) { reject(error); }
        script.remove();
      };
      script.onerror = () => { script.remove(); reject(Error("Модель недоступна")); };
      document.head.append(script);
    }).catch(error => { models.delete(id); throw error; });
    models.set(id, pending);
    return pending;
  }

  // Both probes are built as miniature spacecraft with a faceted hull, paired solar
  // arrays, a thermal radiator, sensor optics and a communications mast.
  function spacecraft() {
    const pos = [], norm = [], col = [], ind = [];
    function triangle(a, b, c, color) {
      const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]);
      const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
      const length = Math.hypot(...n) || 1, index = pos.length / 3;
      pos.push(...a, ...b, ...c);
      for (let i = 0; i < 3; i++) { norm.push(...n.map(value => value / length)); col.push(...color); }
      ind.push(index, index + 1, index + 2);
    }
    function box(x, y, z, w, h, d, color) {
      const corners = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
        .map(([a,b,c]) => [x+a*w/2, y+b*h/2, z+c*d/2]);
      for (const [a,b,c,d] of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]) {
        triangle(corners[a],corners[b],corners[c],color); triangle(corners[a],corners[c],corners[d],color);
      }
    }
    const gold = [190,148,82], alloy = [159,181,187], glass = [55,105,143];
    box(0,0,0,.088,.071,.072,gold); box(0,.01,.04,.055,.034,.014,alloy);
    box(0,.011,.05,.024,.021,.01,[87,196,219]);
    box(0,0,0,.30,.012,.014,alloy);
    for (const side of [-1,1]) {
      box(side*.122,.006,0,.102,.069,.009,alloy);
      for(let x=0;x<3;x++)for(let y=0;y<2;y++) {
        box(side*(.091+x*.031),-.01+y*.03,.007,.027,.025,.004,glass);
      }
    }
    box(.011,.06,0,.008,.062,.007,alloy); box(.011,.09,0,.024,.009,.014,gold);
    return {positions:new Float32Array(pos),normals:new Float32Array(norm),colors:new Uint8Array(col),
      indices:new Uint16Array(ind),gloss:.8,skin:0};
  }

  const paths=[
    {roll:.67, radius:.75, inclination:.51, speed:.00039, phase:.3, color:[158,208,239]},
    {roll:-.70, radius:.81, inclination:.47, speed:-.00032, phase:2.9, color:[222,184,147]}
  ];
  function orbitPoint(path,angle) {
    const u=path.radius*Math.cos(angle),v=Math.sin(angle);
    const short=path.inclination*path.radius*v;
    const a=Math.cos(path.roll),b=Math.sin(path.roll);
    return [u*a-short*b,.32+u*b+short*a,.83*v];
  }
  function orbitTrack(path) {
    const pos=[],n=[],c=[],indices=[];
    for (let i=0;i<=192;i++) {
      const angle=i*TAU/192,p=orbitPoint(path,angle),q=orbitPoint(path,angle+.001);
      const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy)||1;
      for (const offset of [-.0055,.0055]) {
        pos.push(p[0]-dy/length*offset,p[1]+dx/length*offset,p[2]); n.push(0,0,1); c.push(...path.color);
      }
      if(i) {const j=2*i; indices.push(j-2,j-1,j,j,j-1,j+1);}
    }
    return {positions:new Float32Array(pos),normals:new Float32Array(n),colors:new Uint8Array(c),
      indices:new Uint16Array(indices),gloss:0,skin:0,alpha:.40};
  }

  // Rotation matrix in column-major order, shared by the GPU and CPU renderers.
  function rotation(yaw,pitch,roll=0) {
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch),u=Math.cos(roll),v=Math.sin(roll);
    return [u*c-v*b*s, v*c+u*b*s, -a*s, -v*a,u*a,b, u*s+v*b*c,v*s-u*b*c,a*c];
  }
  const still = rotation(0,0), zero=[0,0,0];
  const probeMesh=spacecraft(),tracks=paths.map(orbitTrack);
  function poses(meshes, view) {
    const pose=rotation(view.yaw,view.pitch);
    const objects=meshes.map(mesh=>({mesh,rot:pose,at:zero}));
    for(const [i,path] of paths.entries()){
      const angle=path.phase+view.time*path.speed;
      objects.push({mesh:tracks[i],rot:still,at:zero});
      objects.push({mesh:probeMesh,rot:rotation(angle*.82,.23,path.roll),at:orbitPoint(path,angle)});
    }
    return objects;
  }

  const vertexSource = `
    attribute vec3 position, normal, color, photoUV;
    attribute float vertexAlpha;
    uniform mat3 rotation;
    uniform vec3 translate;
    uniform vec2 projection;
    varying vec3 vNormal, vColor, vLocal, vWorld, vPhoto;
    varying float vAlpha;
    void main() {
      vec3 p = rotation*position + translate;
      float eye = 4.8-p.z;
      gl_Position=vec4(p.x*projection.x*4.8,(p.y*projection.y*4.8)-.25*eye,-p.z*.2,eye);
      vNormal=rotation*normal; vColor=color; vLocal=position; vWorld=p;vPhoto=photoUV;
      vAlpha=vertexAlpha;
    }`;
  const fragmentSource = `
    precision highp float;
    varying vec3 vNormal, vColor, vLocal, vWorld, vPhoto;
    varying float vAlpha;
    uniform sampler2D portrait;
    uniform float hasPhoto, cutout;
    uniform vec3 fabric;
    uniform float gloss, skin, opacity;
    void main() {
      vec3 n=normalize(vNormal), eye=normalize(vec3(0.,0.,4.8)-vWorld);
      vec3 key=normalize(vec3(-.66,.78,1.10)), fill=normalize(vec3(.82,.15,.62));
      float front=max(dot(n,key),0.), side=max(dot(n,fill),0.);
      float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.)*max(dot(n,normalize(vec3(.8,.6,-.6))),0.);
      vec4 texel=texture2D(portrait,vPhoto.xy);
      if(cutout>.5&&mix(vAlpha,texel.a,hasPhoto)<.42)discard;
      float weight=smoothstep(.486,.511,vPhoto.z);
      vec3 suit=fabric*(.94+.08*sin(vLocal.x*188.+vLocal.y*81.)*sin(vLocal.z*120.));
      vec3 mapped=mix(texel.rgb,mix(suit,texel.rgb,weight),skin);
      vec3 surface=mix(vColor,mapped,hasPhoto*texel.a);
      vec3 base=pow(surface,vec3(2.2));
      vec3 diffuse=vec3(.37,.40,.48)+front*vec3(1.09,.97,.84)+side*vec3(.27,.34,.45);
      float spec=pow(max(dot(n,normalize(key+eye)),0.),mix(24.,94.,gloss));
      float pores=fract(sin(dot(floor(vLocal*610.),vec3(12.91,67.17,25.13)))*46103.53);
      vec3 light=base*diffuse*(1.+skin*(pores-.5)*.075);
      light+=spec*(.010+gloss*.068)*vec3(1.,.90,.79)+rim*vec3(.11,.18,.23)*(1.-cutout*.76);
      light+=base*skin*vec3(.030,.009,.004)*max(0.,dot(-n,key));
      gl_FragColor=vec4(pow(clamp(light,0.,1.),vec3(1./2.2)),opacity);
    }`;

  function gpu(canvas,fabric) {
    const gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:"low-power"});
    if(!gl) return null;
    const wide=gl.getExtension("OES_element_index_uint");
    const program=gl.createProgram();
    for(const [kind,text] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
      const shader=gl.createShader(kind);gl.shaderSource(shader,text);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniforms={},attrib={};
    for(const k of ["rotation","translate","projection","gloss","skin","opacity","hasPhoto","cutout"])uniforms[k]=gl.getUniformLocation(program,k);
    gl.uniform3fv(gl.getUniformLocation(program,"fabric"),fabric.map(c=>c/255));
    for(const k of ["position","normal","color","photoUV","vertexAlpha"]) {
      attrib[k]=gl.getAttribLocation(program,k);gl.enableVertexAttribArray(attrib[k]);
    }
    const buffers=new Map();
    function upload(mesh){
      const result={};
      const expanded=mesh.indices instanceof Uint32Array && !wide;
      for(const [name,field] of [["position","positions"],["normal","normals"],["color","colors"],["photoUV","photoUV"],["vertexAlpha","vertexAlpha"]]) {
        const components=name==="vertexAlpha"?1:3;
        let data=mesh[field]||(components===1?new Uint8Array(mesh.positions.length/3).fill(255):new Uint16Array(mesh.positions.length));
        if(expanded) {
          const flat=new data.constructor(mesh.indices.length*components);
          mesh.indices.forEach((v,i)=>{for(let k=0;k<components;k++)flat[components*i+k]=data[components*v+k]});
          data=flat;
        }
        result[name]=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,result[name]);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      }
      if(!expanded){
        result.indices=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,result.indices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      }
      buffers.set(mesh,result);return result;
    }
    const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);
    for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.LINEAR);
    gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    return {
      mode:"webgl",
      setPhoto(image){gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);gl.uniform1f(uniforms.hasPhoto,1)},
      draw(objects,w,h) {
        gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        const fit=Math.min(h*.596,w*.51);
        gl.uniform2f(uniforms.projection,2*fit/w,2*fit/h);
        for(const {mesh,rot,at} of objects) {
          const data=buffers.get(mesh)||upload(mesh);
          for(const name of ["position","normal","color","photoUV","vertexAlpha"]) {
            gl.bindBuffer(gl.ARRAY_BUFFER,data[name]);
            const type=name==="color"||name==="vertexAlpha"?gl.UNSIGNED_BYTE:name==="photoUV"?gl.UNSIGNED_SHORT:gl.FLOAT;
            gl.vertexAttribPointer(attrib[name],name==="vertexAlpha"?1:3,type,type!==gl.FLOAT,0,0);
          }
          gl.uniformMatrix3fv(uniforms.rotation,false,rot);gl.uniform3fv(uniforms.translate,at);
          gl.uniform1f(uniforms.gloss,mesh.gloss);gl.uniform1f(uniforms.skin,mesh.skin);gl.uniform1f(uniforms.opacity,mesh.alpha??1);
          gl.uniform1f(uniforms.cutout,mesh.cutout?1:0);
          if(data.indices){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,data.indices);gl.drawElements(gl.TRIANGLES,mesh.indices.length,mesh.indices instanceof Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,0);}
          else gl.drawArrays(gl.TRIANGLES,0,mesh.indices.length);
        }
      },
      dispose() {
        for(const group of buffers.values())for(const buffer of Object.values(group))gl.deleteBuffer(buffer);
        gl.deleteTexture(texture);gl.deleteProgram(program);gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    };
  }
  function software(canvas) {
    const ctx=canvas.getContext('2d');
    return { mode:'canvas', draw(objects,w,h){
      ctx.clearRect(0,0,w,h);const fit=Math.min(h*.596,w*.51),tris=[];
      for(const {mesh,rot,at} of objects){
        const pos=mesh.positions,n=mesh.normals,col=mesh.colors,indices=mesh.indices,verts=new Float32Array(pos.length),brightness=new Float32Array(pos.length/3);
        for(let i=0;i<pos.length;i+=3){
          const x=pos[i],y=pos[i+1],z=pos[i+2];const rx=rot[0]*x+rot[3]*y+rot[6]*z+at[0],ry=rot[1]*x+rot[4]*y+rot[7]*z+at[1],rz=rot[2]*x+rot[5]*y+rot[8]*z+at[2];
          const p=4.8/(4.8-rz);verts[i]=w/2+rx*p*fit;verts[i+1]=h*.625-ry*p*fit;verts[i+2]=rz;
          const nx=rot[0]*n[i]+rot[3]*n[i+1]+rot[6]*n[i+2],ny=rot[1]*n[i]+rot[4]*n[i+1]+rot[7]*n[i+2],nz=rot[2]*n[i]+rot[5]*n[i+1]+rot[8]*n[i+2];
          brightness[i/3]=.68+.46*Math.max(0,-nx*.46+ny*.49+nz*.74);
        }
        for(let i=0;i<indices.length;i+=3){const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
          if(mesh.vertexAlpha&&mesh.cutout&&(mesh.vertexAlpha[a/3]+mesh.vertexAlpha[b/3]+mesh.vertexAlpha[c/3])/3<107)continue;
          if(!mesh.cutout&&(verts[b]-verts[a])*(verts[c+1]-verts[a+1])-(verts[b+1]-verts[a+1])*(verts[c]-verts[a])>0)continue;
          const light=(brightness[a/3]+brightness[b/3]+brightness[c/3])/9;
          const color=[0,1,2].map(k=>Math.min(255,Math.round((col[a+k]+col[b+k]+col[c+k])*light)));
          tris.push({z:verts[a+2]+verts[b+2]+verts[c+2],verts,a,b,c,fill:'rgba('+color.join(',')+','+(mesh.alpha??1)+')'});
        }
      }
      tris.sort((a,b)=>a.z-b.z);for(const t of tris){const v=t.verts;ctx.fillStyle=t.fill;ctx.beginPath();ctx.moveTo(v[t.a],v[t.a+1]);ctx.lineTo(v[t.b],v[t.b+1]);ctx.lineTo(v[t.c],v[t.c+1]);ctx.closePath();ctx.fill()}
    },dispose(){}};
  }
  window.mountBust=function(element,id,name){
    if(!variants.has(id))throw Error('Неизвестный образ');
    let canvas=document.createElement('canvas');
    const bar=document.createElement('div'),status=document.createElement('span');
    canvas.className='bust-canvas';canvas.tabIndex=0;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Объёмный портрет: '+name+'. Поверните мышью или клавишами со стрелками.');
    bar.className='bust-controls';status.className='bust-loading';status.textContent='Загрузка модели…';status.setAttribute('role','status');element.replaceChildren(canvas,bar,status);
    const home={yaw:-.44,pitch:.09};
    const view={...home,time:0},target={...home};let frame=0,dead=false,mesh=null,drag=null,previous=0,renderer;
    try{renderer=gpu(canvas,suitColors[id])}catch{
      const replacement=canvas.cloneNode();canvas.replaceWith(replacement);canvas=replacement;
    }
    if(!renderer)renderer=software(canvas);
    canvas.dataset.renderer=renderer.mode;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const render=t=>{frame=0;if(dead||!mesh)return;const dt=Math.min(100,t-(previous||t));previous=t;
      const ratio=Math.min(devicePixelRatio||1,renderer.mode==='webgl'?2:1),w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      const smoothing=reduced.matches?1:1-Math.exp(-Math.max(dt,16)/48);
      view.yaw+=(target.yaw-view.yaw)*smoothing;view.pitch+=(target.pitch-view.pitch)*smoothing;
      if(!reduced.matches)view.time+=dt;
      renderer.draw(poses(mesh,view),w,h);
      if(!reduced.matches&&!document.hidden)queue();
    };
    const queue=()=>{if(!dead&&!frame)frame=requestAnimationFrame(render)};
    if(renderer.setPhoto&&location.protocol!=="file:"){
      const photo=new Image();photo.onload=()=>{if(!dead){renderer.setPhoto(photo);canvas.dataset.texture="ready";queue()}};photo.src=new URL("assets/models/"+id+".webp",source);
    }
    const shift=(x,y)=>{target.yaw+=x;target.pitch=clamp(target.pitch+y,.065,.26);queue()};
    for(const [label,symbol,action] of [['Повернуть влево','‹',()=>shift(-Math.PI/8,0)],['Исходный ракурс','◎',()=>{target.yaw=home.yaw+Math.round((target.yaw-home.yaw)/TAU)*TAU;target.pitch=home.pitch;queue()}],['Повернуть вправо','›',()=>shift(Math.PI/8,0)]]){const b=document.createElement('button');b.type='button';b.textContent=symbol;b.title=label;b.setAttribute('aria-label',label);b.onclick=action;bar.append(b)}
    canvas.onpointerdown=e=>{if(e.button!==0)return;drag=[e.pointerId,e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};
    canvas.onpointermove=e=>{if(drag?.[0]!==e.pointerId)return;shift((e.clientX-drag[1])*.012,(e.clientY-drag[2])*.007);drag=[e.pointerId,e.clientX,e.clientY]};
    canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=()=>{drag=null};
    canvas.onkeydown=e=>{const deltas={ArrowLeft:[-.16,0],ArrowRight:[.16,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]};if(deltas[e.key]){e.preventDefault();shift(...deltas[e.key])}};
    const ro=new ResizeObserver(queue);ro.observe(element);reduced.addEventListener('change',queue);document.addEventListener('visibilitychange',queue);
    loadModel(id).then(m=>{if(!dead){mesh=m;status.hidden=true;canvas.dataset.ready='true';queue()}}).catch(()=>{if(!dead)status.textContent='Не удалось открыть модель. Обновите страницу.'});
    return ()=>{dead=true;cancelAnimationFrame(frame);ro.disconnect();reduced.removeEventListener('change',queue);document.removeEventListener('visibilitychange',queue);renderer.dispose()};
  };
})();
