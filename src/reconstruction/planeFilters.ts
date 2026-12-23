export type FilterStep={
  type:'smooth'|'median'|'binomial'|'curvature'|'gradient'
  radius:1|2
  iterations?:number
  timeStep?:number
}

export const filterLabels={
  smooth:'均值平滑', median:'中值去噪', binomial:'二项式模糊', curvature:'曲率流过滤', gradient:'梯度幅值',
}

export function normalizeStep(step:FilterStep):FilterStep|undefined {
  if(!step||!Object.hasOwn(filterLabels,step.type)||![1,2].includes(step.radius))return
  const {type,radius}=step
  if(type==='curvature'||type==='binomial'){
    const iterations=step.iterations??(type==='curvature'?5:1)
    if(!Number.isInteger(iterations)||iterations<1||iterations>15)return
    if(type==='binomial')return {type,radius,iterations}
    const timeStep=step.timeStep??.125
    if(!Number.isFinite(timeStep)||timeStep<=0||timeStep>.125)return
    return {type,radius,iterations,timeStep}
  }
  return {type,radius}
}

// The display pipeline uses clamped edge samples and floating point between passes.
export function spatialFilter(source:Uint8Array,w:number,h:number,step:FilterStep){
  let a=Float32Array.from(source),b=new Float32Array(a.length)
  for(let pass=0;pass<(step.iterations??1);pass++){
    for(let y=0;y<h;y++){
      const top=Math.max(0,y-1)*w,bottom=Math.min(y+1,h-1)*w,row=y*w
      for(let x=0;x<w;x++){
        const i=row+x,l=Math.max(0,x-1),r=Math.min(w-1,x+1)
        const c=a[i],left=a[row+l],right=a[row+r],u=a[top+x],d=a[bottom+x]
        if(step.type==='binomial'){
          b[i]=(a[top+l]+a[top+r]+a[bottom+l]+a[bottom+r]+2*(left+right+u+d)+4*c)/16
          continue
        }
        const dx=(right-left)*.5,dy=(d-u)*.5,g2=dx*dx+dy*dy
        if(step.type==='gradient'){b[i]=Math.sqrt(g2);continue}
        const xy=(a[bottom+r]-a[bottom+l]-a[top+r]+a[top+l])*.25
        const flow=g2>1e-8?((left+right-2*c)*dy*dy+(u+d-2*c)*dx*dx-2*dx*dy*xy)/g2:0
        b[i]=c+(step.timeStep??.125)*flow
      }
    }
    const prev=a;a=b;b=prev
  }
  return a
}
