"use strict";
const $=id=>document.getElementById(id);
const portraitFiles={bf:"amina",bm:"malik",wf:"vera",wm:"lev",ik:"irina"};
const map=new SkyMap($("field"),team=>navigate("team/"+team.id),p=>openPerson(p));
const guide=$("guide"), views=[$("map-view"),$("crew-view"),$("profile-view")];
let section="",currentTeam=null,origin="map",orbitFrame=0;
const path=()=>location.hash.slice(1)||"map";
function navigate(route){if(route!==path())location.hash=route;else render()}
function openPerson(person){if(section!=="person")origin=path();navigate("person/"+person.id)}
function teamOf(p){return teams.find(t=>t.id===p.team)}
function managerName(p){return p.manager==null?"Руководит командой":people[p.manager].name}
const years=n=>n+" "+(n===1?"год":n>1&&n<5?"года":"лет");
function glyph(canvas,team){
  const c=canvas.getContext("2d");canvas.width=84;canvas.height=58;c.scale(2,2);
  const points=team.shape.map(([x,y])=>[20+x*113,15-y*94]);c.strokeStyle=team.color;c.lineWidth=.85;
  team.edges.forEach(([a,b])=>{c.beginPath();c.moveTo(...points[a]);c.lineTo(...points[b]);c.stroke()});
  c.fillStyle=team.color;points.forEach(([x,y])=>{c.beginPath();c.arc(x,y,1.65,0,Math.PI*2);c.fill()});
}
function row(obj,isTeam=false){
  const b=document.createElement("button");b.className="row";
  if(isTeam){
    b.innerHTML='<canvas aria-hidden="true"></canvas><span class="row-name">'+obj.name+'</span><span class="team-meta">'+members(obj).length+' чел.</span><span class="chev" aria-hidden="true">›</span>';
    glyph(b.querySelector("canvas"),obj);b.onclick=()=>navigate("team/"+obj.id);
  }else{
    b.style.setProperty("--accent",roles[obj.role].color);
    b.innerHTML='<i class="pip"></i><span class="row-main"><span class="row-name">'+obj.name+'</span><span class="person-meta">'+obj.job+'</span></span><span class="chev" aria-hidden="true">›</span>';
    b.onclick=()=>openPerson(obj);b.title=obj.manager==null?"Руководит командой":"Руководитель — "+managerName(obj);
  }
  const hot=value=>{map.hot=value?obj:null;map.redraw()};
  b.onmouseenter=b.onfocus=()=>hot(true);b.onmouseleave=b.onblur=()=>hot(false);
  return b;
}
function fillMap(team){
  if(team!==currentTeam){map.select(team);currentTeam=team}
  $("map-view").classList.toggle("team-active",!!team);
  $("section-id").textContent=team?"Созвездие команды":"Карта спринта";
  $("sector-title").innerHTML=team?team.name+'<span>.</span>':'Сектор <br>Лебедя<span>.</span>';
  $("description").textContent=team?team.task:"Выберите созвездие, чтобы увидеть команду и связи между её участниками.";
  $("list-title").textContent=team?"Участники":"Созвездия";$("back-map").hidden=!team;
  const items=team?members(team):teams;$("count").textContent=String(items.length).padStart(2,"0");
  $("roster").replaceChildren(...items.map(item=>row(item,!team)));map.resize();
}
function fillDirectory(){
  const search=$("search").value.trim().toLocaleLowerCase("ru"),team=$("team-filter").value;
  const result=people.filter(p=>(!team||p.team===team)&&[p.name,p.job,p.focus].join(" ").toLocaleLowerCase("ru").includes(search));
  $("directory").replaceChildren(...result.map(p=>row(p)));
  if(!result.length)$("directory").textContent="Сотрудники не найдены. Измените имя, должность или команду.";
}
function startOrbit(){
  const back=document.querySelector(".orbit-back"),front=document.querySelector(".orbit-front");if(!back||!front)return;
  function draw(t){
    if(section!=="person")return;
    const w=front.clientWidth,h=front.clientHeight;if(!w||!h){orbitFrame=requestAnimationFrame(draw);return}
    const dpr=Math.min(devicePixelRatio||1,2),angle=map.reduce.matches ? .72 : t/2200;
    const point=a=>{const x=Math.cos(a)*w*.48,y=Math.sin(a)*h*.12;return [w*.5+x*.94+y*.34,h*.51-x*.34+y*.94]};
    for(const [canvas,top] of [[back,false],[front,true]]){
      if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
      const c=canvas.getContext("2d");c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);c.lineWidth=1;c.strokeStyle=top?"#e1bd8660":"#a1bcc04d";c.beginPath();
      for(let i=0;i<=80;i++){const p=point((top?0:Math.PI)+i*Math.PI/80);if(i===0)c.moveTo(...p);else c.lineTo(...p)}c.stroke();
      if((Math.sin(angle)>=0)===top){
        const [x,y]=point(angle);c.save();c.translate(x,y);c.rotate(-.5+Math.cos(angle)*.25);
        c.fillStyle="#6a8594";c.fillRect(-10,-2,7,5);c.fillRect(4,-2,7,5);c.fillStyle="#ead4ac";c.beginPath();c.moveTo(6,0);c.lineTo(-2,-4);c.lineTo(-4,3);c.closePath();c.fill();
        c.fillStyle="#8acbe8";c.shadowColor="#8acbe8";c.shadowBlur=6;c.fillRect(-4,0,2,2);c.restore();
      }
    }
    if(!map.reduce.matches)orbitFrame=requestAnimationFrame(draw);
  }
  orbitFrame=requestAnimationFrame(draw);
}
function fillProfile(p){
  const team=teamOf(p), manager=p.manager==null?"Руководит командой":'<button class="manager-link" id="manager">'+managerName(p)+'</button>';
  const backLabel=origin==="crew"?"К экипажу":origin.startsWith("team/")?"К команде":"К сектору";
  $("back-profile").textContent="‹  "+backLabel;
  $("profile").innerHTML='<div class="profile-title"><div class="section-id"><i></i>Личное дело</div><h1>'+p.name+'</h1><p>'+p.job+' · '+team.name+'</p></div>'+
    '<div class="profile-grid"><div class="panel"><h2>Резюме</h2><dl><dt>Специализация</dt><dd>'+p.focus+'</dd><dt>Опыт работы</dt><dd>'+years(p.years)+'</dd><dt>Команда спринта</dt><dd><button class="manager-link" id="profile-team">'+team.name+'</button></dd><dt>Подчинение</dt><dd>'+manager+'</dd></dl></div>'+
    '<div class="portrait"><canvas class="orbit-back" aria-hidden="true"></canvas><img alt="Демонстрационный 3D-портрет — '+p.name+'" src="assets/portraits/'+portraitFiles[p.portrait]+'.webp"><canvas class="orbit-front" aria-hidden="true"></canvas></div>'+
    '<div class="panel"><h2>Характеристика</h2><h3>Сильная сторона</h3><p>'+p.strength+'</p><h3>Вклад в спринт</h3><p>'+p.work+'</p></div></div>';
  if($("manager"))$("manager").onclick=()=>openPerson(people[p.manager]);
  $("profile-team").onclick=()=>navigate("team/"+team.id);startOrbit();
}
function render(){
  let [type,id]=path().split("/");const team=teams.find(t=>t.id===id),person=people.find(p=>String(p.id)===id);
  if((type==="team"&&!team)||(type==="person"&&!person)||!["map","crew","team","person"].includes(type))type="map";
  const last=section;section=type;const index=type==="person"?2:type==="crew"?1:0;
  views.forEach((v,i)=>v.hidden=i!==index);map.active=index===0;cancelAnimationFrame(orbitFrame);
  for(const [i,node] of [$("nav-map"),$("nav-crew")].entries()){
    const active=(type==="crew"||type==="person"&&origin==="crew")?1:0;
    if(i===active)node.setAttribute("aria-current","page");else node.removeAttribute("aria-current");
  }
  if(index===0)fillMap(type==="team"?team:null);else if(index===1)fillDirectory();else fillProfile(person);
  document.title=(index===2?person.name:index===1?"Экипаж":type==="team"?team.name:"Сектор Лебедя")+" — Cygnus";
  if(last){window.scrollTo(0,0);const h=views[index].querySelector("h1");if(h){h.tabIndex=-1;h.focus({preventScroll:true})}}
}
for(const team of teams)$("team-filter").add(new Option(team.name,team.id));
$("search").oninput=$("team-filter").onchange=fillDirectory;
$("back-map").onclick=$("nav-map").onclick=()=>navigate("map");$("nav-crew").onclick=()=>navigate("crew");
$("back-profile").onclick=()=>navigate(origin);$("reset").onclick=()=>map.reset();
$("zoom-in").onclick=()=>map.scale(1.25);$("zoom-out").onclick=()=>map.scale(.8);
document.querySelector(".help").onclick=()=>guide.showModal();guide.querySelectorAll("button").forEach(b=>b.onclick=()=>guide.close());
guide.onclick=e=>{if(e.target===guide)guide.close()};
window.addEventListener("hashchange",render);render();
function welcome(){
  if(path()!=="map"||map.reduce.matches)return;
  try{if(sessionStorage.getItem("cygnus-intro"))return;sessionStorage.setItem("cygnus-intro","seen")}catch{}
  const intro=$("intro"),flight=intro.querySelector(".flight");intro.hidden=false;
  const regions=[document.querySelector("header"),document.querySelector("main"),document.querySelector("footer")];
  regions.forEach(el=>el.inert=true);
  for(let i=0;i<110;i++){
    const star=document.createElement("i");star.style.setProperty("--angle",(i*137.508)+"deg");star.style.setProperty("--dist",(3+i*31%53)+"vmax");flight.append(star);
  }
  const finish=()=>{intro.hidden=true;regions.forEach(el=>el.inert=false);flight.replaceChildren()};
  const release=setTimeout(()=>{
    intro.classList.add("arriving");
    map.zoom=.68;map.target[2]=1;map.redraw();
  },1900),end=setTimeout(finish,2750);
  intro.querySelector("button").onclick=()=>{clearTimeout(release);clearTimeout(end);finish()};
}
welcome();
