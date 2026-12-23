export const vertex=`in vec3 position;uniform mat4 modelMatrix;uniform mat4 modelViewMatrix;uniform mat4 projectionMatrix;uniform vec3 cameraPosition;out vec3 origin;out vec3 direction;void main(){
  if(projectionMatrix[3][3]==1.0){
    direction=normalize(vec3(inverse(modelViewMatrix)*vec4(0.,0.,-1.,0.)));
    origin=position-4.0*direction;
  }else{
    origin=vec3(inverse(modelMatrix)*vec4(cameraPosition,1.0));
    direction=position-origin;
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
export const fragment=`precision highp float;precision highp sampler3D;uniform sampler3D sourceData;uniform vec3 cutLow;uniform vec3 cutHigh;uniform float center;uniform float width;in vec3 origin;in vec3 direction;out vec4 color;void main(){vec3 ray=normalize(direction);vec3 lo=(-vec3(.5)-origin)/ray;vec3 hi=(vec3(.5)-origin)/ray;vec3 nearV=min(lo,hi),farV=max(lo,hi);float start=max(max(nearV.x,nearV.y),nearV.z);float end=min(min(farV.x,farV.y),farV.z);if(start>end)discard;start=max(start,0.0);float stepSize=(end-start)/128.0;vec4 accumulated=vec4(0.0);for(int i=0;i<128;i++){vec3 p=origin+ray*(start+(float(i)+.5)*stepSize)+vec3(.5);if(any(lessThan(p,cutLow))||any(greaterThan(p,cutHigh)))continue;float value=texture(sourceData,p).r;float level=clamp((value-center+width*.5)/max(width,1.0),0.0,1.0);float alpha=level*level*.08;vec3 shade=vec3(.2+.55*level);accumulated.rgb+=(1.0-accumulated.a)*alpha*shade;accumulated.a+=(1.0-accumulated.a)*alpha;if(accumulated.a>.98)break;}if(accumulated.a<.005)discard;color=vec4(accumulated.rgb/max(accumulated.a,.001),accumulated.a);}`;
