from sqlalchemy import Column, Integer, String, Text, Numeric, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
from app.db.base import Base


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, index=True)
    description = Column(Text)
    price = Column(Numeric(10, 2), nullable=False)
    stock = Column(Integer, default=0)
    image_url = Column(String(500))
    plant_id = Column(Integer, ForeignKey("plants.id"), nullable=True)
    status = Column(String(20), default="active")  # active, inactive
    category = Column(String(40), nullable=True, index=True)  # 观叶绿植 / 开花植物 / 多肉植物 / 园艺工具 / 花盆花器
    tags = Column(String(200), nullable=True)  # 逗号分隔的卖点标签，如「耐旱,净化空气」
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    plant = relationship("Plant", backref="products")
    order_items = relationship("OrderItem", back_populates="product")
