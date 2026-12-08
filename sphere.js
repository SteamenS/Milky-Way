"use strict";
const TAU=Math.PI*2;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const mix=(a,b,t)=>a+(b-a)*t;
const curve=t=>t*t*t*(t*(t*6-15)+10);
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const celestial=(lon,lat,r=1)=>[r*Math.sin(lon)*Math.cos(lat),r*Math.sin(lat),r*Math.cos(lon)*Math.cos(lat)];

class SkyMap {
  constructor(field,onTeam,onPerson){
    this.field=field;this.onTeam=onTeam;this.onPerson=onPerson;
    this.canvas=field.querySelector("canvas");this.c=this.canvas.getContext("2d",{alpha:false});
    this.labels=field.querySelector("#targets");this.area=document.getElementById("map-window");
    this.reduce=matchMedia("(prefers-reduced-motion: reduce)");
    this.yaw=0;this.pitch=0;this.targetYaw=0;this.targetPitch=0;this.zoom=1;this.desiredZoom=1;
    this.focus=teams.map(()=>0);
    this.active=true;this.entrance=1;this.hot=null;this.hitPoints=[];
    let seed=41428;
    const sample=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    this.stars=Array.from({length:2950},()=>{
      const position=celestial(sample()*TAU,Math.asin(2*sample()-1),16+10*sample());
      const brightness=sample();
      return {position,brightness,size:.23+brightness**5*.86,tint:sample(),glow:sample()>.982};
    });
    this.anchors=[["Денеб",310.358,45.28],["Садр",305.557,40.26],["Альбирео",292.680,27.96],["Альджанах",311.553,33.97],["Фаварис",296.244,45.13]];
    this.groups=teams.map((team,i)=>{
      const crew=members(team);
      const center=[team.position[0]*1.67,team.position[1]*.69];
      const points=team.shape.map(([x,y],j)=>celestial(center[0]+x*1.65,center[1]+y*1.3,[1.15,.84,1.22,.91,1.32][(i+j)%5]));
      const teamLabel=this.label(team,false,i);
      const names=crew.map(person=>this.label(person,true,i));
      return {team,i,crew,center,points,teamLabel,names};
    });
    this.bind();const observer=new ResizeObserver(()=>this.resize());observer.observe(field);observer.observe(this.area);
    this.resize();
  }
  label(obj,person,i){
    const b=document.createElement("button");b.className=person?"sky-label person-label":"sky-label";
    b.style.setProperty("--accent",person?roles[obj.role].color:obj.color);
    const title=document.createElement("b");title.textContent=obj.name;b.append(title);
    b.setAttribute("aria-label",person?obj.name+", "+obj.job:"Созвездие "+obj.name);
    b.onclick=()=>person?this.onPerson(obj):this.onTeam(obj);
    const highlight=enabled=>{this.hot=enabled?obj:null;this.redraw()};
    b.onmouseenter=b.onfocus=()=>highlight(true);b.onmouseleave=b.onblur=()=>highlight(false);
    this.labels.append(b);return b;
  }
  resize(){
    const f=this.field.getBoundingClientRect(),a=this.area.getBoundingClientRect();
    if(!f.width||!a.width)return;
    this.w=f.width;this.h=f.height;this.zone={x:a.left-f.left,y:a.top-f.top,w:a.width,h:a.height};
    const d=Math.min(devicePixelRatio||1,1.7);
    if(this.canvas.width!==Math.round(f.width*d)||this.canvas.height!==Math.round(f.height*d)){
      this.canvas.width=Math.round(f.width*d);this.canvas.height=Math.round(f.height*d);this.c.setTransform(d,0,0,d,0,0);
    }
    this.redraw();
  }
  bind(){
    const f=this.field;
    const pointer=e=>{const b=f.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
    f.addEventListener("pointerdown",e=>{
      if(e.button!==0||e.target.closest("button"))return;
      if(this.drag||this.entrance<.98)return;
      this.pose=null;
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:this.yaw,pitch:this.pitch,moved:false};
      f.setPointerCapture(e.pointerId);f.classList.add("dragging");
    });
    document.addEventListener("pointermove",e=>{
      if(!this.active)return;
      const [x,y]=pointer(e);
      if(this.drag?.id===e.pointerId){
        const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;
        if(!this.drag.moved&&Math.hypot(dx,dy)<5)return;
        this.drag.moved=true;
        this.targetYaw=this.drag.yaw-dx*TAU/(Math.max(300,this.zone.w)*this.zoom);
        this.targetPitch=clamp(this.drag.pitch+dy/(this.zone.h*this.zoom)*1.3,-.67,.67);
      }else if(e.target===this.canvas||e.target===f){
        const hit=this.pick(x,y);this.hot=hit?.obj||null;f.style.cursor=hit?"pointer":"";
      }
      this.redraw();
    });
    f.addEventListener("pointerup",e=>{
      if(this.drag?.id!==e.pointerId)return;
      if(!this.drag.moved){
        const p=this.pick(...pointer(e));if(p)p.person?this.onPerson(p.obj):this.onTeam(p.obj);
      }
      this.endDrag();
    });
    for(const ev of ["pointercancel","lostpointercapture"])f.addEventListener(ev,()=>this.endDrag());
    f.addEventListener("pointerleave",()=>{if(!this.drag){this.hot=null;this.redraw()}});
    f.addEventListener("wheel",e=>{if(e.ctrlKey||innerWidth<=730)return;e.preventDefault();this.scale(e.deltaY<0?1.1:1/1.1)},{passive:false});
    this.reduce.addEventListener("change",()=>this.redraw());
  }
  endDrag(){this.drag=null;this.field.classList.remove("dragging")}
  pick(x,y){
    let best=null,dist=Infinity;
    for(const p of this.hitPoints){const d=Math.hypot(x-p.x,y-p.y);if(d<p.radius&&d<dist){best=p;dist=d}}
    return best;
  }
  scale(k){this.pose=null;this.desiredZoom=clamp(this.desiredZoom*k,.75,4.1);this.redraw()}
  fly(lon,lat,zoom){
    this.pose={from:[this.yaw,this.pitch,this.zoom],to:[this.yaw+wrap(lon-this.yaw),lat,zoom],start:performance.now()};
    this.redraw();
  }
  reset(){const g=this.groups.find(g=>g.team===this.team);this.fly(...(g?.center||[0,0]),g?2.45:1)}
  select(team){
    if(!this.team&&team)this.saved={yaw:this.yaw,pitch:this.pitch,zoom:this.desiredZoom};
    const g=this.groups.find(g=>g.team===team);
    if(g)this.fly(...g.center,2.45);
    else if(this.saved)this.fly(this.saved.yaw,this.saved.pitch,this.saved.zoom);
    this.flight={start:performance.now(),from:this.focus.slice(),to:teams.map(t=>t===team?1:0)};
    this.team=team;this.hot=null;this.redraw();
  }
  redraw(){if(this.active&&!this.frame)this.frame=requestAnimationFrame(t=>{this.frame=0;this.draw(t)})}
  // One camera projects every world position. Dragging changes orientation, never an object's coordinates.
  project(position){
    const x=position[0]-this.eye[0],y=position[1]-this.eye[1],z=position[2]-this.eye[2];
    const delta=wrap(Math.atan2(x,z)-this.cameraYaw);
    const latitude=Math.atan2(y,Math.hypot(x,z))-this.cameraPitch;
    const edge=Math.sin(delta*.5)**2;
    const horizontal=delta+.28*Math.sin(delta);
    return {
      x:this.centerX+horizontal*this.zone.w*.286*this.zoom,
      y:this.centerY-latitude*this.zone.h*.99*this.zoom*(1-.38*edge)+this.zone.h*.10*edge,
      distance:Math.hypot(x,y,z), angle:delta
    };
  }
  background(){
    const c=this.c;
    const haze=c.createRadialGradient(this.w*.6,this.h*.48,0,this.w*.6,this.h*.48,this.w*.7);
    haze.addColorStop(0,"#101724");haze.addColorStop(.63,"#090d13");haze.addColorStop(1,"#07090e");
    c.fillStyle=haze;c.fillRect(0,0,this.w,this.h);
    for(const star of this.stars){
      const p=this.project(star.position);
      if(p.x<-12||p.x>this.w+12||p.y<-12||p.y>this.h+12)continue;
      const blue=star.tint>.72;
      if(star.glow&&star.brightness>.50){
        const radius=4+star.brightness*4;
        const glow=c.createRadialGradient(p.x,p.y,0,p.x,p.y,radius);
        glow.addColorStop(0,blue?"#398be2a0":"#a4c9f28c");
        glow.addColorStop(.23,blue?"#24589356":"#6d8fb94b");glow.addColorStop(1,"#213a5b00");
        c.fillStyle=glow;c.fillRect(p.x-radius,p.y-radius,radius*2,radius*2);
      }
      c.globalAlpha=.13+star.brightness**2*.72;
      c.fillStyle=blue?"#8cb9f0":star.tint<.09?"#decac2":"#d6e0ea";
      c.beginPath();c.arc(p.x,p.y,star.size,0,TAU);c.fill();
    }
    c.globalAlpha=1;
    const anchors=this.anchors.map(([,ra,dec])=>this.project(celestial(.04+(305-ra)*.037,(dec-38)*.038+.08,14)));
    c.strokeStyle="#c6d6d230";c.lineWidth=.85;c.setLineDash([2,8]);
    for(const i of [0,2,3,4])if(Math.abs(anchors[1].angle-anchors[i].angle)<Math.PI)this.line(anchors[1],anchors[i]);
    c.setLineDash([]);
    anchors.forEach((p,i)=>{
      if(p.x<0||p.x>this.w||p.y<0||p.y>this.h)return;
      this.star(p,i===0?1.9:1.05,"#d4e4f5",false);
      if(i===0&&innerWidth>730){c.font="12px Segoe UI";c.fillStyle="#a9bbd4";c.fillText("Денеб",p.x+9,p.y-7)}
    });
  }
  line(a,b){const c=this.c;c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke()}
  star(p,r,color,leader){
    const c=this.c,g=c.createRadialGradient(p.x,p.y,0,p.x,p.y,r*6);
    g.addColorStop(0,color+"c8");g.addColorStop(.21,color+"94");g.addColorStop(.5,color+"26");g.addColorStop(1,color+"00");
    c.fillStyle=g;c.fillRect(p.x-r*6,p.y-r*6,r*12,r*12);
    c.beginPath();c.arc(p.x,p.y,r,0,TAU);c.fillStyle=color;c.fill();
    c.fillStyle="#ffffff";c.beginPath();c.arc(p.x-r*.14,p.y-r*.20,r*.47,0,TAU);c.fill();
    if(leader){c.lineWidth=.8;for(const size of [r+3,r+6]){c.beginPath();c.arc(p.x,p.y,size,0,TAU);c.strokeStyle=color+"99";c.stroke()}}
  }
  layout(){
    return this.groups.map((g,i)=>({g,f:this.focus[i],anchor:this.project(celestial(...g.center)),points:g.points.map(p=>this.project(p))}))
      .sort((a,b)=>a.f-b.f||b.anchor.distance-a.anchor.distance);
  }
  place(button,x,y,alpha,interactive){
    button.style.transform="translate("+x.toFixed(1)+"px,"+y.toFixed(1)+"px) translate(-50%,-50%)";
    button.style.opacity=alpha.toFixed(3);button.hidden=alpha<.012;button.disabled=!interactive;button.tabIndex=interactive?0:-1;
  }
  group(n){
    const c=this.c,{g,f,anchor,points}=n;
    const z=this.zone;
    const bounds={left:z.x+16,right:z.x+z.w-16,top:z.y+9,bottom:z.y+z.h-16};
    const inside=p=>p.x>=bounds.left&&p.x<=bounds.right&&p.y>=bounds.top&&p.y<=bounds.bottom;
    const showMarker=!inside(anchor)&&f<.55;
    const alpha=(this.team&&this.team!==g.team ? .55 : 1)*this.entrance;
    const edge=(a,b,opacity,color)=>{
      const start=points[a],end=points[b];
      if(opacity<.003||Math.abs(start.angle-end.angle)>Math.PI)return;
      const dx=end.x-start.x,dy=end.y-start.y,cross=Math.min(Math.hypot(dx,dy)*.17,17);
      const length=Math.hypot(dx,dy)||1;
      c.lineCap="round";c.lineJoin="round";
      c.beginPath();c.moveTo(start.x,start.y);
      c.quadraticCurveTo((start.x+end.x)/2-dy/length*cross,(start.y+end.y)/2+dx/length*cross,end.x,end.y);
      c.strokeStyle=color;c.globalAlpha=opacity*alpha*.15;c.lineWidth=f>0?7:5;c.stroke();
      c.globalAlpha=opacity*alpha;c.lineWidth=1.8+f*.65;c.stroke();
    };
    for(const [a,b] of g.team.edges)edge(a,b,(1-f)*.82,g.team.color);
    for(let i=0;i<points.length;i++){
      const person=g.crew[i],m=g.crew.findIndex(p=>p.id===person.manager);
      if(m>=0)edge(m,i,f*(this.hot===person?1:.65),this.hot===person?"#ffe1a8":g.team.color);
    }
    const sorted=points.map((p,i)=>({p,i})).sort((a,b)=>b.p.distance-a.p.distance);
    for(const {p,i} of sorted){
      if(p.x<-20||p.x>this.w+20||p.y<-20||p.y>this.h+20)continue;
      const person=g.crew[i],hot=this.hot===person||this.hot===g.team;
      const depth=clamp(1.05/p.distance,.69,1.48);
      c.globalAlpha=alpha*(.73+.20*depth);
      this.star(p,(2.25+f*1.35+(hot?.6:0))*depth,roles[person.role].color,person.role==="lead");
      if(this.entrance>.5)this.hitPoints.push({x:p.x,y:p.y,obj:f>.55?person:g.team,person:f>.55,radius:f>.55?18:16});
    }
    c.globalAlpha=1;
    const labelY=Math.max(...points.filter(p=>Math.abs(p.angle-anchor.angle)<Math.PI).map(p=>p.y),anchor.y)+19;
    const markerX=clamp(anchor.x,bounds.left+32,bounds.right-32);
    const markerY=showMarker?bounds.top+28+(bounds.bottom-bounds.top-48)*g.i/3:clamp(labelY,bounds.top+13,bounds.bottom);
    g.teamLabel.classList.toggle("edge-label",showMarker);
    if(showMarker)g.teamLabel.dataset.direction=anchor.x<bounds.left?"‹":anchor.x>bounds.right?"›":anchor.y<bounds.top?"↑":"↓";
    this.place(g.teamLabel,markerX,markerY,alpha*(1-f),f<.45&&this.entrance>.5);
    // Reserve separate lines for names that would otherwise overlap in a side view.
    const occupied=[];
    for(const {p,i} of sorted){
      if(!inside(p)){this.place(g.names[i],0,0,0,false);continue}
      const width=g.crew[i].name.length*(innerWidth<=730?6.6:7.8)+12;
      const x=clamp(p.x,Math.max(width/2+5,this.zone.x+width/2),Math.min(this.w-width/2-5,this.zone.x+this.zone.w-width/2));
      let y=p.y+(i%2? -20:22);
      for(let step=0;step<7&&occupied.some(o=>Math.abs(x-o.x)<(width+o.width)/2&&Math.abs(y-o.y)<23);step++)y+=i%2?-23:23;
      y=clamp(y,bounds.top+10,bounds.bottom-10);
      occupied.push({x,y,width});
      if(f>.35&&Math.abs(y-p.y)>30){c.globalAlpha=f*.45;c.strokeStyle=g.team.color;c.lineWidth=.7;this.line(p,{x,y:y+(y<p.y?8:-8)});c.globalAlpha=1}
      this.place(g.names[i],x,y,f*alpha,f>.55&&this.entrance>.5);
      if(this.hot===g.crew[i]&&g.crew[i].manager!=null&&f>.8){
        const name="Руководитель · "+people[g.crew[i].manager].name;
        c.save();c.font="12px Segoe UI";c.textAlign="center";c.shadowColor="#020509";c.shadowBlur=6;c.fillStyle="#f1d7b4";
        const pad=c.measureText(name).width/2+5;c.fillText(name,clamp(x,pad,this.w-pad),y+20);c.restore();
      }
    }
  }
  draw(t){
    if(!this.active||!this.zone)return;
    const reduced=this.reduce.matches,dt=Math.min(64,t-(this.lastTime||t-17));this.lastTime=t;
    let moving=false;
    if(this.flight){const p=reduced?1:clamp((t-this.flight.start)/1200,0,1);this.focus=this.flight.from.map((v,i)=>mix(v,this.flight.to[i],curve(p)));if(p===1)this.flight=null;else moving=true}
    if(this.pose){
      const p=reduced?1:clamp((t-this.pose.start)/1280,0,1);
      const [yaw,pitch,zoom]=this.pose.from.map((v,i)=>mix(v,this.pose.to[i],curve(p)));
      this.yaw=this.targetYaw=yaw;this.pitch=this.targetPitch=pitch;this.zoom=this.desiredZoom=zoom;
      if(p===1)this.pose=null;else moving=true;
    }else{
      const k=reduced?1:1-Math.exp(-dt/65);
      this.yaw=mix(this.yaw,this.targetYaw,k);this.pitch=mix(this.pitch,this.targetPitch,k);this.zoom=mix(this.zoom,this.desiredZoom,k);
      moving=moving||Math.abs(this.zoom-this.desiredZoom)+Math.abs(this.yaw-this.targetYaw)+Math.abs(this.pitch-this.targetPitch)>.0005;
    }
    const entering=this.revealAt!=null;
    if(entering){this.entrance=reduced?1:curve(clamp((t-this.revealAt)/1050,0,1));if(this.entrance>=1)this.revealAt=null}
    this.cameraYaw=this.yaw+(1-this.entrance)*.035;
    this.cameraPitch=this.pitch;
    this.centerX=this.zone.x+this.zone.w*.5;this.centerY=this.zone.y+this.zone.h*.49;
    this.eye=celestial(this.cameraYaw+Math.PI*.52,this.cameraPitch*.55,.105);
    this.background();this.hitPoints=[];
    for(const node of this.layout())this.group(node);
    if(moving||entering)this.redraw();
  }
}
