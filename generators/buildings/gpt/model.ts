/**
 * GPT's chapter 08 building model (Swiss architecture v3.11, `src/model.ts`), ported faithfully:
 * one hand-designed model per type family, driven by the type's GPT record (kit tags, dimensions,
 * wall, roof and cover) at three levels of detail (0 near, 1 mid, 2 far). The geometry logic is
 * GPT's, line for line; only the interfaces changed:
 * - the GPT record, type index, geometry variation, palette slot and form come from the caller
 *   (gpt/index.ts maps our YAML entry and object seed to them);
 * - texture coordinates are written in metres (our material kit divides by each material's repeat);
 * - band trims are cut into cells; shingle and log walls use our own shingle and log materials
 *   (GPT used its tile layer for shingles and timber plus painted seams for logs);
 * - the result is raw triangle arrays with a texture layer and a vertex colour per vertex, which
 *   gpt/index.ts turns into a few batched meshes with our shared materials.
 * GPT's front faces +z here; gpt/index.ts turns the model to face -z.
 */
/* eslint-disable */
import * as T from 'three';
import type { GptType } from './data.ts';
import { finishesFor } from './palette.ts';
import { entryFrame, flowers } from './trim.ts';
import { industryRedesign, type IndustryTools } from './industry.ts';

/** Texture layers of our own (GPT's library ends at 15; 16–19 are GPT shader effects). */
export const SHINGLES = 20;
export const LOGS = 21;

export interface GptMesh {
  pos: number[];
  normal: number[];
  uv: number[];
  color: number[];
  layer: number[];
  w: number;
  d: number;
  h: number;
  civic: boolean;
  shutter: boolean;
  used: number;
  /** Catalogue assets to place with the model (cars at the pumps, cabins in a station), GPT frame. */
  props: GptProp[];
}

export interface GptProp {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Rotation about y, radians, in GPT's frame. */
  ry: number;
  seed: number;
  /** Inputs for the placed asset (e.g. a cabin livery). */
  inputs?: Record<string, unknown>;
  /** Lowest level of detail that still shows it (default 1). */
  maxLod?: number;
}

const V=T.Vector3;
type Pt=[number,number,number];
const unit=new T.BoxGeometry(),plane=new T.PlaneGeometry(),post=new T.CylinderGeometry(.5,.5,1,12);
const bloom=[flowers(false),flowers(true)],frames=[entryFrame(false),entryFrame(true)];
/** `fit`: OSW, walls of exactly this width (x) and depth (z), e.g. a measured footprint; `wing`: a
 * wing of a larger building (no front door, no chimney). */
export function gptModel(spec:GptType,index:number,variant:number,lod:number,slot:number,formIn:number,fit?:{w:number;d:number;wing?:boolean}):GptMesh{
 const has=(k:string)=>spec.kit.includes(k),near=lod===0,mid=lod<2;
 const old=has("heritage"),timber=has('baselFrame'),town=has('baselTown'),basel=town||timber;
 const seedIndex=has('urban')?index+100:old?19:basel?index+1:index>1&&index<=6?index-1:index;
 let seed=123+seedIndex*1051+variant*17891;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const pick=(a:string[])=>a[Math.floor(rand()*a.length)]!;
 const industry=has('industry'),civic=industry||has('public'),form=formIn;
 const sw=has('station')?[14,23,36][form]!:has('refuge')&&form?17:has('castle')&&form===2?8:has('chapel')&&form?3.73:spec.width;
 const sd=has('station')?[8,10,13][form]!:has('refuge')&&form?10:has('castle')&&form===2?8:has('chapel')&&form?4.6:spec.depth;
 const farm=has('agriculture'),bunker=has('silo')&&form===1,tunnel=has('glass')&&form===1;
 const w0=(bunker?11.6:sw)*(variant?.93+.14*rand():1),d0=has('silo')&&!bunker||has('bell')||has('castle')&&form===2?w0:(bunker?18.6:sd)*(variant?.92+.16*rand():1);
 const w=fit?fit.w:w0,d=fit?fit.d:d0;
 const W=w/2,D=d/2,R=bunker?0:tunnel?2.49:spec.rise,E=spec.eave,N=(has("station")&&form>0||has("refuge")&&form)?3:spec.floors,F=has('market')?5.14:has('arcade')?3.43:has('classic')?3.082:has('raised')?2.42:has('lowhip')?2.47:2.86,B=has('raised')?1.55:0,H=civic?(has('station')?N*3.52:has('refuge')?N*3.1:has('castle')&&form===2?15:spec.eaveHeight!):bunker?2.05:tunnel?.71:farm?spec.eaveHeight!:F*N+B;
 // Keep the v3.10 geometry stream aligned after decoupling the surface choices.
 if(variant)for(let i=0;i<(farm||civic?2:3);i++)rand();
 const {wall,shade,wood,stone}=finishesFor(spec,slot,form);
 const used=new Set<string>();
 let shutter=false;
 const white='#f5ebd5',dark='#473428',metal='#4d4b45',edge=has('frame')?wood:dark,brick='#bf7650';
 // OSW: shingle roofs use our scalloped shingles (GPT: planks), tinted a little darker to keep GPT's tone.
 const cover=industry&&form&&has('fallback')?'metal':industry&&form&&has('bunker')?'shingle':bunker?'concrete':tunnel?'film':spec.cover,roof=cover==='metal'?'#717d7b':cover==='glass'||tunnel?'#b1c9c2':timber?'#554f4b':town?'#815b47':cover==='tile'?(variant?pick(['#9e5133','#915039','#794431']):'#a3593c'):cover==='shingle'?'#6c5341':cover==='slate'?'#515968':'#77746e';
 const roofId=cover==='metal'?5:cover==='tile'?3:cover==='shingle'?SHINGLES:4;
 const props:GptProp[]=[];
 const pos:number[]=[],normal:number[]=[],uv:number[]=[],color:number[]=[],layer:number[]=[];
 // OSW: band trims (layer 15) repeat every .34 m in GPT; our trim cells are clamped, so long
 // band faces are cut into cells here.

 let frame=new T.Matrix4();
 const mat=new T.Matrix4(),nmat=new T.Matrix3(),q=new T.Quaternion(),tmp=new V(),col=new T.Color();
 function put(g:T.BufferGeometry,x:number,y:number,z:number,a:number,b:number,c:number,tint:string,l=-1,rx=0,ry=0,rz=0){
   used.add(tint);
   if(l===14&&tint===shade)shutter=true;
   mat.compose(new V(x,y,z),q.setFromEuler(new T.Euler(rx,ry,rz)),new V(a,b,c)).premultiply(frame);
   nmat.getNormalMatrix(mat);col.set(tint);
   const P=g.getAttribute('position'),U=g.getAttribute('uv'),C=g.getAttribute('color'),A=g.getAttribute('normal');
   for(let j=0;j<(g.index?.count??P.count);j++){
    const i=g.index?g.index.getX(j):j;
    tmp.fromBufferAttribute(P,i).applyMatrix4(mat);pos.push(tmp.x,tmp.y,tmp.z);
    tmp.fromBufferAttribute(A,i).applyMatrix3(nmat).normalize();normal.push(tmp.x,tmp.y,tmp.z);
    color.push(col.r*(C?C.getX(i):1),col.g*(C?C.getY(i):1),col.b*(C?C.getZ(i):1));layer.push(l);
    const u=U?U.getX(i):0,v=U?U.getY(i):0;
    if(l<0||l>=11&&l<15)uv.push(u,v);
    else if(g===unit||g===plane){
      const span=g===unit&&Math.abs(A.getX(i))>.7?c:a;
      const h=g===unit&&Math.abs(A.getY(i))>.7?c:b;
      if(l===15)uv.push(u,v);
      else if(l===1&&a>b)uv.push(y+v*h,x+u*span);
      else uv.push(x+u*span,y+v*h);
    }else uv.push(u,v);
   }
 }
 function box(x:number,y:number,z:number,a:number,b:number,c:number,t:string,l=-1,rz=0,rx=0){
   if(a>0&&b>0&&c>0)put(unit,x,y,z,a,b,c,t,l,rx,0,rz);
 }
 function face(x:number,y:number,z:number,a:number,b:number,t:string,l:number){
   // OSW: one trim cell per .34 m on band trims (GPT repeats the band texture).
   const n=l===15?Math.max(1,Math.min(48,Math.round(a/.34))):1;
   for(let i=0;i<n;i++)put(plane,x-a/2+(i+.5)*a/n,y,z,a/n,b,1,t,l);
 }
 function beam(x:number,y:number,X:number,Y:number,z:number,b:number,t:string,l=1){
   box((x+X)/2,(y+Y)/2,z,Math.hypot(X-x,Y-y),b,b,t,l,Math.atan2(Y-y,X-x));
 }
 function poly(points:Pt[],t:string,l:number){
   used.add(t);
   const v=points.map(a=>new V(...a).applyMatrix4(frame));
   const dir=v[1]!.clone().sub(v[0]!).normalize(),n=dir.clone().cross(v[2]!.clone().sub(v[0]!)).normalize(),up=n.clone().cross(dir);
   col.set(t);
   for(const i of (v.length===3?[0,1,2]:[0,1,2,0,2,3])){
     const p=v[i]!.clone();pos.push(p.x,p.y,p.z);normal.push(n.x,n.y,n.z);color.push(col.r,col.g,col.b);layer.push(l);
     p.sub(v[0]!);uv.push(p.dot(dir),p.dot(up));
   }
 }
 const long=spec.roof==='long',hip=spec.roof==='hip',half=spec.roof==='halfhip',mansard=spec.roof==='mansard';
 const floorMat=(row:number)=>old?16:row===0&&has('stonebase')||spec.wall==='stone'?2:spec.wall==='log'&&(row>0||has('raised'))?LOGS:spec.wall==='shingle'?SHINGLES:0;
 const floorTint=(row:number)=>floorMat(row)===2?stone:floorMat(row)===LOGS||floorMat(row)===SHINGLES?wood:wall;
 const embed=old?.44:has('sgraffito')||spec.wall==='stone'?.225:.128;
 function pots(x:number,y:number,z:number,len:number){
   if(!near)return;
   box(x,y,z,len,.15,.225,'#764631',1);
   put(bloom[rand()<.8?1:0]!,x,y+.078,z,len,1.23,1.22,'#ffffff');
 }
 function rail(x:number,y:number,z:number,len:number,iron=false){
   const mat=iron?metal:wood;
   box(x,y,z,len,.15,1.15,iron?stone:dark,iron?2:1);
   box(x,y+1,z+.509,len,.085,.09,mat);
   if(!mid){box(x,y+.5,z+.5,len,.89,.05,mat,1);return;}
   const n=Math.ceil(len/(iron?.165:near?.24:.36));
   for(let j=0;j<n;j++){
     const t=x-len/2+(j+.5)*len/n;
     box(t,y+.54,z+.508,iron?.035:.128,.907,.065,mat,iron?-1:1);
     if(near&&has('carved'))box(t,y+.54,z+.51,.156,.16,.084,wood,1,Math.PI/4);
   }
   for(const k of [-1,1]){
     const u=x+k*(len/2-.05);
     box(u,y+1,z,.09,.085,1.04,mat);
     for(let j=0;j<5;j++)box(u,y+.5,z+.49-j*.205,iron?.035:.09,.91,.066,mat);
     
   }
   if(!iron&&near)for(let j=0;j<Math.floor(len/1.9);j++){
     const u=x-len/2+.84+j*1.9;box(u,y-.2,z,.15,.23,1.23,dark,1);if(!has('spycher'))pots(u,y+.89,z+.658,1.02); // box back 5 mm clear of the balusters
   }
 }
 function heritageFront(){
   const lime='#f1e4ca',reveal='#d6c2a1',gx=-W*.31;
   const v=(x:number,y:number)=>new T.Vector2(x,y);
   const contour=[v(-W,0),v(gx-1.04,0),v(gx-1.04,1.64)];
   for(let i=1;i<=20;i++)contour.push(v(gx-1.04*Math.cos(i*Math.PI/20),1.64+1.04*Math.sin(i*Math.PI/20)));
   contour.push(v(gx+1.04,0),v(W,0),v(W,H),v(0,H+R),v(-W,H));
   const holes:T.Vector2[][]=[];
   const line=(x:number,y:number,a:number,b:number,z=.017)=>face(x,y,z,a,b,lime,0);
   function windowAt(x:number,y:number,a:number,b:number,shut=false){
     const rect=(u:number,h:number)=>[v(x-u,y-h),v(x+u,y-h),v(x+u,y+h),v(x-u,y+h)];
     const outer=rect(a/2,b/2),inner=rect(a*.315,b*.366);
     const depth=near?.419:.025;
     holes.push(outer);
     for(let i=0;i<4;i++){
       const j=(i+1)%4,p=outer[i]!,q=outer[j]!,r=inner[j]!,s=inner[i]!;
       poly([[p.x,p.y,0],[q.x,q.y,0],[r.x,r.y,-depth],[s.x,s.y,-depth]],reveal,0);
     }
     face(x,y,-depth+.001,a*.63,b*.732,'#89817b',12);
     if(!mid)return;
     for(const k of [-1,1]){
       line(x+k*(a+.085)/2,y,.085,b);
       line(x,y+k*(b+.085)/2,a+.17,.085);
       if(shut){
         shutter=true;const sx=x+k*(a*.5+.245);
         box(sx,y,.064,.46,b,.085,shade,1);
         for(const u of [-1,1])box(sx,y+u*b*.335,.115,.432,.045,.028,metal);
       }
     }
     face(x,y+b/2+.055,.023,a+.18,.095,lime,15);
     box(x,y-b/2-.036,.021,a+.205,.072,.177,'#c7b79f',2);
   }
   windowAt(-W*.715,1.59,.92,1.26);
   for(const x of [.234,.666])windowAt(W*x,1.61,1.36,1.33,true);
   for(const x of [-.73,-.337,.293,.695])windowAt(x*W,4.18,1.18,1.5);
   for(const x of [-.32,.22])windowAt(x*W,H+1.227,1.04,1.26);
   const triangles=T.ShapeUtils.triangulateShape(contour,holes);
   const points=contour.concat(...holes);
   for(const tri of triangles)poly(tri.map(i=>[points[i]!.x,points[i]!.y,0] as Pt),wall,16);
   // The entrance is recessed through the plinth as well as the plaster.
   const inset=near?.37:.017;
   face(gx,1.34,-inset,2.08,2.68,'#513526',13);
   for(let i=1;i<23;i++){
     const a=contour[i]!,b=contour[i+1]!;
     poly([[a.x,a.y,0],[b.x,b.y,0],[b.x,b.y,-inset],[a.x,a.y,-inset]],reveal,0);
   }
   if(!mid)return;
   put(frames[1]!,gx,0,.001,1.222,1.64/1.585,.93,lime,0);
   for(const k of [-1,1]){
     box(gx+k*1.128,1.64,.044,.327,.125,.19,lime,0);
     box(gx+k*.41,1.25,-inset+.023,.042,2.38,.038,dark,1);
     for(const y of [.56,1.5])box(gx+k*.771,y,-inset+.037,.502,.052,.032,metal);
   }
   box(gx+.24,1.02,-inset+.067,.064,.217,.063,'#bf9a52');
   box(gx,.062,.017,2.45,.124,.86,stone,2);
   for(const y of [2.866,3.325,H-.32,H+.02]){
     line(0,y,w-.96,.062);
     line(0,y-.085,w-.96,.019);
   }
   const slope=R/W;
   for(const k of [-1,1]){
     const t=Math.atan(slope),length=Math.hypot(W,R);
     box(k*W*.5,H+R*.5-.386,.018,length,.23,.016,lime,15,-k*t);
     for(let i=0;i<15;i++){
       const y=i*.377+.13,X=k*W;
       poly([[X,y,.023],[X-k*.49,y,.023],[X-k*.49,y+.345,.023],[X,y+.345,.023]],lime,0);
       poly([[X-k*.033,y+.17,.03],[X-k*.452,y+.031,.03],[X-k*.452,y+.31,.03]],wall,0);
     }
     if(near)for(let n=1;n<6;n++){
       const x=k*n*W/6;
       box(x,H+R-slope*Math.abs(x)-.134,E*.5,.15,.19,E+.11,wood,1);
     }
   }
   for(let n=-8;n<=8;n++)line(n*(w-.98)/17,3.05,.057,.38);
   face(0,H-.15,.012,w-.98,.258,lime,15);
   line(0,4.37,1.44,.706);
   face(0,4.37,.025,1.32,.59,wall,0);
   face(0,4.37,.032,1.17,.226,lime,15);
   for(const k of [-1,1])line(0,4.37+k*.215,1.15,.025,.033);
   if(near)for(const x of [-.49,0,.49])box(x,4.773,.024,.205,.205,.019,lime,0,Math.PI/4);
   for(const k of [-1,1])beam(k*(W+E),H-E*slope,0,H+R,E,.188,edge);
 }

 if(civic){
   const brass='#d1ab59',iron='#41484a',light='#f5eddd',green='#517169',ash='#b7b0a3',glass='#7895a1';
   const church=has('church'),bell=has('bell'),chapel=has('chapel'),grave=has('cemetery'),abbey=has('abbey'),grand=has('grand'),inn=has('inn'),hotel=has('hotel'),refuge=has('refuge'),station=has('station'),mount=has('mountainrail'),postOffice=has('post'),hall=has('council'),school=has('school'),sports=has('sports'),hospital=has('hospital'),fire=has('fire'),castle=has('castle'),museum=has('museum'),look=has('lookout');
   const modern=hotel||hospital||fire||museum||sports||school&&form===1;
   function at(x:number,y:number,z:number,i=0){frame.makeTranslation(x,y,z).multiply(new T.Matrix4().makeRotationY(i*Math.PI/2))}
   function around(x:number,y:number,z:number,a:number,b:number,i:number){
     at(x,y,z,i);frame.multiply(new T.Matrix4().makeTranslation(0,0,(i%2?a:b)/2));
   }
   function round(x:number,y:number,z:number,r:number,t:number,h:number,c:string,id=-1,n=near?24:mid?12:8,rx=0){
     const g=new T.CylinderGeometry(t,r,h,n);
     put(g,x,y,z,1,1,1,c,id,rx);g.dispose();
   }
   function clock(y:number,r:number,x=0){
     round(x,y,.076,r,r,.123,iron,-1,near?36:16,Math.PI/2);
     round(x,y,.148,r*.89,r*.89,.047,light,-1,near?36:16,Math.PI/2);
     if(near)for(let j=0;j<12;j++){
       const a=j*Math.PI/6;
       box(x+r*.725*Math.cos(a),y+r*.725*Math.sin(a),.186,r*.192,r*.05,.019,iron,-1,a); // 5 mm off the dial
     }
     beam(x,y,x+.484*r,y+.425*r,.198,.078*r,iron,-1);
     beam(x,y,x-.395*r,y+.216*r,.204,.101*r,iron,-1);
   }
   function arch(x:number,y:number,a:number,b:number,c:string,fill:string,door=false){
     const r=a/2,h=b-r,n=near?16:mid?10:6;
     face(x,y+h/2,.021,a,h,fill,door?13:17);
     for(let j=0;j<n;j++){
       const q=j*Math.PI/n,p=(j+1)*Math.PI/n;
       const u=x+r*Math.cos(q),v=y+h+r*Math.sin(q),U=x+r*Math.cos(p),V=y+h+r*Math.sin(p);
       poly([[x,y+h,.024],[u,v,.024],[U,V,.024]],fill,-1);
       if(mid)beam(u,v,U,V,.072,.127,c,0);
     }
     if(mid){
       for(const k of [-1,1])box(x+k*r,y+h/2,.072,.132,h,.133,c,0);
       box(x,y+h,.071,a,.085,.081,iron);
       box(x,y+.031,.095,a+.238,.121,.217,c,2);
       if(near){
         // Bars 5 mm clear of the pane and the arch head behind them (were 1-3 mm: z-fighting).
         box(x,y+b/2,.066,.057,b,.063,door?dark:iron);
         if(!door)for(let j=1;j<=3;j++)box(x,y+h*j/4,.062,a,.048,.071,iron);
         else for(const k of [-1,1])box(x+.112*k,y+.948,.112,.048,.241,.065,brass);
       }
     }
   }
   function pane(x:number,y:number,a:number,b:number,style='plain',c=shade){
     const door=style==='door',wide=style==='wide',shut=style==='shutter';
     face(x,y,.028,a,b,door?wood:wide?glass:'#d8dad6',door?13:wide?17:12);
     if(!mid)return;
     for(const k of [-1,1]){
       box(x+k*(a+.093)/2,y,.057,.099,b,.124,c,0);
       box(x,y+k*(b+.087)/2,.057,a+.184,.097,.135,c,0);
       if(shut)box(x+k*(a*.705+.128),y,.096,a*.398,b,.082,c,14);
     }
     if(near){
       if(wide){
         const n=Math.ceil(a/1.294);
         // Glazing bars 5-7 mm in front of the glass (GPT's sat 0-2 mm from it: z-fighting).
         for(let j=1;j<n;j++)box(x+a*(j/n-.5),y,.069,.063,b,.072,iron,5);
         box(x,y+b*.258,.066,a-.02,.063,.062,iron,5);
       }
       if(door)box(x+.318,y-.135,.086,.044,.291,.07,brass,5);
       else box(x,y-b/2-.071,.145,a+.294,.104,.236,ash,2); // sill back 6 mm off the gate head's back plane
     }
   }
   function cap(x:number,y:number,z:number,a:number,b:number,c=wall){
     box(x,y+.064,z,a+.32,.17,b+.32,iron,5);
     for(const k of [-1,1]){
       box(x+k*a/2,y+.215,z,.165,.442,b+.19,c,0);
       box(x,y+.215,z+k*b/2,a,.442,.161,c,0);
     }
   }
   function gable(x:number,y:number,z:number,a:number,b:number,r:number,e:number,along:boolean,c=wall,id=0){
     at(x,y,z,along?1:0);
     const A=(along?b:a)/2,C=(along?a:b)/2,t=Math.atan(r/A),f=r*e/A;
     for(const k of [-1,1]){
       box(k*(A+e)/2,(r-f)/2+.082,0,Math.hypot(A+e,r+f)+.112,.189,(C+e)*2,roof,roofId,-k*t);
       box(k*(A+e),-f,0,.168,.205,2*(C+e)+.132,dark,1);
       poly([[-A,0,C*k],[A,0,C*k],[0,r,C*k]],c,id);
       // Barge boards start 12 mm up the slope from the eave point: at 45° their end cap lay in the
       // roof slab's end plane (the slab end moves with the pitch; this stays clear of it).
       if(mid)for(const s of [-1,1])beam(s*(A+e-.012),-f+.012*r/A,0,r,(C+e)*k,.179,dark);
       if(near)for(let j=0;j<Math.floor(C*1.87);j++){
         const u=-C+(j+.5)*2*C/Math.floor(C*1.87);
         box(k*(A+e*.48),-f*.48-.153,u,e*1.109,.113,.133,wood,1,-k*t);
       }
     }
     box(0,r+.128,0,.219,.168,2*(C+e)+.169,roof,roofId);
     frame.identity();
   }
   function hipCap(x:number,y:number,z:number,a:number,b:number,r:number,c=roof,id=roofId){
     const A=a/2,B=b/2,M=Math.max(0,A-B);
     for(const k of [-1,1]){
       const p:Pt[]=[[x-A,y,z+k*B],[x+A,y,z+k*B],[x+M,y+r,z]];
       if(M>.001)p.push([x-M,y+r,z]);poly(p,c,id);
       poly([[x+k*A,y,z-B],[x+k*A,y,z+B],[x+k*M,y+r,z]],c,id);
     }
     box(x,y-.059,z,a,.15,b,dark,1);
   }
   function cross(x:number,y:number,z:number,r:number){
     box(x,y+r*.49,z,r*.074,r,r*.083,iron);
     box(x,y+r*.637,z,r*.622,r*.083,r*.09,iron);
   }
   function belfry(x:number,y:number,z:number,a:number,h:number,style:number,religious:boolean,clocked=true){
     frame.identity();
     const c=style===3?stone:wall,t=y+h;
     box(x,y+h/2,z,a,h,a,c,style===3?2:0);
     for(const q of [.69,.936,1])box(x,y+h*q,z,a*1.079,a*.052,a*1.079,style===1?shade:stone,2);
     for(let i=0;i<4;i++){
       around(x,y,z,a,a,i);
       const n=style===3?3:style===2?1:2;
       for(let j=0;j<n;j++)arch(a*.666*((j+.5)/n-.5),h*.729,a*.507/n,h*.172,style===3?stone:light,'#303333');
       if(bell&&!i)arch(0,.01,1.42,2.72,ash,wood,true);
       if(bell)box(0,.242,.006,a+.018,.484,.021,stone,2);
       if(clocked&&style!==3)clock(.532*h,Math.min(a*.31,h*.112));
       if(mid&&style===3)for(const q of [.29,.47,.64]){
         box(0,h*q,.054,a,.135,.11,stone,2);
         if(near)for(let j=0;j<7;j++)box(a*(j-3)/8,h*q-.126,.093,.109,.164,.143,ash,2);
       }
       if(near)for(const k of [-1,1])box(k*a*.461,h*.83,.053,.126,h*.235,.12,light,0);
     }
     frame.identity();
     let end=t;
     if(style===1){
       hipCap(x,t,z,a*1.23,a*1.23,a*.295,green,5);
       const levels=[[.17,.33],[.34,.479],[.63,.546],[.87,.435],[1.106,.182],[1.372,.041]];
       for(let j=1;j<levels.length;j++){
         const [p,u]=levels[j-1]! as [number,number],[q,v]=levels[j]! as [number,number];
         round(x,t+a*(p+q)/2,z,u*a,v*a,a*(q-p),green,5,near?16:8);
       }
       end=t+1.372*a;
     }else if(style===2){
       gable(x,t,z,a,a,.673*a,.297,false,c);end=t+.673*a;
     }else{
       const r=a*(style===3?.812:1.74);
       hipCap(x,t,z,a*1.187,a*1.187,r,style===3?'#974d31':roof,style===3?3:roofId);
       end=t+r;
     }
     round(x,end,z,.058*a,.058*a,.113*a,brass,5,8);
     if(religious)cross(x,end,z,a*.332);
   }
   function canopy(x:number,y:number,z:number,a:number,depth:number,count:number,c=green){
     box(x,y,z+depth/2-.01,a,.159,depth+.02,c,5); // 2 cm into the wall: its back face is not the wall plane
     box(x,y-.135,z+depth-.039,a,.151,.125,iron,5);
     for(let j=0;j<count;j++){
       const u=x+a*((j+.5)/count-.5);
       box(u,y/2,z+depth*.79,.136,y,.136,iron,5);
       if(mid)for(const k of [-1,1])beam(u,y-.812,u+k*.91,y-.117,z+depth*.79,.087,iron,5);
     }
   }
   function balcony(x:number,y:number,len:number,depth:number,solid=false){
     box(x,y,depth/2,len,.153,depth,ash,2);
     box(x,y+.98,depth-.046,len,.076,.092,iron,5);
     for(const k of [-1,1])box(x+k*(len/2-.049),y+.52,depth*.5,.096,.898,depth-.072,shade,5);
     if(solid||!mid)box(x,y+.515,depth-.069,len,.875,.09,shade,5);
     else{
       const n=Math.ceil(len/(near?.17:.326));
       for(let j=0;j<n;j++)box(x+len*((j+.5)/n-.5),y+.519,depth-.051,.037,.913,.056,iron,5);
     }
   }
   if(industry){
     const mill=has('brickmill'),power=has('energy'),hallMetal=has('metalhall'),dock=has('logistics'),shop=has('workshop'),fuel=has('petrol'),reservoir=has('reservoir'),saw=has('sawmill'),parking=has('parking'),bunk=has('bunker'),garage=has('garage-small'),garden=has('garden'),boat=has('boathouse'),lift=has('lift');
     const zinc='#969e9d',slate='#404a4d',ochre='#d9ad57',mortar='#b5ab98',turf='#7a8e54';
     function gate(x:number,y:number,a:number,b:number,c:string,lites=true){
       box(x,y+b/2,.069,a,b,.117,c,5);
       if(!mid)return;
       // OSW: posts, ribs and lites set 5 mm clear of the leaf (GPT's touched its faces: z-fighting).
       for(const k of [-1,1])box(x+k*(a+.155)/2,y+b/2,.147,.144,b,.248,slate,5);
       box(x,y+b,.151,a+.291,.189,.26,slate,5);
       const count=Math.ceil(b/.498);
       if(near)for(let j=1;j<count;j++)box(x,y+b*j/count,.145,a,.026,.024,iron);
       if(lites)for(let j=0;j<4;j++){
         const u=x+a*((j+.5)/4-.5);
         box(u,y+b*.628,.157,a*.208,b*.141,.048,iron);
         face(u,y+b*.628,.187,a*.189,b*.112,glass,17);
       }
     }
     function slats(x:number,y:number,a:number,h:number,c:string,p=.39){
       if(!mid)return;
       const n=Math.ceil(a/(near?p:p*2));
       for(let j=0;j<n;j++)box(x+a*((j+.5)/n-.5),y,.017,.038,h,.049,c,5);
     }
     function timberRoof(){
       gable(0,H,0,w,d,R,.53,true,wood,1);
       if(near)for(const k of [-1,1])for(let j=0;j<10;j++){
         const u=-W+.46+j*(w-.92)/9;
         box(u,H+R/2+.193,k*D/2,.073,.054,Math.hypot(D,R),zinc,5,0,k*Math.atan(R/D));
       }
     }
     function vent(x:number,y:number,z:number,a:number){
       box(x,y+.441,z,a,.883,1.435,zinc,5);
       box(x,y+.917,z,a+.171,.126,1.572,iron,5);
       if(mid)for(let j=0;j<(near?7:3);j++)box(x,y+.145+j*(near?.098:.241),z+.728,a*.84,.045,.099,slate);
     }
     function island(x:number){
       box(x,.137,1.427,1.662,.274,6.568,mortar,2);
       box(x,H/2,1.427,.552,H,.588,shade,5);
       for(const k of [-1,1]){
         const z=1.427+k*1.79;
         box(x,.735,z,1.071,.967,.632,shade,5);
         box(x,1.569,z,1.148,.801,.671,light,5);
         box(x,2.024,z,1.257,.109,.741,shade);
         if(mid){
           box(x,1.633,z+.344,.784,.384,.029,iron);
           for(const t of [-1,1]){
             box(x+t*.641,1.187,z,.056,1.406,.066,iron);
             if(near){
               box(x+t*.594,1.433,z+.216,.082,.316,.1,redPump,5);
               box(x+t*.522,.481,z,.266,.064,.057,iron);
               box(x+t*.517,.593,z+1.093,.074,.774,.084,ochre,5);
             }
           }
         }
       }
     }
     const redPump='#9b452e';
     // OSW: our own redesigns of some industry forms (gpt/industry.ts) replace GPT's model.
     const tools:IndustryTools={box,face,beam,poly,put,round,at,around,gate,pane,cap,gable,hipCap,arch,canopy,balcony,slats,timberRoof,vent,clock,cross,rand,pots,rail,
       getFrame:()=>frame,setFrame:(m:T.Matrix4)=>{frame=m},near,mid,lod,props,
       c:{wall,shade,wood,stone,roof,white,dark,metal,brick,zinc,slate,ochre,mortar,turf,iron,light,green,ash,glass,brass,redPump},
       w,d,W,D,H,R,E,N,F,form,variant,roofId,has,geo:{unit,plane,post,bloom}};
     if(industryRedesign(spec.id,tools)){}
     else if(hallMetal||mill||dock||shop||power&&!form){
       const color=wall,mat=mill?19:power?2:5;
       box(0,H/2,0,w,H,d,color,mat);
       for(let i=0;i<4;i++){
         around(0,0,0,w,d,i);
         const a=i%2?d:w,n=i%2?Math.max(3,Math.round(a/4)):spec.bays,p=a/n;
         if(!mill&&!power&&!shop)slats(0,H/2,a,H,zinc,.387);
         if(!i&&dock)box(0,.59,.215,a,1.18,.672,ash,2);
         for(let j=0;j<n;j++){
           const x=a*((j+.5)/n-.5);
           if(mill||power){
             if(!i&&j===Math.floor(n/2))gate(x,.021,p*.752,H*.666,shade);
             else if(power)arch(x,1.136,p*.618,H*.722,ash,'#52717a');
             else{
               pane(x,H*.494,p*.723,H*.629,'wide',shade);
               if(mid){
                 box(x,H*.817,.122,p*.861,.182,.289,mortar,2);
                 for(let s=0;s<(near?5:2);s++)box(x,H*.222+s*(near?.107:.282)*H,.099,p*.721,.041,.051,iron);
               }
             }
             box(x-p/2+.089,H/2,.129,.321,H,.278,color,mat);
           }else if(dock){
             if(!i&&j<n-1){
               box(x,2.838,.235,3.681,3.856,.516,'#343b3e',5);
               if(mid)for(const k of [-1,1]){
                 box(x+k*1.641,2.949,.575,.36,3.45,.398,slate);
                 box(x+k*1.514,.643,.778,.185,1.281,.169,ochre,5);
               }
               const prev=frame.clone();frame.multiply(new T.Matrix4().makeTranslation(0,0,.513));
               gate(x,1.193,2.765,3.196,'#98a2a2');frame=prev;
             }
             if(i||j<n-1)pane(x,H-.991,p*.886,.828,'wide',shade);
           }else if(shop){
             if(!i&&j<3)gate(x,.035,p*.807,H*.805,shade);
             else pane(x,1.91,p*.843,2.145,'wide',shade);
           }else{
             if(!i&&(j===1||j===3))gate(x,.026,p*.794,4.73,shade);
             else if(!i&&j===4)pane(x,1.314,1.293,2.49,'door');
             pane(x,H-1.442,p*.88,1.302,'wide',shade);
           }
         }
         box(0,H-.186,.088,a+.186,.272,.248,mill?mortar:shade,mill?2:5);
       }
       frame.identity();
       if(mill){
         for(let j=0;j<4;j++){
           const x=-W+j*w/4,u=x+w/4;
           poly([[x,H,-D],[x,H,D],[u,H+R,D],[u,H+R,-D]],roof,5);
           box(u-.041,H+R/2,0,.089,R,d,glass,17);
           for(const k of [-1,1]){
             poly([[x,H,k*D],[u,H,k*D],[u,H+R,k*D]],color,19);
             if(mid)beam(x,H,u,H+R,k*D,.177,iron,5);
           }
           if(mid)for(let m=0;m<=12;m++)box(u,H+R/2,-D+m*d/12,.105,R,.083,iron);
         }
         round(-W+1.625,8.249,-D+1.5,1.119,.642,16.498,color,19);
         for(const y of [15.81,16.49])round(-W+1.625,y,-D+1.5,.792,.792,.213,dark,2);
       }else if(dock||shop){
         cap(0,H,0,w,d,shade);
         vent(-W*.416,H,0,2.843);
         if(dock){
           const x=W-w/12;
           box(x,2.228,D+1.172,w/6,4.456,2.469,shade,5);
           at(x,0,D+2.431);pane(-1.33,1.343,1.28,2.528,'door',ash);pane(.858,2.129,2.435,1.551,'wide',light);
           frame.identity();
           box(0,5.127,D+1.32,w+.186,.211,2.826,shade,5);
           box(x-1.331,.109,D+2.72,1.75,.218,.416,stone,2);
         }else box(W-w/8,3.26,D+.741,w/4,.137,1.651,shade,5);
       }else if(power){
         gable(0,H,0,w,d,R,.57,true,wall,2);
         box(0,1.324,-D-.151,w*.41,2.648,1.161,ash,2);
       }else timberRoof();
     }else if(fuel){
       box(0,.047,0,w,.094,d,'#958e81',2);
       const z=-D+1.799;
       box(0,1.678,z,w*.68,3.356,3.577,wall,0);
       box(0,3.448,z,w*.709,.307,3.865,shade,5);
       at(0,0,z+1.805);
       for(let j=-2;j<=2;j++)pane(j*w*.133,1.548,w*.124,2.677,'wide',iron);
       frame.identity();
       for(const k of [-1,1])island(k*w*.217);
       box(0,H,1.427,w,.544,d*.632,light,5);
       box(0,H+.112,1.427,w+.085,.324,d*.632+.092,shade,5);
       if(near)for(const k of [-1,1])for(let j=-1;j<=1;j++)box(j*w*.288,H-.292,1.427+k*2.016,1.414,.056,.617,white);
     }else if(power){
       box(0,.12,0,w,.241,d,stone,2);
       box(-W*.67,2.26,0,w*.3,4.52,d*.889,wall,0);
       cap(-W*.67,4.52,0,w*.3,d*.889,shade);
       at(-W*.67,0,d*.445);
       gate(0,.233,2.631,2.823,shade,false);
       frame.identity();
       for(const k of [-1,1]){
         const z=k*d*.21;
         box(2.91,1.437,z,5.41,2.459,2.855,shade,5);
         if(mid)for(let j=0;j<(near?17:8);j++)box(.416+j*(near?.31:.71),1.379,z,.105,2.109,3.483,zinc,5);
         for(let j=0;j<3;j++){
           const x=1.162+j*1.717;
           round(x,3.26,z,.183,.147,1.317,dark,0,8);
           if(near)for(let q=0;q<5;q++)round(x,2.914+q*.2,z,.269,.242,.075,iron,5,8);
         }
       }
       for(const k of [-1,1]){
         box(2.944,H,k*D*.802,w*.602,.192,.226,iron,5);
         for(const q of [-1,1])box(2.944+q*w*.291,H/2,k*D*.802,.292,H,.291,zinc,5);
       }
     }else if(reservoir||bunk&&!form){
       const rough=!reservoir,c=rough?wall:turf,id=rough?10:9;
       const a=W*.58,b=D*.55;
       box(0,H/2,0,2*a,H,2*b,wall,2);
       for(const k of [-1,1]){
         poly([[k*W,0,-D],[k*W,0,D],[k*a,H+.185,b],[k*a,H+.185,-b]],c,id);
         poly([[k*W,0,D],[k*1.632,0,D],[k*1.632,H+.185,b],[k*a,H+.185,b]],c,id);
         if(mid)box(k*1.609,H*.414,D*.744,.253,H*.823,D*.544,ash,2);
         if(near)for(let j=0;j<4;j++){
           const geo=new T.DodecahedronGeometry(1,0);
           const scale=rough?.68:.27;
           put(geo,k*(1.94+.34*j+.25*rand()),scale*(.756+.087*rand()),D*(.932+.042*rand()),scale*(.64+.53*rand()),scale,scale,rough?wall:stone,10);geo.dispose();
         }
       }
       poly([[-W,0,-D],[W,0,-D],[a,H+.185,-b],[-a,H+.185,-b]],c,id);
       box(0,H+.107,0,2*a,.184,2*b,c,id);
       box(0,H*.447,D*.76,3.121,H*.894,D*.489,wall,2);
       box(0,H*.909,D*.75,3.611,.207,D*.644,ash,2);
       at(0,0,D+.012);gate(0,.037,1.807,2.293,shade,false);frame.identity();
       if(reservoir)for(const k of [-1,1]){
         round(k*1.78,H+.684,0,.142,.14,1.082,zinc,5);
         round(k*1.78,H+1.221,0,.265,.186,.121,shade,5);
       }
     }else if(saw||garage&&form){
       const n=saw?5:2;
       box(0,.064,0,w,.128,d,ash,2);
       for(const k of [-1,1]){
         box(0,H-.105,k*(D-.139),w,.211,.265,wood,1);
         for(let j=0;j<=n;j++){
           const x=(w-.283)*(j/n-.5);
           box(x,H/2,k*(D-.132),.241,H,.253,wood,1);
           if(mid)for(const t of [-1,1])if(j+t>=0&&j+t<=n)beam(x,H-.995,x+t*.879,H-.171,k*(D-.153),.138,wood);
         }
       }
       box(0,H*.43,-D,w,H*.86,.131,wood,1);
       if(saw){
         timberRoof();
         for(const k of [-1,1])box(k*(W-.156),H-.133,0,.209,.267,d,wood,1);
         for(let j=0;j<3;j++)for(let k=0;k<5-j;k++){
           const x=-W*.619+.669*(k+j*.5-2);
           round(x,.47+j*.563,.15,.33,.335,d*.791,wood,1,near?12:8,Math.PI/2);
           if(mid)round(x,.47+j*.563,.155+d*.396,.291,.291,.03,'#d3ab71',1,10,Math.PI/2);
         }
         for(let j=0;j<(near?13:5);j++)box(W*.37,.22+j*(near?.161:.422),0,w*.379,near?.139:.398,d*.65,j%2?wood:'#bc925c',1);
       }else {
         gable(0,H,0,w,d,R,.323,false,wood,1);
         box(0,H-.045,0,w,.118,d,wood,1);
       }
     }else if(parking){
       const f=H/N;
       for(let j=0;j<=N;j++){
         const y=j*f;
         box(0,y+.109,0,w,.218,d,mortar,0);
         if(j===N)break;
         for(let i=0;i<4;i++){
           around(0,y,0,w,d,i);
           const len=i%2?d:w,n=i%2?4:6;
           for(let q=0;q<n;q++){
             const u=len*((q+.5)/n-.5),p=len/n;
             box(u-p/2+.126,f/2,-.136,.248,f,.271,ash,0);
             if(!j&&!i&&q===1)continue;
             box(u,.651,-.051,p,.893,.123,j%2?zinc:wall,5);
             if(mid)box(u,1.24,-.054,p,.067,.088,iron);
             if(near&&(q+j)%3===0)for(let m=-4;m<=4;m++)box(u+p*m/10,2.021,.014,.148,1.884,.159,shade,5);
           }
         }
         frame.identity();
       }
       box(W*.62,H*.538,D+.614,3.62,H*1.076,1.467,shade,5);
       at(W*.62,0,D+1.351);
       for(let j=0;j<N;j++)pane(0,j*f+1.512,2.938,2.453,'wide',ash);
       frame.identity();
     }else if(boat){
       for(const k of [-1,1]){
         box(k*(W-.177),H*.58,0,.266,H*.862,d,wood,1);
         box(k*(W+.286),.515,0,1.159,.204,d+1.77,wood,1);
         for(let j=0;j<5;j++)round(k*(W+.731),.652,(d+1.415)*(j/4-.5),.122,.122,1.304,dark,1,8);
         around(0,0,0,w,d,k>0?1:3);
         for(const q of [-1,0,1])pane(q*d*.316,2.292,1.404,.859,'plain',light);
         frame.identity();
       }
       box(0,H*.593,-D,w,H*.828,.156,wood,1);
       box(0,H-.312,D,w,.648,.193,wood,1);
       box(0,H-.069,0,w,.128,d,wood,1);
       gable(0,H,0,w,d,R,.65,false,wood,1);
       if(mid)for(const k of [-1,1])beam(k*(W-.199),H-1.687,k*(W-1.409),H-.505,D,.147,wood);
     }else if(lift){
       box(0,.29,0,w,.58,d,stone,2);
       box(0,H*.5,-D*.344,w,H,d*.656,form?wall:wood,form?5:1);
       for(const k of [-1,1]){
         box(k*(W-1.557),H/2,D*.656,3.114,H,d*.344,stone,2);
         box(k*(W-1.557),H*.772,D*.655,3.162,H*.444,d*.349,form?zinc:wood,form?5:1);
         around(0,0,0,w,d,k>0?1:3);
         for(let j=0;j<5;j++)pane(d*((j+.5)/5-.5),H*.777,d*.177,2.164,'wide',iron);
         frame.identity();
       }
       box(0,H-.642,D*.656,w,1.331,d*.354,shade,5);
       for(const k of [-1,1]){
         const x=k*W*.311,z=D*.704;
         box(x,6.024,z,.233,2.959,.242,iron,5);
         box(x,7.242,.655, .162,.194,d+.881,slate,5);
         box(x,2.775,z,2.655,2.802,2.787,shade,5);
         box(x,3.283,z,2.705,1.438,2.839,glass,17);
         box(x,4.272,z,2.829,.269,2.913,iron,5);
         box(x,1.311,z,2.483,.19,2.628,iron,5);
         if(mid)for(const t of [-1,1])box(x+t*.739,3.292,z+1.422,.066,1.478,.071,iron,5);
         if(near)for(const t of [-1,1])box(x+t*1.267,3.29,z+1.421,.077,1.481,.068,iron,5);
       }
       at(0,0,D+.068);
       for(const k of [-1,1]){
         pane(k*(W-1.557),H*.738,2.233,1.928,'wide',iron);
         pane(k*(W-1.557),1.872,1.323,2.572,'door',shade);
         box(k*(W-1.557),.314,.196,1.753,.628,.558,stone,2);
         if(mid)for(let j=0;j<3;j++)box(k*(W-1.557),.24-j*.081,.591+j*.226,1.756,.48-j*.162,.243,ash,2);
       }
       frame.identity();
       if(form)cap(0,H,0,w,d,shade);
       else gable(0,H,0,w,d,R,.69,false,wood,1);
     }else{
       const fallback=has('fallback'),timber=garden||bunk;
       box(0,H/2,0,w,H,d,timber?wood:wall,timber?1:0);
       box(0,.147,0,w+.029,.294,d+.029,stone,2);
       for(let i=0;i<4;i++){
         around(0,0,0,w,d,i);
         const a=i%2?d:w;
         if(!i&&garage){
           for(const k of [-1,1])gate(k*w*.249,.014,w*.417,2.256,shade);
         }else if(!i&&garden){
           if(form){
             gate(0,0,w*.614,2.048,wood,false);
             if(mid)for(const k of [-1,1])beam(k*w*.293,.174,0,1.956,.167,.076,dark);
           }else{
             pane(-w*.229,1.032,.914,1.992,'door',light);
             pane(w*.214,1.294,1.026,.848,'plain',light);
             if(near)pots(w*.214,.835,.194,1.071);
           }
         }else if(fallback||bunk){
           const n=i%2?2:3;
           for(let j=0;j<n;j++)for(let r=0;r<N;r++){
             const u=a*((j+.5)/n-.5);
             if(!i&&!r&&j===1)pane(u,1.135,1.146,2.192,'door',ash);
             else pane(u,r*H/N+1.524,1.012,1.192,bunk?'shutter':'plain',shade);
           }
         }else if(i%2)pane(0,H*.604,a*.407,.761,'plain',shade);
       }
       frame.identity();
       if(fallback&&form)cap(0,H,0,w,d,shade);
       else gable(0,H,0,w,d,R,bunk?.71:.344,fallback,timber?wood:wall,timber?1:0);
     }
     frame.identity();
   }else
   if(bell)belfry(0,0,0,w,H,form,true);
   else if(church||chapel||grave){
     const modernChurch=church&&form===3,baroque=church&&form===2;
     const a=church?w*.763:w,x=church?-.116*w:0;
     box(x,H/2,0,a,H,d,wall,grave||modernChurch?2:0);
     box(x,.296,0,a+.034,.592,d+.031,stone,2);
     for(let i=0;i<4;i++){
       around(x,0,0,a,d,i);
       if(i%2){
         const n=church?5:grave?3:2;
         for(let j=0;j<n;j++){
           const u=d*((j+.5)/n-.5);
           if(church&&i===1&&j===0)continue;
           if(modernChurch)pane(u,H*.541,.952,H*.697,'wide',iron);
           else arch(u,H*.254,Math.min(d/n*.42,H*.246),H*.548,baroque?shade:stone,'#536574');
           if(mid&&church&&!modernChurch)box(u-d/n*.49,H*.485,.159,.321,H*.97,.389,baroque?shade:light,0);
         }
       }else{
         if(i===0){
           arch(0,0,Math.min(a*.363,2.24),Math.min(H*.556,3.4),stone,wood,true);
           box(0,.086,.24,Math.min(a*.55,3.66),.172,.72,stone,2);
           if(near)box(0,.032,.729,Math.min(a*.61,3.97),.064,.313,stone,2);
         }
         const r=a*(grave?.089:.104);
         round(0,H*(grave?.842:.762),.075,r,r,.114,baroque?shade:stone,2,24,Math.PI/2);
         round(0,H*(grave?.842:.762),.158,r*.797,r*.797,.081,'#425462',-1,16,Math.PI/2);
         if(mid)for(let n=0;n<4;n++)box(0,H*(grave?.842:.762),.211,r*1.585,.057,.046,light,0,n*Math.PI/4);
         for(const k of [-1,1])box(k*(a*.5-.246),H/2,.064,.396,H,.2,baroque?shade:stone,0);
       }
       box(0,H-.134,.087,(i%2?d:a)+.19,.19,.221,baroque?shade:ash,0);
     }
     frame.identity();
     gable(x,H,0,a,d,R,.411,false,wall,modernChurch?2:0);
     if(church){
       if(modernChurch){
         box(W-1,7.33,D-1.61,1.92,14.66,1.138,ash,0);
         cross(W-1,14.62,D-1.61,2.08);
       }else belfry(W-1.587,0,D-1.134,4.09,14.23,form===0?0:form===1?3:1,true);
       if(baroque){
         for(const k of [-1,1]){
           box(x+k*a*.33,H*.519,D+.15,.291,H*1.035,.291,'#c59b67',0);
           round(x+k*a*.33,H+.49,D+.15,.232,.232,.87,light,0);
           round(x+k*a*.33,H+1.13,D+.15,.21,.016,.44,brass);
           if(mid)for(const y of [3.52,3.71])box(x,y,D+.205,3.385,.138,.252,'#c59b67',0);
         }
         box(x,H+.159,D+.141,a*.833,.246,.434,light,0);
         round(x,H+1.412,D+.157,.824,.824,.213,light,0,24,Math.PI/2);
         round(x,H+1.412,D+.279,.623,.623,.079,green,5,24,Math.PI/2);
         cross(x,H+R+.12,D,1.68);
       }
     }else if(chapel)belfry(0,H+R-.59,D-.815,1.035,1.881,0,true,false);
     else{
       gable(0,2.974,D+.71,4.88,1.963,.714,.253,false,wall,2);
       for(const k of [-1,1])box(k*2.139,1.487,D+1.507,.36,2.974,.365,stone,2);
       cross(0,H+R,D,1.535);
     }
   }else if(abbey){
     const depth=5.52;
     for(const k of [-1,1]){
       const z=k*(D-depth/2),x=k*(W-depth/2);
       box(0,H/2,z,w,H,depth,wall,0);
       hipCap(0,H,z,w+.55,depth+.719,R);
       box(x,H/2,0,depth,H-.021,d-2*depth,wall,0);
       gable(x,H-.021,0,depth,d-2*depth,R-.132,.29,false);
       for(const inside of [false,true]){
         const s=k*(inside?-1:1);
         around(0,0,z,w,depth,s>0?0:2);
         const n=inside?6:10;
         for(let j=0;j<n;j++){
           const u=(inside?w-2*depth:w)*((j+.5)/n-.5);
           arch(u,.08,1.782,3.33,stone,inside?'#45443a':'#556575');
           pane(u,5.917,1.183,1.732,'shutter');
         }
       }
       around(x,0,0,depth,d,k>0?1:3);
       for(let j=0;j<8;j++)for(const y of [2.17,5.94])pane(d*((j+.5)/8-.5),y,1.19,1.796);
       frame.identity();
     }
     belfry(-W+2.993,0,D-2.909,4.37,14,1,true);
   }else if(look){
     const n=5,f=H/n;
     for(let i=0;i<4;i++){
       around(0,0,0,w,d,i);
       const len=i%2?d:w;
       box(-len/2,H/2,0,.326,H,.326,wood,1);
       for(let j=0;j<n;j++){
         const y=j*f;
         for(const k of [-1,1])beam(k*(len/2-.126),y+.091,-k*(len/2-.126),y+f-.131,k*.059,.159,wood);
         box(0,y+.17,0,len,.238,.243,wood,1);
       }
       balcony(0,H,len+1.191,.61);
       box(-len*.45,H+1.317,0,.243,2.634,.243,wood,1);
     }
     frame.identity();
     for(let j=0;j<n;j++){
       const y=j*f,k=j%2?1:-1;
       box(k*(W-.654),y+.079,0,1.29,.158,d-.167,wood,1);
       beam(k*(W-1.18),y+.076,-k*(W-1.18),y+f+.076,k*.885,.261,wood);
       if(mid){
         const m=near?18:10;
         for(let t=0;t<m;t++)box(k*(W-1.18)*(1-2*(t+.5)/m),y+.135+f*(t+1)/m,k*.885,(w-2.32)/m,.109,1.465,wood,1);
         beam(k*(W-1.18),y+1.157,-k*(W-1.18),y+f+1.157,k*1.583,.072,iron);
       }
     }
     box(0,H-.057,0,w+1.174,.232,d+1.174,wood,1);
     hipCap(0,H+2.58,0,w+1.66,d+1.66,R);
   }else if(castle){
     const ruin=form===1,keep=form===2;
     if(!keep){
       for(let i=0;i<4;i++){
         around(0,0,0,w,d,i);
         const len=i%2?d:w,n=Math.round(len/1.36);
         for(let j=0;j<n;j++){
           const u=len*((j+.5)/n-.5),h=ruin?2.43+1.41*(1+Math.sin(j*.938+i))+((j*13)%5)*.216:5.55;
           box(u,h/2,-.469,len/n,h,.938,wall,2);
           if(mid&&j%2===0)box(u,h+.381,-.469,len/n,.762,.938,wall,2);
         }
         if(!i&&!ruin)arch(0,.01,3.452,4.449,ash,wood,true);
       }
       frame.identity();
     }
     const a=keep?w:6.471,x=keep?0:-W+a/2,z=keep?0:D-a/2;
     box(x,H/2,z,a,H,a,wall,2);
     for(let i=0;i<4;i++){
       around(x,0,z,a,a,i);
       for(let j=0;j<3;j++)for(const k of [-1,1])pane(k*a*.227,H*(j+.61)/3,.463,.994,'plain',ash);
       for(let n=0;n<4;n++)box(a*((n+.5)/4-.5),H+.421,-.263,a*.129,.842,.578,wall,2);
       if(keep&&!i)arch(0,.014,1.953,3.154,stone,wood,true);
     }
     frame.identity();
     if(!ruin&&!keep){
       const a=w*.683,b=d*.476;
       box(W-a/2,H*.442,-D+b/2,a,H*.884,b,wall,2);
       hipCap(W-a/2,H*.884,-D+b/2,a+.626,b+.637,R);
       at(W-a/2,0,-D+b);
       for(let j=0;j<5;j++)pane(a*((j+.5)/5-.5),7.13,1.13,1.427,'shutter');
       frame.identity();
       round(W-1.947,4.545,D-1.974,2.419,2.419,9.09,wall,2);
       round(W-1.947,11.199,D-1.974,2.721,.031,4.219,roof,3);
     }
   }else{
     const a=fire?w-4:w,x=fire?-2:0,n=station?[5,7,11][form]!:refuge&&form?6:spec.bays;
     const f=H/N,city=station&&form===2;
     const baseTint=wall;
     box(x,.266,0,a+.033,.532,d+.032,stone,2);
     for(let row=0;row<N;row++){
       const y=row*f,timber=mount&&row>0,tint=timber?wood:grand&&!row?ash:baseTint;
       box(x,y+f/2,0,a,f,d,tint,timber?1:refuge||museum||grand&&!row?2:fire?5:0);
       for(let i=0;i<4;i++){
         const front=i===0,L=i%2?d:a,bays=i%2?Math.max(2,Math.round(d/3.52)):n,p=L/bays;
         around(x,y,0,a,d,i);
         if(sports){
           const pool=form===1;
           if(front){
             for(let j=0;j<bays;j++)pane(L*((j+.5)/bays-.5),1.769,p*.864,3.11,'wide',iron);
           }
           if(pool&&!front)for(let j=0;j<bays;j++)pane(L*((j+.5)/bays-.5),3.65,p*.899,6.19,'wide',shade);
           else for(let j=0;j<bays;j++)pane(L*((j+.5)/bays-.5),5.896,p*.907,1.749,'wide',shade);
           for(let j=0;j<=bays;j++)box(-L/2+p*j,3.778,.093,.192,7.556,.201,shade,5);
           continue;
         }
         if(museum){
           if(!row&&front)for(let j=0;j<4;j++)pane((j-1.5)*3.052,1.884,2.963,3.563,'wide',iron);
           if(row&&i%2)for(let j=0;j<bays;j++)pane(L*((j+.5)/bays-.5),2.807,p*.896,.871,'wide',iron);
           if(mid)for(let j=0;j<bays*2;j++)if(!(front&&!row&&Math.abs(-L/2+j*p*.5)<6.3))box(-L/2+j*p*.5,f/2,.021,.041,f,.044,ash,0);
           continue;
         }
         for(let j=0;j<bays;j++){
           const u=L*((j+.5)/bays-.5),central=j===Math.floor(bays/2);
           if(front&&(station||mount)&&!city&&central&&row===N-1){
             box(u,f*.56,.061,2.054,2.142,.165,light,0);
             continue;
           }
           if(front&&hospital&&(j===4||j===5))continue;
           if(front&&refuge&&!row&&j===bays/2-1)continue;
           if(front&&fire&&!row){
             box(u,1.907,.095,p*.883,3.769,.199,shade,5);
             if(mid)for(let m=0;m<4;m++){
               const v=u+p*.213*(m-1.5);
               face(v,2.435,.208,p*.181,1.01,'#6a848d',17);
               box(v+p*.106,1.931,.216,.041,3.711,.05,iron,5);
               if(near)box(v,1.338,.219,p*.147,.051,.042,ash,5);
             }
             continue;
           }
           if(front&&(hall||station||grand)&&!row){
             arch(u,.038,p*.664,f*.883,grand?light:ash,central?wood:'#435768',central);
             continue;
           }
           if(front&&!row&&central){
             pane(refuge?0:u,1.394,modern?2.281:1.662,2.715,modern?'wide':'door',modern?iron:ash);
             box(u,.079,.216,2.321,.158,.54,ash,2);
             continue;
           }
           if(hospital&&front&&(j===4||j===5))continue;
           if(modern){
             pane(u,f*.526,p*.876,f*.626,'wide',iron);
           }else{
             const shutters=refuge||inn||mount||school||station&&!city;
             const width=Math.min(p*(shutters?.421:.525),refuge?.92:1.604);
             pane(u,f*.528,width,f*(refuge?.381:.539),shutters?'shutter':'plain',grand?light:shade);
             if(front&&inn&&row>0&&near)pots(u,.791,.203,width+.068);
             if(front&&grand&&row>0&&row<4&&j%2===0)balcony(u,.631,p*.759,.658);
             if(mid&&grand)box(u,f*.838,.128,width+.482,.137,.256,light,0);
           }
         }
         if(hotel&&front&&row>0)balcony(0,.147,a-.435,1.574,variant%2===1);
         if(hall&&front&&row===1)balcony(0,.13,p*2.88,1.23);
         if(modern||mid){
           box(0,f-.139,.064,L+.161,.182,.167,modern?shade:light,modern?5:0);
           if(near&&!modern)box(0,f-.284,.083,L+.187,.074,.217,ash,2);
         }
       }
       frame.identity();
     }
     if(modern){
       if(sports&&form===2){
         const steps=near?28:mid?16:8;
         for(let j=0;j<steps;j++){
           const t=j*Math.PI/steps,T=(j+1)*Math.PI/steps;
           const u=W*Math.cos(t),v=H+R*Math.sin(t),U=W*Math.cos(T),V=H+R*Math.sin(T);
           poly([[u,v,-D],[u,v,D],[U,V,D],[U,V,-D]],roof,5);
           for(const k of [-1,1]){
             poly([[0,H,k*D],[u,v,k*D],[U,V,k*D]],wall,5);
             if(mid)beam(u,v,U,V,k*D,.146,shade,5);
           }
         }
       }else if(museum){
         for(let i=0;i<4;i++){
           const l=-W+i*w/4,r=l+w/4;
           poly([[l,H,-D],[l,H,D],[r,H+2.26,D],[r,H+2.26,-D]],roof,5);
           box(r-.052,H+1.128,0,.104,2.263,d,glass,17);
           for(const k of [-1,1])poly([[l,H,k*D],[r,H,k*D],[r,H+2.26,k*D]],wall,2);
           if(mid)for(let j=0;j<8;j++)box(r,H+1.134,-D+d*j/8,.129,2.268,.091,iron,5);
         }
       }else cap(x,H,0,a,d);
       if(hotel||hospital){
         box(0,H+1.324,0,a*.582,2.544,d*.634,glass,17);
         cap(0,H+2.556,0,a*.592,d*.644,shade);
         if(mid)for(let j=0;j<10;j++)box(a*.058*(j-4.5),H+1.29,d*.317,.083,2.46,.104,iron);
       }
       if(hospital){
         box(0,H*.526,D+.396,5.863,H*1.052,.864,shade,5);
         at(0,0,D+.832);
         for(let j=1;j<N;j++)pane(0,f*(j+.53),4.981,f*.869,'wide',light);
         for(const k of [-1,1]){
           pane(k*1.141,1.426,2.112,2.669,'wide',light);
           box(.181*k,1.115,.175,.043,.628,.081,brass,5);
         }
         frame.identity();
       }
       if(fire){
         box(W-2,7.52,0,4,15.04,4,shade,5);
         cap(W-2,15.04,0,4,4,iron);
         for(let k=0;k<5;k++)box(W-2,8.77+k*1.184,2.016,2.41,.563,.094,glass,17);
       }else canopy(0,3.091,D,Math.min(a*.629,13.244),2.383,4,shade);
     }else{
       if(grand){
         hipCap(0,H,0,w+.622,d+.65,R);
         for(const k of [-1,1]){
           const u=k*(W-3.153);
           box(u,H+1.073,0,6.37,2.333,d+.547,wall,0);
           hipCap(u,H+2.25,0,6.983,d+1.141,3.447);
           at(u,H,D+.283);
           for(const s of [-1,1])pane(s*1.349,1.16,1.353,1.461,'plain',light);
           frame.identity();
         }
         canopy(0,3.189,D,10,2.779,4);
       }else{
         gable(0,H,0,w,d,R,mount?1.232:.652,true,mount?wood:baseTint,mount?1:refuge?2:0);
       }
       if(refuge){
         at(0,0,D);
         box(0,H-.447,.043,a,.267,.107,wood,1);
         if(!form){
           box(0,2.854,.629,2.956,.134,1.597,shade,5);
           for(const k of [-1,1])beam(k*1.267,2.04,k*1.267,2.832,1.092,.107,wood);
         }else balcony(0,f+.126,a*.676,1.19,true);
         frame.identity();
       }
       if(inn||refuge||postOffice){
         box(-W*.42,H+R*.5,-.946,.627,R+1.46,.723,ash,2);
         box(-W*.42,H+R+.78,-.946,.818,.161,.923,iron,5);
       }
       if(station||mount){
         box(0,.117,D+1.35,w+3,.234,3.042,stone,2);
         canopy(0,3.11,D,w+1.768,2.692,6,green);
         if(city){
           box(0,H+1.154,D-1.048,7.592,2.417,3.431,wall,0);
           hipCap(0,H+2.361,D-1.048,8,3.928,2.104);
         }
         at(0,0,D+(city?.695:.148));
         clock(city?H+1.178:H-f*.44,city?.978:.752);
         frame.identity();
       }
       if(inn){
         canopy(0,2.831,D,w*.792,1.847,4,shade);
         box(W*.828,3.657,D+.744,.081,.096,1.787,iron);
         box(W*.828,3.173,D+1.199,.154,.816,.791,shade,1);
         if(near)box(W*.828+.082,3.165,D+1.199,.046,.386,.386,brass,5,0,.785);
       }
       if(postOffice){
         canopy(0,2.963,D,5.992,1.345,2,'#d49b32');
         for(let j=0;j<3;j++)box(1.371+j*.367,1.185,D+.107,.312,.149,.107,brass,5);
       }
       if(school&&mid){
         at(0,0,D);
         for(const k of [-1,1])box(k*2.392,H/2,.093,.266,H,.321,ash,2);
         box(0,2.924,.413,4.991,.237,1.012,ash,2);
         frame.identity();
       }
       if(hall||school)belfry(0,H+R-1.431,0,2.756,4.137,hall?1:0,false);
     }
   }
   frame.identity();
 }else{
 if(farm){
   const home=has('home'),hay=has('hay'),hut=has('hut'),spy=has('spycher'),stable=has('stable'),alp=has('alp'),loose=has('loose'),shed=has('machines'),dairy=has('cheese');
   const steel=has('glass')?shade:'#838983',iron='#444945',lime='#eee4cb',base=wall;
   const top=H+R;
   // Helpers work in a local wall frame with positive z facing outside.
   function side(i:number){
     frame.makeRotationY(i*Math.PI/2).multiply(new T.Matrix4().makeTranslation(0,0,i%2?W:D));
   }
   function timberPanel(x:number,y:number,a:number,b:number,slatted=false){
     if(!slatted||!mid)box(x,y+b/2,-.094,a,b,.179,wood,1);
     else{
       // Backing 0.2 m short of each corner: it ends inside the neighbouring wall's backing instead
       // of piercing its slats (their side faces lay in this plane: z-fighting).
       box(x,y+b/2,-.204,Math.max(a-.4,.1),b,.026,'#32251d');
       const n=Math.ceil(a/(near?.211:.323));
       for(let j=0;j<n;j++)box(x-a/2+(j+.5)*a/n,y+b/2,-.063,a/n-.033,b,.11,j%5===1?dark:wood,1);
     }
     if(mid)for(const k of [0,b-.135])box(x,y+k+.067,.033,a,.135,.125,dark,1);
   }
   function gate(x:number,y:number,a:number,b:number,slide=false){
     box(x,y+b/2,.061,a,b,.132,slide?shade:wood,1);
     if(!mid)return;
     for(const k of [-1,1]){
       box(x+k*a/2,y+b*.5,.143,.113,b,.155,dark,1);
       if(near){
         const u=x+k*a*.25;
         for(let j=-2;j<=2;j++)box(u+j*a*.098,y+b/2,.136,.013,b,.022,dark);
         beam(x+k*(a*.5-.088),y+.203,x+k*.065,y+b-.203,.163,.085,dark);
         box(x+k*.096,y+b*.44,.2,.048,.264,.076,iron,5);
       }
     }
     box(x,y+b/2,.157,.065,b,.116,dark,1);
     for(const h of [.16,b-.16])box(x,y+h,.161,a,.124,.093,dark,1);
     box(x,y+b+.074,.14,a+.35,.138,.199,dark,1);
     if(slide)box(x,y+b+.246,.195,a*1.36,.085,.098,iron,5);
   }
   function window(x:number,y:number,a:number,b:number,shutter=false){
     face(x,y,.024,a,b,'#ced2c9',dairy?12:11);
     if(!mid)return;
     for(const k of [-1,1]){
       box(x+k*(a+.082)/2,y,.041,.089,b,.107,shutter?lime:dark,1);
       box(x,y+k*(b+.086)/2,.047,a+.171,.092,.145,shutter?lime:dark,1);
       if(shutter)box(x+k*(a*.71+.112),y,.074,a*.408,b,.091,shade,14);
     }
     if(near)box(x,y-b/2-.065,.09,a+.28,.093,.252,stone,2);
   }
   function steps(x:number,y:number,n:number,z:number,a:number){
     for(let i=0;i<n;i++)box(x,y-(i+.5)*y/n,z+i*.257,a,y/n,.27,wood,1);
   }
   function logs(a:number,y:number,b:number){
     box(0,y+b/2,-.093,a,b,.175,wood,1);
     if(mid){
       const n=Math.ceil(b/.234);
       for(let j=0;j<n;j++){
         const h=y+(j+.5)*b/n;
         face(0,h,.001,a,.018,dark,-1);
         for(const k of [-1,1])box(k*(a/2-.102),h,.072,.173,b/n-.022,.271,j%2?dark:wood,1);
       }
     }
   }
   if(has('silo')){
     if(bunker){
       box(0,.11,0,w,.22,d,base,0);
       for(const k of [-1,0,1]){
         box(k*(W-.134),H/2,0,.268,H,d,wall,0);
         if(mid)for(let j=0;j<7;j++)box(k*(W-.134),H*.47,-D+(j+.5)*d/7,.376,H*.94,.173,stone,2);
       }
       box(0,H*.5,-D+.133,w,H,.266,stone,0);
       box(-W/2,.865,-.87,W-.43,1.31,d-2.36,'#b9a264',9);
       box(-W/2,1.54,-.87,W-.4,.076,d-2.36,'#425348',5);
       if(near)for(let j=0;j<8;j++)for(const x of [-.73,-.27]){
         const tire=new T.TorusGeometry(.284,.094,5,12);
         put(tire,x*W,1.64,-D+1+j*(d-3.25)/8,1,1,1,'#343632',-1,Math.PI/2);tire.dispose();
       }
     }else{
       const n=near?40:mid?24:12;
       function drum(y:number,b:number,u:number,v:number,c:string,l:number){
         const g=new T.CylinderGeometry(u,v,1,n);
         put(g,0,y,0,W,b,D,c,l);g.dispose();
       }
       drum(.265,.53,1.04,1.04,stone,2);
       drum(H/2+.22,H-.42,1,1,wall,5);
       drum(H+R/2,R,.082,1.054,roof,5);
       drum(top+.061,.162,.13,.13,iron,5);
       if(mid){
         const m=near?16:8;
         for(let j=1;j<=m;j++)drum(.44+(H-.44)*j/m,.047,1.014,1.014,iron,5);
         for(const x of [-.28,.28])box(x,H*.51,D+.164,.064,H*1.02,.074,steel,5);
         const rungs=near?42:20;
         for(let j=1;j<=rungs;j++)box(0,H*j/rungs,D+.173,.596,.039,.06,steel,5);
         if(near)for(let j=1;j<10;j++)for(const x of [-.28,.28])box(x,H*j/10,D+.064,.068,.067,.276,iron,5);
         box(W+.135,H/2,0,.223,H,.22,shade,5);
         beam(W+.135,H-.067,.32,top-.18,0,.203,shade,5);
       }
     }
   }else if(has('glass')){
     const a=w/4,segments=tunnel?(near?20:mid?12:6):2;
     const ribs=near?14:mid?7:2;
     for(const x of [-a,a]){
       const arcPoint=(j:number)=>{
         const t=Math.PI*j/segments;
         return [x-a*Math.cos(t),H+R*Math.sin(t)] as const;
       };
       const tint=wall;
       for(let j=0;j<segments;j++){
         const [u,y]=arcPoint(j),[v,Y]=arcPoint(j+1);
         poly([[u,y,-D],[u,y,D],[v,Y,D],[v,Y,-D]],tint,tunnel?0:18);
         for(const k of [-1,1])poly([[x,H,k*D],[v,Y,k*D],[u,y,k*D]],tint,tunnel?0:18);
         for(let m=0;m<=ribs;m++)beam(u,y,v,Y,-D+m*d/ribs,.059,steel,5);
         if(near&&!tunnel)for(let s=1;s<3;s++)box(u+(v-u)*s/3,y+(Y-y)*s/3,0,.044,.061,d,steel,5);
       }
       for(const k of [-1,1]){
         box(x,H/2,k*(D-.04),W-.03,H,.082,tint,tunnel?0:18);
         if(!tunnel){
           box(x,H/2,k*D,W,.056,.088,steel,5);
           for(let n=x>0?-2:-3;n<=3;n++)box(x+n*a/3,H/2,k*D,.071,H,.108,steel,5);
         }
         box(x,H,k*D,W,.085,.117,steel,5);
       }
       const h=Math.min(2.18,top-.43);
       box(x,h/2,D+.065,1.48,h,.058,'#829f99',17);
       for(const u of [-.749,0,.749])box(x+u,h/2,D+.116,.071,h,.085,shade,5);
       box(x,h,D+.11,1.62,.103,.099,shade,5);
     }
     for(const k of [-1,1]){
       box(k*(W-.04),H/2,0,.076,H,d,wall,tunnel?0:18);
       box(k*W,.085,0,.123,.17,d,stone,2);
       for(let j=0;j<=ribs;j++)box(k*W,H*.5,-D+j*d/ribs,.092,H,.076,steel,5);
     }
   }else{
     if(hay||spy){
       const lift=spy?.885:.469;
       for(const k of [-1,0,1])for(const j of [-1,1]){
         const x=k*(W-.44),z=j*(D-.48);
         box(x,lift/2,z,.54,lift,.54,stone,2);
         if(spy)box(x,lift-.09,z,.83,.18,.83,'#b6ae9e',2);
       }
       box(0,lift+.042,0,w+.094,.15,d+.094,dark,1);
     }else if(shed||loose){
       box(0,.091,0,w,.182,d,stone,2);
       box(0,H-.067,0,w,.121,d,dark,1);
     }else box(0,H*.5,0,w-.262,H,d-.262,base,2);
     for(let i=0;i<4;i++){
       side(i);
       const front=i===0,s=i%2?d:w,L=s/2;
       function wallPanel(x:number,y:number,len:number,h:number,t=base,id=2){box(x,y+h/2,-.087,len,h,.174,t,id)}
       if(home){
         const living=i===1?0:i===3?s:s*.482;
         const x=i===2?L-living/2:-L+living/2;
         if(living){
           wallPanel(x,0,living,H,wall,0);
           box(x,.231,.032,living,.462,.12,stone,2);
           if(mid)box(x,H*.5,.054,living,.149,.136,wood,1);
           for(let j=0;j<4;j++){
             const u=x+living*((j+.5)/4-.5);
             if(front&&j===2)gate(u,.09,1.14,2.179);
             else window(u,1.478,.887,1.227,true);
             window(u,4.233,.9,1.237,true);
             if(near&&front&&j%2===0)pots(u,3.572,.187,1.045);
           }
         }
         if(living<s){
           const len=s-living,u=i===2?-L+len/2:L-len/2;
           wallPanel(u,0,len,1.155,stone);
           timberPanel(u,1.155,len,H-1.155,true);
           if(front){gate(u-len*.166,.014,3.91,4.22,true);gate(u+len*.287,.04,2.42,2.26)}
           else for(const k of [-1,0,1])window(u+k*len*.31,.64,1.02,.5);
         }
       }else if(stable){
         wallPanel(0,0,s,2.235);
         timberPanel(0,2.235,s,H-2.235,true);
         if(front){
           gate(0,.025,2.82,2.042);
           gate(0,2.59,2.489,2.213,true);
           for(const k of [-1,1])window(k*L*.624,1.32,1.12,.69);
         }else for(let j=0;j<5;j++)window(s*((j+.5)/5-.5),1.363,1.175,.686);
         if(mid)for(let j=0;j<=4;j++)if(!front||j!==2)box(-L+s*j/4,3.711,.011,.178,2.991,.168,dark,1);
       }else if(hay){
         timberPanel(0,.52,s,H-.52,true);
         if(front)gate(0,.56,2.173,2.23);
         else if(mid)for(const k of [-1,1])beam(k*L,.661,0,H-.114,.075,.153,wood);
       }else if(hut||spy){
         const y=spy?.93:2.07;
         if(hut)wallPanel(0,0,s,y);
         logs(s,y,H-y);
         if(front){
           if(hut){
             gate(-1.49,.011,1.09,1.867);
             window(1.466,1.064,.816,.715);
             window(-1.913,3.305,.824,.892,true);window(1.913,3.305,.824,.892,true);
             gate(0,y+.04,.97,1.93);
             rail(0,y,.55,s*.913);
           }else{
             for(const k of [-1,1]){
               gate(k*s*.212,1.012,1.294,1.764);
               gate(k*s*.212,3.174,1.231,1.671);
               steps(k*s*.212,.966,5,.178,1.289);
             }
             rail(0,3.046,.55,s+.15);
             if(mid){
               face(0,2.837,.038,s,.174,'#c99b66',15);
               for(const k of [-1,1]){
                 box(k*(L-.076),4.236,1,.135,2.46,.144,wood,1);
                 box(k*(L-.076),5.237,.51,.17,.19,1.26,dark,1);
                 box(k*(L-.076),2.688,.49,.157,.139,1.26,dark,1,0,-.631);
               }
             }
           }
         }else if(hut)for(const k of [-1,1])window(k*s*.245,3.31,.821,.919,true);
         else for(const k of [-1,1])for(const h of [1.99,4.196])face(k*s*.235,h,.007,.186,.441,'#31251d',-1);
       }else if(alp){
         wallPanel(0,0,s,H);
         if(front){
           gate(-L*.48,.01,1.176,2.033);gate(L*.49,.01,3.556,2.227,true);
           for(const u of [-.79,-.183,.093])window(u*L,1.461,.958,.885,true);
         }else for(const k of [-1,1])window(k*L*.511,1.52,.841,.668);
       }else if(dairy){
         wallPanel(0,0,s,H,wall,0);
         box(0,.39,.018,s,.78,.11,'#999e91',2);
         for(let j=0;j<(i%2?3:4);j++){
           const n=i%2?3:4,x=s*((j+.5)/n-.5);
           if(front&&j===2)gate(x,.701,1.528,2.026);
           else window(x,1.803,1.752,1.602);
           window(x,4.555,1.102,1.319,true);
         }
         box(0,3.124,.061,s,.191,.158,shade,1);
         if(front){
           box(0,.352,.886,w*.762,.704,1.85,stone,2);
           box(0,2.981,1.023,w*.801,.149,2.25,shade,5,0,.126);
           for(const k of [-1,1])box(k*w*.352,1.788,1.641,.128,2.206,.128,wood,1);
           if(mid)for(let n=0;n<4;n++){
             const x=-3.886+n*.545;
             put(post,x,1.033,1.061,.405,.653,.405,'#b8bebd',5);
             put(post,x,1.392,1.061,.264,.115,.264,steel,5);
             put(post,x,1.467,1.061,.321,.052,.321,'#c7c9c4',5);
           }
           for(let j=0;j<3;j++)box(2.021,.264-j*.088,1.935+j*.275,1.913,.528-j*.176,.288,stone,2);
         }
       }else if(loose||shed){
         const count=i%2?(loose?7:3):4;
         for(let j=0;j<=count;j++){
           if(loose&&i%2===0&&j===count/2)continue;
           box(s*(j/count-.5),H/2,-.062,.205,H,.208,wood,1);
         }
         if(loose&&i%2===0)for(const k of [-1,1])box(k*2.07,1.763,-.068,.161,3.526,.2,wood,1);
         if(shed){
           if(front){
             gate(-L+s/8,.132,s/4-.29,H-.641,true);
             box(0,H-.18,-.03,s,.35,.255,wood,1);
             if(mid)for(let j=1;j<=4;j++)beam(-L+j*s/4,H-1.23,-L+j*s/4-1.15,H-.16,-.03,.149,wood);
           }else{
             wallPanel(0,0,s,.92,stone);
             timberPanel(0,.92,s,H-.92);
             if(mid)for(let j=0;j<=count*4;j++)box(s*(j/(count*4)-.5),2.716,.035,.089,3.484,.105,dark,1);
           }
         }else{
           const gap=i%2?0:4.04;
           for(const k of [-1,1]){
             const x=k*(L+gap/2)/2,len=L-gap/2;
             wallPanel(x,0,len,.716,stone);
             for(const y of [.911,1.515,2.029])box(x,y,-.048,len,.085,.088,steel,5);
             if(near)for(let j=0;j<Math.floor(len/.7);j++)box(x-len/2+.3+j*.7,1.41,-.053,.05,1.321,.05,steel,5,-.201);
           }
           timberPanel(0,3.433,s,H-3.433,true);
         }
       }
     }
     frame.identity();
     if(long)frame.makeRotationY(Math.PI/2);
     const A=long?D:W,C=long?W:D,theta=Math.atan(R/A),fall=E*R/A;
     for(const k of [-1,1]){
       const z=k*C,tip=k*(C+E);
       box(k*(A+E)/2,H+(R-fall)/2+.061,0,Math.hypot(A+E,R+fall)+.08,.145,2*(C+E),roof,roofId,-k*theta);
       box(k*(A+E),H-fall,0,.137,.21,2*(C+E)+.05,dark,1);
       const masonry=alp||dairy||home&&k<0;
       poly([[-A,H,z],[A,H,z],[0,top,z]],masonry?wall:wood,masonry?(alp?2:0):1);
       if(mid){
         for(const u of [-1,1]){
           beam(u*(A+E),H-fall,0,top,tip,.158,dark);
           if(!masonry)beam(u*A*.57,H+.033,0,top-.065,z+k*.056,.119,dark);
         }
         box(0,H,z+k*.037,A*2,.139,.146,masonry?shade:dark,1);
         if(!masonry){
           box(0,H+R/2,z+k*.063,.144,R,.142,dark,1);
           if(near)for(let m=-5;m<=5;m++){
             const h=R*(1-Math.abs(m)/6);
             box(A*m/6,H+h/2,z+k*.04,.053,h,.071,wood,1); // 4.5 mm proud of the gable, clear of the king post
           }
         }
         if(masonry&&R>2.4&&k>0)face(0,H+.852,z+.025,.785,.853,'#c1c4c2',12);
       }
       if(near)for(let j=0;j<Math.ceil(C*2/.827);j++){
         const z0=-C+(j+.5)*2*C/Math.ceil(C*2/.827);
         box(k*(A+E*.48),H-fall*.48-.147,z0,Math.hypot(E,fall),.117,.115,wood,1,-k*theta);
       }
       if(mid&&cover==='metal')for(let j=0;j<Math.ceil(C*2/.79);j++){
         const z0=-C+(j+.5)*2*C/Math.ceil(C*2/.79);
         box(k*(A+E)/2,H+(R-fall)/2+.148,z0,Math.hypot(A+E,R+fall),.039,.045,steel,5,-k*theta);
       }
     }
     box(0,top+.144,0,.214,.114,2*(C+E)+.13,roof,roofId);
     frame.identity();
     if(loose){
       box(0,top+.221,0,.691,.472,d,iron,5);
       box(0,top+.504,0,1.331,.139,d+.47,roof,5);
       if(mid)for(let j=-5;j<=5;j++)box(0,top+.266,j*d/11,.746,.369,.087,wood,1);
     }
     if(home||alp||hut||dairy){
       const x=home?-W*.546:alp?-W*.377:-W*.31,y=top+.566,b=alp?.87:.607;
       box(x,(y+H)/2,-D*.22,b,y-H,b,alp?stone:lime,alp?2:0);
       box(x,y,-D*.22,b+.132,.106,b+.132,iron,5);
       box(x,y+.224,-D*.22,b*.692,.391,b*.692,steel,5);
       box(x,y+.444,-D*.22,b+.055,.103,b+.055,iron,5);
     }
   }
   frame.identity();
 }else{
 if(has('urban')){
   const classic=has('classic'),shop=has('shop'),arc=has('arcade'),glass='#75909b',ink=has('cube')||has('office')?shade:'#394249',ash='#c9c3b6';
   const stonework=arc?'#a5a38b':has('rustication')?'#cab299':white;
   function deck(x:number,y:number,len:number,kind:string){
     const iron=kind==='iron',solid=kind==='panel',depth=iron?.86:1.52;
     // OSW: slab and side panels reach 1 cm into the wall (their back faces lay in its plane).
     box(x,y,depth/2-.01,len,.17,depth+.02,ash,0);
     const tint=iron?'#383838':shade;
     for(const k of [-1,1])box(x+k*(len/2-.055),y+.54,depth/2-.025,.097,.99,depth-.03,solid?tint:ash,0);
     box(x,y+1.054,depth-.049,len,.078,.103,tint,5);
     if(solid||!mid)box(x,y+.547,depth-.053,len,.894,.083,tint,5);
     else{
       const n=Math.ceil(len/(near?.153:.325));
       for(let i=0;i<n;i++)box(x-len/2+(i+.5)*len/n,y+.54,depth-.069,.036,.969,.047,tint);
       if(near&&iron)for(let i=0;i<4;i++)box(x+len*((i+.5)/4-.5),y+.535,depth-.032,.32,.32,.031,tint,-1,Math.PI/4);
     }
   }
   function oriel(x:number,y:number,num:number){
     const cap=y+num*F,t=has('arts')?wood:'#785033';
     for(let r=0;r<num;r++){
       const b=y+r*F;
       box(x,b+F/2,.529,2.04,F,1.09,t,1);
       for(const k of [-1,1]){
         const prev=frame.clone();
         frame.multiply(new T.Matrix4().makeTranslation(x+k*1.017,b,.52)).multiply(new T.Matrix4().makeRotationY(k*Math.PI/2));
         face(0,1.59,.012,.78,1.58,'#cdd0cc',12);
         frame=prev;
       }
       for(const k of [-1,0,1]){
         face(x+k*.632,b+1.59,1.082,.566,1.59,'#d2d1bc',12);
         if(near)box(x+k*.632,b+.42,1.09,.343,.343,.072,'#c48d54',1,Math.PI/4);
       }
       for(const h of [.079,.718,2.477])box(x,b+h,.555,2.2,.117,1.169,t,1);
     }
     for(const k of [-1,1])box(x+k*.736,y-.33,.46,.18,.21,1.16,t,1,0,-.636);
     for(const k of [-1,1]){
       if(k===1)poly([[x-k*1.21,cap,.01],[x+k*1.21,cap,.01],[x,cap+.694,.542]],'#54736b',5);
       poly([[x+k*1.21,cap,.01],[x+k*1.21,cap,1.24],[x,cap+.694,.542]],'#54736b',5);
     }
     poly([[x-1.21,cap,1.24],[x+1.21,cap,1.24],[x,cap+.694,.542]],'#54736b',5);
   }
   for(let row=0;row<N;row++){
     frame.identity();
     const base=row*F,cut=arc&&!row?2.49:has('cube')&&!row?1.64:0;
     const mat=has('market')?5:has('resort')?(row>0?1:2):0;
     const tint=has('resort')?(row>0?wood:stone):has('rustication')&&row<2?stonework:wall;
     // OSW: terraced units have their own shades; keep the core 2 cm behind their wall sections.
     const core=has('terrace')?.4:.36;
     box(0,base+F/2,-cut/2,w-core,F,d-cut-core,tint,mat);
     if(!row)box(0,.076,-cut/2,w+.055,.152,d-cut+.055,stone,2);
     if(row===1&&has('cube'))box(0,F-.072,D-.81,w+.025,.182,1.79,ash,0);
     for(let side=0;side<4;side++){
       const front=side===0,flank=side%2===1,len=flank?d-cut:w,L=len/2,Z=flank?W:D-cut/2;
       frame.makeTranslation(0,0,-cut/2).multiply(new T.Matrix4().makeRotationY(side*Math.PI/2)).multiply(new T.Matrix4().makeTranslation(0,base,Z));
       const n=flank?Math.max(2,Math.round(len/(has('office')?2.65:3.42))):spec.bays,p=len/n;
       // OSW: terraced houses read as four homes: each unit's facade gets its own shade.
       const unitOf=(x:number)=>{
         const wx=side===0?x:side===2?-x:side===1?W:-W;
         return Math.min(3,Math.max(0,Math.floor((wx+W)/(w/4))));
       };
       const unitTint=(x:number)=>{
         if(!has('terrace'))return tint;
         const unit=unitOf(x);
         return '#'+new T.Color(tint).offsetHSL([0,.012,-.008,.02][unit]!,[0,.03,-.02,.05][unit]!,[0,-.045,.035,-.02][unit]!).getHexString();
       };
       // Odd terrace units: wall sections 5 mm proud and 5 mm longer at each end, so where two
       // units meet their end faces no longer share a plane (z-fighting between the two shades).
       const section=(x:number,y:number,a:number,b:number)=>has('terrace')&&!flank&&unitOf(x)%2
         ?box(x,y+b/2,-.0875,a+.01,b,.185,unitTint(x),mat)
         :box(x,y+b/2,-.09,a,b,.18,unitTint(x),mat);
       for(let j=0;j<n;j++){
         const x=-L+(j+.5)*p,shopBay=shop&&front&&!row,garage=has('garage')&&front&&!row&&j===0;
         const door=front&&!row&&(has('terrace')?j%2===0:j===(shop?n-1:Math.floor(n/2)));
         const skip=front&&((has('bay')&&row>0&&row<3&&j===1)||(has('arts')&&row>0&&j===1));
         if(skip||(has('market')&&(!front||j===0||j===n-1))){
           section(x,0,p,F);
           if(mid&&has('market'))for(let k=0;k<10;k++)box(x+p*((k+.5)/10-.5),F/2,.018,.046,F,.041,'#939791',5);
           continue;
         }
         const ribbon=has('office')||shopBay||has('market')||has('retail');
         const large=has('modern')||has('resort')&&row>0;
         const shutters=(classic||has('shutters'))&&!door&&!shopBay;
         const a=garage?p*.9:door?(ribbon?1.94:1.142):ribbon?p*.93:large?p*.79:shutters?Math.min(1.37,p*.441):p*.625;
         const y=door||garage?0:shopBay||large||has('market')?.228:has('office')?.585:classic?.69:.819;
         const h=has('market')?3.18:garage?2.31:door?2.39:shopBay?2.22:large?2.253:classic?1.642:ribbon?1.81:1.326;
         const cy=y+h/2,z=near?-.153:.012;
         if(near){
           for(const k of [-1,1])section(x+k*(a+p)/4,0,(p-a)/2,F);
           section(x,0,a,y);section(x,y+h,a,F-y-h);
         }else section(x,0,p,F);
         const plain=door&&!ribbon;
         if(plain||garage){
           face(x,cy,z,a,h,garage?shade:wood,garage?5:13);
           if(garage&&mid)for(let k=1;k<9;k++)box(x,h*k/9,z+.013,a,.024,.021,dark);
           if(near&&plain)box(x+.35,1.11,z+.032,.042,.297,.043,metal);
         }else if(ribbon||large){
           const count=Math.max(2,Math.ceil(a/1.51));
           face(x,cy,z,a,h,has('office')?'#60818b':glass,17);
           if(mid)for(let k=1;k<count;k++)box(x+a*(k/count-.5),cy,z+.035,.057,h,.066,ink,5);
           if(near&&door){
             for(const k of [-1,1])box(x+k*.097,.994,.014,.029,.58,.037,'#c3bba9',5);
             box(x,.217,z+.031,a,.173,.074,ink,5);
           }
           if(near&&large&&!door){
             const sidePanel=a*.172;
             for(const k of [-1,1])box(x+k*(a-sidePanel)*.5,cy,z+.016,sidePanel,h,.024,'#9a9a8f',0);
           }
           if(mid&&ribbon)box(x,y+h*.77,z+.034,a,.056,.059,ink,5);
         }else face(x,cy,z,a,h,'#d0d8d5',classic?12:11);
         if(!mid)continue;
         const c=classic?stonework:large||ribbon?ink:white;
         const b=ribbon?.045:classic?.104:.069;
         for(const k of [-1,1]){
           box(x+k*(a+b)/2,cy,.028,b,h,.079,c,0);
           box(x,cy+k*(h+b)/2,.032,a+b*2,b,.107,c,0);
         }
         if(shutters)for(const k of [-1,1]){
           const leaf=Math.min(a*.45,(p-a-.268)/2);
           box(x+k*(a/2+.106+leaf/2),cy,.082,leaf-.006,h,.063,shade,14); // inner edge 5 mm clear of the stone jamb (was 1 mm), outer edge kept
         }
         if(near&&!door&&!ribbon&&!garage)box(x,y-.062,.08,a+.255,.09,.277,c,2);
         if(door){
           box(x,.079,.142,a+.291,.158,.508,stone,2);
           if(has('canopy')||has('office')||has('tower'))box(x,2.538,.628,a+.91,.132,1.44,shade,5);
           if(has('cube'))for(const k of [-1,1])box(x+k*(a/2+.46),F/2,.011,.71,F,.064,wood,1);
         }
         if(has('terrace')&&j%2===0)box(x-p/2+.047,F/2,.061,.127,F,.149,ash,0);
         if(has('rustication')){
           box(x,2.471,.106,a+.449,.135,.269,white,0);
           if(near)for(const k of [-1,1])box(x+k*a*.41,2.309,.091,.115,.232,.199,white,0);
         }
         if(front&&has('slab')&&j===Math.floor(n/2)&&row>0)box(x,cy,.023,.071,h,.097,white,0);
         if(has('tower')||has('office'))box(x-p/2+.065,F/2,.085,.126,F,.19,has('tower')?white:shade,5);
         if(front&&has('retail')&&!row&&!door){
           for(let k=0;k<9;k++)box(x+p*((k+.5)/9-.5),2.367,.64,p/9,.084,1.397,k%2?white:shade,-1,0,.285);
           box(x,2.149,1.294,p,.17,.07,shade);
         }
       }
       if(classic||has('office')||has('retail')||has('tower')){
         box(0,F-.125,.059,len+.103,.154,.169,classic?stonework:shade,classic?0:5);
         if(mid&&classic)box(0,F-.244,.042,len+.072,.046,.129,stonework,0);
       }
       if(mid&&has('rustication')&&row<2)for(const k of [-1,1])for(let m=0;m<6;m++)box(k*(L-.232),(m+.5)*F/6,.069,.464,F/6-.029,.16,white,2);
       if(has('market')){
         box(0,4.12,.058,len,.684,.184,shade,5);
         if(front){
           box(0,3.58,1.03,len+.19,.232,2.21,ink,5);
           for(const k of [-1,1])for(const t of [.41,.83])box(k*L*t,1.76,1.91,.156,3.52,.156,ink,5);
         }
       }
       if(front&&row>0){
         if(has('iron')&&row<4)for(const k of [-1,1])deck(k*2*p,0,p*.94,'iron');
         if(has('deck'))rail(p*.5,0,.55,3*p-.25);
         if(has('slab')||has('tower'))for(const k of [-1,1])deck(k*(L-p-.23),0,p*1.88,'panel');
         if(has('apart'))for(const k of [-1,1])deck(k*p*1.43+(row%2?.44:-.44),0,p*2.36,'open');
         if(has('resort'))rail(0,0,.55,len-.371);
       }
     }
   }
   frame.makeTranslation(0,0,D);
   if(has('bay'))oriel(0,F,2);
   if(has('arts'))oriel(-w/8,F,2);
   if(has('veranda')){
     deck(0,F,w*.59,'iron');
     for(const k of [-1,1])for(const m of [.12,.275])put(post,w*k*m,F*.5,.608,.263,F,.263,white,0);
     box(0,.112,.518,w*.622,.224,1.35,stone,2);
   }
   if(arc){
     box(0,.047,-1.191,w,.093,2.682,stone,2);
     const pitch=(w-.49)/3,r=(pitch-.47)/2,spring=F-r-.238;
     for(let i=0;i<4;i++)box(-W+.245+i*pitch,F/2,-.266,.49,F,.544,wall,0);
     for(let i=0;i<3;i++){
       const x=(i-1)*pitch,steps=mid?20:8;
       for(let j=0;j<steps;j++){
         const a=j*Math.PI/steps,b=(j+1)*Math.PI/steps;
         const u=x+r*Math.cos(a),v=spring+r*Math.sin(a),U=x+r*Math.cos(b),V=spring+r*Math.sin(b);
         for(const z of [0,-.53])poly([[u,v,z],[U,V,z],[U,F,z],[u,F,z]],wall,0);
         poly([[u,v,0],[U,V,0],[U,V,-.53],[u,v,-.53]],wall,0);
         if(mid)beam(u,v,U,V,.045,.142,stonework,2);
       }
     }
     box(0,F-.048,-1.215,w,.099,2.534,wall,0);
   }
   frame.identity();
 }else{
 if(has('raised')){
   for(const x of [-W+.54,0,W-.54])for(const z of [-D+.5,D-.5]){
     box(x,.23,z,.75,.46,.75,stone,2);box(x,.94,z,.39,1.06,.39,wood,1);
     put(post,x,B-.13,z,1.22,.21,1.22,'#b9afa1',2);
   }
   box(0,B+.07,0,w+.18,.19,d+.18,dark,1);
 }else if(old)box(0,.22,-.25,w+.1,.44,d-.41,stone,2);else box(0,.22,0,w+.1,.44,d+.1,stone,2);
 for(let row=0;row<N;row++)box(0,B+(row+.5)*F,0,w-embed*2,F,d-embed*2,floorTint(row),floorMat(row));
 const extra=variant&&rand()>.53?1:0;
 const floral=rand();
 for(let side=0;side<4;side++){
   frame.makeRotationY(side*Math.PI/2);
   const front=side===0,span=side%2?d:w,L=span/2,Z=side%2?W:D;
   frame.multiply(new T.Matrix4().makeTranslation(0,0,Z));
   if(old&&front){heritageFront();continue;}
   const bays=town?4:timber?(side%2?6:3):side%2?Math.max(2,Math.round(span/3.24)):spec.bays+(w>10&&!has('barn')&&!has('frame')?extra:0);
   const pitch=span/bays;
   for(let row=0;row<N;row++){
     const y=B+row*F,paint=floorTint(row),id=floorMat(row);
     const wallSection=(x:number,a:number,y0:number,b:number)=>{
       box(x,y0+b/2,-embed*.5,a,b,embed,paint,id);
     };
     // Subdivide seams by bay and clip them against the opening and trim.
     function seams(x:number,width:number,bottom:number,top:number){
       // OSW: log walls use the log material, whose joints replace these painted seams.
       if(!mid||(id as number)!==1)return;
       for(let n=1;n<12;n++){
         const h=n*F/12;
         const gap=h>=bottom-.14&&h<=top+.14?width+.22:0;
         const len=(pitch-gap)/2;
         if(!gap)face(x,y+h,.003,pitch,.014,'#603d27',-1);
         else if(len>0)for(const k of [-1,1])face(x+k*(pitch-len)/2,y+h,.003,len,.014,'#603d27',-1);
       }
     }
     for(let j=0;j<bays;j++){
       const x=(j+.5)*pitch-L;
      const entry=!fit?.wing&&(town?front&&row===0&&j===3:timber?side===1&&row===0&&j===2:front&&(has('stairs')?((row===0&&j===2)||(row===1&&j===0)):row===0&&j===(has('barn')?1:has('sgraffito')?1:Math.floor(bays/2))));
       if(timber&&(side%2===0?j===1:j===1||j===4)){
         wallSection(x,pitch,y,F);
         if(mid){
           const direction=(j===4?-1:1)*(row%2?-1:1);
           beam(x-direction*pitch*.39,y+.09,x+direction*pitch*.39,y+F-.09,.048,.139,wood);
           if(side%2===0)box(x,y+F*.51,.048,pitch,.122,.098,wood,1);
         }
         continue;
       }
       if(front&&has('barn')&&j>=bays-2){
         if(j===bays-2){
           box(L-pitch,y+F/2,.002,2*pitch,F,.12,wood,1);
           if(row===0){
             box(L-pitch,1.85,.13,pitch*1.58,3.7,.18,dark,1);
           }
         }
         continue;
       }
       if(front&&has('stairs')&&row===0&&j<2){wallSection(x,pitch,y,F);continue;}
       if(has('raised')&&!entry){
         wallSection(x,pitch,y,F);if(mid)for(let m=-1;m<=1;m++)face(x+m*.26,y+1.55,.01,.115,.39,'#251b16',-1);continue;
       }
       const paired=(has('paired')||has('ribbon'))&&row>0;
       const arched=entry&&has('arch')&&row===0;
       const width=town?(entry?1.34:pitch*.465):timber?(entry?1.12:1.04):entry?(arched?1.7:1.13):paired?pitch*(has('ribbon')?.85:.69):Math.min(pitch*.445,has('plain')?.71:has('sgraffito')?.79:has('iron')?1.3:1.03);
       const h=town?(entry?2.47:1.74):timber&&!entry?1.33:entry?(arched?2.435:2.19):has('plain')?.97:has('iron')?1.69:has('sgraffito')?1.09:1.24;
       const sill=entry?0:town?.583:timber?.827:has('iron')?.65:.91;
       seams(x,width,sill,sill+h);
       const level=y+sill,cy=level+h/2;
       const open=near?embed:.012;
       if(near){
         const rest=(pitch-width)/2;
         for(const k of [-1,1])wallSection(x+k*(width+rest)/2,rest,y,F);
         wallSection(x,width,y,sill);wallSection(x,width,level+h,F-h-sill);
       }else wallSection(x,pitch,y,F);
       const back=near?-open+.005:.008;
       if(entry&&town){
         face(x,cy,back,width,h,wood,1);
         if(mid){
           for(const k of [-1,1]){
             box(x+k*.749,1.228,.071,.163,2.456,.184,white,0);
             for(const yp of [.63,1.536]){
               box(x+k*.315,yp,back+.018,.523,.726,.035,'#452623',1);
               box(x+k*.315,yp,back+.04,.43,.636,.023,wood,1);
             }
           }
           face(x,2.221,back+.024,1.28,.37,'#454f50',11);
           box(x,2.003,.009,1.36,.092,.126,wood,1);
           box(x,2.483,.079,1.77,.132,.207,white,0);
           box(x,2.589,.116,1.91,.082,.31,stone,2);
           box(x+.085,1.061,back+.07,.043,.232,.06,'#d8aa51');
         }
         box(x,.061,.162,1.75,.122,.5,stone,2);
         continue;
       }
       if(entry){
         face(x,cy,back,width,h,'#784c31',13);
         if(near){
           const f=frames[arched?1:0]!;
           put(f,x,y,0,.99,1,1,arched?white:stone,0); // 1 % narrower: its reveal no longer shares the wall reveal's plane
           if(arched)for(const k of [-1,1])for(let n=0;n<16;n++){
             const a=n*.85/16,b=(n+1)*.85/16;
             const H1=Math.sqrt(.85**2-a*a),H2=Math.sqrt(.85**2-b*b);
             poly([[x+k*a,y+1.585+H1,0],[x+k*b,y+1.585+H2,0],[x+k*b,y+h,0]],paint,id);
             if(n>0)poly([[x+k*a,y+1.585+H1,0],[x+k*b,y+h,0],[x+k*a,y+h,0]],paint,id);
           }
           for(const k of [-1,1])for(const yy of [.41,1.45])box(x+k*width*.374,y+yy,back+.015,width*.23,.048,.023,metal);
           box(x+.13,y+.97,back+.035,.05,.24,.06,'#c59852');
         }else if(arched){
           const frame=frames[1]!;put(frame,x,y,.034,1,1,.2,white,0);
         }
         box(x,y+.05,.175,width+.36,.1,.36,stone,2);
         if(has('raised')){
            for(let n=0;n<9;n++)box(x,y-.083-n*.175,.33+n*.245,1.32,.155,.264,wood,1);
            for(const k of [-1,1])box(x+k*.5,y-.9,1.25,.105,.15,2.66,dark,1,0,.618);
          }
         continue;
       }
       const depth=near?.038:.025;
       const panes=town||paired?2:1;
       for(let a=0;a<panes;a++)face(x+((a+.5)/panes-.5)*width,cy,back,width/panes,h,'#d4d6d2',has('sgraffito')||has('iron')?12:11);
       if(!mid)continue;
       const border=town?.057:has('sgraffito')?.135:has('plain')?.115:.079;
       const casing=has('plain')||has('quoin')&&!has('sgraffito')?stone:white;
       for(const k of [-1,1]){
         box(x+k*(width+border)*.5,cy,depth+.004,border,h,.075,casing,0); // back face 4.5 mm off the wall (was 0.5 mm)
         box(x,cy+k*(h+border)*.5,depth,width+2*border,border,.095,casing,0);
       }
       const shutters=!old&&!paired&&!has('hoods')&&!has('ribbon')&&pitch>width*1.78+.22;
       if(shutters)for(const k of [-1,1]){
         const leaf=Math.min(width*.46,(pitch-width-.18)/2-.05);
         const sx=x+k*(width*.5+leaf*.5+.072);
         box(sx,cy,.094,leaf,h,.065,shade,timber?1:14);
         if(timber)shutter=true;
         if(town&&near){
           for(const e of [-1,1])box(sx+e*(leaf*.5-.032),cy,.133,.064,h,.018,shade,1);
           box(sx,cy,.134,leaf,.079,.019,shade,1);
         }
         if(near)for(const sign of [-1,1])box(sx-k*leaf*.21,cy+sign*(h*.5-.16),.138,leaf*.48,.032,.015,metal); // hinges 4 mm off the leaf (back face lay on it)
       }
       if(near){
         box(x,level-.073,.086,width+.31,.094,.31,casing,2);
         if(front&&!basel&&!has('loggia')&&!has('plain')&&!has('balcony')&&(j+row*2+Math.floor(floral*9))%4===1)pots(x,level+.052,.2,Math.min(1.3,width));
       }
       if(has('sgraffito'))face(x,level+h+.19,.035,width+.39,.135,white,15);
       if(has('hoods')&&row>0)box(x,level+h+.2,.19,pitch*.993,.11,.55,wood,1,0,.29);
     }

     if(mid&&timber){
       for(const h of [.761,2.233,F-.014]){
         if(side===1&&row===0&&h<2.3){
           box(-L+pitch,y+h,.039,2*pitch,.126,.096,wood,1);
           box(L-1.5*pitch,y+h,.039,3*pitch,.126,.096,wood,1);
         }else box(0,y+h,.039,span+.148,.126,.096,wood,1);
       }
       for(let n=0;n<=bays;n++)box(-L+n*pitch,y+F/2,.045,.145,F,.111,wood,1);
       for(let j=0;j<bays;j++){
         if((side%2===0?j===1:j===1||j===4))continue;
         if(side===1&&row===0&&j===2)continue;
         for(const k of [-1,1]){
           const u=-L+(j+.5)*pitch+k*.58;
           box(u,y+.379,.043,.119,.758,.099,wood,1);
           box(u,y+2.525,.043,.119,.625,.099,wood,1);
         }
       }
     }
     if(mid&&town&&side%2===0){
       if(row>0)box(0,y+.448,.078,span,.103,.199,'#c4c4b7',0);
       if(row===N-1){
         box(0,H-.205,.108,span+.114,.172,.225,'#a4a59b',2);
         box(0,H-.079,.183,span+.18,.125,.342,white,0);
         if(near)for(let n=0;n<24;n++)box(-L+(n+.5)*span/24,H-.327,.14,.158,.148,.234,'#dad6c9',0);
       }
     }
     if(mid&&has('frame')){
       for(let j=0;j<=bays;j++)box(j*pitch-L,y+F*.5,.054,.145,F,.12,wood,1);
       for(let j=0;j<bays;j++){
         const x=(j+.5)*pitch-L;
         if(front&&row===0&&j===Math.floor(bays/2))continue;
         for(const k of [-1,1])beam(x,y+.08,x+k*pitch*.47,y+.83,.056,.116,wood);
       }
     }
     if(mid&&(has('bands')||has('frame')||has('sgraffito')||has('iron'))){
       box(0,y+F-.111,.066,span+.12,.122,.149,has('frame')?wood:has('iron')||has('sgraffito')?white:dark,1);
       if(has('sgraffito')||has('painted'))face(0,y+F-.26,.031,span,.178,has('painted')?'#deb879':white,15);
     }
     if(mid&&has('quoin'))for(const k of [-1,1])for(let m=0;m<7;m++){
       const width=m%2?.267:.416;
       box(k*(L-width/2),y+(m+.5)*F/7,.035,width,F/7-.022,.078,has('sgraffito')?white:stone,2);
     }
     if(mid&&has('corners'))for(const k of [-1,1])for(let m=0;m<6;m++)box(k*(L-.055),y+(m+.5)*F/6,.096,.21,.18,.26,wood,1);
     if(row>0&&((front&&(has('balcony')||has('iron')))||has('wrapped')||has('gallery')&&side===1))rail(0,y,.55,span*(has('iron')?.43:.96),has('iron'));
   }
   if(has('stairs')&&front){
     box(-pitch,F-.105,.72,1.55,.21,1.51,stone,2);
     for(let m=0;m<15;m++)box(-pitch+.89+m*.248,(F-.22-m*.174)/2,.79,.252,F-.22-m*.174,1.36,stone,2);
     beam(-pitch+.76,F+.78,-pitch+4.47,1.02,1.42,.067,metal);
     for(let m=0;m<6;m++)box(-pitch+.87+m*.693,F+.32-m*.487,1.42,.048,.92,.055,metal);
   }
   if(has('loggia')&&front){
     for(let row=1;row<N;row++){
       box(0,row*F,.72,w,.19,1.51,stone,2);
       for(const k of [-1,1])box(k*(W-.16),(row+.5)*F,.585,.32,F-.19,1.17,wall,0);
       for(let j=0;j<=4;j++)box(-W+.16+j*(w-.32)/4,(row+.5)*F,1.34,.31,F-.19,.34,wall,0);
       for(let j=0;j<4;j++){
         const x=-W+.16+(j+.5)*(w-.32)/4;
         put(frames[1]!,x,row*F,1.411,(w-.32)/4/2.01,F/2.57,.95,white,0);
         box(x,row*F+.348,1.34,(w-.32)/4,.707,.244,wall,0);
         box(x,row*F+.72,1.34,(w-.32)/4,.088,.295,stone,2);
       }
     }
     for(const k of [-1,1])box(k*(W-.16),F*.5,1.34,.34,F,.34,wall,0);
     box(0,H,.68,w+.14,.21,1.88,roof,3);
   }
   if(mid&&side<2&&!has('raised')&&!(front&&has('loggia')))box(-L+.07,H*.5,.146,.081,H,.084,metal,5);
 }
 frame.identity();
 }
 const peak=H+R;
 if(spec.roof==='flat'){
   box(0,H+.056,0,w+.16,.146,d+.16,'#82817a',7); // OSW: 1 cm inside the parapets (GPT: flush, z-fighting)
   for(const k of [-1,1]){
     box(k*W,H+.19,0,.183,.421,d+.19,wall,0);
     box(0,H+.19,k*D,w,.421,.179,wall,0);
     if(mid){
       box(k*W,H+.42,0,.238,.055,d+.249,metal,5);
       box(0,H+.42,k*D,w,.055,.238,metal,5);
     }
   }
   if(has('tower')||has('office')||has('apart')){
     box(0,H+1,-D*.23,4.2,1.92,3.13,wall,0);
     box(0,H+1.99,-D*.23,4.47,.155,3.39,metal,5);
     if(mid)for(let i=0;i<7;i++)box(0,H+.56+.144*i,1.58-D*.23,2.375,.06,.083,metal,5);
   }
 }else{
 // Roof generation in a ridge-aligned coordinate system.
 const rot=long||hip&&w>d||mansard;
 if(rot)frame.makeRotationY(Math.PI/2);
 const A=rot?D:W,C=rot?W:D,over=E,flank=A+over,tip=C+over;
 const fall=R*E/A;
 const cap=hip?Math.max(.32,tip-flank*.81):half?tip-2.45:tip;
 const eave=H-fall;
 const gableTint=has('ruendi')||has('corners')||has('wrapped')?wood:floorTint(N-1);
 function panels(r:number,t:number,y:number,r2:number,t2:number,y2:number){
   for(const k of [-1,1]){
     poly([[r*k,y,-t],[r*k,y,t],[r2*k,y2,t2],[r2*k,y2,-t2]],roof,roofId);
     if(t2<t){
       if(r2===0)poly([[-r,y,k*t],[r,y,k*t],[0,y2,k*t2]],roof,roofId);
       else poly([[-r,y,k*t],[r,y,k*t],[r2,y2,k*t2],[-r2,y2,k*t2]],roof,roofId);
     }
   }
 }
 if(mansard){
   panels(flank,tip,H,flank-1.25,tip-1.25,H+R*.72);
   panels(flank-1.25,tip-1.25,H+R*.72,0,tip-flank,peak);
 }else if(hip){
   panels(flank,tip,eave,0,cap,peak);
   // Close the wall corners beneath projecting eaves.
   const baseR=A-.09,baseC=C-.09;
   for(const k of [-1,1]){
     poly([[baseR*k,H,-baseC],[baseR*k,H,baseC],[0,peak-.19,cap],[0,peak-.19,-cap]],wood,1);
     poly([[-A,H,k*C],[A,H,k*C],[0,peak-.19,k*cap]],wood,1);
   }
 }else{
   const trim=half?.41:0;
   for(const k of [-1,1]){
     const x=flank*k;
     poly([[x,eave,-tip],[x,eave,tip],[x*trim,peak-(R+fall)*trim,tip],[x*trim,peak-(R+fall)*trim,-tip]],roof,roofId);
     if(half){
       poly([[x*trim,peak-(R+fall)*trim,-tip],[x*trim,peak-(R+fall)*trim,tip],[0,peak-.19,cap],[0,peak-.19,-cap]],roof,roofId);
       poly([[-flank*trim,peak-(R+fall)*trim,k*tip],[flank*trim,peak-(R+fall)*trim,k*tip],[0,peak,k*cap]],roof,roofId);
     }
   }
   for(const k of [-1,1]){
     const prev=frame.clone();frame.multiply(new T.Matrix4().makeRotationY(k<0?Math.PI:0));
     if(old&&k>0){frame=prev;continue;}
     const high=half?peak-(R+fall)*trim:peak;
     if(!half)poly([[-A,H,C],[A,H,C],[0,peak,C]],gableTint,floorMat(N-1));
     else poly([[-A,H,C],[A,H,C],[flank*trim,high,C],[-flank*trim,high,C]],wood,1);
     if(mid){
       for(const sign of [-1,1]){
         beam(sign*flank,eave,sign*flank*trim,high,tip,.194,edge);
         if(has('carved')||has('painted'))beam(sign*(flank-.26),eave-.12,0,peak-.32,tip-.12,.098,'#d9b079');
       }
       if(has('frame')){
         for(let j=-3;j<=3;j++){
           const x=A*j/4,h=R*(1-Math.abs(x)/A);
           box(x,H+h/2,C+.05,.15,h,.12,wood,1);
         }
         for(const sign of [-1,1])beam(0,H,sign*A*.5,H+R*.5,C+.055,.15,wood);
         box(0,H+R*.485,C+.067,A,.142,.142,wood,1);
       }
       if(has('ruendi')){
         for(let i=0;i<26;i++){
           const x=i/13-1,X=(i+1)/13-1;
           beam(x*A,H-.14+2.45*(1-x*x),X*A,H-.14+2.45*(1-X*X),tip-.04,.234,'#c38a57');
         }
       }
       if(has('ruendi')||has('carved')){
         for(const x of [-.83,.83]){box(x,H+.83,C+.065,1.09,1.19,.15,white);face(x,H+.83,C+.148,.944,1.042,'#c3c6bf',11);}
       }
       if(has('painted')||has('carved')){
         for(let j=0;j<3;j++){
           const len=(1-j*.264)*w;
           if(j===1){
             const part=len/2-1.47;
             for(const k of [-1,1]){
               box(k*(1.47+part/2),H+.72,C+.062,part,.193,.13,dark,1);
               face(k*(1.47+part/2),H+.72,C+.134,part,.153,"#f4dfbe",15);
             }
             continue;
           }
           box(0,H+j*.72,C+.062,len,.193,.13,dark,1); // OSW: 4 mm further out, clear of the gable windows behind
           face(0,H+j*.72,C+.134,len,.153,has('painted')?'#f3cb76':'#f4dfbe',15);
         }
         for(const x of [-.85,-.48,0,.48,.85]){
           const y=peak-R*Math.abs(x)-.27;
           box(x*A,y,C+E/2,.245,.28,E+.18,wood,1);
           box(x*A,y-.319,C+E*.34,.153,.162,E*.82,wood,1,0,-.67);
         }
       }
       if(timber){
         const slope=R/A;
         for(const sign of [-1,1]){
           beam(sign*A,H,0,peak,C+.059,.15,wood);
           for(const r of [.69,A*.57])box(sign*r,H+(R-r*slope)/2,C+.04,.131,R-r*slope,.104,wood,1);
           beam(sign*.73,H+.06,sign*(A*.57),H+R*.416,C+.049,.133,wood);
           beam(0,H+R*.52,sign*.91,H+R*.76,C+.048,.13,wood);
           box(sign*.942,H+1.33,C+.119,.494,1.253,.065,shade,1);
         }
         for(const y of [.654,2.016,R*.744])box(0,H+y,C+.055,2*A*(1-y/R),.14,.127,wood,1);
         box(0,H+1.33,C+.05,1.222,1.324,.108,wood,1);
         face(0,H+1.33,C+.109,1.09,1.196,'#d5d4cf',12);
       }
       if(R>2.02&&!timber&&!town&&!has('frame')&&!has('ruendi')&&!has('carved')){
         box(0,H+R*.395,C+.04,.88,.94,.112,edge,1);
         face(0,H+R*.395,C+.101,.73,.78,'#cad0d1',11);
       }
     }
     frame=prev;
   }
 }
 const gutterY=mansard?H:eave;
 for(const k of [-1,1]){
   box(flank*k,gutterY-.055,0,.149,.17,2*tip+.11,edge,1);
   if(mid)box((flank+.085)*k,gutterY-.085,0,.12,.12,2*tip,metal,5);
   if(hip||mansard)box(0,gutterY-.055,k*tip,flank*2,.165,.154,edge,1);
   if(near&&!mansard)for(let i=0;i<Math.floor(d/.84);i++){
     const z=-C+(i+.5)*2*C/Math.floor(d/.84);
     box(k*(A+E*.49),H-fall*.49-.196,z,Math.hypot(E,fall)*.93,.115,.123,wood,1,-k*Math.atan(R/A));
   }
 }
 box(0,peak,0,.156,.124,2*(mansard?tip-flank:cap)+.08,roof,roofId);
 frame.identity();
 if(town&&mid){
   const slope=R/D;
   for(const [x,z,a,b] of [[-W*.38,D-.45,.88,1.24],[.14,D*.54,.542,1.02]] as const){
     const base=H+(D-z)*slope,top=base+b,crest=top+a*.65;
     box(x,base+b/2,z-.066,2*a,b,.153,wall,0);
     face(x,base+b*.51,z+.02,a*1.59,b*.84,'#c7d1ce',12);
     poly([[x-a,top,z],[x+a,top,z],[x,crest,z]],wall,0);
     for(const k of [-1,1]){
       const u=x+k*a;
       poly([[u,base,z],[u,top,z],[u,top,z-b/slope]],wall,0);
       poly([[u+k*.093,top,z+.15],[x,crest,z+.15],[x,crest,z-(crest-base)/slope-.09],[u+k*.093,top,z-b/slope-.09]],roof,3);
       beam(u+k*.093,top,x,crest,z+.15,.093,wood);
       box(x+k*a*.868,base+b/2,z+.053,.083,b,.083,wood,1);
     }
     box(x,base+.039,z+.064,2*a,.096,.181,white,0);
   }
   for(const k of [-1,1]){
     const z=D-.93,x=W*.405+.456*k,y=H+.93*slope;
     box(x,y+.04,z,.902,1.02,.092,metal,5,0,-Math.atan2(1,slope));
     box(x,y+.091,z+.051,.807,.907,.039,'#869ba2',5,0,-Math.atan2(1,slope));
   }
   box(W*.647,peak-.51,-.49,.461,2.21,.493,'#dbd5c6',0);
   box(W*.647,peak+.624,-.49,.577,.117,.587,metal,2);
 }

 if(mansard)for(const x of [-w*.276,0,w*.276]){
   box(x,H+.97,D-.22,1.52,2.05,1.37,wall,0);
   face(x,H+1.11,D+.477,1.09,1.46,'#dcdce1',11);
   box(x,H+2.05,D-.22,1.8,.17,1.72,roof,4);
 }
 if(has('sidewing')){
   box(W+1.38,1.68,0,2.77,3.36,d-.32,wood,1);
   box(W+1.52,3.73,0,3.66,.22,d+.36,roof,roofId,-.34);
   face(W+1.37,1.38,D-.145,1.54,2.76,'#694733',13);
 }
 if(!has('raised')&&!fit?.wing){
   const x=(variant%2?1:-1)*W*.39,y=peak+(town?1.17:.48),z=-D*.31;
   box(x,(y+H-.38)/2,z,.633,y-H+.38,.66,has('frame')?brick:'#d6c6ac',0);
   box(x,y,z,.79,.14,.83,metal,2);
   box(x,y+.214,z,.43,.37,.43,metal,5);
   box(x,y+.444,z,.654,.089,.654,metal);
 }
 if(has('stepped')||has('terrace')){
   const n=has('terrace')?4:1;
   for(let i=0;i<=n;i++)for(const k of [-1,1])
     box(-W+w*i/n,H+R/2+.103,k*D/2,.163,.318,Math.hypot(D,R)+.194,stone,2,0,k*Math.atan(R/D));
 }
 if(has('arts')){
   for(const k of [-1,1])beam(0,H+.1,k*W*.51,H+R*.41,D+.079,.148,wood);
   box(0,H+.074,D+.069,w,.16,.14,wood,1);
 }
 }
 }
 }
 return {pos,normal,uv,color,layer,w,d,h:H+R,civic,shutter,used:used.size,props};
}
