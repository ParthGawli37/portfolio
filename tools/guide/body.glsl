#version 300 es
// A small round helper with a visor, seen as a projection. Units: her body is about 1 across.
#define V 2
precision highp float; out vec4 o; uniform vec2 res;uniform float ph,up,wv,pt,hy,hr,hp,by;
float h1(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*h*k/6.;}
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/b;}
float cap(vec3 p,vec3 a,vec3 b,float r,float q){vec3 d=b-a;float t=clamp(dot(p-a,d)/dot(d,d),0.,1.);return length(p-a-d*t)-mix(r,q,t);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}

// Three builds: 1 big soft belly, 2 big head on a small drop, 3 one single pebble
#if V==1
const vec3 HD=vec3(0,.52,.02),HR=vec3(.49,.385,.40),BD=vec3(0,-.27,0),BR=vec3(.60,.56,.53);const float WY=-.33,WR=.150,NY=.175,NR=.33;const vec3 VR=vec3(.385,.265,.32);
#elif V==2
const vec3 HD=vec3(0,.30,0),HR=vec3(.64,.50,.50),BD=vec3(0,-.47,0),BR=vec3(.37,.35,.33);const float WY=-.49,WR=.135,NY=-.165,NR=.25;const vec3 VR=vec3(.49,.345,.36);
#else
const vec3 HD=vec3(0,.26,.0),HR=vec3(.58,.52,.52),BD=vec3(0,-.20,0),BR=vec3(.66,.56,.56);const float WY=-.40,WR=.140,NY=-.075,NR=.625;const vec3 VR=vec3(.45,.27,.36);
#endif
vec3 turn(vec3 p){p.xy*=rot(V==2?-.08:V==1?.05:-.04);p.xz*=rot((V==2?.20:-.16)+by);p.yz*=rot(-.04);return p;}
vec3 hd(vec3 p){vec3 q=p-vec3(0,NY,0);q.xy*=rot(hr);q.xz*=rot(hy);q.yz*=rot(hp);return q+vec3(0,NY,0);}
int mat; // 1 soft shell 2 visor 3 brass 4 scarlet cloth 5 belly glass
void add(inout float d,float e,int m){if(e<d){d=e;mat=m;}}
float soft(vec3 p){float h=ell(hd(p)-HD,HR),b=ell(p-BD,BR);
#if V==2
  b=smin(b,length(p-BD-vec3(0,-.25,0))-.10,.26);
#endif
  return smin(h,b,V==3?.30:.10);}
float front;// where the belly glass sits, along z
float map(vec3 p){
  float d=9.;vec3 pp=p;float sh=soft(p);p=hd(p);vec3 q=vec3(abs(p.x),p.yz);
  // the opening for the visor is a rounded window pressed into the head
  vec3 v=p-HD-vec3(0,.0,HR.z*.62);float cut=ell(v,VR);
  float rim=.0;float shell=-smin(-sh,cut,.05);
  vec3 p0=p;p=pp;float port=length(vec2(p.x,p.y-WY))-WR;shell=-smin(-shell,max(port,-(p.z-.12)),.035);add(d,shell,1);
  add(d,max(sh+.045,ell(v,VR*1.10)),2);
  add(d,length(vec2(sh-.004,cut-.006))-.0125,3);
  if(p.z>0.){add(d,length(vec2(sh-.004,port-.006))-.0145,3);add(d,max(sh+.030,port-.02),5);}
  // short soft arms: one waves, one points or rests
  {vec3 S=vec3(-BR.x*(V==2?.74:.80),BD.y+BR.y*(V==3?.20:.38),.06);
   float AL=V==2?.235:.29;float u=up;float an=mix(mix(-1.02,.42+.40*wv,u),.10+.05*wv,pt);vec3 A=S+vec3(-cos(an)*(AL+.09*max(pt,u)),sin(an)*(AL+.09*max(pt,u)),mix(mix(.17,.30,u),.16,pt)),B=S*vec3(-1,1,1);
   float a2=-1.02;vec3 C=B+vec3(cos(a2)*(AL-.01),sin(a2)*(AL-.01),mix(.17,.16,pt));
#if V==3
   C=B+vec3(.26,.03,.20);
#endif
   float r=V==2?.080:.100;float e=cap(p,S,A,r*.95,r*1.18);{vec3 t1=mix(vec3(.03,.02,.05),vec3(.045,.02,.03),u),t2=mix(vec3(.085,.08,.10),vec3(.06,.13,.055),u);t1=mix(t1,vec3(-.05,.005,.02),pt);t2=mix(t2,vec3(-.17,.02,.03),pt);e=smin(e,cap(p,A+t1,A+t2,r*.5,r*.44),.05);}add(d,e,1);
   e=cap(p,B,C,r*.95,r*1.18);vec3 c1=vec3(-.03,.02,.05),c2=vec3(-.085,.08,.10);e=smin(e,cap(p,C+c1,C+c2,r*.5,r*.44),.05);add(d,e,1);}
  // the scarf: a soft roll, a knot and two tails in the wind
  {float an=atan(p.x,p.z);float w=0.;vec2 c=vec2(length(p.xz*vec2(1.,V==3?1.08:1.04))-NR,p.y-NY-w-.020*sin(an+.6)+(V==1?.045*cos(an):0.));float th=V==3?.052:.062;
   float e=ell(vec3(c,0.),vec3(th*.95,th*1.25,1.));
   float sx=V==1?-1.:1.;vec3 k=vec3(sx*NR*.72,NY-.01,NR*.72);e=smin(e,ell(p-k,vec3(.085,.075,.07)),.03);
   for(int i=0;i<2;i++){float f=float(i);vec3 t=p-k;t.x*=sx;float L=.62-.16*f;float x=clamp(t.x/L,0.,1.);float yy=-.05-.10*f+(-.16+.05*f)*x+.045*sin(x*3.2+f*1.7-ph)*x+.10*x*x;float zz=-.05-.30*x+.03*sin(x*3.+f*2.-ph)*x;
     float wd=mix(.045,.115,x);vec3 g=vec3(t.x-x*L,t.y-yy,t.z-zz);vec2 bx=abs(vec2(g.y,g.z))-vec2(wd,.010);float c2=length(max(bx,0.))+min(max(bx.x,bx.y),0.)-.012;e=smin(e,length(vec2(max(c2,0.),g.x))+min(c2,0.),.03);}
   add(d,e*.62,4);}
#if V==2
  // a small curled tuft of scarlet light
  {vec3 e=p-HD-vec3(0,HR.y-.015,0);float f=9.;for(int i=0;i<7;i++){float t=float(i)/6.;f=smin(f,length(e-vec3(.02+.13*sin(t*2.6),.20*t-.02*t*t,0.))-mix(.060,.018,t),.04);}add(d,f,4);}
#elif V==1
  {vec3 e=q-HD-vec3(HR.x*.80,HR.y*.66,-.02);add(d,ell(e,vec3(.085,.085,.06)),1);add(d,ell(e-vec3(-.005,.0,.045),vec3(.046,.046,.03)),4);}
#else
  {vec3 e=p-HD-vec3(0,HR.y-.01,0);add(d,cap(e,vec3(0),vec3(.03,.13,0),.014,.010),3);add(d,length(e-vec3(.034,.165,0))-.042,4);}
#endif
  return d;}
vec3 nor(vec3 p){vec2 e=vec2(.0012,0);return normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));}
vec3 env(vec3 r){vec3 c=mix(vec3(.01,.04,.13),vec3(.10,.32,.75),smoothstep(-.4,1.,r.y));c+=vec3(.7,.9,1.)*smoothstep(.72,.80,dot(r,normalize(vec3(-.55,.70,.55))))*1.3;c+=vec3(.2,.55,1.)*smoothstep(.75,.9,dot(r,normalize(vec3(.9,.1,.2))))*.8;c+=vec3(.6,.25,.7)*smoothstep(.6,1.,-r.y)*.25;return c;}
float star4(vec2 g,float k){return exp(-dot(g,g)*k)+.0006/(abs(g.x*g.y)+.0012)*exp(-length(g)*24.);}
vec3 scene(vec2 u,out float cov){
  vec3 a=turn(vec3(0,0,5.2)),d=turn(normalize(vec3(u,-3.35)));float t=3.6;bool hit=false;float near=9.;
  for(int i=0;i<190;i++){float e=map(a+d*t);near=min(near,e);if(e<.0007*t){hit=true;break;}t+=e*.66;if(t>7.)break;}
  cov=0.;vec3 L=vec3(.10,.45,1.)*(exp(-max(near,0.)*22.)*.20);if(!hit)return L;
  cov=1.;vec3 p=a+d*t;map(p);int m=mat;vec3 n=nor(p),r=reflect(d,n);float nv=max(0.,dot(n,-d)),fr=pow(1.-nv,3.),key=max(0.,dot(n,normalize(vec3(-.5,.75,.6))));
  float ao=1.;for(int i=1;i<5;i++){float h=.05*float(i);ao-=(h-map(p+n*h))*1.5/float(i);}ao=clamp(ao,.25,1.);
  float w=max(0.,(dot(n,normalize(vec3(-.45,.8,.5)))+.35)/1.35);float back=pow(1.-nv,2.6);
  vec3 lit=(vec3(.98,.90,.80)*w*w*1.05+vec3(.20,.24,.33)*(.55+.45*n.y))*mix(ao,1.,.25);
  float grain=.955+.09*h1(floor(p*70.));
  if(m==1){L=vec3(.105,.34,.72)*lit*grain+vec3(.10,.42,.85)*back*.55;}
  if(m==3){L=vec3(.62,.37,.13)*lit*grain*1.15+vec3(.9,.6,.3)*pow(max(0.,dot(r,normalize(vec3(-.45,.8,.5)))),14.)*.35;}
  if(m==4){L=vec3(.62,.045,.035)*lit*grain+vec3(.5,.10,.12)*back*.25;}
  if(m==2){L=vec3(.010,.014,.026)+vec3(.05,.06,.075)*smoothstep(-.2,1.,n.y)+vec3(.35,.4,.45)*pow(max(0.,dot(r,normalize(vec3(-.55,.8,.45)))),40.)*.5;}
  if(m==5){vec2 g=vec2(p.x,p.y-WY)*.150/WR;L=vec3(.012,.014,.03);
    // the hourglass inside
    float y=g.y,w=.014+.070*pow(clamp(abs(y)/.075,0.,1.),.8)*smoothstep(.118,.085,abs(y));float in_=smoothstep(.004,-.004,abs(g.x)-w)*step(abs(y),.100);
    float sand=in_*(step(y,-.045+.03*exp(-g.x*g.x*900.))+step(0.,y)*step(y,.045)+step(abs(g.x),.004)*step(y,0.));float gr=h1(vec3(floor(g*260.),2.));
    L+=vec3(.42,.17,.62)*sand;L+=vec3(.35,.55,.65)*smoothstep(.006,.001,abs(abs(g.x)-w))*step(abs(y),.100)*.9;
    L+=vec3(.6,.38,.14)*smoothstep(.004,.0,abs(abs(y)-.106)-.007)*step(abs(g.x),.088);}
  return L;}
void main(){vec3 c=vec3(0);float A=0.;for(int j=0;j<2;j++)for(int i=0;i<2;i++){vec2 px=gl_FragCoord.xy+(vec2(i,j)+.25)/2.-.5;vec2 u=(px-.5*res)/res.y*2.*.90+vec2(.055,-.075);
  float gl=0.;float k;vec3 s=scene(u*.98+vec2(gl*.022,0.),k);c+=min(s,vec3(2.2));A+=k;}
  c/=4.;c=mix(c,1.-exp(-c*1.25),smoothstep(.7,1.5,max(c.r,max(c.g,c.b))));o=vec4(pow(max(c,0.),vec3(1./2.2)),A/4.);}
