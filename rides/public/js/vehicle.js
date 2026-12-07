import * as THREE from '../vendor/three.module.js';
export function vehicleIllustration(color='#ecf0f5',type='Max'){
  const sedan=type==='Sedan';
  return `<svg viewBox="0 0 240 130" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><ellipse cx="123" cy="105" rx="94" ry="9" fill="#17263b" opacity=".09"/><path d="${sedan?'M32 81 47 68 77 39h73l34 29 27 7v24H31Z':'M29 73 39 39h115l27 27 29 8v25H29Z'}" fill="${color}" stroke="#64748b" stroke-width="1.2"/><path d="${sedan?'M80 45h27v24H58ZM114 45h33l26 24h-59Z':'M47 45h29v22H40ZM83 45h35v22H83ZM125 45h25l22 22h-47Z'}" fill="#203951"/><path d="M39 79h155M79 72v27m40-27v27m60-27v27" stroke="#8d9cab" stroke-width="1"/><path d="M88 77h9m31 0h9" stroke="#526579" stroke-width="2.5" stroke-linecap="round"/><rect x="193" y="78" width="15" height="9" rx="2" fill="#f9f4d3"/><path d="M28 91h182v8H28Z" fill="#81909e"/><circle cx="64" cy="98" r="17" fill="#1b2534"/><circle cx="64" cy="98" r="9" fill="#b7c2d0"/><circle cx="64" cy="98" r="4" fill="#4b5867"/><circle cx="172" cy="98" r="17" fill="#1b2534"/><circle cx="172" cy="98" r="9" fill="#b7c2d0"/><circle cx="172" cy="98" r="4" fill="#4b5867"/>${sedan?'':'<path d="M43 34h107m-99-5v10m25-10v10m25-10v10m25-10v10m18-10v10" stroke="#617084" stroke-width="2"/>'}</svg>`;
}
export function mountVehicle(element,{color='#ecf0f4',type='Max',layout=[2,3,4],selected=[],taken=[],interior=false}={}){
  let renderer;
  try { renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'}); }
  catch { element.innerHTML=vehicleIllustration(color,type);element.dataset.fallback='true';return {dispose(){},reset(){},cutaway(){}}; }
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(32,1,.1,100);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.setClearColor(0x000000,0);
  element.append(renderer.domElement);renderer.domElement.setAttribute('aria-label','Interactive 3D vehicle. Drag to rotate.');renderer.domElement.setAttribute('role','img');
  const car=new THREE.Group();scene.add(car);
  const materials=[];const geometries=[];
  const material=(color,options={})=>{const m=new THREE.MeshStandardMaterial({color,roughness:.5,metalness:.12,...options});materials.push(m);return m;};
  const paint=material(color,{metalness:.28,roughness:.35}),glass=material('#263e55',{metalness:.65,roughness:.2}),rubber=material('#182332',{roughness:.92,metalness:0}),chrome=material('#a7b5c5',{metalness:.8,roughness:.25}),dark=material('#303e52'),light=material('#f8edd0',{emissive:'#f9ebbd',emissiveIntensity:.2}),red=material('#e44536'),accent=material('#204ff5');
  const box=(w,h,d,x,y,z,mat,parent=car)=>{const g=new THREE.BoxGeometry(w,h,d);geometries.push(g);const m=new THREE.Mesh(g,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
  const cylinder=(r1,r2,len,x,y,z,mat,rot=Math.PI/2)=>{const g=new THREE.CylinderGeometry(r1,r2,len,28);geometries.push(g);const m=new THREE.Mesh(g,mat);m.rotation.x=rot;m.position.set(x,y,z);m.castShadow=true;car.add(m);return m;};
  const sedan=type==='Sedan';
  box(4.6,.62,1.85,0,.94,0,paint);box(4.7,.18,1.91,0,.65,0,dark);box(1.15,.16,1.85,1.65,1.31,0,paint);
  const shell=new THREE.Group();car.add(shell);
  box(sedan?2.5:3.25,.1,1.81,sedan?-.2:-.48,2.13,0,paint,shell);
  for(const z of [-.88,.88]){
    box(sedan?2.5:3.24,.72,.04,sedan?-.2:-.48,1.72,z,glass,shell);
    for(const x of sedan?[-1.47,-.3,1.03]:[-2.09,-1.06,.04,1.1])box(.08,.85,.08,x,1.75,z,paint,shell);
    box(3.8,.09,.08,-.2,1.34,z,chrome);
    for(const x of [-1.1,.1])box(.23,.055,.055,x,1.21,z*1.06,chrome);
    box(.28,.16,.2,1.03,1.65,z*1.22,dark,shell);
  }
  box(.035,.67,1.65,1.12,1.73,0,glass,shell);box(.035,.66,1.65,sedan?-1.48:-2.1,1.73,0,glass,shell);
  box(.07,.13,1.84,-2.18,1.37,0,paint);
  // Front grill, headlamps, side indicators and bumper.
  box(.055,.34,1.15,2.32,1.03,0,dark);
  for(let z=-.43;z<=.45;z+=.17)box(.07,.3,.045,2.36,1.03,z,chrome);
  for(const z of [-.72,.72]){box(.08,.26,.27,2.35,1.09,z,light);box(.06,.13,.21,2.38,.85,z,light);box(.06,.34,.22,-2.33,1.05,z,red);}
  box(.14,.13,2,2.35,.74,0,chrome);box(.14,.13,2,-2.35,.74,0,chrome);
  box(.08,.18,.6,2.44,.76,0,material('#f2cf4c'));
  // Roof rack on the Max / SUV; seats remain visible in cutaway mode.
  if(!sedan){for(const z of [-.73,.73])box(3.1,.055,.05,-.5,2.34,z,chrome,shell);for(const x of [-1.9,-.9,.1,.9]){box(.05,.04,1.5,x,2.29,0,chrome,shell);for(const z of [-.72,.72])box(.04,.17,.04,x,2.25,z,chrome,shell);}}
  for(const x of [-1.42,1.49])for(const z of [-.98,.98]){cylinder(.48,.48,.27,x,.53,z,rubber);cylinder(.29,.29,.285,x,.53,z,chrome);cylinder(.13,.13,.3,x,.53,z,dark);}
  const seatMats={available:material('#344766'),taken:material('#8a97a9'),selected:accent};
  layout.forEach((count,row)=>{for(let i=0;i<count;i++){const id=`${['F','M','R'][row]}${i+1}`,z=count===1?-.45:-.65+i*(1.3/Math.max(1,count-1)),x=[.7,-.4,-1.5][row],mat=selected.includes(id)?seatMats.selected:taken.includes(id)?seatMats.taken:seatMats.available;box(.45,.15,.36,x,1.3,z,mat);box(.14,.57,.36,x-.17,1.6,z,mat);box(.11,.17,.25,x-.17,1.96,z,mat);}});
  box(.4,.15,.36,.7,1.3,.65,dark);box(.13,.55,.36,.52,1.6,.65,dark);
  // Steering wheel on the right side.
  const wheelGeometry=new THREE.TorusGeometry(.15,.025,8,24);geometries.push(wheelGeometry);const steering=new THREE.Mesh(wheelGeometry,dark);steering.rotation.y=Math.PI/2;steering.position.set(1.02,1.7,.64);car.add(steering);
  const ambient=new THREE.HemisphereLight('#e7f1ff','#a6b1bf',3);scene.add(ambient);
  const key=new THREE.DirectionalLight('#fff7ed',5);key.position.set(3,8,5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-6;key.shadow.camera.right=6;key.shadow.camera.top=6;key.shadow.camera.bottom=-6;key.shadow.normalBias=.03;scene.add(key);
  const fill=new THREE.DirectionalLight('#aac4ff',2);fill.position.set(-4,3,-5);scene.add(fill);
  const planeGeometry=new THREE.PlaneGeometry(30,30);geometries.push(planeGeometry);const shadowMaterial=new THREE.ShadowMaterial({opacity:.16});materials.push(shadowMaterial);const floor=new THREE.Mesh(planeGeometry,shadowMaterial);floor.rotation.x=-Math.PI/2;floor.position.y=.025;floor.receiveShadow=true;scene.add(floor);
  let angle=.64,elevation=interior?6:3.8,cut=interior,disposed=false,frame=0;let startX=0,startY=0,dragging=false;
  shell.visible=!cut;
  function draw(){if(disposed)return;const w=element.clientWidth,h=element.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();camera.position.set(8.4*Math.cos(angle),elevation,8.4*Math.sin(angle));camera.lookAt(0,1,0);renderer.render(scene,camera);}
  function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);}
  const observer=new ResizeObserver(schedule);observer.observe(element);
  const down=e=>{dragging=true;startX=e.clientX;startY=e.clientY;renderer.domElement.setPointerCapture(e.pointerId);};
  const move=e=>{if(!dragging)return;angle-=(e.clientX-startX)*.009;elevation=Math.min(10,Math.max(2,elevation+(e.clientY-startY)*.022));startX=e.clientX;startY=e.clientY;schedule();};
  const up=()=>dragging=false;renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',up);schedule();
  return {reset(){angle=.64;elevation=cut?7:3.8;schedule();},rotate(amount){angle+=amount;schedule();},cutaway(){cut=!cut;shell.visible=!cut;elevation=cut?7:3.8;schedule();return cut;},dispose(){disposed=true;cancelAnimationFrame(frame);observer.disconnect();renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointermove',move);renderer.domElement.removeEventListener('pointerup',up);renderer.domElement.removeEventListener('pointercancel',up);geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());renderer.dispose();renderer.domElement.remove();}};
}
