import { SiteIcon } from "../icons";

export function Products(): JSX.Element {
  return (
    <section className="section product-overview" aria-label="产品介绍">
      <div className="shell product-stack">
        <article className="product" id="app" aria-labelledby="app-title">
          <div className="product__copy reveal">
            <p className="kicker">护花使者 APP</p>
            <h2 id="app-title">把家里的植物<br />装进我的花园</h2>
            <p>拍照认识新植物，按摆放位置管理家里的每一盆。查百科、记浇水、看养护日历，都在同一个 APP 里。没有智能花盆，也能建立植物档案。</p>
            <dl className="product__points">
              <div><dt>认识植物</dt><dd>拍照识别，查植物百科和养护卡。</dd></div>
              <div><dt>管理花园</dt><dd>按位置分组，记录浇水和植物生长。</dd></div>
              <div><dt>解决问题</dt><dd>查看病虫害诊断建议，遇到疑问可向 AI 追问。</dd></div>
            </dl>
            <a className="product__link" href="#features">查看 APP 功能 <SiteIcon name="ArrowRight" size={16} /></a>
          </div>
          <figure className="product__visual product__visual--app reveal">
            <img src="/assets/app-garden.svg" alt="" width="352" height="338" />
            <figcaption>APP「我的花园」界面示意</figcaption>
          </figure>
        </article>

        <article className="product product--pot" id="smart-pot" aria-labelledby="smart-pot-title">
          <div className="product__copy reveal">
            <p className="kicker">智能花盆</p>
            <h2 id="smart-pot-title">土干没干，<br />手机上就能看</h2>
            <p>智能花盆把盆土和周围环境的读数送到 APP。出门在外，也能查看最近一次上报和设备在线状态。</p>
            <dl className="product__points">
              <div><dt>扫码连接</dt><dd>扫盆身二维码认领设备，按 APP 引导连接 Wi-Fi 并绑定植物。</dd></div>
              <div><dt>查看读数</dt><dd>支持查看土壤湿度与温度、空气温湿度、光照。读数以设备上报为准。</dd></div>
              <div><dt>查看预警</dt><dd>在 APP 查看设备上报的异常状态和花园预警报告。</dd></div>
            </dl>
          </div>
          <figure className="product__visual reveal">
            <img src="/assets/smart-pot.svg" alt="" width="400" height="380" />
            <figcaption>智能花盆概念示意</figcaption>
          </figure>
        </article>
      </div>
    </section>
  );
}
