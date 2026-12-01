"""商城种子数据：首次启动且 products 表为空时写入 12 个商品。

商品图由 scripts/fetch_product_images.py 抓取并保存到 static/products/，
数据库只存相对路径，前台按 API_BASE_URL 拼绝对地址。
"""

from sqlalchemy.orm import Session

from app.models.plant import Plant
from app.models.product import Product

PRODUCT_DATA = [
    {
        "name": "龟背竹 · 6 寸盆",
        "slug": "monstera",
        "plant_name": "龟背竹",
        "category": "观叶绿植",
        "price": "68.00",
        "stock": 24,
        "description": "叶片开孔的大叶绿植，耐半阴，适合客厅与办公室。附送陶粒与缓释肥。",
        "tags": "净化空气,耐半阴,新手友好",
    },
    {
        "name": "虎皮兰 · 矮生 5 寸盆",
        "slug": "sansevieria",
        "plant_name": "虎皮兰",
        "category": "观叶绿植",
        "price": "39.00",
        "stock": 42,
        "description": "最不容易养死的绿植之一，耐旱耐阴，两周浇一次水即可。",
        "tags": "耐旱,耐阴,净化空气",
    },
    {
        "name": "绿萝 · 垂吊款 15cm",
        "slug": "pothos",
        "plant_name": "绿萝",
        "category": "观叶绿植",
        "price": "29.00",
        "stock": 60,
        "description": "可以水培也可以土培，垂吊或爬藤都行，见干见湿最省心。",
        "tags": "好养,可水培,净化空气",
    },
    {
        "name": "白掌 · 一帆风顺",
        "slug": "peace-lily",
        "plant_name": "白掌",
        "category": "开花植物",
        "price": "45.00",
        "stock": 18,
        "description": "白色佛焰苞花期长，缺水时会耷叶提醒你浇水。",
        "tags": "开花,喜湿,净化空气",
    },
    {
        "name": "红掌 · 红色佛焰苞",
        "slug": "anthurium",
        "plant_name": "红掌",
        "category": "开花植物",
        "price": "58.00",
        "stock": 15,
        "description": "红色苞片可维持数月，喜欢明亮散射光与高湿度。",
        "tags": "开花,喜湿,耐半阴",
    },
    {
        "name": "芦荟 · 可入药小盆栽",
        "slug": "aloe",
        "plant_name": "芦荟",
        "category": "多肉植物",
        "price": "25.00",
        "stock": 36,
        "description": "叶片肥厚储水，干透浇透，一个月不管也能活。",
        "tags": "耐旱,多肉,新手友好",
    },
    {
        "name": "玉树 · 老桩造型",
        "slug": "jade",
        "plant_name": "玉树",
        "category": "多肉植物",
        "price": "88.00",
        "stock": 9,
        "description": "木质化老桩，叶片圆润如铜钱，全日照更容易出状态。",
        "tags": "多肉,喜阳,造型",
    },
    {
        "name": "酒瓶兰 · 膨大茎干",
        "slug": "ponytail",
        "plant_name": "酒瓶兰",
        "category": "多肉植物",
        "price": "96.00",
        "stock": 7,
        "description": "茎干像酒瓶一样储水，极耐旱，适合经常出差的人。",
        "tags": "耐旱,造型,大型",
    },
    {
        "name": "长寿花 · 混色盆栽",
        "slug": "kalanchoe",
        "plant_name": "长寿花",
        "category": "开花植物",
        "price": "32.00",
        "stock": 28,
        "description": "花期长达三四个月，颜色随机发货，晒足太阳才肯开。",
        "tags": "开花,花期长,喜阳",
    },
    {
        "name": "多肉拼盆 · 白瓷盆",
        "slug": "echeveria",
        "plant_name": "玉树",
        "category": "多肉植物",
        "price": "52.00",
        "stock": 21,
        "description": "3–5 株混搭，配白瓷盆与颗粒土，收货即可上桌。",
        "tags": "多肉,组合,送礼",
    },
    {
        "name": "金属浇水壶 · 1L 长嘴",
        "slug": "watering-can",
        "plant_name": None,
        "category": "园艺工具",
        "price": "46.00",
        "stock": 33,
        "description": "细长壶嘴可以伸进叶丛，浇到根部不弄湿叶片。",
        "tags": "工具,浇水,耐用",
    },
    {
        "name": "陶土花盆 · 12cm 三只装",
        "slug": "terracotta",
        "plant_name": None,
        "category": "花盆花器",
        "price": "36.00",
        "stock": 44,
        "description": "透气性好的红陶盆，带托盘，适合多肉与绿植换盆。",
        "tags": "花盆,透气,换盆",
    },
]


def seed_products(db: Session) -> None:
    """products 为空时写入种子商品；已有数据只补齐缺失的分类/标签，不改价格库存。"""
    plant_ids = {name: pid for pid, name in db.query(Plant.id, Plant.name).all()}

    if db.query(Product).count() > 0:
        _backfill(db)
        return

    for item in PRODUCT_DATA:
        db.add(Product(
            name=item["name"],
            description=item["description"],
            price=item["price"],
            stock=item["stock"],
            image_url=f"/static/products/{item['slug']}.jpg",
            plant_id=plant_ids.get(item["plant_name"]) if item["plant_name"] else None,
            status="active",
            category=item["category"],
            tags=item["tags"],
        ))
    db.commit()
    print(f"已写入 {len(PRODUCT_DATA)} 个种子商品")


def _backfill(db: Session) -> None:
    """老库补数据：按商品名回填 category / tags，只补空值。"""
    by_name = {item["name"]: item for item in PRODUCT_DATA}
    changed = 0
    for product in db.query(Product).all():
        item = by_name.get(product.name)
        if not item:
            continue
        if not product.category:
            product.category = item["category"]
            changed += 1
        if not product.tags:
            product.tags = item["tags"]
    if changed:
        db.commit()
        print(f"已补齐 {changed} 个商品的分类")
