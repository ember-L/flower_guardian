from PIL import Image
im=Image.open("/tmp/prev.png").convert("RGB")
im.crop((160,380,840,1560)).save("APP/design/preview-card.png")
print(Image.open("APP/design/preview-card.png").size)
