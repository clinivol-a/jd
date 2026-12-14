import * as T from 'three'
import type {ManifoldToplevel,Manifold} from 'manifold-3d'
import {packMesh,unpackMesh,validMesh} from './medicalMesh'
import type {MeshBuffer,StoredMesh,MedicalGeometry,MeshHole,GeometryStep} from './medicalMesh'
type V=[number,number,number]
export type GeometryValues=Record<string,string|number>
export type HollowBatchItem={id:string;enabled:boolean;values:GeometryValues}
export type GeometryRequest={tool:string;hollowBatch?:HollowBatchItem[];values:GeometryValues;source:MeshBuffer;target?:MeshBuffer;medical?:MedicalGeometry;faces:number[];regionPoints:V[];curves?:{id:string;name:string;points:V[]}[]}
export type GeometryResult={mesh?:StoredMesh;kind?:'generated'|'curve'|'datum';medical?:MedicalGeometry;report?:[string,string][];name?:string;note?:string}
export const inspectionTools=new Set(['fit-check','wall-check','hole-check','interference','outline-check','hole-spacing','quality','structure-check','edge-check','surface-quality'])
export const pathTools=new Set(['plate-path','defect-boundary','dental-edge','direction','guide-axis','marker','attachment','guide-fixation'])
const vec=(p:V)=>new T.Vector3(...p),arr=(p:T.Vector3)=>p.toArray() as V
export function parseGeometryPoints(value:unknown):V[]{
 const s=String(value||'').trim();if(!s)return []
 const rows=s.split(/[;；\n]+/).filter(v=>v.trim()).map(row=>row.trim().split(/[,，\s]+/).map(Number))
 if(rows.some(p=>p.length!==3||p.some(n=>!Number.isFinite(n))))throw Error('坐标格式为 X, Y, Z；多个点请分行输入。')
 if(rows.length>256)throw Error('控制点最多256个。')
 return rows as V[]
}
function num(v:GeometryValues,key:string,positive=false,fallback?:number){const value=v[key];if(value===''||value===undefined){if(fallback!==undefined)return fallback;throw Error('请填写完整的数值参数。')}const n=Number(value);if(!Number.isFinite(n)||Math.abs(n)>10000||positive&&n<=0)throw Error('尺寸必须有效，且不超过10000 mm；正尺寸须大于0。');return n}
function points(v:GeometryValues,key:string,min=1){const p=parseGeometryPoints(v[key]);if(p.length<min)throw Error(`请在模型上取至少${min}个点，或输入有效坐标。`);if(min===1&&p.length!==1)throw Error('此参数只接受一个三维坐标或方向向量。');return p}
function vector(v:GeometryValues,key:string):T.Vector3{const p=points(v,key)[0],d=vec(p);if(d.lengthSq()<1e-12)throw Error('方向向量不能为零。');return d.normalize()}
function meshGeometry(m:MeshBuffer){const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(m.positions,3));g.setIndex(m.indices);g.computeVertexNormals();return g}
export function geometryBuffer(g:T.BufferGeometry):MeshBuffer{const p=g.getAttribute('position'),indices=g.index?Array.from(g.index.array):Array.from({length:p.count},(_,i)=>i);return {positions:Array.from(p.array),indices}}
/** Weld positions only, retaining face order so surface selection IDs remain stable. */
export function weldMesh(m:MeshBuffer):MeshBuffer{
 const ids=new Map<string,number>(),positions:number[]=[],remap:number[]=[]
 for(let i=0;i<m.positions.length;i+=3){const p=m.positions.slice(i,i+3),key=p.map(n=>Math.round(n*1e5)).join(',');let id=ids.get(key);if(id===undefined){id=positions.length/3;ids.set(key,id);positions.push(...p)}remap.push(id)}
 return {positions,indices:m.indices.map(i=>remap[i]),line:m.line}
}
function vertex(m:MeshBuffer,i:number){return new T.Vector3().fromArray(m.positions,i*3)}
export function meshTopology(m:MeshBuffer){const edges=new Map<string,{a:number;b:number;count:number;balance:number}>();let degenerates=0;const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();for(let i=0;i<m.indices.length;i+=3){const ids=m.indices.slice(i,i+3);a.copy(vertex(m,ids[0]));b.copy(vertex(m,ids[1]));c.copy(vertex(m,ids[2]));if(b.sub(a).cross(c.sub(a)).lengthSq()<1e-16)degenerates++;for(let j=0;j<3;j++){const x=ids[j],y=ids[(j+1)%3],key=x<y?x+':'+y:y+':'+x;const e=edges.get(key)||{a:x,b:y,count:0,balance:0};e.count++;e.balance+=x<y?1:-1;edges.set(key,e)}}return {edges:[...edges.values()],degenerates}}
function patch(m:MeshBuffer,faces:number[]):MeshBuffer{if(!faces.length)throw Error('请先建立并保存面选区。');if(faces.some(f=>!Number.isInteger(f)||f<0||f*3+2>=m.indices.length))throw Error('选区与当前源网格不匹配。');const map=new Map<number,number>(),positions:number[]=[],indices:number[]=[];for(const f of [...new Set(faces)])for(const old of m.indices.slice(f*3,f*3+3)){if(!map.has(old)){map.set(old,map.size);positions.push(...m.positions.slice(old*3,old*3+3))}indices.push(map.get(old)!)}return {positions,indices}}
function boundary(m:MeshBuffer){return meshTopology(m).edges.filter(e=>e.count===1)}
/** Closed shell: original patch, normal-offset skin and side walls for every rim. */
export function shell(p:MeshBuffer,thickness:number,offset:number):{mesh:MeshBuffer;rim:number[]}{
 if(thickness<=0)throw Error('厚度必须大于0。');const topo=meshTopology(p);if(topo.degenerates||topo.edges.some(e=>e.count>2||e.count===2&&e.balance!==0))throw Error('选区存在退化面或非流形连接，请重新选择连续区域。')
 const g=meshGeometry(p),norm=g.getAttribute('normal'),n=p.positions.length/3,positions:number[]=[],indices:number[]=[]
 for(const d of [offset,offset+thickness])for(let i=0;i<n;i++)positions.push(...arr(vertex(p,i).addScaledVector(new T.Vector3().fromBufferAttribute(norm,i),d)))
 for(let i=0;i<p.indices.length;i+=3){const [a,b,c]=p.indices.slice(i,i+3);indices.push(c,b,a,a+n,b+n,c+n)}
 const rim=topo.edges.filter(e=>e.count===1);for(const {a,b}of rim)indices.push(a,b,b+n,a,b+n,a+n)
 g.dispose();return {mesh:{positions,indices},rim:[...new Set(rim.flatMap(e=>[e.a,e.b]))]}
}
const surfaceIndex=new WeakMap<MeshBuffer,Float32Array>()
function nearest(m:MeshBuffer,p:T.Vector3){let boxes=surfaceIndex.get(m);if(!boxes){boxes=new Float32Array(m.indices.length/3*6);for(let i=0;i<m.indices.length;i+=3)for(let d=0;d<3;d++){const a=m.positions[m.indices[i]*3+d],b=m.positions[m.indices[i+1]*3+d],c=m.positions[m.indices[i+2]*3+d];boxes[i*2+d]=Math.min(a,b,c);boxes[i*2+3+d]=Math.max(a,b,c)}surfaceIndex.set(m,boxes)}let distance=Infinity,face=0;const point=new T.Vector3(),normal=new T.Vector3(),tri=new T.Triangle(),q=new T.Vector3();for(let i=0;i<m.indices.length;i+=3){let bound=0;for(let d=0;d<3;d++){const x=p.getComponent(d),lo=boxes[i*2+d],hi=boxes[i*2+3+d],v=x<lo?lo-x:x>hi?x-hi:0;bound+=v*v}if(bound>distance)continue;tri.a.fromArray(m.positions,m.indices[i]*3);tri.b.fromArray(m.positions,m.indices[i+1]*3);tri.c.fromArray(m.positions,m.indices[i+2]*3);tri.closestPointToPoint(p,q);const d=q.distanceToSquared(p);if(d<distance){distance=d;face=i/3;point.copy(q);tri.getNormal(normal)}}return {point,normal,distance:Math.sqrt(distance),face}}
function lineMesh(input:V[],closed=false):MeshBuffer{const p=input.filter((v,i)=>!i||vec(v).distanceTo(vec(input[i-1]))>1e-7);if(closed&&p.length>1&&vec(p[0]).distanceTo(vec(p[p.length-1]))<1e-7)p.pop();if(p.length<2)throw Error('路径至少需要2个不重复的点。');if(p.slice(1).every(v=>vec(v).distanceTo(vec(p[0]))<1e-6))throw Error('路径点不能全部重合。');return {positions:[...p,...(closed?[p[0]]:[])].flat(),indices:Array.from({length:p.length+(closed?1:0)},(_,i)=>i),line:true}}
function edgeLoop(p:MeshBuffer):V[]{const edges=boundary(p);if(!edges.length)throw Error('当前选区没有开放边界，请选择局部区域。');const start=edges[0],loop=[start.a],remaining=[...edges];let current=start.a;while(remaining.length){const i=remaining.findIndex(e=>e.a===current);if(i<0)break;const e=remaining.splice(i,1)[0];current=e.b;if(current===loop[0])break;loop.push(current)}if(remaining.length)throw Error('选区有多个或不连续边界，请缩小到一个连续区域。');return loop.map(i=>arr(vertex(p,i)))}
function fillContour(input:V[]):MeshBuffer{const p=input.filter((v,i)=>!i||vec(v).distanceTo(vec(input[i-1]))>1e-7);if(p.length>1&&vec(p[0]).distanceTo(vec(p[p.length-1]))<1e-7)p.pop();if(p.length<3)throw Error('补全边界至少需要3点。');const n=new T.Vector3();for(let i=0;i<p.length;i++)n.add(vec(p[i]).cross(vec(p[(i+1)%p.length])));if(n.lengthSq()<1e-12)throw Error('边界不能共线。');n.normalize();const u=vec(p[1]).sub(vec(p[0])).normalize(),v=n.clone().cross(u).normalize(),origin=vec(p[0]),flat=p.map(pt=>{const d=vec(pt).sub(origin);return new T.Vector2(d.dot(u),d.dot(v))});const tris=T.ShapeUtils.triangulateShape(flat,[]);if(tris.length!==p.length-2)throw Error('边界无法三角化，请检查自交或重复点。');return {positions:p.flat(),indices:tris.flat()}}
function cleanManifold(kernel:ManifoldToplevel,m:MeshBuffer,owned:Manifold[]){const mesh=new kernel.Mesh({numProp:3,vertProperties:new Float32Array(m.positions),triVerts:new Uint32Array(m.indices)});mesh.merge();try{const result=new kernel.Manifold(mesh);owned.push(result);if(result.status()!=='NoError')throw Error();return result}catch{throw Error('此操作需要封闭且方向一致的实体，请先通过网格检查修正模型。')}}
function outputManifold(m:Manifold):MeshBuffer{if(m.status()!=='NoError'||m.isEmpty())throw Error('运算结果为空或无效，请检查位置、方向与尺寸。');const raw=m.getMesh(),positions:number[]=[];for(let i=0;i<raw.vertProperties.length;i+=raw.numProp)positions.push(...raw.vertProperties.slice(i,i+3));return {positions,indices:Array.from(raw.triVerts)}}
function cylinder(kernel:ManifoldToplevel,p:T.Vector3,d:T.Vector3,r:number,length:number,owned:Manifold[]){const g=new T.CylinderGeometry(r,r,length,48);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d));g.translate(p.x,p.y,p.z);const m=weldMesh(geometryBuffer(g));g.dispose();return cleanManifold(kernel,m,owned)}
function cutHoles(kernel:ManifoldToplevel,base:MeshBuffer,holes:MeshHole[],owned:Manifold[]){let solid=cleanManifold(kernel,base,owned);const originalVolume=solid.volume();for(const hole of holes){const p=vec(hole.point),d=vec(hole.axis).normalize(),cutter=cylinder(kernel,p.clone().addScaledVector(d,-hole.depth/2+.01),d,hole.diameter/2,hole.depth+.02,owned);const next=solid.subtract(cutter);owned.push(next);if(Math.abs(next.volume()-solid.volume())<1e-7)throw Error('孔未与目标实体相交，请重新选择表面位置、孔轴与深度。');solid=next}const result=outputManifold(solid);if(solid.volume()>=originalVolume)throw Error('打孔未改变模型。');return result}
type Point2=[number,number]

/** Trace exposed pixel edges. The winding of inner loops preserves holes in uploaded masks. */
function maskContours(raw:string):Point2[][]{
 const [,ws,hs,bits]=raw.split(':'),w=Number(ws),h=Number(hs)
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>64||h>64||bits?.length!==w*h||/[^01]/.test(bits))throw Error('图案像素数据无效。')
 const on=(x:number,y:number)=>x>=0&&y>=0&&x<w&&y<h&&bits[(h-1-y)*w+x]==='1'
 const edges=new Map<number,number[]>(),stride=w+1
 const edge=(a:number,b:number)=>edges.set(a,[...(edges.get(a)||[]),b])
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(on(x,y)){
  const p=y*stride+x
  if(!on(x,y-1))edge(p,p+1)
  if(!on(x+1,y))edge(p+1,p+1+stride)
  if(!on(x,y+1))edge(p+1+stride,p+stride)
  if(!on(x-1,y))edge(p+stride,p)
 }
 const loops:Point2[][]=[]
 const xy=(key:number):Point2=>[key%stride,Math.floor(key/stride)]
 while(edges.size){
  const start=edges.keys().next().value!,loop:Point2[]=[]
  let current=start,previous:number|undefined
  do{
   const choices=edges.get(current)
   if(!choices?.length)throw Error('图案像素轮廓未闭合。')
   const [x,y]=xy(current)
   let next=choices[0]
   if(choices.length>1&&previous!==undefined){
    // At a diagonal pixel contact, turn left to stay on the current island.
    const [a,b]=xy(previous)
    next=choices.find(n=>{const [c,d]=xy(n);return (x-a)*(d-y)>(y-b)*(c-x)})??next
   }
   choices.splice(choices.indexOf(next),1)
   if(!choices.length)edges.delete(current)
   if(previous===undefined||next-current!==current-previous)loop.push([x,y])
   previous=current
   current=next
  }while(current!==start)
  loops.push(loop)
 }
 return loops
}

/** The viewport, individual cuts and batch cuts share the same centering and scaling. */
export function patternPolygons(v:GeometryValues):Point2[][]{
 const width=num(v,'width',true),length=num(v,'length',true),raw=String(v.pattern||'')
 const polygons:Point2[][]=raw.startsWith('mask:')?maskContours(raw):[raw?parseGeometryPoints(raw).map(p=>[p[0],p[1]]):[[0,0],[1,0],[1,1],[0,1]]]
 if(polygons.some(poly=>poly.length<3))throw Error('图案轮廓至少需要3个点。')
 const all=polygons.flat(),minX=Math.min(...all.map(p=>p[0])),maxX=Math.max(...all.map(p=>p[0])),minY=Math.min(...all.map(p=>p[1])),maxY=Math.max(...all.map(p=>p[1]))
 if(!(maxX>minX&&maxY>minY))throw Error('图案轮廓没有有效面积。')
 return polygons.map(poly=>poly.map(([x,y])=>[(x-(minX+maxX)/2)*width/(maxX-minX),(y-(minY+maxY)/2)*length/(maxY-minY)]))
}
export function patternPlacement(v:GeometryValues){
 const point=vec(points(v,'position')[0]),axis=vector(v,'axis'),angle=num(v,'rotation',false,0)
 return patternFrame(point,axis,angle)
}
export function patternFrame(point:T.Vector3,axis:T.Vector3,angle:number){
 const quat=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),axis)
 return new T.Matrix4().compose(point,quat,new T.Vector3(1,1,1)).multiply(new T.Matrix4().makeRotationZ(T.MathUtils.degToRad(angle)))
}
function patternCutter(kernel:ManifoldToplevel,tool:string,v:GeometryValues,target:MeshBuffer,owned:Manifold[]){
 const placement=patternPlacement(v),height=num(v,tool==='label'?'height':'depth',true)
 const point=new T.Vector3().setFromMatrixPosition(placement),axis=new T.Vector3().setFromMatrixColumn(placement,2)
 // A reused embossed contour starts on its original surface. Clear its outward cap as well.
 let outward=0
 if(tool==='hollow')for(let i=0;i<target.positions.length;i+=3)outward=Math.max(outward,(target.positions[i]-point.x)*axis.x+(target.positions[i+1]-point.y)*axis.y+(target.positions[i+2]-point.z)*axis.z+.02)
 let cross=new kernel.CrossSection(patternPolygons(v),'NonZero')
 // Packed label vertices are Float32. A coincident rotated cut can otherwise leave
 // sub-micron slivers at the embossed edge. Use the existing weld resolution only
 // for a new cut that reuses an engineering pattern, never for legacy recipes.
 if(tool==='hollow'&&v._featureId&&v._patternRef){
  const nominal=cross
  try{cross=nominal.offset(1e-5,'Miter')}finally{nominal.delete()}
 }
 let extrusion:Manifold,area:number
 try{
  area=cross.area()
  if(!(area>0))throw Error('图案轮廓没有有效面积。')
  extrusion=cross.extrude(height+outward)
  owned.push(extrusion)
 }finally{cross.delete()}
 // New batches use the exact requested inward depth. The outward allowance
 // already clears the top face. Preserve the displacement of legacy recipes.
 const z=tool==='hollow'&&v._featureId?-height:tool==='label'&&String(v.relief)!=='凹陷'?-.01:-height+.01
 const matrix=placement.clone().multiply(new T.Matrix4().makeTranslation(0,0,z))
 const cutter=extrusion.transform(matrix.elements as import('manifold-3d').Mat4)
 owned.push(cutter)
 return {cutter,placement,area}
}

function componentCount(solid:Manifold){
 const parts=solid.decompose()
 // A closed shell's inner and outer skins can be disconnected triangle sets.
 // Only positive-volume pieces count as material, not the enclosed void.
 try{return parts.filter(part=>part.volume()>0).length}finally{for(const part of parts)part.delete()}
}

type PlacedCut={values:GeometryValues;row:number}
/** Only a complete, validated solid leaves this function. No intermediate mesh reaches project storage. */
function cutHollowBatch(kernel:ManifoldToplevel,target:MeshBuffer,cuts:PlacedCut[]){
 const owned:Manifold[]=[]
 try{
  let solid=cleanManifold(kernel,weldMesh(target),owned)
  let components=componentCount(solid)
  const removed:{solid:Manifold;row:number;box:import('manifold-3d').Box}[]=[]
  for(const {values,row} of cuts){
   const temporary:Manifold[]=[]
   try{
    if(!String(values.pattern||'').trim())throw Error('请选择图案或输入轮廓。')
    const {cutter,placement,area}=patternCutter(kernel,'hollow',values,target,temporary)
    if(cutter.status()!=='NoError'||cutter.isEmpty())throw Error('切削体无效，请检查轮廓和深度。')
    const box=cutter.boundingBox()
    for(const other of removed){
     if(box.min.some((n,d)=>n>=other.box.max[d]||box.max[d]<=other.box.min[d]))continue
     const overlap=other.solid.intersect(cutter)
     temporary.push(overlap)
     if(overlap.status()!=='NoError')throw Error('无法校验图案重叠，请检查轮廓。')
     if(overlap.volume()>1e-7)throw Error(`与第 ${other.row} 项重叠，请调整位置或尺寸。`)
    }
    const [contact,next]=solid.split(cutter)
    owned.push(contact,next)
    if(contact.status()!=='NoError'||next.status()!=='NoError')throw Error('切削产生无效网格，请调整轮廓或位置。')
    if(contact.isEmpty()||!(contact.volume()>1e-7))throw Error('图案未与实体相交，请检查表面位置、方向和深度。')
    if(next.isEmpty()||!(next.volume()>0))throw Error('切削将移除整个实体，请缩小图案。')
    // Measure the actual removed footprint in the cutter's own tangent plane.
    // Comparing 3D bounding boxes would reject valid patterns on oblique or curved surfaces.
    const local=contact.transform(placement.invert().elements as import('manifold-3d').Mat4)
    temporary.push(local)
    const bounds=local.boundingBox()
    if(!values._patternRef&&(bounds.max[2]<-.01||bounds.min[2]>.01))throw Error('放置位置不在实体表面，请重新取点。')
    const footprint=local.project()
    try{
     if(footprint.area()<area-Math.max(1e-7,area*1e-5))throw Error('图案超出实体边界、与已有孔重叠或切削深度不足，请调整位置或尺寸。')
    }finally{footprint.delete()}
    const nextComponents=componentCount(next)
    if(nextComponents>components)throw Error('切削后出现孤立碎片，请调整图案或位置。')
    components=nextComponents
    if(next.numTri()>1_200_000)throw Error('生成网格超过120万面，请减少图案或简化轮廓。')
    removed.push({solid:contact,row,box:contact.boundingBox()})
    // The next solid has been evaluated. Release the superseded full-size body immediately.
    owned.splice(owned.indexOf(solid),1)
    solid.delete()
    solid=next
   }catch(error){
    throw Error(`镂空列表第 ${row} 项：${error instanceof Error?error.message:'计算失败，请检查轮廓与参数。'}`)
   }finally{for(const resource of temporary.reverse())resource.delete()}
  }
  const mesh=outputManifold(solid)
  // Validate the exported Float32 mesh as well as Manifold's internal solid.
  const topology=meshTopology(mesh)
  if(topology.degenerates||topology.edges.some(edge=>edge.count!==2||edge.balance!==0))
    throw Error('镂空后网格存在退化面或非流形边，请调整图案轮廓或间距。')
  return mesh
 }finally{for(const resource of owned.reverse())resource.delete()}
}

function checks(req:GeometryRequest,target:MeshBuffer,kernel:ManifoldToplevel,owned:Manifold[]):GeometryResult{
 const m=weldMesh(target),topo=meshTopology(m),g=meshGeometry(m),box=new T.Box3().setFromBufferAttribute(g.getAttribute('position') as T.BufferAttribute),size=box.getSize(new T.Vector3()),open=topo.edges.filter(e=>e.count===1).length,nonmanifold=topo.edges.filter(e=>e.count>2||e.count===2&&e.balance!==0).length
 const report:[string,string][]=[['顶点',String(m.positions.length/3)],['三角面',String(m.indices.length/3)],['开放边',String(open)],['非流形边',String(nonmanifold)],['退化面',String(topo.degenerates)]]
 if(['quality','structure-check','edge-check','surface-quality'].includes(req.tool)){
  const openEdges=topo.edges.filter(e=>e.count===1),length=openEdges.reduce((s,e)=>s+vertex(m,e.a).distanceTo(vertex(m,e.b)),0)
  if(req.tool==='edge-check'){const degrees=new Map<number,number>();for(const e of openEdges){degrees.set(e.a,(degrees.get(e.a)||0)+1);degrees.set(e.b,(degrees.get(e.b)||0)+1)}report.splice(0,report.length,['开放边',String(open)],['边界总长',length.toFixed(3)+' mm'],['边界分支顶点',String([...degrees.values()].filter(d=>d!==2).length)],['非流形边',String(nonmanifold)])}
  if(req.tool==='structure-check'){const parent=Array.from({length:m.positions.length/3},(_,i)=>i);const find=(n:number):number=>{while(parent[n]!==n){parent[n]=parent[parent[n]];n=parent[n]}return n};for(const e of topo.edges)parent[find(e.a)]=find(e.b);report.unshift(['连通部分',String(new Set(parent.map((_,i)=>find(i))).size)],['封闭情况',!open&&!nonmanifold?'封闭网格':'存在开放或异常连接'])}
  if(req.tool==='surface-quality'){let minArea=Infinity,maxAspect=0;for(let i=0;i<m.indices.length;i+=3){const a=vertex(m,m.indices[i]),b=vertex(m,m.indices[i+1]),c=vertex(m,m.indices[i+2]),lengths=[a.distanceTo(b),b.distanceTo(c),c.distanceTo(a)],area=b.clone().sub(a).cross(c.clone().sub(a)).length()/2;minArea=Math.min(minArea,area);maxAspect=Math.max(maxAspect,area?Math.max(...lengths)**2/(2*area):Infinity)}report.splice(0,report.length,['三角面',String(m.indices.length/3)],['退化面',String(topo.degenerates)],['最小面面积',minArea.toFixed(6)+' mm²'],['最大边高比',Number.isFinite(maxAspect)?maxAspect.toFixed(3):'存在退化面'],['非流形边',String(nonmanifold)])}
 }
 if(['fit-check','outline-check'].includes(req.tool)){
  const tolerance=num(req.values,'tolerance',true),contact=req.medical?.patch?unpackMesh(req.medical.patch):null,count=Math.min(128,(contact||m).positions.length/3),distances=Array.from({length:count},(_,i)=>{const query=vertex(contact||m,Math.floor(i*((contact||m).positions.length/3)/count)),actual=contact?nearest(m,query).point:query;return nearest(req.source,actual).distance});report.splice(0,report.length,[contact?'接触面采样点':'表面采样点',String(count)],['最大偏差',Math.max(...distances).toFixed(3)+' mm'],['平均偏差',(distances.reduce((a,b)=>a+b,0)/count).toFixed(3)+' mm'],['允许偏差',tolerance+' mm'],['超差采样点',String(distances.filter(d=>d>tolerance).length)]);g.dispose();return {report,note:'根据实际网格采样；不代表整个表面的最大偏差。'}
 }
 if(req.tool==='wall-check'){
  const minimum=num(req.values,'minimum',true),mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide})),normal=g.getAttribute('normal'),diagonal=size.length(),samples:number[]=[];mesh.updateMatrixWorld();for(let i=0;i<Math.min(128,m.positions.length/3);i++){const id=Math.floor(i*(m.positions.length/3)/Math.min(128,m.positions.length/3)),n=new T.Vector3().fromBufferAttribute(normal,id).normalize(),origin=vertex(m,id).addScaledVector(n,-1e-4),ray=new T.Raycaster(origin,n.negate(),1e-4,diagonal*2),hit=ray.intersectObject(mesh)[0];if(hit)samples.push(hit.distance+1e-4)};(mesh.material as T.Material).dispose();report.splice(0,report.length,['有效采样',String(samples.length)],['最小采样厚度',samples.length?Math.min(...samples).toFixed(3)+' mm':'无法测得'],['要求壁厚',minimum+' mm'],['不足采样点',String(samples.filter(d=>d<minimum).length)]);g.dispose();return {report,note:'沿采样法向测得局部厚度；复杂凹面请增加专项复核。'}
 }
 if(req.tool==='interference'){const a=cleanManifold(kernel,m,owned),b=cleanManifold(kernel,req.source,owned),overlap=a.intersect(b);owned.push(overlap);const volume=overlap.volume();report.splice(0,report.length,['相交体积',volume.toFixed(3)+' mm³'],['几何相交',volume>1e-7?'存在':'未发现']);if(req.values.clearance!==''&&req.values.clearance!==undefined){const search=Math.max(.001,num(req.values,'clearance'));report.push(['搜索间隙',search+' mm'],['最小间隙',a.minGap(b,search).toFixed(3)+' mm'])}}
 if(['hole-check','hole-spacing'].includes(req.tool)){const holes=req.medical?.holes||[];if(!holes.length)throw Error('目标对象尚无可检查的孔，请先创建孔。');report.splice(0,report.length,['孔数量',String(holes.length)]);for(const [i,h]of holes.entries())report.push([`孔${i+1}`,`Ø${h.diameter} × ${h.depth} mm`]);if(req.tool==='hole-spacing'){if(holes.length<2)throw Error('至少两个孔才能检查孔距。');const minimum=num(req.values,'minimum',true),spacing=holes.flatMap((h,i)=>holes.slice(i+1).map(other=>vec(h.point).distanceTo(vec(other.point))));report.push(['最小中心距',Math.min(...spacing).toFixed(3)+' mm'],['要求中心距',minimum+' mm'],['不足孔对',String(spacing.filter(d=>d<minimum).length)])}}
 g.dispose();return {report,note:inspectionTools.has(req.tool)&&!['interference','hole-check','hole-spacing'].includes(req.tool)?'几何检查结果，不包含材料、受力或临床适用性判断。':undefined}
}
/** Every registered specialist operation reaches a real geometry/annotation/inspection handler. */
function executeCore(req:GeometryRequest,kernel:ManifoldToplevel):GeometryResult{
 if(!validMesh(req.source)||req.target&&!validMesh(req.target))throw Error('模型网格无效，请重新载入。')
 const v=req.values,source=weldMesh(req.source),target=req.target?weldMesh(req.target):undefined,owned:Manifold[]=[]
 const result=(mesh:MeshBuffer,medical?:MedicalGeometry,kind:GeometryResult['kind']='generated'):GeometryResult=>({mesh:packMesh(mesh),kind,medical,name:String(v.name||'').trim()||undefined})
 const curvePoints=(key:string,min=2)=>{const id=String(v[key]||''),curve=req.curves?.find(c=>c.id===id);return curve?curve.points:points(v,key,min)}
 try{
 if(inspectionTools.has(req.tool)){if(!target)throw Error('请选择设计实体。');return checks({...req,source},target,kernel,owned)}
 if(['fit-body','repair-body','insole'].includes(req.tool)){const p=req.tool==='repair-body'&&target?target:req.tool==='fit-body'&&!req.faces.length?source:patch(source,req.faces),thickness=num(v,'thickness',true),offset=num(v,'offset',false,0),s=shell(p,thickness,offset);return result(outputManifold(cleanManifold(kernel,s.mesh,owned)),{patch:packMesh(p),thickness,offset,rim:s.rim})}
 if(['zone','trunk-zone','dental-zone'].includes(req.tool)){const p=patch(source,req.faces);return {...result(p),note:'分区已保留为独立面对象，参考网格未修改。'}}
 if(['adjust-contour','foot-outline'].includes(req.tool)){const p=patch(source,req.faces),loop=String(v.boundary||'').trim()?curvePoints('boundary',3):edgeLoop(p);return result(lineMesh(loop,true),undefined,'curve')}
 if(['plate-path','defect-boundary','dental-edge'].includes(req.tool)){const key=req.tool==='plate-path'?'path':'boundary',p=curvePoints(key,req.tool==='plate-path'?2:3);const projected=p.map(pt=>arr(nearest(source,vec(pt)).point));return result(lineMesh(projected,req.tool!=='plate-path'),undefined,'curve')}
 if(['direction','guide-axis'].includes(req.tool)){const origin=points(v,'origin')[0],direction=vector(v,'direction'),length=num(v,'length',true);return result(lineMesh([origin,arr(vec(origin).addScaledVector(direction,length))]),undefined,'curve')}
 if(['marker','attachment'].includes(req.tool)){const p=points(v,'position')[0],radius=num(v,'radius',true),g=new T.SphereGeometry(radius,24,16);g.translate(...p);const mesh=weldMesh(geometryBuffer(g));g.dispose();return result(mesh,undefined,'datum')}
 if(req.tool==='mirror-reference'){const normal=vector(v,'plane'),offset=num(v,'offset',false,0),m=structuredClone(source);for(let i=0;i<m.positions.length;i+=3){const p=new T.Vector3().fromArray(m.positions,i);p.addScaledVector(normal,-2*(p.dot(normal)-offset));p.toArray(m.positions,i)}for(let i=0;i<m.indices.length;i+=3)[m.indices[i+1],m.indices[i+2]]=[m.indices[i+2],m.indices[i+1]];return result(m)}
 if(req.tool==='surface-repair'){const p=String(v.boundary||'').trim()?curvePoints('boundary',3):edgeLoop(patch(source,req.faces));return {...result(fillContour(p)),note:'已按手动边界三角化补面，需自行核对形态。'}}
 if(req.tool==='plate-body'){
  const path=curvePoints('path',2),width=num(v,'width',true),thickness=num(v,'thickness',true),curve=new T.CatmullRomCurve3(path.map(vec)),count=Math.max(8,Math.min(96,Math.ceil(curve.getLength()/Math.max(width/3,.5)))),p:MeshBuffer={positions:[],indices:[]}
  for(let i=0;i<=count;i++){const t=i/count,hit=nearest(source,curve.getPoint(t)),cross=curve.getTangent(t).cross(hit.normal).normalize();if(cross.lengthSq()<1e-10)throw Error('路径方向与表面法向重合，请调整路径。');for(const s of [-1,1])p.positions.push(...arr(nearest(source,hit.point.clone().addScaledVector(cross,s*width/2)).point));if(i<count){const a=i*2;p.indices.push(a,a+1,a+2,a+1,a+3,a+2)}}
  const s=shell(p,thickness,0);return result(outputManifold(cleanManifold(kernel,s.mesh,owned)),{patch:packMesh(p),thickness,offset:0,rim:s.rim})
 }
 if(!target)throw Error('请选择可见且未锁定的设计实体。')
 if(req.tool==='thickness'){if(!req.medical?.patch)throw Error('厚度调整需要通过贴合体、板体或鞋垫生成的壳体。');const thickness=num(v,'thickness',true),s=shell(unpackMesh(req.medical.patch),thickness,req.medical.offset||0),mesh=req.medical.holes?.length?cutHoles(kernel,s.mesh,req.medical.holes,owned):outputManifold(cleanManifold(kernel,s.mesh,owned));return result(mesh,{...req.medical,thickness,rim:s.rim,holeBase:req.medical.holes?.length?packMesh(s.mesh):undefined})}
 if(req.tool==='bone-fit'){if(!req.medical?.patch)throw Error('骨面贴合需要由贴合体或板体生成的壳体。');const p=structuredClone(unpackMesh(req.medical.patch)),offset=num(v,'offset');for(let i=0;i<p.positions.length/3;i++)nearest(source,vertex(p,i)).point.toArray(p.positions,i*3);const s=shell(p,req.medical.thickness!,offset);return result(outputManifold(cleanManifold(kernel,s.mesh,owned)),{...req.medical,patch:packMesh(p),offset,rim:s.rim})}
 if(['offset','local-adjust','shape-adjust','avoidance','arch','heel','raise','thin'].includes(req.tool)){
  const key=['arch','heel','raise'].includes(req.tool)?'height':req.tool==='thin'?'amount':'offset',amount=num(v,key,req.tool==='thin'||req.tool==='raise')*(req.tool==='thin'?-1:1),m=structuredClone(target),global=['offset','bone-fit'].includes(req.tool),center=global?null:vec(points(v,'region')[0]),radius=global?0:num(v,'radius',true),g=meshGeometry(m),norm=g.getAttribute('normal');let moved=0
  for(let i=0;i<m.positions.length/3;i++){const p=vertex(m,i);if(['thin','raise','arch','heel'].includes(req.tool)&&req.medical?.patch){const hit=nearest(source,p);if(p.clone().sub(hit.point).dot(hit.normal)<(req.medical.offset||0)+(req.medical.thickness||0)/2)continue;if(req.tool==='thin'&&Math.abs(amount)>=req.medical.thickness!)throw Error('减薄量必须小于当前壳体厚度。')}const weight=global?1:Math.max(0,1-p.distanceTo(center!)/radius)**2;if(!weight)continue;const hit=['thin','raise','arch','heel'].includes(req.tool)&&req.medical?.patch?nearest(source,p):null,normal=hit?.normal||new T.Vector3().fromBufferAttribute(norm,i);p.addScaledVector(normal,amount*weight);p.toArray(m.positions,i*3);moved++}g.dispose();if(!moved||!amount&&req.tool!=='bone-fit')throw Error('调整未影响任何顶点，请检查区域、范围与调整量。');return result(m)
 }
 if(req.tool==='trim'){const m=structuredClone(target),edges=boundary(m),rim=edges.flatMap(e=>[e.a,e.b]);if(req.medical?.patch){const p=unpackMesh(req.medical.patch),s=shell(p,req.medical.thickness!,req.medical.offset||0),n=p.positions.length/3,segments=boundary(p).flatMap(e=>[0,n].map(offset=>new T.Line3(vertex(s.mesh,e.a+offset),vertex(s.mesh,e.b+offset)))),q=new T.Vector3();rim.splice(0,rim.length);for(let i=0;i<m.positions.length/3;i++){const v=vertex(m,i);if(segments.some(line=>line.closestPointToPoint(v,true,q).distanceToSquared(v)<1e-6))rim.push(i)}}if(!rim.length)throw Error('当前实体没有可修整的边缘，请先选择壳体边缘。');const radius=num(v,'radius',true),adj=new Map<number,Set<number>>();for(let i=0;i<m.indices.length;i+=3)for(let j=0;j<3;j++){const a=m.indices[i+j],b=m.indices[i+(j+1)%3];if(!adj.has(a))adj.set(a,new Set());adj.get(a)!.add(b);if(!adj.has(b))adj.set(b,new Set());adj.get(b)!.add(a)}for(const a of new Set(rim)){const ids=[...(adj.get(a)||[])],mean=ids.reduce((sum,i)=>sum.add(vertex(target,i)),new T.Vector3()).divideScalar(ids.length||1),p=vertex(target,a),d=mean.sub(p);d.clampLength(0,radius);p.addScaledVector(d,.5).toArray(m.positions,a*3)}return {...result(m),note:'边缘顶点已平滑修整。'}}
 if(['fixation-hole','guide-hole','hole-edit','hole-axis'].includes(req.tool)){
  const holes=structuredClone(req.medical?.holes||[]),base=req.medical?.holeBase?unpackMesh(req.medical.holeBase):target
  if(req.tool==='hole-edit'||req.tool==='hole-axis'){const h=holes.find(h=>h.id===String(v.hole));if(!h)throw Error('请选择已创建的孔。');if(req.tool==='hole-edit')h.point=points(v,'position')[0];else h.axis=arr(vector(v,'axis'))}
  else {const point=points(v,'position')[0],axis=arr(vector(v,'axis')),diameter=num(v,'diameter',true),depth=num(v,'depth',true);holes.push({id:String(v._holeId||crypto.randomUUID()),point,axis,diameter,depth})}
  return result(cutHoles(kernel,base,holes,owned),{...req.medical,holes,holeBase:packMesh(base)})
 }
 if(req.tool==='guide-fixation'){const point=vec(points(v,'position')[0]),axis=vector(v,'axis'),width=num(v,'width',true),length=num(v,'length',true),height=num(v,'height',true),diameter=num(v,'diameter',true);if(diameter>=Math.min(width,length))throw Error('固定孔径必须小于连接宽度与长度。');const g=new T.BoxGeometry(width,length,height);g.translate(0,0,height/2-.01);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),axis));g.translate(point.x,point.y,point.z);const tab=cleanManifold(kernel,weldMesh(geometryBuffer(g)),owned);g.dispose();const base=cleanManifold(kernel,target,owned),contact=base.intersect(tab);owned.push(contact);if(contact.volume()<1e-8)throw Error('固定结构未连接到目标实体，请重新选择表面位置。');const union=base.add(tab);owned.push(union);const holePoint=v._holePosition?vec(points(v,'_holePosition')[0]):point.clone().addScaledVector(axis,height),holeAxis=v._holeAxis?vector(v,'_holeAxis'):axis,holeDepth=height+.1,cutter=cylinder(kernel,holePoint.clone().addScaledVector(holeAxis,-holeDepth/2+.01),holeAxis,diameter/2,holeDepth+.02,owned),solid=union.subtract(cutter);owned.push(solid);const hole={id:String(v._holeId||crypto.randomUUID()),point:arr(holePoint),axis:arr(holeAxis),diameter,depth:holeDepth};return result(outputManifold(solid),{...req.medical,holes:[...(req.medical?.holes||[]),hole]})}
 if(req.tool==='guide-sleeve'){const point=vec(points(v,'position')[0]),axis=vector(v,'axis'),outer=num(v,'outer',true),inner=num(v,'inner',true),height=num(v,'height',true);if(inner>=outer)throw Error('内径必须小于外径。');const a=cylinder(kernel,point,axis,outer/2,height,owned),b=cylinder(kernel,point,axis,inner/2,height+.02,owned),s=a.subtract(b);owned.push(s);const hole={id:crypto.randomUUID(),point:arr(point.clone().addScaledVector(axis,height/2)),axis:arr(axis),diameter:inner,depth:height+.02},base=packMesh(outputManifold(a));return result(outputManifold(s),{base,holeBase:base,holes:[hole],steps:[{tool:'guide-hole',values:{position:hole.point.join(','),axis:hole.axis.join(','),diameter:inner,depth:hole.depth,_holeId:hole.id}}]})}
 if(['hollow','opening','strap','label'].includes(req.tool)){
  const {cutter}=patternCutter(kernel,req.tool,v,target,owned)
  const a=cleanManifold(kernel,target,owned),add=req.tool==='label'&&String(v.relief)!=='凹陷'
  if(add){const contact=a.intersect(cutter);owned.push(contact);if(contact.volume()<1e-8)throw Error('图案未与实体相交，请重新选择目标表面位置。')}
  const b=add?a.add(cutter):a.subtract(cutter);owned.push(b);if(Math.abs(a.volume()-b.volume())<1e-7)throw Error('图案未与实体相交，请重新设置表面位置、方向和深度。');return result(outputManifold(b))
 }
 throw Error('未找到对应的处理器，原模型未修改。')
 }finally{for(const m of owned.reverse())m.delete()}
}

const modifies=new Set(['offset','thickness','bone-fit','local-adjust','shape-adjust','avoidance','arch','heel','raise','thin','trim','fixation-hole','guide-hole','hole-edit','hole-axis','hollow','opening','strap','label','guide-fixation'])
export function executeMedicalGeometry(req:GeometryRequest,kernel:ManifoldToplevel):GeometryResult{
 const metadata=req.medical,steps=structuredClone(metadata?.steps||[])
 const anchors=(values:GeometryValues):GeometryStep['anchors']=>{if(!metadata?.thickness)return;const result:NonNullable<GeometryStep['anchors']>={};for(const key of ['position','region','origin','_holePosition'])if(values[key]){const p=parseGeometryPoints(values[key]);if(p.length!==1)continue;const hit=nearest(req.source,vec(p[0])),distance=vec(p[0]).sub(hit.point).dot(hit.normal);result[key]={normal:arr(hit.normal),thickness:metadata.thickness,offset:metadata.offset||0,outer:distance>=(metadata.offset||0)+metadata.thickness/2}}return result}
 if(req.tool==='hollow'&&req.hollowBatch){
  if(!req.target||!validMesh(req.target)||!validMesh(req.source))throw Error('请选择有效的设计实体。')
  const ids=new Set(steps.map(step=>step.values._featureId).filter(Boolean))
  const cuts:PlacedCut[]=[]
  req.hollowBatch.forEach(({id,enabled,values},index)=>{
   if(!enabled)return
   if(!id||ids.has(id))throw Error(`镂空列表第 ${index+1} 项标识无效或重复，请重新添加。`)
   ids.add(id)
   cuts.push({row:index+1,values:{...values,_featureId:id}})
  })
  if(!cuts.length)throw Error('请至少启用一个镂空图案。')
  const mesh=packMesh(cutHollowBatch(kernel,req.target,cuts))
  const base=metadata?.base||(!metadata?.patch?packMesh(req.target):undefined)
  for(const {values} of cuts)steps.push({tool:'hollow',values,anchors:anchors(values)})
  return {mesh,kind:'generated',medical:{...metadata,base,steps}}
 }
 const replay=(list:typeof steps,thickness=metadata?.thickness,root=metadata)=>{
  if(!root?.patch&&!root?.base)throw Error('缺少原始建模数据，无法重算此特征。')
  const base=root.patch?unpackMesh(executeCore({...req,tool:'fit-body',source:unpackMesh(root.patch),target:undefined,faces:[],values:{thickness:thickness!,offset:root.offset||0}},kernel).mesh!):unpackMesh(root.base!)
  let mesh=base,medical:MedicalGeometry={patch:root.patch,base:root.base,thickness,offset:root.offset,rim:root.rim}
  const resolved=(step:GeometryStep)=>{
   const values={...step.values}
   // Moving one hole invalidates its old anchor. Persist a fresh anchor in the
   // cloned recipe so a later thickness change also moves the edited hole.
   if(step.tool==='hollow'&&values._featureId&&!step.anchors?.position)step.anchors=anchors(values)
   for(const [key,anchor] of Object.entries(step.anchors||anchors(values)||{}))if(thickness!==undefined)values[key]=arr(vec(parseGeometryPoints(values[key])[0]).addScaledVector(vec(anchor.normal),(anchor.outer?thickness-anchor.thickness:0)+(root.offset||0)-(anchor.offset||0))).join(',')
   return values
  }
  for(let i=0;i<list.length;i++){
   const step=list[i]
   if(step.tool==='hollow'&&step.values._featureId){
    const cuts:PlacedCut[]=[]
    while(i<list.length&&list[i].tool==='hollow'&&list[i].values._featureId){
     cuts.push({row:cuts.length+1,values:resolved(list[i++])})
    }
    mesh=cutHollowBatch(kernel,mesh,cuts)
    i--
    continue
   }
   const r=executeCore({...req,tool:step.tool,values:resolved(step),target:mesh,medical},kernel)
   if(!r.mesh)throw Error('特征重算未生成网格。')
   mesh=unpackMesh(r.mesh)
   medical={...medical,...r.medical}
  }
  return {mesh:packMesh(mesh),medical:{...medical,steps:list},kind:'generated' as const}
 }
 if(req.tool==='replay')return replay(steps,metadata?.patch?num(req.values,'thickness',true):undefined)
 if(req.tool==='bone-fit'){
  if(!metadata?.patch)throw Error('骨面贴合需要由贴合体或板体生成的壳体。')
  if(metadata.holes?.length&&!steps.length)throw Error('当前孔缺少可重算的特征，请先保留工程副本并核对孔定义。')
  const oldPatch=unpackMesh(metadata.patch),baseResult=executeCore({...req,medical:{...metadata,holes:[],steps:undefined}},kernel),newPatch=unpackMesh(baseResult.medical!.patch!)
  const mapPoint=(p:V)=>{const hit=nearest(oldPatch,vec(p)),f=hit.face*3,ids=oldPatch.indices.slice(f,f+3),a=vertex(oldPatch,ids[0]),b=vertex(oldPatch,ids[1]),c=vertex(oldPatch,ids[2]),weights=T.Triangle.getBarycoord(hit.point,a,b,c,new T.Vector3());if(!weights)throw Error('参考曲面存在退化面，无法重算定位。');const tri=new T.Triangle(...ids.map(i=>vertex(newPatch,i)) as [T.Vector3,T.Vector3,T.Vector3]),normal=tri.getNormal(new T.Vector3()),point=tri.a.clone().multiplyScalar(weights.x).addScaledVector(tri.b,weights.y).addScaledVector(tri.c,weights.z).addScaledVector(normal,vec(p).sub(hit.point).dot(hit.normal));return {point:arr(point),normal:arr(normal)}}
  for(const step of steps){for(const key of ['position','region','origin','_holePosition'])if(step.values[key]){const mapped=mapPoint(points(step.values,key)[0]);step.values[key]=mapped.point.join(',');if(step.anchors?.[key])step.anchors[key].normal=mapped.normal}}
  return replay(steps,metadata.thickness,{...metadata,...baseResult.medical,steps:undefined,holes:undefined,holeBase:undefined})
 }
 if(req.tool==='thickness'&&steps.length){if(!metadata?.patch)throw Error('厚度调整需要通过壳体生成的实体。');return replay(steps,num(req.values,'thickness',true))}
 if(['hole-edit','hole-axis'].includes(req.tool)&&steps.length){const step=steps.find(s=>s.values._holeId===req.values.hole);if(!step)throw Error('没有找到原始孔特征。');if(req.tool==='hole-edit'){const key=step.tool==='guide-fixation'?'_holePosition':'position';step.values[key]=req.values.position;step.anchors={...step.anchors,...anchors({[key]:req.values.position})}}else step.values[step.tool==='guide-fixation'?'_holeAxis':'axis']=req.values.axis;return replay(steps)}
 const r=executeCore(req,kernel)
 if(r.mesh&&req.target&&modifies.has(req.tool)){
  const values={...req.values};if(req.tool==='label')values._patternId=String(values._patternId||crypto.randomUUID());if(['guide-hole','fixation-hole','guide-fixation'].includes(req.tool))values._holeId=r.medical!.holes!.at(-1)!.id
  const base=metadata?.base||(!metadata?.patch?packMesh(req.target):undefined)
  r.medical={...metadata,...r.medical,base,steps:req.tool==='thickness'?steps:[...steps,{tool:req.tool,values,anchors:anchors(values)}]}
 }
 return r
}

/** Rebase a transformed design and its editable recipe together; the reference stays in world coordinates. */
export function transformMedicalGeometry(metadata:MedicalGeometry|undefined,pose:{position:V;rotation?:V;scale?:V}):MedicalGeometry|undefined{
 if(!metadata)return metadata
 const scale=pose.scale||[1,1,1],factor=Math.abs(scale[0]);if(scale.some(n=>Math.abs(Math.abs(n)-factor)>1e-6))throw Error('非等比例对象需先确认实际壁厚，暂不能重算壳体特征。')
 const matrix=new T.Matrix4().compose(vec(pose.position),new T.Quaternion().setFromEuler(new T.Euler(...(pose.rotation||[0,0,0]).map(n=>T.MathUtils.degToRad(n)) as V)),vec(scale)),normalMatrix=new T.Matrix3().getNormalMatrix(matrix)
 const transformMesh=(stored:StoredMesh|undefined)=>{if(!stored)return;const m=structuredClone(unpackMesh(stored));for(let i=0;i<m.positions.length;i+=3)new T.Vector3().fromArray(m.positions,i).applyMatrix4(matrix).toArray(m.positions,i);if(!m.line&&matrix.determinant()<0)for(let i=0;i<m.indices.length;i+=3)[m.indices[i+1],m.indices[i+2]]=[m.indices[i+2],m.indices[i+1]];return packMesh(m)}
 const normal=(p:V)=>arr(vec(p).applyMatrix3(normalMatrix).normalize()),point=(p:V)=>arr(vec(p).applyMatrix4(matrix)),linear=new Set(['thickness','offset','diameter','depth','length','width','height','amount','minimum','radius','clearance','outer','inner'])
 return {...metadata,patch:transformMesh(metadata.patch),base:transformMesh(metadata.base),holeBase:transformMesh(metadata.holeBase),thickness:metadata.thickness===undefined?undefined:metadata.thickness*factor,offset:metadata.offset===undefined?undefined:metadata.offset*factor,holes:metadata.holes?.map(h=>({...h,point:point(h.point),axis:normal(h.axis),diameter:h.diameter*factor,depth:h.depth*factor})),steps:metadata.steps?.map(step=>{const values={...step.values};for(const key of Object.keys(values)){if(linear.has(key)&&typeof values[key]==='number')values[key]=Number(values[key])*factor;else if(['position','region','origin','_holePosition'].includes(key)&&values[key])values[key]=parseGeometryPoints(values[key]).map(p=>point(p).join(',')).join(';');else if(['axis','direction','plane','_holeAxis'].includes(key)&&values[key])values[key]=parseGeometryPoints(values[key]).map(p=>normal(p).join(',')).join(';')}return {...step,values,anchors:step.anchors&&Object.fromEntries(Object.entries(step.anchors).map(([key,a])=>[key,{...a,normal:normal(a.normal),thickness:a.thickness*factor,offset:(a.offset||0)*factor}]))}})}
}
