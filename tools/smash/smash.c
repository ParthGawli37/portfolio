// Two self-gravitating bodies hit each other: smoothed particle hydrodynamics.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <omp.h>
#define M 40000
static float x[M][3],v[M][3],a[M][3],g[M][3],rho[M],dr[M],u[M],du[M],P[M],hot[M];static int body[M],N=0;
static int *head,*nxt;
int main(int c,char**q){float dx=atof(q[1]),vi=atof(q[2]),ang=atof(q[3])*M_PI/180,T=atof(q[4]);int F=atoi(q[5]);float RB=1.28,G=.0877,c0=4,h=1.3*dx,m=dx*dx*dx;srand(3);
 float R[2]={1,RB};for(int b=0;b<2;b++){int S=(int)(R[b]/dx);for(int s=0;s<=S;s++){float r=R[b]-dx*.5-s*dx;if(r<dx*.3){if(r<-dx*.2)break;r=0;}int n=r==0?1:(int)(4*M_PI*r*r/dx/dx+.5);if(n<1)n=1;float ph=rand()%628/100.;float ti=rand()%314/100.;
  for(int i=0;i<n;i++){float y=1-2*(i+.5)/n,k=sqrt(1-y*y),t=i*2.399963+ph;float p[3]={r*cosf(t)*k,r*y,r*sinf(t)*k};float px=p[0]*cosf(ti)-p[1]*sinf(ti),py=p[0]*sinf(ti)+p[1]*cosf(ti);x[N][0]=px;x[N][1]=py;x[N][2]=p[2];if(n==1&&r==0)x[N][0]=x[N][1]=x[N][2]=0;body[N]=b+2*s;N++;}}}
 // body: bit0 which, rest layer
 fprintf(stderr,"N=%d\n",N);
 float gap=dx*.4;for(int i=0;i<N;i++){int b=body[i]&1;x[i][0]+=b?RB+gap*.5:-1-gap*.5;float M0=1,M1=RB*RB*RB,w=b?-M0/(M0+M1):M1/(M0+M1);v[i][0]=vi*cosf(ang)*w;v[i][1]=vi*sinf(ang)*w;rho[i]=1;u[i]=0;}
 float dt=.17*h/c0;int steps=T/dt;FILE*f=fopen("out.bin","wb");fwrite(&N,4,1,f);fwrite(&F,4,1,f);fwrite(body,4,N,f);int fr=0;float t=0;
 nxt=malloc(M*4);
 for(int st=0;st<=steps;st++){
  if(t>=T*fr/(F-1)-1e-4&&fr<F){fwrite(x,12,N,f);fwrite(u,4,N,f);fr++;}
  float cs=2*h;int D=1<<18;if(!head)head=malloc(D*4);memset(head,255,D*4);
  #define HH(i,j,k) (((unsigned)((i)*73856093)^(unsigned)((j)*19349663)^(unsigned)((k)*83492791))&(D-1))
  for(int i=0;i<N;i++){int k=HH((int)floorf(x[i][0]/cs),(int)floorf(x[i][1]/cs),(int)floorf(x[i][2]/cs));nxt[i]=head[k];head[k]=i;}
  for(int i=0;i<N;i++){float s=rho[i];float s2=s*s;P[i]=c0*c0/4*(s2*s2-1)+.6*s*u[i];if(s<1&&P[i]<0)P[i]=s>.97?P[i]*.35:0;}
  #pragma omp parallel for schedule(dynamic,128)
  for(int i=0;i<N;i++){float A[3]={0,0,0},d=0,e=0;int X=floorf(x[i][0]/cs),Y=floorf(x[i][1]/cs),Z=floorf(x[i][2]/cs);unsigned seen[27];int ns=0;
   for(int p=-1;p<2;p++)for(int r=-1;r<2;r++)for(int s=-1;s<2;s++){unsigned k=HH(X+p,Y+r,Z+s);int dup=0;for(int z=0;z<ns;z++)if(seen[z]==k)dup=1;if(dup)continue;seen[ns++]=k;for(int j=head[k];j>=0;j=nxt[j]){if(j==i)continue;float D3[3]={x[i][0]-x[j][0],x[i][1]-x[j][1],x[i][2]-x[j][2]};float r2=D3[0]*D3[0]+D3[1]*D3[1]+D3[2]*D3[2];if(r2>=4*h*h)continue;float rr=sqrtf(r2)+1e-6,w=rr/h;float dw=(w<1?-3*w+2.25*w*w:-.75*(2-w)*(2-w))/(M_PI*h*h*h*h)/rr;
     float vr=0;for(int z=0;z<3;z++)vr+=(v[i][z]-v[j][z])*D3[z];float mu=vr<0?h*vr/(r2+.01*h*h):0;float rb=.5*(rho[i]+rho[j]);float vis=(-1.2*c0*mu+2.4*mu*mu)/rb;float pp=P[i]/(rho[i]*rho[i])+P[j]/(rho[j]*rho[j])+vis;for(int z=0;z<3;z++)A[z]-=m*pp*dw*D3[z];d+=m*vr*dw;e+=.5*m*vis*vr*dw;}}
   memcpy(a[i],A,12);dr[i]=d;du[i]=e;}
  if(st%6==0){
  #pragma omp parallel for schedule(static)
  for(int i=0;i<N;i++){float X=0,Y=0,Z=0,xi=x[i][0],yi=x[i][1],zi=x[i][2];
   #pragma omp simd reduction(+:X,Y,Z)
   for(int j=0;j<N;j++){float p=x[j][0]-xi,r=x[j][1]-yi,s=x[j][2]-zi;float d2=p*p+r*r+s*s+h*h;float k=1/(d2*sqrtf(d2));X+=p*k;Y+=r*k;Z+=s*k;}
   g[i][0]=X*G*m;g[i][1]=Y*G*m;g[i][2]=Z*G*m;}}
  for(int i=0;i<N;i++){for(int z=0;z<3;z++){v[i][z]+=dt*(a[i][z]+g[i][z]);x[i][z]+=dt*v[i][z];}rho[i]+=dt*dr[i];if(rho[i]<.3)rho[i]=.3;if(rho[i]>3)rho[i]=3;u[i]+=dt*du[i];if(u[i]<0)u[i]=0;}
  t+=dt;}
 for(;fr<F;fr++){fwrite(x,12,N,f);fwrite(u,4,N,f);}
 fclose(f);float um=0;for(int i=0;i<N;i++)um=fmaxf(um,u[i]);fprintf(stderr,"steps %d umax %f\n",steps,um);}
