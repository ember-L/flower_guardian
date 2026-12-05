# 基础镜像与软件源均可通过 --build-arg 覆盖；默认国内加速源。
ARG PYTHON_IMAGE=python:3.11-slim-bookworm
FROM ${PYTHON_IMAGE}

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_DEFAULT_TIMEOUT=60 \
    TZ=Asia/Shanghai

# 构建期镜像源；apt 用 HTTP，避免 slim 基础镜像缺少 CA 证书时 apt 校验失败。
ARG APT_MIRROR=http://mirrors.tuna.tsinghua.edu.cn/debian
ARG APT_SECURITY_MIRROR=http://mirrors.tuna.tsinghua.edu.cn/debian-security
ARG PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
ARG TORCH_INDEX_URL=https://mirrors.cernet.edu.cn/pytorch-wheels/cpu

WORKDIR /app

# 运行期依赖：OpenCV/Pillow 的 libgl1、libglib2.0-0、libsm6、libxext6、libxrender1，
# torch/ultralytics 的 OpenMP 运行时 libgomp1，PostgreSQL 驱动 libpq5。
RUN set -eux; \
    for f in /etc/apt/sources.list.d/debian.sources /etc/apt/sources.list; do \
        [ -f "$f" ] || continue; \
        sed -i -E \
            -e "s|https?://deb\.debian\.org/debian-security|__SECURITY_MIRROR__|g" \
            -e "s|https?://deb\.debian\.org/debian|${APT_MIRROR}|g" \
            -e "s|__SECURITY_MIRROR__|${APT_SECURITY_MIRROR}|g" \
            "$f"; \
    done; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
        libgl1 libglib2.0-0 libsm6 libxext6 libxrender1 libgomp1 libpq5 tzdata; \
    rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./
# 安装配套的 CPU 轮子，后续解析 requirements.txt 时复用。
# 先走镜像；镜像缺包/不可达时回退官方源，避免单一镜像阻断构建。
RUN pip install --index-url "${PIP_INDEX_URL}" --extra-index-url "${TORCH_INDEX_URL}" \
        'torch==2.10.0+cpu' 'torchvision==0.25.0+cpu' \
    || pip install --index-url "${PIP_INDEX_URL}" \
        --extra-index-url https://download.pytorch.org/whl/cpu \
        'torch==2.10.0+cpu' 'torchvision==0.25.0+cpu'
RUN pip install --index-url "${PIP_INDEX_URL}" --retries 3 -r requirements.txt

COPY backend/app ./app
# app/api/endpoints/admin_qr.py 在导入期 from scripts.generate_qr_sheet import render_sheet，
# 缺这个目录会导致 uvicorn 启动即 ModuleNotFoundError（路由导入是模块级的）。
COPY backend/scripts ./scripts
COPY backend/models ./models
COPY backend/static ./static
# 旧植物照片接口使用 backend/uploads 相对路径，共用上传卷。
RUN mkdir -p uploads models/uploads static/pots backend \
    && ln -s /app/uploads backend/uploads

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
