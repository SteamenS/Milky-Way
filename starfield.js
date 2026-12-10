"use strict";

class Starfield {
  constructor(canvas, reducedMotion) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.reducedMotion = reducedMotion;
    this.offset = [0, 0];
    this.target = [0, 0];
    this.pointer = null;
    let seed = 809113;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    this.layers = Array.from({length:3}, (_, layer) => Array.from({length:[8400,4200,1600][layer]}, () => {
      const azimuth=random()*Math.PI*2, y=random()*2-1;
      const ring=Math.sqrt(1-y*y);
      return {x:ring*Math.sin(azimuth), y, z:ring*Math.cos(azimuth),
        brightness:random(), cold:random()>.16, flare:random()>.955};
    }));
    this.frame = 0;
    this.hover = 0;
    this.clock = 0;
    const stops = [[174,207,250],[115,173,246],[205,179,234],[247,216,185],[174,207,250]];
    this.colors = Array.from({length:128}, (_,i) => {
      const segment = Math.floor(i / 32), t = (i % 32) / 32;
      const rgb = stops[segment].map((v,j) => Math.round(v + t * (stops[segment+1][j]-v)));
      return 'rgb(' + rgb.join(',') + ')';
    });
    this.halos=document.createElement("canvas");
    this.halos.width=24*32;
    this.halos.height=24;
    const atlas=this.halos.getContext("2d");
    for(let i=0;i<32;i++){
      const x=24*i+12;
      const gradient=atlas.createRadialGradient(x,12,0,x,12,12);
      gradient.addColorStop(0,this.colors[i*4]);
      gradient.addColorStop(1,"transparent");
      atlas.fillStyle=gradient;
      atlas.fillRect(i*24,0,24,24);
    }
    document.addEventListener("visibilitychange", () => {
      this.lastFrame = undefined;
      if (!document.hidden) this.request();
    });
    reducedMotion.addEventListener("change", () => this.request());
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.projectionDirty=true;
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.4);
    const width = Math.round(this.width * this.dpr);
    const height = Math.round(this.height * this.dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.request();
  }

  pointAt(x, y) {
    this.pointer = [x, y];
    this.target = [x / this.width * 2 - 1, y / this.height * 2 - 1];
    this.request();
  }

  resetPointer() {
    this.pointer = null;
    this.target = [0, 0];
    this.request();
  }

  camera(yaw, pitch) {
    if(yaw===this.yaw && pitch===this.pitch)return;
    this.projectionDirty=true;
    this.yaw = yaw;
    this.pitch = pitch;
    this.request();
  }

  request() {
    if (!document.hidden && !this.frame) this.frame = requestAnimationFrame(time => {
      this.frame = 0;
      this.draw(time);
    });
  }

  draw(time) {
    const {context:c, width:w, height:h} = this;
    if (!w || !h) return;
    c.setTransform(this.dpr,0,0,this.dpr,0,0);
    const moving = !this.reducedMotion.matches;
    const target = moving ? this.target : [0,0];
    const elapsed=Math.min(100,time-(this.lastFrame??time-16));
    this.lastFrame=time;
    const easing = moving ? 1-Math.exp(-elapsed/165) : 1;
    this.offset = this.offset.map((value,i) => value + (target[i] - value) * easing);
    this.hover += ((moving && this.pointer ? 1 : 0) - this.hover) * easing;
    if (moving) this.clock += elapsed * .001;
    const t = moving ? this.clock : 0;
    const focusX = (this.offset[0]+1)*w*.5, focusY = (this.offset[1]+1)*h*.5;
    const reach = Math.min(290, Math.max(130, Math.min(w,h)*.24));
    c.clearRect(0,0,w,h);

    if(this.projectionDirty){
      this.projectStars(w,h);
      this.projectionDirty=false;
    }
    for (const star of this.visible){
        const {phase,layer}=star;
        const breath=1+(.004+layer*.003)*Math.sin(t*.15+phase);
        let x=w*.5+star.screenX*breath, y=h*.5+star.screenY*breath;
        const rx=x-focusX, ry=y-focusY, radius2=(rx*rx+ry*ry)/(reach*reach);
        const response = this.hover * Math.exp(-radius2);
        // The middle contracts and an outer ring opens, like tension in a net.
        const strain = response*(.28-.20*radius2+.05*Math.sin(t*.45-radius2*2));
        x -= rx*strain;
        y -= ry*strain;
        const shimmer = .5+.5*Math.sin(t*(.7+star.brightness*.45)+phase*2+star.z*5);
        const size = .40+layer*.16+star.brightness**3*.68+response*.38;
        const tone = (t*.045+phase*.14+(star.cold?.04:.5))%1;
        const tint=Math.floor((tone+1)%1*128);
        const color=this.colors[tint];
        c.globalAlpha = (.32+star.brightness*.58)*(.62+.38*shimmer);
        if(star.flare && layer>0){
          const r=5+layer*2+response*4;
          c.drawImage(this.halos,(tint>>2)*24,0,24,24,x-r,y-r,2*r,2*r);
        }
        c.fillStyle = color;
        if(size<1.1)c.fillRect(x-size*.8,y-size*.8,size*1.6,size*1.6);
        else {c.beginPath();c.arc(x,y,size,0,Math.PI*2);c.fill();}
    }
    c.globalAlpha = 1;
    if (moving) this.request();
  }

  projectStars(w,h){
    const yaw=this.yaw||0,pitch=this.pitch||0;
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const focal=Math.max(h*.82,w*.39);
    const density=Math.max(.19,Math.min(.62,w*h/3_500_000));
    const visible=this.visible ||= [];
    visible.length=0;
    this.layers.forEach((stars,layer)=>{
      const count=Math.floor(stars.length*density);
      for(let i=0;i<count;i++){
        const s=stars[i],forward=s.x*sy+s.z*cy,depth=forward*cp+s.y*sp;
        if(depth<=.15)continue;
        const x=focal*(s.x*cy-s.z*sy)/depth,y=-focal*(s.y*cp-forward*sp)/depth;
        if(Math.abs(x)>w*.51+28||Math.abs(y)>h*.51+28)continue;
        s.screenX=x;s.screenY=y;s.layer=layer;s.phase=s.y*4+s.x*2+s.brightness*.9;
        visible.push(s);
      }
    });
  }
}
