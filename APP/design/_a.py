from PIL import Image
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
    greens=[(x,y) for y in range(350,660) for x in range(180,460) if cls(*d[x*2,y*2])=="green"]
    band=[g for g in greens if g[1]<=392 and g[0]<300]
    clay=[(x,y) for y in range(500,700) for x in range(240,440) if cls(*d[x*2,y*2])=="clay"]
    print(n,"ink_top",min(g[1] for g in greens),"above_card",435-min(g[1] for g in greens),
          "text_band_hits",len(band),"clay_bottom",max(c[1] for c in clay) if clay else None,
          "pot_x",(min(c[0] for c in clay),max(c[0] for c in clay)) if clay else None,
          "ink_right",max(g[0] for g in greens))
