// Tout le dessin (bois, écorce, traits d'encre) est calculé par la carte graphique.
import * as THREE from '/vendor/three.module.js';
import { Q } from './qualite.js';

export const NB_TROUS = 40;
export const partage = {
  temps: { value: 0 },
  vitesse: { value: 0 }, // 0 = arrêt, 1 = pleine vitesse
};

const BRUIT = /* glsl */ `
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float bruit(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ return bruit(p)*.55+bruit(p*2.1+7.)*.3+bruit(p*4.3+19.)*.15; }
`;

const TROUS = /* glsl */ `
uniform vec4 trous[${NB_TROUS}];
uniform vec4 axes[${NB_TROUS}];
uniform int nTrous;
float bordTrou(vec3 p, out float lueur){
  float m=1e3; lueur=0.;
  for(int i=0;i<${NB_TROUS};i++){
    if(i>=nTrous) break;
    vec3 d=p-trous[i].xyz; float a=dot(d,axes[i].xyz);
    if(a>0.) m=min(m,length(d-a*axes[i].xyz)-trous[i].w);
    lueur+=axes[i].w*exp(-dot(d,d)*1.1);
  }
  return m+(bruit(p*7.)-.5)*.09+(bruit(p*21.)-.5)*.03;
}
`;

// Le relief : la même fonction de hauteur déplace la matière et oriente la lumière.
const HAUTEUR = {
  bois: /* glsl */ `
float gOnde, gRonge; // réutilisés par la couleur : on ne calcule pas deux fois
float hauteur(vec3 L){
  vec2 c=normalize(L.xy); float ech=clamp(length(L.xy)/.6,.5,1.35);
  gOnde=fbm(vec3(c*1.5,L.z*.55))*2.2;
  float b=L.z*2.3+gOnde; float f=fract(b), id=floor(b);
  float marche=mix(h11(id+40.),h11(id+41.),smoothstep(.80,1.,f));
  float r=gRonge=fbm(vec3(c*1.7,L.z*.8)+11.);
  float fibre=bruit(vec3(c*15.,L.z*1.6));
  return ech*(marche*.085+sin(f*3.14159)*.035+(bruit(vec3(c*5.,L.z*4.5))-.5)*.05+(fibre-.5)*.034-smoothstep(.57,.66,r)*.13);
}`,
  ecorce: /* glsl */ `
float gPlaque;
float hauteur(vec3 L){
  vec3 q=vec3(L.xy*2.5,L.z*.62);
  float n=gPlaque=abs(fbm(q)-.48)*2.; float n2=abs(bruit(q*vec3(2.3,2.3,1.7)+5.)-.5)*2.;
  float ech=clamp(length(L.xy)/1.1,.4,1.25);
  return ech*(smoothstep(.0,.17,n)*.15+smoothstep(.0,.2,n2)*.05+(bruit(q*vec3(3.,3.,5.))-.5)*.045);
}`,
};
// sens : +1 vers l'extérieur (écorce), -1 vers l'intérieur de la galerie (bois).
const sommetRelief = (genre, contour = false) => /* glsl */ `
attribute vec3 loc; attribute vec3 axe;
varying vec3 vP; varying vec3 vL; varying vec3 vN; varying vec3 vT;
${contour ? 'uniform float ep;' : ''}
${BRUIT}${TROUS}${HAUTEUR[genre]}
void main(){
  vec3 p=(modelMatrix*vec4(position,1.)).xyz; vL=loc; vN=normalize(mat3(modelMatrix)*normal); vT=normalize(mat3(modelMatrix)*axe);
  float lu; float m=bordTrou(p,lu);
  float h=hauteur(loc)+smoothstep(.2,.05,m)*.05;
  p+=vN*h*${genre === 'bois' ? '-1.' : '1.'};
  ${contour ? 'p+=vN*ep*clamp(distance(p,cameraPosition)*.12,.35,3.);' : ''}
  vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const NORMALE = /* glsl */ `
vec3 normaleRelief(vec3 n0,vec3 T,vec3 L,float h,float e,float force){
  if(force<.03) return normalize(n0); // trop loin pour voir le relief fin
  vec3 S=normalize(cross(T,vN)); vec2 t=normalize(vec2(-L.y,L.x));
  float hs=(hauteur(L+vec3(t*e,0.))-h)/e, hz=(hauteur(L+vec3(0.,0.,e))-h)/e;
  return normalize(n0-(S*hs+T*hz)*force);
}`;

export function trousVides() {
  return {
    trous: { value: Array.from({ length: NB_TROUS }, () => new THREE.Vector4()) },
    axes: { value: Array.from({ length: NB_TROUS }, () => new THREE.Vector4()) },
    nTrous: { value: 0 },
  };
}
export function ajouterTrou(u, point, axe, rayon, lumiere) {
  const i = u.nTrous.value;
  if (i >= NB_TROUS) throw new Error('Trop de trous sur une seule branche');
  u.trous.value[i].set(point.x, point.y, point.z, rayon);
  u.axes.value[i].set(axe.x, axe.y, axe.z, lumiere);
  u.nTrous.value = i + 1;
}

// coupe : la galerie sur laquelle celle-ci débouche. On retire ce qui dépasserait dedans.
export function matiereBois(uTrous, coupe = null) {
  if (Q.eco) return matiereBoisEco(uTrous, coupe);
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { ...uTrous, ...partage,
      coupeP: { value: coupe ? new THREE.Vector4(coupe.point.x, coupe.point.y, coupe.point.z, coupe.rayon) : new THREE.Vector4(0, 0, 0, -1) },
      coupeA: { value: coupe ? coupe.axe.clone() : new THREE.Vector3(0, 1, 0) } },
    vertexShader: sommetRelief('bois'),
    fragmentShader: /* glsl */ `
      uniform float vitesse; uniform vec4 coupeP; uniform vec3 coupeA;
      varying vec3 vP; varying vec3 vL; varying vec3 vN; varying vec3 vT;
      ${BRUIT}${TROUS}${HAUTEUR.bois}${NORMALE}
      void main(){
        float lueur; float m=bordTrou(vP,lueur);
        if(m<0.) discard;
        vec3 vc=vP-coupeP.xyz; if(length(vc-dot(vc,coupeA)*coupeA)<coupeP.w) discard;
        vec2 cercle=normalize(vL.xy);
        float d=distance(vP,cameraPosition);
        float h=hauteur(vL), onde=gOnde, r=gRonge;
        float b=vL.z*2.3+onde; float f=fract(b); float id=floor(b);
        float w=clamp(fwidth(b)*1.3,.02,.5);
        vec3 clair=vec3(.95,.72,.40), miel=vec3(.83,.52,.22), brun=vec3(.60,.30,.13), nuit=vec3(.17,.075,.035);
        float ton=h11(id+3.);
        vec3 cernes=ton<.38?miel:(ton<.72?mix(miel,brun,.6):clair);
        cernes=mix(cernes,brun,smoothstep(.60,.72,bruit(vec3(cercle*15.,vL.z*1.6)+3.))*.35);
        float fin=1.-smoothstep(.05,.05+w*3.,abs(fract(b*3.+bruit(vec3(cercle*4.,vL.z))*.8)-.5));
        cernes=mix(cernes,brun,fin*.30*(1.-smoothstep(.15,.4,w)));
        // L'encre tombe au pied de chaque marche.
        float trait=1.-smoothstep(.02,.02+w,1.-f);
        cernes=mix(cernes,nuit,trait*.7*(1.-smoothstep(.2,.5,w)));
        cernes=mix(cernes,nuit*1.7,smoothstep(.60,.67,r)*.85);
        float c=bruit(vec3(cercle*8.,vL.z*15.));
        cernes=mix(cernes,vec3(1.,.86,.58),smoothstep(.85,.87,c)*step(r,.6)*smoothstep(.7,1.6,d)*.8);
        float an=atan(cercle.y,cercle.x)*9.;
        float file=bruit(vec3(cos(an/9.)*7.,sin(an/9.)*7.,vL.z*.16));
        vec3 filant=mix(brun,clair,smoothstep(.3,.75,file));
        filant=mix(filant,nuit,smoothstep(.36,.30,file)*.8);
        float flou=smoothstep(.25,.85,vitesse);
        vec3 col=mix(cernes,filant,flou*.75);
        col=mix(vec3(1.,.83,.52),col,smoothstep(.05,.075,m));

        // Lumière : une lampe portée par la caméra, plus le jour qui entre par les ouvertures.
        vec3 n0=-vN;
        vec3 n=normaleRelief(n0,normalize(vT),vL,h,.014+d*.002,(1.-smoothstep(.18,.5,w))*(1.-flou*.55));
        vec3 lampe=normalize(cameraPosition+vec3(.05,.16,0.)-vP);
        float relief=dot(n,lampe)-dot(n0,lampe);
        float jour=0.;
        for(int i=0;i<${NB_TROUS};i++){
          if(i>=nTrous) break;
          vec3 v=trous[i].xyz+axes[i].xyz*.55-vP; float q=dot(v,v);
          jour+=axes[i].w*max(dot(n,v)/sqrt(q),0.)*exp(-q*.55);
        }
        float creux=smoothstep(-.10,.07,h);
        float l=(.36+.36*exp(-d*.16)+relief*1.3)*mix(.34,1.08,creux)+jour*.85;
        l=mix(l,floor(l*6.+.5)/6.,.3);
        col*=clamp(l,.10,1.2);
        col+=vec3(1.,.78,.42)*smoothstep(.55,.95,relief+jour*.5)*.13;
        col=mix(nuit,col,smoothstep(.010,.024,m));
        col=mix(col,vec3(.90,.63,.29),(1.-exp(-max(d-4.5,0.)*.05))*.5);
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

export function matiereEcorce(uTrous) {
  if (Q.eco) return matiereEcorceEco(uTrous);
  return new THREE.ShaderMaterial({
    uniforms: { ...uTrous },
    vertexShader: sommetRelief('ecorce'),
    fragmentShader: /* glsl */ `
      varying vec3 vP; varying vec3 vL; varying vec3 vN; varying vec3 vT;
      ${BRUIT}${TROUS}${HAUTEUR.ecorce}${NORMALE}
      void main(){
        float lueur; float m=bordTrou(vP,lueur);
        if(m<0.) discard;
        float d=distance(vP,cameraPosition);
        vec3 q=vec3(vL.xy*2.5,vL.z*.62);
        float h=hauteur(vL), n=gPlaque;
        vec3 col=mix(vec3(.50,.31,.19),vec3(.70,.47,.29),smoothstep(.35,.65,bruit(q*.8+3.)));
        col=mix(col,vec3(.82,.61,.39),smoothstep(.40,.52,n)*.5);
        vec3 N=normaleRelief(normalize(vN),normalize(vT),vL,h,.02+d*.0012,.95);
        float mousse=smoothstep(.50,.66,normalize(vN).y*.55+bruit(vP*1.6)*.5);
        col=mix(col,vec3(.50,.60,.22),mousse*.8*smoothstep(.05,.12,n));
        float l=dot(N,normalize(vec3(.62,.66,.42)));
        float p=smoothstep(-.35,.95,l); p=mix(p,floor(p*5.+.5)/5.,.4);
        float creux=smoothstep(.0,.20,n);
        col*=mix(vec3(.30,.27,.34),vec3(1.24,1.17,1.02),p)*mix(.45,1.,creux);
        col=mix(vec3(.12,.055,.03),col,smoothstep(.012,.05,n));
        col=mix(vec3(1.,.83,.52),col,smoothstep(.07,.10,m));
        col=mix(vec3(.10,.045,.025),col,smoothstep(.012,.03,m));
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

// Contour à l'encre : la même forme, un peu gonflée, vue de dos.
export function matiereContour(epaisseur, uTrous = null) {
  if (Q.eco && uTrous) return contourEco(epaisseur, uTrous);
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { ...(uTrous || {}), ep: { value: epaisseur } },
    vertexShader: uTrous ? sommetRelief('ecorce', true) : /* glsl */ `
      uniform float ep;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        p.xyz+=normalize(mat3(modelMatrix)*normal)*ep*clamp(distance(p.xyz,cameraPosition)*.12,.35,3.);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: /* glsl */ `
      ${uTrous ? 'varying vec3 vP;' + BRUIT + TROUS : ''}
      void main(){
        ${uTrous ? 'float lu; if(bordTrou(vP,lu)<.09) discard;' : ''}
        gl_FragColor=vec4(.10,.045,.025,1.);
      }`,
  });
}

// Rayon de jour qui entre par une ouverture : on le voit de loin, on le traverse en passant.
export function matiereRayon() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vU; varying vec3 vP; varying vec3 vN; void main(){ vU=uv; vP=(modelMatrix*vec4(position,1.)).xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `varying vec2 vU; varying vec3 vP; varying vec3 vN;
      void main(){ vec3 v=cameraPosition-vP; float d=length(v); float bord=abs(dot(normalize(vN),v/d));
        gl_FragColor=vec4(vec3(1.,.86,.52)*.30*smoothstep(.0,.8,bord)*smoothstep(0.,.85,vU.y)*smoothstep(.7,1.8,d),1.); }`,
  });
}

const SCIE = /* glsl */ `
uniform float rInt,rExt,nb;
${BRUIT}
float largeur(float t){ return .125*smoothstep(1.02,.82,t); }
float ecart(vec2 p,float r){ float a=atan(p.y,p.x)+.9, pas=6.2831853/nb; return abs(mod(a+pas*.5,pas)-pas*.5)*r+(bruit(vec3(p*6.,3.))-.5)*.07; }
float hTranche(vec2 p){
  float r=length(p), t=(r-rInt)/(rExt-rInt);
  float b=t*9.+fbm(vec3(p*1.6,4.))*1.5; float f=fract(b), id=floor(b);
  float h=mix(h11(id+9.),h11(id+10.),smoothstep(.82,1.,f))*.075+(bruit(vec3(p*9.,6.))-.5)*.035;
  float g=largeur(t), da=ecart(p,r);
  if(g>.001) h+=smoothstep(g+.07,g+.02,da)*.04-(1.-smoothstep(g*.25,g+.01,da))*.36;
  h+=smoothstep(.90,.97,t)*(.05+bruit(vec3(p*5.,8.))*.09);
  return h-smoothstep(.10,.0,t)*.10;
}`;

// La tranche sciée : une galerie rayonnante par domaine, comme sur l'image de référence.
export function matiereTranche(rInt, rExt, nbDomaines) {
  if (Q.eco) return trancheEco(rInt, rExt, nbDomaines);
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { rInt: { value: rInt }, rExt: { value: rExt }, nb: { value: nbDomaines } },
    vertexShader: `${SCIE} varying vec2 vC;
      void main(){ vC=position.xy; vec3 p=position; p.z+=hTranche(vC); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: /* glsl */ `
      ${SCIE} varying vec2 vC;
      void main(){
        float r=length(vC); vec2 c=vC/r;
        float br=(bruit(vec3(c*5.,1.))-.5)*.07;
        if(r<rInt+br*.8||r>rExt+br+.05) discard;
        float t=(r-rInt)/(rExt-rInt);
        float b=t*9.+fbm(vec3(vC*1.6,4.))*1.5; float f=fract(b), id=floor(b);
        vec3 rouge=vec3(.68,.31,.14), miel=vec3(.90,.59,.27), creme=vec3(1.,.85,.55), nuit=vec3(.13,.055,.03);
        vec3 col=mix(mod(id,2.)<1.?rouge:miel,creme,smoothstep(.60,.68,t+(bruit(vec3(vC*3.,2.))-.5)*.12)*.85);
        float w=fwidth(b)*1.3;
        col=mix(col,nuit,(1.-smoothstep(.03,.03+w,min(f,1.-f)))*.55);
        float fin=1.-smoothstep(.06,.06+w*3.,abs(fract(b*3.)-.5));
        col=mix(col,rouge*.8,fin*.3);
        float g=largeur(t), da=ecart(vC,r);
        col=mix(col,vec3(1.,.88,.58),smoothstep(g+.06,g+.03,da)*step(.001,g));
        col=mix(col,vec3(.55,.29,.13),smoothstep(g+.01,g-.02,da)*step(.001,g));
        col=mix(col,vec3(.42,.23,.13),smoothstep(.93,.95,t));
        float h=hTranche(vC), e=.012;
        vec3 n=normalize(vec3(-(hTranche(vC+vec2(e,0.))-h)/e,-(hTranche(vC+vec2(0.,e))-h)/e,1.));
        float l=dot(n,normalize(vec3(.55,.62,.56)));
        float p=smoothstep(-.25,.95,l); p=mix(p,floor(p*5.+.5)/5.,.35);
        col*=mix(vec3(.22,.17,.18),vec3(1.22,1.16,1.04),p)*mix(.30,1.,smoothstep(-.30,-.02,h));
        col=mix(col,nuit,smoothstep(g+.016,g+.004,da)*smoothstep(g-.02,g-.004,da)*step(.001,g));
        col=mix(col,nuit,1.-smoothstep(.0,.02,t-br*.5));
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

// Matière dessinée des glands, brindilles et larve. motif : 0 uni, 1 écailles, 2 stries.
export function matiereDessin(couleur, ombre, motif = 0, eclat = 0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      a: { value: new THREE.Color().setStyle(couleur, THREE.LinearSRGBColorSpace) },
      o: { value: new THREE.Color().setStyle(ombre, THREE.LinearSRGBColorSpace) },
      motif: { value: motif }, eclat: { value: eclat },
    },
    vertexShader: `varying vec2 vU; varying vec3 vN; varying vec3 vV;
      void main(){ vU=uv; vec4 p=modelViewMatrix*vec4(position,1.); vV=-p.xyz; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 a,o; uniform float motif,eclat; varying vec2 vU; varying vec3 vN; varying vec3 vV;
      ${BRUIT}
      void main(){
        vec3 N=normalize(vN), V=normalize(vV), L=normalize(vec3(-.55,.68,.48));
        float h=0.;
        if(motif>.5&&motif<1.5){ vec2 q=vec2(vU.x*18.,vU.y*8.); q.x+=mod(floor(q.y),2.)*.5; vec2 f=fract(q)-.5; h=(1.-smoothstep(.0,.62,length(vec2(f.x,f.y*.8-.28))))*.055; }
        if(motif>1.5) h=bruit(vec3(vU.x*34.,vU.y*1.5,2.))*.016;
        vec3 X=dFdx(vV), Y=dFdy(vV), R1=cross(Y,N), R2=cross(N,X); float det=dot(X,R1);
        N=normalize(abs(det)*N-sign(det)*(dFdx(h)*R1+dFdy(h)*R2));
        float l=dot(N,L);
        float ombrage=mix(smoothstep(-.45,.95,l),smoothstep(-.10,-.02,l)*.45+smoothstep(.34,.42,l)*.55,.5);
        vec3 col=mix(o*.62,a*1.07,ombrage);
        col+=vec3(1.,.80,.45)*smoothstep(.62,.95,1.-dot(N,V))*smoothstep(.0,.6,dot(N,vec3(.8,.1,-.3)))*.35;
        if(motif>.5&&motif<1.5){
          vec2 q=vec2(vU.x*18.,vU.y*8.); q.x+=mod(floor(q.y),2.)*.5;
          vec2 f=fract(q)-.5; float e=length(vec2(f.x,f.y*.8-.28));
          col=mix(col,a*1.16,smoothstep(.5,.2,e)*.5);
          col=mix(col,vec3(.13,.06,.03),smoothstep(.56,.62,e)*.75);
        }
        if(motif>1.5){
          float s=bruit(vec3(vU.x*34.,vU.y*1.5,2.));
          col=mix(col,o,smoothstep(.62,.68,s)*.6);
        }
        vec3 H=normalize(L+V);
        col=mix(col,vec3(1.,.97,.86),smoothstep(.955,.965,dot(N,H))*eclat);
        col=mix(col,vec3(.12,.05,.03),smoothstep(.27,.17,dot(N,V))*.55);
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

export function matiereCiel() {
  if (Q.eco) return cielEco();
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vD; ${BRUIT}
      void main(){
        vec3 d=normalize(vD);
        vec3 col=mix(vec3(.34,.42,.17),vec3(.93,.90,.62),smoothstep(-.12,.75,d.y+(fbm(d*2.6)-.5)*.5));
        col=mix(col,vec3(.24,.33,.13),smoothstep(.50,.62,fbm(d*vec3(5.,1.1,5.)+2.))*.55*smoothstep(.75,.1,d.y));
        vec3 q=d*8.; vec3 c=floor(q)+.5; vec3 al=vec3(h13(c),h13(c+9.),h13(c+17.))-.5;
        float e=length(q-c-al*.5); float ray=.18+.2*h13(c+31.);
        col=mix(col,vec3(1.,.95,.66),smoothstep(ray,ray-.06,e)*.32*step(.5,h13(c+5.))*smoothstep(-.05,.3,d.y));
        col=mix(col,vec3(.42,.30,.15),smoothstep(-.03,-.16,d.y+(fbm(d*7.)-.5)*.1));
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

export function matiereSol() {
  if (Q.eco) return solEco();
  return new THREE.ShaderMaterial({
    transparent: true,
    vertexShader: `varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; ${BRUIT}
      void main(){
        float r=length(vP.xz);
        vec3 col=mix(vec3(.40,.36,.16),vec3(.53,.49,.22),smoothstep(.25,.75,fbm(vP*.5)));
        col*=.93+.12*bruit(vP*vec3(9.,1.,9.));
        col*=mix(.48,1.,smoothstep(1.6,5.5,r+fbm(vP*1.2)*1.5));
        gl_FragColor=vec4(col,smoothstep(26.,13.,r));
      }`,
  });
}

// La sève : le signal qui file le long de la connexion, devant la caméra.
export function matiereSeve(couleur) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { tete: { value: 0 }, force: { value: 1 }, c: { value: new THREE.Color().setStyle(couleur, THREE.LinearSRGBColorSpace) } },
    vertexShader: `varying float vS; void main(){ vS=uv.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float tete,force; uniform vec3 c; varying float vS;
      void main(){ float t=smoothstep(tete+.004,tete-.004,vS); float p=exp(-abs(tete-vS)*26.); gl_FragColor=vec4((c*.55*t+vec3(1.,.9,.6)*p)*force,1.); }`,
  });
}

// Liane : à l'encre, colorée selon le type du lien. visee = la note survolée, seules ses lianes restent.
export function matiereLiane(toutes) {
  return new THREE.ShaderMaterial({
    uniforms: { visee: { value: -1 }, pousse: { value: 1 }, toutes: { value: toutes ? 1 : 0 } },
    vertexShader: `attribute vec4 infos; attribute vec3 teinte; attribute vec2 brin; uniform float visee,toutes; varying vec3 vN,vV,vC; varying float vS,vR; varying vec2 vB;
      void main(){ vec3 coeur=position-normal*.05; float loin=length((modelViewMatrix*vec4(coeur,1.)).xyz);
        // Épaisse de loin pour rester lisible, fine de près pour ne pas cacher le gland. Des noeuds de place en place.
        float r=clamp(loin*.0042,.02,.1)*(1.+.28*sin(brin.y*5.3+infos.x)); vB=brin; vec4 p=modelViewMatrix*vec4(coeur+normal*r,1.); vN=normalMatrix*normal; vV=-p.xyz; vC=teinte; vS=infos.w; vR=infos.z;
        bool sienne=abs(infos.x-visee)<.5||abs(infos.y-visee)<.5;
        bool vue=visee>=0.?sienne:(toutes>.5||infos.z>.5);
        gl_Position=vue?projectionMatrix*p:vec4(2.,2.,2.,1.); }`,
    fragmentShader: `uniform float pousse; varying vec3 vN,vV,vC; varying float vS,vR; varying vec2 vB;
      void main(){ if(vR>.5&&vS>pousse) discard; float f=abs(dot(normalize(vN),normalize(vV)));
        float t=fract(vB.x*2.+vB.y*2.1), fibre=smoothstep(.0,.05,t)*smoothstep(.2,.15,t);
        vec3 c=f<.5?vec3(.1,.043,.024):mix(vC*(f>.86?1.06:.76),vec3(.16,.07,.035),fibre*.8); if(vR>.5) c=mix(c,vec3(1.,.93,.7),smoothstep(.1,0.,abs(vS-pousse))*step(pousse,.999)); gl_FragColor=vec4(c,1.); }`,
  });
}

// ---------- Version éco ----------
// Même dessin à l'encre, mais sans relief calculé : pas de déplacement des sommets, pas de bruit sur les bords.
const TROUS_ECO = /* glsl */ `
uniform vec4 trous[${NB_TROUS}];
uniform vec4 axes[${NB_TROUS}];
uniform int nTrous;
float bordTrouEco(vec3 p, out float lueur){
  float m=1e3; lueur=0.;
  for(int i=0;i<${NB_TROUS};i++){
    if(i>=nTrous) break;
    vec3 d=p-trous[i].xyz; float a=dot(d,axes[i].xyz);
    if(a>0.) m=min(m,length(d-a*axes[i].xyz)-trous[i].w);
  }
  return m;
}`;
const SOMMET_ECO = /* glsl */ `
attribute vec3 loc; varying vec3 vP; varying vec3 vL; varying vec3 vN;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vL=loc; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;

function matiereBoisEco(uTrous, coupe) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { ...uTrous,
      coupeP: { value: coupe ? new THREE.Vector4(coupe.point.x, coupe.point.y, coupe.point.z, coupe.rayon) : new THREE.Vector4(0, 0, 0, -1) },
      coupeA: { value: coupe ? coupe.axe.clone() : new THREE.Vector3(0, 1, 0) } },
    vertexShader: SOMMET_ECO,
    fragmentShader: /* glsl */ `
      uniform vec4 coupeP; uniform vec3 coupeA;
      varying vec3 vP; varying vec3 vL; varying vec3 vN;
      ${BRUIT}${TROUS_ECO}
      void main(){
        float lueur; float m=bordTrouEco(vP,lueur);
        if(m<0.) discard;
        vec3 vc=vP-coupeP.xyz; if(length(vc-dot(vc,coupeA)*coupeA)<coupeP.w) discard;
        vec2 cercle=normalize(vL.xy);
        float d=distance(vP,cameraPosition);
        float b=vL.z*2.3+bruit(vec3(cercle*1.5,vL.z*.55))*2.2; float f=fract(b), id=floor(b);
        float w=clamp(fwidth(b)*1.3,.02,.5);
        vec3 clair=vec3(.95,.72,.40), miel=vec3(.83,.52,.22), brun=vec3(.60,.30,.13), nuit=vec3(.17,.075,.035);
        float ton=h11(id+3.);
        vec3 col=ton<.38?miel:(ton<.72?mix(miel,brun,.6):clair);
        float trait=1.-smoothstep(.02,.02+w,1.-f);
        col=mix(col,nuit,trait*.7*(1.-smoothstep(.2,.5,w)));
        col=mix(vec3(1.,.83,.52),col,smoothstep(.05,.075,m));
        vec3 n0=-normalize(vN); vec3 lampe=normalize(cameraPosition+vec3(.05,.16,0.)-vP);
        float l=.40+.40*exp(-d*.16)+max(dot(n0,lampe),0.)*.30+(1.-smoothstep(.0,.6,m))*.35;
        l=mix(l,floor(l*6.+.5)/6.,.3);
        col*=clamp(l,.10,1.2);
        col=mix(nuit,col,smoothstep(.010,.024,m));
        col=mix(col,vec3(.90,.63,.29),(1.-exp(-max(d-4.5,0.)*.05))*.5);
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

function matiereEcorceEco(uTrous) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uTrous },
    vertexShader: SOMMET_ECO,
    fragmentShader: /* glsl */ `
      varying vec3 vP; varying vec3 vL; varying vec3 vN;
      ${BRUIT}${TROUS_ECO}
      void main(){
        float lueur; float m=bordTrouEco(vP,lueur);
        if(m<0.) discard;
        vec3 q=vec3(vL.xy*2.5,vL.z*.62);
        float n=abs(bruit(q)-.48)*2.;
        vec3 col=mix(vec3(.50,.31,.19),vec3(.70,.47,.29),smoothstep(.35,.65,bruit(q*.8+3.)));
        col=mix(col,vec3(.82,.61,.39),smoothstep(.40,.52,n)*.5);
        vec3 N=normalize(vN);
        float mousse=smoothstep(.50,.66,N.y*.55+bruit(vP*1.6)*.5);
        col=mix(col,vec3(.50,.60,.22),mousse*.8*smoothstep(.05,.12,n));
        float p=smoothstep(-.35,.95,dot(N,normalize(vec3(.62,.66,.42)))); p=mix(p,floor(p*5.+.5)/5.,.4);
        col*=mix(vec3(.30,.27,.34),vec3(1.24,1.17,1.02),p)*mix(.45,1.,smoothstep(.0,.20,n));
        col=mix(vec3(.12,.055,.03),col,smoothstep(.012,.05,n));
        col=mix(vec3(1.,.83,.52),col,smoothstep(.07,.10,m));
        col=mix(vec3(.10,.045,.025),col,smoothstep(.012,.03,m));
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

function contourEco(epaisseur, uTrous) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { ...uTrous, ep: { value: epaisseur } },
    vertexShader: /* glsl */ `
      uniform float ep; varying vec3 vP;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        p.xyz+=normalize(mat3(modelMatrix)*normal)*ep*clamp(distance(p.xyz,cameraPosition)*.12,.35,3.);
        vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; ${TROUS_ECO}
      void main(){ float lu; if(bordTrouEco(vP,lu)<.09) discard; gl_FragColor=vec4(.10,.045,.025,1.); }`,
  });
}

function trancheEco(rInt, rExt, nbDomaines) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { rInt: { value: rInt }, rExt: { value: rExt }, nb: { value: nbDomaines } },
    vertexShader: `varying vec2 vC; void main(){ vC=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
      ${SCIE} varying vec2 vC;
      void main(){
        float r=length(vC); vec2 c=vC/r;
        float br=(bruit(vec3(c*5.,1.))-.5)*.07;
        if(r<rInt+br*.8||r>rExt+br+.05) discard;
        float t=(r-rInt)/(rExt-rInt);
        float b=t*9.+bruit(vec3(vC*1.6,4.))*1.5; float f=fract(b), id=floor(b);
        vec3 rouge=vec3(.68,.31,.14), miel=vec3(.90,.59,.27), creme=vec3(1.,.85,.55), nuit=vec3(.13,.055,.03);
        vec3 col=mix(mod(id,2.)<1.?rouge:miel,creme,smoothstep(.60,.68,t+(bruit(vec3(vC*3.,2.))-.5)*.12)*.85);
        float w=fwidth(b)*1.3;
        col=mix(col,nuit,(1.-smoothstep(.03,.03+w,min(f,1.-f)))*.55);
        float g=largeur(t), da=ecart(vC,r);
        col=mix(col,vec3(1.,.88,.58),smoothstep(g+.06,g+.03,da)*step(.001,g));
        col=mix(col,vec3(.55,.29,.13),smoothstep(g+.01,g-.02,da)*step(.001,g));
        col=mix(col,vec3(.42,.23,.13),smoothstep(.93,.95,t));
        col=mix(col,nuit,smoothstep(g+.016,g+.004,da)*smoothstep(g-.02,g-.004,da)*step(.001,g));
        col=mix(col,nuit,1.-smoothstep(.0,.02,t-br*.5));
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

function cielEco() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vD;
      void main(){
        vec3 d=normalize(vD);
        vec3 col=mix(vec3(.34,.42,.17),vec3(.93,.90,.62),smoothstep(-.12,.75,d.y));
        col=mix(col,vec3(.42,.30,.15),smoothstep(-.03,-.16,d.y));
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

function solEco() {
  return new THREE.ShaderMaterial({
    transparent: true,
    vertexShader: `varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP;
      void main(){
        float r=length(vP.xz);
        vec3 col=vec3(.46,.42,.19)*mix(.48,1.,smoothstep(1.6,5.5,r));
        gl_FragColor=vec4(col,smoothstep(26.,13.,r));
      }`,
  });
}

// Glands et brindilles en éco : une seule matière pour tous les glands d'un stade, dessinés en une fois.
export function matiereGlandEco() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec3 couleur; varying vec3 vC; varying vec3 vN;
      void main(){
        mat4 m=modelMatrix;
        #ifdef USE_INSTANCING
          m=modelMatrix*instanceMatrix;
        #endif
        vec4 w=m*vec4(position,1.); vN=normalize(mat3(m)*normal); vC=couleur;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC; varying vec3 vN;
      void main(){
        float l=dot(normalize(vN),normalize(vec3(-.55,.68,.48)));
        float p=mix(smoothstep(-.45,.95,l),smoothstep(-.10,-.02,l)*.45+smoothstep(.34,.42,l)*.55,.5);
        gl_FragColor=vec4(vC*(.62+.5*p),1.);
      }`,
  });
}
export function matiereTraitGlandEco(ep = 0.03) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { ep: { value: ep } },
    vertexShader: /* glsl */ `
      uniform float ep;
      void main(){
        mat4 m=modelMatrix;
        #ifdef USE_INSTANCING
          m=modelMatrix*instanceMatrix;
        #endif
        vec4 w=m*vec4(position,1.); w.xyz+=normalize(mat3(m)*normal)*ep;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `void main(){ gl_FragColor=vec4(.10,.045,.025,1.); }`,
  });
}
