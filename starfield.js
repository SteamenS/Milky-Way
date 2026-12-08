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
    this.layers = Array.from({length:3}, (_, layer) => Array.from({length:[1580,910,360][layer]}, () => ({
      x:random(), y:random(), brightness:random(), cold:random() > .31, flare:random() > .94
    })));
    this.frame = 0;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.8);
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
    this.yaw = yaw;
    this.pitch = pitch;
    this.request();
  }

  request() {
    if (!this.frame) this.frame = requestAnimationFrame(time => {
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
    const easing = moving ? 1-Math.exp(-elapsed/78) : 1;
    this.offset = this.offset.map((value,i) => value + (target[i] - value) * easing);
    const [dx,dy] = this.offset;
    c.clearRect(0,0,w,h);

    const yaw = (this.yaw || 0) / (Math.PI*2);
    const pitch = (this.pitch || 0) * .075;
    const fraction = value => value - Math.floor(value);
    const density = Math.max(.19,Math.min(1,w*h/3_500_000));
    this.layers.forEach((stars,layer) => {
      const parallax = [4,13,28][layer];
      const count=Math.floor(stars.length*density);
      for (let i=0;i<count;i++) {
        const star=stars[i];
        const x = fraction(star.x - yaw - dx*parallax/w) * w;
        const edge = 2*x/w-1;
        const bend = .035*edge*edge * Math.sin(star.y*Math.PI*2);
        const y = fraction(star.y + pitch + bend - dy*parallax/h) * h;
        const d = moving && this.pointer ? Math.hypot(x-this.pointer[0],y-this.pointer[1]) : 210;
        const response = Math.max(0,1-d / 175)**2;
        const size = .34+layer*.14+star.brightness**3*.58+response*.30;
        if (star.flare && layer > 0) this.halo(x,y,4+layer*2+response*4,star.cold?"#548fcd99":"#f0a8c177");
        c.globalAlpha = .25 + star.brightness*.55 + response*.19;
        c.fillStyle = star.cold ? "#c5e1fb" : "#f7e3de";
        c.beginPath(); c.arc(x,y,size,0,Math.PI*2); c.fill();
      }
    });
    c.globalAlpha = 1;
    if (moving && this.offset.some((v,i) => Math.abs(v-target[i]) > .002)) this.request();
  }

  halo(x,y,radius,color) {
    const c = this.context;
    const gradient = c.createRadialGradient(x,y,0,x,y,radius);
    gradient.addColorStop(0,color);
    gradient.addColorStop(1,"transparent");
    c.fillStyle = gradient;
    c.fillRect(x-radius,y-radius,radius*2,radius*2);
  }
}
