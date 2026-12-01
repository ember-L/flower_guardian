from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import Optional
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.models.product import Product
from app.schemas.product import (
    ProductCreate, ProductUpdate, ProductResponse, ProductListResponse
)

router = APIRouter(prefix="/api/admin/products", tags=["admin-products"])


def get_current_admin_user(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> User:
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user


@router.get("", response_model=ProductListResponse)
def list_products(
    status: Optional[str] = None,
    search: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user)
):
    query = db.query(Product)
    if status:
        query = query.filter(Product.status == status)
    if search:
        query = query.filter(Product.name.contains(search))

    total = query.count()
    items = query.offset(skip).limit(limit).all()
    return {"total": total, "items": items}


@router.post("", response_model=ProductResponse)
def create_product(
    product: ProductCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user)
):
    new_product = Product(**product.model_dump())
    db.add(new_product)
    db.commit()
    db.refresh(new_product)
    return new_product


@router.get("/{product_id}", response_model=ProductResponse)
def get_product(
    product_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user)
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


@router.put("/{product_id}", response_model=ProductResponse)
def update_product(
    product_id: int,
    product_update: ProductUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user)
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    update_data = product_update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(product, field, value)

    db.commit()
    db.refresh(product)
    return product


@router.delete("/{product_id}")
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user)
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    db.delete(product)
    db.commit()
    return {"message": "Product deleted successfully"}


# 公开的 Product API（无需管理员权限）
public_router = APIRouter(prefix="/api/products", tags=["products"])


@public_router.get("", response_model=ProductListResponse)
def list_public_products(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    category: Optional[str] = Query(None, description="按分类筛选，如「观叶绿植」"),
    search: Optional[str] = Query(None, description="按商品名模糊搜索"),
    sort: str = Query("recommend", description="recommend | price_asc | price_desc | stock_desc"),
    db: Session = Depends(get_db)
):
    query = db.query(Product).filter(Product.status == "active")
    if category and category != "全部":
        query = query.filter(Product.category == category)
    if search:
        query = query.filter(Product.name.contains(search))

    total = query.count()
    if sort == "price_asc":
        query = query.order_by(Product.price.asc(), Product.id.asc())
    elif sort == "price_desc":
        query = query.order_by(Product.price.desc(), Product.id.asc())
    elif sort == "stock_desc":
        query = query.order_by(Product.stock.desc(), Product.id.asc())
    else:
        query = query.order_by(Product.stock.desc(), Product.id.asc())

    items = query.offset(skip).limit(limit).all()
    return {"total": total, "items": items}


@public_router.get("/categories", response_model=list[str])
def list_product_categories(db: Session = Depends(get_db)):
    """商城分类：直接取在售商品的分类去重，前端不用硬编码。"""
    rows = (
        db.query(Product.category)
        .filter(Product.status == "active", Product.category.isnot(None), Product.category != "")
        .distinct()
        .all()
    )
    return [row[0] for row in rows]


@public_router.get("/{product_id}", response_model=ProductResponse)
def get_public_product(
    product_id: int,
    db: Session = Depends(get_db)
):
    product = db.query(Product).filter(
        Product.id == product_id,
        Product.status == "active"
    ).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product
