import {Quaternion,Vector3} from 'three'
export type CubeVector=[number,number,number]
export type CubeQuaternion=[number,number,number,number]
export type CubeTurn='up'|'down'|'left'|'right'|'roll-left'|'roll-right'
export type CubeFace={name:string;normal:CubeVector;u:CubeVector;v:CubeVector}
/** Coordinates belong to each viewer. The widget never remaps a camera to match a picture. */
export const yUpFaces:CubeFace[]=[
 {name:'前',normal:[0,0,1],u:[1,0,0],v:[0,1,0]},{name:'后',normal:[0,0,-1],u:[-1,0,0],v:[0,1,0]},
 {name:'右',normal:[1,0,0],u:[0,0,-1],v:[0,1,0]},{name:'左',normal:[-1,0,0],u:[0,0,1],v:[0,1,0]},
 {name:'上',normal:[0,1,0],u:[1,0,0],v:[0,0,-1]},{name:'下',normal:[0,-1,0],u:[1,0,0],v:[0,0,1]},
]
export const zUpFaces:CubeFace[]=[
 {name:'前',normal:[0,-1,0],u:[1,0,0],v:[0,0,1]},{name:'后',normal:[0,1,0],u:[-1,0,0],v:[0,0,1]},
 {name:'右',normal:[1,0,0],u:[0,1,0],v:[0,0,1]},{name:'左',normal:[-1,0,0],u:[0,-1,0],v:[0,0,1]},
 {name:'上',normal:[0,0,1],u:[1,0,0],v:[0,1,0]},{name:'下',normal:[0,0,-1],u:[1,0,0],v:[0,-1,0]},
]
export function cubeProjection(quaternion:CubeQuaternion){
 const rotation=new Quaternion(...quaternion)
 const rotate=(vector:CubeVector)=>new Vector3(...vector).applyQuaternion(rotation)
 const project=(vector:CubeVector):[number,number]=>{const p=rotate(vector);return [100+p.x,112-p.y]}
 return {rotate,project}
}
export interface ViewCubeAdapter {
 direction:(normal:CubeVector)=>void
 turn:(direction:CubeTurn,degrees:number)=>void
 beginDrag:()=>void
 drag:(dx:number,dy:number)=>void
 endDrag:()=>void
}

/** Axis labels live outside the faces; only their screen direction is laid out for legibility. */
export function cubeAxisLayout(quaternion:CubeQuaternion){
 const {rotate}=cubeProjection(quaternion),fallback=[Math.PI/6,-Math.PI/2,Math.PI*5/6]
 const result=[0,1,2].map(i=>{const v:CubeVector=[0,0,0];v[i]=1;const p=rotate(v),length=Math.hypot(p.x,p.y),blend=Math.min(1,length/.18),raw=Math.atan2(-p.y,p.x),delta=Math.atan2(Math.sin(raw-fallback[i]),Math.cos(raw-fallback[i]));return {angle:fallback[i]+delta*blend,depth:p.z,raw:[p.x,-p.y,p.z]}})
 // At an edge view two positive axes can project to the same ray. Separate their labels only.
 for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){const difference=Math.atan2(Math.sin(result[j].angle-result[i].angle),Math.cos(result[j].angle-result[i].angle));if(Math.abs(difference)<.36){const shift=(.36-Math.abs(difference))/2+.01,sign=difference<0?-1:1;result[i].angle-=shift*sign;result[j].angle+=shift*sign}}
 return result.map(p=>({...p,x:100+66*Math.cos(p.angle),y:112+66*Math.sin(p.angle)}))
}
export function cubeLabelMatrix(face:CubeFace,quaternion:CubeQuaternion,half=36){
 const {rotate,project}=cubeProjection(quaternion),u=rotate(face.u),v=rotate(face.v),n=rotate(face.normal),center=project(face.normal.map(x=>x*half) as CubeVector)
 const a=u.x,b=-u.y,c=-v.x,d=v.y,det=a*d-b*c
 // Latest user rule: every face name stays upright and horizontal in screen space.
 const x=1,y=0
 // Bound a readable, undistorted glyph inside the actual projected face, including grazing angles.
 const divisor=Math.max(.001,det),localX=[(d*x-c*y)/divisor,(-b*x+a*y)/divisor],localY=[(-d*y-c*x)/divisor,(b*y+a*x)/divisor]
 const extent=Math.max(Math.abs(localX[0])+Math.abs(localY[0]),Math.abs(localX[1])+Math.abs(localY[1]))
 const scale=Math.min(1,28/(16*Math.max(1,extent)))
 return {matrix:[x*scale,y*scale,-y*scale,x*scale,...center],visible:n.z>.14&&scale>.45,center,normalZ:n.z}
}
export function cubeOutline(quaternion:CubeQuaternion,half=36):[number,number][]{
 const {project}=cubeProjection(quaternion),points:[number,number][]=[]
 for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])points.push(project([x*half,y*half,z*half]))
 points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cross=(o:number[],a:number[],b:number[])=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lower:[number,number][]=[],upper:[number,number][]=[]
 for(const p of points){while(lower.length>=2&&cross(lower.at(-2)!,lower.at(-1)!,p)<=0)lower.pop();lower.push(p)}
 for(const p of points.slice().reverse()){while(upper.length>=2&&cross(upper.at(-2)!,upper.at(-1)!,p)<=0)upper.pop();upper.push(p)}
 return lower.slice(0,-1).concat(upper.slice(0,-1))
}
