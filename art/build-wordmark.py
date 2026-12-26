from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.basePen import BasePen
from shapely.geometry import Polygon,Point
from shapely.ops import unary_union
f=TTFont('/home/user/PRODEAL/node_modules/@fontsource-variable/libre-caslon-condensed/files/libre-caslon-condensed-latin-wght-normal.woff2')
print(f['fvar'].axes[0].minValue,f['fvar'].axes[0].maxValue)
f=instantiateVariableFont(f,{'wght':560}); gs=f.getGlyphSet(); cm=f.getBestCmap(); cap=f['OS/2'].sCapHeight
class Flat(BasePen):
    def __init__(s,g): super().__init__(g); s.c=[]
    def _moveTo(s,p): s.c.append([p])
    def _lineTo(s,p): s.c[-1].append(p)
    def _curveToOne(s,a,b,c):
        p0=s.c[-1][-1]
        for i in range(1,17):
            t=i/16;u=1-t; s.c[-1].append(tuple(u**3*p0[k]+3*u*u*t*a[k]+3*u*t*t*b[k]+t**3*c[k] for k in(0,1)))
def A():
    thick=Polygon([(596,1523),(706,1523),(1137,66),(815,66),(542,988)])
    thin=Polygon([(596,1523),(660,1400),(542,930),(286,66),(170,66)])
    lf=Polygon([(20,0),(20,40),(170,80),(290,80),(420,40),(420,0)]); rf=Polygon([(650,0),(650,40),(812,80),(1136,80),(1262,40),(1262,0)])
    body=unary_union([thick,thin,lf,rf,Polygon([(596,1523),(706,1523),(700,1200),(542,930),(470,1100)])])
    return body,(548,452),1282
def rd(poly):
    out=''
    for g in getattr(poly,'geoms',[poly]):
        for ring in [g.exterior,*g.interiors]:
            c=list(ring.simplify(.6).coords); out+='M'+'L'.join(f'{x:.1f} {y:.1f}' for x,y in c[:-1])+'Z'
    return out
track=210; x=0; d=''; paths=[]
for ch in 'PRODEAL':
    if ch=='A':
        x-=60
        b,(cx,cy),w=A()
        from shapely.affinity import translate
        paths.append(rd(translate(b,x,0))); R=92
        X=cx+x; paths.append(f'M{X-R:.1f} {cy:.1f}A{R} {R} 0 1 0 {X+R:.1f} {cy:.1f}A{R} {R} 0 1 0 {X-R:.1f} {cy:.1f}Z'); x+=w+track-60
    else:
        sp=SVGPathPen(gs,ntos=lambda v:f'{v:.1f}'.rstrip('0').rstrip('.')); gs[cm[ord(ch)]].draw(TransformPen(sp,(1,0,0,1,x,0))); paths.append(sp.getCommands()); x+=gs[cm[ord(ch)]].width+track
W=x-track; pad=30
svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {cap+2*pad:.0f}" fill="#1d3a2f"><g transform="translate(0 {cap+pad:.0f}) scale(1 -1)">'+''.join(f'<path d="{p}"/>' for p in paths)+'</g></svg>'
open('wordmark.svg','w').write(svg); print(W,cap,len(svg))
