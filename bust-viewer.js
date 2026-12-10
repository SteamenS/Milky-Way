/* Interactive busts use the same positions, normals and materials with either renderer. */
(() => {
  "use strict";
  const TAU = Math.PI * 2;
  const source = new URL(typeof document==="undefined"?self.location.href:document.currentScript.src);
  function modelAsset(file) {
    const url = new URL("assets/models/" + file, source);
    if(url.protocol!=="file:")url.search=source.search;
    return url;
  }
  const variants = new Set(["amina", "malik", "vera", "lev", "irina", "rectro"]);
  const models = new Map();
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const colorBytes = rgb => rgb.map(value => Math.round(clamp(value, 0, 1) * 255));
  const suitColors={rectro:[39,65,75],amina:[38,66,69],malik:[46,56,71],vera:[52,60,78],lev:[45,61,73],irina:[51,62,70]};
  const maxPitch = .20;
  const clearanceStep = .045;

  function unpack(encoded, Type) {
    const raw = atob(encoded);
    const bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    return new Type(bytes.buffer);
  }

  const cuts={
    rectro:{hair:[64,47,37],skin:[1,1,1],sweep:.72,length:13},
    lev:{hair:[49,41,38],skin:[.98,.97,.94],sweep:-.67,length:10},
    malik:{hair:[43,35,33],skin:[.61,.52,.49],sweep:.16,length:6},
    vera:{hair:[96,59,43],skin:[1.05,1.02,1.01],sweep:-1.08,length:19},
    irina:{hair:[43,36,39],skin:[.99,.96,.93],sweep:1.04,length:17}
  };

  // Each lock walks adjacent vertices on the sculpt. Its tapered cross-section
  // is lifted along the surface normal and both edges meet the scalp.
  function groom(mesh,style){
    const {positions:p,normals:n,colors,indices}=mesh, count=p.length/3;
    const cover=new Float32Array(count), adjacency=new Map(),roots=[];
    for(let i=0;i<count;i++){
      const k=i*3,x=p[k],y=p[k+1],z=p[k+2],az=Math.atan2(x,z-.03);
      const front=(1+Math.cos(az))*.5;
      const hairline=-.36+.49*front**1.8+.024*Math.sin(az*3+style.sweep);
      const ear=Math.exp(-((Math.abs(az)-1.48)**2)/.085);
      const weight=clamp((y-hairline-.12*ear)*85,0,1);
      cover[i]=weight;
      const flow=az*24+y*30*style.sweep+1.6*Math.sin(az*3+y*9);
      const wave=(1+Math.cos(flow+1.4*Math.sin(az*2.7-y*11)))*.5;
      const lift=weight*(.005+.006*wave+.009*front);
      const face=clamp((z-.16)*5,0,1);
      const ax=Math.abs(x);
      const patch=(cx,cy,w,h)=>Math.exp(-(((ax-cx)/w)**2+((y-cy)/h)**2));
      const blush=face*(.82*patch(.19,-.245,.10,.10)+.67*patch(0,-.235,.065,.060))
                    +.55*patch(.31,-.20,.06,.105);
      const cool=face*(.72*patch(.14,-.17,.085,.045)+.45*patch(.23,-.38,.11,.14));
      const golden=face*patch(.09,.025,.22,.11);
      const mottling=.012*Math.sin(54*x+9*Math.sin(14*z))*Math.sin(39*y-17*z);
      const pigment=[1+.071*blush-.035*cool+.026*golden,
                     1-.040*blush+.008*cool+.009*golden,
                     1-.025*blush+.052*cool-.034*golden];
      for(let j=0;j<3;j++){
        const skin=colors[k+j]*(y>-.74?style.skin[j]*(pigment[j]+mottling):1);
        colors[k+j]=clamp(skin*(1-weight)+weight*style.hair[j]*(.86+.20*wave),0,255);
        p[k+j]+=n[k+j]*lift;
      }
      if(weight>.75 && ((Math.imul(i+1,2654435761)>>>0)%43===0))roots.push(i);
    }
    mesh.vertexAlpha=Uint8Array.from(cover,w=>Math.round(w*255));
    mesh.groomed=true;
    const connect=(a,b)=>{if(cover[a]<.1||cover[b]<.1)return;
      let list=adjacency.get(a);if(!list)adjacency.set(a,list=[]);
      if(!list.includes(b))list.push(b);
    };
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      if(!(cover[a]+cover[b]+cover[c]))continue;
      connect(a,b);connect(b,a);connect(b,c);connect(c,b);connect(c,a);connect(a,c);
    }
    const pos=[],normal=[],col=[],tri=[];
    for(const root of roots){
      let current=root,previous=-1;const first=pos.length/3;
      for(let j=0;j<style.length;j++){
        const k=current*3, nx=n[k],ny=n[k+1],nz=n[k+2];
        const dx=style.sweep,dy=-.52+.75*nz,dz=-1;
        const dot=dx*nx+dy*ny+dz*nz;
        const tx=dx-dot*nx,ty=dy-dot*ny,tz=dz-dot*nz;
        const len=Math.hypot(tx,ty,tz)||1;
        const side=[(ny*tz-nz*ty)/len,(nz*tx-nx*tz)/len,(nx*ty-ny*tx)/len];
        const taper=Math.sin(Math.PI*(j+.3)/style.length)**.65;
        for(const lane of [-1,0,1]){
          const ridge=lane===0?.0028*taper:.0003;
          for(let d=0;d<3;d++){
            pos.push(p[k+d]+n[k+d]*ridge+side[d]*lane*.0023*taper);
            normal.push(n[k+d]+side[d]*lane*.28);
            col.push(style.hair[d]*(lane===0?1.18:.82));
          }
        }
        if(j){const a=first+(j-1)*3;tri.push(a,a+1,a+3,a+1,a+4,a+3,a+1,a+2,a+4,a+2,a+5,a+4)}
        let next=-1,best=.14;
        for(const v of adjacency.get(current)||[]){
          if(v===previous)continue;
          const q=v*3,x=p[q]-p[k],y=p[q+1]-p[k+1],z=p[q+2]-p[k+2];
          const alignment=(tx*x+ty*y+tz*z)/(len*(Math.hypot(x,y,z)||1));
          if(alignment>best){best=alignment;next=v}
        }
        if(next<0)break;previous=current;current=next;
      }
    }
    return {positions:new Float32Array(pos),normals:new Float32Array(normal),colors:new Uint8Array(col),
      indices:pos.length/3>65535?new Uint32Array(tri):new Uint16Array(tri),hair:true,skin:0,gloss:.29};
  }

  function prepare(model,style) {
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
        tripoSkin: Boolean(model.noraLidRelief && part.captured),
        fineHair: part.name === "Brows and lashes",
        eyes: part.name === "Eyes",
        hair: part.name === "Hair",
        skin: /skin|derm|face|neck|ear|nose|lip|eyelid/i.test(part.name || "") ? 1 : 0
      };
    });
    if(style)meshes.push(groom(meshes[0],style));
    const center = min.map((v, i) => (v + max[i]) / 2);
    const scale = 1.94 / Math.max(max[1] - min[1], (max[0] - min[0]) * .84, .001);
    for (const mesh of meshes) {
      for (let i = 0; i < mesh.positions.length; i++) {
        mesh.positions[i] = (mesh.positions[i] - center[i % 3]) * scale;
      }
    }
    return {meshes,orbits:makeOrbits(meshes,model.orbitHeight),surfaceMap:Boolean(model.surfaceMap)};
  }

  let rectroSource;
  function loadSculpt(id){
    if(!rectroSource)rectroSource=fetch(modelAsset("rectro.mesh")).then(async response=>{
      if(!response.ok)throw Error("Модель недоступна");
      return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
    }).catch(error=>{rectroSource=null;throw error});
    return rectroSource.then(model=>prepare(model,cuts[id]));
  }
  let sculptWorker;
  const waiting=new Map();
  function prepareSculpt(id){
    if(typeof Worker==="undefined"||location.protocol==="file:")return loadSculpt(id);
    return new Promise((resolve,reject)=>{
      if(!sculptWorker){
        sculptWorker=new Worker(source);
        sculptWorker.onmessage=({data})=>{
          const pending=waiting.get(data.id);
          waiting.delete(data.id);
          if(data.error)pending.reject(Error(data.error));else pending.resolve(data.model);
        };
        sculptWorker.onerror=()=>{
          sculptWorker.terminate();sculptWorker=null;
          for(const [key,pending] of waiting)loadSculpt(key).then(pending.resolve,pending.reject);
          waiting.clear();
        };
      }
      waiting.set(id,{resolve,reject});sculptWorker.postMessage(id);
    });
  }
  function loadModel(id) {
    if (models.has(id)) return models.get(id);
    const pending = (cuts[id] ? prepareSculpt(id) : new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = modelAsset(id+".js");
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
    })).catch(error => { models.delete(id); throw error; });
    models.set(id, pending);
    return pending;
  }

  function spacecraft(warm) {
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
    function cylinder(x,y,z,radius,depth,color,upper=radius,count=14) {
      for (let i=0;i<count;i++) {
        const a=i*TAU/count,b=(i+1)*TAU/count;
        const point=(t,r,d)=>[x+r*Math.cos(t),y+r*Math.sin(t),z+d];
        const u=point(a,radius,-depth/2),v=point(b,radius,-depth/2);
        const w=point(b,upper,depth/2),q=point(a,upper,depth/2);
        triangle(u,v,w,color);triangle(u,w,q,color);
        triangle([x,y,z-depth/2],v,u,color);triangle([x,y,z+depth/2],q,w,color);
      }
    }
    const accent=warm?[181,125,66]:[80,132,147], alloy=[155,163,169], frame=[49,64,78], black=[20,26,34];
    cylinder(0,0,0,.046,.078,alloy,.041,8);
    cylinder(0,0,-.045,.038,.020,frame,.047);
    cylinder(0,0,-.062,.026,.021,accent,.031);
    cylinder(0,0,-.075,.022,.008,black);
    cylinder(0,0,.047,.044,.027,accent,.028);
    cylinder(0,0,.065,.028,.009,black);
    cylinder(0,0,.071,.018,.007,[44,109,137],.013);
    if(warm){
      for(const x of [-.031,.031]){
        cylinder(x,.008,.055,.009,.017,alloy);
        cylinder(x,.008,.064,.005,.006,black);
      }
    }else{
      cylinder(0,0,.052,.035,.008,alloy);
    }
    box(0,-.009,0,.244,.009,.014,frame);
    box(-.027,-.039,-.005,.014,.026,.057,accent);
    box(.027,-.039,-.005,.014,.026,.057,accent);
    for (const side of [-1,1]) {
      box(side*.114,0,0,.086,.057,.007,frame);
      box(side*.114,0,.003,.081,.052,.004,alloy);
      for (let col=0;col<4;col++) for (let row=0;row<3;row++) {
        const x=side*(.082+col*.0205), y=-.016+row*.016;
        const tone=(col+row)%3*6;
        box(x,y,.007,.0185,.014,.003,[27+tone,56+tone,92+tone]);
        box(x,y,.009,.018,.001,.001,[83,123,150]);
      }
      cylinder(side*.066,0,.008,.010,.009,accent);
      box(side*.114,0,-.005,.074,.042,.005,black);
    }
    box(.010,.060,-.010,.004,.046,.004,alloy);
    cylinder(.010,.082,-.010,.015,.010,alloy,.025,20);
    cylinder(.010,.082,-.003,.022,.004,frame,.022,20);
    cylinder(.010,.082,.003,.006,.011,accent);
    cylinder(-.022,-.011,.059,.006,.014,[237,125,124]);
    cylinder(.022,-.011,.059,.006,.014,[126,238,216]);
    return {positions:Float32Array.from(pos,v=>v*.78),normals:new Float32Array(norm),colors:new Uint8Array(col),
      indices:new Uint16Array(ind),gloss:.66,skin:0};
  }

  function orbitPoint(path,angle) {
    const u=Math.cos(angle),v=Math.sin(angle),clearance=path.clearance??1;
    return [path.radius*u*clearance,path.height+path.tilt*u+path.inclination*v,path.depth*v*clearance];
  }

  // The envelope covers each triangle at every allowed yaw and pitch. The probe
  // is treated as a sphere so its wings and antenna clear the model in any attitude.
  function makeOrbits(meshes,faceHeight) {
    const limit=2.2;
    const envelope=new Float32Array(Math.ceil(limit*2/clearanceStep)+1);
    const sin=Math.sin(maxPitch),cos=Math.cos(maxPitch);
    for (const mesh of meshes) {
      const count=mesh.positions.length/3,low=new Float32Array(count),high=new Float32Array(count),extent=new Float32Array(count);
      for(let v=0;v<count;v++){
        const j=v*3,y=mesh.positions[j+1],r=Math.hypot(mesh.positions[j],mesh.positions[j+2]);
        const vertical=Math.abs(y)*(1-cos)+r*sin;
        low[v]=y-vertical;high[v]=y+vertical;extent[v]=r+Math.abs(y)*sin;
      }
      for(let i=0;i<mesh.indices.length;i+=3){
        const a=mesh.indices[i],b=mesh.indices[i+1],c=mesh.indices[i+2];
        const min=Math.min(low[a],low[b],low[c]),max=Math.max(high[a],high[b],high[c]);
        const radius=Math.max(extent[a],extent[b],extent[c]);
        for(let b=Math.max(0,Math.floor((min+limit)/clearanceStep));b<=Math.min(envelope.length-1,Math.floor((max+limit)/clearanceStep));b++){
          envelope[b]=Math.max(envelope[b],radius);
        }
      }
    }
    return orbitPaths.map((settings,i)=>{
      const mesh=probes[i], path={...settings,height:faceHeight ?? settings.height};
      let probeRadius=0;
      for(let j=0;j<mesh.positions.length;j+=3)probeRadius=Math.max(probeRadius,Math.hypot(...mesh.positions.subarray(j,j+3)));
      const margin=probeRadius+.030;
      const samples=480;
      let scale=1;
      for(let j=0;j<samples;j++){
        const [x,y,z]=orbitPoint(path,j*TAU/samples);
        let radius=0;
        for(let b=Math.max(0,Math.floor((y+limit-margin)/clearanceStep));b<=Math.min(envelope.length-1,Math.floor((y+limit+margin)/clearanceStep));b++){
          radius=Math.max(radius,envelope[b]);
        }
        scale=Math.max(scale,(radius+margin)/Math.hypot(x,z));
      }
      path.clearance=scale;
      return {path,track:orbitTrack(path),mesh};
    });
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
      indices:new Uint16Array(indices),gloss:0,skin:0,alpha:.49};
  }

  // Rotation matrix in column-major order, shared by the GPU and CPU renderers.
  function rotation(yaw,pitch,roll=0) {
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch),u=Math.cos(roll),v=Math.sin(roll);
    return [u*c-v*b*s, v*c+u*b*s, -a*s, -v*a,u*a,b, u*s+v*b*c,v*s-u*b*c,a*c];
  }
  const still = rotation(0,0), zero=[0,0,0];
  const orbitPaths=[
    {roll:.62, radius:.77,tilt:.34,inclination:.14,height:.02,depth:1.02,speed:.00032,phase:-.37,color:[151,222,239]},
    {roll:-.66,radius:.82,tilt:-.34,inclination:.13,height:.02,depth:1.08,speed:-.00027,phase:Math.PI+.36,color:[242,160,197]}
  ];
  const probes=[spacecraft(false),spacecraft(true)];
  function poses(model, view) {
    const pose=rotation(view.yaw,view.pitch);
    const objects=model.meshes.map(mesh=>({mesh,rot:pose,at:zero}));
    for(const {path,mesh} of model.orbits){
      const angle=path.phase+view.time*path.speed;
      const bank=path.roll+.23*Math.sin(angle);
      objects.push({mesh,rot:rotation(angle*.81,.18,bank),at:orbitPoint(path,angle)});
    }
    for(const {track} of model.orbits)objects.push({mesh:track,rot:still,at:zero});
    return objects;
  }

  function refineSurface(mesh) {
    const weights=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5]];
    const count=mesh.indices.length/3,vertexCount=count*weights.length;
    const positions=new Float32Array(vertexCount*3),normals=new Float32Array(positions.length);
    const colors=new Uint8Array(positions.length),photoUV=new Uint16Array(positions.length);
    const indices=vertexCount>65535?new Uint32Array(count*12):new Uint16Array(count*12);
    for(let i=0;i<count;i++){
      const source=Array.from(mesh.indices.subarray(i*3,i*3+3),index=>index*3);
      for(const [j,w] of weights.entries()){
        const out=(i*weights.length+j)*3;
        const at=[0,0,0],n=[0,0,0],rgb=[0,0,0],uv=[0,0,0];
        for(let corner=0;corner<3;corner++)for(let axis=0;axis<3;axis++){
          const from=source[corner]+axis;
          at[axis]+=w[corner]*mesh.positions[from];n[axis]+=w[corner]*mesh.normals[from];
          rgb[axis]+=w[corner]*mesh.colors[from];uv[axis]+=w[corner]*mesh.photoUV[from];
        }
        // Project edge midpoints against both endpoint tangent planes.
        // Matching endpoint normals keep the smoothed triangles joined across UV seams.
        const offset=[0,0,0];
        for(let corner=0;corner<3;corner++){
          const k=source[corner];
          let distance=0;
          for(let axis=0;axis<3;axis++)distance+=(at[axis]-mesh.positions[k+axis])*mesh.normals[k+axis];
          for(let axis=0;axis<3;axis++)offset[axis]+=w[corner]*distance*mesh.normals[k+axis];
        }
        positions.set(at.map((v,axis)=>v-.84*offset[axis]),out);
        normals.set(n,out);colors.set(rgb,out);photoUV.set(uv,out);
      }
      indices.set([0,3,5,3,1,4,5,4,2,3,4,5].map(j=>i*weights.length+j),i*12);
    }
    return {...mesh,positions,normals,colors,photoUV,indices,vertexAlpha:null};
  }

  function framing(w,h) {
    const fit=Math.min(h*.665,w*.408);
    return {fit,centerY:Math.min(h*.72,h*.35+fit*.53)};
  }

  const vertexSource = `
    attribute vec3 position, normal, color, photoUV;
    attribute float vertexAlpha;
    uniform mat3 rotation;
    uniform vec3 translate;
    uniform vec3 projection;
    varying vec3 vNormal, vColor, vLocal, vWorld, vPhoto;
    varying float vAlpha;
    void main() {
      vec3 p = rotation*position + translate;
      float eye = 6.2-p.z;
      gl_Position=vec4(p.x*projection.x*6.2,(p.y*projection.y*6.2)+projection.z*eye,-p.z*.2,eye);
      vNormal=rotation*normal; vColor=color; vLocal=position; vWorld=p;vPhoto=photoUV;
      vAlpha=vertexAlpha;
    }`;
  const fragmentSource = `
    precision highp float;
    varying vec3 vNormal, vColor, vLocal, vWorld, vPhoto;
    varying float vAlpha;
    uniform sampler2D portrait;
    uniform float hasPhoto, cutout, textured;
    uniform vec3 fabric;
    uniform float gloss, skin, opacity, eyes, hair, tripoSkin, fineHair, groomed;
    #ifdef SURFACE_MAP
    uniform sampler2D detailMap;
    uniform float hasDetail;
    vec3 surfaceNormal(vec3 fallbackNormal,vec2 slopes) {
      vec3 dx=dFdx(vWorld),dy=dFdy(vWorld);
      vec2 uvX=dFdx(vPhoto.xy),uvY=dFdy(vPhoto.xy);
      float determinant=uvX.x*uvY.y-uvX.y*uvY.x;
      if(abs(determinant)<1.e-9)return fallbackNormal;
      float handedness=sign(determinant);
      vec3 tangent=(dx*uvY.y-dy*uvX.y)*handedness;
      tangent-=fallbackNormal*dot(fallbackNormal,tangent);
      vec3 bitangent=cross(fallbackNormal,tangent)*handedness;
      return normalize(fallbackNormal+slopes.x*normalize(tangent)+slopes.y*normalize(bitangent));
    }
    #endif
    float grain(vec3 p){
      p=fract(p*vec3(.1031,.1030,.0973));
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float skinGrain(vec3 p){
      vec3 cell=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      vec4 a=vec4(grain(cell),grain(cell+vec3(1,0,0)),grain(cell+vec3(0,1,0)),grain(cell+vec3(1,1,0)));
      cell.z+=1.;
      vec4 b=vec4(grain(cell),grain(cell+vec3(1,0,0)),grain(cell+vec3(0,1,0)),grain(cell+vec3(1,1,0)));
      vec4 layer=mix(a,b,f.z);
      return mix(mix(layer.x,layer.y,f.x),mix(layer.z,layer.w,f.x),f.y);
    }
    vec3 uniformFabric(){
      float angle=atan(vLocal.x,abs(vLocal.z)+.018);
      float collar=.486-vPhoto.z;
      float trim=1.-smoothstep(.002,.006,abs(collar-.023));
      float seam=abs(abs(vLocal.x)-(.20-.61*vLocal.y+.025*vLocal.z));
      float seamShadow=1.-smoothstep(.007,.017,seam);
      float stitches=(1.-smoothstep(.0015,.004,abs(seam-.018)))*smoothstep(.30,.72,sin(328.*vLocal.y+10.*angle));
      float front= smoothstep(.05,.20,vLocal.z);
      float zipper=(1.-smoothstep(.009,.014,abs(vLocal.x)))*front*smoothstep(.04,.053,collar);
      float weave=sin(191.*angle+287.*vLocal.y)*sin(212.*angle-269.*vLocal.y);
      vec3 cloth=fabric*(.85+.06*weave+.17*step(-.012,abs(vLocal.x)-(.20-.61*vLocal.y)));
      cloth=mix(cloth,fabric*.69,1.-smoothstep(.016,.043,collar));
      cloth*=1.-.24*seamShadow;
      cloth=mix(cloth,vec3(.24,.33,.36),stitches*.64);
      cloth=mix(cloth,vec3(.63,.48,.29),trim*.77);
      return mix(cloth,vec3(.21,.26,.29)*(1.+.23*step(.22,cos(vLocal.y*328.))),zipper*.75);
    }
    vec3 studioLight(vec3 n,vec3 eye,vec3 direction,vec3 tint,vec3 base,float softness,float shine){
      float diffuse=max(0.,(dot(n,direction)+softness)/(1.+softness));
      vec3 halfVector=normalize(direction+eye);
      float alignment=max(0.,dot(n,halfVector));
      float fresnel=.052+.13*pow(1.-max(0.,dot(n,eye)),4.);
      float specular=pow(alignment,mix(27.,88.,shine))+.18*pow(alignment,13.);
      return tint*(base*diffuse+specular*fresnel*(.50+shine*1.6));
    }
    void main() {
      vec3 n=normalize(vNormal), eye=normalize(vec3(0.,0.,6.2)-vWorld);
      vec3 white=normalize(vec3(-.38,.67,1.1));
      vec3 rose=normalize(vec3(-1.,.04,-.05));
      vec3 teal=normalize(vec3(.78,-.60,-.48));
      vec4 texel=texture2D(portrait,vPhoto.xy);
      if(cutout>.5&&mix(vAlpha,texel.a,hasPhoto)<.42)discard;
      float crop=mix(1.,smoothstep(-.62,-.43,vLocal.y),textured);
      if(crop<.006)discard;
      float weight=smoothstep(.482,.512,vPhoto.z);
      vec3 mapped=mix(texel.rgb,mix(uniformFabric(),texel.rgb,weight),skin);
      vec3 surface=mix(vColor,mapped,hasPhoto*textured*texel.a);
      if(groomed>.5 && vAlpha>.001){
        // Fine fibres follow the swept scalp, including at the rear seam.
        float a=atan(vLocal.x,vLocal.z+.035);
        float flow=180.*a+vLocal.y*75.+5.*sin(4.*a+vLocal.y*6.)+2.*sin(10.*a-vLocal.y*11.);
        float fibre=sin(flow)+.44*sin(2.*flow+vLocal.y*22.);
        surface*=1.+vAlpha*.11*fibre;
        n=normalize(n+vAlpha*.045*fibre*vec3(cos(a),.22,-sin(a)));
      }
      if(tripoSkin>.5){
        // Front-view landmarks on the Tripo mesh. Preserve the waterline and
        // correct the broad, dark band baked into the skin below each eye.
        vec2 face=vec2(320.,496.134)+vec2(vLocal.x,-vLocal.y)*478.21;
        bool right=face.x>320.;
        float u=(face.x-(right?417.:234.))/(right?49.:47.);
        float bottom=(right?363.:360.)-5.*u*u+(right?-1.:2.)*u;
        float below=face.y-bottom;
        float lid=(1.-smoothstep(.76,1.04,abs(u)))*smoothstep(1.,5.,below)
                 *(1.-smoothstep(15.,26.,below))*smoothstep(.1,.22,vLocal.z);
        vec3 cheek=vec3(.635,.414,.298);
        float pigment=dot(surface,vec3(.30,.59,.11));
        surface=mix(surface,cheek*(.88+.34*pigment),.72*lid);
      }
      float bare=skin*weight;
      float amber=smoothstep(.08,.27,surface.r-surface.b);
      surface*=1.-eyes*(.14+amber*.58);
      surface*=1.-hair*(.07+.15*smoothstep(.14,.41,dot(surface,vec3(.21,.72,.07))));
      float pores=grain(floor(vLocal*460.));
      float variation=grain(floor(vLocal*96.));
      vec3 base=pow(surface,vec3(2.2))*(1.+bare*(pores-.5)*.045);
      float shine=mix(gloss,.50+variation*.08,bare);
      #ifdef SURFACE_MAP
      vec3 detail=texture2D(detailMap,vPhoto.xy).rgb;
      float detailed=hasDetail*textured*mix(1.-eyes,weight,skin);
      vec2 normalXY=detail.rg*2.-1.;
      float normalZ=sqrt(max(.12,1.-dot(normalXY,normalXY)));
      n=surfaceNormal(n,normalXY/normalZ*detailed*mix(.65,.48,bare));
      shine=mix(shine,mix(.77,.15,detail.b),detailed);
      if(groomed>.5){
        float exposed=(1.-vAlpha)*smoothstep(.025,.11,surface.r-surface.b);
        vec3 sampleAt=vLocal*178.;
        float resolved=1.-smoothstep(.45,1.3,max(length(dFdx(sampleAt)),length(dFdy(sampleAt))));
        float grainValue=(skinGrain(sampleAt)-.5)*resolved*exposed;
        base*=1.+grainValue*vec3(.09,.075,.06);
        shine=clamp(shine+.09*grainValue,0.,1.);
      }
      if(tripoSkin>.5){
        float exposed=smoothstep(.055,.20,surface.r-surface.b)*smoothstep(.15,.32,surface.r);
        vec3 p=vLocal*235.;
        float resolved=1.-smoothstep(.50,1.55,max(length(dFdx(p)),length(dFdy(p))));
        float micro=skinGrain(p)-.5;
        base*=1.+micro*.095*exposed*resolved;
        vec3 dx=dFdx(vWorld),dy=dFdy(vWorld);
        vec3 a=cross(dy,n),b=cross(n,dx);
        float area=dot(dx,a);
        vec3 slope=(dFdx(micro)*a+dFdy(micro)*b)*sign(area)/max(abs(area),.0000001);
        n=normalize(n-.00030*slope*exposed*resolved);
        shine=clamp(shine+exposed*(micro*.12-.04)*resolved,0.,1.);
      }
      #endif
      shine*=1.-hair*.34;
      vec3 light=base*vec3(.22,.24,.31);
      light+=studioLight(n,eye,white,vec3(.95,.97,.99),base,.34,shine);
      light+=studioLight(n,eye,rose,vec3(.52,.14,.29),base,.09,shine);
      light+=studioLight(n,eye,teal,vec3(.08,.47,.47),base,.04,shine);
      float contour=pow(1.-clamp(dot(n,eye),0.,1.),2.3);
      light+=contour*(pow(max(dot(n,teal),0.),1.8)*vec3(.026,.23,.22)+pow(max(dot(n,rose),0.),3.)*vec3(.10,.019,.054))*(1.-cutout*.72);
      light+=base*bare*vec3(.10,.024,.015)*pow(max(0.,dot(n,-white)),1.6);
      if(opacity<.9)light+=base*.64;
      if(fineHair>.5)light=base*(.74+.27*max(0.,dot(n,white))+.08*max(0.,dot(n,rose)));
      vec3 display=light/(1.+.26*light);
      gl_FragColor=vec4(pow(clamp(display,0.,1.),vec3(1./2.2)),opacity*crop);
    }`;

  function gpu(canvas,fabric) {
    const gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:"low-power"});
    if(!gl) return null;
    const wide=gl.getExtension("OES_element_index_uint");
    const surfaceMaps=gl.getExtension("OES_standard_derivatives");
    const fragment=surfaceMaps?"#extension GL_OES_standard_derivatives : enable\n#define SURFACE_MAP\n"+fragmentSource:fragmentSource;
    const program=gl.createProgram();
    for(const [kind,text] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(kind);gl.shaderSource(shader,text);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniforms={},attrib={};
    for(const k of ["rotation","translate","projection","gloss","skin","opacity","hasPhoto","cutout","textured","eyes","hair","hasDetail","tripoSkin","fineHair","groomed"])uniforms[k]=gl.getUniformLocation(program,k);
    gl.uniform3fv(gl.getUniformLocation(program,"fabric"),fabric.map(c=>c/255));
    for(const k of ["position","normal","color","photoUV","vertexAlpha"]) {
      attrib[k]=gl.getAttribLocation(program,k);gl.enableVertexAttribArray(attrib[k]);
    }
    const buffers=new Map();
    function upload(original){
      const mesh=original.skin&&original.photoUV?refineSurface(original):original;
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
      const packet={buffers:result,count:mesh.indices.length,wideIndex:mesh.indices instanceof Uint32Array};
      buffers.set(original,packet);return packet;
    }
    const anisotropy=gl.getExtension("EXT_texture_filter_anisotropic");
    function textureSlot(unit,sampler,pixel){
      const texture=gl.createTexture();
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.uniform1i(gl.getUniformLocation(program,sampler),unit);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(pixel));
      for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);
      for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.LINEAR);
      return {texture,unit};
    }
    const portrait=textureSlot(0,"portrait",[0,0,0,0]);
    const detail=surfaceMaps?textureSlot(1,"detailMap",[128,128,128,255]):null;
    function uploadTexture(image,slot,flag){
      gl.activeTexture(gl.TEXTURE0+slot.unit);gl.bindTexture(gl.TEXTURE_2D,slot.texture);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      const powerOfTwo=size=>(size&(size-1))===0;
      if(powerOfTwo(image.width)&&powerOfTwo(image.height)){
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      }
      if(anisotropy)gl.texParameterf(gl.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.uniform1f(uniforms[flag],1);
    }
    gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    return {
      mode:"webgl",
      setPhoto:image=>uploadTexture(image,portrait,"hasPhoto"),
      setDetail:detail?image=>uploadTexture(image,detail,"hasDetail"):null,
      draw(objects,w,h) {
        gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        const {fit,centerY}=framing(w,h);
        gl.uniform3f(uniforms.projection,2*fit/w,2*fit/h,1-2*centerY/h);
        for(const {mesh,rot,at} of objects) {
          const packet=buffers.get(mesh)||upload(mesh),data=packet.buffers;
          for(const name of ["position","normal","color","photoUV","vertexAlpha"]) {
            gl.bindBuffer(gl.ARRAY_BUFFER,data[name]);
            const type=name==="color"||name==="vertexAlpha"?gl.UNSIGNED_BYTE:name==="photoUV"?gl.UNSIGNED_SHORT:gl.FLOAT;
            gl.vertexAttribPointer(attrib[name],name==="vertexAlpha"?1:3,type,type!==gl.FLOAT,0,0);
          }
          gl.uniformMatrix3fv(uniforms.rotation,false,rot);gl.uniform3fv(uniforms.translate,at);
          gl.uniform1f(uniforms.gloss,mesh.gloss);gl.uniform1f(uniforms.skin,mesh.skin);gl.uniform1f(uniforms.opacity,mesh.alpha??1);
          gl.uniform1f(uniforms.cutout,mesh.cutout?1:0);
          gl.uniform1f(uniforms.textured,mesh.photoUV?1:0);
          gl.uniform1f(uniforms.eyes,mesh.eyes?1:0);
          gl.uniform1f(uniforms.groomed,mesh.groomed?1:0);
          gl.uniform1f(uniforms.tripoSkin,mesh.tripoSkin?1:0);
          gl.uniform1f(uniforms.fineHair,mesh.fineHair?1:0);
          gl.uniform1f(uniforms.hair,mesh.hair?1:0);
          gl.depthMask(mesh.alpha==null);
          if(data.indices){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,data.indices);gl.drawElements(gl.TRIANGLES,packet.count,packet.wideIndex?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,0);}
          else gl.drawArrays(gl.TRIANGLES,0,packet.count);
        }
        gl.depthMask(true);
      },
      dispose() {
        for(const packet of buffers.values())for(const buffer of Object.values(packet.buffers))gl.deleteBuffer(buffer);
        gl.deleteTexture(portrait.texture);
        if(detail)gl.deleteTexture(detail.texture);
        gl.deleteProgram(program);gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    };
  }
  // Cluster dense surfaces only for the software rasterizer. Preserve the GPU mesh.
  function softwareMesh(mesh){
    if(mesh.indices.length<45000)return mesh;
    const representatives=new Map(),vertices=[],remap=new Uint32Array(mesh.positions.length/3);
    for(let i=0;i<remap.length;i++){
      const p=i*3, cell=[0,1,2].map(j=>Math.round(mesh.positions[p+j]*42)+128);
      const key=cell[0]*65536+cell[1]*256+cell[2];
      if(!representatives.has(key)){representatives.set(key,vertices.length);vertices.push(i)}
      remap[i]=representatives.get(key);
    }
    const indices=[];
    for(let i=0;i<mesh.indices.length;i+=3){
      const a=remap[mesh.indices[i]],b=remap[mesh.indices[i+1]],c=remap[mesh.indices[i+2]];
      if(a!==b&&b!==c&&a!==c)indices.push(a,b,c);
    }
    const compact={...mesh,indices:new Uint32Array(indices)};
    for(const field of ["positions","normals","colors"]){
      const data=mesh[field],out=new data.constructor(vertices.length*3);
      vertices.forEach((v,i)=>out.set(data.subarray(v*3,v*3+3),i*3));
      compact[field]=out;
    }
    return compact;
  }
  function software(canvas) {
    const ctx=canvas.getContext('2d');
    return { mode:'canvas', draw(objects,w,h){
      ctx.clearRect(0,0,w,h);const {fit,centerY}=framing(w,h),tris=[];
      for(const {mesh,rot,at} of objects){
        const pos=mesh.positions,n=mesh.normals,col=mesh.colors,indices=mesh.indices,verts=new Float32Array(pos.length),brightness=new Float32Array(pos.length/3);
        for(let i=0;i<pos.length;i+=3){
          const x=pos[i],y=pos[i+1],z=pos[i+2];const rx=rot[0]*x+rot[3]*y+rot[6]*z+at[0],ry=rot[1]*x+rot[4]*y+rot[7]*z+at[1],rz=rot[2]*x+rot[5]*y+rot[8]*z+at[2];
          const p=6.2/(6.2-rz);verts[i]=w/2+rx*p*fit;verts[i+1]=centerY-ry*p*fit;verts[i+2]=rz;
          const nx=rot[0]*n[i]+rot[3]*n[i+1]+rot[6]*n[i+2],ny=rot[1]*n[i]+rot[4]*n[i+1]+rot[7]*n[i+2],nz=rot[2]*n[i]+rot[5]*n[i+1]+rot[8]*n[i+2];
          brightness[i/3]=.68+.46*Math.max(0,-nx*.46+ny*.49+nz*.74);
        }
        for(let i=0;i<indices.length;i+=3){const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
          if(mesh.vertexAlpha&&mesh.cutout&&(mesh.vertexAlpha[a/3]+mesh.vertexAlpha[b/3]+mesh.vertexAlpha[c/3])/3<107)continue;
          if(!mesh.cutout&&(verts[b]-verts[a])*(verts[c+1]-verts[a+1])-(verts[b+1]-verts[a+1])*(verts[c]-verts[a])>0)continue;
          const light=(brightness[a/3]+brightness[b/3]+brightness[c/3])/9;
          const color=[0,1,2].map(k=>Math.min(255,Math.round((col[a+k]+col[b+k]+col[c+k])*light)));
          const lowEdge=mesh.photoUV?clamp(((pos[a+1]+pos[b+1]+pos[c+1])/3+.62)/.19,0,1):1;
          if(lowEdge===0)continue;
          tris.push({z:verts[a+2]+verts[b+2]+verts[c+2],verts,a,b,c,fill:'rgba('+color.join(',')+','+(mesh.alpha??1)*lowEdge+')'});
        }
      }
      tris.sort((a,b)=>a.z-b.z);for(const t of tris){const v=t.verts;ctx.fillStyle=t.fill;ctx.beginPath();ctx.moveTo(v[t.a],v[t.a+1]);ctx.lineTo(v[t.b],v[t.b+1]);ctx.lineTo(v[t.c],v[t.c+1]);ctx.closePath();ctx.fill()}
    },dispose(){}};
  }
  if(typeof document==="undefined"){
    self.onmessage=async({data:id})=>{
      try{
        const model=await loadSculpt(id),buffers=new Set();
        for(const mesh of [...model.meshes,...model.orbits.flatMap(o=>[o.track,o.mesh])]){
          for(const value of Object.values(mesh))if(ArrayBuffer.isView(value))buffers.add(value.buffer);
        }
        // Probe meshes are shared constants and must survive later requests.
        for(const probe of probes)for(const value of Object.values(probe))if(ArrayBuffer.isView(value))buffers.delete(value.buffer);
        self.postMessage({id,model},Array.from(buffers));
      }catch(error){self.postMessage({id,error:error.message})}
    };
    return;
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
    const render=t=>{frame=0;if(dead||!mesh)return;
      if(!reduced.matches && !drag && previous && t-previous<(renderer.mode==="webgl"?30:75)){queue();return}
      const dt=Math.min(100,t-(previous||t));previous=t;
      const ratio=Math.min(devicePixelRatio||1,renderer.mode==='webgl'?2:1),w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      const smoothing=reduced.matches?1:1-Math.exp(-Math.max(dt,16)/48);
      view.yaw+=(target.yaw-view.yaw)*smoothing;view.pitch+=(target.pitch-view.pitch)*smoothing;
      if(!reduced.matches)view.time+=dt;
      renderer.draw(poses(mesh,view),w,h);
      if(!reduced.matches&&!document.hidden)queue();
    };
    const queue=()=>{if(!dead&&!frame)frame=requestAnimationFrame(render)};
    function loadTexture(suffix,apply,status){
      if(!apply||location.protocol==="file:")return;
      const image=new Image();
      image.onload=()=>{if(!dead){apply(image);canvas.dataset[status]="ready";queue()}};
      image.src=modelAsset(id+suffix);
    }
    if(!cuts[id])loadTexture(".webp",renderer.setPhoto,"texture");
    const shift=(x,y)=>{target.yaw+=x;target.pitch=clamp(target.pitch+y,.065,maxPitch);queue()};
    for(const [label,symbol,action] of [['Повернуть влево','‹',()=>shift(-Math.PI/8,0)],['Исходный ракурс','◎',()=>{target.yaw=home.yaw+Math.round((target.yaw-home.yaw)/TAU)*TAU;target.pitch=home.pitch;queue()}],['Повернуть вправо','›',()=>shift(Math.PI/8,0)]]){const b=document.createElement('button');b.type='button';b.textContent=symbol;b.title=label;b.setAttribute('aria-label',label);b.onclick=action;bar.append(b)}
    canvas.onpointerdown=e=>{if(e.button!==0)return;drag=[e.pointerId,e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};
    canvas.onpointermove=e=>{if(drag?.[0]!==e.pointerId)return;shift((e.clientX-drag[1])*.012,(e.clientY-drag[2])*.007);drag=[e.pointerId,e.clientX,e.clientY]};
    canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=()=>{drag=null};
    canvas.onkeydown=e=>{const deltas={ArrowLeft:[-.16,0],ArrowRight:[.16,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]};if(deltas[e.key]){e.preventDefault();shift(...deltas[e.key])}};
    const ro=new ResizeObserver(queue);ro.observe(element);reduced.addEventListener('change',queue);document.addEventListener('visibilitychange',queue);
    loadModel(id).then(model=>{
      if(dead)return;
      mesh=renderer.mode==="canvas"&&cuts[id]?{...model,meshes:model.meshes.map(softwareMesh)}:model;
      if(model.surfaceMap)loadTexture("-detail.webp",renderer.setDetail,"surface");
      status.hidden=true;canvas.dataset.ready="true";queue();
    }).catch(()=>{if(!dead)status.textContent='Не удалось открыть модель. Обновите страницу.'});
    return ()=>{dead=true;cancelAnimationFrame(frame);ro.disconnect();reduced.removeEventListener('change',queue);document.removeEventListener('visibilitychange',queue);renderer.dispose()};
  };
})();
