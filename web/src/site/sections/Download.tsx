import { useEffect, useState } from "react";
import { SiteIcon } from "../icons";

type DownloadLinks = { android_url: string; ios_url: string };

const PLATFORMS = [
  { key: "android_url", name: "Android", description: "APK 安装包", action: "获取 Android 版", icon: "Download" },
  { key: "ios_url", name: "iOS", description: "iPhone 安装入口", action: "获取 iOS 版", icon: "ArrowUpRight" },
] as const;

export function Download(): JSX.Element {
  const [links, setLinks] = useState<DownloadLinks | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/app-downloads", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("下载链接读取失败");
        return response.json();
      })
      .then(setLinks)
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="section download" id="download" aria-labelledby="download-title">
      <div className="shell download__grid">
        <div className="download__copy reveal">
          <p className="kicker">APP 下载</p>
          <h2 id="download-title">下载护花使者 APP</h2>
          <p>选择手机系统，安装后就能拍照识别植物、建立花园档案。有智能花盆的话，可从首页扫码添加。</p>
        </div>
        <div className="download__platforms reveal">
          {PLATFORMS.map(({ key, name, description, action, icon }) => {
            const url = links?.[key];
            return (
              <div className="download__platform" key={key}>
                <span className="download__icon"><SiteIcon name="Mobile" size={21} /></span>
                <div><strong>{name}</strong><small>{description}</small></div>
                {typeof url === "string" && /^https?:\/\//i.test(url) ? (
                  <a className="btn btn--sm" href={url}>
                    {action} <SiteIcon name={icon} size={16} />
                  </a>
                ) : (
                  <span className="download__pending">
                    {loadFailed ? "暂时无法获取" : links ? "暂未开放" : "正在获取…"}
                  </span>
                )}
              </div>
            );
          })}
          <noscript>请启用 JavaScript 查看当前下载链接。</noscript>
        </div>
      </div>
    </section>
  );
}
