import { SiteIcon } from "../icons";

const APP_TABS = [
  ["花园", "Flower"], ["百科", "Book"], ["首页", ""], ["商城", "Leaf"], ["我的", "User"],
];
export function Hero(): JSX.Element {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero__wash" aria-hidden="true"></div>
      <div className="shell hero__grid">
        <div className="hero__copy">
          <p className="eyebrow reveal">
            <span className="eyebrow__dot"></span>植物养护 APP + 智能花盆
          </p>
          <h1 id="hero-title" className="reveal">
            让养花
            <br />
            <span className="hl">不再凭感觉</span>
          </h1>
          <p className="hero__lede reveal">
            用 APP 拍照认植物、查病虫害、记录养护。连上智能花盆，随时查看土壤湿度、温度和光照，让每一盆都有据可养。
          </p>

          <div className="hero__cta reveal">
            <a className="btn" href="#download">
              下载 APP{" "}
              <span className="icon" data-icon="Download" data-size="18">
                <SiteIcon name="Download" size={18} />
              </span>
            </a>
            <a className="btn btn--ghost" href="#smart-pot">
              了解智能花盆
            </a>
          </div>

          <ul className="hero__facts reveal" aria-label="产品概况">
            <li>
              <b>47</b>
              <span>类常见植物</span>
            </li>
            <li>
              <b>2</b>
              <span>个识别模型</span>
            </li>
            <li>
              <b>4</b>
              <span>类养护提醒</span>
            </li>
          </ul>
        </div>

        <div className="hero__stage">
          <div className="hero__sun" aria-hidden="true"></div>
          <div className="hero__ring" aria-hidden="true"></div>
          <figure className="phone-preview">
            <div className="phone" aria-hidden="true">
              <div className="phone__notch"></div>
              <div className="phone__screen">
                <div className="phone__status">
                  <span>9:41</span>
                  <span className="phone__sig"><i></i><i></i><i></i></span>
                </div>
                <div className="app-top">
                  <img src="/assets/logo.png" alt="" width="42" height="42" />
                  <div><strong>护花使者</strong><small>你的掌上植物管家</small></div>
                  <span><SiteIcon name="Leaf" size={40} /></span>
                </div>
                <div className="app-home">
                  <div className="app-panel app-panel--pot">
                    <img src="/assets/app-empty-pot.svg" alt="" width="116" height="164" />
                    <strong>还没有添加花盆</strong>
                    <small>扫码认领花盆，查看实时数据</small>
                    <span className="app-action">＋ 扫码添加花盆 <SiteIcon name="ArrowRight" size={12} /></span>
                    <small>怎么添加花盆？</small>
                  </div>
                  <div className="app-panel app-panel--identify">
                    <div className="app-panel__head">
                      <span><SiteIcon name="Flower" size={18} /></span>
                      <div><strong>AI 植物识别</strong><small>尽量拍清楚叶片或花朵</small></div>
                    </div>
                    <span className="app-action"><SiteIcon name="Camera" size={15} /> 拍照识别 <SiteIcon name="ArrowRight" size={12} /></span>
                  </div>
                  <div className="app-panel app-panel--weather">
                    <div className="app-panel__head">
                      <span><SiteIcon name="Cloud" size={17} /></span><strong>天气小助手</strong>
                    </div>
                    <div className="app-weather"><b>24°</b><small>晴 · 适合通风</small><SiteIcon name="Sun" size={29} /></div>
                  </div>
                </div>
                <div className="app-tabs">
                  {APP_TABS.map(([label, icon]) => (
                    <span key={label} className={icon ? undefined : "app-tabs__home"}>
                      <i>{icon ? <SiteIcon name={icon} size={18} /> : (
                        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 21v-8h6v8" />
                        </svg>
                      )}</i>
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <figcaption className="stage-note">APP 首页示意 · 演示数据</figcaption>
          </figure>
          <div className="float float--water" aria-hidden="true">
            <span className="float__ico"><SiteIcon name="Droplet" size={18} /></span>
            <div><strong>土壤湿度</strong><small>智能花盆 · 读数示例</small></div>
            <b>42%</b>
          </div>
        </div>
      </div>

      <div className="hero__strip">
        <div className="shell hero__strip-in">
          <span>
            <i data-icon="Camera" data-size="18">
              <SiteIcon name="Camera" size={18} />
            </i>
            拍一张
          </span>
          <i className="hero__strip-arrow" data-icon="ArrowRight" data-size="14">
            <SiteIcon name="ArrowRight" size={14} />
          </i>
          <span>
            <i data-icon="Leaf" data-size="18">
              <SiteIcon name="Leaf" size={18} />
            </i>
            建个档
          </span>
          <i className="hero__strip-arrow" data-icon="ArrowRight" data-size="14">
            <SiteIcon name="ArrowRight" size={14} />
          </i>
          <span>
            <i data-icon="Bell" data-size="18">
              <SiteIcon name="Bell" size={18} />
            </i>
            到点提醒
          </span>
          <i className="hero__strip-arrow" data-icon="ArrowRight" data-size="14">
            <SiteIcon name="ArrowRight" size={14} />
          </i>
          <span>
            <i data-icon="ChartLine" data-size="18">
              <SiteIcon name="ChartLine" size={18} />
            </i>
            看着它长
          </span>
        </div>
      </div>
    </section>
  );
}