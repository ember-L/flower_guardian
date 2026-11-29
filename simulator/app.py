"""ESP32 网页模拟器 — Flask 仅托管页面，模拟逻辑在浏览器端。"""
from flask import Flask, render_template

app = Flask(__name__)
app.config["TEMPLATES_AUTO_RELOAD"] = True  # 开发期改页面即时生效


@app.get("/")
def index():
    return render_template("index.html")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5001)
