"use strict";
class SkyMap {
  constructor(field, onTeam, onPerson) {
    this.field=field; this.canvas=field.querySelector("canvas"); this.ctx=this.canvas.getContext("2d");
    this.labels=field.querySelector("#targets"); this.onTeam=onTeam; this.onPerson=onPerson;
    this.yaw=0; this.pitch=0; this.zoom=1; this.target=[0,0,1]; this.saved=[0,0,1];
    this.pointer=[0,0]; this.spots=[]; this.astro=[]; this.hot=null; this.reduce=matchMedia("(prefers-reduced-motion: reduce)");
    let seed=41428;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    this.stars=Array.from({length:1900},()=>({lon:rand()*Math.PI*2,lat:Math.asin(rand()*2-1),size:.28+rand()**3*1.45,a:.2+rand()*.65}));
    this.distant=Array.from({length:190},()=>[rand(),rand(),rand()]);
    this.landmarks=[["Денеб",310.358,45.28],["Садр",305.557,40.26],["Альбирео",292.680,27.96],["Альджанах",311.553,33.97],["Фаварис",296.244,45.13]].map(([name,ra,dec])=>({name,lon:(305-ra)*.037,lat:(dec-38)*.038}));
    this.texture=new Image(); this.texture.onload=()=>this.redraw(); this.texture.src="assets/sky/cygnus-rift.jpg";
    this.active=true; this.bind(); this.setLabels(); new ResizeObserver(()=>this.resize()).observe(field);
    this.resize();
  }
  resize() {
    const {width:w,height:h}=this.field.getBoundingClientRect(); if(!w||!h)return;
    this.w=w; this.h=h; const ratio=Math.min(devicePixelRatio||1,2);
    this.canvas.width=Math.round(w*ratio); this.canvas.height=Math.round(h*ratio); this.ctx.setTransform(ratio,0,0,ratio,0,0);
    this.r=Math.min(w*.443,h*.433); this.cx=w*.51; this.cy=h*.485; this.redraw();
  }
  project(lon,lat,r=this.r*this.zoom) {
    const d=lon-this.yaw, cl=Math.cos(lat), sl=Math.sin(lat), z=cl*Math.cos(d), cp=this.cp, sp=this.sp;
    return {x:this.cx+r*cl*Math.sin(d),y:this.cy-r*(sl*cp-z*sp),z:z*cp+sl*sp};
  }
  bind() {
    const f=this.field;
    f.addEventListener("pointerdown",e=>{
      if(e.button!==0||e.target.closest("button"))return;
      this.drag={x:e.clientX,y:e.clientY,id:e.pointerId, yaw:this.yaw,pitch:this.pitch};
      f.setPointerCapture(e.pointerId); f.classList.add("dragging");
    });
    f.addEventListener("pointermove",e=>{
      const b=f.getBoundingClientRect(); this.pointer=[(e.clientX-b.left)/b.width-.5,(e.clientY-b.top)/b.height-.5];
      if(this.drag && e.pointerId===this.drag.id){
        const k=1/(this.r*this.zoom);
        this.yaw=this.drag.yaw-(e.clientX-this.drag.x)*k;
        this.pitch=Math.max(-1.35,Math.min(1.35,this.drag.pitch+(e.clientY-this.drag.y)*k));
        this.target=[this.yaw,this.pitch,this.zoom];
      }
      this.redraw();
      if(!this.drag&&!e.target.closest("button")){
        const hit=this.pick(e.clientX-b.left,e.clientY-b.top);this.hot=hit||null;
        f.style.cursor=hit?"pointer":"";
        f.title=hit?(this.team?hit.name+" — "+hit.job:hit.name):"";
      }
    });
    f.addEventListener("pointerup",e=>{
      if(!this.drag||Math.hypot(e.clientX-this.drag.x,e.clientY-this.drag.y)>5)return;
      const b=f.getBoundingClientRect(),hit=this.pick(e.clientX-b.left,e.clientY-b.top);
      if(hit){if(this.team)this.onPerson(hit);else this.onTeam(hit)}
    });
    for(const ev of ["pointerup","pointercancel","lostpointercapture"]) f.addEventListener(ev,()=>{this.drag=null;f.classList.remove("dragging")});
    f.addEventListener("pointerleave",()=>{if(!this.drag){this.pointer=[0,0];this.redraw()}});
    f.addEventListener("wheel",e=>{if(e.ctrlKey||Math.abs(e.deltaY)<1)return; e.preventDefault();this.scale(e.deltaY<0?1.12:1/1.12)}, {passive:false});
  }
  pick(x,y){
    for(const team of this.team?[this.team]:teams){
      for(const [i,[dl,db]] of team.shape.entries()){
        const p=this.project(team.position[0]+dl,team.position[1]+db);
        if(p.z>.07&&Math.hypot(x-p.x,y-p.y)<15)return this.team?members(team)[i]:team;
      }
    }
    return null;
  }
  scale(k){this.target[2]=Math.max(.7,Math.min(4.5,this.target[2]*k));this.redraw()}
  teamZoom(){return this.w<510?3.8:3}
  reset(){this.target=this.team?[...this.team.position,this.teamZoom()]:[0,0,1]; this.redraw()}
  select(team) {
    if(team&&!this.team)this.saved=[this.yaw,this.pitch,this.zoom];
    this.team=team;this.hot=null;
    this.target=team?[...team.position,this.teamZoom()]:this.saved.slice(); this.setLabels(); this.redraw();
  }
  setLabels() {
    this.labels.replaceChildren();
    this.spots=(this.team?members(this.team):teams).map((obj,i)=>{
      const btn=document.createElement("button"), person=!!this.team;
      btn.className="sky-label"+(person?" person-label":"");btn.style.setProperty("--accent",person?roles[obj.role].color:obj.color);
      btn.innerHTML=person?'<i></i><b>'+obj.name+'</b>':'<i></i><b>'+obj.name+'</b><span>›</span>';
      btn.title=person?obj.job:"Открыть команду "+obj.name;
      btn.setAttribute("aria-label",person?obj.name+", "+obj.job:"Созвездие "+obj.name);
      btn.onclick=()=>person?this.onPerson(obj):this.onTeam(obj);
      const hover=val=>{this.hot=val?obj:null;this.redraw()};
      btn.onmouseenter=btn.onfocus=()=>hover(true);btn.onmouseleave=btn.onblur=()=>hover(false);
      this.labels.append(btn);return {btn,obj,i};
    });
  }
  redraw(){
    if(!this.frame&&this.active)this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw()});
  }
  path(points,stroke,width=1) {
    const c=this.ctx;c.beginPath();let pen=false;
    for(const p of points){if(p.z<.012){pen=false;continue} if(pen)c.lineTo(p.x,p.y);else c.moveTo(p.x,p.y);pen=true}
    c.strokeStyle=stroke;c.lineWidth=width;c.stroke();
  }
  dot(p,size,color){const c=this.ctx;c.beginPath();c.arc(p.x,p.y,size,0,Math.PI*2);c.fillStyle=color;c.fill()}
  ring(x,y,r,color){const c=this.ctx;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=1;c.stroke()}
  gleam(p,size,color,leader=false){
    if(p.z<=0)return;const c=this.ctx;
    const glow=c.createRadialGradient(p.x,p.y,0,p.x,p.y,size*5);glow.addColorStop(0,color+"94");glow.addColorStop(.32,color+"39");glow.addColorStop(1,color+"00");
    this.dot(p,size*5,glow);this.dot(p,size,color);this.dot(p,size*.42,"#fcfdff");
    if(leader){this.ring(p.x,p.y,size+3,color+"a6");this.ring(p.x,p.y,size+6,color+"64")}
  }
  draw() {
    if(!this.w||!this.active)return;
    let moving=false;
    ["yaw","pitch","zoom"].forEach((key,i)=>{const d=this.target[i]-this[key];if(Math.abs(d)>.0005&&!this.reduce.matches){this[key]+=d*.13;moving=true}else this[key]=this.target[i]});
    this.cp=Math.cos(this.pitch);this.sp=Math.sin(this.pitch);
    const c=this.ctx,R=this.r*this.zoom,X=this.cx,Y=this.cy,w=this.w,h=this.h,pi=Math.PI;
    c.clearRect(0,0,w,h);
    for(const [x,y,a] of this.distant){this.dot({x:x*w+this.pointer[0]*5*a,y:y*h+this.pointer[1]*5*a},.35+a*.65,"rgba(154,177,190,"+(.13+a*.27)+")")}
    c.save();c.beginPath();c.arc(X,Y,R,0,2*pi);c.clip();c.fillStyle="#101b25";c.fillRect(0,0,w,h);
    if(this.texture.naturalWidth){
      // Longitude strips curve toward the limb. Repeat the panorama across its seamless meridian.
      const im=this.texture, slices=132,step=2*R/slices;
      for(let i=0;i<slices;i++){
        const a=i*2/slices-1,b=(i+1)*2/slices-1;
        const u=(Math.asin(a)+this.yaw)/(2*pi)+.50, du=(Math.asin(b)-Math.asin(a))/(2*pi);
        const sx=((u%1+1)%1)*im.width,sw=du*im.width;
        const dh=2.3*R*(.65+.35*Math.sqrt(1-a*a)),dy=Y-dh/2+this.pitch*R*.5;
        const wrap=Math.min(sw,im.width-sx),dw=(step+1)*wrap/sw;
        c.drawImage(im,sx,0,wrap,im.height,X+a*R,dy,dw,dh);
        if(wrap<sw)c.drawImage(im,0,0,sw-wrap,im.height,X+a*R+dw,dy,step+1-dw,dh);
      }
    }
    const rim=c.createRadialGradient(X-R*.24,Y-R*.22,R*.18,X,Y,R);
    rim.addColorStop(0,"#2944550b");rim.addColorStop(.84,"#243e5210");rim.addColorStop(.98,"#86b4c423");rim.addColorStop(1,"#a3c6d547");
    c.fillStyle=rim;c.fillRect(0,0,w,h);
    const grid="rgba(150,185,196,.12)";
    for(let i=0;i<16;i++){const pts=[];for(let j=0;j<=60;j++)pts.push(this.project(i*pi/8,-pi/2+j*pi/60));this.path(pts,grid,.7)}
    for(let i=-3;i<=3;i++){const pts=[];for(let j=0;j<=120;j++)pts.push(this.project(j*pi/60,i*pi/8));this.path(pts,grid,.7)}
    const dx=this.reduce.matches?0:this.pointer[0]*3,dy=this.reduce.matches?0:this.pointer[1]*3;
    for(const star of this.stars){const p=this.project(star.lon,star.lat);if(p.z<0)continue;p.x+=dx*p.z;p.y+=dy*p.z;
      this.dot(p,star.size*(.6+.4*p.z),"rgba(207,222,230,"+star.a*(.46+.54*p.z)+")")}
    const anchors=this.landmarks.map(s=>this.project(s.lon,s.lat));
    c.setLineDash([2,5]);for(const i of [0,2,3,4])this.path([anchors[1],anchors[i]],"#aec6ce55");c.setLineDash([]);
    anchors.forEach((p,i)=>{if(p.z<=0)return;this.gleam(p,i===0?2.45:1.55,"#e8e1c7");
      if(!this.team&&(i===0||i===2)){c.font="12px Consolas, monospace";c.fillStyle="#d6d3c4";c.fillText(this.landmarks[i].name,p.x+8,p.y-7)}});
    for(const team of teams){
      const group=members(team),selected=team===this.team,muted=this.team&&!selected;
      const pts=team.shape.map(([x,y])=>this.project(team.position[0]+x,team.position[1]+y));
      const stroke=team.color+(muted?"20":this.hot===team?"ff":"ae");
      if(selected){
        group.forEach((person,i)=>{const mi=group.findIndex(m=>m.id===person.manager);
          if(mi>=0)this.path([pts[mi],pts[i]],this.hot===person?"#fff0cc":stroke,this.hot===person?2:1.2)});
      }else for(const [a,b] of team.edges)this.path([pts[a],pts[b]],stroke,1.3);
      pts.forEach((p,i)=>{if(!muted)this.gleam(p,selected?4:2.9,roles[group[i].role].color,group[i].role==="lead");else if(p.z>0)this.dot(p,2,stroke)});
      if(!this.team){const anchor=this.project(team.position[0],team.position[1]-.16);this.place(this.spots.find(s=>s.obj===team).btn,anchor)}
      if(selected)pts.forEach((p,i)=>this.place(this.spots[i].btn,p,i%2===0?18:-22));
      if(selected&&this.hot&&this.hot.manager!=null){
        const k=group.indexOf(this.hot), manager=people[this.hot.manager];
        if(k>=0&&pts[k].z>0){
          const p=pts[k], end={x:Math.min(w-80,Math.max(80,p.x)),y:Math.min(h-40,Math.max(35,p.y+(k%2===0?-47:47))),z:1};
          c.setLineDash([2,4]);this.path([p,end],"#dec19890");c.setLineDash([]);
          c.font="13px Segoe UI, sans-serif";c.textAlign="center";const msg="Руководитель · "+manager.name;
          const width=c.measureText(msg).width+14;end.x=Math.max(width/2+2,Math.min(w-width/2-2,end.x));
          c.fillStyle="#0a1017ef";c.fillRect(end.x-width/2,end.y-13,width,20);c.fillStyle="#f1d7b4";c.fillText(msg,end.x,end.y+1);c.textAlign="start";
        }
      }
    }
    c.restore();this.ring(X,Y,R,"#a0bbc366");
    if(!this.team){
      this.ring(X,Y,R+7,"#53646e55");
      for(let i=0;i<180;i++){const a=i*pi/90,l=i%15===0?8:i%5===0?5:2;
        const cs=Math.cos(a),sn=Math.sin(a);this.path([{x:X+(R+9)*cs,y:Y+(R+9)*sn,z:1},{x:X+(R+9+l)*cs,y:Y+(R+9+l)*sn,z:1}],i%15?"#8b9fa24f":"#d9b786aa",.8)}
    }
    if(moving)this.redraw();
  }
  place(btn,p,offset=0){
    const outside=p.z<.075||p.x<12||p.x>this.w-12||p.y+offset<12||p.y+offset>this.h-12;
    btn.hidden=outside;if(outside)return;
    btn.style.left=p.x+"px";btn.style.top=(p.y+offset)+"px";
  }
}
