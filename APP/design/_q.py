from PIL import Image
PAGER=(328,449,422,483)
def cls(r,g,b):
    mx,mn=max(r,g,b),min(r,g,b); sat=0 if mx==0 else (mx-mn)/mx
    if mx==mn: hue=0
    elif mx==r: hue=(60*((g-b)/(mx-mn))+360)%360
    elif mx==g: hue=60*((b-r)/(mx-mn))+120
    else: hue=60*((r-g)/(mx-mn))+240
    if sat>0.15 and 70<=hue<=175: return "green"
    if sat>0.2 and 8<=hue<=40: return "clay"
    return "bg"
for n in ("s1","s2","s3"):
    d=Image.open("/tmp/"+n+".png").convert("RGB").load()
    # white pot body of pothos: near-white, above the sensors seam
    white=[(x,y) for y in range(560,646) for x in range(240,450) if min(d[x*2,y*2])>=246]
    pg=[d[x*2,y*2] for y in range(PAGER[1]+6,PAGER[3]-6) for x in range(PAGER[0]+8,PAGER[2]-8)]
    mean=tuple(round(sum(p[i] for p in pg)/len(pg)) for i in range(3))
    greenpg=sum(1 for p in pg if cls(*p)=="green")
    print(n,"potwhite",(min(w[1] for w in white),max(w[1] for w in white),len(white)) if white else None,
          "| pager_mean_rgb",mean,"green_under_pager",greenpg,"of",len(pg))
